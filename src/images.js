/**
 * Fetch catalog images in the extension's Node process and return data URLs.
 *
 * Coopanion's settings window deliberately blocks direct http(s) image loads in
 * its Electron session; panel RPC to this World is local and allowed. Returning
 * a data URL keeps the displayed image working without weakening that policy.
 *
 * Images for known characters are bundled under assets/catalog and preferred
 * over the network, so the library still has covers, posters and branch previews
 * when GitHub/CDNs are unreachable. Remote results are also cached on disk.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSafeUrl, makeError } from './util.js';

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const DEFAULT_CACHE_LIMIT = 48;
const MAX_SOURCES = 16;
const LOCAL_MANIFEST = 'manifest.json';
const DEFAULT_ASSET_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'catalog');

function sniffImageMime(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return '';
  const ascii = (start, end) => Buffer.from(bytes.subarray(start, end)).toString('ascii');
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const head6 = ascii(0, 6);
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return 'image/heic';
  }
  return '';
}

function normalizeSources(input) {
  const raw = Array.isArray(input) ? input : Array.isArray(input?.urls) ? input.urls : [];
  const out = [];
  for (const value of raw) {
    const url = typeof value === 'string' ? value.trim() : '';
    if (!url || out.includes(url) || !isSafeUrl(url)) continue;
    out.push(url);
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}

/**
 * Read assets/catalog/manifest.json. It maps remote image URLs to bundled files.
 * Missing or invalid manifests simply mean "no bundled fallbacks".
 */
export async function loadLocalImageMap(assetDir) {
  if (!assetDir) return new Map();
  const root = path.resolve(assetDir);
  let raw;
  try {
    raw = await fs.readFile(path.join(root, LOCAL_MANIFEST), 'utf8');
  } catch {
    return new Map();
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new Map();
  }
  const images = parsed && typeof parsed === 'object' && parsed.images && typeof parsed.images === 'object'
    ? parsed.images
    : {};
  const map = new Map();
  for (const [url, relative] of Object.entries(images)) {
    if (typeof url !== 'string' || typeof relative !== 'string' || !relative || !isSafeUrl(url)) continue;
    const file = path.resolve(root, relative);
    const inside = path.relative(root, file);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) continue;
    map.set(url, file);
  }
  return map;
}

export class ImageLoader {
  constructor({
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    cacheLimit = DEFAULT_CACHE_LIMIT,
    assetDir = DEFAULT_ASSET_DIR,
    cacheDir = null,
    localMap = null,
  } = {}) {
    this.timeoutMs = timeoutMs;
    this.maxBytes = maxBytes;
    this.cacheLimit = cacheLimit;
    this.assetDir = assetDir;
    this.cacheDir = cacheDir;
    this.cache = new Map();
    this.inflight = new Map();
    this.localMap = localMap instanceof Map ? localMap : localMap ? new Map(Object.entries(localMap)) : null;
    this._localMapPromise = null;
  }

  clear() {
    this.cache.clear();
  }

  async getLocalMap() {
    if (this.localMap) return this.localMap;
    if (!this._localMapPromise) {
      this._localMapPromise = loadLocalImageMap(this.assetDir).catch(() => new Map());
    }
    return this._localMapPromise;
  }

  resultFromBytes(url, bytes) {
    const mime = sniffImageMime(bytes);
    if (!mime) throw new Error(`${url}: 不是支持的图片格式`);
    return {
      dataUrl: `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`,
      contentType: mime,
      sourceUrl: url,
      bytes: bytes.byteLength,
    };
  }

  async load(input) {
    const sources = normalizeSources(input);
    if (!sources.length) throw makeError('EIMAGE', '没有可用的图片地址。');

    // 1. Bundled fallbacks for known catalog assets. These are local and never wait on the network.
    const localMap = await this.getLocalMap();
    for (const url of sources) {
      const file = localMap.get(url);
      if (!file) continue;
      try {
        const result = this.resultFromBytes(url, await fs.readFile(file));
        this.remember(url, result);
        return result;
      } catch {
        // A broken/missing bundled file should not block trying the remote sources.
      }
    }

    // 2. In-memory results from an earlier panel request.
    for (const url of sources) {
      const hit = this.cache.get(url);
      if (hit) return hit;
    }

    // 3. Persistent cache from an earlier successful download.
    for (const url of sources) {
      const hit = await this.readDiskCache(url);
      if (hit) {
        this.remember(url, hit);
        return hit;
      }
    }

    // 4. Network (all mirrors raced), then persist the successful image. Concurrent
    //      requests for the same source list share one download.
    const key = sources.join('\n');
    let pending = this.inflight.get(key);
    if (!pending) {
      pending = this.fetchFirst(sources).then(async (fetched) => {
        const result = this.resultFromBytes(fetched.sourceUrl, fetched.bytes);
        this.remember(fetched.sourceUrl, result);
        await this.writeDiskCache(fetched.sourceUrl, fetched.bytes);
        return result;
      });
      this.inflight.set(key, pending);
      pending.catch(() => {}).finally(() => {
        if (this.inflight.get(key) === pending) this.inflight.delete(key);
      });
    }
    return pending;
  }

  remember(url, result) {
    if (!url) return;
    this.cache.delete(url);
    this.cache.set(url, result);
    while (this.cache.size > this.cacheLimit) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  async fetchFirst(sources) {
    const race = new AbortController();
    const attempts = sources.map((url) => this.fetchOne(url, race.signal));
    try {
      return await Promise.any(attempts);
    } catch (err) {
      const details = (err?.errors || [])
        .map((item) => item?.message || String(item))
        .filter(Boolean)
        .slice(0, 3)
        .join('；');
      throw makeError('EIMAGE', `图片读取失败${details ? `：${details}` : '。'}`);
    } finally {
      race.abort();
    }
  }

  async fetchOne(url, raceSignal) {
    const signal = AbortSignal.any([AbortSignal.timeout(this.timeoutMs), raceSignal]);
    let res;
    try {
      res = await fetch(url, {
        signal,
        redirect: 'follow',
        headers: {
          accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,image/*;q=0.8,*/*;q=0.2',
          'user-agent': 'cortico-world-figure-library',
        },
      });
    } catch (err) {
      throw new Error(`${url}: ${err?.message || err}`);
    }
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > this.maxBytes) throw new Error(`${url}: 图片过大`);
    let bytes;
    try {
      bytes = new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      throw new Error(`${url}: ${err?.message || err}`);
    }
    if (bytes.byteLength > this.maxBytes) throw new Error(`${url}: 图片过大`);
    const mime = sniffImageMime(bytes);
    if (!mime) throw new Error(`${url}: 不是支持的图片格式`);
    return { sourceUrl: url, bytes };
  }

  diskCacheFile(url) {
    if (!this.cacheDir) return null;
    const name = createHash('sha256').update(String(url)).digest('hex');
    return path.join(this.cacheDir, `${name}.img`);
  }

  async readDiskCache(url) {
    const file = this.diskCacheFile(url);
    if (!file) return null;
    try {
      return this.resultFromBytes(url, await fs.readFile(file));
    } catch {
      return null;
    }
  }

  async writeDiskCache(url, bytes) {
    const file = this.diskCacheFile(url);
    if (!file) return;
    try {
      await fs.mkdir(this.cacheDir, { recursive: true });
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmp, bytes);
      await fs.rename(tmp, file);
    } catch {
      // Image display must not fail because the optional disk cache is unavailable.
    }
  }
}

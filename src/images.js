/**
 * Fetch catalog images in the extension's Node process and return data URLs.
 *
 * Coopanion's settings window deliberately blocks direct http(s) image loads in
 * its Electron session; panel RPC to this World is local and allowed. Returning
 * a data URL keeps the displayed image working without weakening that policy.
 */
import { isSafeUrl, makeError } from './util.js';

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const DEFAULT_CACHE_LIMIT = 48;
const MAX_SOURCES = 16;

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

export class ImageLoader {
  constructor({ timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes = DEFAULT_MAX_BYTES, cacheLimit = DEFAULT_CACHE_LIMIT } = {}) {
    this.timeoutMs = timeoutMs;
    this.maxBytes = maxBytes;
    this.cacheLimit = cacheLimit;
    this.cache = new Map();
    this.inflight = new Map();
  }

  clear() {
    this.cache.clear();
  }

  async load(input) {
    const sources = normalizeSources(input);
    if (!sources.length) throw makeError('EIMAGE', '没有可用的图片地址。');
    for (const url of sources) {
      const hit = this.cache.get(url);
      if (hit) return hit;
    }
    const key = sources.join('\n');
    let pending = this.inflight.get(key);
    if (!pending) {
      pending = this.fetchFirst(sources).then((result) => {
        this.remember(result.sourceUrl, result);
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
    return {
      dataUrl: `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`,
      contentType: mime,
      sourceUrl: url,
      bytes: bytes.byteLength,
    };
  }
}

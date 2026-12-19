/** Download, verify, extract and install a figure pack safely. */
import { createHash } from 'node:crypto';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { unzipSync } from 'fflate';
import JSON5 from 'json5';
import { MARKER_FILE, MARKER_OWNER } from './figures.js';
import { assertUrl, compareVersions, formatBytes, makeError, nowIso } from './util.js';

export const MAX_ARCHIVE_BYTES = 150 * 1024 * 1024;
export const MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024;
export const MAX_ENTRIES = 10000;

function backupRoot(dataDir) {
  return path.join(dataDir, 'backups');
}

function backupDirFor(dataDir, persona, figureId) {
  return path.join(backupRoot(dataDir), persona || 'default', figureId);
}

function listBackups(dataDir, persona, figureId) {
  const dir = backupDirFor(dataDir, persona, figureId);
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    try {
      out.push({ name: entry.name, full, mtimeMs: statSync(full).mtimeMs, bytes: dirBytesSync(full) });
    } catch {
      // ignore vanished backups
    }
  }
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return out;
}

function dirBytesSync(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirBytesSync(full);
    else if (entry.isFile()) {
      try {
        total += statSync(full).size;
      } catch {
        // ignore
      }
    }
  }
  return total;
}

function safeEntryPath(root, entryName) {
  const normalized = String(entryName || '').replace(/\\/g, '/');
  if (!normalized || normalized.endsWith('/')) return null;
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw makeError('EUNSAFEZIP', `压缩包包含绝对路径：${entryName}`);
  }
  const parts = normalized.split('/').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '..' || p === '.')) {
    throw makeError('EUNSAFEZIP', `压缩包包含不安全路径：${entryName}`);
  }
  const full = path.resolve(root, ...parts);
  const rootResolved = path.resolve(root) + path.sep;
  if (!full.startsWith(rootResolved)) throw makeError('EUNSAFEZIP', `压缩包路径越界：${entryName}`);
  return { full, parts, normalized };
}

function validateZipEntries(entries) {
  let total = 0;
  let count = 0;
  for (const [name, data] of Object.entries(entries)) {
    count += 1;
    if (count > MAX_ENTRIES) throw makeError('ETOOLARGE', '压缩包里的文件太多。');
    if (data && data.length) {
      total += data.length;
      if (total > MAX_UNCOMPRESSED_BYTES) throw makeError('ETOOLARGE', '压缩包解压后太大。');
    }
    if (/^(?!.*\/$).*$/.test(name) && !name.endsWith('/')) {
      safeEntryPath('/tmp', name);
    } else if (name.endsWith('/')) {
      // directories are validated too
      const normalized = String(name).replace(/\\/g, '/');
      if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || normalized.split('/').includes('..')) {
        throw makeError('EUNSAFEZIP', `压缩包包含不安全路径：${name}`);
      }
    }
  }
}

function extractZip(archivePath, destDir) {
  const bytes = readFileSync(archivePath);
  if (bytes.length > MAX_ARCHIVE_BYTES) throw makeError('ETOOLARGE', `压缩包超过 ${formatBytes(MAX_ARCHIVE_BYTES)}。`);
  const entries = unzipSync(new Uint8Array(bytes));
  validateZipEntries(entries);
  mkdirSync(destDir, { recursive: true });
  for (const [entryName, data] of Object.entries(entries)) {
    if (entryName.endsWith('/')) {
      const dir = safeEntryPath(destDir, `${entryName}placeholder`);
      if (dir) mkdirSync(path.dirname(dir.full), { recursive: true });
      continue;
    }
    const entry = safeEntryPath(destDir, entryName);
    if (!entry) continue;
    mkdirSync(path.dirname(entry.full), { recursive: true });
    writeFileSync(entry.full, data);
  }
}

function findPackRoot(dir, depth = 2) {
  const found = [];
  const walk = (current, level) => {
    if (!existsSync(current)) return;
    if (existsSync(path.join(current, 'figure.json'))) {
      found.push(current);
      return; // packs don't nest inside packs
    }
    if (level <= 0) return;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      walk(path.join(current, entry.name), level - 1);
    }
  };
  walk(dir, depth);
  return found.length === 1 ? found[0] : null;
}

function readFigureManifest(packDir) {
  const file = path.join(packDir, 'figure.json');
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const manifest = JSON5.parse(raw);
  if (!manifest || typeof manifest !== 'object') throw makeError('EBADPACK', 'figure.json 不是对象。');
  return manifest;
}

function validatePack(packDir, expectedId, expectedVersion) {
  const manifest = readFigureManifest(packDir);
  if (manifest.id !== expectedId) {
    throw makeError('EBADPACK', `形象包 id 不匹配：目录是 ${expectedId}，包是 ${manifest.id || '（缺失）'}。`);
  }
  if (expectedVersion && manifest.version !== expectedVersion) {
    throw makeError('EBADPACK', `形象包版本不匹配：目录是 ${expectedVersion}，包是 ${manifest.version || '（缺失）'}。`);
  }
  const entry = manifest.entry;
  if (typeof entry !== 'string' || !entry || !existsSync(path.join(packDir, entry))) {
    throw makeError('EBADPACK', `形象包缺少入口文件：${entry || 'empty'}。`);
  }
  if (manifest.model) {
    if (typeof manifest.model !== 'string' || !existsSync(path.join(packDir, manifest.model))) {
      throw makeError('EBADPACK', `形象包缺少 model.json。`);
    }
  }
  return manifest;
}

async function downloadOne(url, partPath, { signal, onProgress, expectedBytes } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'user-agent': 'cortico-world-figure-library' },
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw makeError('ECANCELED', '下载已取消。');
    throw makeError('EDOWNLOAD', `连接失败：${err?.message || err}`);
  }
  if (!res.ok) throw makeError('EDOWNLOAD', `下载失败（HTTP ${res.status}）。`);
  if (!res.body) throw makeError('EDOWNLOAD', '服务器没有返回文件内容。');
  const headerBytes = Number(res.headers.get('content-length'));
  const total = Number.isFinite(headerBytes) && headerBytes > 0 ? headerBytes : (expectedBytes || 0);
  let received = 0;
  const hash = createHash('sha256');
  const handle = await fs.open(partPath, 'w');
  try {
    const reader = res.body.getReader();
    for (;;) {
      if (signal?.aborted) throw makeError('ECANCELED', '下载已取消。');
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      await handle.write(value);
      received += value.length;
      hash.update(value);
      if (received > MAX_ARCHIVE_BYTES) throw makeError('ETOOLARGE', `压缩包超过 ${formatBytes(MAX_ARCHIVE_BYTES)}。`);
      onProgress?.(received, total);
    }
  } finally {
    await handle.close().catch(() => {});
  }
  return { bytes: received, sha256: hash.digest('hex'), total };
}

function mirrorCandidates(figure) {
  const urls = [];
  const add = (value) => {
    if (typeof value !== 'string' || !value.trim() || urls.includes(value.trim())) return;
    urls.push(value.trim());
  };
  const addProxy = (value) => {
    if (/^https:\/\/(github\.com|raw\.githubusercontent\.com)\//i.test(value)) {
      add(`https://ghproxy.net/${value}`);
    }
  };
  add(figure.archive);
  addProxy(figure.archive);
  for (const mirror of figure.mirrors || []) {
    add(mirror);
    addProxy(mirror);
  }
  return urls;
}

async function downloadVerified(figure, tempDir, { signal, onProgress, task } = {}) {
  const urls = mirrorCandidates(figure);
  const errors = [];
  for (let i = 0; i < urls.length; i += 1) {
    const url = urls[i];
    if (!url) continue;
    assertUrl(url, '模型下载地址');
    const partPath = path.join(tempDir, `download-${i}.part`);
    try {
      task && (task.stage = 'downloading');
      const downloaded = await downloadOne(url, partPath, { signal, onProgress, expectedBytes: figure.bytes });
      task && (task.stage = 'verifying');
      if (figure.bytes && downloaded.bytes !== figure.bytes) {
        throw makeError('EBADSIZE', `文件大小不符（期望 ${figure.bytes} 字节，实际 ${downloaded.bytes} 字节）。`);
      }
      if (downloaded.sha256 !== figure.sha256) {
        throw makeError('EBADSHA', 'SHA-256 校验失败。');
      }
      return { partPath, sourceUrl: url, bytes: downloaded.bytes };
    } catch (err) {
      if (err?.code === 'ECANCELED' || signal?.aborted) throw makeError('ECANCELED', '下载已取消。');
      errors.push(`${url}: ${err?.message || err}`);
      try { rmSync(partPath, { force: true }); } catch { /* ignore */ }
      if (i === urls.length - 1) break;
    }
  }
  throw makeError('EDOWNLOAD', `下载失败：${errors.join('；') || '没有可用的下载地址'}`);
}

async function installArchive({
  figure, character, model, target, dataDir, persona, activeFigure, replaceExternal = false, task, signal,
}) {
  const tempRoot = mkdtempSync(path.join(path.dirname(target.figuresDir), '.figure-library-tmp-'));
  const tempDir = path.join(tempRoot, 'unpacked');
  const targetDir = path.join(target.figuresDir, figure.id);
  mkdirSync(tempDir, { recursive: true });
  let backup = null;
  let installed = false;
  try {
    const downloaded = await downloadVerified(figure, tempDir, { signal, task, onProgress: (done, total) => {
      if (!task) return;
      task.bytesDone = done;
      task.bytesTotal = total || figure.bytes || 0;
    } });
    task && (task.stage = 'extracting');
    extractZip(downloaded.partPath, tempDir);
    const packRoot = findPackRoot(tempDir, 2);
    if (!packRoot) throw makeError('EBADPACK', '压缩包内找不到唯一的 figure.json。');
    const manifest = validatePack(packRoot, figure.id, figure.version);

    task && (task.stage = 'installing');
    if (existsSync(targetDir)) {
      const markerPath = path.join(targetDir, MARKER_FILE);
      let managed = false;
      if (existsSync(markerPath)) {
        try {
          managed = JSON.parse(readFileSync(markerPath, 'utf8')).owner === MARKER_OWNER;
        } catch {
          managed = false;
        }
      }
      if (!managed && !replaceExternal) {
        throw makeError('EEXISTS', '已存在同名形象包，且它不是本模型库安装的。确认替换后才能继续。');
      }
      if (activeFigure && figure.id === activeFigure) {
        throw makeError('EACTIVE', '这个形象正在被桌宠使用。请先在「装扮」里换到其他形象，再更新或替换。');
      }
      const backupDir = path.join(backupDirFor(dataDir, persona, figure.id), String(Date.now()));
      mkdirSync(backupDir, { recursive: true });
      cpSync(targetDir, backupDir, { recursive: true });
      backup = { dir: backupDir, previousVersion: managed ? readMarkerVersion(targetDir) : null };
      rmSync(targetDir, { recursive: true, force: true });
    }

    writeFileSync(path.join(packRoot, MARKER_FILE), JSON.stringify({
      schema: 1,
      owner: MARKER_OWNER,
      figureId: figure.id,
      version: figure.version,
      sha256: figure.sha256,
      archive: downloaded.sourceUrl,
      characterId: character.id,
      characterName: character.name ?? null,
      modelId: model.id,
      installedAt: nowIso(),
    }, null, 2), 'utf8');

    mkdirSync(target.figuresDir, { recursive: true });
    renameSync(packRoot, targetDir);
    installed = true;
    // Keep at most two backups per figure. Housekeeping must never fail an install.
    try {
      const backups = listBackups(dataDir, persona, figure.id);
      for (const extra of backups.slice(2)) {
        try { rmSync(extra.full, { recursive: true, force: true }); } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
    return {
      figureId: figure.id,
      version: figure.version,
      name: manifest.name ?? model.name ?? null,
      targetDir,
      backupDir: backup?.dir ?? null,
    };
  } catch (err) {
    if (!installed && backup) {
      try {
        // If a previous pack was removed before the swap failed, put it back.
        if (!existsSync(targetDir)) {
          mkdirSync(target.figuresDir, { recursive: true });
          cpSync(backup.dir, targetDir, { recursive: true });
        }
      } catch { /* best effort */ }
    }
    throw err;
  } finally {
    try { rmSync(tempRoot, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

function readMarkerVersion(dir) {
  try {
    const parsed = JSON.parse(readFileSync(path.join(dir, MARKER_FILE), 'utf8'));
    return parsed.version ?? null;
  } catch {
    return null;
  }
}

/**
 * Public entry: install a catalog model into a persona's figures directory.
 * Caller passes a task object so progress can be surfaced through invoke().
 */
export async function installModel({ figure, character, model, target, persona, dataDir, activeFigure, replaceExternal = false, task, signal }) {
  if (!target?.figuresDir) throw makeError('ETARGET', '没有找到 Coopanion 的形象目录。');
  if (!dataDir) throw makeError('EDATADIR', '扩展数据目录不可用，无法备份旧版本。');
  const existingDir = path.join(target.figuresDir, figure.id);
  if (existsSync(existingDir)) {
    const markerPath = path.join(existingDir, MARKER_FILE);
    let managed = false;
    if (existsSync(markerPath)) {
      try {
        managed = JSON.parse(readFileSync(markerPath, 'utf8')).owner === MARKER_OWNER;
      } catch {
        managed = false;
      }
    }
    if (!managed && !replaceExternal) {
      throw makeError('EEXISTS', '已存在同名形象包，且它不是本模型库安装的。确认替换后才能继续。');
    }
    if (managed) {
      const installedVersion = readMarkerVersion(existingDir);
      if (installedVersion && compareVersions(figure.version, installedVersion) <= 0) {
        throw makeError('ENOUPDATE', `已安装的版本是 ${installedVersion}，当前目录版本是 ${figure.version}。`);
      }
    }
  }
  return installArchive({ figure, character, model, target, dataDir, persona, activeFigure, replaceExternal, task, signal });
}

export function backupInfo(dataDir) {
  const root = backupRoot(dataDir);
  if (!existsSync(root)) return { root, items: [] };
  const items = [];
  const personas = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const persona of personas) {
    for (const figureId of readdirSync(path.join(root, persona.name), { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const backups = listBackups(dataDir, persona.name, figureId.name);
      for (const item of backups) items.push({ persona: persona.name, figureId: figureId.name, ...item });
    }
  }
  return { root, items };
}

export { backupDirFor, listBackups };

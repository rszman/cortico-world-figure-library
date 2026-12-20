/** Small helpers shared by the Figure Library backend. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
export const EXTENSION_VERSION = require('../package.json').version;

/** Pick the best localized string from either a string or a { zh, en, ... } object. */
export function localized(value, language = 'zh') {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const lang = String(language || 'zh');
  const order = [lang, lang.startsWith('zh') ? 'zh' : '', 'zh', 'en'];
  for (const key of order) {
    if (key && typeof value[key] === 'string' && value[key].trim()) return value[key].trim();
  }
  const first = Object.values(value).find((v) => typeof v === 'string' && v.trim());
  return typeof first === 'string' ? first.trim() : '';
}

export function localizedObject(value, language = 'zh') {
  if (typeof value === 'string') return { [language]: value, zh: value };
  return value && typeof value === 'object' ? value : {};
}

/** Parse a semantic-ish version into numeric parts. Pre-release suffixes sort lower. */
export function parseVersion(input) {
  const raw = String(input ?? '').trim().replace(/^v/i, '');
  const [main, ...rest] = raw.split('-');
  const nums = main.split('.').map((part) => {
    const n = Number.parseInt(part, 10);
    return Number.isFinite(n) ? n : 0;
  });
  while (nums.length < 3) nums.push(0);
  return { nums: nums.slice(0, 3), pre: rest.join('-') };
}

export function compareVersions(a, b) {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  for (let i = 0; i < 3; i += 1) {
    if (va.nums[i] !== vb.nums[i]) return va.nums[i] < vb.nums[i] ? -1 : 1;
  }
  if (va.pre === vb.pre) return 0;
  if (!va.pre) return 1;
  if (!vb.pre) return -1;
  return va.pre < vb.pre ? -1 : 1;
}

export function isSafeId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(value);
}

export function isSafeChildName(name) {
  return typeof name === 'string'
    && name.length > 0
    && name.length <= 200
    && name !== '.'
    && name !== '..'
    && !/[<>:"/\\|?*\u0000-\u001f]/.test(name);
}

export function isSafeUrl(value, { allowHttpLocalhost = true } = {}) {
  let url;
  try {
    url = new URL(String(value ?? ''));
  } catch {
    return false;
  }
  if (url.protocol === 'https:') return true;
  if (allowHttpLocalhost && url.protocol === 'http:'
    && (url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]')) return true;
  return false;
}

export function assertUrl(value, label = 'URL') {
  if (!isSafeUrl(value)) throw new Error(`${label} 必须是 HTTPS 地址（本地测试可用 localhost）。`);
  return String(value);
}

export function sha256Buffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export async function sha256File(file) {
  const buf = await readFile(file);
  return sha256Buffer(buf);
}

export async function readJsonFile(file, fallback = null) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export async function writeJsonFile(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(tmp, file);
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function entryFileName(entry) {
  return path.basename(entry || '');
}

export function errorCode(err, fallback = 'E_LIBRARY') {
  return err && typeof err.code === 'string' ? err.code : fallback;
}

export function makeError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function nowIso() {
  return new Date().toISOString();
}

export function numberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Return a short, single-line error text safe to show in the panel. */
export function errorText(err) {
  if (!err) return '';
  const message = err.message || String(err);
  return message.length > 500 ? `${message.slice(0, 497)}...` : message;
}

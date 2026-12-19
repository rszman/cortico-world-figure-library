/** Installed figure pack detection and ownership markers. */
import fs from 'node:fs';
import path from 'node:path';
import JSON5 from 'json5';

export const MARKER_FILE = '.figure-library.json';
export const MARKER_OWNER = 'cortico-world-figure-library';

function readPackManifest(dir) {
  const manifestPath = path.join(dir, 'figure.json');
  if (!fs.existsSync(manifestPath)) return null;
  let raw;
  try {
    raw = fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, '');
  } catch {
    return null;
  }
  let json;
  try {
    json = JSON5.parse(raw);
  } catch {
    try {
      json = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!json || typeof json !== 'object') return null;
  return json;
}

function dirSizeSync(dir, limit = 10000) {
  let total = 0;
  let seen = 0;
  const stack = [dir];
  while (stack.length && seen < limit) {
    const current = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      seen += 1;
      if (seen >= limit) break;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) {
        try {
          total += fs.statSync(full).size;
        } catch {
          // ignore an unreadable file
        }
      }
    }
  }
  return total;
}

/** Read a Coopanion figure directory and a possible library ownership marker. */
export function inspectPack(dirName, figuresDir) {
  const dir = path.join(figuresDir, dirName);
  if (!fs.existsSync(dir)) return null;
  const manifest = readPackManifest(dir);
  if (!manifest) return null;
  let marker = null;
  const markerPath = path.join(dir, MARKER_FILE);
  if (fs.existsSync(markerPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
      if (parsed && parsed.owner === MARKER_OWNER) marker = parsed;
    } catch {
      marker = null;
    }
  }
  const id = typeof manifest.id === 'string' ? manifest.id : dirName;
  return {
    figureId: id,
    dirName,
    dir,
    version: typeof manifest.version === 'string' ? manifest.version : null,
    name: manifest.name ?? null,
    managed: Boolean(marker),
    marker,
    sizeBytes: dirSizeSync(dir),
  };
}

export function listInstalled(figuresDir) {
  if (!figuresDir || !fs.existsSync(figuresDir)) return [];
  const entries = [];
  for (const entry of fs.readdirSync(figuresDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.')) continue;
    const item = inspectPack(entry.name, figuresDir);
    if (item) entries.push(item);
  }
  entries.sort((a, b) => (a.name?.zh || a.figureId).localeCompare(b.name?.zh || b.figureId));
  return entries;
}

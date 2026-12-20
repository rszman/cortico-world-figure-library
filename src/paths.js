/** Find the user's Coopanion persona data and figure directories. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSON5 from 'json5';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function isDirSync(value) {
  try {
    return fs.statSync(value).isDirectory();
  } catch {
    return false;
  }
}

function realOrSelf(value) {
  try {
    return fs.realpathSync.native(value);
  } catch {
    return path.resolve(value);
  }
}

function personaConfig(homeDir, persona) {
  const configPath = path.join(homeDir, persona, 'config.json');
  if (!fs.existsSync(configPath)) return { config: null, activeFigure: null, error: null };
  try {
    const raw = fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '');
    let config;
    try {
      config = JSON5.parse(raw);
    } catch {
      config = JSON.parse(raw);
    }
    const active = config?.worlds?.['desktop-pet']?.skin?.figure
      ?? config?.skin?.figure
      ?? null;
    return {
      config,
      activeFigure: typeof active === 'string' && active ? active : null,
      error: null,
      displayName: typeof config?.displayName === 'string' ? config.displayName : null,
    };
  } catch (err) {
    return { config: null, activeFigure: null, error: err?.message || String(err) };
  }
}

function scanHomeRoot(root, out) {
  const homeDir = path.join(root, 'home');
  if (!isDirSync(homeDir)) return;
  let entries = [];
  try {
    entries = fs.readdirSync(homeDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const personaHome = path.join(homeDir, entry.name);
    const figuresDir = path.join(personaHome, 'data', 'figures');
    if (!isDirSync(figuresDir)) continue;
    const cfg = personaConfig(homeDir, entry.name);
    out.push({
      persona: entry.name,
      homeDir: personaHome,
      figuresDir: realOrSelf(figuresDir),
      activeFigure: cfg.activeFigure,
      activeFigureError: cfg.error,
      displayName: cfg.displayName,
      config: cfg.config ? true : false,
    });
  }
}

function candidateStarts(extraStarts = [], {
  platform = process.platform,
  homedir = os.homedir(),
  env = process.env,
} = {}) {
  const starts = [
    PACKAGE_ROOT,
    process.cwd(),
    path.dirname(process.execPath),
    process.resourcesPath,
    env.COOPANION_DATA_DIR,
    env.COOPANION_DATA,
    // Coopanion exports these for its worlds on every desktop platform.
    env.CORTICO_HOME && path.dirname(env.CORTICO_HOME),
    env.CORTICO_EXTENSIONS_DIR && path.dirname(env.CORTICO_EXTENSIONS_DIR),
    ...extraStarts,
  ];
  if (env.APPDATA) {
    starts.push(path.join(env.APPDATA, 'Coopanion', 'data'));
    starts.push(path.join(env.APPDATA, 'Cortico', 'data'));
  }
  if (platform === 'darwin') {
    // Electron's default macOS userData parent; Coopanion may also use its
    // portable `<app>/data` layout, which discoverFigures() reaches by walking up.
    for (const name of ['Coopanion', 'Cortico']) {
      starts.push(path.join(homedir, 'Library', 'Application Support', name));
      starts.push(path.join(homedir, 'Library', 'Application Support', name, 'data'));
    }
  }
  if (platform === 'linux') {
    const configHome = env.XDG_CONFIG_HOME
      ? path.resolve(env.XDG_CONFIG_HOME)
      : path.join(homedir, '.config');
    const dataHome = env.XDG_DATA_HOME
      ? path.resolve(env.XDG_DATA_HOME)
      : path.join(homedir, '.local', 'share');
    for (const name of ['Coopanion', 'Cortico']) {
      starts.push(path.join(configHome, name));
      starts.push(path.join(configHome, name, 'data'));
      starts.push(path.join(dataHome, name));
      starts.push(path.join(dataHome, name, 'data'));
    }
  }
  return [...new Set(starts.filter(Boolean).map((p) => path.resolve(String(p))))];
}

/**
 * Discover every `<data>/home/<persona>/data/figures` directory reachable from
 * the extension package / app executable / known application-data locations.
 * Also checks `<data>/data/home` (some portable layouts).
 */
export function discoverFigures(extraStarts = [], options = {}) {
  const found = new Map();
  for (const start of candidateStarts(extraStarts, options)) {
    let dir = start;
    for (let depth = 0; depth <= 10; depth += 1) {
      if (isDirSync(dir)) {
        const direct = [];
        scanHomeRoot(dir, direct);
        for (const item of direct) {
          const key = `${realOrSelf(item.homeDir)}|${item.persona}`;
          if (!found.has(key)) found.set(key, item);
        }
        const nested = path.join(dir, 'data');
        if (isDirSync(nested)) {
          const nestedOut = [];
          scanHomeRoot(nested, nestedOut);
          for (const item of nestedOut) {
            const key = `${realOrSelf(item.homeDir)}|${item.persona}`;
            if (!found.has(key)) found.set(key, item);
          }
        }
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  const list = [...found.values()];
  list.sort((a, b) => {
    if (a.persona === 'companion' && b.persona !== 'companion') return -1;
    if (b.persona === 'companion' && a.persona !== 'companion') return 1;
    return a.persona.localeCompare(b.persona);
  });
  return list;
}

export function findFiguresDir(personaId, extraStarts = []) {
  const all = discoverFigures(extraStarts);
  if (personaId) return all.find((item) => item.persona === personaId) || null;
  return all[0] || null;
}

export function publicFiguresInfo(extraStarts = []) {
  return discoverFigures(extraStarts).map((item) => ({
    persona: item.persona,
    figuresDir: item.figuresDir,
    homeDir: item.homeDir,
    activeFigure: item.activeFigure,
    activeFigureError: item.activeFigureError,
    displayName: item.displayName,
    configFound: item.config,
  }));
}

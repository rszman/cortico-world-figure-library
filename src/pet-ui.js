/**
 * Automatically install the optional Coopanion "表情 / 动作" panel in the
 * desktop-pet window.
 *
 * The frontend files are deliberately copied only after checking:
 *   1. the installed Coopanion version and desktop-pet package version;
 *   2. the SHA-256 of all four current frontend files are the unmodified
 *      Coopanion 0.2.30 originals;
 *   3. the bundled replacements match the recorded patch hashes.
 *
 * If any check fails, nothing is changed. Originals are backed up in the
 * extension data directory before the first replacement.
 */
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSET_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'pet-ui');
const MANIFEST_FILE = 'manifest.json';
const LOOKUP_LEVELS = 10;
const TARGET_PACKAGE = ['node_modules', 'cortico-world-desktop-pet', 'web'];

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function isDirectory(dir) {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function looksLikeCoopanionApp(dir) {
  return isFile(path.join(dir, ...TARGET_PACKAGE, 'pet-app.js'))
    && isFile(path.join(dir, 'package.json'));
}

/**
 * Locate the unpacked Coopanion app directory (the parent of `resources/app`
 * or of `build/cortico`). The extension runs inside Coopanion, so the
 * executable or the WorldContext repoRoot normally points at it. We only
 * return paths that actually contain the desktop-pet frontend.
 */
export function locateCoopanionAppRoot(ctx = {}) {
  const candidates = [];
  const seen = new Set();
  const add = (value) => {
    if (typeof value !== 'string' || !value.trim()) return;
    const abs = path.resolve(value);
    if (seen.has(abs)) return;
    seen.add(abs);
    candidates.push(abs);
  };
  const addAncestors = (value) => {
    if (typeof value !== 'string' || !value.trim()) return;
    let dir = path.resolve(value);
    for (let i = 0; i < LOOKUP_LEVELS; i += 1) {
      add(dir);
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  };

  // WorldContext.repoRoot is normally <app>/build/cortico in the unpacked app.
  addAncestors(ctx.repoRoot);
  // If the Core was started from resources/app/core/boot.ts, walk up from it.
  addAncestors(typeof process.argv[1] === 'string' ? path.dirname(process.argv[1]) : '');
  const exeDir = typeof process.execPath === 'string' ? path.dirname(process.execPath) : '';
  addAncestors(exeDir);
  if (exeDir) {
    add(path.join(exeDir, 'resources', 'app'));
    add(path.resolve(exeDir, '..', 'Resources', 'app'));
  }
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    add(path.join(process.resourcesPath, 'app'));
  }
  for (const name of ['CORTICO_APP_ROOT', 'CORTICO_APP_DIR']) {
    if (process.env[name]) add(process.env[name]);
  }

  for (const dir of candidates) {
    if (looksLikeCoopanionApp(dir)) return dir;
  }
  return null;
}

function readManifest(assetDir, manifest) {
  if (manifest && typeof manifest === 'object') return manifest;
  const loaded = readJson(path.join(assetDir, MANIFEST_FILE));
  if (!loaded || typeof loaded !== 'object') {
    throw new Error('表情动作面板补丁清单缺失或损坏。');
  }
  return loaded;
}

function targetDirectory(appRoot, manifest) {
  const relative = typeof manifest.target === 'string' ? manifest.target : path.join(...TARGET_PACKAGE);
  return path.resolve(appRoot, ...relative.split(/[\\/]+/).filter(Boolean));
}

function readTargetState(targetDir, manifest) {
  const entries = Object.entries(manifest.files ?? {});
  if (entries.length === 0) throw new Error('表情动作面板补丁清单没有文件。');
  const files = new Map();
  for (const [name, record] of entries) {
    const file = path.join(targetDir, name);
    let buffer;
    try {
      buffer = fs.readFileSync(file);
    } catch {
      return { files, missing: name };
    }
    files.set(name, { file, buffer, hash: sha256(buffer), record });
  }
  return { files, missing: null };
}

function writeReplacement(target, data) {
  const dir = path.dirname(target);
  const temp = path.join(dir, `.${path.basename(target)}.emote-panel-${process.pid}-${randomBytes(4).toString('hex')}.tmp`);
  fs.writeFileSync(temp, data);
  try {
    fs.renameSync(temp, target);
  } catch (renameError) {
    try { fs.rmSync(temp, { force: true }); } catch { /* ignore cleanup failure */ }
    try {
      // Windows can refuse to replace a file opened by the pet process. The
      // ordinary write below still applies to files that are not locked.
      fs.writeFileSync(target, data);
    } catch {
      throw renameError;
    }
  }
}

function backupRoot(dataDir) {
  const root = dataDir || path.join(os.homedir(), '.cortico-world-figure-library', 'figure-library');
  return path.join(root, 'pet-ui-backups');
}

function applyPatch(appRoot, appVersion, petVersion, manifest, dataDir, assetDir) {
  const targetDir = targetDirectory(appRoot, manifest);
  const current = readTargetState(targetDir, manifest);
  if (current.missing) {
    return {
      status: 'unsupported',
      appRoot,
      appVersion,
      desktopPetVersion: petVersion,
      patchVersion: manifest.version,
      reason: `未找到前端文件：${current.missing}`,
    };
  }

  const states = [...current.files.values()].map((entry) => {
    if (entry.hash === entry.record.patched) return 'patched';
    if (entry.hash === entry.record.original) return 'original';
    return `unknown:${entry.hash}`;
  });
  if (states.every((state) => state === 'patched')) {
    return {
      status: 'installed',
      appRoot,
      appVersion,
      desktopPetVersion: petVersion,
      patchVersion: manifest.version,
    };
  }
  if (!states.every((state) => state === 'original')) {
    return {
      status: 'incompatible',
      appRoot,
      appVersion,
      desktopPetVersion: petVersion,
      patchVersion: manifest.version,
      reason: '当前 Coopanion 前端文件既不是原始 0.2.30 版本，也不是本扩展的补丁版本；未做任何修改。',
    };
  }

  let backupDir = null;
  try {
    const root = backupRoot(dataDir);
    fs.mkdirSync(root, { recursive: true });
    backupDir = fs.mkdtempSync(path.join(root, 'backup-'));
    for (const [name, entry] of current.files) {
      fs.copyFileSync(entry.file, path.join(backupDir, name));
    }
    fs.writeFileSync(path.join(backupDir, 'backup.json'), `${JSON.stringify({
      createdAt: new Date().toISOString(),
      appRoot,
      appVersion,
      desktopPetVersion: petVersion,
      patchVersion: manifest.version,
      files: Object.fromEntries([...current.files].map(([name, entry]) => [name, {
        original: entry.record.original,
        replacedWith: entry.record.patched,
      }])),
    }, null, 2)}\n`);

    for (const [name, record] of Object.entries(manifest.files)) {
      const source = path.join(assetDir, 'files', name);
      const data = fs.readFileSync(source);
      if (sha256(data) !== record.patched) {
        throw new Error(`内置表情动作面板文件校验失败：${name}`);
      }
      writeReplacement(current.files.get(name).file, data);
    }
    for (const [name, entry] of current.files) {
      const after = sha256(fs.readFileSync(entry.file));
      if (after !== entry.record.patched) throw new Error(`表情动作面板文件写入后校验失败：${name}`);
    }
  } catch (error) {
    // Restore best-effort originals so a partial write cannot leave a broken UI.
    let restoreError = null;
    for (const [name, entry] of current.files) {
      try {
        writeReplacement(entry.file, entry.buffer);
      } catch (failure) {
        restoreError = failure;
        void name;
      }
    }
    const suffix = restoreError ? `；回滚失败：${restoreError instanceof Error ? restoreError.message : String(restoreError)}` : '；已回滚原文件';
    return {
      status: 'error',
      appRoot,
      appVersion,
      desktopPetVersion: petVersion,
      patchVersion: manifest.version,
      backupDir,
      reason: `${error instanceof Error ? error.message : String(error)}${suffix}`,
    };
  }

  return {
    status: 'installed-now',
    appRoot,
    appVersion,
    desktopPetVersion: petVersion,
    patchVersion: manifest.version,
    backupDir,
  };
}

/**
 * Ensure the emote panel matches the current Coopanion app.
 * Returns a status object; unexpected I/O errors during the preflight checks
 * throw and are caught by the extension so a patch problem never prevents the
 * model library itself from working.
 */
export function ensurePetUiPatch({
  ctx = {}, dataDir, appRoot, assetDir = ASSET_DIR, manifest = null,
} = {}) {
  const resolvedManifest = readManifest(assetDir, manifest);
  const resolvedRoot = appRoot || locateCoopanionAppRoot(ctx);
  if (!resolvedRoot) {
    return {
      status: 'unsupported',
      appRoot: null,
      appVersion: null,
      desktopPetVersion: null,
      patchVersion: resolvedManifest.version,
      reason: '未找到本机 Coopanion 安装目录，或当前安装不是可修改的 0.2.30 版。',
    };
  }
  const appPkg = readJson(path.join(resolvedRoot, 'package.json'));
  const appVersion = typeof appPkg?.version === 'string' ? appPkg.version : null;
  if (appVersion !== resolvedManifest.coopanionVersion) {
    return {
      status: 'version-mismatch',
      appRoot: resolvedRoot,
      appVersion,
      desktopPetVersion: null,
      patchVersion: resolvedManifest.version,
      reason: `当前 Coopanion 版本是 ${appVersion || '未知'}，表情动作面板当前只适配 ${resolvedManifest.coopanionVersion}。`,
    };
  }
  const petPkg = readJson(path.join(resolvedRoot, ...TARGET_PACKAGE, '..', 'package.json'));
  const petVersion = typeof petPkg?.version === 'string' ? petPkg.version : null;
  if (petVersion && resolvedManifest.desktopPetVersion && petVersion !== resolvedManifest.desktopPetVersion) {
    return {
      status: 'version-mismatch',
      appRoot: resolvedRoot,
      appVersion,
      desktopPetVersion: petVersion,
      patchVersion: resolvedManifest.version,
      reason: `当前桌面宠物包版本是 ${petVersion}，表情动作面板当前只适配 ${resolvedManifest.desktopPetVersion}。`,
    };
  }
  return applyPatch(resolvedRoot, appVersion, petVersion, resolvedManifest, dataDir, assetDir);
}

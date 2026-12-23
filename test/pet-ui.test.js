import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensurePetUiPatch, locateCoopanionAppRoot } from '../src/pet-ui.js';

const FILES = ['pet-app.js', 'pet.css', 'pet.html', 'ui.js'];

function hash(data) {
  return createHash('sha256').update(data).digest('hex');
}

function makeFixture({ appVersion = '0.2.30', petVersion = '0.2.0' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'figure-library-pet-ui-'));
  const app = path.join(root, 'app');
  const web = path.join(app, 'node_modules', 'cortico-world-desktop-pet', 'web');
  const assetDir = path.join(root, 'assets');
  const dataDir = path.join(root, 'data');
  fs.mkdirSync(web, { recursive: true });
  fs.mkdirSync(path.join(app, 'build', 'cortico'), { recursive: true });
  fs.mkdirSync(path.join(assetDir, 'files'), { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });

  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'coopanion', version: appVersion }));
  fs.writeFileSync(path.join(app, 'node_modules', 'cortico-world-desktop-pet', 'package.json'), JSON.stringify({ name: 'cortico-world-desktop-pet', version: petVersion }));

  const manifest = { name: 'test-panel', version: '9.9.9', coopanionVersion: '0.2.30', desktopPetVersion: '0.2.0', target: 'node_modules/cortico-world-desktop-pet/web', files: {} };
  for (const name of FILES) {
    const original = Buffer.from(`ORIGINAL ${name}\n`);
    const patched = Buffer.from(`PATCHED ${name}\n`);
    fs.writeFileSync(path.join(web, name), original);
    fs.writeFileSync(path.join(assetDir, 'files', name), patched);
    manifest.files[name] = { original: hash(original), patched: hash(patched), bytes: patched.length };
  }
  return {
    root,
    app,
    web,
    assetDir,
    dataDir,
    manifest,
    repoRoot: path.join(app, 'build', 'cortico'),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test('locates the unpacked Coopanion app from WorldContext.repoRoot', () => {
  const fixture = makeFixture();
  try {
    assert.equal(locateCoopanionAppRoot({ repoRoot: fixture.repoRoot }), fixture.app);
  } finally {
    fixture.cleanup();
  }
});

test('installs the emote panel, backs up originals, and is idempotent', () => {
  const fixture = makeFixture();
  try {
    const first = ensurePetUiPatch({
      ctx: { repoRoot: fixture.repoRoot }, dataDir: fixture.dataDir, assetDir: fixture.assetDir, manifest: fixture.manifest,
    });
    assert.equal(first.status, 'installed-now');
    for (const name of FILES) assert.equal(fs.readFileSync(path.join(fixture.web, name), 'utf8'), `PATCHED ${name}\n`);
    assert.ok(first.backupDir);
    assert.ok(fs.existsSync(path.join(first.backupDir, 'backup.json')));
    for (const name of FILES) assert.equal(fs.readFileSync(path.join(first.backupDir, name), 'utf8'), `ORIGINAL ${name}\n`);

    const second = ensurePetUiPatch({
      ctx: { repoRoot: fixture.repoRoot }, dataDir: fixture.dataDir, assetDir: fixture.assetDir, manifest: fixture.manifest,
    });
    assert.equal(second.status, 'installed');
    assert.equal(second.backupDir, undefined);
  } finally {
    fixture.cleanup();
  }
});

test('does not patch when Coopanion or desktop-pet versions differ', () => {
  for (const versions of [{ appVersion: '0.2.29' }, { petVersion: '0.2.1' }]) {
    const fixture = makeFixture(versions);
    try {
      const result = ensurePetUiPatch({
        ctx: { repoRoot: fixture.repoRoot }, dataDir: fixture.dataDir, assetDir: fixture.assetDir, manifest: fixture.manifest,
      });
      assert.equal(result.status, 'version-mismatch');
      for (const name of FILES) assert.equal(fs.readFileSync(path.join(fixture.web, name), 'utf8'), `ORIGINAL ${name}\n`);
    } finally {
      fixture.cleanup();
    }
  }
});

test('leaves modified or unknown frontend files untouched', () => {
  const fixture = makeFixture();
  try {
    fs.writeFileSync(path.join(fixture.web, 'ui.js'), 'SOMEONE ELSE\n');
    const result = ensurePetUiPatch({
      ctx: { repoRoot: fixture.repoRoot }, dataDir: fixture.dataDir, assetDir: fixture.assetDir, manifest: fixture.manifest,
    });
    assert.equal(result.status, 'incompatible');
    assert.equal(fs.readFileSync(path.join(fixture.web, 'ui.js'), 'utf8'), 'SOMEONE ELSE\n');
    assert.equal(fs.readFileSync(path.join(fixture.web, 'pet-app.js'), 'utf8'), 'ORIGINAL pet-app.js\n');
  } finally {
    fixture.cleanup();
  }
});

test('reports unsupported when no Coopanion app can be located', () => {
  const missing = ensurePetUiPatch({ ctx: { repoRoot: path.join(os.tmpdir(), 'no-such-figure-library-app') } });
  assert.equal(missing.status, 'unsupported');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import { installModel } from '../src/installer.js';
import { MARKER_FILE, MARKER_OWNER, listInstalled } from '../src/figures.js';

function makePack(id, version, extras = {}) {
  const manifest = {
    manifest: 2,
    api: 2,
    id,
    version,
    name: { zh: `测试 ${id}`, en: `Test ${id}` },
    entry: 'figure.js',
    export: 'createTestBody',
    model: 'model.json',
    axes: [{ id: 'form', options: [{ id: 'default', name: { zh: '默认' } }] }],
    presets: [{ id: 'default', pick: { form: 'default' }, name: { zh: '默认' } }],
  };
  const entries = {
    'figure.json': strToU8(JSON.stringify(manifest, null, 2)),
    'figure.js': strToU8('export function createTestBody() { return {}; }\n'),
    'model.json': strToU8('{}\n'),
    'thumbs/default.png': new Uint8Array([1, 2, 3, 4]),
  };
  for (const [name, data] of Object.entries(extras)) {
    entries[name] = typeof data === 'string' ? strToU8(data) : data;
  }
  return Buffer.from(zipSync(entries, { level: 4 }));
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function makeFigure(id, version, archive, pack, extra = {}) {
  return {
    id,
    version,
    archive,
    mirrors: [],
    sha256: sha256(pack),
    bytes: pack.length,
    changelog: [],
    credits: [],
    author: 'tester',
    license: 'test',
    ...extra,
  };
}

function makeTarget(root) {
  const figuresDir = path.join(root, 'home', 'persona', 'data', 'figures');
  const dataDir = path.join(root, 'extdata');
  mkdirSync(figuresDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  return { root, figuresDir, dataDir, target: { persona: 'persona', figuresDir } };
}

async function serve(routes) {
  const server = http.createServer((req, res) => {
    const route = routes[req.url];
    if (!route) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const body = Buffer.isBuffer(route) ? route : Buffer.from(route);
    res.writeHead(200, {
      'content-type': 'application/zip',
      'content-length': body.length,
    });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function installArgs({ figure, target, dataDir, activeFigure = 'other', replaceExternal = false, signal }) {
  return {
    figure,
    character: { id: 'test-character', name: { zh: '测试人物' } },
    model: { id: 'standard-2d', name: { zh: '标准 2D' } },
    target,
    persona: target.persona,
    dataDir,
    activeFigure,
    replaceExternal,
    task: { id: 'test-task', stage: 'queued', bytesDone: 0, bytesTotal: 0 },
    signal,
  };
}

test('installs, backs up and updates a managed pack; active updates are blocked', async () => {
  const pack1 = makePack('test-figure', '1.0.0');
  const pack2 = makePack('test-figure', '2.0.0');
  const pack3 = makePack('test-figure', '3.0.0');
  const server = await serve({ '/one.zip': pack1, '/two.zip': pack2, '/three.zip': pack3 });
  const env = makeTarget(mkdtempSync(path.join(os.tmpdir(), 'cfl-install-')));
  try {
    const base = `http://127.0.0.1:${server.port}`;
    const figure1 = makeFigure('test-figure', '1.0.0', `${base}/one.zip`, pack1);
    const result1 = await installModel(installArgs({ figure: figure1, ...env }));
    assert.equal(result1.version, '1.0.0');
    assert.equal(result1.figureId, 'test-figure');
    assert.ok(existsSync(path.join(result1.targetDir, MARKER_FILE)));
    const marker1 = JSON.parse(readFileSync(path.join(result1.targetDir, MARKER_FILE), 'utf8'));
    assert.equal(marker1.owner, MARKER_OWNER);
    assert.equal(marker1.version, '1.0.0');
    assert.equal(listInstalled(env.figuresDir).length, 1);
    assert.equal(listInstalled(env.figuresDir)[0].managed, true);

    const figure2 = makeFigure('test-figure', '2.0.0', `${base}/two.zip`, pack2);
    const result2 = await installModel(installArgs({ figure: figure2, ...env }));
    assert.equal(result2.version, '2.0.0');
    assert.ok(result2.backupDir);
    assert.ok(existsSync(result2.backupDir));
    const backupManifest = JSON.parse(readFileSync(path.join(result2.backupDir, 'figure.json'), 'utf8'));
    assert.equal(backupManifest.version, '1.0.0');
    const marker2 = JSON.parse(readFileSync(path.join(result2.targetDir, MARKER_FILE), 'utf8'));
    assert.equal(marker2.version, '2.0.0');

    const figure3 = makeFigure('test-figure', '3.0.0', `${base}/three.zip`, pack3);
    await assert.rejects(
      () => installModel(installArgs({ figure: figure3, ...env, activeFigure: 'test-figure' })),
      (err) => err.code === 'EACTIVE',
    );
    const markerAfterActiveFailure = JSON.parse(readFileSync(path.join(result2.targetDir, MARKER_FILE), 'utf8'));
    assert.equal(markerAfterActiveFailure.version, '2.0.0');

    await assert.rejects(
      () => installModel(installArgs({ figure: figure2, ...env })),
      (err) => err.code === 'ENOUPDATE',
    );
  } finally {
    await server.close();
    rmSync(env.root, { recursive: true, force: true });
  }
});

test('requires confirmation to replace an external same-id pack and backs it up', async () => {
  const pack = makePack('external-figure', '1.0.0');
  const server = await serve({ '/pack.zip': pack });
  const env = makeTarget(mkdtempSync(path.join(os.tmpdir(), 'cfl-external-')));
  try {
    const externalDir = path.join(env.figuresDir, 'external-figure');
    mkdirSync(externalDir, { recursive: true });
    writeFileSync(path.join(externalDir, 'figure.json'), JSON.stringify({
      id: 'external-figure', version: '0.9.0', entry: 'figure.js',
    }));
    writeFileSync(path.join(externalDir, 'figure.js'), '// external');
    writeFileSync(path.join(externalDir, 'model.json'), '{}');

    const base = `http://127.0.0.1:${server.port}`;
    const figure = makeFigure('external-figure', '1.0.0', `${base}/pack.zip`, pack);
    await assert.rejects(
      () => installModel(installArgs({ figure, ...env })),
      (err) => err.code === 'EEXISTS',
    );
    assert.equal(JSON.parse(readFileSync(path.join(externalDir, 'figure.json'), 'utf8')).version, '0.9.0');
    assert.ok(!existsSync(path.join(externalDir, MARKER_FILE)));

    const result = await installModel(installArgs({ figure, ...env, replaceExternal: true }));
    assert.ok(existsSync(path.join(result.targetDir, MARKER_FILE)));
    assert.equal(JSON.parse(readFileSync(path.join(result.targetDir, 'figure.json'), 'utf8')).version, '1.0.0');
    assert.ok(result.backupDir);
    assert.equal(JSON.parse(readFileSync(path.join(result.backupDir, 'figure.json'), 'utf8')).version, '0.9.0');
  } finally {
    await server.close();
    rmSync(env.root, { recursive: true, force: true });
  }
});

test('falls back to a mirror when the primary archive fails', async () => {
  const pack = makePack('mirror-figure', '1.0.0');
  const server = await serve({ '/mirror.zip': pack });
  const env = makeTarget(mkdtempSync(path.join(os.tmpdir(), 'cfl-mirror-')));
  try {
    const base = `http://127.0.0.1:${server.port}`;
    const figure = makeFigure('mirror-figure', '1.0.0', `${base}/missing.zip`, pack, {
      mirrors: [`${base}/mirror.zip`],
    });
    const result = await installModel(installArgs({ figure, ...env }));
    assert.equal(result.version, '1.0.0');
    assert.ok(existsSync(path.join(result.targetDir, MARKER_FILE)));
  } finally {
    await server.close();
    rmSync(env.root, { recursive: true, force: true });
  }
});

test('rejects a wrong SHA-256 and leaves no installed pack', async () => {
  const pack = makePack('bad-hash-figure', '1.0.0');
  const server = await serve({ '/pack.zip': pack });
  const env = makeTarget(mkdtempSync(path.join(os.tmpdir(), 'cfl-hash-')));
  try {
    const base = `http://127.0.0.1:${server.port}`;
    const figure = makeFigure('bad-hash-figure', '1.0.0', `${base}/pack.zip`, pack, {
      sha256: '0'.repeat(64),
    });
    await assert.rejects(
      () => installModel(installArgs({ figure, ...env })),
      (err) => err.code === 'EDOWNLOAD' && /SHA-256/.test(err.message),
    );
    assert.ok(!existsSync(path.join(env.figuresDir, 'bad-hash-figure')));
  } finally {
    await server.close();
    rmSync(env.root, { recursive: true, force: true });
  }
});

test('rejects zip entries that escape the pack directory', async () => {
  const pack = makePack('unsafe-figure', '1.0.0', { '../evil.txt': 'nope' });
  const server = await serve({ '/unsafe.zip': pack });
  const env = makeTarget(mkdtempSync(path.join(os.tmpdir(), 'cfl-unsafe-')));
  try {
    const base = `http://127.0.0.1:${server.port}`;
    const figure = makeFigure('unsafe-figure', '1.0.0', `${base}/unsafe.zip`, pack);
    await assert.rejects(
      () => installModel(installArgs({ figure, ...env })),
      (err) => err.code === 'EUNSAFEZIP',
    );
    assert.ok(!existsSync(path.join(env.figuresDir, 'unsafe-figure')));
    assert.ok(!existsSync(path.join(env.root, 'home', 'persona', 'data', 'evil.txt')));
  } finally {
    await server.close();
    rmSync(env.root, { recursive: true, force: true });
  }
});

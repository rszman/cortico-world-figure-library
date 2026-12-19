import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverFigures } from '../src/paths.js';

test('discovers a persona figures directory and reads the active figure from config.json', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'cfl-paths-'));
  try {
    const persona = path.join(root, 'home', 'TestPersona');
    const figures = path.join(persona, 'data', 'figures');
    mkdirSync(figures, { recursive: true });
    // JSON5-style trailing commas are accepted by the real Coopanion config too.
    writeFileSync(path.join(persona, 'config.json'), `{
      "displayName": "测试人格",
      "worlds": {
        "desktop-pet": {
          "skin": { "figure": "test-figure" },
        },
      },
    }`, 'utf8');
    const found = discoverFigures([root]);
    assert.equal(found.length, 1);
    assert.equal(found[0].persona, 'TestPersona');
    assert.equal(found[0].figuresDir, figures);
    assert.equal(found[0].activeFigure, 'test-figure');
    assert.equal(found[0].displayName, '测试人格');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('returns an empty list when there are no figures directories', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'cfl-paths-empty-'));
  try {
    mkdirSync(path.join(root, 'home', 'EmptyPersona', 'data'), { recursive: true });
    assert.deepEqual(discoverFigures([root]), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

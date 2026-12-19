import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { FigureLibraryWorld } from '../src/world.js';
import { DEFAULT_CATALOG_URL, DEFAULT_CATALOG_FALLBACKS } from '../src/config.js';

test('default catalog lookup tries GitHub first and falls back to mirrors', () => {
  const world = new FigureLibraryWorld({ dataDir: path.join(os.tmpdir(), 'cfl-fallback-config') });
  const candidates = world.resolveCatalogCandidates();
  assert.equal(candidates.primary, DEFAULT_CATALOG_URL);
  assert.equal(candidates.urls[0], DEFAULT_CATALOG_URL);
  assert.ok(candidates.urls.length >= 3);
  for (const fallback of DEFAULT_CATALOG_FALLBACKS) assert.ok(candidates.urls.includes(fallback));
  assert.ok(candidates.urls.some((url) => url.includes('ghproxy.net')));
  assert.ok(candidates.urls.some((url) => url.includes('jsdelivr.net')));
});

test('a user-configured catalog URL is used alone', () => {
  const world = new FigureLibraryWorld({ dataDir: path.join(os.tmpdir(), 'cfl-fallback-custom') });
  world.settings.catalogUrl = 'https://mirror.example.com/catalog.json';
  const candidates = world.resolveCatalogCandidates();
  assert.deepEqual(candidates, {
    primary: 'https://mirror.example.com/catalog.json',
    urls: ['https://mirror.example.com/catalog.json'],
  });
});

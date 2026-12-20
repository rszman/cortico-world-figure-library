import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCatalog, findModel } from '../src/catalog.js';

function exampleCatalog() {
  return {
    schema: 1,
    title: '测试目录',
    updatedAt: '2026-12-20T00:00:00.000Z',
    characters: [{
      id: 'test-character',
      name: { zh: '测试人物', en: 'Test Character' },
      description: { zh: '测试说明' },
      cover: 'https://example.com/cover.png',
      coverMirrors: ['https://mirror.example.com/cover.png'],
      poster: 'https://example.com/poster.png',
      posterMirrors: ['https://mirror.example.com/poster.png'],
      models: [{
        id: 'standard-2d',
        name: { zh: '标准 2D', en: 'Standard 2D' },
        figure: {
          id: 'test-figure',
          version: '1.0.0',
          archive: 'https://example.com/test-figure.zip',
          sha256: 'a'.repeat(64),
          bytes: 1234,
          mirrors: ['https://mirror.example.com/test-figure.zip'],
          changelog: [{ version: '1.0.0', date: '2026-12-20', notes: { zh: '首次发布' } }],
          author: 'tester',
          source: 'https://example.com/source',
          license: '非官方粉丝模型',
          credits: [{ role: '角色原设', name: 'Original Author' }],
        },
        branches: [{
          id: 'disguise',
          name: { zh: '伪装', en: 'Disguise' },
          description: { zh: '日常形态' },
          preview: 'https://example.com/preview.png',
          previewMirrors: ['https://mirror.example.com/preview.png'],
          axis: 'form',
          option: 'disguise',
        }],
      }],
    }],
  };
}

test('normalizes a valid catalog, including branch mapping', () => {
  const catalog = normalizeCatalog(exampleCatalog());
  assert.equal(catalog.characters.length, 1);
  const found = findModel(catalog, 'test-character', 'standard-2d');
  assert.ok(found);
  assert.equal(found.model.figure.id, 'test-figure');
  assert.deepEqual(found.model.figure.mirrors, ['https://mirror.example.com/test-figure.zip']);
  assert.equal(found.model.branches[0].axis, 'form');
  assert.equal(found.model.branches[0].option, 'disguise');
  assert.deepEqual(found.model.branches[0].previewMirrors, ['https://mirror.example.com/preview.png']);
  assert.deepEqual(catalog.characters[0].coverMirrors, ['https://mirror.example.com/cover.png']);
  assert.equal(catalog.characters[0].poster, 'https://example.com/poster.png');
  assert.deepEqual(catalog.characters[0].posterMirrors, ['https://mirror.example.com/poster.png']);
  assert.equal(found.model.figure.sha256, 'a'.repeat(64));
});

test('rejects duplicate figure ids across the whole catalog', () => {
  const raw = exampleCatalog();
  const second = structuredClone(raw.characters[0].models[0]);
  second.id = 'duplicate-model';
  raw.characters[0].models.push(second);
  assert.throws(() => normalizeCatalog(raw), /figure\.id 重复/);
});

test('rejects invalid archive URLs and malformed hashes', () => {
  const badUrl = exampleCatalog();
  badUrl.characters[0].models[0].figure.archive = 'http://example.com/file.zip';
  assert.throws(() => normalizeCatalog(badUrl), /下载地址不安全/);

  const badHash = exampleCatalog();
  badHash.characters[0].models[0].figure.sha256 = 'not-a-sha';
  assert.throws(() => normalizeCatalog(badHash), /SHA-256/);
});

test('rejects unsupported schema versions', () => {
  const raw = exampleCatalog();
  raw.schema = 2;
  assert.throws(() => normalizeCatalog(raw), /不支持的模型目录版本/);
});

test('normalizes optional categories and character category ids', () => {
  const raw = exampleCatalog();
  raw.categories = [{ id: 'mita', name: { zh: '米塔', en: 'Mita' } }];
  raw.characters[0].category = 'mita';
  const catalog = normalizeCatalog(raw);
  assert.deepEqual(catalog.categories, raw.categories);
  assert.equal(catalog.characters[0].category, 'mita');
});

test('keeps ungrouped legacy catalogs readable', () => {
  const catalog = normalizeCatalog(exampleCatalog());
  assert.deepEqual(catalog.categories, []);
  assert.equal(catalog.characters[0].category, null);
});

test('rejects duplicate and undefined categories', () => {
  const raw = exampleCatalog();
  raw.categories = [
    { id: 'mita', name: '米塔' },
    { id: 'mita', name: '另一个米塔' },
  ];
  assert.throws(() => normalizeCatalog(raw), /大类 id 重复/);

  const unknown = exampleCatalog();
  unknown.categories = [{ id: 'mita', name: '米塔' }];
  unknown.characters[0].category = 'missing';
  assert.throws(() => normalizeCatalog(unknown), /大类未定义/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ImageLoader } from '../src/images.js';
import { FigureLibraryWorld } from '../src/world.js';

// 1x1 transparent PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

async function withServer(handler, run) {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`, hits);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('fetches an image and returns a PNG data URL', async () => {
  await withServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.end(PNG);
  }, async (base) => {
    const image = await new ImageLoader({ timeoutMs: 3000 }).load({ urls: [`${base}/cover.png`] });
    assert.equal(image.contentType, 'image/png');
    assert.equal(image.bytes, PNG.length);
    assert.equal(image.dataUrl, `data:image/png;base64,${PNG.toString('base64')}`);
  });
});

test('falls back across image sources', async () => {
  await withServer((req, res) => {
    if (req.url === '/ok.png') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(PNG);
    } else {
      res.writeHead(404);
      res.end('missing');
    }
  }, async (base) => {
    const image = await new ImageLoader({ timeoutMs: 3000 }).load({ urls: [`${base}/missing.png`, `${base}/ok.png`] });
    assert.equal(image.sourceUrl, `${base}/ok.png`);
    assert.match(image.dataUrl, /^data:image\/png;base64,/);
  });
});

test('caches a fetched image by source URL', async () => {
  await withServer((req, res) => {
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(PNG);
  }, async (base, hits) => {
    const loader = new ImageLoader({ timeoutMs: 3000 });
    const urls = [`${base}/missing.png`, `${base}/ok.png`];
    // The fake server returns 200 for every path, so use only the successful path
    // for cache verification.
    const ok = [`${base}/ok.png`];
    await loader.load({ urls: ok });
    const count = hits.length;
    await loader.load({ urls: urls }); // a cached match wins before any new fetch
    await loader.load({ urls: ok });
    assert.equal(hits.length, count);
    assert.equal(count, 1);
  });
});

test('rejects non-image responses', async () => {
  await withServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('not an image');
  }, async (base) => {
    await assert.rejects(
      new ImageLoader({ timeoutMs: 3000 }).load({ urls: [`${base}/text`] }),
      /不是支持的图片格式|图片读取失败/,
    );
  });
});

test('rejects unsafe or missing image sources', async () => {
  const loader = new ImageLoader({ timeoutMs: 3000 });
  await assert.rejects(loader.load({ urls: ['http://example.com/image.png'] }), /没有可用的图片地址/);
  await assert.rejects(loader.load({ urls: [] }), /没有可用的图片地址/);
});

test('the World panel RPC exposes image data', async () => {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'cfl-image-rpc-'));
  try {
    await withServer((req, res) => {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(PNG);
    }, async (base) => {
      const world = new FigureLibraryWorld({ dataDir });
      const result = await world.invoke('library', 'image', [{ urls: [`${base}/poster.png`] }]);
      assert.match(result.dataUrl, /^data:image\/png;base64,/);
      assert.equal(result.bytes, PNG.length);
      const cacheDir = path.join(dataDir, 'figure-library', 'image-cache');
      assert.ok(readdirSync(cacheDir).length >= 1);
    });
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('prefers a bundled local image over the network', async () => {
  const assets = mkdtempSync(path.join(os.tmpdir(), 'cfl-local-assets-'));
  try {
    mkdirSync(path.join(assets, 'crazy-mita'), { recursive: true });
    writeFileSync(path.join(assets, 'crazy-mita', 'poster.png'), PNG);
    writeFileSync(path.join(assets, 'manifest.json'), JSON.stringify({
      images: {
        'http://127.0.0.1:1/local-poster.png': 'crazy-mita/poster.png',
      },
    }));
    const loader = new ImageLoader({ assetDir: assets, timeoutMs: 100 });
    const result = await loader.load({ urls: ['http://127.0.0.1:1/local-poster.png'] });
    assert.equal(result.bytes, PNG.length);
    assert.match(result.dataUrl, /^data:image\/png;base64,/);
  } finally {
    rmSync(assets, { recursive: true, force: true });
  }
});

test('persists a fetched image on disk and serves it after a restart', async () => {
  const cacheDir = mkdtempSync(path.join(os.tmpdir(), 'cfl-image-cache-'));
  let hits = 0;
  try {
    await withServer((req, res) => {
      hits += 1;
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(PNG);
    }, async (base) => {
      const url = `${base}/cover.png`;
      const first = new ImageLoader({ timeoutMs: 3000, cacheDir });
      const firstResult = await first.load({ urls: [url] });
      assert.equal(firstResult.bytes, PNG.length);
      assert.equal(hits, 1);
      const second = new ImageLoader({ timeoutMs: 3000, cacheDir });
      const secondResult = await second.load({ urls: [url] });
      assert.equal(secondResult.bytes, PNG.length);
      assert.equal(hits, 1);
    });
  } finally {
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

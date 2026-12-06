import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { endpoint } from '../lib/api.js';

const manifest = JSON.parse(await readFile(new URL('../public/manifest.json', import.meta.url)));
test('follow manifest through browse, search, details, preview and download', async t => {
  delete process.env.SOURCE_CATALOG_URL;
  const routes = new Map();
  for (const path of Object.values(manifest.endpoints)) {
    const route = path.split('?')[0];
    const handler = await import('..' + route + '.js');
    routes.set(route, handler.default);
  }
  const server = createServer((req, res) => routes.get(req.url.split('?')[0])(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, init) => fetch(base + path, init);
  const paths = manifest.endpoints;
  const page = await (await request(paths.browse)).json();
  assert.equal(page.nextCursor, null);
  const [item] = page.items;
  assert.deepEqual(item.instruments, ['Piano']);
  assert.equal(manifest.icon, '/icon.png');
  assert.equal(item.artwork, '/art/middle-c.png');
  const arranger = item.details.find(d => d.label === 'Arranger');
  const uploader = item.details.find(d => d.label === 'Uploader');
  assert.equal(arranger?.avatar, '/avatars/example.png');
  assert.equal(uploader?.avatar, '/avatars/example.png');
  for (const imgPath of [manifest.icon, item.artwork, arranger.avatar]) {
    const png = await readFile(new URL('../public' + imgPath, import.meta.url));
    assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  assert.deepEqual(await (await request(paths.search + '?q=piano')).json(), page);
  assert.deepEqual(await (await request(paths.search + '?q=trad&field=artist')).json(), page);
  assert.deepEqual(await (await request(paths.search + '?q=amp%20example&field=arranger')).json(), page);
  assert.deepEqual(await (await request(paths.search + '?q=amp%20example&field=uploader')).json(), page);
  assert.deepEqual((await (await request(paths.search + '?q=amp&field=uploader')).json()).items, []);
  assert.deepEqual((await (await request(paths.search + '?q=absent')).json()).items, []);
  assert.equal((await request(paths.search + '?q=piano&field=invalid')).status, 400);
  assert.deepEqual(await (await request(paths.details.replace('{id}', item.id))).json(), item);
  for (const path of [paths.preview, paths.download]) {
    const { url } = await (await request(path.replace('{id}', item.id))).json();
    const midi = await readFile(new URL('../public' + url, import.meta.url));
    assert.equal(midi.toString('ascii', 0, 4), 'MThd');
    assert.equal(midi.readUInt32BE(18), midi.length - 22);
  }
  assert.equal((await request(paths.details.replace('{id}', 'absent'))).status, 404);
  assert.equal((await request(paths.search)).status, 400);
  assert.equal((await request(paths.browse + '?cursor=-1')).status, 400);
  assert.equal((await request(paths.browse, { method: 'POST' })).status, 405);
});

test('pagination and upstream failures', async t => {
  const rows = Array.from({ length: 26 }, (_, i) => ({ item: { id: String(i) } }));
  const browse = endpoint('browse', async () => rows);
  const failing = endpoint('browse', async () => { throw Error('upstream failure'); });
  const server = createServer((req, res) => (req.url === '/fail' ? failing : browse)(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const first = await (await fetch(base)).json();
  assert.equal(first.items.length, 25);
  const last = await (await fetch(base + '?cursor=' + first.nextCursor)).json();
  assert.deepEqual(last, { items: [{ id: '25' }], nextCursor: null });
  assert.equal((await fetch(base + '/fail')).status, 502);
});

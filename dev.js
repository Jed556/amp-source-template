import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { endpoint } from './lib/api.js';

const routes = new Map(['browse', 'search', 'details', 'preview', 'download'].map(action => ['/api/' + action, endpoint(action)]));
const assets = new Map([
  ['/manifest.json', 'application/json'],
  ['/icon.png', 'image/png'],
  ['/midi/middle-c.mid', 'audio/midi'],
  ['/art/middle-c.png', 'image/png'],
  ['/avatars/example.png', 'image/png'],
]);
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (routes.has(path)) return routes.get(path)(req, res);
  if (req.method === 'GET' && assets.has(path)) {
    const bytes = await readFile(new URL('./public' + path, import.meta.url));
    res.writeHead(200, { 'Content-Type': assets.get(path) });
    return res.end(bytes);
  }
  res.writeHead(404);
  res.end();
});
server.listen(Number(process.env.PORT ?? 3000), '127.0.0.1', () => {
  console.log('Manifest: http://127.0.0.1:' + server.address().port + '/manifest.json');
});

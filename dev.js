import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import apiHandler from './api/index.js';

const publicDir = resolve(fileURLToPath(new URL('./public', import.meta.url)));

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
  ['.mid', 'audio/midi'],
  ['.midi', 'audio/midi']
]);

function resolveStaticPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const rel = decoded === '/' ? '/index.html' : decoded;
  const target = resolve(publicDir, '.' + rel);
  if (target !== publicDir && !target.startsWith(publicDir + sep)) return null;
  return target;
}

const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname.startsWith('/api/')) {
    return apiHandler(req, res);
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    const filePath = resolveStaticPath(pathname);
    if (filePath) {
      try {
        const info = await stat(filePath);
        if (info.isFile()) {
          const contentType = mimeTypes.get(extname(filePath).toLowerCase()) || 'application/octet-stream';
          res.writeHead(200, {
            'Content-Type': contentType,
            'Cache-Control': 'no-store'
          });
          if (req.method === 'HEAD') return res.end();
          return res.end(await readFile(filePath));
        }
      } catch {
        // Fall through to 404
      }
    }
  }
  res.writeHead(404);
  res.end();
});

server.listen(Number(process.env.PORT ?? 3000), '127.0.0.1', () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  console.log(`Dashboard: ${base}/`);
  console.log(`Manifest:  ${base}/manifest.json`);
});

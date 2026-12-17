import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getCacheStats, getCatalog, getSourceInfo } from './provider.js';
import { createMetrics } from './metrics.js';

const pageSize = 25;
const filterFields = new Set(['artist', 'arranger', 'uploader']);
const MIDI_ACTIONS = new Set(['browse', 'search', 'details', 'preview', 'download']);

const defaultManifest = JSON.parse(await readFile(new URL('../public/manifest.json', import.meta.url), 'utf8'));
const defaultPkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const defaultPublicDir = fileURLToPath(new URL('../public', import.meta.url));

async function probeTemplateSource() {
  if (!process.env.SOURCE_CATALOG_URL) {
    const rows = await getCatalog();
    return {
      reachable: true,
      latencyMs: 0,
      httpStatus: 200,
      catalogItems: rows.length,
      mode: 'sample'
    };
  }
  const url = new URL(process.env.SOURCE_CATALOG_URL);
  if (url.protocol !== 'https:' || url.username || url.password) {
    return {
      reachable: false,
      latencyMs: 0,
      httpStatus: null,
      error: 'Invalid catalog origin',
      mode: 'remote'
    };
  }
  const started = performance.now();
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  const latencyMs = performance.now() - started;
  if (!response.ok) {
    await response.body?.cancel();
    return {
      reachable: false,
      latencyMs,
      httpStatus: response.status,
      error: `Catalog returned HTTP ${response.status}`,
      mode: 'remote'
    };
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) break;
    chunks.push(chunk);
  }
  let catalogItems = null;
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (Array.isArray(parsed)) catalogItems = parsed.length;
  } catch {
    // Ignore parse failures in probe metadata
  }
  return {
    reachable: true,
    latencyMs,
    httpStatus: response.status,
    catalogItems,
    mode: 'remote'
  };
}

export const defaultMetrics = createMetrics({
  sourceId: defaultManifest.id,
  sourceName: defaultManifest.name,
  publicDir: defaultPublicDir,
  getCacheStats,
  getSourceInfo,
  probeUpstream: probeTemplateSource
});

function send(res, status, body, cacheControl) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl ?? (status === 200 ? 'public, max-age=60, s-maxage=300' : 'no-store')
  });
  res.end(JSON.stringify(body));
}

export function endpoint(action, catalog = getCatalog, metrics = defaultMetrics) {
  const reply = (status, body) => ({ status, body });
  const handler = async (req, res) => {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return reply(405, { error: 'Use GET' });
    }
    const params = new URL(req.url, 'http://localhost').searchParams;
    const query = (params.get('q') || '').trim();
    const field = (params.get('field') || '').trim().toLowerCase();
    const cursor = params.get('cursor') ?? '0';
    const id = params.get('id');
    const listing = action === 'browse' || action === 'search';
    if (action === 'search' && (!query || query.length > 200)) return reply(400, { error: 'Supply q (1-200 characters)' });
    if (action === 'search' && field && !filterFields.has(field)) return reply(400, { error: 'Invalid filter field' });
    if (listing && !/^\d{1,9}$/.test(cursor)) return reply(400, { error: 'Invalid cursor' });
    if (!listing && !id) return reply(400, { error: 'Supply id' });

    try {
      const rows = await catalog();
      if (listing) {
        const items = rows.map(row => row.item);
        const term = query.toLowerCase();
        const results = action === 'browse' ? items : items.filter(item => {
          if (field) {
            return (item.details ?? []).some(d =>
              d.label?.toLowerCase() === field &&
              (field === 'artist' ? d.value?.toLowerCase().includes(term) : d.value?.toLowerCase() === term)
            );
          }
          return [item.title, ...(item.tags ?? []), ...(item.instruments ?? []), ...(item.details ?? []).map(d => d.value)]
            .some(value => value?.toLowerCase().includes(term));
        });
        const start = Number(cursor);
        const end = start + pageSize;
        return reply(200, { items: results.slice(start, end), nextCursor: end < results.length ? String(end) : null });
      }
      const row = rows.find(entry => entry.item.id === id);
      if (!row) return reply(404, { error: 'Unknown item' });
      if (action === 'details') return reply(200, row.item);
      if (!row[action]) return reply(404, { error: 'Media unavailable' });
      return reply(200, { url: row[action] });
    } catch {
      return reply(502, { error: 'Source catalog unavailable' });
    }
  };
  const tracked = metrics ? metrics.track(action, handler) : handler;
  return async (req, res) => {
    const { status, body } = await tracked(req, res);
    return send(res, status, body);
  };
}

export function resolveApiAction(reqUrl) {
  const url = new URL(reqUrl, 'http://localhost');
  const { pathname, searchParams } = url;
  let action = '';
  if (pathname === '/api/index' || pathname === '/api/index.js') {
    action = searchParams.get('__action') || '';
  } else if (pathname.startsWith('/api/')) {
    const candidate = pathname.slice('/api/'.length);
    if (!candidate.includes('/') && candidate !== 'index' && candidate !== 'index.js') {
      action = candidate;
    }
  }
  return { action, url };
}

export function createRouter(options = {}) {
  const catalog = options.catalog ?? getCatalog;
  const manifest = options.manifest ?? defaultManifest;
  const packageVersion = options.packageVersion ?? defaultPkg.version;
  const metrics = options.metrics ?? (options.probeUpstream || options.catalog || options.getCacheStats
    ? createMetrics({
        sourceId: manifest.id,
        sourceName: manifest.name,
        publicDir: options.publicDir ?? defaultPublicDir,
        getCacheStats: options.getCacheStats ?? getCacheStats,
        getSourceInfo: options.getSourceInfo ?? getSourceInfo,
        probeUpstream: options.probeUpstream ?? probeTemplateSource
      })
    : defaultMetrics);

  const handlers = new Map();
  for (const action of MIDI_ACTIONS) {
    handlers.set(action, endpoint(action, catalog, metrics));
  }

  return async (req, res) => {
    const { action, url } = resolveApiAction(req.url);
    if (action === 'status' || action === 'health') {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return send(res, 405, { error: 'Use GET' }, 'no-store');
      }
      const forceProbe = url.searchParams.get('probe') === '1';
      const snapshot = await metrics.getSnapshot({ forceProbe, manifest, packageVersion, countStatusCheck: true });
      return send(res, 200, snapshot, 'no-store');
    }
    const handler = handlers.get(action);
    if (!handler) {
      return send(res, 404, { error: 'Not found' }, 'no-store');
    }
    return handler(req, res);
  };
}

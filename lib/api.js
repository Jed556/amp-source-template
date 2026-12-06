import { getCatalog } from './provider.js';

const pageSize = 25;
const filterFields = new Set(['artist', 'arranger', 'uploader']);

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': status === 200 ? 'public, max-age=60, s-maxage=300' : 'no-store'
  });
  res.end(JSON.stringify(body));
}

export function endpoint(action, catalog = getCatalog) {
  return async (req, res) => {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(res, 405, { error: 'Use GET' });
    }
    const params = new URL(req.url, 'http://localhost').searchParams;
    const query = (params.get('q') || '').trim();
    const field = (params.get('field') || '').trim().toLowerCase();
    const cursor = params.get('cursor') ?? '0';
    const id = params.get('id');
    const listing = action === 'browse' || action === 'search';
    if (action === 'search' && (!query || query.length > 200)) return send(res, 400, { error: 'Supply q (1–200 characters)' });
    if (action === 'search' && field && !filterFields.has(field)) return send(res, 400, { error: 'Invalid filter field' });
    if (listing && !/^\d{1,9}$/.test(cursor)) return send(res, 400, { error: 'Invalid cursor' });
    if (!listing && !id) return send(res, 400, { error: 'Supply id' });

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
        return send(res, 200, { items: results.slice(start, end), nextCursor: end < results.length ? String(end) : null });
      }
      const row = rows.find(entry => entry.item.id === id);
      if (!row) return send(res, 404, { error: 'Unknown item' });
      if (action === 'details') return send(res, 200, row.item);
      if (!row[action]) return send(res, 404, { error: 'Media unavailable' });
      return send(res, 200, { url: row[action] });
    } catch {
      return send(res, 502, { error: 'Source catalog unavailable' });
    }
  };
}

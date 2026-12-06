// Replace the catalog reader and field mapping for your provider.
const example = [{
  key: 'middle-c', name: 'Middle C', genres: ['Exercise'], programs: ['Piano'],
  artist: 'Traditional', arranger: 'AMP Example', uploader: 'AMP Example',
  artwork: '/art/middle-c.png',
  arrangerAvatar: '/avatars/example.png', uploaderAvatar: '/avatars/example.png',
  difficulty: 'Beginner', file: '/midi/middle-c.mid', sample: '/midi/middle-c.mid'
}];

async function readCatalog() {
  if (!process.env.SOURCE_CATALOG_URL) return example;
  const url = new URL(process.env.SOURCE_CATALOG_URL);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Invalid catalog origin');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Error('Catalog unavailable');

  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 1024 * 1024) throw Error('Catalog too large');
    chunks.push(chunk);
  }
  const rows = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!Array.isArray(rows)) throw Error('Expected a catalog array');
  return rows;
}

function mediaUrl(value) {
  if (!value) return undefined;
  if (!process.env.SOURCE_CATALOG_URL) return value;
  const catalog = new URL(process.env.SOURCE_CATALOG_URL);
  const url = new URL(value, catalog);
  if (url.origin !== catalog.origin || url.username || url.password) throw Error('Unexpected media origin');
  return url.href;
}

function strings(value) {
  return Array.isArray(value) ? value.filter(entry => typeof entry === 'string' && entry.trim()) : [];
}

export async function getCatalog() {
  const rows = await readCatalog();
  const ids = new Set();
  return rows.map(row => {
    if (typeof row.key !== 'string' || !row.key.trim() || ids.has(row.key) ||
        typeof row.name !== 'string' || !row.name.trim()) throw Error('Invalid catalog item');
    ids.add(row.key);
    const preview = mediaUrl(row.sample);
    const download = mediaUrl(row.file);
    const artwork = mediaUrl(row.artwork);
    const details = [];
    for (const [key, label, avatarKey] of [
      ['artist', 'Artist', 'artistAvatar'],
      ['arranger', 'Arranger', 'arrangerAvatar'],
      ['uploader', 'Uploader', 'uploaderAvatar'],
    ]) {
      if (typeof row[key] === 'string' && row[key].trim()) {
        const avatar = mediaUrl(row[avatarKey]);
        details.push({ label, value: row[key].trim(), ...(avatar ? { avatar } : {}) });
      }
    }
    if (typeof row.difficulty === 'string' && row.difficulty.trim()) {
      details.push({ label: 'Difficulty', value: row.difficulty.trim() });
    }
    return {
      item: {
        id: row.key, title: row.name, tags: strings(row.genres), instruments: strings(row.programs),
        ...(artwork ? { artwork } : {}),
        details,
        canPreview: Boolean(preview), canDownload: Boolean(download)
      },
      preview, download
    };
  });
}

export const MIDI_ACTIONS = ['browse', 'search', 'details', 'preview', 'download'];
export const BUCKET_MS = 5000;
export const BUCKET_COUNT = 12;
export const LATENCY_WINDOW = 200;

const RESPONSE_GROUPS = ['ok', 'clientError', 'serverError'];
const bucketFields = Array.from({ length: BUCKET_COUNT }, (_, i) => [`n${i}`, `us${i}`]).flat();

export function createTrafficStore(sourceId) {
  const prefix = ['KV_REST_API', 'UPSTASH_REDIS_REST'].find(name =>
    process.env[`${name}_URL`]?.trim() && process.env[`${name}_TOKEN`]?.trim());
  if (!prefix) return null;
  const url = process.env[`${prefix}_URL`].trim().replace(/\/+$/, '');
  const token = process.env[`${prefix}_TOKEN`].trim();
  const ns = `amp:${String(sourceId || 'source').replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  async function transaction(commands) {
    const response = await fetch(`${url}/multi-exec`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(1500)
    });
    if (!response.ok) throw Error('Traffic storage unavailable');
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length !== commands.length || rows.some(row => !row || !('result' in row))) {
      throw Error('Traffic storage command failed');
    }
    return rows.map(row => row.result);
  }

  return {
    async record(action, group, nowMs, latencyMs, concurrency) {
      const slot = Math.floor(nowMs / BUCKET_MS);
      const bucket = `${ns}:minute:${Math.floor(slot / BUCKET_COUNT)}`;
      const index = slot % BUCKET_COUNT;
      await transaction([
        ['INCR', `${ns}:total`],
        ['HINCRBY', `${ns}:endpoints`, action, 1],
        ['HINCRBY', `${ns}:responses`, group, 1],
        ['ZADD', `${ns}:highs`, 'GT', nowMs, 'lastRequestAt', concurrency, 'peakInFlight'],
        ['LPUSH', `${ns}:latencies`, latencyMs],
        ['LTRIM', `${ns}:latencies`, 0, LATENCY_WINDOW - 1],
        ['HINCRBY', bucket, `n${index}`, 1],
        ['HINCRBY', bucket, `us${index}`, Math.round(latencyMs * 1000)],
        ['EXPIRE', bucket, 2 * BUCKET_COUNT * BUCKET_MS / 1000]
      ]);
    },

    async read(nowMs, countStatusCheck) {
      const currentSlot = Math.floor(nowMs / BUCKET_MS);
      const minute = Math.floor(currentSlot / BUCKET_COUNT);
      const [total, endpoints, responses, checks, highs, samples, previous, current] = await transaction([
        ['GET', `${ns}:total`],
        ['HMGET', `${ns}:endpoints`, ...MIDI_ACTIONS],
        ['HMGET', `${ns}:responses`, ...RESPONSE_GROUPS],
        [countStatusCheck ? 'INCR' : 'GET', `${ns}:statusChecks`],
        ['ZMSCORE', `${ns}:highs`, 'lastRequestAt', 'peakInFlight'],
        ['LRANGE', `${ns}:latencies`, 0, LATENCY_WINDOW - 1],
        ['HMGET', `${ns}:minute:${minute - 1}`, ...bucketFields],
        ['HMGET', `${ns}:minute:${minute}`, ...bucketFields]
      ]);

      const buckets = new Map();
      for (let slot = currentSlot - BUCKET_COUNT + 1; slot <= currentSlot; slot++) {
        const row = Math.floor(slot / BUCKET_COUNT) === minute ? current : previous;
        const i = (slot % BUCKET_COUNT) * 2;
        buckets.set(slot, { count: Number(row[i]), latencySum: Number(row[i + 1]) / 1000 });
      }
      return {
        totalRequests: Number(total),
        byEndpoint: Object.fromEntries(MIDI_ACTIONS.map((action, i) => [action, Number(endpoints[i])])),
        responses: Object.fromEntries(RESPONSE_GROUPS.map((group, i) => [group, Number(responses[i])])),
        statusChecks: Number(checks),
        lastRequestAt: highs[0] === null ? null : Number(highs[0]),
        peakInFlight: Number(highs[1]),
        latencies: samples.map(Number),
        buckets
      };
    }
  };
}

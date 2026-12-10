import test from 'node:test';
import assert from 'node:assert/strict';
import { createMetrics } from '../lib/metrics.js';

test('a new instance reads shared traffic and keeps health polls separate', async t => {
  const beforeUrl = process.env.KV_REST_API_URL;
  const beforeToken = process.env.KV_REST_API_TOKEN;
  process.env.KV_REST_API_URL = 'https://store.invalid';
  process.env.KV_REST_API_TOKEN = 'test';
  t.after(() => {
    if (beforeUrl === undefined) delete process.env.KV_REST_API_URL;
    else process.env.KV_REST_API_URL = beforeUrl;
    if (beforeToken === undefined) delete process.env.KV_REST_API_TOKEN;
    else process.env.KV_REST_API_TOKEN = beforeToken;
  });

  const arrival = Date.UTC(2025, 0, 1, 0, 0, 59);
  let now = arrival;
  t.mock.method(Date, 'now', () => now);
  let committed = false;
  let failRead = false;
  let writes;
  const ns = 'amp:example';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://store.invalid/multi-exec');
    const commands = JSON.parse(options.body);
    if (commands[0][0] === 'INCR') {
      writes = commands;
      await new Promise(resolve => setImmediate(resolve));
      committed = true;
      return Response.json(commands.map(() => ({ result: 1 })));
    }
    if (failRead) return Response.json(commands.map(() => ({ error: 'storage unavailable' })));
    const minute = Math.floor(arrival / 60_000);
    assert.deepEqual(commands[3], ['INCR', ns + ':statusChecks']);
    assert.equal(commands[6][1], ns + ':minute:' + minute);
    const previous = Array(24).fill(null);
    previous[22] = '1';
    previous[23] = '4500';
    // Six requests already existed under the original total and endpoint keys.
    const results = ['7', ['6', '1', null, null, null], [null, '1', null], '3',
      [String(arrival), '1'], ['4.5'], previous, Array(24).fill(null)];
    return Response.json(results.map(result => ({ result })));
  });

  const fresh = () => createMetrics({ sourceId: 'example' });
  await fresh().track('search', async () => ({ status: 400 }))();
  assert.equal(committed, true, 'the write finishes before the handler returns');
  assert.deepEqual(writes.slice(0, 3), [
    ['INCR', ns + ':total'], ['HINCRBY', ns + ':endpoints', 'search', 1],
    ['HINCRBY', ns + ':responses', 'clientError', 1]
  ]);
  assert.deepEqual(writes[3], ['ZADD', ns + ':highs', 'GT', arrival, 'lastRequestAt', 1, 'peakInFlight']);
  const minuteKey = ns + ':minute:' + Math.floor(arrival / 60_000);
  assert.deepEqual(writes[6], ['HINCRBY', minuteKey, 'n11', 1]);
  assert.deepEqual(writes[8], ['EXPIRE', minuteKey, 120]);

  now += 5000;
  const cold = fresh();
  const { traffic } = await cold.getSnapshot({ countStatusCheck: true });
  assert.equal(traffic.scope, 'persistent');
  assert.equal(traffic.totalRequests, 7);
  assert.equal(traffic.instanceRequests, 0);
  assert.equal(traffic.statusChecks, 3);
  assert.equal(traffic.byEndpoint.search, 1);
  assert.equal(traffic.responses.clientError, 1);
  assert.equal(traffic.lastRequestAt, arrival);
  assert.equal(traffic.peakInFlight, 1);
  assert.equal(traffic.requestsPerMinute, 1);
  assert.equal(traffic.p95LatencyMs, 4.5);
  assert.deepEqual(traffic.history.at(-2), { ts: arrival - 4000, count: 1, avgMs: 4.5 });

  failRead = true;
  const unavailable = await cold.getSnapshot();
  assert.equal(unavailable.traffic.scope, 'instance');
  assert.equal(unavailable.traffic.persistence, 'unavailable');
});

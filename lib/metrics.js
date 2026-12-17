import os from 'node:os';
import { readFileSync, statSync } from 'node:fs';
import { readdir, stat, statfs } from 'node:fs/promises';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { join } from 'node:path';

import { BUCKET_COUNT, BUCKET_MS, createTrafficStore, LATENCY_WINDOW, MIDI_ACTIONS } from './traffic-store.js';

const PROBE_TTL_MS = 30_000;
const PROBE_COOLDOWN_MS = 5000;

let sharedLoopDelay = null;
function getLoopDelay() {
  if (!sharedLoopDelay) {
    try {
      sharedLoopDelay = monitorEventLoopDelay({ resolution: 10 });
      sharedLoopDelay.enable();
    } catch {
      sharedLoopDelay = null;
    }
  }
  return sharedLoopDelay;
}

function finiteOrZero(value) {
  return Number.isFinite(value) ? value : 0;
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(finiteOrZero(value) * factor) / factor;
}

async function scanDirectory(dir) {
  let bytes = 0;
  let files = 0;
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        const sub = await scanDirectory(fullPath);
        bytes += sub.bytes;
        files += sub.files;
      } else if (entry.isFile()) {
        try {
          const info = await stat(fullPath);
          bytes += info.size;
          files += 1;
        } catch {
          // Ignore unreadable entries
        }
      }
    }
  } catch {
    return { bytes: 0, files: 0 };
  }
  return { bytes, files };
}

function readDeploymentStart(publicDir) {
  const file = publicDir ? join(publicDir, 'deployment.json') : new URL('../public/deployment.json', import.meta.url);
  try {
    const builtAt = JSON.parse(readFileSync(file, 'utf8'))?.builtAt;
    if (Number.isSafeInteger(builtAt) && builtAt > 0) return builtAt;
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
  // An unbuilt checkout uses the package update time across local server restarts.
  return statSync(new URL('../package.json', import.meta.url)).mtime.getTime();
}

export function createMetrics(config = {}) {
  const publicDir = config.publicDir;
  const startedAt = readDeploymentStart(publicDir);
  const getCacheStats = config.getCacheStats ?? (() => ({
    warm: false, items: 0, pages: 0, totalPages: null, estimatedBytes: 0,
    hits: 0, misses: 0, hitRate: null, evictions: 0, ttlMs: 300_000, ttlRemainingMs: 0, lastRefreshedAt: null
  }));
  const getSourceInfo = config.getSourceInfo ?? (() => ({
    name: config.sourceName ?? 'Source',
    label: config.sourceLabel ?? '',
    url: config.sourceUrl ?? '',
    apiOrigin: config.apiOrigin ?? null
  }));
  const probeUpstream = config.probeUpstream ?? (async () => ({
    reachable: true, latencyMs: 0, httpStatus: 200
  }));
  const store = createTrafficStore(config.sourceId);

  let inFlight = 0;
  let peakInFlight = 0;
  let instanceRequests = 0;
  let statusChecks = 0;
  let lastRequestAt = null;

  const byEndpoint = Object.fromEntries(MIDI_ACTIONS.map(action => [action, 0]));
  const responses = { ok: 0, clientError: 0, serverError: 0 };
  const latencies = [];
  const buckets = new Map();
  let totalActiveCpuUs = 0;

  let lastCpuUsage = process.cpuUsage();
  let lastCpuHrtime = process.hrtime.bigint();
  let cachedCpuSample = {
    activeCorePercent: 0,
    utilizationPercent: 0,
    sampledAt: Date.now()
  };

  let publicDiskPromise = null;
  let probeCache = null;
  let probePending = null;

  function pruneBuckets(nowMs) {
    const oldestSlot = Math.floor(nowMs / BUCKET_MS) - BUCKET_COUNT + 1;
    for (const slot of buckets.keys()) {
      if (slot < oldestSlot) buckets.delete(slot);
    }
  }

  function recordBucket(nowMs, latencyMs) {
    const slot = Math.floor(nowMs / BUCKET_MS);
    const current = buckets.get(slot) ?? { count: 0, latencySum: 0 };
    current.count += 1;
    current.latencySum += latencyMs;
    buckets.set(slot, current);
    pruneBuckets(nowMs);
  }

  function buildHistory(nowMs, samples) {
    pruneBuckets(nowMs);
    const currentSlot = Math.floor(nowMs / BUCKET_MS);
    const startSlot = currentSlot - BUCKET_COUNT + 1;
    const history = [];
    for (let slot = startSlot; slot <= currentSlot; slot++) {
      const entry = samples.get(slot);
      history.push({
        ts: slot * BUCKET_MS,
        count: entry ? entry.count : 0,
        avgMs: entry && entry.count > 0 ? round(entry.latencySum / entry.count, 1) : 0
      });
    }
    return history;
  }

  function sampleCpu() {
    const nowNs = process.hrtime.bigint();
    const elapsedNs = Number(nowNs - lastCpuHrtime);
    const cores = Math.max(1, os.cpus().length || 1);
    if (elapsedNs >= 250_000_000) {
      const delta = process.cpuUsage(lastCpuUsage);
      const activeUs = delta.user + delta.system;
      const elapsedUs = elapsedNs / 1000;
      const activeCorePercent = Math.min(100 * cores, Math.max(0, (activeUs / elapsedUs) * 100));
      const utilizationPercent = Math.min(100, activeCorePercent / cores);
      cachedCpuSample = {
        activeCorePercent: round(activeCorePercent, 1),
        utilizationPercent: round(utilizationPercent, 1),
        sampledAt: Date.now()
      };
      lastCpuUsage = process.cpuUsage();
      lastCpuHrtime = nowNs;
    }
    const cumulative = process.cpuUsage();
    const loop = getLoopDelay();
    const rawMeanMs = loop ? finiteOrZero(loop.mean) / 1e6 : 0;
    const rawP95Ms = loop ? finiteOrZero(loop.percentile(95)) / 1e6 : 0;
    const rawMaxMs = loop ? finiteOrZero(loop.max) / 1e6 : 0;

    return {
      activeCorePercent: cachedCpuSample.activeCorePercent,
      utilizationPercent: cachedCpuSample.utilizationPercent,
      userMs: round(cumulative.user / 1000, 1),
      systemMs: round(cumulative.system / 1000, 1),
      totalMs: round((cumulative.user + cumulative.system) / 1000, 1),
      avgActiveMsPerRequest: instanceRequests > 0 ? round((totalActiveCpuUs / 1000) / instanceRequests, 2) : 0,
      cores,
      model: os.cpus()[0]?.model?.trim() || 'Virtual CPU',
      arch: process.arch,
      platform: process.platform,
      loadAvg: process.platform === 'win32' ? null : os.loadavg().map(v => round(v, 2)),
      eventLoopLagMs: {
        mean: round(Math.max(0, rawMeanMs - 10), 2),
        p95: round(Math.max(0, rawP95Ms - 10), 2),
        max: round(Math.max(0, rawMaxMs - 10), 2)
      }
    };
  }

  async function readDiskStats() {
    if (!publicDiskPromise && publicDir) {
      publicDiskPromise = scanDirectory(publicDir);
    }
    const bundle = publicDiskPromise ? await publicDiskPromise : { bytes: 0, files: 0 };
    let tmp = { usedBytes: null, totalBytes: null, availableBytes: null };
    try {
      const fsStats = await statfs(os.tmpdir());
      const blockSize = Number(fsStats.bsize || 0);
      const totalBlocks = Number(fsStats.blocks || 0);
      const availBlocks = Number(fsStats.bavail ?? fsStats.bfree ?? 0);
      const freeBlocks = Number(fsStats.bfree ?? availBlocks);
      if (blockSize > 0 && totalBlocks > 0) {
        tmp = {
          usedBytes: Math.max(0, (totalBlocks - freeBlocks) * blockSize),
          totalBytes: totalBlocks * blockSize,
          availableBytes: availBlocks * blockSize
        };
      }
    } catch {
      // statfs may be restricted on some runtimes
    }
    return {
      publicAssetsBytes: bundle.bytes,
      publicFileCount: bundle.files,
      tmpUsedBytes: tmp.usedBytes,
      tmpTotalBytes: tmp.totalBytes,
      tmpAvailableBytes: tmp.availableBytes
    };
  }

  function readMemoryStats() {
    const mem = process.memoryUsage();
    const envMb = Number(process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE || process.env.VERCEL_FUNCTION_MEMORY || 0);
    const limitBytes = Number.isFinite(envMb) && envMb > 0
      ? envMb * 1024 * 1024
      : os.totalmem();
    return {
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      externalBytes: mem.external,
      arrayBuffersBytes: mem.arrayBuffers ?? 0,
      limitBytes
    };
  }

  async function runProbe(force = false) {
    const nowMs = Date.now();
    if (probeCache) {
      const age = nowMs - probeCache.checkedAt;
      if (!force && age < PROBE_TTL_MS) return probeCache;
      if (force && age < PROBE_COOLDOWN_MS) return probeCache;
    }
    if (!probePending) {
      probePending = (async () => {
        const started = performance.now();
        try {
          const result = await probeUpstream();
          const httpStatus = result?.httpStatus ?? null;
          const serverError = httpStatus >= 500 && httpStatus < 600;
          probeCache = {
            reachable: Boolean(result?.reachable) && !serverError,
            latencyMs: round(result?.latencyMs ?? (performance.now() - started), 1),
            httpStatus,
            catalogPages: result?.catalogPages ?? null,
            catalogItems: result?.catalogItems ?? null,
            mode: result?.mode ?? null,
            error: result?.error ?? (serverError ? `Upstream returned HTTP ${httpStatus}` : null),
            checkedAt: Date.now()
          };
        } catch (error) {
          probeCache = {
            reachable: false,
            latencyMs: round(performance.now() - started, 1),
            httpStatus: null,
            catalogPages: null,
            catalogItems: null,
            mode: null,
            error: error instanceof Error ? error.message : 'Upstream check failed',
            checkedAt: Date.now()
          };
        }
        return probeCache;
      })().finally(() => { probePending = null; });
    }
    return probePending;
  }

  function track(action, handler) {
    const isMidiAction = MIDI_ACTIONS.includes(action);
    return async (req, res) => {
      if (!isMidiAction) {
        return handler(req, res);
      }
      inFlight += 1;
      if (inFlight > peakInFlight) peakInFlight = inFlight;
      const startMs = performance.now();
      const startCpu = process.cpuUsage();
      const concurrency = inFlight;
      let code = 500;
      try {
        const result = await handler(req, res);
        code = result.status;
        return result;
      } finally {
        inFlight = Math.max(0, inFlight - 1);
        const durationMs = Math.max(0, performance.now() - startMs);
        const cpuDelta = process.cpuUsage(startCpu);
        totalActiveCpuUs += cpuDelta.user + cpuDelta.system;
        const nowMs = Date.now();
        instanceRequests += 1;
        byEndpoint[action] = (byEndpoint[action] ?? 0) + 1;
        lastRequestAt = nowMs;
        const group = code >= 500 ? 'serverError' : code >= 400 ? 'clientError' : 'ok';
        responses[group] += 1;
        latencies.push(durationMs);
        if (latencies.length > LATENCY_WINDOW) latencies.shift();
        recordBucket(nowMs, durationMs);
        if (store) {
          try {
            await store.record(action, group, nowMs, durationMs, concurrency);
          } catch {
            console.warn('Could not persist MIDI request metrics');
          }
        }
      }
    };
  }

  async function getSnapshot({ forceProbe = false, manifest = null, packageVersion = '0.0.0', countStatusCheck = false } = {}) {
    if (countStatusCheck) statusChecks++;
    const sampledAt = Date.now();
    const [probe, disk, persisted] = await Promise.all([
      runProbe(forceProbe),
      readDiskStats(),
      store?.read(sampledAt, countStatusCheck).catch(() => null)
    ]);
    const nowMs = Date.now();

    const sortedLatencies = [...(persisted?.latencies ?? latencies)].sort((a, b) => a - b);
    const avgLatencyMs = sortedLatencies.length
      ? round(sortedLatencies.reduce((sum, v) => sum + v, 0) / sortedLatencies.length, 1)
      : 0;
    const p95LatencyMs = sortedLatencies.length
      ? round(sortedLatencies[Math.min(sortedLatencies.length - 1, Math.floor(sortedLatencies.length * 0.95))], 1)
      : 0;

    const history = buildHistory(persisted ? sampledAt : nowMs, persisted?.buckets ?? buckets);
    const requestsPerMinute = history.reduce((sum, bucket) => sum + bucket.count, 0);

    const totalResponses = responses.ok + responses.clientError + responses.serverError;
    const errorRatio = totalResponses > 0 ? responses.serverError / totalResponses : 0;

    let status = 'operational';
    if (!probe.reachable) {
      status = 'unavailable';
    } else if (probe.latencyMs > 2500 || (responses.serverError > 0 && errorRatio >= 0.25)) {
      status = 'degraded';
    }

    const sourceInfo = getSourceInfo();
    const isVercel = Boolean(process.env.VERCEL);

    return {
      status,
      timestamp: nowMs,
      service: {
        id: manifest?.id ?? config.sourceId ?? 'unknown',
        name: manifest?.name ?? sourceInfo.name ?? 'MIDI Source',
        version: packageVersion,
        protocolVersion: manifest?.protocolVersion ?? 1,
        icon: manifest?.icon ?? null,
        endpoints: manifest?.endpoints ?? {},
        runtime: isVercel ? 'vercel' : 'node',
        region: process.env.VERCEL_REGION || 'local',
        nodeVersion: process.version,
        uptimeSeconds: Math.max(0, Math.floor((nowMs - startedAt) / 1000)),
        startedAt,
        upstream: {
          name: sourceInfo.name,
          label: sourceInfo.label,
          url: sourceInfo.url,
          apiOrigin: sourceInfo.apiOrigin,
          mode: probe.mode ?? sourceInfo.mode ?? 'remote',
          reachable: probe.reachable,
          latencyMs: probe.latencyMs,
          httpStatus: probe.httpStatus,
          catalogPages: probe.catalogPages,
          catalogItems: probe.catalogItems,
          checkedAt: probe.checkedAt,
          error: probe.error
        }
      },
      traffic: {
        scope: persisted ? 'persistent' : 'instance',
        persistence: persisted ? 'available' : store ? 'unavailable' : 'unconfigured',
        totalRequests: persisted?.totalRequests ?? instanceRequests,
        instanceRequests,
        statusChecks: persisted?.statusChecks ?? statusChecks,
        inFlight,
        peakInFlight: Math.max(peakInFlight, persisted?.peakInFlight ?? 0),
        requestsPerMinute,
        avgLatencyMs,
        p95LatencyMs,
        lastRequestAt: persisted ? persisted.lastRequestAt : lastRequestAt,
        byEndpoint: persisted?.byEndpoint ?? { ...byEndpoint },
        responses: persisted?.responses ?? { ...responses },
        history
      },
      cpu: sampleCpu(),
      storage: {
        memory: readMemoryStats(),
        disk,
        cache: {
          ...getCacheStats(),
          edgePolicy: {
            clientMaxAgeSec: 60,
            sharedMaxAgeSec: 300,
            header: 'public, max-age=60, s-maxage=300'
          }
        }
      }
    };
  }

  return {
    track,
    getSnapshot
  };
}

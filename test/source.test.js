import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMetrics } from '../lib/metrics.js';
import apiHandler from '../api/index.js';
import { endpoint } from '../lib/api.js';

const manifest = JSON.parse(await readFile(new URL('../public/manifest.json', import.meta.url)));

test('health exposes the current upstream HTTP failure independently of historical counters', async () => {
  for (const httpStatus of [500, 503, 599, null]) {
    const metrics = createMetrics({ probeUpstream: async () => ({ reachable: httpStatus !== null, httpStatus }) });
    const snapshot = await metrics.getSnapshot();
    assert.equal(snapshot.status, 'unavailable');
    assert.equal(snapshot.service.upstream.reachable, false);
    assert.equal(snapshot.service.upstream.httpStatus, httpStatus);
    assert.equal(snapshot.traffic.responses.serverError, 0);
  }
});

test('uptime starts at the build and survives cold starts until the next build', async t => {
  const publicDir = await mkdtemp(join(tmpdir(), 'amp-uptime-'));
  t.after(() => rm(publicDir, { recursive: true, force: true }));
  const stamp = join(publicDir, 'deployment.json');
  const snapshot = () => createMetrics({ publicDir }).getSnapshot();
  const checkout = await snapshot();
  const pkg = await stat(new URL('../package.json', import.meta.url));
  assert.equal(checkout.service.startedAt, pkg.mtime.getTime());

  const builtAt = Date.UTC(2025, 0, 1);
  let now = builtAt + 86_400_000;
  t.mock.method(Date, 'now', () => now);
  await writeFile(stamp, JSON.stringify({ builtAt }));
  const first = await snapshot();
  assert.equal(first.service.startedAt, builtAt);
  assert.equal(first.service.uptimeSeconds, 86_400);

  now += 300_000;
  const coldStart = await snapshot();
  assert.equal(coldStart.service.startedAt, builtAt);
  assert.equal(coldStart.service.uptimeSeconds, 86_700);

  await writeFile(stamp, JSON.stringify({ builtAt: now }));
  const updated = await snapshot();
  assert.equal(updated.service.startedAt, now);
  assert.equal(updated.service.uptimeSeconds, 0);
});

test('follow manifest through browse, search, details, preview and download', async t => {
  delete process.env.SOURCE_CATALOG_URL;
  assert.deepEqual(Object.keys(manifest.endpoints), ['browse', 'search', 'details', 'preview', 'download', 'health']);
  assert.equal(typeof apiHandler, 'function');

  const server = createServer((req, res) => apiHandler(req, res));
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
  // Also test Vercel rewrite routing via /api/index?__action=...
  assert.deepEqual(await (await request('/api/index?__action=details&id=' + encodeURIComponent(item.id))).json(), item);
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
  assert.equal((await request('/api/index')).status, 404);
  assert.equal((await request('/api/unknown')).status, 404);

  // Verify /api/status metrics & cache tracking
  assert.equal((await request('/api/status', { method: 'POST' })).status, 405);
  const statusRes = await request('/api/status');
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.headers.get('cache-control'), 'no-store');
  const snap = await statusRes.json();
  assert.equal(snap.status, 'operational');
  assert.equal(snap.service.upstream.mode, 'sample');
  assert.ok(snap.traffic.totalRequests >= 10);
  assert.equal(snap.traffic.statusChecks, 1);
  assert.ok(snap.cpu.cores >= 1);
  assert.ok(snap.storage.memory.rssBytes > 0);
  assert.ok(snap.storage.disk.publicFileCount >= 7);
  assert.equal(snap.storage.cache.warm, true);
  assert.ok(snap.storage.cache.hits >= 1);

  // Confirm status polling does not increment MIDI traffic count
  const snap2 = await (await request('/api/status')).json();
  assert.equal(snap2.traffic.totalRequests, snap.traffic.totalRequests);
  assert.equal(snap2.traffic.statusChecks, 2);

  assert.equal(snap2.service.endpoints.health, '/api/health');
  for (const path of [snap2.service.endpoints.health, '/api/index?__action=health']) {
    const healthRes = await request(path);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('cache-control'), 'no-store');
    const health = await healthRes.json();
    assert.equal(health.status, snap2.status);
    assert.equal(health.service.startedAt, snap2.service.startedAt);
    assert.equal(health.traffic.totalRequests, snap2.traffic.totalRequests);
    assert.ok(health.cpu && health.storage);
  }
  assert.equal((await request('/api/health', { method: 'POST' })).status, 405);

  // Verify dashboard assets & AMP branding
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('<span class="endpoint-pill">/api/health</span>'));
  assert.ok(!html.includes('href="/api/health"'));
  assert.ok(html.includes('Auto MIDI Player'));
  assert.ok(html.includes('MIDI Source Add-on'));
  assert.ok(html.includes('>Piano<'));
  assert.ok(!html.includes('>Piano Strip<'));
  assert.ok(html.includes('id="add-to-app-btn"'));
  assert.ok(html.includes('Add to Auto MIDI Player'));
  assert.ok(html.includes('id="page-scroll-content"'));
  assert.ok(html.includes('id="piano-song-dropdown"'));
  assert.ok(html.includes('id="piano-seekbar"'));
  assert.ok(html.includes('theme-ghost-button'));
  assert.ok(html.includes('play-main-btn'));
  assert.ok(!html.includes('id="piano-active-notes"'));
  assert.ok(!html.includes('>Ready<'));
  assert.ok(!html.includes('class="surface-shell"'));
  assert.ok(!html.includes('id="piano-song-select"'));
  assert.ok(html.includes('id="piano-layout-tabs"'));
  assert.ok(html.includes('data-layout="61"'));
  assert.ok(html.includes('data-layout="25"'));
  assert.ok(html.includes('25-Key'));
  assert.ok(html.includes('>Static Bundle<'));
  assert.ok(!html.includes('Static Bundle (public/)'));
  assert.ok(!html.includes('>Sustain<'));
  assert.ok(html.includes('id="open-app-fallback-sweep"'));
  assert.ok(html.includes('gradient-sweep'));
  assert.ok(html.includes('id="piano-sustain-btn"'));
  assert.ok(html.includes('class="pedal-btn pedals-on" aria-pressed="true"'));
  assert.ok(html.includes('id="piano-upload-btn"'));
  assert.ok(html.indexOf('id="piano-upload-btn"') < html.indexOf('id="piano-play-btn"'));
  assert.ok(!html.includes('Load .mid'));
  assert.ok(html.includes('data-tooltip="Upload"'));
  assert.ok(html.includes('aria-label="Upload"'));
  assert.ok(html.includes('key-collapse-part'));
  assert.ok(html.includes('M6.5 3.5H12.5V9.5M12.2 3.8L5.5 10.5'));
  assert.ok(!html.includes('M10.5 12.5H3.5V5.5'));
  assert.ok(!html.includes('id="status-badge"'));
  assert.ok(!/<span class="brand-name">\s*AMP\s*<\/span>/.test(html));
  const dashboardJs = await readFile(new URL('../public/dashboard.js', import.meta.url), 'utf8');
  assert.ok(dashboardJs.includes('automidiplayer://add-source?url='));
  assert.ok(dashboardJs.includes('function launchDeepLink('));
  assert.ok(dashboardJs.includes("document.createElement('iframe')"));
  for (const asset of ['styles.css', 'dashboard.js', 'piano.js', 'amp-ui.js', 'amp-logo.svg']) {
    const content = await readFile(new URL('../public/' + asset, import.meta.url), 'utf8');
    assert.ok(content.length > 0);
    assert.equal(/[\u2013\u2014]/.test(content), false, `Unexpected em/en dash in ${asset}`);
  }
  const ampUiJs = await readFile(new URL('../public/amp-ui.js', import.meta.url), 'utf8');
  assert.ok(!ampUiJs.includes('check-indicator'));
  assert.ok(!ampUiJs.includes('element.style.font = bodyStyle.font'));
  assert.ok(ampUiJs.includes('orientation'));
  assert.ok(ampUiJs.includes('is-vertical'));
  const pianoJs = await readFile(new URL('../public/piano.js', import.meta.url), 'utf8');
  assert.ok(pianoJs.includes('is-popup-mode'));
  assert.ok(pianoJs.includes('volume-popup'));
  const apiJs = await readFile(new URL('../lib/api.js', import.meta.url), 'utf8');
  assert.equal(/[\u2013\u2014]/.test(apiJs), false, 'Unexpected em/en dash in lib/api.js');
  assert.equal(/[\u2013\u2014]/.test(html), false, 'Unexpected em/en dash in index.html');
  const stylesCss = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.ok(stylesCss.includes('@property --gradient-sweep-mask'));
  assert.ok(stylesCss.includes('-webkit-tap-highlight-color: transparent'));
  assert.ok(stylesCss.includes('@keyframes overflowLoop'));
  assert.ok(stylesCss.includes('.overflow-text'));
  assert.ok(stylesCss.includes('@media (hover: none) and (pointer: coarse)'));
  assert.ok(stylesCss.includes(':root.is-mobile-os #add-to-app-btn'));
  assert.ok(stylesCss.includes('.volume-popup'));
  assert.ok(stylesCss.includes('.amp-slider-root.is-vertical'));
  assert.ok(stylesCss.includes('.volume-control.is-popup-mode'));
  assert.ok(!stylesCss.includes('.check-indicator'));
  assert.ok(!stylesCss.includes('.status-badge'));
  assert.ok(!stylesCss.includes('flex: 0 0 120px'));
  assert.ok(!stylesCss.includes('flex: 0 0 96px'));
  assert.equal(/\.song-progress-title\s*\{[^}]*[;\s]width\s*:/m.test(stylesCss), false);
  assert.ok(stylesCss.includes('max-width: 120px'));
  assert.equal(/^\s*border(?:-(?:top|right|bottom|left|inline|block))?(?:-width)?\s*:\s*\d+(?:\.\d+)?px/im.test(stylesCss), false);

  // Verify Roblox 61-key layout, responsive 61/25-key defaults, CPU auto-scale, and traffic bar scaling
  const {
    VP_61_CHARS,
    buildRoblox61Layout,
    buildCompact25Layout,
    resolveDefaultPianoMode,
    createPianoSlots,
    parseMidi,
    getTrackColor,
    TRACK_COLORS
  } = await import('../public/piano.js');
  assert.equal(resolveDefaultPianoMode(1280), '61');
  assert.equal(resolveDefaultPianoMode(769), '61');
  assert.equal(resolveDefaultPianoMode(768), '25');
  assert.equal(resolveDefaultPianoMode(390), '25');

  const compact = buildCompact25Layout();
  assert.equal(compact.notes.length, 25);
  assert.equal(compact.notes[0], 48);
  assert.equal(compact.notes[24], 72);
  assert.equal(compact.rangeLabel, 'C3 - C5');

  const {
    computeCpuScaleMax,
    computeTrafficBarMetrics,
    computeLiveUptimeSeconds,
    computeLiveCacheTtl,
    isMobileDevice
  } = await import('../public/dashboard.js');
  assert.equal(isMobileDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36' }), true);
  assert.equal(isMobileDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }), true);
  assert.equal(isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(isMobileDevice({ userAgentData: { mobile: true }, userAgent: 'Mozilla/5.0' }), true);
  assert.equal(isMobileDevice({ userAgentData: { mobile: false }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }), false);
  assert.equal(isMobileDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }), false);
  assert.equal(computeLiveUptimeSeconds({ baseSeconds: 42, syncedAtMs: 1000 }, 3500), 44.5);
  const liveCache = computeLiveCacheTtl({ warm: true, ttlMs: 300_000, remainingMs: 150_000, syncedAtMs: 1000 }, 6000);
  assert.equal(liveCache.warm, true);
  assert.equal(liveCache.remainingMs, 145_000);
  assert.ok(Math.abs(liveCache.percent - (145 / 300) * 100) < 0.001);
  assert.deepEqual(
    computeLiveCacheTtl({ warm: true, ttlMs: 300_000, remainingMs: 4000, syncedAtMs: 1000 }, 6000),
    { warm: false, remainingMs: 0, percent: 0 }
  );
  assert.equal(computeCpuScaleMax([0, 0.5, 2.4, 1.1]), 2.4);
  assert.equal(computeCpuScaleMax([0, 0, 0]), 0);
  const bars = computeTrafficBarMetrics([
    { count: 0, avgMs: 0 },
    { count: 4, avgMs: 12 },
    { count: 2, avgMs: 8 }
  ]);
  assert.equal(bars[0].height, 3);
  assert.equal(bars[1].height, 52);
  assert.equal(bars[2].height, 26);

  assert.equal(VP_61_CHARS, '1!2@34$5%6^78*9(0qQwWeErtTyYuiIoOpPasSdDfgGhHjJklLzZxcCvVbBnm');
  assert.equal(VP_61_CHARS.length, 61);
  const layout = buildRoblox61Layout();
  assert.equal(layout.rangeLabel, 'C2 - C7');
  assert.equal(layout.notes.length, 61);
  assert.equal(layout.notes[0], 36);
  assert.equal(layout.notes[60], 96);
  const blackSemitones = new Set([1, 3, 6, 8, 10]);
  for (const pitch of layout.notes) {
    const ch = layout.keyByPitch.get(pitch);
    assert.ok(ch);
    if (blackSemitones.has(pitch % 12)) {
      assert.ok(/^[A-Z!@$%^*()]$/.test(ch), `Expected black key for pitch ${pitch}, got ${ch}`);
    } else {
      assert.ok(/^[a-z0-9]$/.test(ch), `Expected white key for pitch ${pitch}, got ${ch}`);
    }
  }
  assert.equal(layout.keyByPitch.get(36), '1');
  assert.equal(layout.keyByPitch.get(37), '!');
  assert.equal(layout.keyByPitch.get(64), 'u');
  assert.equal(layout.keyByPitch.get(65), 'i');
  assert.equal(layout.keyByPitch.get(66), 'I');
  assert.equal(layout.keyByPitch.get(76), 'f');
  assert.equal(layout.keyByPitch.get(77), 'g');
  assert.equal(layout.keyByPitch.get(78), 'G');
  assert.equal(layout.keyByPitch.get(96), 'm');
  const slots = createPianoSlots(layout.notes);
  assert.equal(slots.filter(s => s.white).length, 36);
  assert.equal(slots.filter(s => s.sharp).length, 25);
  for (const slot of slots) {
    if (slot.white && (slot.white.pitch % 12 === 4 || slot.white.pitch % 12 === 11)) {
      assert.equal(slot.sharp, undefined);
    }
  }

  assert.equal(getTrackColor(0, 1), '#1DB954');
  assert.equal(getTrackColor(1, 2), TRACK_COLORS[1]);
  const buildSmf = (tracks) => {
    const chunks = tracks.map(bytes => {
      const hdr = Buffer.alloc(8);
      hdr.write('MTrk', 0);
      hdr.writeUInt32BE(bytes.length, 4);
      return Buffer.concat([hdr, Buffer.from(bytes)]);
    });
    const mthd = Buffer.alloc(14);
    mthd.write('MThd', 0);
    mthd.writeUInt32BE(6, 4);
    mthd.writeUInt16BE(1, 8);
    mthd.writeUInt16BE(chunks.length, 10);
    mthd.writeUInt16BE(480, 12);
    const raw = Buffer.concat([mthd, ...chunks]);
    return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  };
  const multi = parseMidi(buildSmf([
    [0x00, 0x90, 60, 100, 0x60, 0x80, 60, 0, 0x00, 0xff, 0x2f, 0x00],
    [0x00, 0x91, 64, 100, 0x60, 0x81, 64, 0, 0x00, 0xff, 0x2f, 0x00]
  ]));
  assert.equal(multi.trackCount, 2);
  assert.equal(multi.events[0].track, 0);
  assert.equal(multi.events[1].track, 1);

  // Verify CC64 sustain parsing, same-tick re-pedaling, threshold (64 vs 63), GM ch9 skip & duration extension
  // 480 PPQN at default 120 BPM (500000 us/beat) -> 480 ticks = 0.5s, 240 ticks (0x81 0x70) = 0.25s
  const sustainSmf = parseMidi(buildSmf([
    [
      0x00, 0xb9, 64, 127,          // ch 9 (percussion) CC64 on -> ignored
      0x00, 0xb0, 64, 64,           // tick 0 (0.0s): sustain ON
      0x00, 0x90, 60, 100,          // tick 0: C4 on
      0x81, 0x70, 0x80, 60, 0,      // tick 240 (0.25s): C4 off
      0x81, 0x70, 0xb0, 64, 63,     // tick 480 (0.5s): sustain OFF (value 63 < 64)
      0x00, 0xb0, 64, 127,          // tick 480 (0.5s): immediate re-pedal ON
      0x83, 0x60, 0xb0, 64, 0,      // tick 960 (1.0s): trailing sustain OFF after notes ended
      0x00, 0xff, 0x2f, 0x00
    ]
  ]));
  assert.deepEqual(sustainSmf.sustainEvents, [
    { time: 0, active: true },
    { time: 0.5, active: false },
    { time: 0.5, active: true },
    { time: 1.0, active: false }
  ]);
  assert.ok(sustainSmf.duration >= 1.0);

  // Verify CC64 (Sustain), CC66 (Sostenuto), CC67 (Soft) multi-pedal tracking
  const allPedalsSmf = parseMidi(buildSmf([
    [
      0x00, 0xb0, 67, 100,       // tick 0 (0.0s): soft ON
      0x81, 0x70, 0xb0, 66, 90,  // tick 240 (0.25s): sostenuto ON
      0x81, 0x70, 0xb0, 64, 127, // tick 480 (0.5s): sustain ON
      0x81, 0x70, 0xb0, 121, 0,  // tick 720 (0.75s): Reset All Controllers -> all OFF
      0x00, 0xff, 0x2f, 0x00
    ]
  ]));
  assert.deepEqual(allPedalsSmf.pedalEvents, [
    { time: 0, sustain: false, sostenuto: false, soft: true },
    { time: 0.25, sustain: false, sostenuto: true, soft: true },
    { time: 0.5, sustain: true, sostenuto: true, soft: true },
    { time: 0.75, sustain: false, sostenuto: false, soft: false }
  ]);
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

import {
  attachCustomScrollViewer,
  createGradientSweep,
  createRefreshIcon,
  createThemeToggleIcon,
  revealThemeFrom
} from './amp-ui.js';
import { initPiano } from './piano.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const THEME_KEY = 'amp-addon-theme';
const POLL_MS = 5000;

const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);

function isReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export function computeCpuScaleMax(samples) {
  if (!Array.isArray(samples) || !samples.length) return 0;
  let peak = 0;
  for (const raw of samples) {
    const v = Number(raw);
    if (Number.isFinite(v) && v > peak) peak = v;
  }
  return peak;
}

export function computeTrafficBarMetrics(history, { width = 300, height = 54, gap = 4 } = {}) {
  if (!Array.isArray(history) || !history.length) return [];
  let max = 1;
  for (const bucket of history) {
    const c = Number(bucket?.count) || 0;
    if (c > max) max = c;
  }
  const barWidth = (width - gap * Math.max(0, history.length - 1)) / Math.max(1, history.length);
  return history.map((bucket, idx) => {
    const count = Math.max(0, Number(bucket?.count) || 0);
    const avgMs = Number(bucket?.avgMs) || 0;
    return {
      x: idx * (barWidth + gap),
      width: barWidth,
      height: count > 0 ? Math.max(6, (count / max) * (height - 2)) : 3,
      active: count > 0,
      count,
      avgMs
    };
  });
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return 'N/A';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / (1024 ** idx)).toFixed(1)} ${units[idx]}`;
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m ${rem}s`;
  if (h > 0) return `${h}h ${m}m ${rem}s`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

export function computeLiveUptimeSeconds(anchor, nowMs) {
  if (!anchor) return 0;
  const elapsedSec = Math.max(0, (Number(nowMs) - anchor.syncedAtMs) / 1000);
  return Math.max(0, Number(anchor.baseSeconds) || 0) + elapsedSec;
}

export function computeLiveCacheTtl(anchor, nowMs) {
  if (!anchor || !anchor.warm || !(anchor.ttlMs > 0)) {
    return { warm: false, remainingMs: 0, percent: 0 };
  }
  const elapsedMs = Math.max(0, Number(nowMs) - anchor.syncedAtMs);
  const remainingMs = Math.max(0, anchor.remainingMs - elapsedMs);
  const warm = remainingMs > 0;
  const percent = warm ? Math.min(100, Math.max(0, (remainingMs / anchor.ttlMs) * 100)) : 0;
  return { warm, remainingMs, percent };
}

function createLiveClocks({ uptimeEl, ttlTextEl, ttlFillEl, warmPillEl } = {}) {
  let uptimeAnchor = null;
  let cacheAnchor = null;
  let displayedPct = 0;
  let fillTween = null;
  let rafId = null;
  let running = false;
  let lastUptimeText = '';
  let lastCacheText = '';
  let lastWarm = null;

  function render(nowMs = performance.now()) {
    if (uptimeAnchor && uptimeEl) {
      const text = `Uptime ${formatDuration(Math.floor(computeLiveUptimeSeconds(uptimeAnchor, nowMs)))}`;
      if (text !== lastUptimeText) {
        lastUptimeText = text;
        uptimeEl.textContent = text;
      }
    }

    if (cacheAnchor) {
      const live = computeLiveCacheTtl(cacheAnchor, nowMs);
      const ttlText = live.warm ? `${formatDuration(Math.ceil(live.remainingMs / 1000))} left` : 'Expired / Empty';
      if (ttlTextEl && ttlText !== lastCacheText) {
        lastCacheText = ttlText;
        ttlTextEl.textContent = ttlText;
      }
      if (warmPillEl && lastWarm !== live.warm) {
        lastWarm = live.warm;
        warmPillEl.textContent = live.warm ? 'Warm' : 'Cold';
        warmPillEl.className = live.warm ? 'meta-pill accent' : 'meta-pill';
      }
      if (ttlFillEl) {
        let pct = live.percent;
        if (fillTween) {
          const t = Math.min(1, (nowMs - fillTween.startTime) / fillTween.durationMs);
          const eased = 1 - Math.pow(1 - t, 3);
          pct = fillTween.fromPct + (live.percent - fillTween.fromPct) * eased;
          if (t >= 1) fillTween = null;
        }
        displayedPct = pct;
        ttlFillEl.style.transform = `scaleX(${Math.max(0, Math.min(1, pct / 100)).toFixed(5)})`;
      }
    }
  }

  function tick(nowMs) {
    if (!running) return;
    render(nowMs);
    rafId = requestAnimationFrame(tick);
  }

  return {
    syncUptime(serverSeconds, nowMs = performance.now()) {
      const incoming = Math.max(0, Number(serverSeconds) || 0);
      if (!uptimeAnchor) {
        uptimeAnchor = { baseSeconds: incoming, syncedAtMs: nowMs };
      } else {
        const current = computeLiveUptimeSeconds(uptimeAnchor, nowMs);
        if (Math.abs(incoming - current) >= 1.5) {
          uptimeAnchor = { baseSeconds: incoming, syncedAtMs: nowMs };
        } else {
          const aligned = Math.max(Math.floor(current), current + (incoming - current) * 0.25);
          uptimeAnchor = { baseSeconds: aligned, syncedAtMs: nowMs };
        }
      }
      render(nowMs);
    },
    syncCache({ warm, ttlMs, ttlRemainingMs } = {}, nowMs = performance.now()) {
      const ttl = Math.max(0, Number(ttlMs) || 300_000);
      const incomingRem = warm ? Math.max(0, Number(ttlRemainingMs) || 0) : 0;
      const prev = computeLiveCacheTtl(cacheAnchor, nowMs);
      let nextRem = incomingRem;
      if (cacheAnchor && prev.warm && incomingRem > 0 && Math.abs(incomingRem - prev.remainingMs) < 900) {
        nextRem = Math.min(prev.remainingMs, incomingRem);
      }
      cacheAnchor = {
        warm: Boolean(warm && nextRem > 0),
        ttlMs: ttl,
        remainingMs: nextRem,
        syncedAtMs: nowMs
      };
      const nextLive = computeLiveCacheTtl(cacheAnchor, nowMs);
      if (!isReducedMotion() && Math.abs(nextLive.percent - displayedPct) > 0.6) {
        fillTween = { fromPct: displayedPct, startTime: nowMs, durationMs: 300 };
      } else {
        fillTween = null;
      }
      render(nowMs);
    },
    start() {
      if (running || typeof requestAnimationFrame !== 'function') return;
      running = true;
      render(performance.now());
      rafId = requestAnimationFrame(tick);
    },
    stop() {
      running = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }
  };
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString();
}

function createTrafficBarChart(svg) {
  const W = 300;
  const H = 54;
  const GAP = 4;
  const DURATION_MS = 420;
  let bars = [];
  let currentHeights = [];
  let rafId = null;

  function applyHeights(heights) {
    for (let i = 0; i < bars.length; i++) {
      const h = Math.max(0, heights[i] ?? 3);
      bars[i].rect.setAttribute('y', (H - h).toFixed(2));
      bars[i].rect.setAttribute('height', h.toFixed(2));
    }
  }

  return {
    update(history) {
      if (!svg || !Array.isArray(history) || !history.length) return;
      const metrics = computeTrafficBarMetrics(history, { width: W, height: H, gap: GAP });

      if (bars.length !== metrics.length) {
        svg.innerHTML = '';
        bars = metrics.map((m) => {
          const rect = document.createElementNS(SVG_NS, 'rect');
          rect.setAttribute('class', 'traffic-bar');
          rect.setAttribute('x', m.x.toFixed(1));
          rect.setAttribute('width', m.width.toFixed(1));
          rect.setAttribute('y', String(H - 3));
          rect.setAttribute('height', '3');
          rect.setAttribute('rx', '2');
          const title = document.createElementNS(SVG_NS, 'title');
          rect.appendChild(title);
          svg.appendChild(rect);
          return { rect, title };
        });
        currentHeights = metrics.map(() => 3);
      }

      const startHeights = currentHeights.slice();
      const targetHeights = metrics.map((m, i) => {
        bars[i].rect.setAttribute('x', m.x.toFixed(1));
        bars[i].rect.setAttribute('width', m.width.toFixed(1));
        bars[i].rect.setAttribute('fill', m.active ? 'var(--accent)' : 'var(--track-groove-bg)');
        bars[i].rect.setAttribute('opacity', m.active ? '0.9' : '1');
        bars[i].title.textContent = `${m.count} req (${m.avgMs} ms avg)`;
        return m.height;
      });

      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }

      const unchanged = targetHeights.every((h, i) => Math.abs(h - (startHeights[i] ?? 3)) < 0.05);
      if (isReducedMotion() || typeof requestAnimationFrame !== 'function' || unchanged) {
        currentHeights = targetHeights.slice();
        applyHeights(currentHeights);
        return;
      }

      const startTime = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - startTime) / DURATION_MS);
        const eased = 1 - Math.pow(1 - t, 3);
        for (let i = 0; i < targetHeights.length; i++) {
          currentHeights[i] = startHeights[i] + (targetHeights[i] - startHeights[i]) * eased;
        }
        applyHeights(currentHeights);
        if (t < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          rafId = null;
          currentHeights = targetHeights.slice();
          applyHeights(currentHeights);
        }
      };
      rafId = requestAnimationFrame(step);
    }
  };
}

function createCpuSparklineChart(svg, { maxSamples = 28 } = {}) {
  const W = 300;
  const H = 54;
  const TOP_PAD = 2;
  const BOTTOM_Y = H - 2;
  const SPAN_Y = BOTTOM_Y - TOP_PAD;
  const dx = W / Math.max(1, maxSamples - 1);
  const DURATION_MS = 450;

  let initialized = false;
  let areaPath = null;
  let linePath = null;
  let titleEl = null;
  let samples = [];
  let displayMax = 0;
  let animState = null;

  function ensureDom() {
    if (initialized || !svg) return;
    initialized = true;
    svg.innerHTML = '';

    const defs = document.createElementNS(SVG_NS, 'defs');
    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', 'cpuAreaGrad');
    grad.setAttribute('x1', '0');
    grad.setAttribute('y1', '0');
    grad.setAttribute('x2', '0');
    grad.setAttribute('y2', '1');

    const stopTop = document.createElementNS(SVG_NS, 'stop');
    stopTop.setAttribute('offset', '0%');
    stopTop.setAttribute('stop-color', 'var(--accent)');
    stopTop.setAttribute('stop-opacity', '0.32');

    const stopBot = document.createElementNS(SVG_NS, 'stop');
    stopBot.setAttribute('offset', '100%');
    stopBot.setAttribute('stop-color', 'var(--accent)');
    stopBot.setAttribute('stop-opacity', '0');

    grad.append(stopTop, stopBot);

    const clipPath = document.createElementNS(SVG_NS, 'clipPath');
    clipPath.setAttribute('id', 'cpuSparkClip');
    const clipRect = document.createElementNS(SVG_NS, 'rect');
    clipRect.setAttribute('x', '0');
    clipRect.setAttribute('y', '0');
    clipRect.setAttribute('width', String(W));
    clipRect.setAttribute('height', String(H));
    clipPath.appendChild(clipRect);

    defs.append(grad, clipPath);

    const group = document.createElementNS(SVG_NS, 'g');
    group.setAttribute('clip-path', 'url(#cpuSparkClip)');

    areaPath = document.createElementNS(SVG_NS, 'path');
    areaPath.setAttribute('class', 'cpu-area');
    areaPath.setAttribute('fill', 'url(#cpuAreaGrad)');

    linePath = document.createElementNS(SVG_NS, 'path');
    linePath.setAttribute('class', 'cpu-line');
    linePath.setAttribute('fill', 'none');
    linePath.setAttribute('stroke', 'var(--accent)');
    linePath.setAttribute('stroke-width', '2');
    linePath.setAttribute('stroke-linecap', 'round');
    linePath.setAttribute('stroke-linejoin', 'round');

    titleEl = document.createElementNS(SVG_NS, 'title');
    group.append(areaPath, linePath);
    svg.append(defs, group, titleEl);
  }

  function renderFrame(ptsSamples, offsetX, scaleMax) {
    if (!areaPath || !linePath || !ptsSamples.length) return;
    let firstX = 0;
    let lastX = 0;
    const coords = ptsSamples.map((v, i) => {
      const x = i * dx - offsetX;
      const y = scaleMax > 0
        ? BOTTOM_Y - (Math.min(scaleMax, Math.max(0, v)) / scaleMax) * SPAN_Y
        : BOTTOM_Y;
      if (i === 0) firstX = x;
      if (i === ptsSamples.length - 1) lastX = x;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });

    const lineD = `M ${coords.join(' L ')}`;
    const areaD = `${lineD} L ${lastX.toFixed(2)},${H} L ${firstX.toFixed(2)},${H} Z`;
    linePath.setAttribute('d', lineD);
    areaPath.setAttribute('d', areaD);
  }

  return {
    push(value) {
      if (!svg) return;
      ensureDom();
      const num = Number(value);
      const cleanVal = Number.isFinite(num) && num > 0 ? num : 0;

      if (!samples.length) {
        samples = Array(Math.max(1, maxSamples - 1)).fill(0);
        samples.push(cleanVal);
        if (samples.length > maxSamples) samples = samples.slice(-maxSamples);
        displayMax = computeCpuScaleMax(samples);
        if (titleEl) titleEl.textContent = `Peak ${displayMax.toFixed(1)}% CPU`;
        renderFrame(samples, 0, displayMax);
        return;
      }

      if (animState) {
        cancelAnimationFrame(animState.rafId);
        samples = animState.extendedSamples.slice(-maxSamples);
        animState = null;
      }

      const extended = [...samples, cleanVal];
      const nextSamples = extended.slice(-maxSamples);
      const fromMax = displayMax;
      const targetMax = computeCpuScaleMax(nextSamples);
      if (titleEl) titleEl.textContent = `Peak ${targetMax.toFixed(1)}% CPU`;

      if (isReducedMotion() || typeof requestAnimationFrame !== 'function') {
        samples = nextSamples;
        displayMax = targetMax;
        renderFrame(samples, 0, displayMax);
        return;
      }

      const startTime = performance.now();
      const tick = (now) => {
        const p = Math.min(1, (now - startTime) / DURATION_MS);
        const eased = 1 - Math.pow(1 - p, 3);
        const offsetX = eased * dx;
        const curMax = fromMax === 0
          ? targetMax
          : (targetMax === 0
              ? fromMax * (1 - eased)
              : fromMax + (targetMax - fromMax) * eased);
        displayMax = curMax;
        renderFrame(extended, offsetX, curMax);

        if (p < 1) {
          animState.rafId = requestAnimationFrame(tick);
        } else {
          animState = null;
          samples = nextSamples;
          displayMax = targetMax;
          renderFrame(samples, 0, displayMax);
        }
      };

      animState = {
        extendedSamples: extended,
        rafId: requestAnimationFrame(tick)
      };
    }
  };
}

function renderEndpointBreakdown(container, byEndpoint) {
  if (!container || !byEndpoint) return;
  const entries = Object.entries(byEndpoint);
  const max = Math.max(1, ...entries.map(([, count]) => count));
  const existing = new Map();
  for (const child of Array.from(container.children)) {
    const key = child.dataset?.endpoint;
    if (key) existing.set(key, child);
  }

  const ordered = [];
  for (const [name, count] of entries) {
    let row = existing.get(name);
    let fill;
    let val;
    if (!row) {
      row = document.createElement('div');
      row.className = 'endpoint-bar-row';
      row.dataset.endpoint = name;

      const label = document.createElement('span');
      label.className = 'endpoint-name';
      label.textContent = name;

      const track = document.createElement('div');
      track.className = 'bar-track';
      fill = document.createElement('div');
      fill.className = 'bar-fill';
      fill.style.width = '0%';
      track.appendChild(fill);

      val = document.createElement('span');
      val.className = 'endpoint-count tabular';

      row.append(label, track, val);
    } else {
      fill = row.querySelector('.bar-fill');
      val = row.querySelector('.endpoint-count');
      existing.delete(name);
    }

    if (fill) {
      const nextWidth = count > 0 ? `${Math.max(4, (count / max) * 100)}%` : '0%';
      requestAnimationFrame(() => {
        fill.style.width = nextWidth;
      });
    }
    if (val) val.textContent = formatNumber(count);
    ordered.push(row);
  }

  for (const stale of existing.values()) {
    stale.remove();
  }
  for (const row of ordered) {
    if (row.parentElement !== container) {
      container.appendChild(row);
    }
  }
}

function setTheme(theme) {
  const resolved = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = resolved;
  try {
    localStorage.setItem(THEME_KEY, resolved);
  } catch {
    // Ignore storage restriction
  }
}

function initThemeToggle() {
  const btn = $('theme-toggle-btn');
  if (!btn) return;
  const icon = createThemeToggleIcon(btn, {
    size: 16,
    isDark: document.documentElement.dataset.theme !== 'light'
  });
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    void revealThemeFrom(btn, () => {
      setTheme(next);
      icon.setDark(next === 'dark');
    });
  });
}

function buildDeepLinkUrl() {
  const manifestUrl = `${window.location.origin}/manifest.json`;
  return `automidiplayer://add-source?url=${encodeURIComponent(manifestUrl)}`;
}

function launchDeepLink(url) {
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.src = url;
  document.body.appendChild(iframe);
  setTimeout(() => {
    iframe.remove();
  }, 1500);
}

export function isMobileDevice(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  if (nav.userAgentData && typeof nav.userAgentData.mobile === 'boolean') {
    return nav.userAgentData.mobile;
  }
  const ua = String(nav.userAgent || '');
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  if (nav.platform === 'MacIntel' && Number(nav.maxTouchPoints) > 1) {
    return true;
  }
  return false;
}

function initAddToApp() {
  const btn = $('add-to-app-btn');
  const label = $('add-to-app-label');
  const fallbackWrap = $('open-app-fallback-sweep');
  const fallbackTitle = $('open-app-fallback-title');
  const fallbackBody = $('open-app-fallback-body');
  const fallbackCopyBtn = $('fallback-copy-btn');
  const fallbackDismissBtn = $('fallback-dismiss-btn');
  if (!btn) return;
  if (isMobileDevice()) {
    document.documentElement?.classList.add('is-mobile-os');
    btn.hidden = true;
    if (fallbackWrap) fallbackWrap.hidden = true;
    return;
  }

  const fallbackSweep = fallbackWrap
    ? createGradientSweep(fallbackWrap, {
        visible: false,
        duration: 0.34,
        gradientLength: '28px',
        collapseMargin: 'top',
        marginAmount: '14px'
      })
    : null;

  const defaultTitle = fallbackTitle ? fallbackTitle.textContent : '';
  const defaultBodyHtml = fallbackBody ? fallbackBody.innerHTML : '';
  btn.href = buildDeepLinkUrl();

  let labelTimer = null;
  let fallbackTimer = null;
  let copyTimer = null;
  let detachFallbackListeners = null;

  fallbackDismissBtn?.addEventListener('click', () => {
    fallbackSweep?.setVisible(false);
  });

  fallbackCopyBtn?.addEventListener('click', async () => {
    const manifestUrl = `${window.location.origin}/manifest.json`;
    try {
      await navigator.clipboard.writeText(manifestUrl);
      fallbackCopyBtn.textContent = 'Copied Manifest URL';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        fallbackCopyBtn.textContent = 'Copy Manifest URL';
      }, 1800);
    } catch {
      window.prompt('Copy manifest URL:', manifestUrl);
    }
  });

  btn.addEventListener('click', (event) => {
    event.preventDefault();
    const deepLinkUrl = buildDeepLinkUrl();
    btn.href = deepLinkUrl;
    if (window.location.protocol !== 'https:') {
      if (fallbackSweep?.isVisible()) {
        fallbackSweep.setVisible(false);
        return;
      }
      if (fallbackTitle) fallbackTitle.textContent = 'HTTPS required for one-click add';
      if (fallbackBody) {
        fallbackBody.textContent =
          'Deploy this add-on to Vercel or a public HTTPS domain so Auto MIDI Player can verify and add its manifest URL. Local HTTP hosts (such as 127.0.0.1) are for local testing only.';
      }
      fallbackSweep?.setVisible(true);
      return;
    }

    detachFallbackListeners?.();
    if (fallbackSweep?.isVisible()) {
      fallbackSweep.setVisible(false);
    }

    if (label) {
      label.textContent = 'Opening Auto MIDI Player...';
      clearTimeout(labelTimer);
      labelTimer = setTimeout(() => {
        label.textContent = 'Add to Auto MIDI Player';
      }, 2200);
    }

    clearTimeout(fallbackTimer);
    let settled = false;
    const detach = () => {
      clearTimeout(fallbackTimer);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      if (detachFallbackListeners === detach) detachFallbackListeners = null;
    };
    const cancelFallback = () => {
      settled = true;
      detach();
      fallbackSweep?.setVisible(false);
    };
    const onBlur = () => cancelFallback();
    const onVisibility = () => {
      if (document.hidden) cancelFallback();
    };
    detachFallbackListeners = detach;
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);

    launchDeepLink(deepLinkUrl);

    fallbackTimer = setTimeout(() => {
      if (settled) return;
      cancelFallback();
      if (fallbackTitle) fallbackTitle.textContent = defaultTitle;
      if (fallbackBody) fallbackBody.innerHTML = defaultBodyHtml;
      fallbackSweep?.setVisible(true);
    }, 1800);
  });
}

function initCopyManifest() {
  const btn = $('copy-manifest-btn');
  const label = $('copy-manifest-label');
  if (!btn || !label) return;
  let timer = null;
  btn.addEventListener('click', async () => {
    const manifestUrl = `${window.location.origin}/manifest.json`;
    try {
      await navigator.clipboard.writeText(manifestUrl);
      label.textContent = 'Copied Manifest URL';
      clearTimeout(timer);
      timer = setTimeout(() => {
        label.textContent = 'Copy Manifest URL';
      }, 1800);
    } catch {
      window.prompt('Copy manifest URL:', manifestUrl);
    }
  });
}

async function inspectManifestEdge() {
  try {
    const res = await fetch('/manifest.json', { cache: 'default' });
    const cacheHeader = res.headers.get('x-vercel-cache');
    const age = res.headers.get('age');
    const manifest = res.ok ? await res.json() : null;
    return {
      edgeStatus: cacheHeader || 'Local / Origin',
      ageSeconds: age ? Number(age) : null,
      manifest
    };
  } catch {
    return { edgeStatus: 'Unavailable', ageSeconds: null, manifest: null };
  }
}

function updateDashboard(data, charts) {
  const service = data.service || {};
  const upstream = service.upstream || {};
  const traffic = data.traffic || {};
  const cpu = data.cpu || {};
  const storage = data.storage || {};
  const memory = storage.memory || {};
  const disk = storage.disk || {};
  const cache = storage.cache || {};

  // Header source link
  const sourceLink = $('source-link');
  const sourceLinkIcon = $('source-link-icon');
  const sourceLinkLabel = $('source-link-label');
  if (sourceLink && upstream.url) {
    sourceLink.href = upstream.url;
  }
  if (sourceLinkLabel && (upstream.label || upstream.name)) {
    sourceLinkLabel.textContent = upstream.label || upstream.name;
  }
  if (sourceLinkIcon && service.icon) {
    sourceLinkIcon.src = service.icon;
  }

  // Hero card
  const heroIcon = $('hero-icon');
  if (heroIcon && service.icon) heroIcon.src = service.icon;
  if ($('hero-name')) $('hero-name').textContent = service.name || 'MIDI Source';

  if ($('protocol-badge')) $('protocol-badge').textContent = `Protocol v${service.protocolVersion ?? 1}`;
  if ($('version-badge')) $('version-badge').textContent = `v${service.version || '0.1.0'}`;
  if ($('runtime-badge')) {
    const hostLabel = service.runtime === 'vercel' ? 'Vercel' : 'Node';
    $('runtime-badge').textContent = `${hostLabel} · ${service.region || 'local'}`;
  }
  charts?.liveClocks?.syncUptime(service.uptimeSeconds);

  const upstreamLink = $('upstream-link');
  if (upstreamLink && upstream.url) {
    upstreamLink.href = upstream.url;
    $('upstream-link-text').textContent = upstream.label || upstream.url;
  }
  if ($('upstream-latency')) {
    $('upstream-latency').textContent = upstream.reachable
      ? `${upstream.latencyMs ?? 0} ms · HTTP ${upstream.httpStatus ?? 200}`
      : (upstream.error || 'Unreachable');
  }
  if ($('upstream-catalog')) {
    if (upstream.catalogPages !== null && upstream.catalogPages !== undefined) {
      $('upstream-catalog').textContent = `${formatNumber(upstream.catalogPages)} catalog pages`;
    } else if (upstream.catalogItems !== null && upstream.catalogItems !== undefined) {
      $('upstream-catalog').textContent = `${formatNumber(upstream.catalogItems)} catalog items`;
    } else {
      $('upstream-catalog').textContent = upstream.mode === 'sample' ? 'Bundled Sample' : 'Upstream Catalog';
    }
  }

  const endpointPills = $('endpoint-pills');
  if (endpointPills && service.endpoints) {
    endpointPills.innerHTML = '';
    for (const path of Object.values(service.endpoints)) {
      const pill = document.createElement('span');
      pill.className = 'endpoint-pill';
      pill.textContent = String(path);
      endpointPills.appendChild(pill);
    }
  }

  // Traffic card
  if ($('total-requests')) $('total-requests').textContent = formatNumber(traffic.totalRequests);
  if ($('traffic-scope')) {
    const badge = $('traffic-scope');
    badge.textContent = traffic.scope === 'persistent' ? 'Global Persistent' : 'Warm Instance';
    badge.title = traffic.scope === 'persistent' ? 'Traffic saved across server instances'
      : traffic.persistence === 'unavailable' ? 'Shared storage is unavailable. Showing this instance.'
      : 'This instance keeps traffic in memory. Connect shared storage to retain traffic across restarts.';
  }
  if ($('in-flight')) $('in-flight').textContent = formatNumber(traffic.inFlight);
  if ($('peak-in-flight')) $('peak-in-flight').textContent = `Peak ${formatNumber(traffic.peakInFlight)}`;
  if ($('req-per-min')) $('req-per-min').textContent = formatNumber(traffic.requestsPerMinute);
  if ($('avg-latency')) $('avg-latency').textContent = `${traffic.avgLatencyMs ?? 0} ms`;
  if ($('p95-latency')) $('p95-latency').textContent = `p95: ${traffic.p95LatencyMs ?? 0} ms`;

  charts?.trafficChart?.update(traffic.history || []);
  renderEndpointBreakdown($('endpoint-bars'), traffic.byEndpoint);

  const resp = traffic.responses || {};
  if ($('resp-ok')) $('resp-ok').textContent = `2xx: ${formatNumber(resp.ok)}`;
  if ($('resp-client')) $('resp-client').textContent = `4xx: ${formatNumber(resp.clientError)}`;
  if ($('resp-server')) $('resp-server').textContent = `5xx: ${formatNumber(resp.serverError)}`;
  if ($('status-checks')) $('status-checks').textContent = `Health polls: ${formatNumber(traffic.statusChecks)}`;

  // CPU card
  const activeCpu = Number(cpu.activeCorePercent || 0);

  if ($('cpu-active')) $('cpu-active').textContent = `${activeCpu.toFixed(1)}%`;
  if ($('cpu-util-sub')) $('cpu-util-sub').textContent = `${Number(cpu.utilizationPercent || 0).toFixed(1)}% across ${cpu.cores || 1} vCPU`;
  if ($('cpu-per-req')) $('cpu-per-req').textContent = `${cpu.avgActiveMsPerRequest ?? 0} ms`;
  if ($('cpu-loop-lag')) $('cpu-loop-lag').textContent = `${cpu.eventLoopLagMs?.mean ?? 0} ms`;
  if ($('cpu-loop-p95')) $('cpu-loop-p95').textContent = `p95: ${cpu.eventLoopLagMs?.p95 ?? 0} ms`;

  charts?.cpuChart?.push(activeCpu);

  const userMs = Number(cpu.userMs || 0);
  const sysMs = Number(cpu.systemMs || 0);
  const totalCpuMs = Math.max(0.01, userMs + sysMs);
  if ($('cpu-user-ms')) $('cpu-user-ms').textContent = `${userMs.toFixed(1)} ms`;
  if ($('cpu-sys-ms')) $('cpu-sys-ms').textContent = `${sysMs.toFixed(1)} ms`;
  if ($('cpu-total-ms')) $('cpu-total-ms').textContent = `${Number(cpu.totalMs || 0).toFixed(1)} ms`;
  if ($('cpu-user-bar')) $('cpu-user-bar').style.width = `${((userMs / totalCpuMs) * 100).toFixed(1)}%`;

  if ($('cpu-cores')) $('cpu-cores').textContent = `${cpu.cores || 1} (${cpu.model || 'Virtual CPU'})`;
  if ($('cpu-arch')) $('cpu-arch').textContent = `${cpu.platform || ''} / ${cpu.arch || ''}`;
  if ($('cpu-runtime')) $('cpu-runtime').textContent = `${service.nodeVersion || 'Node 22'} (${service.region || 'local'})`;
  if ($('cpu-load')) {
    $('cpu-load').textContent = Array.isArray(cpu.loadAvg)
      ? cpu.loadAvg.map(v => v.toFixed(2)).join(' · ')
      : 'N/A (Windows)';
  }

  // Storage & Memory card
  const heapUsed = Number(memory.heapUsedBytes || 0);
  const heapTotal = Number(memory.heapTotalBytes || 0);
  const external = Number(memory.externalBytes || 0);
  const cacheBytes = Number(cache.estimatedBytes || 0);
  const heapCore = Math.max(0, heapUsed - Math.min(heapUsed, cacheBytes));
  const heapReserved = Math.max(0, heapTotal - heapUsed);
  const rss = Number(memory.rssBytes || 0);
  const limit = Number(memory.limitBytes || rss || 1);

  if ($('memory-summary')) {
    $('memory-summary').textContent = `${formatBytes(rss)} RSS / ${formatBytes(limit)} limit`;
  }

  const segHeap = $('seg-heap');
  const segExt = $('seg-ext');
  const segCache = $('seg-cache');
  const segReserved = $('seg-reserved');
  if (segHeap) {
    segHeap.style.flexGrow = String(heapCore);
    segHeap.style.display = heapCore > 0 ? 'block' : 'none';
  }
  if (segCache) {
    segCache.style.flexGrow = String(cacheBytes);
    segCache.style.display = cacheBytes > 0 ? 'block' : 'none';
    segCache.style.minWidth = cacheBytes > 0 ? '6px' : '0';
  }
  if (segExt) {
    segExt.style.flexGrow = String(external);
    segExt.style.display = external > 0 ? 'block' : 'none';
  }
  if (segReserved) {
    segReserved.style.flexGrow = String(heapReserved);
    segReserved.style.display = heapReserved > 0 ? 'block' : 'none';
  }

  if ($('leg-heap')) $('leg-heap').textContent = formatBytes(heapCore);
  if ($('leg-cache')) $('leg-cache').textContent = formatBytes(cacheBytes);
  if ($('leg-ext')) $('leg-ext').textContent = formatBytes(external);
  if ($('leg-reserved')) $('leg-reserved').textContent = formatBytes(heapReserved);

  if ($('bundle-size')) $('bundle-size').textContent = formatBytes(disk.publicAssetsBytes);
  if ($('bundle-files')) $('bundle-files').textContent = `${formatNumber(disk.publicFileCount)} static files in public/`;
  if ($('tmp-disk')) {
    $('tmp-disk').textContent = disk.tmpUsedBytes !== null && disk.tmpUsedBytes !== undefined
      ? formatBytes(disk.tmpUsedBytes)
      : 'Restricted';
  }
  if ($('tmp-disk-sub')) {
    $('tmp-disk-sub').textContent = disk.tmpTotalBytes !== null && disk.tmpTotalBytes !== undefined
      ? `${formatBytes(disk.tmpAvailableBytes)} free of ${formatBytes(disk.tmpTotalBytes)}`
      : 'Ephemeral /tmp stats unavailable';
  }

  // Separate Cache Sub-Detail
  charts?.liveClocks?.syncCache(cache);
  if ($('cache-items')) $('cache-items').textContent = formatNumber(cache.items);
  if ($('cache-pages')) {
    $('cache-pages').textContent = cache.totalPages !== null && cache.totalPages !== undefined
      ? `${formatNumber(cache.pages)} / ${formatNumber(cache.totalPages)} pages`
      : `${formatNumber(cache.pages)} page(s)`;
  }
  if ($('cache-size')) $('cache-size').textContent = formatBytes(cache.estimatedBytes);
  if ($('cache-hit-rate')) {
    $('cache-hit-rate').textContent = cache.hitRate !== null && cache.hitRate !== undefined
      ? `${cache.hitRate}%`
      : '-';
  }
  if ($('cache-hits-sub')) {
    $('cache-hits-sub').textContent = `${formatNumber(cache.hits)} hits · ${formatNumber(cache.misses)} misses`;
  }

  if ($('edge-policy') && cache.edgePolicy) {
    $('edge-policy').textContent = `s-maxage=${cache.edgePolicy.sharedMaxAgeSec}s · max-age=${cache.edgePolicy.clientMaxAgeSec}s`;
  }
}

if (typeof document !== 'undefined') {
document.addEventListener('DOMContentLoaded', () => {
  attachCustomScrollViewer($('page-scroll-content'), { fadeHeight: 36, fadeRampDistance: 32 });
  initThemeToggle();
  initAddToApp();
  initCopyManifest();
  const refreshIcon = createRefreshIcon($('refresh-icon-slot'), { size: 15 });

  initPiano({
    card: $('piano-card'),
    toolbar: $('piano-card')?.querySelector('.piano-toolbar'),
    rows: $('piano-rows'),
    rangeBadge: $('piano-range-badge'),
    layoutTabs: $('piano-layout-tabs'),
    layoutButtons: Array.from(document.querySelectorAll('[data-layout]')),
    songDropdown: $('piano-song-dropdown'),
    uploadBtn: $('piano-upload-btn'),
    playBtn: $('piano-play-btn'),
    sustainBtn: $('piano-sustain-btn'),
    muteBtn: $('piano-mute-btn'),
    volumeSlider: $('piano-volume-slider'),
    fileInput: $('piano-file-input'),
    progressLabel: $('piano-progress-label'),
    timeCurrent: $('piano-time-current'),
    timeTotal: $('piano-time-total'),
    seekbar: $('piano-seekbar'),
    onError: (msg) => {
      if ($('error-banner')) $('error-banner').hidden = false;
      if ($('error-message')) $('error-message').textContent = msg;
    }
  });

  const charts = {
    trafficChart: createTrafficBarChart($('traffic-spark')),
    cpuChart: createCpuSparklineChart($('cpu-spark')),
    liveClocks: createLiveClocks({
      uptimeEl: $('uptime-badge'),
      ttlTextEl: $('cache-ttl-text'),
      ttlFillEl: $('cache-ttl-fill'),
      warmPillEl: $('cache-warm-pill')
    })
  };
  let timer = null;
  let busy = false;

  async function refresh(forceProbe = false) {
    if (busy) return;
    busy = true;
    const refreshBtn = $('refresh-btn');
    if (forceProbe) {
      refreshBtn?.setAttribute('aria-busy', 'true');
      refreshIcon.spinOnce();
      refreshIcon.setLoading(true);
    }
    try {
      const res = await fetch(forceProbe ? '/api/health?probe=1' : '/api/health', { cache: 'no-store' });
      if (!res.ok) throw Error(`HTTP ${res.status}`);
      const data = await res.json();
      if ($('error-banner')) $('error-banner').hidden = true;
      updateDashboard(data, charts);
    } catch (error) {
      if ($('error-banner')) $('error-banner').hidden = false;
      if ($('error-message')) {
        $('error-message').textContent = `Unable to reach status endpoint (${error instanceof Error ? error.message : 'offline'}).`;
      }
    } finally {
      busy = false;
      if (forceProbe) {
        refreshIcon.setLoading(false);
        refreshBtn?.removeAttribute('aria-busy');
      }
    }
  }

  function startPolling() {
    stopPolling();
    if (!document.hidden) {
      charts.liveClocks.start();
      void refresh(false);
      timer = setInterval(() => {
        if (!document.hidden) void refresh(false);
      }, POLL_MS);
    }
  }

  function stopPolling() {
    charts.liveClocks.stop();
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopPolling();
    else startPolling();
  });
  window.addEventListener('focus', () => {
    if (!document.hidden) void refresh(false);
  });

  $('refresh-btn')?.addEventListener('click', () => void refresh(true));
  $('error-retry-btn')?.addEventListener('click', () => void refresh(true));

  void inspectManifestEdge().then(({ edgeStatus, ageSeconds }) => {
    if ($('edge-cache-status')) $('edge-cache-status').textContent = edgeStatus;
    if ($('edge-age')) {
      $('edge-age').textContent = ageSeconds !== null && Number.isFinite(ageSeconds)
        ? `Age ${ageSeconds}s`
        : 'Edge header inspected on /manifest.json';
    }
  });

  startPolling();
});
}

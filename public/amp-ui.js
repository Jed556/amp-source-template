const MOON_P0 = [3.3382, 17.0014];
const MOON_B = [
  [6.1001, 21.7851, 12.2169, 23.4241, 17.0006, 20.6622],
  [18.3033, 19.9101, 19.4000, 18.8926, 20.2353, 17.6797],
  [20.5145, 17.2741, 20.3339, 16.7141, 19.8703, 16.5482],
  [16.1029, 15.1997, 14.0851, 13.6372, 12.9142, 11.4021],
  [11.6815, 9.0491, 11.3630, 6.4716, 12.2253, 2.9386],
  [12.3445, 2.4501, 11.9587, 1.9849, 11.4565, 2.0119],
  [9.8995, 2.0954, 8.3784, 2.5426, 6.9991, 3.3390],
  [2.2154, 6.1009, 0.5764, 12.2177, 3.3382, 17.0014]
];
const CIRCLE_B = [
  [6.1001, 21.7851, 12.2169, 23.4241, 17.0006, 20.6622],
  [18.3033, 19.9101, 19.4000, 18.8926, 20.2353, 17.6797],
  [20.2353, 17.6797, 20.2353, 17.6797, 20.2353, 17.6797],
  [22.3975, 14.5377, 22.5883, 10.4396, 20.7240, 7.1121],
  [18.8598, 3.7847, 15.2651, 1.8075, 11.4565, 2.0119],
  [11.4565, 2.0119, 11.4565, 2.0119, 11.4565, 2.0119],
  [9.8995, 2.0954, 8.3784, 2.5426, 6.9991, 3.3390],
  [2.2154, 6.1009, 0.5764, 12.2177, 3.3382, 17.0014]
];

const SVG_NS = 'http://www.w3.org/2000/svg';
const BASE_MOON_ROT = -18;
const R1 = 7.2;
const R2 = 9.6;
const RAY_LEN = R2 - R1;
const RAY_COORDS = [0, 45, 90, 135, 180, 225, 270, 315].map(deg => {
  const rad = (deg * Math.PI) / 180;
  return {
    x1: +(12 + R1 * Math.cos(rad)).toFixed(3),
    y1: +(12 + R1 * Math.sin(rad)).toFixed(3),
    x2: +(12 + R2 * Math.cos(rad)).toFixed(3),
    y2: +(12 + R2 * Math.sin(rad)).toFixed(3)
  };
});

let uidCounter = 0;
let textMeasureRuler = null;

function measureTextWidth(text, refNode) {
  if (typeof document === 'undefined') return 0;
  if (!textMeasureRuler || !textMeasureRuler.isConnected) {
    textMeasureRuler = document.createElement('span');
    textMeasureRuler.setAttribute('aria-hidden', 'true');
    Object.assign(textMeasureRuler.style, {
      position: 'fixed',
      top: '-9999px',
      left: '-9999px',
      visibility: 'hidden',
      pointerEvents: 'none',
      whiteSpace: 'nowrap',
      height: 'auto',
      width: 'auto',
      padding: '0',
      margin: '0',
      border: 'none',
      display: 'inline-block'
    });
    document.body.appendChild(textMeasureRuler);
  }
  const style = getComputedStyle(refNode);
  textMeasureRuler.style.fontFamily = style.fontFamily;
  textMeasureRuler.style.fontSize = style.fontSize;
  textMeasureRuler.style.fontWeight = style.fontWeight;
  textMeasureRuler.style.letterSpacing = style.letterSpacing;
  textMeasureRuler.textContent = text;
  return Math.ceil(textMeasureRuler.getBoundingClientRect().width);
}

function isReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/* ==========================================
   CustomScrollViewer Port
   ========================================== */
export function attachCustomScrollViewer(
  scrollEl,
  { fadeTop = true, fadeBottom = true, fadeHeight = 36, fadeRampDistance = 32 } = {}
) {
  if (!scrollEl) return { update() {}, destroy() {} };

  function update() {
    const { scrollTop, scrollHeight, clientHeight, offsetWidth, clientWidth } = scrollEl;
    const maxScroll = scrollHeight - clientHeight;
    const measuredBar = offsetWidth - clientWidth;
    const scrollbarWidth = measuredBar > 0 ? measuredBar : (maxScroll > 1 ? 8 : 0);

    let topFadeOpacity = 0;
    let bottomFadeOpacity = 0;
    if (maxScroll > 1) {
      const rampDist = Math.max(1, fadeRampDistance);
      topFadeOpacity = Math.pow(clamp(scrollTop / rampDist, 0, 1), 0.55);
      bottomFadeOpacity = Math.pow(clamp((maxScroll - scrollTop) / rampDist, 0, 1), 0.55);
    }

    const topAlpha = fadeTop ? Math.max(0, 1 - topFadeOpacity) : 1;
    const bottomAlpha = fadeBottom ? Math.max(0, 1 - bottomFadeOpacity) : 1;
    const hasActiveFade = topAlpha < 0.999 || bottomAlpha < 0.999;

    if (!hasActiveFade) {
      scrollEl.style.webkitMaskImage = '';
      scrollEl.style.maskImage = '';
      scrollEl.style.webkitMaskSize = '';
      scrollEl.style.maskSize = '';
      scrollEl.style.webkitMaskPosition = '';
      scrollEl.style.maskPosition = '';
      scrollEl.style.webkitMaskRepeat = '';
      scrollEl.style.maskRepeat = '';
      return;
    }

    const maskGrad = `linear-gradient(to bottom, rgba(0, 0, 0, ${topAlpha.toFixed(3)}) 0px, #000 ${fadeHeight}px, #000 calc(100% - ${fadeHeight}px), rgba(0, 0, 0, ${bottomAlpha.toFixed(3)}) 100%)`;
    const solidBar = 'linear-gradient(to bottom, #000, #000)';
    const maskSize = `calc(100% - ${scrollbarWidth}px) 100%, ${scrollbarWidth}px 100%`;
    const maskPos = 'left top, right top';
    const maskImage = `${maskGrad}, ${solidBar}`;

    scrollEl.style.webkitMaskImage = maskImage;
    scrollEl.style.maskImage = maskImage;
    scrollEl.style.webkitMaskSize = maskSize;
    scrollEl.style.maskSize = maskSize;
    scrollEl.style.webkitMaskPosition = maskPos;
    scrollEl.style.maskPosition = maskPos;
    scrollEl.style.webkitMaskRepeat = 'no-repeat';
    scrollEl.style.maskRepeat = 'no-repeat';
  }

  const onScroll = () => update();
  const onResize = () => update();
  scrollEl.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => update());
    ro.observe(scrollEl);
    if (scrollEl.firstElementChild) ro.observe(scrollEl.firstElementChild);
  }

  requestAnimationFrame(() => update());

  return {
    update,
    destroy() {
      scrollEl.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    }
  };
}

/* ==========================================
   PlayPauseIcon Port
   ========================================== */
export function createPlayPauseIcon(container, { size = 16, playing = false } = {}) {
  const wrap = document.createElement('span');
  wrap.className = 'play-pause-icon' + (playing ? ' playing' : '');
  wrap.style.setProperty('--icon-size', `${size}px`);
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-hidden', 'true');

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const left = document.createElementNS(SVG_NS, 'path');
  left.setAttribute('class', 'shape shape-left');
  left.setAttribute(
    'd',
    'M 3 1.713 C 3 1.3264 3.715 0.913 4.05 1.106 C 5.4 1.886 6.75 2.665 8.1 3.445 C 8.1 3.445 8.1 3.445 8.1 3.445 C 8.1 6.48 8.1 9.52 8.1 12.555 C 8.1 12.555 8.1 12.555 8.1 12.555 C 6.75 13.335 5.4 14.114 4.05 14.894 C 3.715 15.087 3 14.6736 3 14.288 C 3 10.096 3 5.904 3 1.713 Z'
  );

  const right = document.createElementNS(SVG_NS, 'path');
  right.setAttribute('class', 'shape shape-right');
  right.setAttribute(
    'd',
    'M 7.9 3.33 C 7.9 3.33 7.9 3.33 7.9 3.33 C 10.247 4.685 12.593 6.039 14.94 7.394 C 15.15 7.515 15.25 7.75 15.25 8 C 15.25 8.25 15.15 8.485 14.94 8.606 C 12.593 9.961 10.247 11.315 7.9 12.67 C 7.9 12.67 7.9 12.67 7.9 12.67 C 7.9 11.113 7.9 9.557 7.9 8 C 7.9 6.443 7.9 4.887 7.9 3.33 Z'
  );

  svg.append(left, right);
  wrap.appendChild(svg);
  if (container) {
    container.innerHTML = '';
    container.appendChild(wrap);
  }

  return {
    el: wrap,
    setPlaying(isPlaying) {
      wrap.classList.toggle('playing', Boolean(isPlaying));
    }
  };
}

/* ==========================================
   RefreshIcon Port (Physics Arc + Chevron)
   ========================================== */
export function createRefreshIcon(container, { size = 15, duration = 0.95 } = {}) {
  const wrap = document.createElement('span');
  wrap.className = 'refresh-icon';
  wrap.style.setProperty('--icon-size', `${size}px`);
  wrap.setAttribute('aria-hidden', 'true');

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const circleEl = document.createElementNS(SVG_NS, 'circle');
  circleEl.setAttribute('class', 'arc-stroke');
  circleEl.setAttribute('cx', '12');
  circleEl.setAttribute('cy', '12');
  circleEl.setAttribute('r', '8');
  circleEl.setAttribute('transform', 'rotate(36.87, 12, 12)');

  const wingsGroupEl = document.createElementNS(SVG_NS, 'g');
  wingsGroupEl.setAttribute('class', 'wings-group');
  wingsGroupEl.setAttribute('transform', 'rotate(0, 12, 12)');

  const wing1El = document.createElementNS(SVG_NS, 'line');
  wing1El.setAttribute('class', 'chevron-wing');
  wing1El.setAttribute('x1', '18.4');
  wing1El.setAttribute('y1', '7.2');
  wing1El.setAttribute('x2', '18.4');
  wing1El.setAttribute('y2', '3.2');

  const wing2El = document.createElementNS(SVG_NS, 'line');
  wing2El.setAttribute('class', 'chevron-wing');
  wing2El.setAttribute('x1', '18.4');
  wing2El.setAttribute('y1', '7.2');
  wing2El.setAttribute('x2', '14.4');
  wing2El.setAttribute('y2', '7.2');

  wingsGroupEl.append(wing1El, wing2El);
  svg.append(circleEl, wingsGroupEl);
  wrap.appendChild(svg);

  if (container) {
    container.innerHTML = '';
    container.appendChild(wrap);
  }

  let animState = 'IDLE';
  let tail = 36.87;
  let head = 323.13;
  let wingTrim = 0;

  let rafId = null;
  let lastTime = 0;
  let stateStartTime = 0;
  let stopDistRem = 0;
  let stopTargetTail = 0;
  let inTailBrake = false;
  let tailBrakeStartTime = 0;
  let tailBrakeStartPos = 0;
  let extStartHead = 0;
  let extDuration = 0;
  let extTotalDist = 0;
  let spinStartTime = 0;
  let startInitialSpan = 286.26;
  let startInitialWingTrim = 0;
  let spinOnceTimer = null;
  let stopRequested = false;

  function render() {
    const tailMod = ((tail % 360) + 360) % 360;
    const span = Math.min(286.26, Math.max(1, head - tail));
    const arcPx = (span / 360) * 50.2655;

    circleEl.setAttribute('transform', `rotate(${tailMod.toFixed(2)}, 12, 12)`);
    circleEl.style.strokeDasharray = `${arcPx.toFixed(2)}px 100px`;
    circleEl.style.strokeDashoffset = '0px';

    const headRot = (((head - 323.13) % 360) + 360) % 360;
    wingsGroupEl.setAttribute('transform', `rotate(${headRot.toFixed(2)}, 12, 12)`);

    const trimStr = `${wingTrim.toFixed(2)}px`;
    wing1El.style.strokeDashoffset = trimStr;
    wing2El.style.strokeDashoffset = trimStr;
  }

  function initiateStop() {
    animState = 'STOPPING';
    stateStartTime = performance.now();
    const curTailMod = ((tail % 360) + 360) % 360;
    let rem = 36.87 - curTailMod;
    if (rem <= 0) rem += 360;
    if (rem < 90) rem += 360;
    stopDistRem = rem;
    stopTargetTail = tail + rem;
    inTailBrake = false;
  }

  function tick(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;

    const baseDuration = duration > 0 ? duration : 0.95;
    const omega = 360 / baseDuration;

    if (animState === 'STARTING') {
      const elapsed = now - stateStartTime;
      const p = Math.min(1, elapsed / 300);
      head += omega * dt;

      const pWing = Math.min(1, elapsed / 150);
      wingTrim = startInitialWingTrim + (4 - startInitialWingTrim) * pWing;

      const ease = p * p * (3 - 2 * p);
      const span = startInitialSpan - (startInitialSpan - 65) * ease;
      tail = head - span;

      if (p >= 1) {
        animState = 'SPINNING';
        spinStartTime = now;
        if (stopRequested) {
          stopRequested = false;
          initiateStop();
        }
      }
    } else if (animState === 'SPINNING') {
      const cycleTime = 1500;
      const u = (((now - spinStartTime) % cycleTime) / cycleTime) * Math.PI * 2;
      const span = 130 - 65 * Math.cos(u);
      const center = ((head + tail) / 2) + omega * dt;
      head = center + span / 2;
      tail = center - span / 2;
      wingTrim = 4;
    } else if (animState === 'STOPPING') {
      const S_TAIL = 60;
      const T_tail = (2000 * S_TAIL) / omega;
      if (!inTailBrake) {
        const distToBrake = stopDistRem - S_TAIL;
        const step = Math.min(omega * dt, distToBrake);
        tail += step;
        head += step;
        stopDistRem -= step;
        wingTrim = 4;
        if (stopDistRem <= S_TAIL + 0.001) {
          inTailBrake = true;
          tailBrakeStartTime = now;
          tailBrakeStartPos = tail;
        }
      } else {
        const elapsed = now - tailBrakeStartTime;
        const u = Math.min(1, elapsed / T_tail);
        tail = tailBrakeStartPos + S_TAIL * (1 - Math.pow(1 - u, 2));
        head += omega * dt;
        wingTrim = 4 - 2 * u;

        if (u >= 1) {
          tail = stopTargetTail;
          extStartHead = head;
          const targetHead = stopTargetTail + 286.26;
          extTotalDist = Math.max(0, targetHead - extStartHead);
          if (extTotalDist <= 0.5) {
            tail = 36.87;
            head = 323.13;
            wingTrim = 0;
            animState = 'IDLE';
            render();
            rafId = null;
            return;
          }
          const p0 = 0.3;
          extDuration = Math.max(300, (2000 * extTotalDist) / (omega * (1 + p0)));
          animState = 'EXTENDING';
          stateStartTime = now;
        }
      }
    } else if (animState === 'EXTENDING') {
      tail = stopTargetTail;
      const elapsed = now - stateStartTime;
      const p = Math.min(1, elapsed / extDuration);
      const p0 = 0.3;
      const dist = p <= p0
        ? ((2 * extTotalDist) / (1 + p0)) * p
        : ((2 * extTotalDist) / (1 + p0)) * (p0 + (1 - p0) * ((p - p0) / (1 - p0) / 2 + Math.sin(Math.PI * ((p - p0) / (1 - p0))) / (2 * Math.PI)));
      head = extStartHead + dist;
      const pWing = Math.min(1, p / 0.5);
      wingTrim = 2 * (1 - pWing);

      if (p >= 1) {
        tail = 36.87;
        head = 323.13;
        wingTrim = 0;
        animState = 'IDLE';
        render();
        rafId = null;
        return;
      }
    }

    render();
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (isReducedMotion()) return;
    stopRequested = false;
    if (animState === 'SPINNING' || animState === 'STARTING') return;
    startInitialSpan = Math.max(1, head - tail);
    startInitialWingTrim = wingTrim;
    animState = 'STARTING';
    stateStartTime = performance.now();
    lastTime = performance.now();
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (animState === 'IDLE' || animState === 'EXTENDING') return;
    if (animState === 'STARTING') {
      stopRequested = true;
      return;
    }
    initiateStop();
  }

  function spinOnce() {
    if (isReducedMotion()) return;
    if (spinOnceTimer) {
      clearTimeout(spinOnceTimer);
      spinOnceTimer = null;
    }
    if (animState === 'SPINNING' || animState === 'STARTING') {
      spinOnceTimer = setTimeout(() => {
        stop();
        spinOnceTimer = null;
      }, 300);
      return;
    }
    start();
    spinOnceTimer = setTimeout(() => {
      stop();
      spinOnceTimer = null;
    }, 350);
  }

  render();

  return {
    el: wrap,
    setLoading(active) {
      if (active) start();
      else stop();
    },
    spinOnce,
    destroy() {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (spinOnceTimer) clearTimeout(spinOnceTimer);
    }
  };
}

/* ==========================================
   Circular Theme Reveal Transition Port
   ========================================== */
const layers = [];
let captureQueue = Promise.resolve();
let pendingCaptures = 0;
let snapshotId = 0;

export function getThemeRevealSpeed() {
  const expanding = layers.filter(layer => layer.animation?.playState === 'running').length;
  return Math.min(3, Math.max(1, 1 + (expanding + pendingCaptures - 1) * 0.5));
}

function snapshotPage() {
  const observers = [];
  const element = document.createElement('div');
  element.className = 'theme-reveal-layer';
  element.inert = true;
  element.setAttribute('aria-hidden', 'true');
  const rootStyle = getComputedStyle(document.documentElement);
  for (const property of rootStyle) {
    if (property.startsWith('--')) element.style.setProperty(property, rootStyle.getPropertyValue(property));
  }
  const bodyStyle = getComputedStyle(document.body);
  element.style.background = bodyStyle.backgroundColor;
  element.style.color = bodyStyle.color;
  element.style.fontFamily = bodyStyle.fontFamily;
  element.style.fontSize = bodyStyle.fontSize;

  const prefix = `theme-snapshot-${++snapshotId}-`;
  const scrollPositions = [];
  for (const source of Array.from(document.body.children)) {
    if (source.matches('.theme-reveal-layer, .amp-tooltip-portal-root, .amp-tooltip, .slider-tooltip, .seekbar-popup, .dropdown-menu, script, style, link')) continue;
    const copy = source.cloneNode(true);
    const originals = [source, ...source.querySelectorAll('*')];
    const copies = [copy, ...copy.querySelectorAll('*')];
    const targets = new Map(originals.map((original, index) => [original, copies[index]]));
    for (const live of originals.filter(node => node.hasAttribute('data-theme-reveal-live'))) {
      const observer = new MutationObserver(records => {
        for (const record of records) {
          const original = record.target;
          const clone = targets.get(original);
          const name = record.attributeName;
          if (!clone || !name) continue;
          if (name === 'style' && (original instanceof HTMLElement || original instanceof SVGElement) &&
              (clone instanceof HTMLElement || clone instanceof SVGElement)) {
            for (const property of original.style) {
              clone.style.setProperty(property, original.style.getPropertyValue(property));
            }
          } else {
            const value = original.getAttribute(name);
            if (value === null) clone.removeAttribute(name);
            else clone.setAttribute(name, value);
          }
        }
      });
      observer.observe(live, { attributes: true, subtree: true, attributeFilter: ['d', 'transform', 'style'] });
      observers.push(observer);
    }
    originals.forEach((original, index) => {
      const clone = copies[index];
      if (clone instanceof HTMLElement || clone instanceof SVGElement) {
        const paint = getComputedStyle(original);
        for (const property of ['background', 'color', 'border-color', 'box-shadow', 'fill', 'stroke', 'opacity']) {
          clone.style.setProperty(property, paint.getPropertyValue(property));
        }
      }
      scrollPositions.push([clone, original.scrollLeft, original.scrollTop]);
      if (original instanceof HTMLCanvasElement && clone instanceof HTMLCanvasElement) {
        if (original.width && original.height) clone.getContext('2d')?.drawImage(original, 0, 0);
      } else if (original instanceof HTMLInputElement && clone instanceof HTMLInputElement) {
        clone.name = prefix + original.name;
        clone.value = original.value;
        clone.checked = original.checked;
      } else if (original instanceof HTMLTextAreaElement && clone instanceof HTMLTextAreaElement) {
        clone.value = original.value;
      } else if (original instanceof HTMLSelectElement && clone instanceof HTMLSelectElement) {
        clone.value = original.value;
      }
    });
    const ids = new Map(copies.filter(node => node.id).map(node => [node.id, prefix + node.id]));
    for (const clone of copies) {
      if (clone.id) clone.id = ids.get(clone.id);
      for (const attribute of Array.from(clone.attributes)) {
        let value = attribute.value.replace(/url\(#([^)]*)\)/g, (match, id) => (ids.has(id) ? `url(#${ids.get(id)})` : match));
        if (attribute.name === 'href' && value.startsWith('#') && ids.has(value.slice(1))) value = `#${ids.get(value.slice(1))}`;
        if (['for', 'aria-labelledby', 'aria-describedby'].includes(attribute.name)) {
          value = value.split(' ').map(id => ids.get(id) ?? id).join(' ');
        }
        if (value !== attribute.value) clone.setAttribute(attribute.name, value);
      }
    }
    copy.querySelectorAll('script, [inert]').forEach(node => node.remove());
    if (copy instanceof HTMLElement) {
      const bounds = source.getBoundingClientRect();
      Object.assign(copy.style, {
        position: 'absolute',
        left: `${bounds.left}px`,
        top: `${bounds.top}px`,
        width: `${bounds.width}px`,
        height: `${bounds.height}px`,
        margin: '0'
      });
    }
    element.append(copy);
  }
  document.body.append(element);
  for (const [node, left, top] of scrollPositions) {
    if (left) node.scrollLeft = left;
    if (top) node.scrollTop = top;
  }
  const layer = { element, observers };
  layers.push(layer);
  return layer;
}

function removeLayers(count = layers.length) {
  for (const layer of layers.splice(0, count)) {
    for (const observer of layer.observers) observer.disconnect();
    layer.animation?.cancel();
    layer.element.remove();
  }
  if (!layers.length) document.documentElement.classList.remove('theme-revealing');
}

async function startReveal(origin, update) {
  const root = document.documentElement;
  if (document.hidden || isReducedMotion() || typeof Element.prototype.animate !== 'function') {
    removeLayers();
    update();
    return;
  }

  const bounds = origin.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const y = bounds.top + bounds.height / 2;
  const radius = Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)));
  const previousTheme = root.dataset.theme;
  root.classList.add('theme-revealing');
  await new Promise(resolve => requestAnimationFrame(() => resolve()));
  if (!layers.length) snapshotPage();
  update();
  await new Promise(resolve => requestAnimationFrame(() => resolve()));
  if (root.dataset.theme === previousTheme) {
    if (layers.length === 1 && !layers[0].animation) removeLayers();
    return;
  }
  const layer = snapshotPage();
  layer.animation = layer.element.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
    { duration: 560, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' }
  );
  void layer.animation.finished.then(() => {
    const index = layers.indexOf(layer);
    if (index < 0) return;
    removeLayers(index);
    if (layers.at(-1) === layer && pendingCaptures === 0) removeLayers();
  }).catch(() => {});
}

export function revealThemeFrom(origin, update) {
  pendingCaptures++;
  let updated = false;
  const capture = captureQueue.then(() => startReveal(origin, () => {
    updated = true;
    update();
  }));
  captureQueue = capture.catch(() => {
    removeLayers();
    if (!updated) update();
  }).finally(() => {
    pendingCaptures--;
    if (!pendingCaptures && layers.every(layer => !layer.animation || layer.animation.playState === 'finished')) {
      removeLayers();
    }
  });
  return captureQueue;
}

/* ==========================================
   ThemeToggleIcon Port (Moon <-> Sun Morph)
   ========================================== */
export function createThemeToggleIcon(container, { size = 15, isDark = true, duration = 0.56 } = {}) {
  const wrap = document.createElement('span');
  wrap.className = 'theme-toggle-icon';
  wrap.setAttribute('data-theme-reveal-live', '');
  wrap.style.setProperty('--icon-size', `${size}px`);
  wrap.setAttribute('aria-hidden', 'true');

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const coreGroup = document.createElementNS(SVG_NS, 'g');
  coreGroup.setAttribute('class', 'core-rot-group');
  const pathEl = document.createElementNS(SVG_NS, 'path');
  pathEl.setAttribute('fill', 'currentColor');
  coreGroup.appendChild(pathEl);

  const raysGroup = document.createElementNS(SVG_NS, 'g');
  raysGroup.setAttribute('class', 'rays-group');
  raysGroup.setAttribute('stroke', 'currentColor');
  raysGroup.setAttribute('stroke-width', '1.8');
  raysGroup.setAttribute('stroke-linecap', 'round');

  const rayLines = RAY_COORDS.map(r => {
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('class', 'sun-ray');
    line.setAttribute('x1', String(r.x1));
    line.setAttribute('y1', String(r.y1));
    line.setAttribute('x2', String(r.x2));
    line.setAttribute('y2', String(r.y2));
    raysGroup.appendChild(line);
    return line;
  });

  svg.append(coreGroup, raysGroup);
  wrap.appendChild(svg);
  if (container) {
    container.innerHTML = '';
    container.appendChild(wrap);
  }

  let targetDark = Boolean(isDark);
  let currentRot = targetDark ? BASE_MOON_ROT : BASE_MOON_ROT - 180;
  let animProgress = targetDark ? 0 : 1;
  let startRot = currentRot;
  let endRot = currentRot;
  let startProgress = animProgress;
  let endProgress = animProgress;
  let animDirection = targetDark ? -1 : 1;
  let animFrame = null;
  let animStartTime = 0;
  let effectiveDurationMs = Math.max(100, duration * 1000);
  let animationElapsedMs = 0;
  let animationSpeed = 1;

  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutQuad = (t) => t * (2 - t);
  const easeInQuad = (t) => t * t;

  function getBezierPath(p, dir) {
    let m;
    let s;
    if (dir > 0) {
      m = easeInOutCubic(clamp(p / 0.7, 0, 1));
      s = easeInOutCubic(clamp((p - 0.08) / 0.77, 0, 1));
    } else {
      s = easeInOutCubic(clamp((p - 0.08) / 0.77, 0, 1));
      m = easeInOutCubic(clamp(p / 0.8, 0, 1));
    }
    const scale = 1.0 - 0.5 * s;
    const sc = (v) => (12 + (v - 12) * scale).toFixed(3);
    const segs = [`M ${sc(MOON_P0[0])} ${sc(MOON_P0[1])}`];
    for (let i = 0; i < 8; i++) {
      const mb = MOON_B[i];
      const cb = CIRCLE_B[i];
      segs.push(
        `C ${sc(lerp(mb[0], cb[0], m))} ${sc(lerp(mb[1], cb[1], m))}, ` +
        `${sc(lerp(mb[2], cb[2], m))} ${sc(lerp(mb[3], cb[3], m))}, ` +
        `${sc(lerp(mb[4], cb[4], m))} ${sc(lerp(mb[5], cb[5], m))}`
      );
    }
    segs.push('Z');
    return segs.join(' ');
  }

  function getNextCcwTargetRot(curRot, toDark) {
    return toDark
      ? Math.floor((curRot - 1 - BASE_MOON_ROT) / 360) * 360 + BASE_MOON_ROT
      : Math.floor((curRot - 1 - (BASE_MOON_ROT - 180)) / 360) * 360 + (BASE_MOON_ROT - 180);
  }

  function renderFrame(p, rot, dir) {
    pathEl.setAttribute('d', getBezierPath(p, dir));
    coreGroup.setAttribute('transform', `rotate(${rot.toFixed(2)} 12 12)`);

    const rayFrac = dir > 0
      ? easeOutQuad(clamp((p - 0.6) / 0.4, 0, 1))
      : easeInQuad(clamp((p - 0.7) / 0.3, 0, 1));
    const rayOffset = -RAY_LEN * (1 - rayFrac);
    const rayOpacity = rayFrac > 0.02 ? rayFrac.toFixed(3) : '0';

    for (const line of rayLines) {
      line.style.strokeDashoffset = `${rayOffset.toFixed(2)}px`;
      line.style.opacity = rayOpacity;
    }
  }

  function tickAnimation(now) {
    animationSpeed = Math.min(effectiveDurationMs / 180, Math.max(animationSpeed, getThemeRevealSpeed()));
    animationElapsedMs += Math.min(50, Math.max(0, now - animStartTime)) * animationSpeed;
    animStartTime = now;
    const rawT = Math.min(1, animationElapsedMs / effectiveDurationMs);
    const easedT = easeInOutCubic(rawT);

    animProgress = startProgress + (endProgress - startProgress) * easedT;
    currentRot = startRot + (endRot - startRot) * easedT;
    renderFrame(animProgress, currentRot, animDirection);

    if (rawT < 1) {
      animFrame = requestAnimationFrame(tickAnimation);
    } else {
      animFrame = null;
      animProgress = endProgress;
      currentRot = animDirection < 0 ? BASE_MOON_ROT : BASE_MOON_ROT - 180;
      renderFrame(animProgress, currentRot, animDirection);
    }
  }

  renderFrame(animProgress, currentRot, animDirection);

  return {
    el: wrap,
    setDark(nextDark) {
      const normalized = Boolean(nextDark);
      if (normalized === targetDark) return;
      targetDark = normalized;
      if (isReducedMotion()) {
        if (animFrame !== null) {
          cancelAnimationFrame(animFrame);
          animFrame = null;
        }
        animProgress = normalized ? 0 : 1;
        currentRot = normalized ? BASE_MOON_ROT : BASE_MOON_ROT - 180;
        renderFrame(animProgress, currentRot, normalized ? -1 : 1);
        return;
      }
      animDirection = normalized ? -1 : 1;
      startProgress = animProgress;
      endProgress = normalized ? 0 : 1;
      startRot = currentRot;
      endRot = getNextCcwTargetRot(startRot, normalized);
      animStartTime = performance.now();
      animationElapsedMs = 0;
      animationSpeed = getThemeRevealSpeed();
      effectiveDurationMs = Math.max(100, duration * 1000);
      if (animFrame !== null) cancelAnimationFrame(animFrame);
      animFrame = requestAnimationFrame(tickAnimation);
    },
    destroy() {
      if (animFrame !== null) cancelAnimationFrame(animFrame);
    }
  };
}

/* ==========================================
   VolumeIcon Port
   ========================================== */
function volumeTargetFor(value) {
  const safe = Number.isFinite(value) ? value : 1;
  const muted = safe <= 0;
  const high = safe >= 0.66;
  return {
    primary: muted ? 0 : 1,
    primaryScale: high ? 2.5 : safe >= 0.33 ? 1.45 : 1,
    inner: high ? 1 : 0,
    first: muted ? 1 : 0,
    second: muted ? 1 : 0
  };
}

function sameVolumeMotion(a, b) {
  return (
    a.primary === b.primary &&
    a.primaryScale === b.primaryScale &&
    a.inner === b.inner &&
    a.first === b.first &&
    a.second === b.second
  );
}

export function createVolumeIcon(container, { size = 16, volume = 0.72, durationMs = 200 } = {}) {
  const uid = `vol-${++uidCounter}`;
  const speakerPath =
    'M9.741.85a.75.75 0 0 1 .375.65v13a.75.75 0 0 1-1.125.65l-6.925-4a3.64 3.64 0 0 1-1.33-4.967 3.64 3.64 0 0 1 1.33-1.332l6.925-4a.75.75 0 0 1 .75 0zm-6.924 5.3a2.14 2.14 0 0 0 0 3.7l5.8 3.35V2.8z';

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', 'volume-icon');
  svg.setAttribute('aria-hidden', 'true');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const mask = document.createElementNS(SVG_NS, 'mask');
  mask.setAttribute('id', `${uid}-speaker`);
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('x', '0');
  mask.setAttribute('y', '0');
  mask.setAttribute('width', '16');
  mask.setAttribute('height', '16');
  mask.style.maskType = 'luminance';

  const maskBg = document.createElementNS(SVG_NS, 'rect');
  maskBg.setAttribute('width', '16');
  maskBg.setAttribute('height', '16');
  maskBg.setAttribute('fill', 'white');

  const makeCrossStroke = (d, strokeWidth, color) => {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', color);
    p.setAttribute('stroke-width', String(strokeWidth));
    p.setAttribute('stroke-linecap', 'round');
    return p;
  };

  const cutFirst = makeCrossStroke('M13.33 6 9.33 10', 4, 'black');
  const cutSecond = makeCrossStroke('M9.33 6 13.33 10', 4, 'black');
  mask.append(maskBg, cutFirst, cutSecond);

  const clip = document.createElementNS(SVG_NS, 'clipPath');
  clip.setAttribute('id', `${uid}-waves`);
  clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
  const clipRect = document.createElementNS(SVG_NS, 'rect');
  clipRect.setAttribute('x', '11.5');
  clipRect.setAttribute('y', '0');
  clipRect.setAttribute('width', '4.5');
  clipRect.setAttribute('height', '16');
  clip.appendChild(clipRect);
  defs.append(mask, clip);

  const speaker = document.createElementNS(SVG_NS, 'path');
  speaker.setAttribute('d', speakerPath);
  speaker.setAttribute('fill', 'currentColor');
  speaker.setAttribute('mask', `url(#${uid}-speaker)`);

  const waves = document.createElementNS(SVG_NS, 'g');
  waves.setAttribute('clip-path', `url(#${uid}-waves)`);

  const gPrimary = document.createElementNS(SVG_NS, 'g');
  const cPrimary = document.createElementNS(SVG_NS, 'circle');
  cPrimary.setAttribute('r', '2');
  cPrimary.setAttribute('fill', 'none');
  cPrimary.setAttribute('stroke', 'currentColor');
  gPrimary.appendChild(cPrimary);

  const gInner = document.createElementNS(SVG_NS, 'g');
  const cInner = document.createElementNS(SVG_NS, 'circle');
  cInner.setAttribute('r', '2');
  cInner.setAttribute('fill', 'none');
  cInner.setAttribute('stroke', 'currentColor');
  cInner.setAttribute('stroke-width', '1.5');
  gInner.appendChild(cInner);

  waves.append(gPrimary, gInner);

  const strokeFirst = makeCrossStroke('M13.33 6 9.33 10', 1.5, 'currentColor');
  const strokeSecond = makeCrossStroke('M9.33 6 13.33 10', 1.5, 'currentColor');

  svg.append(defs, speaker, waves, strokeFirst, strokeSecond);
  if (container) {
    container.innerHTML = '';
    container.appendChild(svg);
  }

  let motion = volumeTargetFor(volume);
  let activeTarget = { ...motion };
  let frame = null;

  function applyMotion(m) {
    gPrimary.setAttribute('transform', `translate(10.116 8) scale(${(m.primary * m.primaryScale).toFixed(4)})`);
    cPrimary.setAttribute('stroke-width', (1.5 / Math.max(1, m.primaryScale)).toFixed(4));
    gInner.setAttribute('transform', `translate(10.116 8) scale(${m.inner.toFixed(4)})`);

    const t1 = `translate(13.33 6) scale(${m.first.toFixed(4)}) translate(-13.33 -6)`;
    const t2 = `translate(9.33 6) scale(${m.second.toFixed(4)}) translate(-9.33 -6)`;
    cutFirst.setAttribute('transform', t1);
    strokeFirst.setAttribute('transform', t1);
    cutSecond.setAttribute('transform', t2);
    strokeSecond.setAttribute('transform', t2);
  }

  applyMotion(motion);

  return {
    el: svg,
    setVolume(nextVol) {
      const target = volumeTargetFor(nextVol);
      const ms = isReducedMotion() ? 0 : durationMs;
      if (!(ms > 0)) {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        activeTarget = target;
        motion = target;
        applyMotion(motion);
        return;
      }
      if (sameVolumeMotion(activeTarget, target) && (frame !== null || sameVolumeMotion(motion, target))) {
        return;
      }
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      activeTarget = target;
      const start = { ...motion };
      const started = performance.now();
      const ease = (t) => 1 - Math.pow(1 - t, 3);
      const mix = (a, b, t) => a + (b - a) * t;

      const step = (now) => {
        const p = clamp((now - started) / ms, 0, 1);
        if (p >= 1) {
          motion = { ...target };
          applyMotion(motion);
          frame = null;
          return;
        }
        const e = ease(p);
        const firstP = ease(Math.min(1, p / 0.8));
        const secondP = ease(Math.max(0, (p - 0.2) / 0.8));
        motion = {
          primary: mix(start.primary, target.primary, e),
          primaryScale: mix(start.primaryScale, target.primaryScale, e),
          inner: mix(start.inner, target.inner, ease(Math.max(0, (p - 0.12) / 0.88))),
          first: mix(start.first, target.first, firstP),
          second: mix(start.second, target.second, secondP)
        };
        applyMotion(motion);
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
    destroy() {
      if (frame !== null) cancelAnimationFrame(frame);
    }
  };
}

/* ==========================================
   Dropdown Port (Custom AMP Dropdown)
   ========================================== */
export function createAmpDropdown(
  container,
  { options = [], value = '', ariaLabel = '', align = 'right', placement = 'auto', compactLabel = '', compact = false, onchange } = {}
) {
  let items = options.map(opt => (typeof opt === 'object' ? { ...opt } : { value: String(opt), label: String(opt) }));
  let currentValue = value || (items[0]?.value ?? '');
  let isOpen = false;
  let highlightedIndex = -1;
  let openUpward = false;
  let alignRight = false;
  let isCompact = Boolean(compact);
  let changeTimer = null;
  let menuScrollController = null;
  let menuAnimation = null;
  let labelEndHandler = null;
  let labelSafetyTimer = null;
  let lastRenderedText = null;

  const root = document.createElement('div');
  root.className = 'fluent-dropdown' + (isCompact ? ' is-compact' : '');
  container?.classList.toggle('is-compact', isCompact);

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'dropdown-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  if (ariaLabel) trigger.setAttribute('aria-label', ariaLabel);

  const triggerContent = document.createElement('div');
  triggerContent.className = 'trigger-content';
  const triggerLabelWrap = document.createElement('span');
  triggerLabelWrap.className = 'trigger-label-sweep unmasked';
  const triggerLabel = document.createElement('span');
  triggerLabel.className = 'trigger-label';
  triggerLabelWrap.appendChild(triggerLabel);
  triggerContent.appendChild(triggerLabelWrap);

  const chevronWrap = document.createElement('div');
  chevronWrap.className = 'chevron-icon';
  chevronWrap.innerHTML =
    '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" aria-hidden="true"><path d="M2.25 4.25 6 8l3.75-3.75" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  trigger.append(triggerContent, chevronWrap);
  root.appendChild(trigger);

  const menu = document.createElement('div');
  menu.className = 'dropdown-menu';
  menu.setAttribute('role', 'listbox');

  const menuScroll = document.createElement('div');
  menuScroll.className = 'menu-scroll';
  menu.appendChild(menuScroll);

  if (container) {
    container.innerHTML = '';
    container.appendChild(root);
  }

  function clearLabelSweep() {
    if (labelEndHandler) {
      triggerLabelWrap.removeEventListener('transitionend', labelEndHandler);
      labelEndHandler = null;
    }
    if (labelSafetyTimer) {
      clearTimeout(labelSafetyTimer);
      labelSafetyTimer = null;
    }
  }

  function updateTriggerDisplay({ animate = false } = {}) {
    const selected = items.find(o => String(o.value) === String(currentValue)) ?? items[0];
    if (selected) currentValue = selected.value;
    const useCompact = isCompact && Boolean(compactLabel);
    const nextText = useCompact ? compactLabel : (selected ? selected.label : 'Select');
    triggerLabel.classList.toggle('trigger-placeholder', !selected && !useCompact);
    trigger.title = selected ? selected.label : '';

    if (lastRenderedText === nextText) return;
    const prevText = lastRenderedText;
    lastRenderedText = nextText;

    clearLabelSweep();

    if (!animate || prevText === null || isReducedMotion()) {
      triggerLabelWrap.style.transition = 'none';
      triggerLabelWrap.style.width = 'auto';
      triggerLabelWrap.style.setProperty('--gradient-sweep-mask', '#000000');
      triggerLabelWrap.classList.add('unmasked');
      triggerLabel.textContent = nextText;
      return;
    }

    const fromWidth = Math.ceil(triggerLabelWrap.getBoundingClientRect().width || measureTextWidth(prevText, triggerLabel));
    triggerLabel.textContent = nextText;
    const targetWidth = measureTextWidth(nextText, triggerLabel);
    if (Math.abs(fromWidth - targetWidth) < 1) {
      triggerLabelWrap.style.transition = 'none';
      triggerLabelWrap.style.width = 'auto';
      triggerLabelWrap.style.setProperty('--gradient-sweep-mask', '#000000');
      triggerLabelWrap.classList.add('unmasked');
      return;
    }

    const easeCurve = 'cubic-bezier(0.4, 0, 0.2, 1)';
    triggerLabelWrap.classList.remove('unmasked');
    triggerLabelWrap.style.transition = 'none';
    triggerLabelWrap.style.width = `${fromWidth}px`;
    triggerLabelWrap.style.setProperty('--gradient-sweep-mask', 'transparent');
    void triggerLabelWrap.offsetWidth;

    triggerLabelWrap.style.transition = `width 0.26s ${easeCurve}, --gradient-sweep-mask 0.26s ${easeCurve}`;
    triggerLabelWrap.style.width = `${targetWidth}px`;
    triggerLabelWrap.style.setProperty('--gradient-sweep-mask', '#000000');

    const finalize = () => {
      clearLabelSweep();
      triggerLabelWrap.style.transition = 'none';
      triggerLabelWrap.style.width = 'auto';
      triggerLabelWrap.style.setProperty('--gradient-sweep-mask', '#000000');
      triggerLabelWrap.classList.add('unmasked');
    };
    labelEndHandler = (e) => {
      if (e.target !== triggerLabelWrap || e.propertyName !== 'width') return;
      finalize();
    };
    triggerLabelWrap.addEventListener('transitionend', labelEndHandler);
    labelSafetyTimer = setTimeout(finalize, 320);
  }

  function positionMenu() {
    if (!isOpen) return;
    const rect = root.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    openUpward = placement === 'top' ? true : placement === 'bottom' ? false : (spaceBelow < 250 && rect.top > spaceBelow);
    alignRight = align === 'right' ? true : align === 'left' ? false : (window.innerWidth - rect.left < 220 && rect.right > 220);

    menu.classList.toggle('open-upward', openUpward);
    menu.classList.toggle('align-right', alignRight);

    menu.style.position = 'fixed';
    menu.style.minWidth = `${Math.max(150, rect.width)}px`;
    const width = Math.max(rect.width, menu.offsetWidth || 180);
    const height = menu.offsetHeight || 200;
    const preferredLeft = alignRight ? rect.right - width : rect.left;
    menu.style.left = `${Math.max(8, Math.min(preferredLeft, window.innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(openUpward ? rect.top - height - 4 : rect.bottom + 4, window.innerHeight - height - 8))}px`;
  }

  function renderMenuItems() {
    menuScroll.innerHTML = '';
    items.forEach((opt, idx) => {
      const isSelected = String(opt.value) === String(currentValue);
      const isHighlighted = idx === highlightedIndex;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dropdown-item';
      if (isSelected) btn.classList.add('is-selected');
      if (isHighlighted) btn.classList.add('is-highlighted');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(isSelected));

      const main = document.createElement('div');
      main.className = 'item-main';
      const lbl = document.createElement('span');
      lbl.className = 'item-label';
      lbl.textContent = opt.label;
      main.appendChild(lbl);
      btn.appendChild(main);

      btn.addEventListener('mouseenter', () => {
        highlightedIndex = idx;
        menuScroll.querySelectorAll('.dropdown-item').forEach((el, j) => {
          el.classList.toggle('is-highlighted', j === idx);
        });
      });

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectOption(opt);
      });

      menuScroll.appendChild(btn);
    });
  }

  function openMenu() {
    if (isOpen) return;
    isOpen = true;
    const selectedIdx = items.findIndex(o => String(o.value) === String(currentValue));
    highlightedIndex = selectedIdx >= 0 ? selectedIdx : 0;

    renderMenuItems();
    menuAnimation?.cancel();
    document.body.appendChild(menu);
    positionMenu();
    menuScrollController?.destroy();
    menuScrollController = attachCustomScrollViewer(menuScroll, { fadeHeight: 20, fadeRampDistance: 18 });

    trigger.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    chevronWrap.classList.add('rotated');

    if (!isReducedMotion() && typeof menu.animate === 'function') {
      menuAnimation = menu.animate(
        [
          { opacity: 0, transform: 'scale(0.88)' },
          { opacity: 1, transform: 'scale(1)' }
        ],
        { duration: 180, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      );
    }
  }

  function closeMenu() {
    if (!isOpen) return;
    isOpen = false;
    trigger.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    chevronWrap.classList.remove('rotated');
    menuScrollController?.destroy();
    menuScrollController = null;

    if (!isReducedMotion() && typeof menu.animate === 'function' && menu.isConnected) {
      menuAnimation?.cancel();
      const closing = menu.animate(
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(0.88)' }
        ],
        { duration: 135, easing: 'cubic-bezier(0.4, 0, 1, 1)' }
      );
      menuAnimation = closing;
      void closing.finished.then(() => {
        if (!isOpen && menu.isConnected) menu.remove();
      }).catch(() => {});
    } else if (menu.isConnected) {
      menu.remove();
    }
  }

  function pulseChange() {
    trigger.classList.remove('has-changed');
    void trigger.offsetWidth;
    trigger.classList.add('has-changed');
    clearTimeout(changeTimer);
    changeTimer = setTimeout(() => {
      trigger.classList.remove('has-changed');
    }, 700);
  }

  function selectOption(opt, { silent = false } = {}) {
    const isNew = String(opt.value) !== String(currentValue);
    currentValue = opt.value;
    updateTriggerDisplay();
    closeMenu();
    if (isNew) pulseChange();
    if (!silent) onchange?.(opt.value, opt);
  }

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isOpen) closeMenu();
    else openMenu();
  });

  const onDocClick = (e) => {
    if (isOpen && !root.contains(e.target) && !menu.contains(e.target)) {
      closeMenu();
    }
  };

  const onWindowPos = () => {
    if (isOpen) positionMenu();
  };

  const onKeyDown = (e) => {
    if (!root.contains(e.target) && !menu.contains(e.target)) return;
    if (!isOpen) {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') && document.activeElement === trigger) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
      trigger.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlightedIndex = (highlightedIndex + 1) % Math.max(1, items.length);
      renderMenuItems();
      menuScroll.querySelectorAll('.dropdown-item')[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlightedIndex = (highlightedIndex - 1 + items.length) % Math.max(1, items.length);
      renderMenuItems();
      menuScroll.querySelectorAll('.dropdown-item')[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (items[highlightedIndex]) selectOption(items[highlightedIndex]);
    }
  };

  document.addEventListener('click', onDocClick);
  window.addEventListener('resize', onWindowPos);
  window.addEventListener('scroll', onWindowPos, true);
  window.addEventListener('keydown', onKeyDown);

  updateTriggerDisplay();

  return {
    getValue() {
      return currentValue;
    },
    setCompact(next) {
      const normalized = Boolean(next);
      if (normalized === isCompact) return;
      isCompact = normalized;
      root.classList.toggle('is-compact', isCompact);
      container?.classList.toggle('is-compact', isCompact);
      updateTriggerDisplay({ animate: true });
    },
    setValue(val, opts) {
      const found = items.find(o => String(o.value) === String(val));
      if (found) selectOption(found, opts);
    },
    setOptions(nextOptions) {
      items = nextOptions.map(opt => (typeof opt === 'object' ? { ...opt } : { value: String(opt), label: String(opt) }));
      updateTriggerDisplay();
      if (isOpen) renderMenuItems();
    },
    upsertOption(opt) {
      const idx = items.findIndex(o => String(o.value) === String(opt.value));
      if (idx >= 0) items[idx] = { ...opt };
      else items.push({ ...opt });
      updateTriggerDisplay();
      if (isOpen) renderMenuItems();
    },
    destroy() {
      clearTimeout(changeTimer);
      clearLabelSweep();
      closeMenu();
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('resize', onWindowPos);
      window.removeEventListener('scroll', onWindowPos, true);
      window.removeEventListener('keydown', onKeyDown);
    }
  };
}

/* ==========================================
   Slider (Seekbar-style Volume) Port
   ========================================== */
export function createAmpSlider(
  container,
  {
    min = 0,
    max = 1,
    step = 0.01,
    value = 0.72,
    orientation = 'horizontal',
    showTooltip = true,
    ariaLabel = 'Volume',
    formatTooltip,
    wheelStep = 0.05,
    oninput,
    onchange
  } = {}
) {
  const isVertical = orientation === 'vertical';
  let current = clamp(value, min, max);
  let isHovered = false;
  let isPointerDown = false;
  let isDragging = false;
  let isWheelScrubbing = false;
  let wheelTimeout = null;
  let startX = 0;
  let startY = 0;

  const root = document.createElement('div');
  root.className = 'amp-slider-root is-seekbar' + (isVertical ? ' is-vertical' : '');

  const row = document.createElement('div');
  row.className = 'slider-main-row';

  const area = document.createElement('div');
  area.className = 'slider-interactive-area';
  area.setAttribute('role', 'slider');
  area.setAttribute('tabindex', '0');
  area.setAttribute('aria-label', ariaLabel);
  if (isVertical) area.setAttribute('aria-orientation', 'vertical');
  area.setAttribute('aria-valuemin', String(min));
  area.setAttribute('aria-valuemax', String(max));

  const hitArea = document.createElement('div');
  hitArea.className = 'slider-hit-area';

  const track = document.createElement('div');
  track.className = 'slider-track';

  const rail = document.createElement('div');
  rail.className = 'slider-rail';

  const groove = document.createElement('div');
  groove.className = 'slider-groove';
  const fill = document.createElement('div');
  fill.className = 'slider-fill';
  groove.appendChild(fill);
  rail.appendChild(groove);

  const thumb = document.createElement('div');
  thumb.className = 'slider-thumb';

  track.append(rail, thumb);
  area.append(hitArea, track);
  row.appendChild(area);
  root.appendChild(row);

  const tooltip = document.createElement('div');
  tooltip.className = 'slider-tooltip';
  const tooltipText = document.createElement('span');
  tooltipText.className = 'tooltip-text';
  tooltip.appendChild(tooltipText);

  if (container) {
    container.innerHTML = '';
    container.appendChild(root);
  }

  const fmt = formatTooltip || (v => `${Math.round(v * 100)}%`);

  function updateVisuals() {
    const pct = max > min ? clamp(((current - min) / (max - min)) * 100, 0, 100) : 0;
    root.style.setProperty('--slider-duration', isDragging || isReducedMotion() ? '0ms' : '180ms');
    track.style.setProperty('--slider-thumb-position', `${pct}%`);
    if (isVertical) {
      fill.style.height = `${pct}%`;
      thumb.style.bottom = `${pct}%`;
    } else {
      fill.style.width = `${pct}%`;
      thumb.style.left = `${pct}%`;
    }
    area.setAttribute('aria-valuenow', String(current));
    area.setAttribute('aria-valuetext', fmt(current));
    tooltipText.textContent = fmt(current);
  }

  function updateTooltipPosition() {
    if (!showTooltip) return;
    const show = (isHovered || isDragging || isWheelScrubbing) && document.contains(root);
    tooltip.classList.toggle('is-visible', show);
    if (!show) return;
    if (!tooltip.isConnected) document.body.appendChild(tooltip);
    const trackRect = track.getBoundingClientRect();
    const areaRect = area.getBoundingClientRect();
    const pct = max > min ? clamp((current - min) / (max - min), 0, 1) : 0;
    const x = isVertical
      ? areaRect.left + areaRect.width / 2
      : trackRect.left + pct * trackRect.width;
    const halfW = (tooltip.offsetWidth || 38) / 2;
    const clampedX = Math.max(halfW + 8, Math.min(x, window.innerWidth - halfW - 8));
    tooltip.style.left = `${clampedX}px`;
    tooltip.style.top = `${isVertical ? Math.max(28, areaRect.top - 8) : areaRect.top - 8}px`;
  }

  function snap(raw) {
    const c = clamp(raw, min, max);
    if (!(step > 0)) return c;
    const count = Math.round((c - min) / step);
    const decimals = (step.toString().split('.')[1] || '').length;
    return clamp(Number((min + count * step).toFixed(decimals)), min, max);
  }

  function valueFromEvent(e) {
    const rect = track.getBoundingClientRect();
    const ratio = isVertical
      ? (rect.height > 0 ? clamp((rect.bottom - e.clientY) / rect.height, 0, 1) : 0)
      : (rect.width > 0 ? clamp((e.clientX - rect.left) / rect.width, 0, 1) : 0);
    return snap(min + ratio * (max - min));
  }

  area.addEventListener('pointerenter', () => {
    isHovered = true;
    area.classList.add('is-hovered');
    updateTooltipPosition();
  });

  area.addEventListener('pointerleave', () => {
    isHovered = false;
    area.classList.remove('is-hovered');
    updateTooltipPosition();
  });

  area.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    isPointerDown = true;
    isDragging = false;
    startX = e.clientX;
    startY = e.clientY;
    area.classList.add('is-pointer-down');
    try { area.setPointerCapture(e.pointerId); } catch {}
    current = valueFromEvent(e);
    updateVisuals();
    updateTooltipPosition();
    oninput?.(current);
  });

  area.addEventListener('pointermove', (e) => {
    if (!isPointerDown) return;
    const moved = isVertical ? Math.abs(e.clientY - startY) : Math.abs(e.clientX - startX);
    if (!isDragging && moved >= 3) {
      isDragging = true;
      area.classList.add('is-dragging');
    }
    current = valueFromEvent(e);
    updateVisuals();
    updateTooltipPosition();
    oninput?.(current);
  });

  const endPointer = (e) => {
    if (!isPointerDown) return;
    try {
      if (area.hasPointerCapture(e.pointerId)) area.releasePointerCapture(e.pointerId);
    } catch {}
    isPointerDown = false;
    isDragging = false;
    area.classList.remove('is-pointer-down', 'is-dragging');
    updateVisuals();
    updateTooltipPosition();
    onchange?.(current);
  };
  area.addEventListener('pointerup', endPointer);
  area.addEventListener('lostpointercapture', endPointer);

  area.addEventListener('keydown', (e) => {
    const delta = step > 0 ? step * 5 : (max - min) * 0.05;
    let next = current;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = clamp(current + delta, min, max);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = clamp(current - delta, min, max);
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    else return;
    e.preventDefault();
    current = snap(next);
    updateVisuals();
    oninput?.(current);
    onchange?.(current);
  });

  root.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : e.deltaY > 0 ? -1 : 0;
    if (!dir) return;
    isWheelScrubbing = true;
    clearTimeout(wheelTimeout);
    wheelTimeout = setTimeout(() => {
      isWheelScrubbing = false;
      updateTooltipPosition();
    }, 650);
    current = snap(current + dir * wheelStep);
    updateVisuals();
    updateTooltipPosition();
    oninput?.(current);
    onchange?.(current);
  }, { passive: false });

  updateVisuals();

  return {
    root,
    getValue: () => current,
    setValue(val) {
      current = clamp(val, min, max);
      updateVisuals();
      updateTooltipPosition();
    },
    destroy() {
      clearTimeout(wheelTimeout);
      if (tooltip.isConnected) tooltip.remove();
    }
  };
}

/* ==========================================
   Seekbar Port (Play / Pause / Scrub)
   ========================================== */
export function createAmpSeekbar(
  container,
  { min = 0, max = 100, value = 0, disabled = false, ariaLabel = 'Seek song', formatTime, onseek, onpreview } = {}
) {
  let effectiveMin = min;
  let effectiveMax = Math.max(min, max);
  let current = clamp(value, effectiveMin, effectiveMax);
  let isDisabled = Boolean(disabled);

  let isHovered = false;
  let isPointerDown = false;
  let isScrubbingState = false;
  let isEasingToClick = false;
  let startX = 0;
  let startY = 0;
  let pendingClickValue = 0;
  let currentDragValue = 0;
  let clickTargetValue = 0;
  let hoverHideTimer = null;
  let easingResetTimer = null;
  let hoverPct = 0;
  let showHover = false;

  const fmtTime = formatTime || ((sec) => {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  });

  const root = document.createElement('div');
  root.className = 'amp-seekbar';
  root.setAttribute('role', 'slider');
  root.setAttribute('tabindex', isDisabled ? '-1' : '0');
  root.setAttribute('aria-label', ariaLabel);

  const hitArea = document.createElement('div');
  hitArea.className = 'hit-area';

  const track = document.createElement('div');
  track.className = 'seekbar-track';

  const hoverOverlay = document.createElement('div');
  hoverOverlay.className = 'hover-fill-overlay';
  const filledTrack = document.createElement('div');
  filledTrack.className = 'filled-track';
  const thumb = document.createElement('div');
  thumb.className = 'seekbar-thumb';

  track.append(hoverOverlay, filledTrack, thumb);
  root.append(hitArea, track);

  const popup = document.createElement('div');
  popup.className = 'seekbar-popup';
  const popupText = document.createElement('span');
  popupText.className = 'popup-text';
  popup.appendChild(popupText);

  if (container) {
    container.innerHTML = '';
    container.appendChild(root);
  }

  function updateVisuals() {
    const displayVal = isScrubbingState ? currentDragValue : (isEasingToClick ? clickTargetValue : current);
    const span = effectiveMax - effectiveMin;
    const pct = span > 0 ? clamp(((displayVal - effectiveMin) / span) * 100, 0, 100) : 0;

    root.classList.toggle('is-disabled', isDisabled);
    root.classList.toggle('is-hovered', isHovered);
    root.classList.toggle('is-pointer-down', isPointerDown);
    root.classList.toggle('is-scrubbing', isScrubbingState);
    root.style.setProperty('--seek-duration', isEasingToClick && !isScrubbingState && !isReducedMotion() ? '180ms' : '0ms');

    filledTrack.style.width = `${pct.toFixed(2)}%`;
    thumb.style.left = `${pct.toFixed(2)}%`;
    hoverOverlay.classList.toggle('visible', showHover && !isScrubbingState);
    hoverOverlay.style.width = `${hoverPct.toFixed(2)}%`;

    root.setAttribute('aria-valuemin', String(effectiveMin));
    root.setAttribute('aria-valuemax', String(effectiveMax));
    root.setAttribute('aria-valuenow', String(displayVal));
    root.setAttribute('aria-disabled', String(isDisabled));
  }

  function showPopupAt(xPx, val) {
    if (isDisabled || !document.contains(root)) return;
    if (!popup.isConnected) document.body.appendChild(popup);
    popupText.textContent = fmtTime(val);
    popup.classList.add('visible');
    const rect = root.getBoundingClientRect();
    const halfW = (popup.offsetWidth || 40) / 2;
    const targetLeft = clamp(rect.left + xPx, halfW + 8, window.innerWidth - halfW - 8);
    popup.style.left = `${targetLeft}px`;
    popup.style.top = `${rect.top - 8}px`;
  }

  function hidePopup() {
    popup.classList.remove('visible');
  }

  function resolvePointer(e) {
    const rect = track.getBoundingClientRect();
    const x = clamp(e.clientX - rect.left, 0, rect.width);
    const ratio = rect.width > 0 ? x / rect.width : 0;
    const val = effectiveMin + ratio * (effectiveMax - effectiveMin);
    return { ratio, value: val, x };
  }

  root.addEventListener('pointerenter', () => {
    if (isDisabled) return;
    clearTimeout(hoverHideTimer);
    isHovered = true;
    updateVisuals();
  });

  root.addEventListener('pointerleave', () => {
    if (isDisabled || isPointerDown || isScrubbingState) return;
    clearTimeout(hoverHideTimer);
    hoverHideTimer = setTimeout(() => {
      isHovered = false;
      showHover = false;
      hidePopup();
      updateVisuals();
    }, 80);
  });

  root.addEventListener('pointermove', (e) => {
    if (isDisabled) return;
    clearTimeout(hoverHideTimer);
    isHovered = true;
    const { ratio, value: val, x } = resolvePointer(e);

    if (isPointerDown) {
      if (!isScrubbingState && Math.hypot(e.clientX - startX, e.clientY - startY) >= 4) {
        isScrubbingState = true;
        isEasingToClick = false;
        clearTimeout(easingResetTimer);
      }
      if (isScrubbingState) {
        currentDragValue = val;
        showHover = false;
        updateVisuals();
        showPopupAt(x, val);
        onpreview?.(val, true);
        onseek?.(val, { immediate: true });
        return;
      }
    }

    hoverPct = ratio * 100;
    showHover = true;
    updateVisuals();
    showPopupAt(x, val);
    onpreview?.(val, isPointerDown);
  });

  root.addEventListener('pointerdown', (e) => {
    if (isDisabled || e.button !== 0) return;
    e.preventDefault();
    clearTimeout(hoverHideTimer);
    clearTimeout(easingResetTimer);
    isPointerDown = true;
    isScrubbingState = false;
    startX = e.clientX;
    startY = e.clientY;
    try { root.setPointerCapture(e.pointerId); } catch {}

    const { value: val, x } = resolvePointer(e);
    pendingClickValue = val;
    currentDragValue = val;
    clickTargetValue = val;
    isEasingToClick = true;
    showHover = false;
    updateVisuals();
    showPopupAt(x, val);
    onpreview?.(val, true);
    onseek?.(val, { immediate: false });
  });

  const finishPointer = (e) => {
    if (!isPointerDown) return;
    try {
      if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
    } catch {}
    const finalVal = isScrubbingState ? currentDragValue : pendingClickValue;
    const wasScrub = isScrubbingState;
    isPointerDown = false;
    isScrubbingState = false;
    current = finalVal;
    onpreview?.(finalVal, false);
    onseek?.(finalVal, { immediate: true });

    if (wasScrub) {
      isEasingToClick = false;
    } else {
      clearTimeout(easingResetTimer);
      easingResetTimer = setTimeout(() => {
        isEasingToClick = false;
        updateVisuals();
      }, 190);
    }

    const rect = root.getBoundingClientRect();
    const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
    if (inside) {
      isHovered = true;
      const { ratio, value: val, x } = resolvePointer(e);
      hoverPct = ratio * 100;
      showHover = true;
      showPopupAt(x, val);
    } else {
      isHovered = false;
      showHover = false;
      hidePopup();
    }
    updateVisuals();
  };

  root.addEventListener('pointerup', finishPointer);
  root.addEventListener('lostpointercapture', finishPointer);

  root.addEventListener('keydown', (e) => {
    if (isDisabled) return;
    const step = (effectiveMax - effectiveMin) / 100 || 1;
    let next = current;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = clamp(current - step, effectiveMin, effectiveMax);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = clamp(current + step, effectiveMin, effectiveMax);
    else if (e.key === 'PageDown') next = clamp(current - step * 5, effectiveMin, effectiveMax);
    else if (e.key === 'PageUp') next = clamp(current + step * 5, effectiveMin, effectiveMax);
    else if (e.key === 'Home') next = effectiveMin;
    else if (e.key === 'End') next = effectiveMax;
    else return;
    e.preventDefault();
    current = next;
    updateVisuals();
    onseek?.(current, { immediate: true });
  });

  updateVisuals();

  return {
    isScrubbing: () => isScrubbingState,
    setDisabled(next) {
      isDisabled = Boolean(next);
      root.setAttribute('tabindex', isDisabled ? '-1' : '0');
      updateVisuals();
    },
    setProgress(val, nextMax) {
      if (nextMax !== undefined && Number.isFinite(nextMax)) {
        effectiveMax = Math.max(effectiveMin, nextMax);
      }
      current = clamp(val, effectiveMin, effectiveMax);
      updateVisuals();
    },
    destroy() {
      clearTimeout(hoverHideTimer);
      clearTimeout(easingResetTimer);
      if (popup.isConnected) popup.remove();
    }
  };
}

/* ==========================================
   PedalIcon Port (PedalIcon.svelte)
   ========================================== */
export function createPedalIcon(
  container,
  { size = 18, active = false, soft = false, sostenuto = false, sustain = false, pressedColor = 'var(--accent)' } = {}
) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pedal-icon');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 366.42 358.14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const outline = document.createElementNS(SVG_NS, 'path');
  outline.setAttribute('class', 'pedal-outline');
  outline.setAttribute('fill', 'currentColor');
  outline.setAttribute(
    'd',
    'M336.82,134.2c15.68-1.85,29.5-17.29,29.55-33.26.07-23.83.08-47.66,0-71.49C366.32,14.32,352.02,0,337.17,0c-51.32,0-102.64,0-153.96,0s-102.64,0-153.96,0C14.41,0,.11,14.32.06,29.45c-.08,23.83-.07,47.66,0,71.49.05,15.97,13.87,31.42,29.55,33.26.87.1,1.9.17,1.89,1.38-.22,20.94.98,41.91-.75,62.82-1.16,13.97-11.13,24.16-16.54,36.31-12.38,27.77-15.56,55.73,1.47,82.73,18.89,29.94,60.34,32.65,84.98,6.91,13.84-14.46,19.66-31.19,19.6-50.75-.15-45.41-.04-90.82-.08-136.23,0-1.7.26-2.17,2.15-2.1,5.62.22,11.25.11,16.87.07,1.16,0,1.55.46,1.55,1.56-.07,59.36-.28,118.73-.11,178.09.07,23.83,17.71,41.73,41.44,43.11.38.02.76.03,1.14.04.38-.01.76-.02,1.14-.04,23.74-1.38,41.37-19.27,41.44-43.11.18-59.36-.04-118.72-.11-178.09,0-1.09.39-1.56,1.55-1.56,5.62.03,11.25.14,16.87-.07,1.89-.07,2.15.4,2.15,2.1-.04,45.41.06,90.82-.08,136.23-.06,19.56,5.75,36.29,19.6,50.75,24.64,25.74,66.1,23.03,84.98-6.91,17.03-27,13.84-54.96,1.47-82.73-5.42-12.16-15.39-22.34-16.54-36.31-1.73-20.9-.53-41.88-.75-62.82-.01-1.21,1.02-1.27,1.89-1.38Zm-238.81,140.17c-.01,12.02-3.92,22.67-12.1,31.54-8.86,9.61-19.42,15.38-32.92,12.09-13.17-3.21-20.18-12.72-23.66-25.16-4.27-15.25-2.03-30.13,3.44-44.64,4.19-11.12,12.44-20.08,16.76-31.2,6.52-16.77,4.14-34.27,4.68-49.52,0-11.55.03-21.09-.03-30.63,0-1.41.43-1.7,1.79-1.69,13.36.06,26.73.08,40.09.01,1.51,0,2,.25,2,1.85-.04,45.78-.01,91.57-.05,137.35Zm105.14,41.55c-.07,9.26-2.96,17.51-12.29,21.72-2.59,1.17-5.15,1.83-7.64,1.98-2.49-.16-5.05-.81-7.64-1.98-9.33-4.21-12.23-12.46-12.29-21.72-.21-29.78-.08-59.56-.08-89.34,0-29.91,0-59.81,0-89.72,0-.79-.26-1.71,1.13-1.7,6.29.04,12.59.05,18.88.08,6.29-.03,12.59-.04,18.88-.08,1.4,0,1.13.91,1.13,1.7,0,29.91,0,59.81,0,89.72,0,29.78.13,59.56-.08,89.34Zm133.95-23.08c-3.48,12.44-10.49,21.95-23.66,25.16-13.5,3.29-24.06-2.48-32.92-12.09-8.18-8.87-12.09-19.52-12.1-31.54-.04-45.78,0-91.57-.05-137.35,0-1.6.48-1.86,2-1.85,13.36.07,26.73.05,40.09-.01,1.36,0,1.8.28,1.79,1.69-.06,9.54-.03,19.08-.03,30.63.54,15.25-1.83,32.75,4.68,49.52,4.32,11.12,12.57,20.08,16.76,31.2,5.47,14.52,7.71,29.39,3.44,44.64Zm-6.55-180.64c-31.89.13-63.78.12-95.66.16-17.22.02-34.45.06-51.67.08-17.22-.02-34.45-.06-51.67-.08-31.89-.04-63.78-.02-95.66-.16-6.83-.03-12.64-6.14-12.65-12.88-.03-22.41-.13-44.83.06-67.24.04-5.39,3.09-8.87,8.86-8.88,50.28-.04,100.56-.02,150.85-.02h.44c50.28,0,100.56-.02,150.85.02,5.77,0,8.82,3.49,8.86,8.88.18,22.41.09,44.82.06,67.24-.01,6.74-5.82,12.85-12.65,12.88Z'
  );

  const makePart = (d) => {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('class', 'pedal-part');
    p.setAttribute('stroke-linejoin', 'round');
    p.setAttribute('d', d);
    return p;
  };

  const softPath = makePart(
    'M 98.01,274.37 c-.01,12.02-3.92,22.67-12.1,31.54-8.86,9.61-19.42,15.38-32.92,12.09-13.17-3.21-20.18-12.72-23.66-25.16-4.27-15.25-2.03-30.13,3.44-44.64,4.19-11.12,12.44-20.08,16.76-31.2,6.52-16.77,4.14-34.27,4.68-49.52,0-11.55.03-21.09-.03-30.63,0-1.41.43-1.7,1.79-1.69,13.36.06,26.73.08,40.09.01,1.51,0,2,.25,2,1.85-.04,45.78-.01,91.57-.05,137.35Z'
  );
  const sostenutoPath = makePart(
    'M 203.15,315.92 c-.07,9.26-2.96,17.51-12.29,21.72-2.59,1.17-5.15,1.83-7.64,1.98-2.49-.16-5.05-.81-7.64-1.98-9.33-4.21-12.23-12.46-12.29-21.72-.21-29.78-.08-59.56-.08-89.34,0-29.91,0-59.81,0-89.72,0-.79-.26-1.71,1.13-1.7,6.29.04,12.59.05,18.88.08,6.29-.03,12.59-.04,18.88-.08,1.4,0,1.13.91,1.13,1.7,0,29.91,0,59.81,0,89.72,0,29.78.13,59.56-.08,89.34Z'
  );
  const sustainPath = makePart(
    'M 337.10,292.84 c-3.48,12.44-10.49,21.95-23.66,25.16-13.5,3.29-24.06-2.48-32.92-12.09-8.18-8.87-12.09-19.52-12.1-31.54-.04-45.78,0-91.57-.05-137.35,0-1.6.48-1.86,2-1.85,13.36.07,26.73.05,40.09-.01,1.36,0,1.8.28,1.79,1.69-.06,9.54-.03,19.08-.03,30.63.54,15.25-1.83,32.75,4.68,49.52,4.32,11.12,12.57,20.08,16.76,31.2,5.47,14.52,7.71,29.39,3.44,44.64Z'
  );

  svg.append(outline, softPath, sostenutoPath, sustainPath);
  if (container) {
    container.innerHTML = '';
    container.appendChild(svg);
  }

  const state = {
    active: Boolean(active),
    soft: Boolean(soft),
    sostenuto: Boolean(sostenuto),
    sustain: Boolean(sustain)
  };

  function applyPart(pathEl, on) {
    const enabled = Boolean(on);
    pathEl.classList.toggle('pedal-active', enabled);
    pathEl.setAttribute('fill', enabled ? pressedColor : 'transparent');
    pathEl.setAttribute('stroke', enabled ? pressedColor : 'transparent');
    pathEl.setAttribute('stroke-width', enabled ? '14' : '0');
  }

  function render() {
    outline.classList.toggle('active-outline', state.active);
    applyPart(softPath, state.soft);
    applyPart(sostenutoPath, state.sostenuto);
    applyPart(sustainPath, state.sustain);
  }

  function setState(next = {}) {
    if ('active' in next) state.active = Boolean(next.active);
    if ('soft' in next) state.soft = Boolean(next.soft);
    if ('sostenuto' in next) state.sostenuto = Boolean(next.sostenuto);
    if ('sustain' in next) state.sustain = Boolean(next.sustain);
    render();
  }

  render();

  return {
    el: svg,
    setSustainActive(on) {
      const enabled = Boolean(on);
      setState({ active: enabled, sustain: enabled });
    },
    setState
  };
}

/* ==========================================
   GradientSweep Port (Vertical Reveal)
   ========================================== */
export function createGradientSweep(
  containerEl,
  {
    visible = false,
    duration = 0.34,
    gradientLength = '28px',
    collapseMargin = 'top',
    marginAmount = '14px',
    overflowVisibleOnComplete = true
  } = {}
) {
  if (!containerEl) {
    return { setVisible() {}, isVisible: () => false, destroy() {} };
  }

  const innerEl = containerEl.querySelector('.gradient-sweep-inner') || containerEl.firstElementChild;
  const marginProp =
    collapseMargin === 'top' ? 'marginTop' :
    collapseMargin === 'bottom' ? 'marginBottom' : null;
  const cssMarginProp =
    collapseMargin === 'top' ? 'margin-top' :
    collapseMargin === 'bottom' ? 'margin-bottom' : null;

  containerEl.style.setProperty('--sweep-len', gradientLength);

  let currentVisible = Boolean(visible);
  let activeEndHandler = null;
  let safetyTimer = null;

  function clearHandlers() {
    if (activeEndHandler) {
      containerEl.removeEventListener('transitionend', activeEndHandler);
      activeEndHandler = null;
    }
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
  }

  function applyOpenImmediate() {
    containerEl.style.transition = 'none';
    containerEl.style.display = '';
    containerEl.style.height = 'auto';
    containerEl.style.opacity = '1';
    containerEl.style.overflow = overflowVisibleOnComplete ? 'visible' : 'hidden';
    containerEl.style.setProperty('--gradient-sweep-mask', '#000000');
    containerEl.classList.remove('is-sweeping-closed');
    containerEl.classList.toggle('unmasked', overflowVisibleOnComplete);
    if (marginProp) containerEl.style[marginProp] = marginAmount;
    containerEl.inert = false;
    containerEl.setAttribute('aria-hidden', 'false');
  }

  function applyClosedImmediate() {
    containerEl.style.transition = 'none';
    containerEl.style.height = '0px';
    containerEl.style.opacity = '0';
    containerEl.style.display = 'none';
    containerEl.style.overflow = 'hidden';
    containerEl.style.setProperty('--gradient-sweep-mask', 'transparent');
    containerEl.classList.remove('unmasked');
    containerEl.classList.add('is-sweeping-closed');
    if (marginProp) containerEl.style[marginProp] = '0px';
    containerEl.inert = true;
    containerEl.setAttribute('aria-hidden', 'true');
  }

  if (currentVisible) applyOpenImmediate();
  else applyClosedImmediate();

  function setVisible(targetVisible) {
    const next = Boolean(targetVisible);
    if (next === currentVisible) return;
    currentVisible = next;
    clearHandlers();
    containerEl.classList.remove('unmasked');

    const reduced = isReducedMotion() || document.documentElement.classList.contains('no-animations');
    const durationSec = Math.max(0.12, duration);
    const easeCurve = 'cubic-bezier(0.4, 0, 0.2, 1)';

    if (next) {
      const wasHidden = getComputedStyle(containerEl).display === 'none';
      const currentHeight = wasHidden ? 0 : Math.max(0, containerEl.getBoundingClientRect().height || 0);
      const computed = getComputedStyle(containerEl);
      const currentOpacity = wasHidden ? '0' : computed.opacity;
      const currentMargin = marginProp && cssMarginProp ? (wasHidden ? '0px' : computed.getPropertyValue(cssMarginProp)) : null;

      containerEl.style.display = '';
      containerEl.style.overflow = 'hidden';
      containerEl.inert = false;
      containerEl.setAttribute('aria-hidden', 'false');

      const targetHeight = innerEl
        ? Math.ceil(innerEl.getBoundingClientRect().height || innerEl.scrollHeight || innerEl.offsetHeight)
        : 0;

      if (reduced || targetHeight <= 0) {
        applyOpenImmediate();
        return;
      }

      containerEl.style.transition = 'none';
      containerEl.style.height = `${currentHeight}px`;
      containerEl.style.opacity = currentOpacity;
      containerEl.style.setProperty('--gradient-sweep-mask', 'transparent');
      if (marginProp) containerEl.style[marginProp] = currentMargin ?? '0px';
      if (currentHeight === 0) containerEl.classList.add('is-sweeping-closed');

      void containerEl.offsetHeight;

      const opacityTransition = `opacity ${(durationSec * 0.85).toFixed(2)}s ${easeCurve} 0s`;
      const maskTransition = `--gradient-sweep-mask ${durationSec}s ${easeCurve}`;
      const sizeTransition = `height ${durationSec}s ${easeCurve}`;
      const marginTransition = (marginProp && cssMarginProp) ? `, ${cssMarginProp} ${durationSec}s ${easeCurve}` : '';

      containerEl.style.transition = `${sizeTransition}, ${maskTransition}, ${opacityTransition}${marginTransition}`;
      containerEl.style.height = `${targetHeight}px`;
      containerEl.style.opacity = '1';
      containerEl.style.setProperty('--gradient-sweep-mask', '#000000');
      containerEl.classList.remove('is-sweeping-closed');
      if (marginProp) containerEl.style[marginProp] = marginAmount;

      const finalizeReveal = () => {
        clearHandlers();
        if (currentVisible) applyOpenImmediate();
      };
      activeEndHandler = (e) => {
        if (e.target !== containerEl || e.propertyName !== 'height') return;
        finalizeReveal();
      };
      containerEl.addEventListener('transitionend', activeEndHandler);
      safetyTimer = setTimeout(finalizeReveal, Math.ceil(durationSec * 1000) + 120);
    } else {
      containerEl.style.overflow = 'hidden';
      containerEl.inert = true;
      containerEl.setAttribute('aria-hidden', 'true');

      const computed = getComputedStyle(containerEl);
      const currentHeight = Math.ceil(containerEl.getBoundingClientRect().height || 0);
      const currentOpacity = computed.opacity || '1';
      const currentMargin = marginProp && cssMarginProp ? computed.getPropertyValue(cssMarginProp) : null;

      if (reduced || currentHeight <= 0) {
        applyClosedImmediate();
        return;
      }

      containerEl.style.transition = 'none';
      containerEl.style.height = `${currentHeight}px`;
      containerEl.style.opacity = currentOpacity;
      containerEl.style.setProperty('--gradient-sweep-mask', 'transparent');
      if (marginProp) containerEl.style[marginProp] = currentMargin ?? marginAmount;

      void containerEl.offsetHeight;

      const fadeDuration = (durationSec * 0.45).toFixed(2);
      const fadeDelay = (durationSec * 0.55).toFixed(2);
      const opacityTransition = `opacity ${fadeDuration}s ${easeCurve} ${fadeDelay}s`;
      const sizeTransition = `height ${durationSec}s ${easeCurve}`;
      const marginTransition = (marginProp && cssMarginProp) ? `, ${cssMarginProp} ${durationSec}s ${easeCurve}` : '';

      containerEl.style.transition = `${sizeTransition}, ${opacityTransition}${marginTransition}`;
      containerEl.style.height = '0px';
      containerEl.style.opacity = '0';
      containerEl.classList.add('is-sweeping-closed');
      if (marginProp) containerEl.style[marginProp] = '0px';

      const finalizeCollapse = () => {
        clearHandlers();
        if (!currentVisible) applyClosedImmediate();
      };
      activeEndHandler = (e) => {
        if (e.target !== containerEl || e.propertyName !== 'height') return;
        finalizeCollapse();
      };
      containerEl.addEventListener('transitionend', activeEndHandler);
      safetyTimer = setTimeout(finalizeCollapse, Math.ceil(durationSec * 1000) + 120);
    }
  }

  return {
    setVisible,
    isVisible: () => currentVisible,
    destroy: clearHandlers
  };
}

/* ==========================================
   Inline Horizontal Gradient Collapse Port
   ========================================== */
export function createHorizontalCollapse(el, { collapsed = false, duration = 0.26 } = {}) {
  if (!el) return { setCollapsed() {}, destroy() {} };

  let isCollapsed = Boolean(collapsed);
  let endHandler = null;
  let safetyTimer = null;

  function clearHandlers() {
    if (endHandler) {
      el.removeEventListener('transitionend', endHandler);
      endHandler = null;
    }
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
  }

  function applyImmediate(nextCollapsed) {
    el.style.transition = 'none';
    if (nextCollapsed) {
      el.style.width = '0px';
      el.style.opacity = '0';
      el.style.setProperty('--gradient-sweep-mask', 'transparent');
      el.classList.remove('unmasked');
    } else {
      el.style.width = 'auto';
      el.style.opacity = '1';
      el.style.setProperty('--gradient-sweep-mask', '#000000');
      el.classList.add('unmasked');
    }
  }

  applyImmediate(isCollapsed);

  return {
    setCollapsed(nextCollapsed) {
      const next = Boolean(nextCollapsed);
      if (next === isCollapsed) return;
      isCollapsed = next;
      clearHandlers();

      const natWidth = measureTextWidth(el.textContent || '', el);
      const startWidth = Math.max(0, el.getBoundingClientRect().width || (next ? natWidth : 0));
      const targetWidth = next ? 0 : natWidth;
      const targetOpacity = next ? '0' : '1';

      if (isReducedMotion() || Math.abs(startWidth - targetWidth) < 0.5) {
        applyImmediate(next);
        return;
      }

      const durationSec = Math.max(0.12, duration);
      const easeCurve = 'cubic-bezier(0.4, 0, 0.2, 1)';
      el.classList.remove('unmasked');
      el.style.transition = 'none';
      el.style.width = `${startWidth}px`;

      let opacityTransition;
      let startMask;
      let targetMask;
      if (next) {
        const fadeDur = (durationSec * 0.45).toFixed(2);
        const fadeDelay = (durationSec * 0.55).toFixed(2);
        opacityTransition = `opacity ${fadeDur}s ${easeCurve} ${fadeDelay}s`;
        startMask = '#000000';
        targetMask = 'transparent';
      } else {
        opacityTransition = `opacity ${(durationSec * 0.85).toFixed(2)}s ${easeCurve} 0s`;
        startMask = 'transparent';
        targetMask = '#000000';
      }

      el.style.setProperty('--gradient-sweep-mask', startMask);
      void el.offsetWidth;

      el.style.transition = `width ${durationSec}s ${easeCurve}, ${opacityTransition}, --gradient-sweep-mask ${durationSec}s ${easeCurve}`;
      el.style.width = `${targetWidth}px`;
      el.style.opacity = targetOpacity;
      el.style.setProperty('--gradient-sweep-mask', targetMask);

      const finalize = () => {
        clearHandlers();
        if (isCollapsed === next) applyImmediate(next);
      };
      endHandler = (e) => {
        if (e.target !== el || e.propertyName !== 'width') return;
        finalize();
      };
      el.addEventListener('transitionend', endHandler);
      safetyTimer = setTimeout(finalize, Math.ceil(durationSec * 1000) + 90);
    },
    destroy: clearHandlers
  };
}

/* ==========================================
   OverflowText Continuous Loop Marquee Port
   ========================================== */
export function createOverflowText(container, { text = '', gap = 36, speed = 34 } = {}) {
  if (!container) return { setText() {}, measure() {}, destroy() {} };

  const viewport = document.createElement('span');
  viewport.className = 'overflow-text loop';

  const track = document.createElement('span');
  track.className = 'overflow-track';

  const content = document.createElement('span');
  content.className = 'overflow-content';

  const clone = document.createElement('span');
  clone.className = 'overflow-content overflow-clone';
  clone.setAttribute('aria-hidden', 'true');
  clone.style.display = 'none';

  track.style.gap = `${gap}px`;
  track.append(content, clone);
  viewport.appendChild(track);

  container.innerHTML = '';
  container.appendChild(viewport);

  let currentText = '';

  function measure() {
    const viewportW = viewport.clientWidth || 0;
    const textW = content.getBoundingClientRect().width || 0;
    const overflowing = viewportW > 0 && textW - viewportW > 2;
    viewport.classList.toggle('overflowing', overflowing);
    viewport.classList.toggle('running', overflowing);
    clone.style.display = overflowing ? '' : 'none';
    if (overflowing) {
      const dist = -(textW + gap);
      const dur = Math.max(4, (textW + gap) / Math.max(1, speed));
      viewport.style.setProperty('--loop-distance', `${dist.toFixed(2)}px`);
      viewport.style.setProperty('--overflow-duration', `${dur.toFixed(2)}s`);
      viewport.title = currentText;
    } else {
      viewport.style.removeProperty('--loop-distance');
      viewport.style.removeProperty('--overflow-duration');
      viewport.removeAttribute('title');
    }
  }

  function setText(nextText) {
    const val = String(nextText ?? '');
    if (val === currentText) {
      measure();
      return;
    }
    currentText = val;
    content.textContent = val;
    clone.textContent = val;
    requestAnimationFrame(() => measure());
  }

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => measure());
    ro.observe(viewport);
    ro.observe(content);
  }
  window.addEventListener('resize', measure);

  setText(text);

  return {
    setText,
    measure,
    destroy() {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    }
  };
}

/* ==========================================
   AMP Frosted Tooltips & Pedal Preview Card
   ========================================== */
function positionFloatingTooltip(tooltipEl, targetEl) {
  const rect = targetEl.getBoundingClientRect();
  tooltipEl.style.left = `${rect.left + rect.width / 2}px`;
  tooltipEl.style.top = `${rect.top - 8}px`;
  const tipRect = tooltipEl.getBoundingClientRect();
  const clampedX = Math.max(tipRect.width / 2 + 8, Math.min(rect.left + rect.width / 2, window.innerWidth - tipRect.width / 2 - 8));
  tooltipEl.style.left = `${clampedX}px`;
  if (tipRect.top < 8) {
    tooltipEl.classList.add('is-bottom');
    tooltipEl.style.top = `${rect.bottom + 8}px`;
  } else {
    tooltipEl.classList.remove('is-bottom');
  }
}

export function attachAmpTooltip(targetEl, text) {
  if (!targetEl) return { setText() {}, destroy() {} };

  targetEl.dataset.tooltip = String(text ?? '');
  const tip = document.createElement('div');
  tip.className = 'amp-tooltip';
  tip.setAttribute('role', 'tooltip');
  const label = document.createElement('span');
  label.textContent = String(text ?? '');
  tip.appendChild(label);

  let visible = false;

  const show = () => {
    if (!label.textContent) return;
    visible = true;
    if (!tip.isConnected) document.body.appendChild(tip);
    positionFloatingTooltip(tip, targetEl);
    requestAnimationFrame(() => {
      if (visible) tip.classList.add('is-visible');
    });
  };

  const hide = () => {
    visible = false;
    tip.classList.remove('is-visible');
    if (tip.isConnected) tip.remove();
  };

  const onFocus = () => {
    if (targetEl.matches(':focus-visible')) show();
  };

  targetEl.addEventListener('mouseenter', show);
  targetEl.addEventListener('mouseleave', hide);
  targetEl.addEventListener('pointerdown', hide);
  targetEl.addEventListener('focus', onFocus);
  targetEl.addEventListener('blur', hide);
  window.addEventListener('scroll', hide, true);

  return {
    setText(next) {
      const str = String(next ?? '');
      label.textContent = str;
      targetEl.dataset.tooltip = str;
      if (visible) positionFloatingTooltip(tip, targetEl);
    },
    destroy() {
      hide();
      targetEl.removeEventListener('mouseenter', show);
      targetEl.removeEventListener('mouseleave', hide);
      targetEl.removeEventListener('pointerdown', hide);
      targetEl.removeEventListener('focus', onFocus);
      targetEl.removeEventListener('blur', hide);
      window.removeEventListener('scroll', hide, true);
    }
  };
}

export function attachPedalTooltip(targetEl, getState) {
  if (!targetEl) return { sync() {}, destroy() {} };

  const tip = document.createElement('div');
  tip.className = 'amp-tooltip is-pedals';
  tip.setAttribute('role', 'tooltip');

  const card = document.createElement('div');
  card.className = 'amp-tooltip-pedal-card';

  const iconSlot = document.createElement('div');
  const previewIcon = createPedalIcon(iconSlot, { size: 60, active: true });

  const indicator = document.createElement('div');
  indicator.className = 'pedal-status-indicator';

  const dot = document.createElement('span');
  dot.className = 'pedal-status-dot active';

  const statusText = document.createElement('span');
  statusText.className = 'pedal-status-text';
  statusText.textContent = 'Pedals';

  indicator.append(dot, statusText);
  card.append(iconSlot, indicator);
  tip.appendChild(card);

  let visible = false;

  function sync(state) {
    if (!state) return;
    previewIcon.setState({
      active: Boolean(state.enabled),
      soft: Boolean(state.soft),
      sostenuto: Boolean(state.sostenuto),
      sustain: Boolean(state.sustain)
    });
    dot.classList.toggle('active', Boolean(state.enabled));
  }

  const show = () => {
    visible = true;
    if (!tip.isConnected) document.body.appendChild(tip);
    sync(getState?.());
    positionFloatingTooltip(tip, targetEl);
    requestAnimationFrame(() => {
      if (visible) tip.classList.add('is-visible');
    });
  };

  const hide = () => {
    visible = false;
    tip.classList.remove('is-visible');
    if (tip.isConnected) tip.remove();
  };

  const onFocus = () => {
    if (targetEl.matches(':focus-visible')) show();
  };

  targetEl.addEventListener('mouseenter', show);
  targetEl.addEventListener('mouseleave', hide);
  targetEl.addEventListener('focus', onFocus);
  targetEl.addEventListener('blur', hide);
  window.addEventListener('scroll', hide, true);

  return {
    sync,
    destroy() {
      hide();
      targetEl.removeEventListener('mouseenter', show);
      targetEl.removeEventListener('mouseleave', hide);
      targetEl.removeEventListener('focus', onFocus);
      targetEl.removeEventListener('blur', hide);
      window.removeEventListener('scroll', hide, true);
    }
  };
}

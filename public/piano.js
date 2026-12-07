import {
  attachAmpTooltip,
  attachPedalTooltip,
  createAmpDropdown,
  createAmpSeekbar,
  createAmpSlider,
  createHorizontalCollapse,
  createOverflowText,
  createPedalIcon,
  createPlayPauseIcon,
  createVolumeIcon
} from './amp-ui.js';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_NOTES = new Set([1, 3, 6, 8, 10]);

export const TRACK_COLORS = [
  '#00B4D8',
  '#06D6A0',
  '#FFB703',
  '#FB8500',
  '#8338EC',
  '#FF006E',
  '#3A86FF',
  '#70E000',
  '#F72585',
  '#4CC9F0',
  '#FEE440',
  '#F3722C'
];

export function getTrackColor(trackIndex, totalTracks = 0, fallbackAccent = '#1DB954') {
  if (totalTracks <= 1) return fallbackAccent;
  return TRACK_COLORS[Math.abs(trackIndex) % TRACK_COLORS.length];
}

export const VP_61_CHARS = '1!2@34$5%6^78*9(0qQwWeErtTyYuiIoOpPasSdDfgGhHjJklLzZxcCvVbBnm';

export function noteName(pitch) {
  return `${NOTE_NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
}

export function createPianoSlots(notes) {
  const slots = new Map();
  const pitches = [...new Set(notes)]
    .filter(p => Number.isInteger(p) && p >= 0 && p <= 127)
    .sort((a, b) => a - b);
  for (const pitch of pitches) {
    const black = BLACK_NOTES.has(pitch % 12);
    const anchor = black ? pitch - 1 : pitch;
    const slot = slots.get(anchor) ?? {};
    slot[black ? 'sharp' : 'white'] = { pitch, name: noteName(pitch), isC: pitch % 12 === 0 };
    slots.set(anchor, slot);
  }
  return [...slots.values()];
}

function splitPianoRows(slots, capacity) {
  const rows = [];
  let start = 0;
  while (start < slots.length) {
    let end = Math.min(start + capacity, slots.length);
    if (end < slots.length) {
      for (let boundary = end; boundary > start; boundary--) {
        if (slots[boundary].white?.isC) {
          end = boundary;
          break;
        }
      }
    }
    rows.push(slots.slice(start, end));
    start = end;
  }
  return rows;
}

export function createPianoRows(slots, availableWidth) {
  const capacity = Math.max(7, Math.floor((availableWidth - 26) / 28));
  const rows = splitPianoRows(slots, capacity);
  if (rows.length <= 1) return rows;
  let best = rows;
  let bestWidth = Math.min(...best.map(() => (availableWidth - 26) / (Math.max(...best.map(r => r.length)) + 0.28)));
  for (let cap = capacity + 1; cap <= slots.length; cap++) {
    const candidate = splitPianoRows(slots, cap);
    if (candidate.length < best.length && (availableWidth - 26) / (Math.max(...candidate.map(r => r.length)) + 0.28) >= 20) {
      best = candidate;
      bestWidth = (availableWidth - 26) / (Math.max(...candidate.map(r => r.length)) + 0.28);
    }
    void bestWidth;
  }
  return best;
}

export const SMALL_SCREEN_BREAKPOINT = 768;
export const COMPACT_25_KEYS = [
  'z', 's', 'x', 'd', 'c', 'v', 'g', 'b', 'h', 'n', 'j', 'm',
  'q', '2', 'w', '3', 'e', 'r', '5', 't', '6', 'y', '7', 'u', 'i'
];

export function resolveDefaultPianoMode(width) {
  return Number(width) <= SMALL_SCREEN_BREAKPOINT ? '25' : '61';
}

export function buildRoblox61Layout() {
  const notes = [];
  const keyByPitch = new Map();
  const pitchByKey = new Map();
  for (let i = 0; i < VP_61_CHARS.length; i++) {
    const pitch = 36 + i;
    const ch = VP_61_CHARS[i];
    notes.push(pitch);
    keyByPitch.set(pitch, ch);
    pitchByKey.set(ch, pitch);
  }
  return { mode: '61', notes, keyByPitch, pitchByKey, rangeLabel: 'C2 - C7' };
}

export function buildCompact25Layout() {
  const notes = [];
  const keyByPitch = new Map();
  const pitchByKey = new Map();
  for (let i = 0; i < COMPACT_25_KEYS.length; i++) {
    const pitch = 48 + i;
    const key = COMPACT_25_KEYS[i];
    notes.push(pitch);
    keyByPitch.set(pitch, key.toUpperCase());
    pitchByKey.set(key, pitch);
  }
  return { mode: '25', notes, keyByPitch, pitchByKey, rangeLabel: 'C3 - C5' };
}

function buildLayoutConfig(mode) {
  return mode === '25' ? buildCompact25Layout() : buildRoblox61Layout();
}

function buildDemoSongs() {
  const step = (pairs, beatSec, gap = 0.92, sustainBeats = []) => {
    const events = [];
    let t = 0;
    for (const [pitches, beats, vel = 0.78] of pairs) {
      const dur = beats * beatSec;
      const list = Array.isArray(pitches) ? pitches : (pitches === null ? [] : [pitches]);
      for (const pitch of list) {
        events.push({ time: t, duration: Math.max(0.08, dur * gap), pitch, velocity: vel, track: 0 });
      }
      t += dur;
    }
    const sustainEvents = [];
    for (const [startBeat, endBeat] of sustainBeats) {
      sustainEvents.push({ time: startBeat * beatSec, active: true });
      sustainEvents.push({ time: endBeat * beatSec, active: false });
    }
    sustainEvents.sort((a, b) => a.time - b.time || Number(a.active) - Number(b.active));
    return { events, sustainEvents, duration: t, trackCount: 1 };
  };

  return {
    'fur-elise': {
      title: 'Für Elise',
      ...step([
        [76, 0.5], [75, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5], [74, 0.5], [72, 0.5],
        [[57, 69], 1.5, 0.85], [60, 0.5], [64, 0.5], [69, 0.5],
        [[52, 71], 1.5, 0.85], [64, 0.5], [68, 0.5], [71, 0.5],
        [[57, 72], 1.5, 0.85], [64, 0.5], [76, 0.5], [75, 0.5],
        [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5], [74, 0.5], [72, 0.5],
        [[57, 69], 1.5, 0.85], [60, 0.5], [64, 0.5], [69, 0.5],
        [[52, 71], 1.5, 0.85], [64, 0.5], [72, 0.5], [71, 0.5],
        [[57, 69], 2.0, 0.88]
      ], 0.42, 0.92, [
        [4, 6.95], [7, 9.95], [10, 11.95],
        [16, 18.95], [19, 21.95], [22, 23.85]
      ])
    },
    'canon-in-d': {
      title: 'Canon in D',
      ...step([
        [[50, 66, 78], 1, 0.82], [[57, 76], 1], [[59, 74], 1], [[54, 73], 1],
        [[55, 71], 1], [[50, 69], 1], [[55, 71], 1], [[57, 73], 1],
        [[50, 66, 74], 1, 0.82], [[57, 73], 1], [[59, 71], 1], [[54, 69], 1],
        [[55, 67], 1], [[50, 66], 1], [[55, 67], 1], [[57, 69], 1],
        [[50, 74], 0.5], [78, 0.5], [81, 0.5], [79, 0.5], [[59, 78], 0.5], [74, 0.5], [[54, 78], 0.5], [73, 0.5],
        [[55, 74], 0.5], [71, 0.5], [[50, 74], 0.5], [69, 0.5], [[55, 71], 0.5], [74, 0.5], [[57, 73], 1]
      ], 0.48)
    },
    'twinkle': {
      title: 'Twinkle Twinkle',
      ...step([
        [[48, 60], 1], [60, 1], [[53, 67], 1], [67, 1], [[55, 69], 1], [69, 1], [[53, 67], 2],
        [[53, 65], 1], [65, 1], [[52, 64], 1], [64, 1], [[55, 62], 1], [62, 1], [[48, 60], 2],
        [[55, 67], 1], [67, 1], [[53, 65], 1], [65, 1], [[52, 64], 1], [64, 1], [[55, 62], 2],
        [[55, 67], 1], [67, 1], [[53, 65], 1], [65, 1], [[52, 64], 1], [64, 1], [[55, 62], 2],
        [[48, 60], 1], [60, 1], [[53, 67], 1], [67, 1], [[55, 69], 1], [69, 1], [[53, 67], 2],
        [[53, 65], 1], [65, 1], [[52, 64], 1], [64, 1], [[55, 62], 1], [62, 1], [[48, 60], 2]
      ], 0.42)
    },
    'ode-to-joy': {
      title: 'Ode to Joy',
      ...step([
        [[48, 64], 1], [64, 1], [65, 1], [67, 1], [[55, 67], 1], [65, 1], [64, 1], [62, 1],
        [[48, 60], 1], [60, 1], [62, 1], [64, 1], [[55, 64], 1.5], [62, 0.5], [[55, 62], 2],
        [[48, 64], 1], [64, 1], [65, 1], [67, 1], [[55, 67], 1], [65, 1], [64, 1], [62, 1],
        [[48, 60], 1], [60, 1], [62, 1], [64, 1], [[55, 62], 1.5], [60, 0.5], [[48, 60], 2]
      ], 0.42)
    },
    'gymnopedie': {
      title: 'Gymnopédie No. 1',
      ...step([
        [43, 1], [[54, 59, 62], 2, 0.95], [38, 1], [[54, 57, 61], 2, 0.95],
        [43, 1], [[54, 59, 62, 78], 1], [81, 1], [38, 1], [[54, 57, 61, 79], 1], [78, 1],
        [43, 1], [[54, 59, 62, 73], 1], [71, 1], [38, 1], [[54, 57, 61, 73], 1], [74, 1],
        [43, 1], [[54, 59, 62, 69], 2, 0.95], [38, 1], [[54, 57, 61, 66], 3, 0.95]
      ], 0.68, 0.92, [
        [0, 2.92], [3, 5.92], [6, 8.92], [9, 11.92],
        [12, 14.92], [15, 17.92], [18, 20.92], [21, 23.85]
      ])
    }
  };
}

export function parseMidi(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 14 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'MThd') {
    throw Error('Not a valid MIDI file');
  }
  const headerLen = view.getUint32(4);
  const trackCount = view.getUint16(10);
  const division = view.getUint16(12);
  let ppqn = 480;
  let smpteTickSec = null;
  if ((division & 0x8000) !== 0) {
    const fpsRaw = -((division >> 8) << 24 >> 24);
    const fps = fpsRaw === 29 ? 29.97 : fpsRaw;
    const sub = division & 0xff;
    smpteTickSec = 1 / (fps * Math.max(1, sub));
  } else {
    ppqn = Math.max(1, division);
  }

  let offset = 8 + headerLen;
  const rawEvents = [];
  const rawPedals = [];
  const tempos = [{ tick: 0, usPerBeat: 500_000 }];

  const readVlq = (limit) => {
    let val = 0;
    while (offset < limit) {
      const b = bytes[offset++];
      val = (val << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) return val;
    }
    return val;
  };

  let activeMtrkIndex = 0;
  for (let tr = 0; tr < trackCount && offset + 8 <= bytes.length; tr++) {
    const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const len = view.getUint32(offset + 4);
    offset += 8;
    const trackEnd = Math.min(bytes.length, offset + len);
    if (id !== 'MTrk') {
      offset = trackEnd;
      continue;
    }
    const thisTrack = activeMtrkIndex++;
    let tick = 0;
    let runningStatus = 0;
    const openNotes = new Map();

    while (offset < trackEnd) {
      tick += readVlq(trackEnd);
      if (offset >= trackEnd) break;
      let status = bytes[offset];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        offset++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        if (offset >= trackEnd) break;
        const metaType = bytes[offset++];
        const metaLen = readVlq(trackEnd);
        if (metaType === 0x51 && metaLen === 3 && offset + 3 <= trackEnd) {
          const usPerBeat = (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
          if (usPerBeat > 0) tempos.push({ tick, usPerBeat });
        }
        offset = Math.min(trackEnd, offset + metaLen);
      } else if (status === 0xf0 || status === 0xf7) {
        const syxLen = readVlq(trackEnd);
        offset = Math.min(trackEnd, offset + syxLen);
      } else {
        const cmd = status & 0xf0;
        const channel = status & 0x0f;
        const data1 = offset < trackEnd ? bytes[offset++] : 0;
        const hasTwoBytes = cmd !== 0xc0 && cmd !== 0xd0;
        const data2 = hasTwoBytes && offset < trackEnd ? bytes[offset++] : 0;
        if (channel === 9) continue; // Skip GM percussion
        if (cmd === 0xb0) {
          if (data1 === 64) {
            rawPedals.push({ tick, channel, type: 'sustain', active: data2 >= 64, order: rawPedals.length });
          } else if (data1 === 66) {
            rawPedals.push({ tick, channel, type: 'sostenuto', active: data2 >= 64, order: rawPedals.length });
          } else if (data1 === 67) {
            rawPedals.push({ tick, channel, type: 'soft', active: data2 >= 64, order: rawPedals.length });
          } else if (data1 === 121) {
            rawPedals.push({ tick, channel, type: 'reset', active: false, order: rawPedals.length });
          }
        } else if (cmd === 0x90 && data2 > 0) {
          const stack = openNotes.get(`${channel}:${data1}`) ?? [];
          stack.push({ tick, velocity: Math.max(0.2, Math.min(1, data2 / 127)) });
          openNotes.set(`${channel}:${data1}`, stack);
        } else if (cmd === 0x80 || (cmd === 0x90 && data2 === 0)) {
          const stack = openNotes.get(`${channel}:${data1}`);
          const start = stack?.shift();
          if (start) {
            rawEvents.push({
              startTick: start.tick,
              endTick: Math.max(start.tick + 1, tick),
              pitch: data1,
              velocity: start.velocity,
              mtrk: thisTrack,
              channel
            });
          }
        }
      }
    }
    for (const [key, stack] of openNotes.entries()) {
      const [chStr, pitchStr] = key.split(':');
      const channel = Number(chStr);
      const pitch = Number(pitchStr);
      for (const start of stack) {
        rawEvents.push({
          startTick: start.tick,
          endTick: Math.max(start.tick + ppqn / 2, tick),
          pitch,
          velocity: start.velocity,
          mtrk: thisTrack,
          channel
        });
      }
    }
    offset = trackEnd;
  }

  tempos.sort((a, b) => a.tick - b.tick);
  const tempoMap = [];
  let accSec = 0;
  let lastTick = 0;
  let lastUs = 500_000;
  for (const t of tempos) {
    if (t.tick > lastTick) {
      accSec += ((t.tick - lastTick) / ppqn) * (lastUs / 1_000_000);
      lastTick = t.tick;
    }
    lastUs = t.usPerBeat;
    tempoMap.push({ tick: lastTick, sec: accSec, usPerBeat: lastUs });
  }

  const tickToSec = (targetTick) => {
    if (smpteTickSec !== null) return targetTick * smpteTickSec;
    let active = tempoMap[0];
    for (let i = 1; i < tempoMap.length; i++) {
      if (tempoMap[i].tick <= targetTick) active = tempoMap[i];
      else break;
    }
    return active.sec + ((targetTick - active.tick) / ppqn) * (active.usPerBeat / 1_000_000);
  };

  const uniqueMtrks = new Set(rawEvents.map(ev => ev.mtrk));
  const useChannelGrouping = uniqueMtrks.size <= 1;
  const trackIndexMap = new Map();
  const resolveTrackIndex = (ev) => {
    const key = useChannelGrouping ? ev.channel : ev.mtrk;
    if (!trackIndexMap.has(key)) trackIndexMap.set(key, trackIndexMap.size);
    return trackIndexMap.get(key);
  };

  const events = rawEvents
    .map(ev => {
      const time = tickToSec(ev.startTick);
      const end = tickToSec(ev.endTick);
      return {
        time,
        duration: Math.max(0.06, Math.min(8, end - time)),
        pitch: ev.pitch,
        velocity: ev.velocity,
        track: resolveTrackIndex(ev)
      };
    })
    .sort((a, b) => a.time - b.time);

  rawPedals.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const channelPedals = {
    sustain: new Map(),
    sostenuto: new Map(),
    soft: new Map()
  };
  const aggregate = { sustain: false, sostenuto: false, soft: false };
  const pedalEvents = [];
  const sustainEvents = [];
  const anyOn = (m) => {
    for (const v of m.values()) {
      if (v) return true;
    }
    return false;
  };
  for (const ev of rawPedals) {
    if (ev.type === 'reset') {
      channelPedals.sustain.set(ev.channel, false);
      channelPedals.sostenuto.set(ev.channel, false);
      channelPedals.soft.set(ev.channel, false);
    } else {
      channelPedals[ev.type].set(ev.channel, ev.active);
    }
    const next = {
      sustain: anyOn(channelPedals.sustain),
      sostenuto: anyOn(channelPedals.sostenuto),
      soft: anyOn(channelPedals.soft)
    };
    if (
      next.sustain !== aggregate.sustain ||
      next.sostenuto !== aggregate.sostenuto ||
      next.soft !== aggregate.soft
    ) {
      const time = tickToSec(ev.tick);
      if (next.sustain !== aggregate.sustain) {
        sustainEvents.push({ time, active: next.sustain });
      }
      aggregate.sustain = next.sustain;
      aggregate.sostenuto = next.sostenuto;
      aggregate.soft = next.soft;
      pedalEvents.push({ time, ...next });
    }
  }

  const noteDuration = events.reduce((max, ev) => Math.max(max, ev.time + ev.duration), 0);
  const pedalEnd = pedalEvents.reduce(
    (max, ev) => (!ev.sustain && !ev.sostenuto && !ev.soft ? Math.max(max, ev.time) : max),
    0
  );
  const duration = Math.max(noteDuration, pedalEnd);
  return { events, sustainEvents, pedalEvents, duration, trackCount: Math.max(1, trackIndexMap.size) };
}

class PianoSynth {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.activeVoices = new Map();
    this.sustained = new Set();
    this.sustain = false;
    this.volume = 0.72;
    this.muted = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.18;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      compressor.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.bus = compressor;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  setSustain(enabled) {
    this.sustain = Boolean(enabled);
    if (!this.sustain && this.sustained.size > 0) {
      const toRelease = [...this.sustained];
      this.sustained.clear();
      for (const pitch of toRelease) {
        this._stopVoice(pitch);
      }
    }
  }

  noteOn(pitch, velocity = 0.75) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.activeVoices.has(pitch)) {
      this._stopVoice(pitch, true);
    }
    this.sustained.delete(pitch);

    while (this.activeVoices.size >= 36) {
      const oldestPitch = this.activeVoices.keys().next().value;
      this._stopVoice(oldestPitch, true);
    }

    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (pitch - 69) / 12);
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc3.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);
    osc3.frequency.setValueAtTime(freq * 3, now);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const g3 = ctx.createGain();
    g1.gain.value = 0.72;
    g2.gain.value = 0.24;
    g3.gain.value = 0.09;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const brightness = Math.min(7200, freq * (3.2 + velocity * 3.5));
    filter.frequency.setValueAtTime(brightness, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.9), now + 0.45);

    const env = ctx.createGain();
    const peak = 0.34 * Math.max(0.15, Math.min(1, velocity));
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.008);
    env.gain.exponentialRampToValueAtTime(peak * 0.48, now + 0.22);
    env.gain.exponentialRampToValueAtTime(0.001, now + 3.4);

    osc1.connect(g1);
    osc2.connect(g2);
    osc3.connect(g3);
    g1.connect(filter);
    g2.connect(filter);
    g3.connect(filter);
    filter.connect(env);
    env.connect(this.bus);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);

    const voice = { osc1, osc2, osc3, env, stopped: false };
    this.activeVoices.set(pitch, voice);
  }

  noteOff(pitch) {
    if (this.sustain) {
      if (this.activeVoices.has(pitch)) {
        this.sustained.add(pitch);
      }
      return;
    }
    this._stopVoice(pitch, false);
  }

  _stopVoice(pitch, fast = false) {
    const voice = this.activeVoices.get(pitch);
    if (!voice || voice.stopped || !this.ctx) return;
    voice.stopped = true;
    this.activeVoices.delete(pitch);
    const now = this.ctx.currentTime;
    const release = fast ? 0.04 : 0.22;
    try {
      voice.env.gain.cancelScheduledValues(now);
      voice.env.gain.setValueAtTime(Math.max(0.0001, voice.env.gain.value), now);
      voice.env.gain.exponentialRampToValueAtTime(0.0001, now + release);
      const stopAt = now + release + 0.02;
      voice.osc1.stop(stopAt);
      voice.osc2.stop(stopAt);
      voice.osc3.stop(stopAt);
    } catch {
      // Ignore already-stopped oscillator
    }
  }

  stopAll() {
    this.sustained.clear();
    for (const pitch of [...this.activeVoices.keys()]) {
      this._stopVoice(pitch, true);
    }
  }
}

export function initPiano(els) {
  const synth = new PianoSynth();
  const demoSongs = buildDemoSongs();
  let customSong = null;

  const initialMode = resolveDefaultPianoMode(typeof window !== 'undefined' ? window.innerWidth : 1200);
  let layout = buildLayoutConfig(initialMode);
  let userOverrodeLayout = false;
  const keyElements = new Map(); // pitch -> Set<HTMLElement>
  const activeSources = new Map(); // sourceId -> { pitch, color }
  const heldCodes = new Map(); // event.code -> sourceId
  let activePointerPitch = null;
  let activePointerDown = false;

  let playing = false;
  let currentSong = demoSongs['fur-elise'];
  let songPosition = 0;
  let songStartPerf = 0;
  let nextEventIdx = 0;
  let nextPedalIdx = 0;
  let pedalsEnabled = true;
  let spaceSustain = false;
  let midiPedals = { sustain: false, sostenuto: false, soft: false };
  let scheduledOffs = [];
  let rafId = null;

  const songOptions = Object.entries(demoSongs).map(([id, song]) => ({
    value: id,
    label: song.title
  }));

  const dropdown = els.songDropdown
    ? createAmpDropdown(els.songDropdown, {
        options: songOptions,
        value: 'fur-elise',
        ariaLabel: 'Select song',
        align: 'right',
        compactLabel: 'Select Song',
        onchange: (val) => {
          const next = val === '__custom__' && customSong ? customSong : (demoSongs[val] || demoSongs['fur-elise']);
          selectSong(next, { autoplay: playing });
        }
      })
    : null;

  const playPauseIcon = els.playBtn ? createPlayPauseIcon(els.playBtn, { size: 16, playing: false }) : null;
  const pedalIcon = els.sustainBtn ? createPedalIcon(els.sustainBtn, { size: 16, active: true }) : null;
  const volumeIcon = els.muteBtn ? createVolumeIcon(els.muteBtn, { size: 16, volume: synth.volume }) : null;
  const progressTitle = els.progressLabel
    ? createOverflowText(els.progressLabel, { text: currentSong?.title || '', gap: 36, speed: 34 })
    : null;

  if (els.uploadBtn) attachAmpTooltip(els.uploadBtn, 'Upload');

  function currentPedalSnapshot() {
    const sustain = pedalsEnabled && (spaceSustain || midiPedals.sustain);
    const sostenuto = pedalsEnabled && midiPedals.sostenuto;
    const soft = pedalsEnabled && midiPedals.soft;
    return { enabled: pedalsEnabled, sustain, sostenuto, soft };
  }

  const pedalTooltip = els.sustainBtn
    ? attachPedalTooltip(els.sustainBtn, currentPedalSnapshot)
    : null;

  function syncPedalState() {
    const snap = currentPedalSnapshot();
    const hasActive = snap.sustain || snap.sostenuto || snap.soft;
    synth.setSustain(snap.sustain);
    pedalIcon?.setState({
      active: snap.enabled,
      soft: snap.soft,
      sostenuto: snap.sostenuto,
      sustain: snap.sustain
    });
    pedalTooltip?.sync(snap);
    if (els.sustainBtn) {
      els.sustainBtn.classList.toggle('pedals-on', snap.enabled);
      els.sustainBtn.classList.toggle('pedals-off', !snap.enabled);
      els.sustainBtn.classList.toggle('has-active-pedal', hasActive);
      els.sustainBtn.setAttribute('aria-pressed', String(snap.enabled));
      els.sustainBtn.setAttribute('aria-label', snap.enabled ? 'Pedals enabled (click to toggle)' : 'Pedals disabled (click to toggle)');
    }
  }

  function togglePedalsEnabled() {
    pedalsEnabled = !pedalsEnabled;
    syncPedalState();
  }

  function getSongPedalEvents(song) {
    if (!song) return [];
    if (Array.isArray(song.pedalEvents) && song.pedalEvents.length) return song.pedalEvents;
    if (Array.isArray(song.sustainEvents) && song.sustainEvents.length) {
      return song.sustainEvents.map(ev => ({
        time: ev.time,
        sustain: Boolean(ev.active),
        sostenuto: false,
        soft: false
      }));
    }
    return [];
  }

  function syncMidiPedalsAt(sec, applyToPlayback) {
    const pedalEvents = getSongPedalEvents(currentSong);
    let idx = 0;
    let stateAtPos = { sustain: false, sostenuto: false, soft: false };
    while (idx < pedalEvents.length && pedalEvents[idx].time <= sec) {
      const ev = pedalEvents[idx++];
      stateAtPos = {
        sustain: Boolean(ev.sustain),
        sostenuto: Boolean(ev.sostenuto),
        soft: Boolean(ev.soft)
      };
    }
    nextPedalIdx = idx;
    midiPedals = applyToPlayback ? stateAtPos : { sustain: false, sostenuto: false, soft: false };
    syncPedalState();
  }

  const volumeControlEl = els.volumeSlider?.closest('.volume-control') || els.muteBtn?.closest('.volume-control') || null;
  const controlsEl = els.toolbar?.querySelector('.piano-controls') || volumeControlEl?.parentElement || null;
  const titleRowEl = els.toolbar?.querySelector('.piano-title-row') || null;

  let volumePopupEl = null;
  let popupValueEl = null;
  let popupVolumeSlider = null;
  let isVolumePopupMode = null;
  let isVolumePopupOpen = false;
  let compactFollowupTimer = null;

  function formatVolumePct(val) {
    return `${Math.round(Math.max(0, Math.min(1, Number(val) || 0)) * 100)}%`;
  }

  function syncMuteButtonMeta() {
    if (!els.muteBtn) return;
    if (isVolumePopupMode) {
      els.muteBtn.setAttribute('aria-haspopup', 'dialog');
      els.muteBtn.setAttribute('aria-expanded', String(isVolumePopupOpen));
      els.muteBtn.title = 'Volume';
      els.muteBtn.setAttribute('aria-label', 'Volume');
    } else {
      els.muteBtn.removeAttribute('aria-haspopup');
      els.muteBtn.removeAttribute('aria-expanded');
      els.muteBtn.title = synth.muted ? 'Unmute' : 'Mute';
      els.muteBtn.setAttribute('aria-label', synth.muted ? 'Unmute' : 'Mute');
    }
  }

  function syncAllVolumeDisplays(displayVal) {
    const clamped = Math.max(0, Math.min(1, Number(displayVal) || 0));
    volumeIcon?.setVolume(clamped);
    volumeSlider?.setValue(clamped);
    popupVolumeSlider?.setValue(clamped);
    if (popupValueEl) popupValueEl.textContent = formatVolumePct(clamped);
  }

  function applyVolumeFromSlider(val) {
    synth.setVolume(val);
    if (synth.muted && val > 0) {
      synth.setMuted(false);
      els.muteBtn?.setAttribute('aria-pressed', 'false');
    } else if (!synth.muted && val <= 0) {
      els.muteBtn?.setAttribute('aria-pressed', 'true');
    }
    syncMuteButtonMeta();
    syncAllVolumeDisplays(val);
  }

  if (typeof document !== 'undefined' && els.muteBtn) {
    volumePopupEl = document.createElement('div');
    volumePopupEl.className = 'volume-popup';
    volumePopupEl.setAttribute('role', 'dialog');
    volumePopupEl.setAttribute('aria-label', 'Volume');

    popupValueEl = document.createElement('span');
    popupValueEl.className = 'volume-popup-value';
    popupValueEl.textContent = formatVolumePct(synth.muted ? 0 : synth.volume);

    const popupSliderSlot = document.createElement('div');
    popupSliderSlot.className = 'volume-popup-slider';
    volumePopupEl.append(popupValueEl, popupSliderSlot);

    popupVolumeSlider = createAmpSlider(popupSliderSlot, {
      min: 0,
      max: 1,
      step: 0.01,
      value: synth.muted ? 0 : synth.volume,
      orientation: 'vertical',
      showTooltip: false,
      ariaLabel: 'Piano volume',
      oninput: applyVolumeFromSlider
    });
  }

  const volumeSlider = els.volumeSlider
    ? createAmpSlider(els.volumeSlider, {
        min: 0,
        max: 1,
        step: 0.01,
        value: synth.volume,
        ariaLabel: 'Piano volume',
        oninput: applyVolumeFromSlider
      })
    : null;

  function positionVolumePopup() {
    if (!isVolumePopupOpen || !volumePopupEl || !els.muteBtn) return;
    const rect = els.muteBtn.getBoundingClientRect();
    const popupW = volumePopupEl.offsetWidth || 44;
    const popupH = volumePopupEl.offsetHeight || 152;
    const openBelow = rect.top - popupH - 8 < 8;
    volumePopupEl.classList.toggle('is-below', openBelow);
    const preferredLeft = rect.left + rect.width / 2 - popupW / 2;
    const clampedLeft = Math.max(8, Math.min(preferredLeft, window.innerWidth - popupW - 8));
    const topPos = openBelow
      ? Math.min(rect.bottom + 8, window.innerHeight - popupH - 8)
      : Math.max(8, rect.top - popupH - 8);
    volumePopupEl.style.left = `${Math.round(clampedLeft)}px`;
    volumePopupEl.style.top = `${Math.round(topPos)}px`;
  }

  const onPopupOutsidePointerDown = (e) => {
    if (!isVolumePopupOpen) return;
    if (volumePopupEl?.contains(e.target) || els.muteBtn?.contains(e.target)) return;
    closeVolumePopup();
  };

  const onPopupKeyDown = (e) => {
    if (e.key === 'Escape' && isVolumePopupOpen) {
      closeVolumePopup();
      els.muteBtn?.focus();
    }
  };

  const onPopupViewportChange = () => {
    if (isVolumePopupOpen) positionVolumePopup();
  };

  function openVolumePopup() {
    if (!volumePopupEl || !els.muteBtn || isVolumePopupOpen) return;
    isVolumePopupOpen = true;
    if (!volumePopupEl.isConnected) document.body.appendChild(volumePopupEl);
    syncAllVolumeDisplays(synth.muted ? 0 : synth.volume);
    els.muteBtn.classList.add('is-popup-open');
    syncMuteButtonMeta();
    positionVolumePopup();
    requestAnimationFrame(() => {
      if (!isVolumePopupOpen) return;
      volumePopupEl?.classList.add('is-open');
      positionVolumePopup();
    });
    document.addEventListener('pointerdown', onPopupOutsidePointerDown, true);
    document.addEventListener('keydown', onPopupKeyDown);
    window.addEventListener('resize', onPopupViewportChange);
    window.addEventListener('scroll', onPopupViewportChange, true);
  }

  function closeVolumePopup() {
    if (!isVolumePopupOpen) return;
    isVolumePopupOpen = false;
    volumePopupEl?.classList.remove('is-open');
    els.muteBtn?.classList.remove('is-popup-open');
    syncMuteButtonMeta();
    document.removeEventListener('pointerdown', onPopupOutsidePointerDown, true);
    document.removeEventListener('keydown', onPopupKeyDown);
    window.removeEventListener('resize', onPopupViewportChange);
    window.removeEventListener('scroll', onPopupViewportChange, true);
  }

  function toggleVolumePopup() {
    if (isVolumePopupOpen) closeVolumePopup();
    else openVolumePopup();
  }

  const seekbar = els.seekbar
    ? createAmpSeekbar(els.seekbar, {
        min: 0,
        max: currentSong?.duration || 100,
        value: 0,
        disabled: !currentSong,
        ariaLabel: 'Seek song position',
        formatTime,
        onpreview: (val, active) => {
          if (active && els.timeCurrent) els.timeCurrent.textContent = formatTime(val);
        },
        onseek: (val, opts) => {
          if (opts?.immediate) seekTo(val);
        }
      })
    : null;

  function fitPitchToRange(pitch) {
    const min = layout.notes[0];
    const max = layout.notes[layout.notes.length - 1];
    let p = pitch;
    while (p < min) p += 12;
    while (p > max) p -= 12;
    return p;
  }

  function refreshActiveNotesDisplay() {
    const litColorByPitch = new Map();
    for (const entry of activeSources.values()) {
      litColorByPitch.set(entry.pitch, entry.color);
    }
    for (const [pitch, nodes] of keyElements.entries()) {
      const hasPitch = litColorByPitch.has(pitch);
      const color = litColorByPitch.get(pitch);
      for (const node of nodes) {
        node.classList.toggle('active', hasPitch);
        if (hasPitch && color) {
          node.style.setProperty('--key-active-color', color);
        } else {
          node.style.removeProperty('--key-active-color');
        }
      }
    }
  }

  function pressNote(sourceId, pitch, velocity = 0.78, color = null) {
    releaseSource(sourceId);
    activeSources.set(sourceId, { pitch, color });
    synth.noteOn(pitch, velocity);
    refreshActiveNotesDisplay();
  }

  function releaseSource(sourceId) {
    const entry = activeSources.get(sourceId);
    if (!entry) return;
    activeSources.delete(sourceId);
    const stillHeld = [...activeSources.values()].some(v => v.pitch === entry.pitch);
    if (!stillHeld) {
      synth.noteOff(entry.pitch);
    }
    refreshActiveNotesDisplay();
  }

  function releaseSongNotes() {
    scheduledOffs = [];
    for (const sourceId of [...activeSources.keys()]) {
      if (sourceId.startsWith('song:')) activeSources.delete(sourceId);
    }
    synth.stopAll();
    refreshActiveNotesDisplay();
  }

  function clearAllInputs() {
    heldCodes.clear();
    activePointerDown = false;
    activePointerPitch = null;
    for (const sourceId of [...activeSources.keys()]) {
      if (!sourceId.startsWith('song:')) {
        activeSources.delete(sourceId);
      }
    }
    if (!playing) synth.stopAll();
    if (spaceSustain) {
      spaceSustain = false;
      syncPedalState();
    }
    refreshActiveNotesDisplay();
  }

  function renderKeyboard() {
    const container = els.rows;
    if (!container) return;
    const width = Math.max(320, container.clientWidth || 720);
    const slots = createPianoSlots(layout.notes);
    const rows = createPianoRows(slots, width);
    const maxCols = Math.max(1, ...rows.map(r => r.length));

    keyElements.clear();
    container.innerHTML = '';

    for (const row of rows) {
      const strip = document.createElement('div');
      strip.className = 'piano-keyboard-strip';
      strip.style.setProperty('--white-key-count', String(maxCols));
      strip.style.setProperty('--row-key-count', String(row.length));

      for (const slot of row) {
        const slotEl = document.createElement('div');
        slotEl.className = 'piano-key-slot' + (slot.white ? '' : ' sharp-only');

        if (slot.white) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'piano-key-white';
          btn.dataset.pitch = String(slot.white.pitch);
          btn.title = slot.white.name;

          const bind = layout.keyByPitch.get(slot.white.pitch);
          if (bind) {
            const bindEl = document.createElement('span');
            bindEl.className = 'piano-key-binding';
            bindEl.textContent = bind;
            btn.appendChild(bindEl);
          }

          const labelEl = document.createElement('span');
          labelEl.className = 'piano-key-label' + (slot.white.isC ? ' c-label' : '');
          labelEl.textContent = slot.white.name;
          btn.appendChild(labelEl);

          if (!keyElements.has(slot.white.pitch)) keyElements.set(slot.white.pitch, new Set());
          keyElements.get(slot.white.pitch).add(btn);
          slotEl.appendChild(btn);
        }

        if (slot.sharp) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'piano-key-black';
          btn.dataset.pitch = String(slot.sharp.pitch);
          btn.title = slot.sharp.name;

          const bind = layout.keyByPitch.get(slot.sharp.pitch);
          if (bind) {
            const bindEl = document.createElement('span');
            bindEl.className = 'piano-key-binding';
            bindEl.textContent = bind;
            btn.appendChild(bindEl);
          }

          const labelEl = document.createElement('span');
          labelEl.className = 'piano-black-label';
          labelEl.textContent = slot.sharp.name;
          btn.appendChild(labelEl);

          if (!keyElements.has(slot.sharp.pitch)) keyElements.set(slot.sharp.pitch, new Set());
          keyElements.get(slot.sharp.pitch).add(btn);
          slotEl.appendChild(btn);
        }

        strip.appendChild(slotEl);
      }

      container.appendChild(strip);
    }

    if (els.rangeBadge) els.rangeBadge.textContent = layout.rangeLabel;
    refreshActiveNotesDisplay();
  }

  function syncLayoutToggleUi(mode) {
    if (els.layoutTabs) {
      els.layoutTabs.style.setProperty('--tab-index', mode === '25' ? '1' : '0');
    }
    if (Array.isArray(els.layoutButtons)) {
      for (const btn of els.layoutButtons) {
        btn.setAttribute('aria-pressed', String(btn.dataset.layout === mode));
      }
    }
  }

  function setLayout(mode, { user = false } = {}) {
    if (user) userOverrodeLayout = true;
    const nextMode = mode === '25' ? '25' : '61';
    if (layout.mode === nextMode) {
      syncLayoutToggleUi(nextMode);
      return;
    }
    clearAllInputs();
    layout = buildLayoutConfig(nextMode);
    syncLayoutToggleUi(nextMode);
    renderKeyboard();
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  }

  function syncTransportUi() {
    const duration = currentSong?.duration || 0;
    if (progressTitle) progressTitle.setText(currentSong?.title || '');
    else if (els.progressLabel) els.progressLabel.textContent = currentSong?.title || '';
    if (els.timeTotal) els.timeTotal.textContent = formatTime(duration);
    if (!seekbar?.isScrubbing()) {
      if (els.timeCurrent) els.timeCurrent.textContent = formatTime(songPosition);
      seekbar?.setProgress(songPosition, duration || 100);
    }
    seekbar?.setDisabled(!currentSong || duration <= 0);
  }

  function updatePlayButtonState(isPlaying) {
    playPauseIcon?.setPlaying(isPlaying);
    if (els.playBtn) {
      els.playBtn.dataset.playing = String(isPlaying);
      els.playBtn.title = isPlaying ? 'Pause' : 'Play';
      els.playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    }
  }

  function pauseSong({ reset = false } = {}) {
    if (playing && !reset && currentSong) {
      songPosition = Math.min(currentSong.duration, Math.max(0, (performance.now() - songStartPerf) / 1000));
    } else if (reset) {
      songPosition = 0;
      nextEventIdx = 0;
      nextPedalIdx = 0;
    }
    playing = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    midiPedals = { sustain: false, sostenuto: false, soft: false };
    releaseSongNotes();
    syncPedalState();
    updatePlayButtonState(false);
    syncTransportUi();
  }

  function seekTo(targetSec) {
    if (!currentSong) return;
    const clamped = Math.max(0, Math.min(currentSong.duration, Number(targetSec) || 0));
    releaseSongNotes();
    songPosition = clamped;
    nextEventIdx = 0;
    while (nextEventIdx < currentSong.events.length && currentSong.events[nextEventIdx].time < clamped) {
      nextEventIdx++;
    }
    syncMidiPedalsAt(clamped, playing);
    if (playing) {
      songStartPerf = performance.now() - clamped * 1000;
    }
    syncTransportUi();
  }

  function selectSong(song, { autoplay = false } = {}) {
    if (!song) return;
    pauseSong({ reset: true });
    currentSong = song;
    nextEventIdx = 0;
    nextPedalIdx = 0;
    songPosition = 0;
    midiPedals = { sustain: false, sostenuto: false, soft: false };
    syncPedalState();
    syncTransportUi();
    if (autoplay) playSong();
  }

  function playSong() {
    if (!currentSong || !currentSong.events.length) return;
    if (playing) return;
    synth.ensureContext();
    if (songPosition >= currentSong.duration - 0.02) {
      songPosition = 0;
      nextEventIdx = 0;
    } else {
      nextEventIdx = 0;
      while (nextEventIdx < currentSong.events.length && currentSong.events[nextEventIdx].time < songPosition) {
        nextEventIdx++;
      }
    }
    syncMidiPedalsAt(songPosition, true);

    playing = true;
    songStartPerf = performance.now() - songPosition * 1000;
    scheduledOffs = [];
    updatePlayButtonState(true);
    syncTransportUi();

    const tick = () => {
      if (!playing || !currentSong) return;
      const elapsed = (performance.now() - songStartPerf) / 1000;
      songPosition = Math.min(currentSong.duration, elapsed);

      if (scheduledOffs.length > 0) {
        const remaining = [];
        for (const item of scheduledOffs) {
          if (item.end <= elapsed) releaseSource(item.sourceId);
          else remaining.push(item);
        }
        scheduledOffs = remaining;
      }

      const pedalEvents = getSongPedalEvents(currentSong);
      while (nextPedalIdx < pedalEvents.length && pedalEvents[nextPedalIdx].time <= elapsed) {
        const ev = pedalEvents[nextPedalIdx++];
        midiPedals = {
          sustain: Boolean(ev.sustain),
          sostenuto: Boolean(ev.sostenuto),
          soft: Boolean(ev.soft)
        };
        syncPedalState();
      }

      const useTrackColors = currentSong.trackCount > 1;
      while (nextEventIdx < currentSong.events.length && currentSong.events[nextEventIdx].time <= elapsed) {
        const ev = currentSong.events[nextEventIdx++];
        const pitch = fitPitchToRange(ev.pitch);
        const sourceId = `song:${nextEventIdx}:${pitch}`;
        const keyColor = useTrackColors ? getTrackColor(ev.track, currentSong.trackCount) : null;
        pressNote(sourceId, pitch, ev.velocity, keyColor);
        scheduledOffs.push({ end: ev.time + ev.duration, sourceId });
      }

      syncTransportUi();

      if (nextEventIdx >= currentSong.events.length && scheduledOffs.length === 0 && nextPedalIdx >= pedalEvents.length) {
        pauseSong({ reset: true });
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  }

  function handlePointerPitch(clientX, clientY) {
    const hit = document.elementFromPoint(clientX, clientY);
    const btn = hit?.closest?.('[data-pitch]');
    if (!btn) {
      if (activePointerPitch !== null) {
        releaseSource('pointer');
        activePointerPitch = null;
      }
      return;
    }
    const pitch = Number(btn.dataset.pitch);
    if (pitch !== activePointerPitch) {
      activePointerPitch = pitch;
      pressNote('pointer', pitch, 0.8);
    }
  }

  els.rows?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    activePointerDown = true;
    handlePointerPitch(e.clientX, e.clientY);
  });

  window.addEventListener('pointermove', (e) => {
    if (!activePointerDown) return;
    handlePointerPitch(e.clientX, e.clientY);
  });

  const endPointer = () => {
    if (!activePointerDown) return;
    activePointerDown = false;
    activePointerPitch = null;
    releaseSource('pointer');
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
    const target = e.target;
    if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable]')) return;

    if (e.code === 'Space') {
      if (target instanceof HTMLElement && target.closest('button, a, select')) return;
      e.preventDefault();
      if (!e.repeat && !spaceSustain) {
        spaceSustain = true;
        syncPedalState();
      }
      return;
    }

    if (e.key === 'Enter' && target instanceof HTMLElement && target.closest('button, a')) return;
    if (e.repeat) return;

    const lookupKey = layout.mode === '25'
      ? e.key.toLowerCase()
      : (e.key.length === 1 && /[a-zA-Z]/.test(e.key)
          ? (e.shiftKey ? e.key.toUpperCase() : e.key.toLowerCase())
          : e.key);
    const pitch = layout.pitchByKey.get(lookupKey);
    if (pitch === undefined) return;
    e.preventDefault();
    const sourceId = `kbd:${e.code}`;
    heldCodes.set(e.code, sourceId);
    pressNote(sourceId, pitch, 0.8);
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      if (spaceSustain) {
        spaceSustain = false;
        syncPedalState();
      }
      return;
    }
    const sourceId = heldCodes.get(e.code);
    if (!sourceId) return;
    heldCodes.delete(e.code);
    releaseSource(sourceId);
  });

  window.addEventListener('blur', clearAllInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAllInputs();
  });

  els.layoutButtons?.forEach(btn => {
    btn.addEventListener('click', () => setLayout(btn.dataset.layout, { user: true }));
  });

  const compactMedia = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(`(max-width: ${SMALL_SCREEN_BREAKPOINT}px)`)
    : null;
  if (compactMedia) {
    const onViewportChange = (ev) => {
      if (userOverrodeLayout) return;
      setLayout(ev.matches ? '25' : '61', { user: false });
    };
    compactMedia.addEventListener?.('change', onViewportChange);
  }

  els.uploadBtn?.addEventListener('click', () => {
    els.fileInput?.click();
  });

  els.playBtn?.addEventListener('click', () => {
    if (playing) pauseSong();
    else playSong();
  });

  els.sustainBtn?.addEventListener('click', () => {
    togglePedalsEnabled();
  });

  els.muteBtn?.addEventListener('click', () => {
    if (isVolumePopupMode) {
      toggleVolumePopup();
      return;
    }
    const next = !synth.muted;
    synth.setMuted(next);
    els.muteBtn.setAttribute('aria-pressed', String(next));
    syncMuteButtonMeta();
    syncAllVolumeDisplays(next ? 0 : synth.volume);
  });

  async function loadMidiFile(file) {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseMidi(buffer);
      if (!parsed.events.length) throw Error('No playable notes found in MIDI');
      customSong = {
        title: file.name.replace(/\.(mid|midi)$/i, ''),
        ...parsed
      };
      dropdown?.upsertOption({ value: '__custom__', label: `MIDI: ${customSong.title}` });
      dropdown?.setValue('__custom__', { silent: true });
      selectSong(customSong, { autoplay: true });
    } catch (error) {
      els.onError?.(error instanceof Error ? error.message : 'Invalid MIDI file');
    }
  }

  els.fileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) void loadMidiFile(file);
    e.target.value = '';
  });

  if (els.card) {
    els.card.addEventListener('dragover', (e) => {
      e.preventDefault();
      els.card.classList.add('drag-over');
    });
    els.card.addEventListener('dragleave', () => {
      els.card.classList.remove('drag-over');
    });
    els.card.addEventListener('drop', (e) => {
      e.preventDefault();
      els.card.classList.remove('drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (file) void loadMidiFile(file);
    });
  }

  const keyCollapseParts = els.layoutTabs
    ? Array.from(els.layoutTabs.querySelectorAll('.key-collapse-part')).map(part =>
        createHorizontalCollapse(part, { collapsed: false, duration: 0.26 })
      )
    : [];

  const MIN_VOL_BAR = 48;
  const MAX_VOL_BAR = 96;
  const VOL_CONTROL_GAP = 6;

  function updateVolumeBarFit() {
    if (!volumeControlEl || !controlsEl) return;
    const toolbarEl = els.toolbar || els.card;
    const toolbarW = toolbarEl?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1200);
    const controlsStyle = typeof getComputedStyle === 'function' ? getComputedStyle(controlsEl) : null;
    const controlsGap = parseFloat(controlsStyle?.columnGap || controlsStyle?.gap || '8') || 8;

    let visibleCount = 0;
    let otherControlsW = 0;
    for (const child of controlsEl.children) {
      if (child.hidden) continue;
      if (child === volumeControlEl) {
        visibleCount += 1;
        otherControlsW += els.muteBtn?.offsetWidth || 30;
        continue;
      }
      if (child.offsetWidth > 0) {
        visibleCount += 1;
        otherControlsW += child.offsetWidth;
      }
    }
    if (visibleCount > 1) {
      otherControlsW += (visibleCount - 1) * controlsGap;
    }

    const titleRowW = titleRowEl?.offsetWidth || 0;
    const toolbarGap = 10;
    const singleRowBar = toolbarW - titleRowW - toolbarGap - otherControlsW - VOL_CONTROL_GAP;
    const availBar = singleRowBar >= MIN_VOL_BAR
      ? singleRowBar
      : toolbarW - otherControlsW - VOL_CONTROL_GAP;

    let nextPopupMode;
    if (isVolumePopupMode === null) {
      nextPopupMode = availBar < MIN_VOL_BAR;
    } else if (isVolumePopupMode) {
      nextPopupMode = availBar <= 54;
    } else {
      nextPopupMode = availBar < 46;
    }

    isVolumePopupMode = nextPopupMode;
    volumeControlEl.classList.toggle('is-popup-mode', nextPopupMode);

    if (nextPopupMode) {
      volumeControlEl.style.setProperty('--inline-vol-width', '0px');
    } else {
      closeVolumePopup();
      const clampedW = Math.round(Math.max(MIN_VOL_BAR, Math.min(MAX_VOL_BAR, availBar)));
      volumeControlEl.style.setProperty('--inline-vol-width', `${clampedW}px`);
    }
    syncMuteButtonMeta();
    positionVolumePopup();
  }

  let isToolbarCompact = null;
  function updateToolbarCompression() {
    const toolbarEl = els.toolbar || els.card;
    const width = toolbarEl?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1200);
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1200;
    let nextCompact;
    if (isToolbarCompact === null) {
      nextCompact = width < 715 || winW <= SMALL_SCREEN_BREAKPOINT;
    } else if (isToolbarCompact) {
      nextCompact = !(width > 730 && winW > SMALL_SCREEN_BREAKPOINT);
    } else {
      nextCompact = width < 700 || winW <= SMALL_SCREEN_BREAKPOINT;
    }
    if (nextCompact !== isToolbarCompact) {
      isToolbarCompact = nextCompact;
      dropdown?.setCompact(nextCompact);
      els.layoutTabs?.classList.toggle('is-compact', nextCompact);
      for (const part of keyCollapseParts) {
        part.setCollapsed(nextCompact);
      }
      if (compactFollowupTimer) clearTimeout(compactFollowupTimer);
      compactFollowupTimer = setTimeout(() => {
        compactFollowupTimer = null;
        updateVolumeBarFit();
      }, 280);
    }
    updateVolumeBarFit();
  }

  if (typeof ResizeObserver !== 'undefined' && els.rows) {
    const ro = new ResizeObserver(() => renderKeyboard());
    ro.observe(els.rows);
  }
  if (typeof ResizeObserver !== 'undefined' && (els.toolbar || els.card)) {
    const tro = new ResizeObserver(() => updateToolbarCompression());
    tro.observe(els.toolbar || els.card);
  }

  syncLayoutToggleUi(layout.mode);
  updateToolbarCompression();
  renderKeyboard();
  syncPedalState();
  syncTransportUi();
}

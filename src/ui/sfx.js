/**
 * Zero-asset Web Audio API synthesizer for Three Kingdoms SFX
 */
import { Platform } from '../platform/platform-adapter.js';

let ctx = null;

function ensureCtx() {
  if (Platform.muted || typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function tone(freq, dur, type = 'triangle', vol = 0.14, slideTo = null, delay = 0) {
  const c = ensureCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(vol, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export const SFX = {
  unlock() { ensureCtx(); },
  click() { tone(520, 0.06, 'triangle', 0.1, 680); },
  build() {
    tone(190, 0.11, 'square', 0.12, 110);
    tone(420, 0.12, 'triangle', 0.12, 560, 0.06);
  },
  upgrade() {
    tone(392, 0.1, 'triangle', 0.13, 523, 0);
    tone(523, 0.12, 'triangle', 0.14, 659, 0.08);
    tone(659, 0.22, 'sine', 0.14, 784, 0.16);
  },
  coin() {
    tone(880, 0.08, 'sine', 0.1, 1180, 0);
    tone(1180, 0.12, 'sine', 0.1, 1320, 0.06);
  },
  drum() {
    tone(120, 0.22, 'sine', 0.22, 48, 0);
    tone(105, 0.28, 'triangle', 0.16, 42, 0.14);
  },
  clash() { tone(320 + Math.random() * 140, 0.07, 'sawtooth', 0.07, 140); },
  bow() { tone(760, 0.06, 'triangle', 0.06, 320); },
  ult() {
    tone(140, 0.35, 'sawtooth', 0.18, 70, 0);
    tone(440, 0.18, 'triangle', 0.16, 880, 0.05);
    tone(660, 0.35, 'sine', 0.16, 990, 0.16);
  },
  victory() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.14, null, i * 0.1));
  },
  defeat() {
    [330, 294, 247, 196].forEach((f, i) => tone(f, 0.25, 'sawtooth', 0.1, null, i * 0.13));
  },
  warn() {
    tone(260, 0.15, 'sawtooth', 0.12, 220, 0);
    tone(220, 0.18, 'sawtooth', 0.12, 180, 0.15);
  },
};

/**
 * 《墨甲三國》v3.2.4 音訊引擎
 * 1. 零延遲 Web Audio API 合成打擊／介面音效（SFX）＋ 獨立音量控制
 * 2. 雙軌 2 秒 Crossfade 無縫無限輪播 BGM（assets/audio/bgm-domestic.mp3 & bgm-battle.mp3）
 */

const BGM_TRACKS = {
  domestic: './assets/audio/bgm-domestic.mp3',
  battle: './assets/audio/bgm-battle.mp3',
  victory: './assets/audio/victory-unification.mp3',
};
const BGM_MODES = ['domestic', 'battle', 'victory'];

const AUDIO_PREFS_KEY = 'tk_v32_audio_prefs';
const CROSSFADE_SEC = 2.0;
const BGM_MAX_GAIN = 0.60;

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgmVolume = 0.70;
    this.sfxVolume = 0.85;
    this.currentMode = 'none';
    this.unlocked = false;
    this.decks = { domestic: null, battle: null, victory: null };
    this.loopTimer = null;
    this._loadPrefs();
  }

  _loadPrefs() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(AUDIO_PREFS_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (typeof p.bgmVolume === 'number') this.bgmVolume = Math.max(0, Math.min(1, p.bgmVolume));
          if (typeof p.sfxVolume === 'number') this.sfxVolume = Math.max(0, Math.min(1, p.sfxVolume));
          if (typeof p.muted === 'boolean') this.muted = p.muted;
        }
      }
    } catch {}
  }

  _savePrefs() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify({
          bgmVolume: this.bgmVolume,
          sfxVolume: this.sfxVolume,
          muted: this.muted,
        }));
      }
    } catch {}
  }

  getBgmVolume() { return this.bgmVolume; }
  getSfxVolume() { return this.sfxVolume; }

  setBgmVolume(val) {
    this.bgmVolume = Math.max(0, Math.min(1, Number(val) || 0));
    this._savePrefs();
    this._syncAllBgmVolume();
    if (this.bgmVolume > 0 && !this.muted && this.currentMode !== 'none') {
      this._ensureDeckPlaying(this.currentMode);
    }
    return this.bgmVolume;
  }

  setSfxVolume(val) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(val) || 0));
    this._savePrefs();
    return this.sfxVolume;
  }

  ensure() {
    if (this.muted || this.sfxVolume <= 0) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    return this.ctx;
  }

  unlockAndPlay() {
    this.ensure();
    if (this.currentMode !== 'none' && !this.muted && this.bgmVolume > 0) {
      this._ensureDeckPlaying(this.currentMode);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    this._savePrefs();
    this._syncAllBgmVolume();
    if (!this.muted) {
      this.ensure();
      if (this.currentMode !== 'none' && this.bgmVolume > 0) this._ensureDeckPlaying(this.currentMode);
      this.click();
    }
    return this.muted;
  }

  // ===== 雙軌 2 秒 Crossfade 無縫無限輪播 BGM =====
  _createDeck(mode) {
    if (typeof Audio === 'undefined') return null;
    const src = BGM_TRACKS[mode];
    if (!src) return null;
    const a = new Audio(src);
    const b = new Audio(src);
    a.preload = 'auto';
    b.preload = 'auto';
    a.volume = 0;
    b.volume = 0;
    a.loop = false;
    b.loop = false;
    return { mode, players: [a, b], active: 0, fading: false, gain: 0, targetGain: 0, broken: false };
  }

  setBgmMode(mode) {
    return this.setBgm(mode);
  }

  setBgm(mode) {
    if (!BGM_MODES.includes(mode)) mode = 'none';
    if (this.currentMode === mode) {
      if (mode !== 'none' && !this.muted && this.unlocked && this.bgmVolume > 0) this._ensureDeckPlaying(mode);
      return;
    }
    this.currentMode = mode;

    for (const k of BGM_MODES) {
      if (k === mode) {
        if (!this.decks[k]) this.decks[k] = this._createDeck(k);
        if (this.decks[k]) this.decks[k].targetGain = 1;
      } else if (this.decks[k]) {
        this.decks[k].targetGain = 0;
      }
    }

    if (mode !== 'none' && !this.muted && this.bgmVolume > 0) {
      this._ensureDeckPlaying(mode);
    }
    this._startLoopTick();
  }

  _ensureDeckPlaying(mode) {
    const d = this.decks[mode];
    if (!d || d.broken) return;
    const cur = d.players[d.active];
    if (cur.paused) {
      cur.volume = this.muted ? 0 : d.gain * BGM_MAX_GAIN * this.bgmVolume;
      cur.play().catch(() => {});
    }
  }

  _syncAllBgmVolume() {
    for (const k of BGM_MODES) {
      const d = this.decks[k];
      if (!d) continue;
      const cur = d.players[d.active];
      const nxt = d.players[1 - d.active];
      const vol = this.muted ? 0 : d.gain * BGM_MAX_GAIN * this.bgmVolume;
      if (!d.fading) {
        cur.volume = vol;
        nxt.volume = 0;
      } else if (this.muted || this.bgmVolume <= 0) {
        cur.volume = 0;
        nxt.volume = 0;
      }
    }
  }

  _startLoopTick() {
    if (this.loopTimer || typeof setInterval === 'undefined') return;
    this.loopTimer = setInterval(() => this._tickBgm(0.1), 100);
  }

  _tickBgm(dt) {
    for (const k of BGM_MODES) {
      const d = this.decks[k];
      if (!d || d.broken) continue;

      const step = dt / 1.1;
      if (d.gain < d.targetGain) d.gain = Math.min(d.targetGain, d.gain + step);
      else if (d.gain > d.targetGain) d.gain = Math.max(d.targetGain, d.gain - step);

      const cur = d.players[d.active];
      const nextIdx = 1 - d.active;
      const nxt = d.players[nextIdx];

      if (d.targetGain <= 0 && d.gain <= 0.01) {
        if (!cur.paused) cur.pause();
        if (!nxt.paused) nxt.pause();
        cur.volume = 0;
        nxt.volume = 0;
        d.fading = false;
        continue;
      }

      const masterVol = this.muted ? 0 : d.gain * BGM_MAX_GAIN * this.bgmVolume;
      const dur = Number.isFinite(cur.duration) && cur.duration > 5 ? cur.duration : 0;

      if (dur > 0 && !cur.paused && !d.fading && cur.currentTime >= dur - CROSSFADE_SEC - 0.15) {
        d.fading = true;
        nxt.currentTime = 0;
        nxt.volume = 0;
        nxt.play().catch(() => {});
      }

      if (d.fading && dur > 0) {
        const rem = Math.max(0, dur - cur.currentTime);
        const ratio = Math.max(0, Math.min(1, 1 - rem / CROSSFADE_SEC));
        cur.volume = masterVol * (1 - ratio);
        nxt.volume = masterVol * ratio;
        if (rem <= 0.12 || cur.ended) {
          cur.pause();
          cur.currentTime = 0;
          cur.volume = 0;
          d.active = nextIdx;
          d.fading = false;
          nxt.volume = masterVol;
        }
      } else {
        cur.volume = masterVol;
        if (!nxt.paused) {
          nxt.pause();
          nxt.volume = 0;
        }
      }
    }
  }

  // ===== 零延遲 Web Audio SFX =====
  tone(freq, dur = 0.08, type = 'triangle', vol = 0.12, endFreq = null) {
    const ctx = this.ensure();
    if (!ctx) return;
    const scaledVol = Math.max(0.001, vol * this.sfxVolume);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    gain.gain.setValueAtTime(scaledVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  noise(dur = 0.08, vol = 0.10, highpass = 900) {
    const ctx = this.ensure();
    if (!ctx) return;
    const scaledVol = Math.max(0.001, vol * this.sfxVolume);
    const now = ctx.currentTime;
    const bufSz = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, bufSz, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSz; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSz);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(highpass, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(scaledVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  click() { this.tone(520, 0.045, 'triangle', 0.09, 680); }
  build() { this.tone(240, 0.11, 'sine', 0.14, 150); setTimeout(() => this.tone(420, 0.09, 'triangle', 0.10, 560), 65); }
  coin() { this.tone(880, 0.07, 'sine', 0.10, 1320); }
  warn() { this.tone(180, 0.16, 'sawtooth', 0.10, 120); }
  slash() { this.noise(0.07, 0.11, 1400); this.tone(360, 0.06, 'sawtooth', 0.06, 140); }
  bow() { this.tone(680, 0.05, 'triangle', 0.07, 320); }
  drum() { this.tone(120, 0.24, 'sine', 0.22, 48); this.noise(0.10, 0.08, 300); }
  charge() {
    this.drum();
    setTimeout(() => this.tone(440, 0.16, 'sawtooth', 0.12, 660), 70);
    setTimeout(() => this.tone(660, 0.22, 'triangle', 0.13, 880), 150);
  }
  ult() {
    this.tone(260, 0.18, 'sawtooth', 0.14, 520);
    setTimeout(() => this.tone(520, 0.28, 'triangle', 0.16, 880), 110);
    setTimeout(() => this.drum(), 200);
  }
  fortFall() {
    this.drum();
    this.noise(0.32, 0.18, 220);
    setTimeout(() => this.tone(90, 0.35, 'sawtooth', 0.16, 38), 90);
  }
  win() {
    [440, 554, 659, 880].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, 'triangle', 0.13), i * 95));
  }
  lose() {
    [330, 294, 247, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, 'sawtooth', 0.10), i * 115));
  }
}

export const SFX = new AudioEngine();

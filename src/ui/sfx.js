/**
 * 《墨甲三國》v3.9.0 有機水墨音訊引擎
 * 1. 淘汰廉價鋸齒波電子音：全套程序化有機 Foley（宣紙毛筆刷聲、竹簡展開、玉璽落印、玄鐵交鋒、古箏／琵琶五聲撥弦、沉穩戰鼓）
 * 2. 四季／晝夜內城環境微音（晨鐘、夏蟬、秋風、冬夜更梆），內建冷卻防吵雜
 * 3. 雙軌 2 秒 Crossfade 無縫無限輪播 BGM（assets/audio/bgm-domestic.mp3 & bgm-battle.mp3）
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
    this._lastAmbientMs = 0;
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

  // ===== 有機水墨 Web Audio Foley 合成原語 =====
  tone(freq, dur = 0.08, type = 'sine', vol = 0.10, endFreq = null, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const scaledVol = Math.max(0.0008, vol * this.sfxVolume);
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(6000, freq * 3.6), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, freq * 1.15), now + dur);

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(scaledVol, now + Math.min(0.008, dur * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  bandNoise(dur = 0.07, vol = 0.09, startFreq = 1600, Q = 1.6, endFreq = null, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const scaledVol = Math.max(0.0008, vol * this.sfxVolume);
    const now = ctx.currentTime + delay;
    const bufSz = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, bufSz, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSz; i++) {
      const env = Math.sin((i / bufSz) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(Q, now);
    filter.frequency.setValueAtTime(startFreq, now);
    if (endFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(scaledVol, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  // 古箏／琵琶五聲撥弦（基音＋泛音快速阻尼）
  pluck(freq, dur = 0.42, vol = 0.11, delay = 0) {
    this.tone(freq, dur, 'triangle', vol, freq * 0.996, delay);
    this.tone(freq * 2, dur * 0.55, 'sine', vol * 0.45, freq * 1.995, delay);
    this.bandNoise(0.024, vol * 0.32, Math.min(4200, freq * 4.5), 2.8, freq * 2.2, delay);
  }

  // ===== 介面與內城 Foley =====
  // 宣紙毛筆輕拂＋竹木輕敲
  click() {
    this.bandNoise(0.042, 0.065, 1900, 1.5, 920);
    this.tone(320, 0.036, 'sine', 0.055, 185);
  }

  // 玉璽落印＋木樑落定＋微清銅韻
  build() {
    this.tone(148, 0.14, 'sine', 0.16, 62);
    this.bandNoise(0.065, 0.08, 620, 1.3, 240);
    this.pluck(587.33, 0.28, 0.075, 0.07);
  }

  // 銅錢／玉佩清脆交擊
  coin() {
    this.tone(2180, 0.09, 'sine', 0.06, 2140);
    this.tone(3290, 0.075, 'sine', 0.045, 3220, 0.025);
    this.bandNoise(0.03, 0.035, 3600, 3.2, 2400);
  }

  // 沉穩木魚／竹簡雙叩（取代刺耳鋸齒波警告）
  warn() {
    this.tone(240, 0.08, 'triangle', 0.09, 175);
    this.tone(205, 0.10, 'triangle', 0.085, 145, 0.09);
  }

  // ===== 戰場有機打擊 Foley =====
  // 玄鐵長兵交鋒＋鐵砧餘鳴
  slash() {
    this.bandNoise(0.065, 0.11, 2500, 2.2, 1150);
    this.tone(1480, 0.08, 'triangle', 0.055, 980);
    this.tone(420, 0.06, 'sine', 0.07, 170);
  }

  // 絲弦繃放＋破空箭鳴
  bow() {
    this.tone(290, 0.055, 'triangle', 0.07, 145);
    this.bandNoise(0.05, 0.06, 2100, 2.4, 900, 0.01);
  }

  // 牛皮重戰鼓
  drum() {
    this.tone(112, 0.26, 'sine', 0.22, 44);
    this.bandNoise(0.09, 0.09, 320, 1.1, 120);
  }

  // 戰鼓＋沉穩低音軍號五度
  charge() {
    this.drum();
    this.tone(220, 0.24, 'triangle', 0.095, 224, 0.08);
    this.tone(330, 0.30, 'triangle', 0.09, 336, 0.14);
  }

  // 無雙大絕：宣紙劃開＋玉璽重擊＋古箏五聲急掃
  ult() {
    this.bandNoise(0.11, 0.12, 1800, 1.4, 520);
    this.tone(98, 0.24, 'sine', 0.20, 40, 0.04);
    const notes = [293.66, 329.63, 392.0, 440.0, 587.33]; // D4 E4 G4 A4 D5
    notes.forEach((f, i) => this.pluck(f, 0.34, 0.085, 0.06 + i * 0.036));
  }

  // 城門崩塌＋遠處青銅鐘鳴
  fortFall() {
    this.drum();
    this.bandNoise(0.36, 0.16, 280, 0.9, 95);
    this.tone(130.8, 0.65, 'sine', 0.13, 124, 0.08);
    this.tone(196.0, 0.55, 'triangle', 0.06, 190, 0.08);
  }

  // 凱旋五聲古箏昂揚琶音
  win() {
    const notes = [293.66, 369.99, 440.0, 587.33, 659.25];
    notes.forEach((f, i) => this.pluck(f, 0.52, 0.10, i * 0.095));
  }

  // 敗戰低迴五聲古箏下行
  lose() {
    const notes = [440.0, 392.0, 329.63, 293.66];
    notes.forEach((f, i) => this.pluck(f, 0.55, 0.085, i * 0.135));
  }

  // ===== 四季／晝夜內城微環境音（4 秒冷卻，絕不吵雜） =====
  playSeasonAmbient(seasonIdx = 0, phase = 'day') {
    const nowMs = Date.now();
    if (nowMs - this._lastAmbientMs < 4000) return;
    const ctx = this.ensure();
    if (!ctx) return;
    this._lastAmbientMs = nowMs;

    if (phase === 'night') {
      // 夜更竹梆兩聲（極輕柔）
      this.tone(620, 0.045, 'triangle', 0.04, 540, 0.05);
      this.tone(480, 0.055, 'triangle', 0.038, 420, 0.24);
      return;
    }

    if (seasonIdx === 0) {
      // 春晨古剎遠鐘餘韻
      this.tone(293.66, 0.95, 'sine', 0.045, 291, 0.05);
      this.tone(587.33, 0.60, 'sine', 0.022, 584, 0.05);
    } else if (seasonIdx === 1) {
      // 夏晝微弱蟬鳴氣息
      this.bandNoise(0.32, 0.024, 4200, 4.8, 3900, 0.05);
      this.bandNoise(0.28, 0.020, 4400, 5.0, 4050, 0.42);
    } else if (seasonIdx === 2) {
      // 秋風掠過宣紙蘆葦
      this.bandNoise(0.65, 0.032, 760, 1.9, 340, 0.04);
    } else {
      // 冬日爐火微爆＋靜雪
      this.bandNoise(0.035, 0.028, 2600, 3.0, 1400, 0.08);
      this.bandNoise(0.045, 0.024, 2100, 2.8, 1100, 0.28);
    }
  }
}

export const SFX = new AudioEngine();

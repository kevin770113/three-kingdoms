/**
 * Zero-build Multi-Platform Adapter for HTML5 Mini-Games
 * Supports: 'cloudflare', 'itch', 'playdrop', 'crazygames'
 */

const VALID_PLATFORMS = ['cloudflare', 'itch', 'playdrop', 'crazygames'];

function detectPlatform() {
  if (typeof window === 'undefined') return 'cloudflare';
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('platform');
    if (fromQuery && VALID_PLATFORMS.includes(fromQuery)) return fromQuery;
  } catch {}

  if (window.GAME_PLATFORM && VALID_PLATFORMS.includes(window.GAME_PLATFORM)) {
    return window.GAME_PLATFORM;
  }

  const host = (window.location && window.location.hostname) || '';
  if (host.includes('crazygames')) return 'crazygames';
  if (host.includes('itch.zone') || host.includes('itch.io')) return 'itch';
  if (host.includes('playdrop')) return 'playdrop';
  return 'cloudflare';
}

export const Platform = {
  name: detectPlatform(),
  muted: false,
  _muteListeners: new Set(),
  _cgSdk: null,
  _memoryStore: {},

  async init() {
    this.name = detectPlatform();
    if (typeof window !== 'undefined' && this.name === 'crazygames' && window.CrazyGames?.SDK) {
      try {
        await window.CrazyGames.SDK.init();
        this._cgSdk = window.CrazyGames.SDK;
      } catch (err) {
        console.warn('[Platform] CrazyGames SDK init failed:', err);
      }
    }
    return this.name;
  },

  gameplayStart() {
    if (this._cgSdk?.game?.gameplayStart) this._cgSdk.game.gameplayStart();
  },

  gameplayStop() {
    if (this._cgSdk?.game?.gameplayStop) this._cgSdk.game.gameplayStop();
  },

  happyTime() {
    if (this._cgSdk?.game?.happytime) this._cgSdk.game.happytime();
  },

  onMuteChange(callback) {
    this._muteListeners.add(callback);
    return () => this._muteListeners.delete(callback);
  },

  setMuted(isMuted) {
    this.muted = Boolean(isMuted);
    this._muteListeners.forEach((fn) => {
      try { fn(this.muted); } catch {}
    });
  },

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  },

  async showInterstitial(placementName = 'between_rounds') {
    if (this.name === 'itch' || this.name === 'playdrop') return false;
    if (this._cgSdk?.ad?.requestAd) {
      return new Promise((resolve) => {
        const prev = this.muted;
        this._cgSdk.ad.requestAd('midgame', {
          adStarted: () => this.setMuted(true),
          adFinished: () => { this.setMuted(prev); resolve(true); },
          adError: () => { this.setMuted(prev); resolve(false); },
        });
      });
    }
    if (typeof window !== 'undefined' && this.name === 'cloudflare' && typeof window.adBreak === 'function') {
      return new Promise((resolve) => {
        const prev = this.muted;
        window.adBreak({
          type: 'next',
          name: placementName,
          beforeAd: () => this.setMuted(true),
          afterAd: () => { this.setMuted(prev); resolve(true); },
          adBreakDone: () => { this.setMuted(prev); resolve(true); },
        });
      });
    }
    return false;
  },

  async showRewarded(placementName = 'reward_bonus') {
    if (this._cgSdk?.ad?.requestAd) {
      return new Promise((resolve) => {
        const prev = this.muted;
        this._cgSdk.ad.requestAd('rewarded', {
          adStarted: () => this.setMuted(true),
          adFinished: () => { this.setMuted(prev); resolve(true); },
          adError: () => { this.setMuted(prev); resolve(false); },
        });
      });
    }
    if (typeof window !== 'undefined' && this.name === 'cloudflare' && typeof window.adBreak === 'function') {
      return new Promise((resolve) => {
        const prev = this.muted;
        let rewarded = false;
        window.adBreak({
          type: 'reward',
          name: placementName,
          beforeAd: () => this.setMuted(true),
          beforeReward: (show) => show(),
          adViewed: () => { rewarded = true; },
          adDismissed: () => { rewarded = false; },
          afterAd: () => this.setMuted(prev),
          adBreakDone: () => { this.setMuted(prev); resolve(rewarded); },
        });
      });
    }
    return false;
  },

  saveData(key, value) {
    const serialized = JSON.stringify(value);
    this._memoryStore[key] = serialized;
    try {
      if (this._cgSdk?.data?.setItem) {
        this._cgSdk.data.setItem(key, serialized);
      } else if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, serialized);
      }
    } catch {}
  },

  loadData(key, fallback = null) {
    try {
      let raw = null;
      if (this._cgSdk?.data?.getItem) {
        raw = this._cgSdk.data.getItem(key);
      } else if (typeof window !== 'undefined' && window.localStorage) {
        raw = window.localStorage.getItem(key);
      } else {
        raw = this._memoryStore[key] || null;
      }
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
};

/**
 * 《墨甲三國》v3.1 主控制器（橫屏 16:9・強制橫屏門檻・虎牢關30秒教學・雙軌BGM・無上限精神時光屋）
 */
import {
  GAME_VERSION,
  QA_DEBUG_MODE,
  SEASON_EFFECTS,
  FACTIONS,
  CITIES,
  GENERALS,
  APTITUDE_LABELS,
  UNIT_TYPES,
  FORMATIONS,
  BUILDINGS,
  BUILDING_LIST,
  SPECIAL_BUILDINGS,
  GENERAL_XP_CURVE,
  GENERAL_MAX_LEVEL,
  NPC_LIEUTENANT_IDS,
  RANK_TIERS,
  getGeneralMeta,
  isNpcGeneralId,
  BRANCH_TALENTS,
  FREE_MODE_MODIFIERS,
  ITEMS,
  ITEM_LIST,
  MARKET_MANUAL_REFRESH_COST, MARKET_MANUAL_REFRESH_COST_2ND, MARKET_SECRET_VAULT_COST, ACHIEVEMENTS,
} from './config/data.js';
import {
  createNewGame,
  getSeasonIdx,
  getSeasonEffect,
  getSeasonLabel,
  getActiveFactions,
  getFactionMeta,
  getFactionName,
  getGeneralEquippedItem,
  chooseGeneralBranchTalent,
  isMarketUnlocked,
  getMarketConfig,
  refreshMarketShelf,
  buyMarketItem,
  sellWarehouseItem,
  equipItemToGeneral,
  unequipGeneralItem,
  useConsumableWine,
  useConsumableSalve,
  useConsumableRations,
  getFactionCities,
  getFactionGenerals,
  getAvailableFactionGenerals,
  getGeneralLevelBonus,
  getCityGridDims,
  getCityTroopCap,
  getCityMaxFortHp,
  getCityStationedGenerals,
  computeCityOutputs,
  computeFactionTotalUpkeep,
  getBuildCost,
  getUpgradeBuildingCost,
  getCityUpgradeCost,
  buildBuilding,
  upgradeBuilding,
  demolishBuilding,
  upgradeCity,
  emergencyRecruit,
  disbandTroops,
  transferTroops,
  assignGeneral,
  getDeployLimit,
  getUnlockedSpecialUnits,
  calcSquadCommonUsed,
  calcBattleFoodCost,
  getAttackableTargets,
  validateDeployment,
  buildEnemyDefenderSquads,
  buildEnemyAttackerSquads,
  resolveBattleResult,
  startEndSeason,
  popNextPendingDefense,
  applyDynamicEventChoice,
  computeHallOfFameSummary,
  sanitizeGenerals,
  canUseSingleCityDelegation,
  canUseEmpireDelegation,
  delegateCityBuild,
  delegateAllCities,
  canQuickResolveBattle,
  executeQuickResolveBattle,
  hasSpecialBuildingBuilt,
  useConsumableTaigong,
  buySecretVaultItem,
  getCityAdjacencyPairs,
  getCellOutputBreakdown,
  previewBuildDelta,
  scoutCity,
  canScoutCity,
  isCityScouted,
  getTerrainTileAt,
  getTerrainBonusForCell,
  getCityDeployableTroops,
  getCityIncomingTroops,
  recallInTransitTroops,
  recallGeneralTransit,
  getCapitulationInfo,
  executeCapitulation,
} from './engine/gameState.js';
import { createBattleEngine } from './engine/battleEngine.js';
import { createBattleRenderer } from './ui/battleRenderer.js';
import { createIsoCityRenderer, getBuildingRenderMode, setBuildingRenderMode, getBuildingLabelMode, setBuildingLabelMode } from './ui/isoCityRenderer.js';
import { playSeasonTransition, cancelActiveSeasonTransition, isReducedSeasonFx, setReducedSeasonFx } from './ui/seasonTransition.js';
import { SFX } from './ui/sfx.js';
import { icon, cityPinSvg } from './ui/icons.js';
import { Platform } from './platform/platform-adapter.js';
import { t, tData, tPair, getLang, setLang } from './config/i18n.js';

const SAVE_KEY = 'tk_v31_save_state';
const SAVE_SLOTS = ['tk_v31_save_slot_1', 'tk_v31_save_slot_2', 'tk_v31_save_slot_3'];
const HOF_KEY = 'tk_v31_hall_of_fame';
const DISCOVERED_GENS_KEY = 'tk_v31_discovered_generals';
const COLD_OPEN_KEY = 'tk_v31_coldopen_done';

const screenRoot = document.getElementById('screen-root');
const toastLayer = document.getElementById('toast-layer');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalBox = document.getElementById('modal-box');
const seasonInkLayer = document.getElementById('season-ink-layer');
const seasonInkBadge = document.getElementById('season-ink-badge');
const seasonInkTitle = document.getElementById('season-ink-title');
const seasonInkSub = document.getElementById('season-ink-sub');
const cutinLayer = document.getElementById('cutin-layer');
const cutinImgSlot = document.getElementById('cutin-img-slot');
const cutinName = document.getElementById('cutin-name');
const cutinSkill = document.getElementById('cutin-skill');
const cutinEffect = document.getElementById('cutin-effect');
const cutinQuote = document.getElementById('cutin-quote');
const cutinSeal = document.getElementById('cutin-seal');
const cutinHitstop = document.getElementById('cutin-hitstop');
const landscapeGate = document.getElementById('landscape-gate');
const btnEnterLandscape = document.getElementById('btn-enter-landscape');
const landscapeIosHint = document.getElementById('landscape-ios-hint');

let appState = {
  screen: 'title', // 'title' | 'map' | 'domestic' | 'battle'
  selectedFaction: 'wei',
  selectedCityId: null,
  selectedTile: null, // { r, c }
  game: null,
  isoRenderer: null,
  battleEngine: null,
  battleRenderer: null,
  battleContext: null,
  battleRaf: null,
  battleLastTs: 0,
  mapZoom: 1.0,
  mapPanX: 0,
  mapPanY: 0,
  pendingAiLogs: [],
  coldOpenActive: false,
  guideDismissed: false,
  firstSiegeTracked: false,
};

// ================= 存檔與名將殿堂 =================
function saveGame() {
  if (!appState.game || appState.coldOpenActive) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(appState.game));
  } catch {}
}

function loadSavedGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.cities || !parsed.playerFaction) return null;
    sanitizeGenerals(parsed);
    return parsed;
  } catch {
    return null;
  }
}

function getHallOfFame() {
  try {
    const raw = localStorage.getItem(HOF_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function recordHallOfFame(summary) {
  const list = getHallOfFame();
  list.unshift({ ...summary, date: new Date().toLocaleDateString('zh-TW') });
  if (list.length > 12) list.length = 12;
  try {
    localStorage.setItem(HOF_KEY, JSON.stringify(list));
  } catch {}
}

const ACH_STORAGE_KEY = 'inksteel_achievements_v1';

function getUnlockedAchievements() {
  try {
    const raw = JSON.parse(localStorage.getItem(ACH_STORAGE_KEY) || '{}');
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  } catch {
    return {};
  }
}

function saveUnlockedAchievements(map) {
  try { localStorage.setItem(ACH_STORAGE_KEY, JSON.stringify(map)); } catch {}
}

function showAchievementBanner(ach) {
  const existing = document.querySelector('.ach-live-banner');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = 'ach-live-banner';
  const title = getLang() === 'en' ? ach.nameEn : ach.name;
  const desc = getLang() === 'en' ? ach.descEn : ach.desc;
  el.innerHTML = `
    <span class="ach-live-icon">${icon(ach.icon || 'trophy', 18)}</span>
    <div>
      <div class="ach-live-kicker">${tPair('墨甲勳章解鎖', 'Medal Unlocked')}</div>
      <div class="ach-live-title">${title}</div>
      <div class="ach-live-desc">${desc}</div>
    </div>
  `;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3400);
  setTimeout(() => el.remove(), 3900);
}

function unlockAchievement(id, { silent = false } = {}) {
  if (appState.coldOpenActive) return false;
  const ach = ACHIEVEMENTS.find((a) => a.id === id);
  if (!ach) return false;
  const map = getUnlockedAchievements();
  if (map[id]) return false;
  map[id] = { unlockedAt: Date.now() };
  saveUnlockedAchievements(map);
  if (!silent) {
    SFX.win();
    showAchievementBanner(ach);
  }
  return true;
}

function evaluateAchievements(g, { silent = false } = {}) {
  if (!g || appState.coldOpenActive) return;
  const fac = g.playerFaction;
  const myCities = getFactionCities(g, fac);
  const myGens = getFactionGenerals(g, fac);
  const hof = getHallOfFame();
  const disc = getDiscoveredGenerals();

  if ((g.stats?.citiesCaptured || 0) >= 1) unlockAchievement('first_city', { silent });
  if (g.luoyangBossDropped) unlockAchievement('first_luoyang', { silent });
  if (myGens.some((gs) => !!gs.branchTalent)) unlockAchievement('first_branch', { silent });
  if ((g.warehouse || []).some((w) => ITEMS[w.itemId]?.tier === 'gold')) unlockAchievement('first_legendary', { silent });
  if (myCities.some((c) => hasSpecialBuildingBuilt(c))) unlockAchievement('first_wonder', { silent });
  if ((g.stats?.capitulations || 0) >= 1) unlockAchievement('first_capitulate', { silent });
  if (myGens.some((gs) => (gs.level || 1) >= 9)) unlockAchievement('first_lv9', { silent });
  if (myCities.some((c) => getCityAdjacencyPairs(c).length >= 3)) unlockAchievement('city_adj_3', { silent });
  if (myCities.length >= 6 || (g.stats?.maxCitiesOwned || 0) >= 6) unlockAchievement('grand_general', { silent });
  if (hof.some((r) => r.unified && !r.freeMode) || (g.gameOver && g.winnerFaction === fac && !g.freeMode)) {
    unlockAchievement('unification', { silent });
  }
  if (disc.length >= Object.keys(GENERALS).length) unlockAchievement('twelve_generals', { silent });
  if (hof.some((r) => r.unified && r.freeMode && r.freeModeModifiers?.loneCity) || (g.gameOver && g.winnerFaction === fac && g.freeMode && g.freeModeModifiers?.loneCity)) {
    unlockAchievement('lone_city_clear', { silent });
  }
}

function getTopUnlockedMedals(limit = 3) {
  const map = getUnlockedAchievements();
  return ACHIEVEMENTS
    .filter((a) => !!map[a.id])
    .sort((a, b) => (b.priority || 0) - (a.priority || 0))
    .slice(0, limit);
}

function isFreeModeUnlocked() {
  const map = getUnlockedAchievements();
  if (map.grand_general || map.unification) return true;
  if (getHallOfFame().some((r) => r.unified)) return true;
  try {
    const saved = loadSavedGame();
    if (saved && (saved.stats?.maxCitiesOwned >= 6 || getFactionCities(saved, saved.playerFaction).length >= 6)) return true;
  } catch {}
  return false;
}

function recordDiscoveredGenerals(ids = []) {
  try {
    const prev = JSON.parse(localStorage.getItem(DISCOVERED_GENS_KEY) || '[]');
    const merged = Array.from(new Set([...(Array.isArray(prev) ? prev : []), ...ids]));
    localStorage.setItem(DISCOVERED_GENS_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return ids;
  }
}

function getDiscoveredGenerals() {
  try {
    const raw = JSON.parse(localStorage.getItem(DISCOVERED_GENS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function tSeasonLabel(seasonNum) {
  if (getLang() !== 'en') return getSeasonLabel(seasonNum);
  const idx = getSeasonIdx(seasonNum);
  const yr = Math.floor((seasonNum - 1) / 4) + 1;
  const sName = tData('seasons', idx, 'name', SEASON_EFFECTS[idx]?.name || '');
  return `Yr.${yr} ${sName}`;
}

function tSeasonShort(seasonNum) {
  if (getLang() === 'en') return tSeasonLabel(seasonNum);
  return getSeasonLabel(seasonNum).replace(/[（(][^）)]*[）)]/g, '').trim();
}

function saveToSlot(slotKey) {
  if (!appState.game) return false;
  try {
    localStorage.setItem(slotKey, JSON.stringify(appState.game));
    return true;
  } catch {
    return false;
  }
}

function loadFromSlot(slotKey) {
  try {
    const raw = localStorage.getItem(slotKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.cities || !parsed.playerFaction) return null;
    sanitizeGenerals(parsed);
    return parsed;
  } catch {
    return null;
  }
}

// ================= Toast 與 Modal 工具 =================
function showToast(msg) {
  if (!toastLayer) return;
  while (toastLayer.children.length >= 2) {
    toastLayer.firstElementChild?.remove();
  }
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = msg;
  toastLayer.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

// v3.9.0-A: 武將立繪預載與 img.decode() 閘門（徹底消除開啟詳情視窗時的黑幀閃爍）
const decodedPortraitCache = new Map();
function preloadAndDecodePortrait(src, timeoutMs = 360) {
  if (!src || typeof Image === 'undefined') return Promise.resolve();
  if (decodedPortraitCache.has(src)) return decodedPortraitCache.get(src);
  const p = new Promise((resolve) => {
    let settled = false;
    const done = () => { if (!settled) { settled = true; resolve(); } };
    const timer = setTimeout(done, timeoutMs);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => { clearTimeout(timer); done(); });
      } else {
        clearTimeout(timer); done();
      }
    };
    img.onerror = () => { clearTimeout(timer); done(); };
    img.src = src;
  });
  decodedPortraitCache.set(src, p);
  return p;
}
for (const preloadSrc of ['./assets/generals/caocao.webp', './assets/generals/liubei.webp', './assets/generals/sunquan.webp']) {
  preloadAndDecodePortrait(preloadSrc, 1200);
}

function openModal(html, { closeOnBackdrop = true, wide = false } = {}) {
  modalBox.classList.toggle('modal-box-wide', Boolean(wide));
  modalBox.innerHTML = html;
  modalBackdrop.classList.remove('hidden');
  modalBackdrop.onclick = (e) => {
    if (closeOnBackdrop && e.target === modalBackdrop) closeModal();
  };
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
  modalBox.classList.remove('modal-box-wide');
  modalBox.innerHTML = '';
}

let isTransitioning = false;

function playInkTransition(badge, title, sub, durationMs = 1150) {
  seasonInkLayer.classList.remove('quick-wipe');
  seasonInkBadge.textContent = badge;
  seasonInkTitle.textContent = title;
  seasonInkSub.textContent = sub;
  seasonInkLayer.classList.remove('hidden');
  setTimeout(() => {
    seasonInkLayer.classList.add('hidden');
  }, durationMs);
}

function runInkTransition(badge, title, sub, onSwitch) {
  if (isTransitioning) return;
  isTransitioning = true;
  seasonInkLayer.classList.remove('quick-wipe');
  void seasonInkLayer.offsetWidth;
  seasonInkLayer.classList.add('quick-wipe');
  seasonInkBadge.textContent = badge || t('gameTitle');
  seasonInkTitle.textContent = title || '';
  seasonInkSub.textContent = sub || '';
  seasonInkLayer.classList.remove('hidden');

  setTimeout(() => {
    try { onSwitch(); } catch (err) { console.error('[墨甲三國] transition error:', err); }
  }, 165);

  setTimeout(() => {
    seasonInkLayer.classList.add('hidden');
    seasonInkLayer.classList.remove('quick-wipe');
    isTransitioning = false;
  }, 460);
}

function getAptClass(lv) {
  if (lv >= 5) return 'apt-splus';
  if (lv === 4) return 'apt-s';
  if (lv === 3) return 'apt-a';
  if (lv === 2) return 'apt-b';
  if (lv === 1) return 'apt-c';
  return 'apt-d';
}

function renderAptBadgesHtml(gm, withPct = false) {
  const apt = gm?.aptitude || { infantry: 0, cavalry: 0, archer: 0 };
  const rows = getLang() === 'en'
    ? [['INF ', apt.infantry ?? 0], ['CAV ', apt.cavalry ?? 0], ['ARC ', apt.archer ?? 0]]
    : [['步', apt.infantry ?? 0], ['騎', apt.cavalry ?? 0], ['弓', apt.archer ?? 0]];
  return rows.map(([lbl, lv]) => {
    const info = APTITUDE_LABELS[lv] || APTITUDE_LABELS[0];
    const pct = Math.round((info.bonus || 0) * 100);
    const pctStr = withPct ? ` (${pct >= 0 ? '+' : ''}${pct}%)` : '';
    return `<span class="apt-pill ${getAptClass(lv)}">${lbl}${info.grade}${pctStr}</span>`;
  }).join('');
}

function playUltCutin(general, effectDesc) {
  const gName = tData('generals', general.id, 'name', general.name);
  const uName = tData('generals', general.id, 'ultName', general.ultSkill?.name || tPair('無雙大絕', 'Ultimate'));
  const uDesc = effectDesc || tData('generals', general.id, 'ultDesc', general.ultSkill?.desc || '');
  const uQuote = tData('generals', general.id, 'ultQuote', general.ultSkill?.quote || '');
  const sealChar = (general.name || gName || '印').trim().slice(0, 1);

  if (cutinSeal) cutinSeal.textContent = sealChar;
  cutinName.textContent = tPair(`${gName}・墨甲主將`, `${gName} · Commander`);
  cutinSkill.textContent = uName;
  cutinEffect.textContent = uDesc;
  cutinQuote.textContent = uQuote ? (getLang() === 'en' ? `"${uQuote}"` : `「${uQuote}」`) : '';

  const showNow = () => {
    cutinLayer.classList.add('hidden');
    void cutinLayer.offsetWidth;
    cutinLayer.classList.remove('hidden');
    if (cutinHitstop) {
      cutinHitstop.style.animation = 'none';
      void cutinHitstop.offsetWidth;
      cutinHitstop.style.animation = '';
    }
    setTimeout(() => {
      cutinLayer.classList.add('hidden');
      if (cutinImgSlot) cutinImgSlot.innerHTML = '';
    }, 1380);
  };

  if (cutinImgSlot) {
    cutinImgSlot.innerHTML = '';
    const img = document.createElement('img');
    img.className = 'cutin-img';
    img.alt = gName;
    img.decoding = 'async';
    img.src = general.cardImg || './assets/generals/caocao.webp';
    cutinImgSlot.appendChild(img);
    if (typeof img.decode === 'function') {
      img.decode().then(showNow).catch(showNow);
    } else {
      showNow();
    }
  } else {
    showNow();
  }
}

// ================= 強制橫屏門檻與全螢幕控制 =================
function isIOSDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

async function requestFullscreenLandscape() {
  SFX.unlockAndPlay();
  try {
    const el = document.documentElement;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    }
    if (screen.orientation && screen.orientation.lock) {
      await screen.orientation.lock('landscape');
    }
  } catch {
    if (isIOSDevice()) {
      landscapeIosHint.classList.remove('hidden');
      showToast(tPair('請關閉直向鎖定並將手機橫拿', 'Turn off Portrait Lock and rotate your phone to landscape.'));
    } else {
      showToast(tPair('請將裝置旋轉為橫向以開始遊戲', 'Please rotate your device to landscape to play.'));
    }
  }
  setTimeout(updateLandscapeGate, 220);
}

function toggleFullscreen() {
  SFX.unlockAndPlay();
  if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    requestFullscreenLandscape();
  } else {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  }
}

function syncLandscapeGateText() {
  const badge = document.querySelector('.landscape-gate-badge');
  const title = document.querySelector('.landscape-gate-title');
  const desc = document.getElementById('landscape-gate-desc');
  if (badge) badge.textContent = t('landscapeBadge');
  if (title) title.textContent = t('landscapeTitle');
  if (desc) desc.textContent = t('landscapeDesc');
  if (btnEnterLandscape) btnEnterLandscape.textContent = t('landscapeBtn');
  if (landscapeIosHint) landscapeIosHint.textContent = t('landscapeIos');
}

function updateLandscapeGate() {
  syncLandscapeGateText();
  const isPortrait = window.innerHeight > window.innerWidth;
  if (isPortrait) {
    landscapeGate.classList.remove('hidden');
    if (isIOSDevice()) landscapeIosHint.classList.remove('hidden');
    if (appState.battleEngine && !appState.battleEngine.finished) {
      appState.battleEngine.paused = true;
    }
  } else {
    landscapeGate.classList.add('hidden');
    if (appState.battleEngine && !appState.battleEngine.finished && modalBackdrop.classList.contains('hidden')) {
      appState.battleEngine.paused = false;
    }
  }
}

btnEnterLandscape.addEventListener('click', requestFullscreenLandscape);
window.addEventListener('resize', updateLandscapeGate);
window.addEventListener('orientationchange', () => setTimeout(updateLandscapeGate, 180));
window.addEventListener('pointerdown', () => SFX.unlockAndPlay(), { once: false, passive: true });

// ================= 畫面清理 =================
function cleanupActiveViews() {
  cancelActiveSeasonTransition();
  if (appState.isoRenderer) {
    appState.isoRenderer.stop();
    appState.isoRenderer = null;
  }
  if (appState.battleRaf) {
    cancelAnimationFrame(appState.battleRaf);
    appState.battleRaf = null;
  }
}

// ================= 1. 標題頁（橫屏雙欄） =================
function renderTitleScreen() {
  checkForAppUpdate(false);
  cleanupActiveViews();
  appState.screen = 'title';
  appState.coldOpenActive = false;
  SFX.setBgm('domestic');

  const facKey = appState.selectedFaction || 'wei';
  const fac = FACTIONS[facKey];
  const leader = GENERALS[fac.monarchId];
  const saved = loadSavedGame();
  const hof = getHallOfFame();
  const freeUnlocked = isFreeModeUnlocked();

  const factionCardsHtml = ['wei', 'shu', 'wu'].map((k) => {
    const f = FACTIONS[k];
    const g = GENERALS[f.monarchId];
    return `
      <div class="faction-card ${k === facKey ? 'selected' : ''}" data-fac="${k}">
        <img class="faction-card-img" src="${g.cardImg}" alt="${g.name}" />
        <div class="faction-card-meta">
          <div class="faction-card-name" style="color:${f.color}">${tData('factions', k, 'name', f.name)}</div>
          <div class="faction-card-leader">${tData('generals', g.id, 'name', g.name)} ${t('leadBy')}</div>
          <div class="faction-diff-tag diff-${f.difficultyTier || 'normal'}">${getLang() === 'en' ? (f.difficultyBadgeEn || '').split('|')[0].trim() : (f.difficultyBadge || '').split('｜')[0]}</div>
        </div>
      </div>
    `;
  }).join('');

  screenRoot.innerHTML = `
    <section class="title-screen">
      <div class="title-left">
        <div class="title-topbar">
          <span class="pill pill-gold">${icon('flag', 13)} Kintovale Studio｜${GAME_VERSION}</span>
          <div class="top-hud-group">
            ${QA_DEBUG_MODE ? `<button id="btn-title-qa" class="btn-qa-trigger" type="button">QA 測試</button>` : ''}
            <button id="btn-title-settings" class="btn-ghost" style="padding:4px 9px;font-size:11.5px;">${t('settings')}</button>
            <button id="btn-title-fs" class="btn-icon" title="${t('fullscreen')}">${icon('expand', 15)}</button>
            <button id="btn-title-mute" class="btn-icon" title="${t('audio')}">${icon(SFX.muted ? 'volumeX' : 'volume2', 15)}</button>
          </div>
        </div>
        <div class="title-hero">
          <h1 class="title-logo">${t('gameTitle')}</h1>
          <span class="title-sub">${t('subtitle')}</span>
        </div>
        <div class="faction-cards">${factionCardsHtml}</div>
      </div>

      <div class="title-right">
        <div>
          <div class="faction-detail-head">
            <div class="faction-detail-title">${tData('factions', facKey, 'name', fac.name)}・${tData('generals', leader.id, 'name', leader.name)}</div>
            <span class="pill">${t('startingCity')} ${tData('cities', fac.capitalId, 'name', CITIES.find((c) => c.id === fac.capitalId)?.name || '')}</span>
          </div>
          <div class="faction-detail-list" style="margin-top:8px;">
            <div class="faction-detail-row"><strong>${tPair('難度定位：', 'Difficulty: ')}</strong><span class="diff-inline diff-${fac.difficultyTier || 'normal'}">${getLang() === 'en' ? (fac.difficultyBadgeEn || '') : (fac.difficultyBadge || '')}</span></div>
            <div class="faction-detail-row"><strong>${t('factionTrait')}</strong>${tData('factions', facKey, 'desc', fac.desc)}</div>
            <div class="faction-detail-row"><strong>${t('leaderDomestic')}</strong>${tData('generals', leader.id, 'govDesc', leader.govDesc || leader.passive?.desc || '')}</div>
            <div class="faction-detail-row"><strong>${t('autoSkillLabel')}</strong>${tData('generals', leader.id, 'autoName', leader.autoSkill?.name || '')} — ${tData('generals', leader.id, 'autoDesc', leader.autoSkill?.desc || '')}</div>
            <div class="faction-detail-row"><strong>${t('ultSkillLabel')}</strong>${tData('generals', leader.id, 'ultName', leader.ultSkill?.name || '')} — ${tData('generals', leader.id, 'ultDesc', leader.ultSkill?.desc || '')}</div>
          </div>
        </div>

        <div class="title-actions">
          ${saved ? `
            <div class="title-actions-row">
              <button id="btn-continue" class="btn-primary" style="padding:9px 8px;">${icon('play', 14)} ${tPair('繼續舊檔', 'Continue')}</button>
              <button id="btn-start-new" class="btn-ghost" style="padding:9px 8px; border-color:var(--gold-bright); color:var(--gold-soft);">
                ${icon('swords', 14)} ${tData('factions', facKey, 'name', fac.name)} · ${t('startNew')}
              </button>
            </div>
          ` : `
            <button id="btn-start-new" class="btn-primary" style="width:100%; padding:10px;">
              ${icon('swords', 15)} ${tData('factions', facKey, 'name', fac.name)} · ${t('startNew')}
            </button>
          `}
          <div class="title-actions-row-3">
            <button id="btn-start-free" class="btn-ghost" style="${freeUnlocked ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : 'opacity:0.62;border-style:dashed;'}">${icon(freeUnlocked ? 'crown' : 'lock', 12)} ${freeUnlocked ? tPair('自由模式', 'Free Mode') : t('freeModeSoon')}</button>
            <button id="btn-hof" class="btn-ghost">${icon('crown', 12)} ${t('hallOfFame')} (${hof.length})</button>
            <button id="btn-replay-coldopen" class="btn-ghost">${icon('flame', 12)} ${saved ? t('replayColdOpen') : t('coldOpenTutorial')}</button>
          </div>
          <div class="title-footer-links">
            <button id="btn-title-privacy" class="title-text-link">${t('privacyPolicy')}</button>
          </div>
        </div>
      </div>
    </section>
  `;

  screenRoot.querySelectorAll('.faction-card').forEach((card) => {
    card.addEventListener('click', () => {
      SFX.click();
      appState.selectedFaction = card.dataset.fac;
      renderTitleScreen();
    });
  });

  document.getElementById('btn-title-qa')?.addEventListener('click', () => { SFX.click(); openQaEventPanel(); });
  document.getElementById('btn-title-settings')?.addEventListener('click', () => { SFX.click(); openSettingsModal(); });
  document.getElementById('btn-title-fs')?.addEventListener('click', toggleFullscreen);
  document.getElementById('btn-title-mute')?.addEventListener('click', () => {
    SFX.toggleMute();
    renderTitleScreen();
  });

  document.getElementById('btn-start-new')?.addEventListener('click', () => {
    SFX.unlockAndPlay();
    SFX.click();
    appState.game = createNewGame(facKey, { freeMode: false });
    appState.selectedCityId = FACTIONS[facKey].capitalId;
    appState.mapZoom = 1.0;
    appState.mapPanX = 0;
    appState.mapPanY = 0;
    saveGame();
    runInkTransition(tData('factions', facKey, 'name', FACTIONS[facKey].name), tSeasonLabel(1), tPair('春耕播種・蓄糧起兵', 'Spring Planting · March to Unify'), () => renderWorldMap());
  });

  document.getElementById('btn-start-free')?.addEventListener('click', () => {
    SFX.click();
    if (!isFreeModeUnlocked()) {
      showToast(t('freeModeLockToast'));
      return;
    }
    openFreeModeSetupModal();
  });

  document.getElementById('btn-title-privacy')?.addEventListener('click', () => {
    SFX.click();
    openPrivacyModal();
  });

  document.getElementById('btn-continue')?.addEventListener('click', () => {
    SFX.unlockAndPlay();
    SFX.click();
    if (!saved) return;
    appState.game = saved;
    evaluateAchievements(saved, { silent: true });
    const myCities = getFactionCities(saved, saved.playerFaction);
    appState.selectedCityId = myCities[0]?.id || 'xuchang';
    runInkTransition(tPair('重返沙盤', 'Return to Map'), tSeasonLabel(saved.season), tPair('繼續未竟霸業', 'Continue Your Campaign'), () => renderWorldMap());
  });

  document.getElementById('btn-replay-coldopen')?.addEventListener('click', () => {
    SFX.unlockAndPlay();
    startColdOpen();
  });

  document.getElementById('btn-hof')?.addEventListener('click', () => {
    SFX.click();
    openHallOfFameHistoryModal();
  });
}

function openHallOfFameHistoryModal(initialTab = 'records') {
  let activeTab = initialTab;
  function renderHof() {
    const hof = getHallOfFame();
    const unlockedMap = getUnlockedAchievements();
    const unlockedCount = ACHIEVEMENTS.filter((a) => !!unlockedMap[a.id]).length;

    const recordsHtml = hof.length === 0
      ? `<p style="color:var(--ink-muted); padding:14px 0; text-align:center;">${t('hofEmpty')}</p>`
      : hof.map((r, i) => `
        <div class="sidebar-card" style="margin-bottom:6px;">
          <div class="sidebar-kv">
            <strong>#${i + 1} ${tData('factions', r.faction, 'name', r.factionName)} (${r.chronicle})</strong>
            <span class="pill pill-gold">${tPair(`勝率 ${r.winRate}%｜名將 ${r.generalsCount} 人`, `Win ${r.winRate}% | ${r.generalsCount} Generals`)}</span>
          </div>
          <div style="font-size:11px;color:var(--ink-muted);">${tPair(`歷經 ${r.seasons} 季｜勝場 ${r.battlesWon}｜最高城池繁榮度 ${r.maxCityProsperity}`, `${r.seasons} Seasons | ${r.battlesWon} Wins | Max Prosperity ${r.maxCityProsperity}`)}｜${r.date || ''}</div>
          ${Array.isArray(r.earnedSeals) && r.earnedSeals.length ? `<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">${r.earnedSeals.map((sid) => {
            const m = FREE_MODE_MODIFIERS.find((x) => x.id === sid);
            const sNm = m ? tData('modifiers', m.id, 'sealName', m.sealName) : sid;
            return `<span class="pill pill-gold" style="font-size:10px;">${icon('crown', 10)} ${sNm}</span>`;
          }).join('')}</div>` : ''}
        </div>
      `).join('');

    const medalsHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span style="font-size:12px;color:var(--ink-muted);">${tPair('榮譽紀錄（無跨局數值加成）', 'Honor Medals (No cross-run stat buffs)')}</span>
        <span class="pill pill-gold">${unlockedCount} / ${ACHIEVEMENTS.length}</span>
      </div>
      <div class="medal-grid">
        ${ACHIEVEMENTS.map((a) => {
          const unlocked = !!unlockedMap[a.id];
          const aName = getLang() === 'en' ? a.nameEn : a.name;
          const aDesc = getLang() === 'en' ? a.descEn : a.desc;
          return `
            <div class="medal-card ${unlocked ? 'unlocked' : 'locked'}">
              <div class="medal-icon">${icon(unlocked ? (a.icon || 'trophy') : 'lock', 16)}</div>
              <div style="min-width:0;flex:1;">
                <div class="medal-name">${aName}</div>
                <div class="medal-desc">${aDesc}</div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('crown', 16)} ${t('hofTitle')}</div>
        <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
      </div>
      <div class="hof-tabs">
        <button class="hof-tab-btn ${activeTab === 'records' ? 'active' : ''}" data-hof-tab="records">${t('hofTabRecords')}</button>
        <button class="hof-tab-btn ${activeTab === 'medals' ? 'active' : ''}" data-hof-tab="medals">${t('hofTabMedals')} (${unlockedCount}/${ACHIEVEMENTS.length})</button>
      </div>
      <div style="max-height:56dvh;overflow-y:auto;">
        ${activeTab === 'records' ? recordsHtml : medalsHtml}
      </div>
    `, { wide: activeTab === 'medals' });

    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    modalBox.querySelectorAll('[data-hof-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        SFX.click();
        activeTab = btn.dataset.hofTab;
        renderHof();
      });
    });
  }
  renderHof();
}

// ================= 2. 虎牢關 30 秒試玩前導戰 =================
function startColdOpen() {
  appState.coldOpenActive = true;
  const demoState = createNewGame('wei', { freeMode: false });
  demoState.generals.lubu.owner = 'wei';
  demoState.generals.lubu.level = 5;
  demoState.generals.zhaoyun.owner = 'wei';
  demoState.generals.zhaoyun.level = 3;
  demoState.generals.caocao.owner = 'wei';
  demoState.generals.caocao.level = 3;

  const config = {
    isColdOpen: true,
    mode: 'attack',
    originCityId: 'xuchang',
    targetCityId: 'luoyang',
    targetCityName: tPair('虎牢關', 'Hulao Pass'),
    enemyFaction: 'neutral',
    playerFormation: 'wedge',
    enemyFormation: 'square',
    playerSquads: [
      { generalId: 'lubu', unitType: 'tiger_cavalry', troops: 280, slot: { row: 1, col: 2 } },
      { generalId: 'zhaoyun', unitType: 'cavalry', troops: 220, slot: { row: 0, col: 1 } },
      { generalId: 'caocao', unitType: 'infantry', troops: 220, slot: { row: 2, col: 1 } },
    ],
    enemySquads: [
      { generalId: 'npc_deputy_1', unitType: 'infantry', troops: 140, slot: { row: 1, col: 0 } },
      { generalId: 'npc_deputy_2', unitType: 'archer', troops: 120, slot: { row: 0, col: 1 } },
      { generalId: 'npc_deputy_3', unitType: 'infantry', troops: 140, slot: { row: 2, col: 0 } },
    ],
  };

  launchBattle(demoState, config, { isColdOpen: true });
}

function finishColdOpen(skipped = false) {
  Platform.trackEvent(skipped ? 'ColdOpen_Skip' : 'ColdOpen_Complete');
  try { localStorage.setItem(COLD_OPEN_KEY, '1'); } catch {}
  appState.coldOpenActive = false;
  runInkTransition(tPair('虎牢關破', 'Hulao Pass Fallen'), t('gameTitle'), tPair('群雄割據・請選擇起家勢力', 'Choose Your Starting Faction'), () => renderTitleScreen());
}

// ================= 共用頂部 HUD =================
function renderTopHudHtml(extraLeftHtml = '', domesticCity = null) {
  const g = appState.game;
  const fac = g.playerFaction;
  const tr = g.treasuries[fac];
  const myCities = getFactionCities(g, fac);
  const { upkeepFood } = computeFactionTotalUpkeep(g, fac);
  const rankMeta = RANK_TIERS[g.rankTier || 0] || RANK_TIERS[0];

  return `
    <header class="top-hud">
      <div class="top-hud-group">
        ${extraLeftHtml}
        <span class="pill pill-gold">${tSeasonShort(g.season)}</span>
        <span class="pill">${icon('castle', 13)} ${myCities.length}/12</span>
        <span class="pill">${icon('coins', 13)} ${tr.gold}</span>
        <span class="pill ${g.starving ? 'pill-danger' : ''}">${icon('wheat', 13)} ${tr.food} <small style="opacity:0.75;">(-${upkeepFood}${t('perSeasonShort')})</small></span>
        ${domesticCity
          ? `<span class="pill pill-gold">${icon('zap', 13)} AP ${domesticCity.ap}/${domesticCity.maxAp || 3}</span>`
          : `<span class="pill pill-gold">${icon('swords', 13)} ${tData('ranks', rankMeta.tier, 'title', rankMeta.title)}｜${t('ordersLabel')} ${g.orders}/${g.maxOrders}</span>`}
      </div>
      <div class="top-hud-group">
        <div class="affairs-drawer-wrap">
          <button id="hud-affairs-btn" class="btn-ghost affairs-drawer-btn">
            ${icon('scroll', 13)} ${t('affairsDrawer')} ▾
            ${(g.market?.hasNewStock || (g.pendingBranchChoices && g.pendingBranchChoices.length > 0)) ? '<span class="red-dot"></span>' : ''}
          </button>
          <div id="hud-affairs-menu" class="affairs-drawer-menu hidden">
            <button id="hud-roster" class="affairs-drawer-item">
              <span>${icon('users', 13)} ${t('roster')}</span>
              ${(g.pendingBranchChoices && g.pendingBranchChoices.length > 0) ? '<span class="affairs-item-dot"></span>' : ''}
            </button>
            <button id="hud-logs" class="affairs-drawer-item">
              <span>${icon('scroll', 13)} ${t('logs')}</span>
            </button>
            <button id="hud-market" class="affairs-drawer-item ${isMarketUnlocked(g) ? '' : 'locked'}">
              <span>${icon('coins', 13)} ${t('marketBtn')}${isMarketUnlocked(g) ? '' : ` ${icon('lock', 11)}`}</span>
              ${(isMarketUnlocked(g) && g.market?.hasNewStock) ? '<span class="affairs-item-dot"></span>' : ''}
            </button>
            <button id="hud-warehouse" class="affairs-drawer-item">
              <span>${icon('castle', 13)} ${t('warehouseBtn')} (${(g.warehouse || []).reduce((s, w) => s + (w.qty || 1), 0)})</span>
            </button>
          </div>
        </div>
        ${QA_DEBUG_MODE ? `<button id="hud-qa" class="btn-qa-trigger" type="button">QA</button>` : ''}
        <button id="hud-settings" class="btn-ghost">${t('settings')}</button>
        <button id="hud-home" class="btn-icon" title="${t('home')}">${icon('home', 14)}</button>
      </div>
    </header>
  `;
}

if (!window.__affairsOutsideClickBound) {
  window.__affairsOutsideClickBound = true;
  document.addEventListener('click', (e) => {
    const m = document.getElementById('hud-affairs-menu');
    const b = document.getElementById('hud-affairs-btn');
    if (m && !m.classList.contains('hidden') && !m.contains(e.target) && !(b && b.contains(e.target))) {
      m.classList.add('hidden');
    }
  });
}

function bindTopHudEvents() {
  const drawerBtn = document.getElementById('hud-affairs-btn');
  const drawerMenu = document.getElementById('hud-affairs-menu');
  const closeDrawer = () => drawerMenu?.classList.add('hidden');
  drawerBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    SFX.click();
    drawerMenu?.classList.toggle('hidden');
  });
  document.getElementById('hud-roster')?.addEventListener('click', () => { closeDrawer(); SFX.click(); openRosterModal(); });
  document.getElementById('hud-logs')?.addEventListener('click', () => { closeDrawer(); SFX.click(); openLogsModal(); });
  document.getElementById('hud-market')?.addEventListener('click', () => {
    closeDrawer();
    SFX.click();
    if (!isMarketUnlocked(appState.game)) {
      showToast(t('marketLocked'));
      return;
    }
    openMarketModal();
  });
  document.getElementById('hud-warehouse')?.addEventListener('click', () => { closeDrawer(); SFX.click(); openWarehouseModal(); });
  document.getElementById('hud-qa')?.addEventListener('click', () => { closeDrawer(); SFX.click(); openQaEventPanel(); });
  document.getElementById('hud-settings')?.addEventListener('click', () => { closeDrawer(); SFX.click(); openSettingsModal(); });
  document.getElementById('hud-home')?.addEventListener('click', () => {
    closeDrawer();
    SFX.click();
    saveGame();
    runInkTransition(t('gameTitle'), t('returnTitle'), tPair('進度已自動保存', 'Progress Auto-Saved'), () => renderTitleScreen());
  });
}

// ================= 3. 大地圖頁（70% 可縮放沙盤 / 30% 右側軍情欄） =================
function renderWorldMap() {
  cleanupActiveViews();
  appState.screen = 'map';
  SFX.setBgm('domestic');

  const g = appState.game;
  const fac = g.playerFaction;
  const seasonEff = getSeasonEffect(g.season);
  if (!appState.selectedCityId || !g.cities[appState.selectedCityId]) {
    appState.selectedCityId = getFactionCities(g, fac)[0]?.id || 'xuchang';
  }
  const selCity = g.cities[appState.selectedCityId];
  const isMine = selCity.owner === fac;
  const attackableMap = getAttackableTargets(g);
  const attackableSet = new Set(attackableMap.keys());

  // 繪製雙層微彎水墨官道 SVG（貝茲曲線貼合地形，僅高亮當前選中城池路線）
  const drawnPairs = new Set();
  const roadLines = [];
  const activeRoadLines = [];
  for (const cMeta of CITIES) {
    for (const nbId of cMeta.neighbors) {
      const pairKey = [cMeta.id, nbId].sort().join('--');
      if (drawnPairs.has(pairKey)) continue;
      drawnPairs.add(pairKey);
      const nb = CITIES.find((x) => x.id === nbId);
      if (!nb) continue;
      const x1 = cMeta.x * 100;
      const y1 = cMeta.y * 100;
      const x2 = nb.x * 100;
      const y2 = nb.y * 100;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const isSea = (cMeta.seaLinks && cMeta.seaLinks.includes(nb.id)) || (nb.seaLinks && nb.seaLinks.includes(cMeta.id));
      const curveFactor = isSea ? 0.24 : 0.10;
      const cx = (mx - dy * curveFactor).toFixed(2);
      const cy = (my + dx * curveFactor).toFixed(2);
      const dPath = `M ${x1.toFixed(2)} ${y1.toFixed(2)} Q ${cx} ${cy} ${x2.toFixed(2)} ${y2.toFixed(2)}`;

      const highlight = (cMeta.id === selCity.id || nb.id === selCity.id);
      const cA = g.cities[cMeta.id];
      const cB = g.cities[nb.id];
      const isAttackRoad = highlight && (cA.owner !== cB.owner) && (cA.owner === fac || cB.owner === fac);

      if (highlight) {
        // 讓出征／水路箭頭朝向目標城池（從選中城出發）
        const fromSel = (cMeta.id === selCity.id);
        const sx = fromSel ? x1 : x2;
        const sy = fromSel ? y1 : y2;
        const ex = fromSel ? x2 : x1;
        const ey = fromSel ? y2 : y1;
        const directedPath = `M ${sx.toFixed(2)} ${sy.toFixed(2)} Q ${cx} ${cy} ${ex.toFixed(2)} ${ey.toFixed(2)}`;
        const activeColor = isAttackRoad ? '#9e2a2b' : (isSea ? '#274469' : '#b27f2a');
        const markerId = isAttackRoad ? 'url(#brush-arrow-atk)' : (isSea ? 'url(#brush-arrow-sea)' : 'url(#brush-arrow-land)');
        activeRoadLines.push(`
          <path class="road-brush-bleed" d="${directedPath}" fill="none"
            stroke="${activeColor}" filter="url(#ink-road-filter)"
            stroke-width="${isAttackRoad ? '1.45' : '1.25'}" />
          <path class="road-brush-core road-flow-active" d="${directedPath}" fill="none"
            stroke="${activeColor}" filter="url(#ink-road-filter)"
            stroke-width="${isAttackRoad ? '0.78' : '0.68'}"
            ${isSea ? 'stroke-dasharray="2.6 0.9"' : ''}
            marker-end="${markerId}" />
        `);
      } else {
        roadLines.push(`
          <path d="${dPath}" fill="none"
            stroke="${isSea ? 'rgba(39, 68, 105, 0.44)' : 'rgba(56, 38, 24, 0.42)'}"
            filter="url(#ink-road-filter)"
            stroke-width="0.46" ${isSea ? 'stroke-dasharray="2.1 1.1"' : ''} stroke-linecap="round" />
        `);
      }
    }
  }

  // v3.9.0：在途調兵手繪鎏金筆觸路線與箭頭（→500｜下季達）
  const transitBadgesHtml = [];
  for (const tr of (g.inTransitTroops || [])) {
    if (tr.faction !== fac) continue;
    const fromMeta = CITIES.find((x) => x.id === tr.fromCityId);
    const toMeta = CITIES.find((x) => x.id === tr.toCityId);
    if (!fromMeta || !toMeta) continue;
    const x1 = fromMeta.x * 100;
    const y1 = fromMeta.y * 100;
    const x2 = toMeta.x * 100;
    const y2 = toMeta.y * 100;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const tdx = x2 - x1;
    const tdy = y2 - y1;
    const tcx = (mx - tdy * 0.08).toFixed(2);
    const tcy = (my + tdx * 0.08).toFixed(2);
    const tPath = `M ${x1.toFixed(2)} ${y1.toFixed(2)} Q ${tcx} ${tcy} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
    activeRoadLines.push(`
      <path class="road-brush-bleed" d="${tPath}" fill="none"
        stroke="#c4932f" filter="url(#ink-road-filter)" stroke-width="1.32" />
      <path class="road-brush-core road-flow-active" d="${tPath}" fill="none"
        stroke="#c4932f" filter="url(#ink-road-filter)" stroke-width="0.72"
        marker-end="url(#brush-arrow-transit)" />
    `);
    transitBadgesHtml.push(`
      <div class="transit-badge" data-recall-transit="${tr.id}" title="${tPair('點擊 0 AP 撤回', 'Click for 0 AP recall')}"
           style="left:${mx.toFixed(2)}%; top:${my.toFixed(2)}%;">
        →${tr.amount}｜${tPair('下季達', 'Next')}
      </div>
    `);
  }

  // 12 名城 2.5D 微型水墨城池物件＋勢力戰旗＋極簡銘牌
  const pinsHtml = CITIES.map((cMeta) => {
    const c = g.cities[cMeta.id];
    const ownerColor = getFactionMeta(g, c.owner)?.color || '#64748b';
    const isSel = c.id === selCity.id;
    const isAtk = attackableSet.has(c.id);
    const isBoss = c.id === 'luoyang';
    const isCoalition = !!c.isFinalCoalition && c.owner !== fac;
    const isCap = c.id === getFactionMeta(g, c.owner)?.capitalId;
    const spriteSrc = isBoss
      ? './assets/map/city-imperial.webp'
      : c.level >= 3
        ? './assets/map/city-lv3.webp'
        : './assets/map/city-lv1.webp';
    const sealSrc = c.owner === 'neutral'
      ? ''
      : (c.owner === fac
        ? './assets/map/seal-player.webp'
        : (c.owner === 'wei'
          ? './assets/map/seal-wei.webp'
          : (c.owner === 'shu' ? './assets/map/seal-shu.webp' : './assets/map/seal-wu.webp')));
    const LABEL_POS_MAP = {
      ye: 'top',
      guandu: 'right',
      xuchang: 'right',
      luoyang: 'top',
      changan: 'left',
      hanzhong: 'left',
      chengdu: 'left',
      zitong: 'bottom',
      xiangyang: 'bottom',
      chibi: 'bottom',
      jianye: 'right',
      kuaiji: 'bottom',
    };
    const lpos = LABEL_POS_MAP[c.id] || 'bottom';
    return `
      <div class="city-pin label-${lpos} ${isSel ? 'selected' : ''} ${isAtk ? 'attackable' : ''} ${isCoalition ? 'coalition-core' : ''} ${isCap ? 'is-capital' : ''} ${isBoss ? 'is-boss' : ''}"
           data-city="${c.id}" style="left:${(cMeta.x * 100).toFixed(2)}%; top:${(cMeta.y * 100).toFixed(2)}%;">
        <div class="city-pin-model">
          <span class="city-pin-aura" style="background:radial-gradient(ellipse at center, ${ownerColor} 0%, rgba(0,0,0,0) 72%);"></span>
          ${isCoalition ? `<div class="coalition-banner">${tPair('決戰', 'FINAL')}</div><div class="coalition-ring-outer"></div><div class="coalition-ring-inner"></div><div class="coalition-embers"><span></span><span></span><span></span></div>` : ''}
          ${(isAtk && !isCoalition) ? `<img class="city-target-flag" src="./assets/map/pin-target-flag.webp" alt="${tPair('可出兵攻打', 'Attackable')}" title="${tPair('可出兵攻打', 'Attackable')}" />` : ''}
          <img class="city-pin-sprite" src="${spriteSrc}" alt="${c.name}" />
        </div>
        <div class="city-pin-tag ${sealSrc ? 'has-seal' : ''}">${sealSrc ? `<img class="city-seal-img" src="${sealSrc}" alt="" />` : ''}<span class="city-pin-label">${tData('cities', c.id, 'name', c.name)}</span></div>
      </div>
    `;
  }).join('');

  // 右側城池情報
  const out = computeCityOutputs(g, selCity);
  const cap = getCityTroopCap(selCity);
  const maxFort = getCityMaxFortHp(g, selCity);
  const stationed = getCityStationedGenerals(g, selCity.id);
  const canAttackFromHere = isMine && selCity.neighbors.some((nid) => g.cities[nid].owner !== fac);
  const canAttackSelected = !isMine && attackableSet.has(selCity.id);
  const spec = SPECIAL_BUILDINGS[selCity.id];

  screenRoot.innerHTML = `
    ${renderTopHudHtml()}
    <div class="map-layout">
      <div id="map-viewport" class="map-viewport">
        <div class="map-season-badge">
          <strong>${tData('seasons', getSeasonIdx(g.season), 'name', seasonEff.name)}・${tData('seasons', getSeasonIdx(g.season), 'role', seasonEff.role)}: </strong>${tData('seasons', getSeasonIdx(g.season), 'shortDesc', seasonEff.shortDesc)}
        </div>
        ${(g.season <= 2 && !appState.guideDismissed) ? `
          <div class="map-guide-banner" id="map-guide-banner">
            <span>${g.season === 1 ? t('guideTurn1') : t('guideTurn2')}</span>
            <button id="btn-dismiss-guide" class="btn-ghost" style="padding:2px 8px;font-size:11px;flex-shrink:0;">${t('dismissGuide')}</button>
          </div>
        ` : ''}
        <div id="map-stage" class="map-stage">
          <div class="map-canvas-box">
            <div class="map-inner">
              <img class="map-bg-img" src="./assets/world-map.webp" alt="墨甲三國大地圖" />
              <svg class="map-roads-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                <defs>
                  <filter id="ink-road-filter" x="-10%" y="-10%" width="120%" height="120%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.18" numOctaves="2" result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale="0.48" xChannelSelector="R" yChannelSelector="G" />
                  </filter>
                  <marker id="brush-arrow-atk" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse">
                    <path d="M 1 2 Q 5 4.2 9.2 5 Q 5 5.8 1 8 Q 3.2 5 1 2 Z" fill="#9e2a2b" />
                  </marker>
                  <marker id="brush-arrow-sea" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.0" markerHeight="4.0" orient="auto-start-reverse">
                    <path d="M 1 2.2 Q 5 4.3 9 5 Q 5 5.7 1 7.8 Q 3.2 5 1 2.2 Z" fill="#274469" />
                  </marker>
                  <marker id="brush-arrow-land" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="3.8" markerHeight="3.8" orient="auto-start-reverse">
                    <path d="M 1 2.2 Q 5 4.3 9 5 Q 5 5.7 1 7.8 Q 3.2 5 1 2.2 Z" fill="#b27f2a" />
                  </marker>
                  <marker id="brush-arrow-transit" viewBox="0 0 10 10" refX="7.5" refY="5" markerWidth="4.0" markerHeight="4.0" orient="auto-start-reverse">
                    <path d="M 1 2 Q 5 4.2 9.2 5 Q 5 5.8 1 8 Q 3.2 5 1 2 Z" fill="#c4932f" />
                  </marker>
                </defs>
                ${roadLines.join('')}
                ${activeRoadLines.join('')}
              </svg>
              ${pinsHtml}
              ${transitBadgesHtml.join('')}
            </div>
          </div>
        </div>
        <div class="map-zoom-bar">
          <button id="btn-zoom-in" class="btn-ghost">＋</button>
          <button id="btn-zoom-out" class="btn-ghost">－</button>
          <button id="btn-zoom-reset" class="btn-ghost">${t('resetView')}</button>
        </div>
      </div>

      <aside class="map-sidebar">
        <div class="sidebar-top-fixed">
          <div class="sidebar-city-head">
            <div class="sidebar-city-name">${tData('cities', selCity.id, 'name', selCity.name)} <span class="sidebar-city-seal seal-fac-${selCity.owner}">Lv.${selCity.level}・${selCity.owner === 'neutral' ? t('neutral') : getFactionName(g, selCity.owner)}</span></div>
            <button id="btn-end-season" class="btn-ghost btn-end-season-top">${icon('fastForward', 13)} ${t('endSeason')}</button>
          </div>

          <div class="sidebar-actions">
            ${isMine ? `
              <button id="btn-enter-domestic" class="btn-primary">${icon('castle', 14)} ${t('enterDomestic')}</button>
              <button id="btn-transfer" class="btn-ghost">${icon('repeat', 14)} ${t('transferAssign')}</button>
              <button id="btn-attack" class="btn-danger ${!canAttackFromHere ? 'btn-soft-disabled' : ''}" style="grid-column:1/-1;">${icon('swords', 14)} ${t('attackFromHere')}</button>
            ` : (() => {
              const capInfo = getCapitulationInfo(g, selCity.id);
              if (capInfo.eligible) {
                return `
                  <button id="btn-attack" class="btn-danger ${!canAttackSelected ? 'btn-soft-disabled' : ''}">${icon('swords', 14)} ${t('attackThisCity')}</button>
                  <button id="btn-capitulate" class="btn-ghost" style="border-color:#fde047;color:#fde047;">${icon('scroll', 13)} ${t('capitulateBtn')} (${capInfo.rate}%)</button>
                `;
              }
              return `<button id="btn-attack" class="btn-danger ${!canAttackSelected ? 'btn-soft-disabled' : ''}" style="grid-column:1/-1;">${icon('swords', 14)} ${t('attackThisCity')}</button>`;
            })()}
          </div>
        </div>

        <div class="sidebar-scroll-body">
          ${(() => {
            const depInfo = getCityDeployableTroops(selCity);
            const tTiles = selCity.terrainTiles || [];
            const tSummary = tTiles.length > 0 ? tTiles[0] : null;
            return `
              <div style="display:flex; flex-wrap:wrap; gap:4px;">
                ${tSummary ? `<span class="pill pill-gold">${getLang() === 'en' ? tSummary.nameEn : tSummary.name} +${Math.round(tSummary.bonus * 100)}%</span>` : ''}
                ${isMine && depInfo.overflow > 0 ? `<span class="pill pill-danger overflow-warn-pill">${tPair(`溢兵 ${depInfo.overflow} 不可出戰`, `Overflow ${depInfo.overflow} Locked`)}</span>` : ''}
                ${isMine && selCity.wounded > 0 ? `<span class="pill pill-danger">${t('woundedDefOnly')} ${selCity.wounded}${t('defOnlyTag')}</span>` : ''}
              </div>
              ${tSummary ? `<div style="font-size:11px; color:var(--ink-muted);">${tPair(`特殊地塊單格加成（已解鎖 ${tTiles.length} 格，建築於該格生效）`, `Special Tile Bonus (${tTiles.length} unlocked, applies to tile building only)`)}</div>` : ''}
            `;
          })()}

          ${isMine ? `
            <div class="sidebar-card">
              <div class="sidebar-kv"><span>${t('domesticApLabel')}</span><strong style="color:var(--gold-soft);">${selCity.ap ?? 3} / ${selCity.maxAp || 3}</strong></div>
              <div class="sidebar-kv"><span>${t('availableTroops')}</span><strong>${selCity.troops} / ${cap}${(() => { const inc = getCityIncomingTroops(g, selCity.id); return inc > 0 ? ` <small style="color:#fde047;">(+${inc}${tPair('在途', ' inc')})</small>` : ''; })()}</strong></div>
              <div class="sidebar-kv"><span>${t('fortHp')}</span><strong>${selCity.fortHp} / ${maxFort}</strong></div>
              <div class="sidebar-kv"><span>${t('seasonYield')}</span><strong style="color:#86efac;">+${out.gold}${t('goldUnit')} / +${out.food}${t('foodUnit')} / +${out.troops}${t('troopUnit')}</strong></div>
              ${spec ? (() => {
                const sName = tData('specials', selCity.id, 'name', spec.name);
                const sDesc = tData('specials', selCity.id, 'desc', spec.desc);
                const built = hasSpecialBuildingBuilt(selCity);
                const statusBadge = built
                  ? `<span style="color:#86efac;font-weight:800;">[${t('wonderActiveHint')}]</span>`
                  : selCity.level >= 3
                    ? `<span style="color:#fb923c;font-weight:800;">[${t('wonderNotBuiltHint')}]</span>`
                    : `<span style="color:var(--ink-muted);">[${t('wonderLockedHint')}]</span>`;
                return `<div style="font-size:11px; color:var(--gold-soft); line-height:1.45;">Lv.3 ${sName}: ${sDesc} ${statusBadge}</div>`;
              })() : ''}
            </div>

            <div class="sidebar-card">
              <div class="sidebar-kv"><span>${t('stationedGenerals')}</span><span>${stationed.length}${t('personUnit') ? ` ${t('personUnit')}` : ''}</span></div>
              <div style="font-size:11.5px; color:var(--ink-text);">
                ${stationed.length ? stationed.map((s) => `${tData('generals', s.id, 'name', getGeneralMeta(s.id).name)} Lv.${s.level}`).join(getLang() === 'en' ? ', ' : '、') : `<span style="color:var(--ink-muted);">${t('noStationed')}</span>`}
              </div>
            </div>
          ` : (() => {
            const scouted = isCityScouted(g, selCity.id);
            if (!scouted) {
              return `
                <div class="sidebar-card sidebar-fog-card">
                  <span class="fog-badge">${t('fogBadge')}</span>
                  <div class="sidebar-kv"><span>${t('availableTroops')}</span><strong class="fog-val">??? / ???</strong></div>
                  <div class="sidebar-kv"><span>${t('fortHp')}</span><strong class="fog-val">??? / ???</strong></div>
                  <div class="sidebar-kv"><span>${t('stationedGenerals')}</span><strong class="fog-val">???</strong></div>
                  <div style="font-size:11.5px; color:#94a3b8; margin-top:4px;">${tPair('情報未明（可派斥候偵查）', 'Intel unknown (Send Scouts to reveal)')}</div>
                  ${canScoutCity(g, selCity.id) ? `<button id="btn-scout-city" class="btn-ghost" style="width:100%; margin-top:6px; border-color:#38bdf8; color:#7dd3fc; padding:7px 8px; font-size:12px;">${icon('eye', 14)} ${tPair('斥候偵查（50 銅錢｜0 AP）', 'Scout City (50G · 0 AP)')}</button>` : ''}
                </div>
              `;
            }
            const enemySquads = buildEnemyDefenderSquads(g, selCity.id);
            const scoutBadge = selCity.isFinalCoalition
              ? tPair('天下聯軍（自動揭露）', 'Grand Coalition (Revealed)')
              : tPair(`斥候情報（有效至第 ${selCity.scoutedUntilSeason} 季）`, `Scouted (until S${selCity.scoutedUntilSeason})`);
            return `
              <div class="sidebar-card" style="border-color:#38bdf8;">
                <span class="pill" style="border-color:#38bdf8;color:#7dd3fc;margin-bottom:4px;">${scoutBadge}</span>
                <div class="sidebar-kv"><span>${t('availableTroops')}</span><strong>${selCity.troops} ${selCity.wounded > 0 ? `(+${selCity.wounded}${tPair('傷', 'W')})` : ''}</strong></div>
                <div class="sidebar-kv"><span>${t('fortHp')}</span><strong>${selCity.fortHp} / ${maxFort}</strong></div>
                <div class="sidebar-kv"><span>${t('stationedGenerals')}</span><span>${stationed.length}</span></div>
                <div style="font-size:11.5px; color:var(--ink-text); margin-bottom:4px;">
                  ${stationed.length ? stationed.map((s) => `${tData('generals', s.id, 'name', getGeneralMeta(s.id).name)} Lv.${s.level}`).join(getLang() === 'en' ? ', ' : '、') : `<span style="color:var(--ink-muted);">${t('noStationed')}</span>`}
                </div>
                <div style="font-size:11px; color:#fde68a; border-top:1px solid rgba(212,168,83,0.18); padding-top:4px;">
                  ${tPair('守城編隊：', 'Garrison: ')}${enemySquads.map((sq) => `${tData('generals', sq.generalId, 'name', getGeneralMeta(sq.generalId).name)} Lv.${sq.forceLevel || g.generals?.[sq.generalId]?.level || 1} (${sq.troops})`).join(getLang() === 'en' ? ', ' : '、')}
                </div>
              </div>
            `;
          })()}
          <div class="sidebar-intel-card">
            <div style="display:flex;justify-content:space-between;color:var(--gold-soft);font-weight:700;">
              <span>${t('nextSeasonLabel')} ${tData('seasons', getSeasonIdx(g.season + 1), 'name', getSeasonEffect(g.season + 1).name)}・${tData('seasons', getSeasonIdx(g.season + 1), 'role', getSeasonEffect(g.season + 1).role)}</span>
              <span>${t('rankClassLabel')} ${tData('ranks', g.rankTier || 0, 'title', RANK_TIERS[g.rankTier || 0]?.title)}</span>
            </div>
            <div>${tData('seasons', getSeasonIdx(g.season + 1), 'shortDesc', getSeasonEffect(g.season + 1).shortDesc)}</div>
            ${canUseEmpireDelegation(g) ? `
              <div style="margin-top:4px;padding-top:5px;border-top:1px solid rgba(212,168,83,0.18);">
                <div class="policy-btn-row" style="margin-bottom:4px;">
                  <button class="btn-ghost" data-set-policy="internal" style="padding:2px 4px;font-size:10.5px;${(g.delegationPolicy || 'internal') === 'internal' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">${t('policyInternal')}</button>
                  <button class="btn-ghost" data-set-policy="military" style="padding:2px 4px;font-size:10.5px;${g.delegationPolicy === 'military' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">${t('policyMilitary')}</button>
                  <button class="btn-ghost" data-set-policy="rest" style="padding:2px 4px;font-size:10.5px;${g.delegationPolicy === 'rest' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">${t('policyRest')}</button>
                </div>
                <button id="btn-delegate-all" class="btn-ghost" style="width:100%;font-size:11.5px;border-color:var(--gold-bright);color:var(--gold-bright);">${t('autoBuildEmpire')}</button>
              </div>
            ` : ''}
          </div>
        </div>
      </aside>
    </div>
  `;

  bindTopHudEvents();
  setupMapPanZoom();

  screenRoot.querySelectorAll('.city-pin').forEach((pin) => {
    pin.addEventListener('click', (e) => {
      e.stopPropagation();
      SFX.click();
      appState.selectedCityId = pin.dataset.city;
      renderWorldMap();
    });
  });

  document.getElementById('btn-enter-domestic')?.addEventListener('click', () => {
    SFX.click();
    appState.selectedTile = null;
    appState.domCam = null;
    runInkTransition(tData('cities', selCity.id, 'name', selCity.name), t('enterDomestic'), tPair('修築農商・強兵蓄糧', 'Build Farms, Markets & Barracks'), () => { renderDomesticScreen(); SFX.playSeasonAmbient(getSeasonIdx(g.season), appState.cityTimeOverride || (g.ap <= 0 ? 'night' : 'day')); });
  });

  document.getElementById('btn-transfer')?.addEventListener('click', () => {
    SFX.click();
    openTransferModal(selCity.id);
  });

  document.getElementById('btn-scout-city')?.addEventListener('click', () => {
    const res = scoutCity(g, selCity.id);
    if (!res.ok) { SFX.warn(); return showToast(res.error); }
    SFX.click();
    showToast(res.toast);
    saveGame();
    renderWorldMap();
  });

  screenRoot.querySelectorAll('[data-recall-transit]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = recallInTransitTroops(g, el.dataset.recallTransit);
      if (!res.ok) { SFX.warn(); return showToast(res.error); }
      SFX.click();
      showToast(res.toast);
      saveGame();
      renderWorldMap();
    });
  });

  document.getElementById('btn-attack')?.addEventListener('click', () => {
    SFX.click();
    if ((g.orders ?? 0) < 1) {
      showToast(tPair('無法出征：本季軍令已用盡（請結束本季）', 'Cannot attack: No Military Orders left this season'));
      return;
    }
    if (canAttackSelected) {
      const origins = attackableMap.get(selCity.id) || [];
      if (origins.length > 0) initiateAttackFlow(origins[0], selCity.id);
      return;
    }
    if (canAttackFromHere) {
      const targets = selCity.neighbors.filter((nid) => g.cities[nid].owner !== fac);
      if (targets.length > 0) initiateAttackFlow(selCity.id, targets[0]);
      return;
    }
    if (!isMine) {
      const hasAdjMine = (selCity.neighbors || []).some((nid) => g.cities[nid]?.owner === fac);
      if (!hasAdjMine) {
        showToast(tPair('無法攻打：非我方相鄰城池', 'Cannot attack: Not adjacent to your cities'));
      } else {
        showToast(tPair('無法攻打：鄰近我方城池兵力不足（需至少 100 兵）', 'Cannot attack: Adjacent city has fewer than 100 troops'));
      }
    } else {
      const hasEnemyAdj = (selCity.neighbors || []).some((nid) => g.cities[nid]?.owner !== fac);
      if (!hasEnemyAdj) showToast(tPair('無法出征：周圍皆為我方城池', 'Cannot attack: No adjacent enemy cities'));
      else if ((selCity.troops || 0) < 100) showToast(tPair('無法出征：本城兵力不足 100', 'Cannot attack: Need at least 100 troops'));
      else showToast(tPair('無法出征：請確認軍令與鄰城狀態', 'Cannot attack: Check orders and neighbors'));
    }
  });

  document.getElementById('btn-capitulate')?.addEventListener('click', () => {
    SFX.click();
    const res = executeCapitulation(g, selCity.id);
    if (!res.ok) {
      SFX.warn();
      showToast(res.error);
      return;
    }
    saveGame();
    if (res.success) {
      SFX.win();
      evaluateAchievements(g);
      showToast(tPair(`傳檄而定！【${selCity.name}】開城投降（保留建築與 50% 守軍）！`, `Capitulation succeeded! ${tData('cities', selCity.id, 'name', selCity.name)} surrendered!`));
      if (g.gameOver) {
        openGameOverModal();
      } else if (res.coalitionCity) {
        openFinalCoalitionModal(res.coalitionCity);
      } else {
        renderWorldMap();
      }
    } else {
      SFX.warn();
      showToast(tPair(`勸降遭拒（機率 ${res.rate}%）！【${selCity.name}】本季鎖定勸降且城防暫時 +15%。`, `Capitulation rejected (${res.rate}%)! Fort HP +15% until season end.`));
      renderWorldMap();
    }
  });

  document.getElementById('btn-dismiss-guide')?.addEventListener('click', () => {
    SFX.click();
    appState.guideDismissed = true;
    document.getElementById('map-guide-banner')?.remove();
  });

  screenRoot.querySelectorAll('[data-set-policy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.click();
      g.delegationPolicy = btn.dataset.setPolicy;
      saveGame();
      renderWorldMap();
    });
  });

  document.getElementById('btn-delegate-all')?.addEventListener('click', () => {
    const res = delegateAllCities(g, g.delegationPolicy || 'internal');
    if (!res.ok) { SFX.warn(); return showToast(res.error); }
    SFX.build();
    showToast(res.msg);
    saveGame();
    renderWorldMap();
  });

  document.getElementById('btn-end-season')?.addEventListener('click', () => {
    SFX.click();
    handleEndSeason();
  });

  evaluateAchievements(g);
  if (g._pendingCoalitionCityId) {
    const cid = g._pendingCoalitionCityId;
    g._pendingCoalitionCityId = null;
    saveGame();
    const coreCity = g.cities[cid];
    if (coreCity) {
      setTimeout(() => openFinalCoalitionModal(coreCity), 260);
      return;
    }
  }
  if (g.pendingEvent) {
    const waitMs = seasonInkLayer?.classList.contains('show') ? 680 : 60;
    setTimeout(() => {
      if (appState.game?.pendingEvent && modalBackdrop.classList.contains('hidden')) {
        openDynamicEventModal(appState.game.pendingEvent);
      }
    }, waitMs);
  } else if (!g.gameOver && Array.isArray(g.pendingBranchChoices) && g.pendingBranchChoices.length > 0 && modalBackdrop.classList.contains('hidden')) {
    openPendingBranchTalentModal();
  }
}

function setupMapPanZoom() {
  const viewport = document.getElementById('map-viewport');
  const stage = document.getElementById('map-stage');
  if (!viewport || !stage) return;

  function applyTransform() {
    const maxPan = (appState.mapZoom - 1) * 260;
    appState.mapPanX = Math.max(-maxPan, Math.min(maxPan, appState.mapPanX));
    appState.mapPanY = Math.max(-maxPan, Math.min(maxPan, appState.mapPanY));
    stage.style.transform = `translate(calc(-50% + ${appState.mapPanX}px), calc(-50% + ${appState.mapPanY}px)) scale(${appState.mapZoom})`;
  }
  applyTransform();

  let dragging = false;
  let sx = 0, sy = 0, ox = 0, oy = 0;

  viewport.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.city-pin') || e.target.closest('.map-zoom-bar')) return;
    dragging = true;
    sx = e.clientX;
    sy = e.clientY;
    ox = appState.mapPanX;
    oy = appState.mapPanY;
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    appState.mapPanX = ox + (e.clientX - sx);
    appState.mapPanY = oy + (e.clientY - sy);
    applyTransform();
  });

  window.addEventListener('pointerup', () => { dragging = false; });

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    appState.mapZoom = Math.max(1.0, Math.min(1.85, +(appState.mapZoom + delta).toFixed(2)));
    applyTransform();
  }, { passive: false });

  document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
    appState.mapZoom = Math.min(1.85, +(appState.mapZoom + 0.35).toFixed(2));
    applyTransform();
  });
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
    appState.mapZoom = Math.max(1.0, +(appState.mapZoom - 0.35).toFixed(2));
    applyTransform();
  });
  document.getElementById('btn-zoom-reset')?.addEventListener('click', () => {
    appState.mapZoom = 1.0;
    appState.mapPanX = 0;
    appState.mapPanY = 0;
    applyTransform();
  });
}

// ================= 4. 城池內政頁（65% 2.5D 城景 / 35% 右側建設欄） =================
function renderDomesticScreen() {
  cleanupActiveViews();
  appState.screen = 'domestic';
  SFX.setBgm('domestic');

  const g = appState.game;
  const fac = g.playerFaction;
  const city = g.cities[appState.selectedCityId];
  if (!city || city.owner !== fac) {
    renderWorldMap();
    return;
  }

  const out = computeCityOutputs(g, city);
  const cap = getCityTroopCap(city);
  const nextLv = city.level < 3 ? city.level + 1 : null;
  const upgCost = nextLv ? getCityUpgradeCost(g, fac, nextLv) : null;
  const seasonEff = getSeasonEffect(g.season);
  const selTile = appState.selectedTile;
  const selCell = selTile ? city.grid[selTile.r]?.[selTile.c] : null;

  let tilePanelHtml = '';
  if (!selTile) {
    tilePanelHtml = `
      <div class="sidebar-card">
        <div style="font-weight:800; color:var(--gold-soft);">${t('clickTileHint')}</div>
        <div style="font-size:11.5px; color:var(--ink-muted);">${t('clickTileTip')}</div>
      </div>
    `;
  } else if (!selCell) {
    const specMeta = SPECIAL_BUILDINGS[city.id];
    let wonderCardHtml = '';
    if (city.level >= 3 && specMeta && !hasSpecialBuildingBuilt(city)) {
      const wCost = getBuildCost(g, fac, 'special');
      const canAffordW = g.treasuries[fac].gold >= wCost && (city.ap ?? 0) >= 1;
      const wName = tData('specials', city.id, 'name', specMeta.name);
      const wDesc = tData('specials', city.id, 'desc', specMeta.desc);
      wonderCardHtml = `
        <button class="build-item build-item-wonder" data-build="special" ${!canAffordW ? 'disabled' : ''}>
          <div class="build-item-name">${icon('crown', 13)} ${wName} (${wCost}${t('goldUnit')})</div>
          <div style="font-size:10px; color:#fde047; font-weight:700;">${t('wonderTag')}</div>
          <div class="build-item-meta" style="color:#fff6dc;">${wDesc}</div>
        </button>
      `;
    }
    const cards = BUILDING_LIST.map((b) => {
      const cost = getBuildCost(g, fac, b.id);
      const canAfford = g.treasuries[fac].gold >= cost && (city.ap ?? 0) >= 1;
      const uLbl = tData('buildings', b.id, 'unitLabel', b.unitLabel);
      const adjTxt = tData('buildings', b.id, 'adjText', b.adjText);
      return `
        <button class="build-item" data-build="${b.id}" ${!canAfford ? 'disabled' : ''}>
          <div class="build-item-name">${tData('buildings', b.id, 'name', b.name)} (${cost})</div>
          ${(() => {
            const d = previewBuildDelta(g, city, selTile.r, selTile.c, b.id);
            const parts = [];
            if (d?.gold) parts.push(`+${d.gold}${t('goldUnit')}`);
            if (d?.food) parts.push(`+${d.food}${t('foodUnit')}`);
            if (d?.troops) parts.push(`+${d.troops}${t('troopUnit')}`);
            if (d?.atkBonusPct) parts.push(`+${d.atkBonusPct}%ATK`);
            if (d?.grainBonusSec) parts.push(`+${d.grainBonusSec}s`);
            if (d?.defDefBonusPct) parts.push(`+${d.defDefBonusPct}%DEF`);
            const linkTag = d?.newLinks > 0 ? `<span style="color:#fde047;font-weight:800;"> (+${d.newLinks}${tPair('鄰接', ' Adj')})</span>` : '';
            const deltaStr = parts.length ? parts.join(' / ') : `+${b.outputs[0]} ${uLbl}`;
            return `<div class="build-item-meta">${deltaStr}${linkTag}｜${adjTxt}</div>`;
          })()}
        </button>
      `;
    }).join('');
    const emptyTerrain = getTerrainTileAt(city, selTile.r, selTile.c);
    const terrainBannerHtml = emptyTerrain ? (() => {
      const tName = getLang() === 'en' ? emptyTerrain.nameEn : emptyTerrain.name;
      const matchTxt = emptyTerrain.match === 'ALL'
        ? tPair('全部建築', 'All Buildings')
        : emptyTerrain.match.map((bid) => tData('buildings', bid, 'name', BUILDINGS[bid]?.name || bid)).join('／');
      return `<div class="terrain-tile-banner"><strong>${tName}</strong> (+${Math.round(emptyTerrain.bonus * 100)}%) · ${tPair('加成建築：', 'Boosts: ')}${matchTxt}</div>`;
    })() : '';
    tilePanelHtml = `
      <div class="sidebar-card">
        <div class="sidebar-kv"><strong>(${selTile.r + 1}, ${selTile.c + 1}) ${t('emptyTileBuild')}</strong></div>
        ${terrainBannerHtml}
        <div class="build-grid">${wonderCardHtml}${cards}</div>
      </div>
    `;
  } else if (selCell.type === 'hall') {
    tilePanelHtml = `
      <div class="sidebar-card">
        <div class="sidebar-kv"><strong>${t('hallTitle')} Lv.${city.level}</strong></div>
        <div style="font-size:11.5px; color:var(--ink-muted);">${t('hallDesc')}</div>
      </div>
    `;
  } else if (selCell.type === 'special') {
    const specMeta = SPECIAL_BUILDINGS[city.id];
    const wName = tData('specials', city.id, 'name', specMeta?.name || '');
    const wDesc = tData('specials', city.id, 'desc', specMeta?.desc || '');
    tilePanelHtml = `
      <div class="sidebar-card" style="border-color:#fde047; background:linear-gradient(135deg, rgba(84,56,16,0.55), rgba(24,16,10,0.9));">
        <div class="sidebar-kv"><strong style="color:#fef08a;">${icon('crown', 14)} ${wName}</strong><span class="pill pill-gold">Lv.3</span></div>
        <div style="font-size:11px; color:#86efac; font-weight:700;">${t('wonderBuiltTag')}</div>
        <div style="font-size:11.5px; color:#fff6dc; line-height:1.45;">${wDesc}</div>
        <div style="display:flex; gap:6px; margin-top:6px;">
          <button id="btn-tile-demolish" class="btn-danger" style="width:100%;">${t('demolish')} (0 AP, +250${t('goldUnit')})</button>
        </div>
      </div>
    `;
  } else {
    const bMeta = BUILDINGS[selCell.type];
    const canUp = selCell.level < 3;
    const uCost = canUp ? getUpgradeBuildingCost(g, fac, selCell.type, selCell.level + 1) : 0;
    const canAffordUp = canUp && g.treasuries[fac].gold >= uCost && (city.ap ?? 0) >= 1;
    const bName = tData('buildings', selCell.type, 'name', bMeta.name);
    const uLbl = tData('buildings', selCell.type, 'unitLabel', bMeta.unitLabel);
    const adjTxt = tData('buildings', selCell.type, 'adjText', bMeta.adjText);
    tilePanelHtml = `
      <div class="sidebar-card">
        ${(() => {
          const bd = getCellOutputBreakdown(g, city, selTile.r, selTile.c);
          const adjBadge = bd && bd.adjBonus > 0
            ? (bd.extraUnit ? ` (+${bd.adjBonus}${bd.extraUnit})` : ` (+${bd.adjBonus}${tPair('鄰接', ' Adj')})`)
            : '';
          const terBadge = bd && bd.terrainBonus > 0
            ? ` (+${bd.terrainBonus}${tPair('地塊', ' Tile')})`
            : '';
          return `<div class="sidebar-kv"><strong>${bName} Lv.${selCell.level}</strong><span class="pill pill-gold">${bd ? bd.base : bMeta.outputs[selCell.level - 1]} ${uLbl}${adjBadge}${terBadge}</span></div>`;
        })()}
        <div style="font-size:11.5px; color:var(--ink-muted);">${adjTxt}</div>
        <div style="display:flex; gap:6px; margin-top:4px;">
          ${canUp
            ? `<button id="btn-tile-upgrade" class="btn-primary" style="flex:1;" ${!canAffordUp ? 'disabled' : ''}>${t('upgradeBldgTo')}${selCell.level + 1} (${uCost}${t('goldUnit')} · 1 AP)</button>`
            : `<span class="pill pill-gold" style="flex:1; justify-content:center;">${t('bldgMaxLv')}</span>`}
          <button id="btn-tile-demolish" class="btn-danger">${t('demolish')}</button>
        </div>
      </div>
    `;
  }

  const sIdx = getSeasonIdx(g.season);
  screenRoot.innerHTML = `
    ${renderTopHudHtml(`<button id="btn-back-map" class="btn-ghost">${icon('arrowLeft', 14)} ${t('mapShort')}</button>`, city)}
    <div class="domestic-layout">
      <div class="domestic-stage">
        <canvas id="iso-city-canvas" class="iso-canvas"></canvas>
        <div class="domestic-stage-hud">
          <div class="domestic-stage-hud-left">
            <span class="pill pill-gold">${tData('cities', city.id, 'name', city.name)} Lv.${city.level} (${getCityGridDims(city.level).rows}×${getCityGridDims(city.level).cols})</span>
            <button id="btn-toggle-bld-mode" class="pill pill-toggle-bld" type="button">${getBuildingRenderMode() === '3d' ? tPair('建築：3D 水墨', 'Bldg: 3D Ink') : tPair('建築：2D 手繪', 'Bldg: 2D Art')}</button>
            <button id="btn-toggle-bld-labels" class="pill pill-toggle-bld" type="button">${getBuildingLabelMode() === 'full' ? tPair('名牌：全顯', 'Labels: Full') : tPair('名牌：印章', 'Labels: Seal')}</button>
            <button id="btn-dom-cam-reset" class="pill pill-toggle-bld" type="button" title="${t('resetView')}">${tPair('視角復位', 'Reset View')}</button>
          </div>
          <span class="pill domestic-stage-season-pill">${tData('seasons', sIdx, 'name', seasonEff.name)}・${tData('seasons', sIdx, 'role', seasonEff.role)}: ${tData('seasons', sIdx, 'shortDesc', seasonEff.shortDesc)}</span>
        </div>
      </div>

      <aside class="domestic-sidebar">
        <button id="btn-dom-end-season" class="btn-dom-end-season">${icon('fastForward', 13)} ${t('endSeason')}</button>
        <div class="sidebar-card">
          <div class="sidebar-kv">
            <strong>${t('cityYieldHeader')}</strong>
            <strong style="color:#86efac;">+${out.gold}${t('goldUnit')} / +${out.food}${t('foodUnit')} / +${out.troops}${t('troopUnit')}</strong>
          </div>
          ${nextLv ? `
            <button id="btn-upgrade-city" class="btn-dom-upgrade" style="width:100%;" ${(g.treasuries[fac].gold < upgCost.gold || g.treasuries[fac].food < upgCost.food || (city.ap ?? 0) < 1) ? 'disabled' : ''}>
              ${t('upgradeCityTo')}${nextLv} (${upgCost.gold}${t('goldUnit')} ${upgCost.food}${t('foodUnit')} · 1 AP)
            </button>` : `<span class="pill pill-gold" style="justify-content:center;">${t('cityMaxLv')}</span>`}
        </div>

        <div class="sidebar-card">
          <div class="sidebar-kv">
            <span>${t('cityTroopsHeader')}</span>
            <strong>${city.troops} / ${cap} ${city.wounded > 0 ? `<small style="color:#fca5a5;">(${t('woundedDefOnly')} ${city.wounded})</small>` : ''}</strong>
          </div>
          ${(() => {
            const ov = Math.max(0, (city.troops || 0) - cap);
            return ov > 0 ? `<div class="transit-warn-text">${tPair(`溢兵 ${ov} 不可出戰（請擴建民居或調兵）`, `Overflow ${ov} troops cannot attack`)}</div>` : '';
          })()}
          <div class="dom-troop-btn-row">
            <button id="btn-recruit" class="btn-ghost" ${(city.recruitedThisSeason || (city.ap ?? 0) < 1 || g.treasuries[fac].gold < 150 || g.treasuries[fac].food < 150) ? 'disabled' : ''}>
              ${city.recruitedThisSeason ? t('recruitedDone') : `${t('emergencyRecruit')} (${tPair('150錢/150糧', '150G/150F')})`}
            </button>
            <button id="btn-disband" class="btn-ghost" ${city.troops <= 100 ? 'disabled' : ''}>
              ${t('disband100')}
            </button>
          </div>
        </div>

        ${tilePanelHtml}
        ${canUseSingleCityDelegation(g) ? `
          <div class="delegation-bar">
            <div class="sidebar-kv">
              <strong style="color:var(--gold-soft);font-size:12px;">${t('delegationTitle')}</strong>
              <span class="pill" style="font-size:10px;">${t('remainAp')}: ${city.ap ?? 0}</span>
            </div>
            <div class="policy-btn-row">
              <button class="btn-ghost" data-dom-policy="internal" style="padding:3px 4px;font-size:11px;${(g.delegationPolicy || 'internal') === 'internal' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">1.${t('policyInternal')}</button>
              <button class="btn-ghost" data-dom-policy="military" style="padding:3px 4px;font-size:11px;${g.delegationPolicy === 'military' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">2.${t('policyMilitary')}</button>
              <button class="btn-ghost" data-dom-policy="rest" style="padding:3px 4px;font-size:11px;${g.delegationPolicy === 'rest' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">3.${t('policyRest')}</button>
            </div>
            <button id="btn-delegate-city" class="btn-primary" style="width:100%;font-size:12px;" ${(city.ap ?? 0) <= 0 ? 'disabled' : ''}>${t('autoBuildCity')}${t('autoSpendAp')}</button>
          </div>
        ` : ''}
      </aside>
    </div>
  `;

  bindTopHudEvents();

  document.getElementById('btn-dom-end-season')?.addEventListener('click', () => {
    SFX.click();
    handleEndSeason();
  });

  const canvas = document.getElementById('iso-city-canvas');
  const iso = createIsoCityRenderer(canvas);
  appState.isoRenderer = iso;
  if (appState.domCam && appState.domCam.cityId === city.id) {
    iso.setCamera(appState.domCam);
  }
  iso.render(city, g.season, appState.selectedTile);

  const saveDomCam = () => {
    const c = iso.getCamera();
    appState.domCam = { cityId: city.id, zoom: c.zoom, panX: c.panX, panY: c.panY };
  };

  document.getElementById('btn-dom-cam-reset')?.addEventListener('click', () => {
    SFX.click();
    iso.resetCamera();
    saveDomCam();
  });

  const bldModeBtn = document.getElementById('btn-toggle-bld-mode');
  bldModeBtn?.addEventListener('click', () => {
    SFX.click();
    const next = getBuildingRenderMode() === '3d' ? '2d' : '3d';
    setBuildingRenderMode(next);
    bldModeBtn.textContent = next === '3d'
      ? tPair('建築：3D 水墨', 'Bldg: 3D Ink')
      : tPair('建築：2D 手繪', 'Bldg: 2D Art');
    iso.render(city, g.season, appState.selectedTile);
    showToast(next === '3d'
      ? tPair('已切換為 3D 水墨建築', 'Switched to 3D Ink Buildings')
      : tPair('已切換為 2D 手繪建築', 'Switched to 2D Hand-Painted Buildings'));
  });

  const bldLabelBtn = document.getElementById('btn-toggle-bld-labels');
  bldLabelBtn?.addEventListener('click', () => {
    SFX.click();
    const next = getBuildingLabelMode() === 'full' ? 'compact' : 'full';
    setBuildingLabelMode(next);
    bldLabelBtn.textContent = next === 'full' ? tPair('名牌：全顯', 'Labels: Full') : tPair('名牌：印章', 'Labels: Seal');
    iso.render(city, g.season, appState.selectedTile);
    showToast(next === 'full' ? tPair('建築名牌：全部展開', 'Building labels: Full') : tPair('建築名牌：朱砂印章（點選展開）', 'Building labels: Seal badge (tap to inspect)'));
  });

  // v3.9.0-A: 內城畫布雙指縮放 (1.0x~2.2x) + 單指/滑鼠拖曳平移 + 滾輪縮放（與點擊選格互斥）
  canvas.style.touchAction = 'none';
  const activePtrs = new Map();
  let dragStart = null;
  let didPanOrPinch = false;
  let pinchState = null;

  canvas.addEventListener('pointerdown', (e) => {
    activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    if (activePtrs.size === 1) {
      const c = iso.getCamera();
      dragStart = { x: e.clientX, y: e.clientY, panX: c.panX, panY: c.panY };
      didPanOrPinch = false;
      pinchState = null;
    } else if (activePtrs.size === 2) {
      const pts = Array.from(activePtrs.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = canvas.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
      const midY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
      pinchState = { startDist: Math.max(12, dist), startZoom: iso.getCamera().zoom, midX, midY };
      didPanOrPinch = true;
      dragStart = null;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (activePtrs.has(e.pointerId)) {
      activePtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePtrs.size === 2 && pinchState) {
        const pts = Array.from(activePtrs.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const rect = canvas.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) * 0.5 - rect.left;
        const midY = (pts[0].y + pts[1].y) * 0.5 - rect.top;
        const targetZoom = pinchState.startZoom * (dist / pinchState.startDist);
        iso.zoomAt(targetZoom, midX, midY);
        saveDomCam();
        return;
      }
      if (activePtrs.size === 1 && dragStart) {
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        if (Math.hypot(dx, dy) > 7) didPanOrPinch = true;
        if (didPanOrPinch) {
          iso.setCamera({ panX: dragStart.panX + dx, panY: dragStart.panY + dy });
          saveDomCam();
        }
        return;
      }
    }
    if (e.pointerType === 'mouse') {
      const rect = canvas.getBoundingClientRect();
      const hit = iso.screenToGrid(e.clientX - rect.left, e.clientY - rect.top);
      iso.setHover(hit);
    }
  });

  const endPtr = (e) => {
    const wasSingleTap = activePtrs.size === 1 && !didPanOrPinch && e.type === 'pointerup';
    activePtrs.delete(e.pointerId);
    if (activePtrs.size < 2) pinchState = null;
    if (activePtrs.size === 0) dragStart = null;
    if (wasSingleTap) {
      const rect = canvas.getBoundingClientRect();
      const hit = iso.screenToGrid(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        SFX.click();
        appState.selectedTile = hit;
        saveDomCam();
        renderDomesticScreen();
      }
    }
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('mouseleave', () => iso.setHover(null));

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    iso.zoomAt(iso.getCamera().zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
    saveDomCam();
  }, { passive: false });

  screenRoot.querySelectorAll('[data-build]').forEach((btn) => {
    btn.addEventListener('mouseenter', () => iso.setPreBuildType(btn.dataset.build));
    btn.addEventListener('mouseleave', () => iso.setPreBuildType(null));
  });

  screenRoot.querySelectorAll('[data-dom-policy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.click();
      g.delegationPolicy = btn.dataset.domPolicy;
      saveGame();
      renderDomesticScreen();
    });
  });

  document.getElementById('btn-delegate-city')?.addEventListener('click', () => {
    const res = delegateCityBuild(g, city.id, g.delegationPolicy || 'internal');
    if (!res.ok) { SFX.warn(); return showToast(res.error); }
    SFX.build();
    showToast(res.msg);
    saveGame();
    renderDomesticScreen();
  });

  document.getElementById('btn-back-map')?.addEventListener('click', () => {
    SFX.click();
    runInkTransition(t('backToMap'), tSeasonLabel(g.season), tPair('運籌帷幄・決勝千里', 'Strategize & Conquer'), () => renderWorldMap());
  });

  document.getElementById('btn-upgrade-city')?.addEventListener('click', () => {
    const res = upgradeCity(g, city.id);
    if (!res.ok) return showToast(res.error);
    SFX.build();
    showToast(res.toast || tPair('升城成功！', 'City upgraded!'));
    saveGame();
    renderDomesticScreen();
    if (res.showWonderHint && res.spec) {
      const sName = tData('specials', city.id, 'name', res.spec.name);
      const sDesc = tData('specials', city.id, 'desc', res.spec.desc);
      const wCost = getBuildCost(g, fac, 'special');
      openModal(`
        <div class="modal-header">
          <div class="modal-title">${icon('crown', 16)} ${t('wonderHintTitle')}</div>
          <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
        </div>
        <div class="sidebar-card" style="border-color:var(--gold-bright);">
          <div style="font-size:15px;font-weight:800;color:#fde047;">${sName} (${wCost} ${t('goldUnit')} · 1 AP)</div>
          <div style="font-size:12.5px;color:#fff6dc;margin-top:6px;line-height:1.5;">${sDesc}</div>
          <div style="font-size:11.5px;color:var(--ink-muted);margin-top:6px;">${tPair('請點選 4×4 城內任一空地，選擇金色奇觀卡片進行建造（每城限建 1 座，不列入託管自動建造）。', 'Tap any empty tile on the 4×4 city grid and choose the gilded Wonder card to build it (limit 1/city, manual build only).')}</div>
        </div>
        <div class="modal-footer">
          <button class="btn-primary" id="btn-wonder-hint-ok">${t('wonderHintBtn')}</button>
        </div>
      `);
      document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    document.getElementById('btn-settings-fs')?.addEventListener('click', () => { SFX.click(); toggleFullscreen(); });
    document.getElementById('btn-settings-mute')?.addEventListener('click', () => { SFX.toggleMute(); renderSettings(); });
      document.getElementById('btn-wonder-hint-ok')?.addEventListener('click', closeModal);
    }
  });

  document.getElementById('btn-recruit')?.addEventListener('click', () => {
    const res = emergencyRecruit(g, city.id);
    if (!res.ok) return showToast(res.error);
    SFX.click();
    showToast(res.toast || tPair('緊急徵兵完成！', 'Emergency recruitment complete!'));
    saveGame();
    renderDomesticScreen();
  });

  document.getElementById('btn-disband')?.addEventListener('click', () => {
    const res = disbandTroops(g, city.id, 100);
    if (!res.ok) return showToast(res.error);
    SFX.click();
    showToast(res.toast || tPair('已遣散 100 名士兵', 'Disbanded 100 troops'));
    saveGame();
    renderDomesticScreen();
  });

  screenRoot.querySelectorAll('[data-build]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!selTile) return;
      const bId = btn.dataset.build;
      const res = buildBuilding(g, city.id, selTile.r, selTile.c, bId);
      if (!res.ok) return showToast(res.error);
      SFX.build();
      const builtLabel = bId === 'special'
        ? tData('specials', city.id, 'name', SPECIAL_BUILDINGS[city.id]?.name || '')
        : tData('buildings', bId, 'name', BUILDINGS[bId]?.name || '');
      showToast(res.toast || builtLabel);
      evaluateAchievements(g);
      saveGame();
      renderDomesticScreen();
      if (appState.isoRenderer) {
        appState.isoRenderer.triggerBuildFx(selTile.r, selTile.c, tPair(`${builtLabel} 落成`, `${builtLabel} Built`));
      }
    });
  });

  document.getElementById('btn-tile-upgrade')?.addEventListener('click', () => {
    if (!selTile) return;
    const res = upgradeBuilding(g, city.id, selTile.r, selTile.c);
    if (!res.ok) return showToast(res.error);
    SFX.build();
    showToast(res.toast || tPair('建築升級成功！', 'Building upgraded!'));
    evaluateAchievements(g);
    saveGame();
    renderDomesticScreen();
    if (appState.isoRenderer) {
      appState.isoRenderer.triggerBuildFx(selTile.r, selTile.c, tPair('升級完成！', 'Upgraded!'));
    }
  });

  document.getElementById('btn-tile-demolish')?.addEventListener('click', () => {
    if (!selTile) return;
    const res = demolishBuilding(g, city.id, selTile.r, selTile.c);
    if (!res.ok) return showToast(res.error);
    SFX.click();
    showToast(res.toast || tPair('已拆除建築', 'Building demolished'));
    saveGame();
    renderDomesticScreen();
  });
}

// ================= 5. 調兵／駐將、武將名冊、戰報 Modal =================
function openTransferModal(fromCityId) {
  const g = appState.game;
  const fac = g.playerFaction;
  const fromCity = g.cities[fromCityId];
  const otherCities = getFactionCities(g, fac).filter((c) => c.id !== fromCityId && fromCity.neighbors.includes(c.id));
  const myGens = getFactionGenerals(g, fac);
  let targetId = otherCities[0]?.id || null;
  let transferAmt = 200;

  function renderTransfer() {
    const maxMovable = Math.max(0, fromCity.troops - 100);
    const targetCity = targetId ? g.cities[targetId] : null;
    const incomingToTarget = targetCity ? getCityIncomingTroops(g, targetCity.id) : 0;
    const targetRoom = targetCity ? Math.max(0, getCityTroopCap(targetCity) - targetCity.troops - (targetCity.wounded || 0) - incomingToTarget) : 0;
    const effectiveMax = Math.min(maxMovable, targetRoom);
    if (effectiveMax <= 0) {
      transferAmt = 0;
    } else {
      if (transferAmt <= 0) transferAmt = Math.min(200, effectiveMax);
      if (transferAmt > effectiveMax) transferAmt = effectiveMax;
    }
    const canMinus = transferAmt - 50 >= 1 && transferAmt > 50;
    const canPlus = transferAmt + 50 <= effectiveMax;
    const canMax = effectiveMax > 0 && transferAmt < effectiveMax;

    const fromName = tData('cities', fromCity.id, 'name', fromCity.name);
    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('repeat', 16)} ${fromName} · ${t('transferTitle')}</div>
        <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
      </div>
      <div class="sidebar-card" style="margin-bottom:10px;">
        <div class="sidebar-kv"><strong>${t('transferTarget')} (0 AP)</strong><span>${tPair(`本城可調：${maxMovable}｜目標空位：${targetRoom}`, `Avail: ${maxMovable} | Room: ${targetRoom}`)}</span></div>
        ${otherCities.length === 0 ? `<div style="font-size:12px;color:var(--ink-muted);">${t('noAdjOwned')}</div>` : `
          <div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:4px;">
            ${otherCities.map((c) => `
              <button class="unit-choice-btn ${c.id === targetId ? 'active' : ''}" data-tr-city="${c.id}">
                ${tData('cities', c.id, 'name', c.name)} (${c.troops}/${getCityTroopCap(c)})
              </button>
            `).join('')}
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:8px;">
            <span style="font-size:12px;">${t('transferAmount')} (${t('maxLabel')} ${effectiveMax}):</span>
            <div class="stepper-group">
              <button class="step-btn" id="btn-tr-minus" ${!canMinus ? 'disabled' : ''}>-50</button>
              <span class="step-val">${transferAmt}</span>
              <button class="step-btn" id="btn-tr-plus" ${!canPlus ? 'disabled' : ''}>+50</button>
              <button class="step-btn" id="btn-tr-max" ${!canMax ? 'disabled' : ''}>${t('maxBtn')}</button>
            </div>
            <button id="btn-do-transfer" class="btn-primary" ${effectiveMax <= 0 || transferAmt <= 0 ? 'disabled' : ''}>${t('transferExec')}</button>
          </div>
          <div style="font-size:11px; color:#fde68a; margin-top:4px;">${tPair('行軍 1 季（次季抵達）｜本季可隨時 0 AP 撤回', '1-season transit (arrives next season) | 0 AP recall')}</div>
        `}
        ${(() => {
          const activeTr = (g.inTransitTroops || []).filter((tr) => tr.faction === fac);
          if (!activeTr.length) return '';
          return `<div style="margin-top:6px; padding-top:6px; border-top:1px solid rgba(212,168,83,0.2); display:flex; flex-direction:column; gap:4px;">
            <strong style="font-size:11px; color:var(--gold-soft);">${tPair('本季在途調兵', 'In-Transit Troops')}</strong>
            ${activeTr.map((tr) => `
              <div style="display:flex; align-items:center; justify-content:space-between; font-size:11.5px;">
                <span>${tData('cities', tr.fromCityId, 'name', g.cities[tr.fromCityId]?.name || '')} → ${tData('cities', tr.toCityId, 'name', g.cities[tr.toCityId]?.name || '')} (${tr.amount})</span>
                <button class="btn-ghost" data-recall-tr="${tr.id}" style="padding:2px 8px; font-size:11px; border-color:#facc15; color:#fde047;">${tPair('0 AP 撤回', 'Recall')}</button>
              </div>
            `).join('')}
          </div>`;
        })()}
      </div>
      <div class="sidebar-card">
        <div class="sidebar-kv"><strong>${t('stationedGenerals')} (0 AP)</strong></div>
        <div class="transit-warn-text">${tPair('注意：調任太守須行軍 1 季（次季抵達），本季無法出戰、駐守或緊急守城。', 'Note: Reassigning takes 1 season; general cannot fight or govern this season.')}</div>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:4px;">
          ${myGens.map((gs) => {
            const gm = getGeneralMeta(gs.id);
            const gName = tData('generals', gs.id, 'name', gm.name);
            const inTransit = !!gs.inTransitTo;
            const here = !inTransit && gs.cityId === fromCityId;
            const cHere = g.cities[gs.cityId] ? tData('cities', gs.cityId, 'name', g.cities[gs.cityId].name) : t('standby');
            if (inTransit) {
              const destName = tData('cities', gs.inTransitTo, 'name', g.cities[gs.inTransitTo]?.name || '');
              return `<button class="btn-ghost" data-recall-gen="${gs.id}" style="border-color:#f87171;color:#fca5a5;">
                ${gName} Lv.${gs.level} ${tPair(`赴任中→${destName}（點此撤回）`, `En route→${destName} (Recall)`)}
              </button>`;
            }
            return `<button class="btn-ghost" data-assign-gen="${gs.id}" style="${here ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">
              ${gName} Lv.${gs.level} ${here ? tPair('（駐守中）', '(Here)') : `(${cHere})`}
            </button>`;
          }).join('')}
        </div>
      </div>
    `);

    document.getElementById('btn-close-modal')?.addEventListener('click', () => {
      closeModal();
      if (appState.screen === 'map') renderWorldMap();
    });
    modalBox.querySelectorAll('[data-tr-city]').forEach((b) => {
      b.addEventListener('click', () => { targetId = b.dataset.trCity; SFX.click(); renderTransfer(); });
    });
    document.getElementById('btn-tr-minus')?.addEventListener('click', () => {
      if (transferAmt <= 50) return;
      transferAmt = Math.max(50, transferAmt - 50);
      SFX.click();
      renderTransfer();
    });
    document.getElementById('btn-tr-plus')?.addEventListener('click', () => {
      if (transferAmt + 50 > effectiveMax) return;
      transferAmt += 50;
      SFX.click();
      renderTransfer();
    });
    document.getElementById('btn-tr-max')?.addEventListener('click', () => {
      if (effectiveMax <= 0) return;
      transferAmt = effectiveMax;
      SFX.click();
      renderTransfer();
    });
    document.getElementById('btn-do-transfer')?.addEventListener('click', () => {
      if (!targetId) return;
      const res = transferTroops(g, fromCityId, targetId, transferAmt);
      if (!res.ok) return showToast(res.error);
      SFX.click();
      showToast(res.toast || tPair('調兵完成！', 'Troops transferred!'));
      saveGame();
      closeModal();
      renderWorldMap();
    });
    modalBox.querySelectorAll('[data-assign-gen]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = assignGeneral(g, btn.dataset.assignGen, fromCityId);
        if (!res.ok) return showToast(res.error);
        SFX.click();
        showToast(res.toast || tPair('已指派駐守武將', 'Governor assigned'));
        saveGame();
        if (appState.screen === 'map') renderWorldMap();
        renderTransfer();
      });
    });
    modalBox.querySelectorAll('[data-recall-tr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = recallInTransitTroops(g, btn.dataset.recallTr);
        if (!res.ok) return showToast(res.error);
        SFX.click();
        showToast(res.toast);
        saveGame();
        if (appState.screen === 'map') renderWorldMap();
        renderTransfer();
      });
    });
    modalBox.querySelectorAll('[data-recall-gen]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = recallGeneralTransit(g, btn.dataset.recallGen);
        if (!res.ok) return showToast(res.error);
        SFX.click();
        showToast(res.toast);
        saveGame();
        if (appState.screen === 'map') renderWorldMap();
        renderTransfer();
      });
    });
  }
  renderTransfer();
}

function openRosterModal() {
  const g = appState.game;
  const fac = g.playerFaction;
  const myGens = getFactionGenerals(g, fac);
  const myCities = getFactionCities(g, fac);
  let pickingCityForGid = null;
  let inspectingGid = null;

  function roleLabel(role) {
    if (role === 'econ') return t('roleCommerce');
    if (role === 'agro') return t('roleAgro');
    if (role === 'military') return t('roleMilitary');
    return t('roleAll');
  }

  function renderRoster() {
    if (pickingCityForGid) {
      const gm = getGeneralMeta(pickingCityForGid);
      const gs = g.generals[pickingCityForGid];
      const gName = tData('generals', gm.id, 'name', gm.name);
      const govDesc = tData('generals', gm.id, 'govDesc', gm.govDesc || gm.passive?.desc || '');
      openModal(`
        <div class="modal-header">
          <div class="modal-title">${icon('castle', 16)} ${t('assignGovernor')}: ${gName}</div>
          <button class="btn-ghost" id="btn-roster-back">${t('backToRoster')}</button>
        </div>
        <div style="font-size:12px; color:var(--ink-muted); margin-bottom:4px;">${govDesc}</div>
        <div class="transit-warn-text" style="margin-bottom:8px;">${tPair('調任須行軍 1 季（次季抵達），本季無法出戰、駐守或緊急守城（本季可 0 AP 撤回）。', 'Reassigning takes 1 season; unavailable to fight/govern this season (0 AP recall).')}</div>
        <div class="pick-grid">
          ${myCities.map((c) => `
            <button class="pick-card ${gs?.cityId === c.id ? 'active' : ''}" data-pick-city="${c.id}">
              <div>
                <strong style="color:var(--gold-soft);">${tData('cities', c.id, 'name', c.name)} (Lv.${c.level})</strong>
                <div style="font-size:11px; color:var(--ink-muted);">${t('availableTroops')}: ${c.troops}/${getCityTroopCap(c)}</div>
              </div>
            </button>
          `).join('')}
        </div>
      `);
      document.getElementById('btn-roster-back')?.addEventListener('click', () => {
        pickingCityForGid = null;
        SFX.click();
        renderRoster();
      });
      modalBox.querySelectorAll('[data-pick-city]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = assignGeneral(g, pickingCityForGid, btn.dataset.pickCity);
          SFX.click();
          showToast(res.toast || `${gName} -> ${tData('cities', btn.dataset.pickCity, 'name', g.cities[btn.dataset.pickCity]?.name || '')}`);
          pickingCityForGid = null;
          saveGame();
          renderRoster();
          if (appState.screen === 'map') renderWorldMap();
        });
      });
      return;
    }

    if (inspectingGid) {
      const gs = g.generals[inspectingGid];
      const gm = getGeneralMeta(inspectingGid);
      const bonus = getGeneralLevelBonus(gs);
      const prevXp = GENERAL_XP_CURVE[gs?.level || 1] || 0;
      const nextXp = (gs?.level || 1) < GENERAL_MAX_LEVEL ? GENERAL_XP_CURVE[(gs?.level || 1) + 1] : null;
      const xpPct = nextXp ? Math.max(0, Math.min(100, Math.round((((gs?.xp || 0) - prevXp) / Math.max(1, nextXp - prevXp)) * 100))) : 100;
      const gName = tData('generals', gm.id, 'name', gm.name);
      const gTitle = tData('generals', gm.id, 'title', gm.title || '');
      const gWeapon = tData('generals', gm.id, 'weapon', gm.weapon || '');
      const facObj = FACTIONS[gm.faction] || FACTIONS.neutral;
      const facName = tData('factions', gm.faction, 'name', facObj?.name || t('neutral'));
      const cityName = gs?.cityId && g.cities[gs.cityId] ? tData('cities', gs.cityId, 'name', g.cities[gs.cityId].name) : t('standby');

      const autoName = tData('generals', gm.id, 'autoName', gm.autoSkill?.name || '');
      const autoDesc = tData('generals', gm.id, 'autoDesc', gm.autoSkill?.desc || '');
      const autoEvoDesc = tData('generals', gm.id, 'autoEvoDesc', gm.autoSkill?.evoDesc || '');
      const ultName = tData('generals', gm.id, 'ultName', gm.ultSkill?.name || '');
      const ultDesc = tData('generals', gm.id, 'ultDesc', gm.ultSkill?.desc || '');
      const ultEvoDesc = tData('generals', gm.id, 'ultEvoDesc', gm.ultSkill?.evoDesc || '');
      const ultQuote = tData('generals', gm.id, 'ultQuote', gm.ultSkill?.quote || '');
      const passName = tData('generals', gm.id, 'passiveName', gm.passive?.name || '');
      const passDesc = tData('generals', gm.id, 'passiveDesc', gm.passive?.desc || '');
      const govDesc = tData('generals', gm.id, 'govDesc', gm.govDesc || '');

      const detailPortraitSrc = gm.cardImg || gm.avatarImg || './assets/generals/caocao.webp';
      preloadAndDecodePortrait(detailPortraitSrc).then(() => {
      openModal(`
        <div class="modal-header">
          <div class="modal-title">${icon('crown', 16)} ${gName} <small style="color:var(--ink-muted);font-weight:700;">${gTitle}</small></div>
          <button class="btn-ghost" id="btn-detail-back">${t('backToRoster')}</button>
        </div>
        <div class="general-detail-grid">
          <div class="general-detail-left">
            <div class="general-detail-portrait-wrap">
              <img class="general-detail-portrait portrait-decoded" src="${detailPortraitSrc}" alt="${gName}" decoding="sync" />
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:5px; justify-content:center; width:100%;">
              <span class="pill" style="border-color:${facObj?.color || '#d4a853'}; color:${facObj?.color || '#fde047'};">${facName}</span>
              <span class="pill pill-gold">Lv.${gs?.level || 1}</span>
              <span class="pill">${roleLabel(gm.govRole)}</span>
            </div>
            <div style="width:100%; font-size:11px; color:var(--ink-muted); text-align:center;">
              ${t('weaponLabel')}: <strong style="color:#fff6dc;">${gWeapon}</strong>
            </div>
            <div style="width:100%;">
              <div style="display:flex; justify-content:space-between; font-size:10.5px; color:var(--ink-muted); margin-bottom:3px;">
                <span>${t('meritLabel')} ${gs?.xp || 0}${nextXp ? ` / ${nextXp}` : t('maxLvTag')}</span>
                <span style="color:#86efac;">+${Math.round((bonus.atkBonus || 0) * 100)}% ${t('atkDefBonus')}</span>
              </div>
              <div class="merit-bar-track"><div class="merit-bar-fill" style="width:${xpPct}%;"></div></div>
            </div>
          </div>

          <div class="general-detail-right">
            <div class="detail-section">
              <div class="detail-section-title">${t('aptitudeLabel')}</div>
              <div style="display:flex; flex-wrap:wrap; gap:5px;">${renderAptBadgesHtml(gm, true)}</div>
            </div>

            <div class="detail-section">
              <div class="detail-section-title">${t('equipSlotTitle')}</div>
              ${(() => {
                const eqItem = getGeneralEquippedItem(g, gs.id);
                if (eqItem) {
                  const iName = tData('items', eqItem.id, 'name', eqItem.name);
                  const iDesc = tData('items', eqItem.id, 'desc', eqItem.desc);
                  return `
                    <div class="equip-slot-row">
                      <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                        <div class="item-icon-box" style="width:38px;height:38px;"><img src="${eqItem.img}" alt="${iName}" /></div>
                        <div style="min-width:0;">
                          <div style="font-size:12px;font-weight:800;color:${eqItem.tier === 'gold' ? '#fde047' : '#93c5fd'};">${iName}</div>
                          <div style="font-size:11px;color:#e7e5e4;line-height:1.3;">${iDesc}</div>
                        </div>
                      </div>
                      <div style="display:flex;gap:5px;flex-shrink:0;">
                        <button class="btn-ghost" id="btn-detail-equip-change" style="padding:3px 8px;font-size:11px;">${t('equipChange')}</button>
                        <button class="btn-danger" id="btn-detail-equip-unequip" style="padding:3px 8px;font-size:11px;">${t('equipUnequip')}</button>
                      </div>
                    </div>
                  `;
                }
                return `
                  <div class="equip-slot-row">
                    <span style="font-size:12px;color:var(--ink-muted);">${t('equipEmpty')}</span>
                    <button class="btn-ghost" id="btn-detail-equip-change" style="padding:3px 9px;font-size:11px;">${t('equipChange')}</button>
                  </div>
                `;
              })()}
            </div>

            <div class="detail-section">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span class="detail-section-title">${t('autoSkillLabel')} ${autoName}</span>
                <span class="pill" style="font-size:10px;">CD ${gm.autoSkill?.cd || 6}s</span>
              </div>
              <div style="font-size:12px; color:#fff6dc; line-height:1.45;">${autoDesc}</div>
              ${autoEvoDesc ? `<div class="detail-evo-row ${bonus.skillEvo ? 'unlocked' : ''}">
                ${bonus.skillEvo ? `<strong>${t('evoUnlocked')}</strong> ` : ''}${autoEvoDesc}
              </div>` : ''}
            </div>

            <div class="detail-section">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span class="detail-section-title">${t('ultSkillLabel')} ${ultName}</span>
                <span class="pill pill-gold" style="font-size:10px;">${t('gaugeFull')}</span>
              </div>
              ${ultQuote ? `<div style="font-size:11.5px; color:var(--gold-soft); font-style:italic;">${getLang() === 'en' ? `"${ultQuote}"` : `「${ultQuote}」`}</div>` : ''}
              <div style="font-size:12px; color:#fff6dc; line-height:1.45;">${ultDesc}</div>
              ${ultEvoDesc ? `<div class="detail-evo-row ${bonus.ultEvo ? 'unlocked' : ''}">
                ${bonus.ultEvo ? `<strong>${t('evoUnlocked')}</strong> ` : ''}${ultEvoDesc}
              </div>` : ''}
            </div>

            <div class="detail-section">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="detail-section-title">${t('passiveLabel')} · ${passName}</span>
                ${(() => {
                  if (gs.branchTalent) {
                    const rolePool = BRANCH_TALENTS[gm.role || 'warrior'] || BRANCH_TALENTS.warrior;
                    const tObj = rolePool.find((x) => x.id === gs.branchTalent);
                    const tNm = tObj ? tData('talents', tObj.id, 'name', tObj.name) : gs.branchTalent;
                    return `<span class="pill pill-gold" style="font-size:10px;">Lv.3 ${tNm}</span>`;
                  }
                  if (bonus.level >= 3) {
                    return `<button id="btn-detail-choose-branch" class="btn-primary" style="padding:2px 8px;font-size:10.5px;">${t('branchPendingHint')}</button>`;
                  }
                  return `<span class="pill" style="font-size:10px;">Lv.3 ${tPair('分支天賦', 'Branch Talent')}</span>`;
                })()}
              </div>
              <div style="font-size:12px; color:#fff6dc; line-height:1.45;">${passDesc}</div>
              ${govDesc ? `<div class="detail-section-title" style="margin-top:4px;">${t('governorLabel')}</div>
              <div style="font-size:12px; color:#fde68a; line-height:1.45;">${govDesc}</div>` : ''}
            </div>
          </div>
        </div>
        <div class="modal-footer" style="justify-content:space-between; align-items:center;">
          <span style="font-size:12px; color:var(--ink-muted);">${t('stationedAt')}<strong style="color:#fff6dc;">${cityName}</strong></span>
          <div style="display:flex; gap:8px;">
            <button class="btn-primary" id="btn-detail-assign">${icon('castle', 14)} ${t('assignGovernor')}</button>
          </div>
        </div>
      `, { wide: true });

      document.getElementById('btn-detail-equip-change')?.addEventListener('click', () => {
        SFX.click();
        openEquipPickerForGeneral(gs.id, () => renderRoster());
      });
      document.getElementById('btn-detail-equip-unequip')?.addEventListener('click', () => {
        SFX.click();
        const r = unequipGeneralItem(g, gs.id);
        if (r.ok) { showToast(r.toast); saveGame(); renderRoster(); }
        else showToast(r.error);
      });
      document.getElementById('btn-detail-choose-branch')?.addEventListener('click', () => {
        SFX.click();
        openPendingBranchTalentModal(() => renderRoster());
      });
      document.getElementById('btn-detail-back')?.addEventListener('click', () => {
        inspectingGid = null;
        SFX.click();
        renderRoster();
      });
      document.getElementById('btn-detail-close')?.addEventListener('click', () => {
        inspectingGid = null;
        SFX.click();
        renderRoster();
      });
      document.getElementById('btn-detail-assign')?.addEventListener('click', () => {
        pickingCityForGid = inspectingGid;
        inspectingGid = null;
        SFX.click();
        renderRoster();
      });
      });
      return;
    }

    const cards = myGens.map((gs) => {
      const gm = getGeneralMeta(gs.id);
      const bonus = getGeneralLevelBonus(gs);
      const nextXp = gs.level < GENERAL_MAX_LEVEL ? GENERAL_XP_CURVE[gs.level + 1] : null;
      const gName = tData('generals', gm.id, 'name', gm.name);
      const cityName = gs.cityId && g.cities[gs.cityId] ? tData('cities', gs.cityId, 'name', g.cities[gs.cityId].name) : t('standby');
      const autoName = tData('generals', gm.id, 'autoName', gm.autoSkill?.name || '');
      const ultName = tData('generals', gm.id, 'ultName', gm.ultSkill?.name || '');
      return `
        <div class="roster-card roster-card-clickable" data-inspect-gen="${gs.id}">
          <img class="roster-avatar" src="${gm.avatarImg || gm.cardImg || './assets/avatars/caocao.webp'}" alt="${gName}" />
          <div style="flex:1; min-width:0;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
              <strong style="color:var(--gold-soft);">${gName} <small>Lv.${gs.level}</small></strong>
              <span class="pill" style="font-size:10px;">${roleLabel(gm.govRole)}</span>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:3px; margin:3px 0;">
              ${renderAptBadgesHtml(gm)}
            </div>
            <div style="font-size:11px; color:var(--ink-muted);">
              ${t('meritLabel')} ${gs.xp || 0}${nextXp ? `/${nextXp}` : t('maxLvTag')}｜+${Math.round((bonus.atkBonus || 0) * 100)}% ${t('atkDefBonus')}
              ${gs.defeatedThisSeason ? `｜<span style="color:#fca5a5;">${t('restThisSeason')}</span>` : ''}
            </div>
            <div style="font-size:11px; margin-top:2px;">
              ${bonus.skillEvo ? `<span style="color:#86efac;">${t('skillEvoTag')}</span> ` : ''}${autoName} ／ ${bonus.ultEvo ? `<span style="color:#fde047;">${t('ultEvoTag')}</span> ` : ''}${ultName}
            </div>
            <div style="margin-top:5px; display:flex; align-items:center; justify-content:space-between; gap:6px;">
              <span style="font-size:11px; color:var(--ink-muted);">${t('stationedAt')}<strong style="color:#fff6dc;">${cityName}</strong></span>
              <button class="btn-ghost" data-change-city="${gs.id}" style="padding:2px 8px; font-size:11px;">${t('assignGovernor')}</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('users', 16)} ${t('rosterTitle')} (${myGens.length})</div>
        <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
      </div>
      <div style="font-size:11.5px; color:var(--gold-soft); margin-bottom:8px;">${t('rosterClickHint')}</div>
      <div class="roster-grid">${cards}</div>
    `);

    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    modalBox.querySelectorAll('[data-inspect-gen]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-change-city]')) return;
        inspectingGid = card.dataset.inspectGen;
        SFX.click();
        renderRoster();
      });
    });
    modalBox.querySelectorAll('[data-change-city]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        pickingCityForGid = btn.dataset.changeCity;
        SFX.click();
        renderRoster();
      });
    });
  }
  renderRoster();
}

function openLogsModal() {
  const g = appState.game;
  const rows = (g.logs || []).map((l) => `<div style="padding:5px 0; border-bottom:1px solid rgba(212,168,83,0.16); font-size:12px;">${l}</div>`).join('');
  openModal(`
    <div class="modal-header">
      <div class="modal-title">${icon('scroll', 16)} ${t('logsTitle')}</div>
      <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
    </div>
    <div style="max-height:60dvh; overflow-y:auto;">${rows || tPair('尚無戰報', 'No entries yet')}</div>
  `);
  document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
}

// ================= 6. 出兵、未安撫閃擊確認、3×3 手動布陣 =================
function initiateAttackFlow(originCityId, targetCityId) {
  openDeployModal({ isAttack: true, originCityId, targetCityId });
}

function openDeployModal({ isAttack, originCityId, targetCityId, defenseInfo = null }) {
  const g = appState.game;
  const fac = g.playerFaction;
  const origin = g.cities[originCityId];
  const deployLimit = getDeployLimit(g, fac);
  const availGens = getAvailableFactionGenerals(g, fac);
  const specialUnits = getUnlockedSpecialUnits(g, fac);
  const allUnitKeys = ['infantry', 'cavalry', 'archer', ...specialUnits];

  const targets = isAttack ? origin.neighbors.filter((nid) => g.cities[nid].owner !== fac) : [targetCityId];
  let currentTargetId = targets.includes(targetCityId) ? targetCityId : targets[0];
  let selectedFormation = 'wedge';

  const presetSlots = FORMATIONS[selectedFormation].gridSlots;
  const originDeployInfo = getCityDeployableTroops(origin);
  const maxTroopsPool = isAttack ? originDeployInfo.deployable : (origin.troops + (origin.wounded || 0));
  const initialCount = Math.min(deployLimit, Math.max(1, Math.floor(maxTroopsPool / 100)));
  const perSquadDefault = Math.max(100, Math.min(250, Math.floor(maxTroopsPool / initialCount / 50) * 50));

  const squads = [];
  for (let i = 0; i < initialCount; i++) {
    const gen = availGens[i];
    const gid = gen ? gen.id : NPC_LIEUTENANT_IDS[i % NPC_LIEUTENANT_IDS.length];
    const gm = getGeneralMeta(gid);
    squads.push({
      generalId: gid,
      unitType: gm.defaultUnit || 'infantry',
      troops: perSquadDefault,
      slot: { ...presetSlots[i % presetSlots.length] },
    });
  }

  let activeSquadIdx = 0;
  let pickingGenForIdx = null;

  function renderDeployBody() {
    if (pickingGenForIdx !== null) {
      const sq = squads[pickingGenForIdx];
      const candidates = [
        ...availGens.map((ag) => ({ id: ag.id, level: ag.level, isNpc: false })),
        ...NPC_LIEUTENANT_IDS.map((nid, ni) => ({ id: nid, level: 1, isNpc: true, idx: ni })),
      ];
      openModal(`
        <div class="modal-header">
          <div class="modal-title">${icon('users', 16)} #${pickingGenForIdx + 1} ${t('pickGeneralTitle')}</div>
          <button class="btn-ghost" id="btn-pick-gen-back">${t('backToSquads')}</button>
        </div>
        <div class="pick-grid">
          ${candidates.map((cand) => {
            const gm = getGeneralMeta(cand.id);
            const gName = tData('generals', cand.id, 'name', gm.name);
            const usedByOther = squads.some((x, xi) => xi !== pickingGenForIdx && x.generalId === cand.id);
            return `
              <button class="pick-card ${sq.generalId === cand.id ? 'active' : ''}" data-pick-gen="${cand.id}" ${usedByOther ? 'disabled style="opacity:0.42;"' : ''}>
                <img class="roster-avatar" style="width:38px;height:38px;" src="${gm.avatarImg || gm.cardImg || './assets/avatars/caocao.webp'}" alt="${gName}" />
                <div style="min-width:0;">
                  <div style="font-size:12px;font-weight:800;color:var(--gold-soft);">${cand.isNpc ? gName : `${gName} Lv.${cand.level}`}</div>
                  <div style="display:flex;gap:2px;margin-top:2px;flex-wrap:wrap;">${renderAptBadgesHtml(gm)}</div>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      `, { closeOnBackdrop: isAttack });

      document.getElementById('btn-pick-gen-back')?.addEventListener('click', () => {
        pickingGenForIdx = null;
        SFX.click();
        renderDeployBody();
      });
      modalBox.querySelectorAll('[data-pick-gen]').forEach((btn) => {
        btn.addEventListener('click', () => {
          squads[pickingGenForIdx].generalId = btn.dataset.pickGen;
          pickingGenForIdx = null;
          SFX.click();
          renderDeployBody();
        });
      });
      return;
    }

    if (activeSquadIdx >= squads.length) activeSquadIdx = Math.max(0, squads.length - 1);
    const targetCity = g.cities[currentTargetId];
    const foodCost = calcBattleFoodCost(g, originCityId, squads, isAttack);
    const totalUsed = squads.reduce((s, q) => s + q.troops, 0);
    const totalCommon = squads.reduce((s, q) => s + calcSquadCommonUsed(q), 0);
    const remainingCommon = Math.max(0, maxTroopsPool - totalCommon);

    const slotMap = new Map();
    squads.forEach((sq, idx) => slotMap.set(`${sq.slot.row},${sq.slot.col}`, idx));

    let gridHtml = '';
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const occIdx = slotMap.get(`${r},${c}`);
        const isOcc = occIdx !== undefined;
        const sq = isOcc ? squads[occIdx] : null;
        const gm = sq ? getGeneralMeta(sq.generalId) : null;
        const isSel = isOcc && occIdx === activeSquadIdx;
        gridHtml += `
          <button class="form-slot ${isOcc ? 'occupied' : ''}" data-slot="${r},${c}"
            style="${isSel ? 'box-shadow:0 0 0 2px #fde047;' : ''}">
            ${isOcc ? `<strong>#${occIdx + 1} ${tData('generals', sq.generalId, 'name', gm.name)}</strong><small>${tData('units', sq.unitType, 'name', UNIT_TYPES[sq.unitType]?.name || '')}</small>` : `<span style="color:var(--ink-muted);">${c === 2 ? t('frontRow') : c === 1 ? t('midRow') : t('backRow')}</span>`}
          </button>
        `;
      }
    }

    const squadRowsHtml = squads.map((sq, idx) => {
      const gm = getGeneralMeta(sq.generalId);
      const genObj = availGens.find((ag) => ag.id === sq.generalId);
      const curUnit = UNIT_TYPES[sq.unitType] || UNIT_TYPES.infantry;
      const curRatio = curUnit.ratio || 1;
      const curCommonCost = sq.troops * curRatio;
      const squadBudget = remainingCommon + curCommonCost;
      const unitBtns = allUnitKeys.map((uk) => {
        const uMeta = UNIT_TYPES[uk];
        const ratio = uMeta.ratio || 1;
        const aptLv = gm.aptitude?.[uMeta.baseClass] ?? 0;
        const aptInfo = APTITUDE_LABELS[aptLv] || APTITUDE_LABELS[0];
        const minReqCommon = 100 * ratio;
        const canSwitch = squadBudget >= minReqCommon;
        const ratioTag = ratio > 1 ? ` <small style="color:#fde68a;">${t('eliteCostTag')}</small>` : '';
        const uName = tData('units', uk, 'name', uMeta.name);
        return `
          <button class="unit-choice-btn ${sq.unitType === uk ? 'active' : ''}" data-sq-unit="${idx}:${uk}" ${!canSwitch ? 'disabled' : ''}>
            ${uName} <small style="opacity:0.85;">${aptInfo.grade}</small>${ratioTag}
          </button>
        `;
      }).join('');

      return `
        <div class="sidebar-card" data-sq-card="${idx}" style="cursor:pointer; padding:6px 8px; ${idx === activeSquadIdx ? 'border-color:var(--gold-bright);' : ''}">
          <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
            <span class="pill pill-gold">#${idx + 1}</span>
            <button class="btn-ghost" data-open-gen-pick="${idx}" style="padding:3px 8px; font-size:11.5px;">
              ${tData('generals', sq.generalId, 'name', gm.name)}${genObj ? ` Lv.${genObj.level}` : ' (NPC)'} ▾
            </button>
            <div class="stepper-group">
              <button class="step-btn" data-sq-step="${idx}:-50" ${sq.troops <= 100 ? 'disabled' : ''}>-50</button>
              <span class="step-val">${sq.troops}</span>
              <button class="step-btn" data-sq-step="${idx}:50" ${(() => { const add = Math.min(50, 500 - sq.troops); return (sq.troops >= 500 || remainingCommon < add * curRatio) ? 'disabled' : ''; })()}>+50</button>
            </div>
            ${curRatio > 1 ? `<span style="font-size:10.5px; color:#fde68a;">${tPair(`耗 ${curCommonCost} 城兵`, `Uses ${curCommonCost}`)}</span>` : ''}
            ${squads.length > 1 ? `<button class="btn-ghost" data-remove-sq="${idx}" style="margin-left:auto;padding:3px 7px;font-size:11px;color:#fca5a5;border-color:rgba(239,68,68,0.45);">${t('removeSquad')}</button>` : ''}
          </div>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-top:3px;">
            <div class="unit-btn-row">${unitBtns}</div>
          </div>
        </div>
      `;
    }).join('');

    const prevModalScroll = modalBox.scrollTop || 0;
    const prevLeftScroll = modalBox.querySelector('.deploy-left-col')?.scrollTop || 0;
    const quickInfo = isAttack ? canQuickResolveBattle(g, originCityId, currentTargetId, squads) : { eligible: false, ratio: 0 };
    const originLoc = tData('cities', origin.id, 'name', origin.name);
    const targetCityObj = isAttack ? g.cities[currentTargetId] : null;
    const coalitionWarnHtml = (isAttack && targetCityObj?.isFinalCoalition)
      ? `<div class="coalition-prebattle-warn">${icon('flame', 13)} <strong>${tPair('終局決戰：敵軍 5 隊 Lv.9 滿編精銳（2,500 兵），建議備齊 5 隊與傳說名物再進攻！', 'Final Coalition: 5 Lv.9 elite squads (2,500 troops). Bring 5 full squads & Legendary gear!')}</strong></div>`
      : '';
    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('swords', 16)} ${isAttack ? `${originLoc} · ${t('deployFrom')}` : `${t('defendCity')} ${originLoc} (${getFactionName(g, defenseInfo.attackerFaction)})`}</div>
        ${isAttack ? `<button class="btn-ghost" id="btn-close-modal">${t('cancel')}</button>` : ''}
      </div>

      ${isAttack ? `
        <div style="display:flex; gap:6px; align-items:center; margin-bottom:6px; flex-wrap:wrap;">
          <span style="font-size:12px;">${t('targetLabel')}</span>
          ${targets.map((tid) => {
            const sc = isCityScouted(g, tid);
            const tc = g.cities[tid];
            return `
              <button class="unit-choice-btn ${tid === currentTargetId ? 'active' : ''}" data-atk-target="${tid}">
                ${tData('cities', tid, 'name', tc.name)} (Lv.${tc.level} · ${sc ? tc.troops : '???'})
              </button>
            `;
          }).join('')}
          <span class="pill" style="margin-left:auto;">${t('foodCostLabel')} ${foodCost}</span>
        </div>
      ` : `<div style="margin-bottom:6px; font-size:12.5px; color:#fde68a;">${tPair(`敵軍自 <strong>${g.cities[defenseInfo.originCityId]?.name}</strong> 進犯！可用守軍（含傷兵）：<strong>${maxTroopsPool}</strong>`, `Enemy attacking from <strong>${tData('cities', defenseInfo.originCityId, 'name', g.cities[defenseInfo.originCityId]?.name || '')}</strong>! Available defenders (incl. wounded): <strong>${maxTroopsPool}</strong>`)}</div>`}

      ${coalitionWarnHtml}
      ${(isAttack && originDeployInfo.overflow > 0) ? `<div class="transit-warn-text" style="margin-bottom:6px;">${tPair(`注意：本城溢兵 ${originDeployInfo.overflow} 不可出戰（出征上限 ${originDeployInfo.deployable}/${originDeployInfo.cap}），請擴建民居或調兵。`, `Note: ${originDeployInfo.overflow} overflow troops cannot attack (deployable cap ${originDeployInfo.deployable}/${originDeployInfo.cap}).`)}</div>` : ''}
      <div class="deploy-grid">
        <div class="deploy-left-col">
          <div style="display:flex; justify-content:space-between; align-items:center; position:sticky; top:0; background:#1d140d; padding:2px 0 4px; z-index:2;">
            <span style="font-size:12px; font-weight:800; color:var(--gold-soft);">${t('squadsLabel')} (${squads.length}/${deployLimit} · ${t('commonUsedLabel')} ${totalCommon}/${maxTroopsPool})</span>
            ${squads.length < deployLimit ? `<button id="btn-add-squad" class="btn-ghost" ${remainingCommon < 100 ? 'disabled' : ''} style="padding:2px 8px; font-size:11px; border-color:var(--gold-bright); color:var(--gold-bright);">${t('addSquad')}</button>` : ''}
          </div>
          ${squadRowsHtml}
        </div>
        <div class="deploy-right-col">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
              <span style="font-size:12px; font-weight:800; color:var(--gold-soft);">${t('manualGridTitle')}</span>
              <div style="display:flex; gap:4px;">
                ${Object.values(FORMATIONS).map((fm) => `<button class="btn-ghost" data-fm="${fm.id}" style="padding:2px 6px; font-size:11px; ${selectedFormation === fm.id ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">${tData('formations', fm.id, 'name', fm.name)}</button>`).join('')}
              </div>
            </div>
            <div style="font-size:10.5px; color:var(--ink-muted); margin-top:2px;">${t('manualGridHint')}</div>
            <div class="formation-grid-3x3">${gridHtml}</div>
          </div>
          ${(() => {
            if (!isAttack || !targetCityObj) return '';
            const scouted = isCityScouted(g, currentTargetId);
            if (!scouted) {
              return `<div class="enemy-garrison-list"><div style="font-size:11px; color:#94a3b8;">${tPair('敵軍守城情報未明（可於大地圖派斥候偵查）', 'Enemy garrison unknown (Scout on World Map)')}</div></div>`;
            }
            const eSquads = buildEnemyDefenderSquads(g, currentTargetId);
            return `
              <div class="enemy-garrison-list">
                <div style="font-size:11px; font-weight:800; color:#7dd3fc; margin-bottom:4px;">${tPair('敵軍守城編隊（斥候情報）', 'Enemy Garrison (Scouted)')}</div>
                ${eSquads.map((es) => {
                  const egm = getGeneralMeta(es.generalId);
                  const eName = tData('generals', es.generalId, 'name', egm.name);
                  const eLv = es.forceLevel || g.generals?.[es.generalId]?.level || 1;
                  return `<div class="enemy-garrison-row"><span>${eName} Lv.${eLv}</span><strong>${es.troops}${tPair('兵', '')}</strong></div>`;
                }).join('')}
              </div>
            `;
          })()}
          <div class="deploy-actions-inline" style="flex-wrap:wrap;">
            ${isAttack ? `<button id="btn-deploy-cancel" class="btn-ghost">${t('backToMap')}</button>` : ''}
            ${isAttack && quickInfo.blockedFog ? `<button class="btn-ghost" disabled style="opacity:0.65;border-color:#94a3b8;color:#94a3b8;">${tPair('速戰鎖定（請先偵查）', 'Quick Resolve Locked (Scout First)')}</button>` : ''}
            ${isAttack && quickInfo.eligible ? `<button id="btn-quick-resolve" class="btn-primary">${t('quickResolve')} (${quickInfo.ratio.toFixed(1)}x)</button>` : ''}
            <button id="btn-launch-battle" class="btn-danger">${icon('swords', 14)} ${t('launchBattle')}</button>
          </div>
        </div>
      </div>
    `, { closeOnBackdrop: isAttack });

    if (prevModalScroll > 0) modalBox.scrollTop = prevModalScroll;
    const newLeftCol = modalBox.querySelector('.deploy-left-col');
    if (newLeftCol && prevLeftScroll > 0) newLeftCol.scrollTop = prevLeftScroll;

    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    document.getElementById('btn-deploy-cancel')?.addEventListener('click', closeModal);

    modalBox.querySelectorAll('[data-atk-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentTargetId = btn.dataset.atkTarget;
        SFX.click();
        renderDeployBody();
      });
    });

    modalBox.querySelectorAll('[data-sq-card]').forEach((c) => {
      c.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        activeSquadIdx = parseInt(c.dataset.sqCard, 10);
        renderDeployBody();
      });
    });

    modalBox.querySelectorAll('[data-open-gen-pick]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        pickingGenForIdx = parseInt(btn.dataset.openGenPick, 10);
        SFX.click();
        renderDeployBody();
      });
    });

    modalBox.querySelectorAll('[data-sq-unit]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const [idxStr, uk] = btn.dataset.sqUnit.split(':');
        const idx = parseInt(idxStr, 10);
        const sq = squads[idx];
        const oldCost = calcSquadCommonUsed(sq);
        const newRatio = UNIT_TYPES[uk]?.ratio || 1;
        const budget = remainingCommon + oldCost;
        const maxAff = Math.floor(budget / newRatio / 50) * 50;
        if (maxAff < 100) {
          const uName = tData('units', uk, 'name', UNIT_TYPES[uk]?.name || uk);
          showToast(tPair(`${uName}須消耗 ${100 * newRatio} 城兵（目前可用額度 ${budget}）`, `${uName} requires ${100 * newRatio} garrison troops (available: ${budget})`));
          return;
        }
        sq.unitType = uk;
        if (sq.troops * newRatio > budget) {
          sq.troops = Math.max(100, Math.min(500, maxAff));
          showToast(tPair(`已依 2:1 耗兵自動調整為 ${sq.troops} 精銳（耗 ${sq.troops * newRatio} 城兵）`, `Auto-adjusted to ${sq.troops} elite troops at 2:1 cost (${sq.troops * newRatio} garrison)`));
        }
        SFX.click();
        renderDeployBody();
      });
    });

    modalBox.querySelectorAll('[data-sq-step]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const [idxStr, deltaStr] = btn.dataset.sqStep.split(':');
        const idx = parseInt(idxStr, 10);
        const delta = parseInt(deltaStr, 10);
        const ratio = UNIT_TYPES[squads[idx].unitType]?.ratio || 1;
        if (delta > 0) {
          const add = Math.min(delta, 500 - squads[idx].troops);
          if (add <= 0 || remainingCommon < add * ratio) return;
          squads[idx].troops += add;
        } else {
          if (squads[idx].troops <= 100) return;
          squads[idx].troops = Math.max(100, squads[idx].troops + delta);
        }
        SFX.click();
        renderDeployBody();
      });
    });

    modalBox.querySelectorAll('[data-remove-sq]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (squads.length <= 1) return;
        const idx = parseInt(btn.dataset.removeSq, 10);
        squads.splice(idx, 1);
        activeSquadIdx = Math.min(activeSquadIdx, squads.length - 1);
        SFX.click();
        renderDeployBody();
      });
    });

    document.getElementById('btn-add-squad')?.addEventListener('click', () => {
      if (squads.length >= deployLimit || remainingCommon < 100) return;
      const usedGens = new Set(squads.map((s) => s.generalId));
      const freeGen = availGens.find((ag) => !usedGens.has(ag.id));
      const freeNpc = NPC_LIEUTENANT_IDS.find((nid) => !usedGens.has(nid)) || NPC_LIEUTENANT_IDS[squads.length % NPC_LIEUTENANT_IDS.length];
      const gid = freeGen ? freeGen.id : freeNpc;
      const gm = getGeneralMeta(gid);
      const usedSlots = new Set(squads.map((s) => `${s.slot.row},${s.slot.col}`));
      let freeSlot = FORMATIONS[selectedFormation].gridSlots.find((sl) => !usedSlots.has(`${sl.row},${sl.col}`));
      if (!freeSlot) {
        for (let r = 0; r < 3 && !freeSlot; r++) {
          for (let c = 0; c < 3 && !freeSlot; c++) {
            if (!usedSlots.has(`${r},${c}`)) freeSlot = { row: r, col: c };
          }
        }
      }
      squads.push({
        generalId: gid,
        unitType: gm.defaultUnit || 'infantry',
        troops: 100,
        slot: freeSlot ? { ...freeSlot } : { row: 1, col: 1 },
      });
      activeSquadIdx = squads.length - 1;
      SFX.click();
      renderDeployBody();
    });

    modalBox.querySelectorAll('[data-fm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedFormation = btn.dataset.fm;
        const slots = FORMATIONS[selectedFormation].gridSlots;
        squads.forEach((sq, i) => { sq.slot = { ...slots[i % slots.length] }; });
        SFX.click();
        renderDeployBody();
      });
    });

    modalBox.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [r, c] = btn.dataset.slot.split(',').map(Number);
        const existingIdx = squads.findIndex((sq) => sq.slot.row === r && sq.slot.col === c);
        if (existingIdx !== -1 && existingIdx !== activeSquadIdx) {
          const tmp = { ...squads[activeSquadIdx].slot };
          squads[activeSquadIdx].slot = { row: r, col: c };
          squads[existingIdx].slot = tmp;
        } else {
          squads[activeSquadIdx].slot = { row: r, col: c };
        }
        SFX.click();
        renderDeployBody();
      });
    });

    document.getElementById('btn-quick-resolve')?.addEventListener('click', () => {
      const val = validateDeployment(g, originCityId, squads, true);
      if (!val.ok) return showToast(val.error);
      g.orders = Math.max(0, (g.orders ?? 1) - 1);
      g.treasuries[fac].food = Math.max(0, g.treasuries[fac].food - val.foodCost);
      const battleContext = {
        mode: 'attack',
        isAttack: true,
        originCityId,
        enemyOriginCityId: null,
        targetCityId: currentTargetId,
        enemyFaction: targetCity.owner,
        playerSquads: squads,
        foodCost: val.foodCost,
        isBlitzFromUnpacified: false,
      };
      const report = executeQuickResolveBattle(g, battleContext);
      if (!appState.firstSiegeTracked) {
        appState.firstSiegeTracked = true;
        Platform.trackEvent('FirstSiege_Win', { quickResolve: true });
      }
      saveGame();
      SFX.win();
      closeModal();
      const lines = (report.lines || []).map((m) => `<li style="margin-bottom:4px;">${m}</li>`).join('');
      openModal(`
        <div class="modal-header">
          <div class="modal-title" style="color:#86efac;">${t('quickWinTitle')}</div>
        </div>
        <ul style="margin:6px 0 12px 18px; font-size:12.5px; line-height:1.55;">${lines}</ul>
        <div class="modal-footer">
          <button id="btn-qr-continue" class="btn-primary">${t('continueCampaign')}</button>
        </div>
      `, { closeOnBackdrop: false });
      document.getElementById('btn-qr-continue')?.addEventListener('click', () => {
        closeModal();
        if (g.gameOver) { openGameOverModal(); return; }
        if (report.promotion) openPromotionModal(report.promotion, () => renderWorldMap());
        else renderWorldMap();
      });
    });

    document.getElementById('btn-launch-battle')?.addEventListener('click', () => {
      const val = validateDeployment(g, originCityId, squads, isAttack);
      if (!val.ok) return showToast(val.error);

      if (isAttack) {
        g.orders = Math.max(0, (g.orders ?? 1) - 1);
        g.treasuries[fac].food = Math.max(0, g.treasuries[fac].food - val.foodCost);
      }

      const enemySquads = isAttack
        ? buildEnemyDefenderSquads(g, currentTargetId)
        : (defenseInfo.attackerSquads || buildEnemyAttackerSquads(g, defenseInfo));

      const config = isAttack ? {
        mode: 'attack',
        originCityId,
        targetCityId: currentTargetId,
        targetCityName: targetCity.name,
        enemyFaction: targetCity.owner,
        playerFormation: selectedFormation,
        enemyFormation: 'square',
        playerSquads: squads,
        enemySquads,
      } : {
        mode: 'defense',
        originCityId: defenseInfo.originCityId,
        targetCityId: originCityId,
        targetCityName: origin.name,
        enemyFaction: defenseInfo.attackerFaction,
        playerFormation: selectedFormation,
        enemyFormation: 'wedge',
        playerSquads: squads,
        enemySquads,
      };

      const battleContext = {
        mode: isAttack ? 'attack' : 'defense',
        isAttack,
        originCityId: isAttack ? originCityId : defenseInfo.originCityId,
        enemyOriginCityId: isAttack ? null : defenseInfo.originCityId,
        targetCityId: isAttack ? currentTargetId : originCityId,
        enemyFaction: isAttack ? targetCity.owner : defenseInfo.attackerFaction,
        playerSquads: squads,
        foodCost: val.foodCost,
        isBlitzFromUnpacified: false,
      };

      closeModal();
      const transTitle = config.isColdOpen ? tPair('虎牢關', 'Hulao Pass') : tData('cities', config.targetCityId, 'name', config.targetCityName);
      runInkTransition(tPair('鳴鼓出征', 'Sound the Drums'), transTitle, isAttack ? tPair('破城奪關・勢如破竹', 'Breach the Gates!') : tPair('固守城池・禦敵於外', 'Hold the Walls!'), () => launchBattle(g, config, battleContext));
    });
  }

  renderDeployBody();
}

// ================= 7. 2.5D 橫屏戰場執行與渲染 =================
function launchBattle(stateRef, config, battleContext) {
  cleanupActiveViews();
  appState.screen = 'battle';
  appState.battleContext = battleContext;
  SFX.setBgm('battle');

  const engine = createBattleEngine(stateRef, {
    ...config,
    onPhase2Trigger: (eng) => {
      SFX.warn();
      openCoalitionPhase2Modal(eng);
    },
  });
  appState.battleEngine = engine;

  screenRoot.innerHTML = `
    <section class="battle-screen">
      <canvas id="battle-canvas" class="battle-canvas"></canvas>

      <div class="battle-top-hud">
        <div class="battle-left-col">
          <div class="battle-fort-card">
            <div class="fort-bar-wrap">
              <div class="fort-bar-label">
                <span>${config.mode === 'attack' ? t('ourCamp') : t('enemyCamp')}</span>
                <span id="hud-att-hp">${Math.round(engine.forts.attacker.hp)}</span>
              </div>
              <div class="fort-bar-track"><div id="hud-att-bar" class="fort-bar-fill" style="width:100%; background:#3b82f6;"></div></div>
            </div>
          </div>
          <div id="hud-battle-buffs" class="battle-buff-list"></div>
        </div>

        <div class="battle-timer-pill">
          <div style="font-size:10px; color:var(--ink-muted);">${t('grainTimer')}</div>
          <div id="hud-battle-time" class="battle-timer-val">${engine.timeLeft.toFixed(1)}s</div>
        </div>

        <div class="battle-fort-card">
          <div class="fort-bar-wrap">
            <div class="fort-bar-label">
              <span>${config.isColdOpen ? tPair('虎牢關', 'Hulao Pass') : tData('cities', config.targetCityId, 'name', config.targetCityName)}</span>
              <span id="hud-def-hp">${Math.round(engine.forts.defender.hp)}</span>
            </div>
            <div class="fort-bar-track"><div id="hud-def-bar" class="fort-bar-fill" style="width:100%; background:#ef4444;"></div></div>
          </div>
          <button id="btn-battle-tactic" class="btn-ghost" style="padding:4px 8px; font-size:11px; border-color:var(--gold-bright); color:var(--gold-bright);">${t('tacticGenerals')}</button>
          <button id="btn-battle-pause" class="btn-ghost" style="padding:4px 8px; font-size:11px;">${t('pause')}</button>
          <button id="btn-battle-speed" class="btn-ghost" style="padding:4px 8px; font-size:11px;">1x</button>
          <button id="btn-battle-mute" class="btn-icon" style="width:28px; height:28px;">${icon(SFX.muted ? 'volumeX' : 'volume2', 13)}</button>
        </div>
      </div>

      ${config.isColdOpen ? `
        <div class="cold-open-banner">
          <span>${t('coldOpenBanner')}</span>
          <button id="btn-skip-coldopen" class="btn-ghost" style="padding:3px 9px; font-size:11px;">${t('skipTutorial')}</button>
        </div>
      ` : ''}

      <div class="battle-bottom-cluster">
        <div class="gauge-bar-box">
          <span style="font-size:11px; font-weight:800; color:var(--gold-soft);">${t('gaugeLabel')}</span>
          <div class="gauge-track"><div id="hud-gauge-fill" class="gauge-fill" style="width:0%;"></div></div>
          <span id="hud-gauge-val" style="font-size:11px; font-weight:900; min-width:34px; text-align:right;">0%</span>
        </div>
        <div class="battle-controls-row">
          <div id="ult-portraits" class="ult-portraits"></div>
        </div>
      </div>
    </section>
  `;

  const canvas = document.getElementById('battle-canvas');
  const renderer = createBattleRenderer(canvas);
  appState.battleRenderer = renderer;

  const btnTactic = document.getElementById('btn-battle-tactic');
  btnTactic?.addEventListener('click', () => {
    const nextMode = engine.tacticMode === 'generals' ? 'fort' : 'generals';
    engine.setTacticMode(nextMode);
    btnTactic.textContent = nextMode === 'fort' ? t('tacticFort') : t('tacticGenerals');
    btnTactic.style.borderColor = nextMode === 'fort' ? '#fca5a5' : 'var(--gold-bright)';
    btnTactic.style.color = nextMode === 'fort' ? '#fca5a5' : 'var(--gold-bright)';
    SFX.click();
  });

  const btnPause = document.getElementById('btn-battle-pause');
  btnPause?.addEventListener('click', () => {
    engine.paused = !engine.paused;
    btnPause.textContent = engine.paused ? t('resume') : t('pause');
    SFX.click();
  });

  const btnSpeed = document.getElementById('btn-battle-speed');
  btnSpeed?.addEventListener('click', () => {
    engine.speed = engine.speed === 1 ? 2 : 1;
    btnSpeed.textContent = `${engine.speed}x`;
    SFX.click();
  });

  document.getElementById('btn-battle-mute')?.addEventListener('click', () => {
    SFX.toggleMute();
    document.getElementById('btn-battle-mute').innerHTML = icon(SFX.muted ? 'volumeX' : 'volume2', 13);
  });

  document.getElementById('btn-skip-coldopen')?.addEventListener('click', () => {
    engine.finished = true;
    cleanupActiveViews();
    finishColdOpen(true);
  });



  // 渲染我方非 NPC 武將大絕頭像按鈕
  const ultWrap = document.getElementById('ult-portraits');
  const playerHeroUnits = engine.units.filter((u) => u.isPlayer && !u.isNpc);
  ultWrap.innerHTML = playerHeroUnits.map((u) => {
    const gm = getGeneralMeta(u.generalId);
    return `
      <button class="ult-card" data-ult-gid="${u.generalId}">
        <img src="${gm.avatarImg || gm.cardImg || './assets/avatars/caocao.webp'}" alt="${u.name}" />
        <div class="ult-card-name">${tData('generals', u.generalId, 'name', u.name)}</div>
      </button>
    `;
  }).join('');

  ultWrap.querySelectorAll('[data-ult-gid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gid = btn.dataset.ultGid;
      const res = engine.castUltimate(gid);
      if (res && res.general) {
        SFX.ult();
        playUltCutin(res.general, res.desc);
      }
    });
  });

  const attHpEl = document.getElementById('hud-att-hp');
  const attBarEl = document.getElementById('hud-att-bar');
  const defHpEl = document.getElementById('hud-def-hp');
  const defBarEl = document.getElementById('hud-def-bar');
  const timeEl = document.getElementById('hud-battle-time');
  let lastLowGrainSec = -1;
  const gaugeFill = document.getElementById('hud-gauge-fill');
  const gaugeVal = document.getElementById('hud-gauge-val');
  const buffsEl = document.getElementById('hud-battle-buffs');
  let lastBuffHtml = '';

  appState.battleLastTs = 0;

  function frame(ts) {
    if (appState.screen !== 'battle') return;
    if (!appState.battleLastTs) appState.battleLastTs = ts;
    const dt = Math.min(0.05, (ts - appState.battleLastTs) / 1000);
    appState.battleLastTs = ts;

    if (!isTransitioning) engine.tick(dt);
    renderer.render(engine);

    // 同步 HUD
    attHpEl.textContent = Math.max(0, Math.round(engine.forts.attacker.hp));
    attBarEl.style.width = `${Math.max(0, (engine.forts.attacker.hp / engine.forts.attacker.maxHp) * 100)}%`;
    defHpEl.textContent = Math.max(0, Math.round(engine.forts.defender.hp));
    defBarEl.style.width = `${Math.max(0, (engine.forts.defender.hp / engine.forts.defender.maxHp) * 100)}%`;
    timeEl.textContent = `${Math.max(0, engine.timeLeft).toFixed(1)}s`;
    const lowGrain = engine.timeLeft > 0 && engine.timeLeft <= 5.0;
    timeEl.classList.toggle('low-grain-pulse', lowGrain);
    const secCeil = Math.ceil(engine.timeLeft);
    if (lowGrain && secCeil !== lastLowGrainSec) {
      lastLowGrainSec = secCeil;
      SFX.warn();
    }

    const gPct = Math.min(100, Math.round(engine.gauge));
    gaugeFill.style.width = `${gPct}%`;
    gaugeVal.textContent = `${gPct}%`;

    if (buffsEl) {
      const nextBuffHtml = (engine.activeBuffBanners || []).map((b) => `
        <div class="battle-buff-pill" style="border-left-color:${b.color};">
          <strong>${b.title}</strong>
          <span>${b.desc}</span>
          <span class="battle-buff-time">${Math.max(0, b.life).toFixed(1)}s</span>
        </div>
      `).join('');
      if (nextBuffHtml !== lastBuffHtml) {
        lastBuffHtml = nextBuffHtml;
        buffsEl.innerHTML = nextBuffHtml;
      }
    }



    ultWrap.querySelectorAll('[data-ult-gid]').forEach((btn) => {
      const u = engine.units.find((x) => x.isPlayer && x.generalId === btn.dataset.ultGid);
      const canCast = Boolean(u && u.alive && engine.gauge >= 100);
      btn.disabled = !canCast;
      btn.classList.toggle('ready', canCast);
    });

    if (engine.finished) {
      appState.battleRaf = null;
      const outcome = engine.getOutcome();
      setTimeout(() => onBattleFinished(outcome), 650);
      return;
    }

    appState.battleRaf = requestAnimationFrame(frame);
  }

  updateLandscapeGate();
  appState.battleRaf = requestAnimationFrame(frame);
}

function onBattleFinished(outcome) {
  if (appState.battleContext?.isColdOpen) {
    finishColdOpen();
    return;
  }

  const g = appState.game;
  const ctx = appState.battleContext;
  const report = resolveBattleResult(g, ctx, outcome);
  if (!appState.firstSiegeTracked) {
    appState.firstSiegeTracked = true;
    Platform.trackEvent(outcome.playerWon ? 'FirstSiege_Win' : 'FirstSiege_Loss', { city: ctx.targetCityId });
  }
  saveGame();

  if (outcome.playerWon) SFX.win();
  else SFX.lose();

  const lines = (report.lines || []).map((m) => `<li style="margin-bottom:4px;">${m}</li>`).join('');

  openModal(`
    <div class="modal-header">
      <div class="modal-title" style="color:${outcome.playerWon ? '#86efac' : '#fca5a5'};">
        ${outcome.playerWon ? t('battleWinTitle') : t('battleLoseTitle')}
      </div>
    </div>
    <ul style="margin:6px 0 12px 18px; font-size:12.5px; line-height:1.55;">${lines}</ul>
    <div class="modal-footer">
      <button id="btn-battle-continue" class="btn-primary">${t('continueCampaign')}</button>
    </div>
  `, { closeOnBackdrop: false });

  document.getElementById('btn-battle-continue')?.addEventListener('click', () => {
    closeModal();
    if (g.gameOver) {
      openGameOverModal();
      return;
    }
    if (!ctx.isAttack) {
      const next = popNextPendingDefense(g, appState.pendingAiLogs);
      handleSeasonStepResult(next);
      return;
    }
    const goWorld = () => runInkTransition(outcome.playerWon ? tPair('凱旋班師', 'Return to Map') : tPair('整軍撤退', 'Regroup & Retreat'), tSeasonLabel(g.season), outcome.playerWon ? tPair('乘勝追擊・一統中原', 'Press the Advantage') : tPair('重整軍備・再圖天下', 'Regroup & Rebuild'), () => renderWorldMap());
    if (report.promotion) {
      openPromotionModal(report.promotion, goWorld);
    } else {
      goWorld();
    }
  });
}


function openPromotionModal(rank, onDone) {
  SFX.win();
  const rTitle = tData('ranks', rank.tier, 'title', rank.title);
  const rDesc = tData('ranks', rank.tier, 'desc', rank.desc);
  openModal(`
    <div class="modal-header">
      <div class="modal-title" style="color:var(--gold-bright);">${icon('crown', 17)} ${t('promoTitle')}</div>
    </div>
    <img class="promo-event-img" src="./assets/events/rank-promotion.webp" alt="${rTitle}" />
    <div class="sidebar-card" style="margin-bottom:10px;">
      <div style="font-size:15px; font-weight:900; color:var(--gold-bright);">${tPair(`晉升官階：【${rTitle}】`, `Promoted to: ${rTitle}`)}</div>
      <div style="font-size:12.5px; color:var(--ink-text); line-height:1.55;">
        ${tPair(
          `${rDesc}。出征軍令上限永久提升至 <strong>${rank.maxOrders}</strong> 枚（本季立刻 <strong>+1 軍令</strong>），另賜軍資 <strong>+${rank.rewardGold} 銅錢</strong>！`,
          `${rDesc}. Max Military Orders increased to <strong>${rank.maxOrders}</strong> (<strong>+1 Order</strong> now) &amp; Reward <strong>+${rank.rewardGold} Gold</strong>!`
        )}
      </div>
    </div>
    <div class="modal-footer" style="flex-wrap:wrap;">
      ${(rank.minCities >= 6) ? `<button id="btn-promo-share" class="btn-ghost">${t('export916')}</button>` : ''}
      <button id="btn-promo-ok" class="btn-primary">${t('promoAccept')}</button>
    </div>
  `, { closeOnBackdrop: false });
  document.getElementById('btn-promo-share')?.addEventListener('click', () => {
    SFX.click();
    if (appState.game) openShareCardPreviewModal(computeHallOfFameSummary(appState.game), { isGameOver: false });
  });
  document.getElementById('btn-promo-ok')?.addEventListener('click', () => {
    SFX.click();
    closeModal();
    if (onDone) onDone();
  });
}

function openFinalCoalitionModal(coreCity) {
  const cName = tData('cities', coreCity.id, 'name', coreCity.name);
  SFX.warn();
  openModal(`
    <div class="modal-header">
      <div class="modal-title" style="color:#fca5a5;">${icon('flame', 16)} ${t('coalitionTitle')}</div>
    </div>
    <div style="text-align:center;">
      <img src="./assets/events/final-coalition.webp" alt="${t('coalitionTitle')}" style="width:100%;max-height:220px;object-fit:cover;border-radius:8px;border:1px solid rgba(239,68,68,0.6);margin-bottom:10px;" />
      <div style="font-size:14px;font-weight:900;color:#fde047;margin-bottom:6px;">
        ${tPair(`殘餘群雄於【${cName}】結盟死守！`, `Remaining Warlords Rally at ${cName}!`)}
      </div>
      <div style="font-size:12.5px;color:var(--ink-text);line-height:1.55;">
        ${tPair(
          `天下震動！剩餘五位 Lv.9 精銳名將率 2,500 頂級大軍死守 <strong>${cName}</strong>。只要正面擊潰天下聯軍，剩餘敵城將全數投降、瞬間一統十二名城！`,
          `Five Lv.9 elite commanders hold <strong>${cName}</strong> with 2,500 top-tier troops. Shatter the Grand Coalition and all remaining cities will surrender immediately!`
        )}
      </div>
    </div>
    <div class="modal-footer">
      <button id="btn-coalition-ok" class="btn-danger">${icon('swords', 14)} ${tPair('迎戰天下聯軍', 'Face the Coalition')}</button>
    </div>
  `, { closeOnBackdrop: false });
  document.getElementById('btn-coalition-ok')?.addEventListener('click', () => {
    SFX.click();
    closeModal();
    appState.selectedCityId = coreCity.id;
    renderWorldMap();
  });
}

function openCoalitionPhase2Modal(eng) {
  openModal(`
    <div class="modal-header">
      <div class="modal-title" style="color:#fca5a5;">${icon('flame', 16)} ${t('coalitionPhase2Title')}</div>
    </div>
    <div style="text-align:center;">
      <img src="./assets/events/final-coalition-phase2.webp" alt="${t('coalitionPhase2Title')}" style="width:100%;max-height:210px;object-fit:cover;border-radius:8px;border:1px solid rgba(239,68,68,0.65);margin-bottom:10px;" />
      <div style="font-size:13.5px;font-weight:900;color:#fde047;margin-bottom:6px;">
        ${tPair('軍糧殆盡・兩軍皆無退路！', 'Rations Exhausted — No Retreat!')}
      </div>
      <div style="font-size:12px;color:var(--ink-text);line-height:1.55;">
        ${tPair(
          '焚毀輜重、擂裂戰鼓！雙方部隊立即獲得 <strong>ATK +35%｜SPD +15%｜蓄氣 +25%</strong>，並獲得最後 <strong>+25 秒</strong> 死戰時限！',
          'Burn the grain carts! Both armies gain <strong>ATK +35%, SPD +15%, Gauge +25%</strong> for a final <strong>+25s</strong> deathmatch!'
        )}
      </div>
    </div>
    <div class="modal-footer">
      <button id="btn-phase2-go" class="btn-danger" style="width:100%;">${icon('swords', 14)} ${t('coalitionPhase2Btn')}</button>
    </div>
  `, { closeOnBackdrop: false });
  document.getElementById('btn-phase2-go')?.addEventListener('click', () => {
    SFX.click();
    closeModal();
    eng.activatePhase2();
  });
}

// ================= 8. 換季、多城防禦佇列、二選一動態事件 =================
function resolveOwnedDomesticCityId(g) {
  const fac = g.playerFaction;
  const sel = g.cities[appState.selectedCityId];
  if (sel && sel.owner === fac) return sel.id;
  const capId = FACTIONS[fac]?.capitalId;
  if (capId && g.cities[capId]?.owner === fac) return capId;
  const first = Object.values(g.cities).find((c) => c.owner === fac);
  return first ? first.id : null;
}

function handleEndSeason() {
  const g = appState.game;
  const prevSeason = g.season;
  appState.pendingAiLogs = [];
  const step = startEndSeason(g);
  handleSeasonStepResult(step, prevSeason);
}

function handleSeasonStepResult(step, prevSeason = null) {
  const g = appState.game;
  if (!step || step.type === 'gameover') {
    openGameOverModal();
    return;
  }

  if (step.type === 'defense') {
    appState.pendingAiLogs = step.aiLogs || [];
    const def = step.defense;
    const attFac = getFactionName(g, def.attackerFaction);
    const targetName = tData('cities', def.targetCityId, 'name', g.cities[def.targetCityId]?.name || '');
    const originName = tData('cities', def.originCityId, 'name', g.cities[def.originCityId]?.name || '');
    openModal(`
      <div class="modal-header">
        <div class="modal-title" style="color:#fca5a5;">${icon('flame', 16)} ${t('defenseAlertTitle')}: ${attFac} → ${targetName}</div>
      </div>
      <p style="font-size:13px; line-height:1.6;">
        ${tPair(
          `敵軍自 <strong>${originName}</strong> 出兵攻打我方 <strong>${targetName}</strong>！請立即編組守軍迎戰（本城傷兵亦可參與防守）。`,
          `Enemy marched from <strong>${originName}</strong> to attack <strong>${targetName}</strong>! Assemble your defenders (wounded troops can also defend).`
        )}
      </p>
      <div class="modal-footer">
        <button id="btn-go-defend" class="btn-danger">${icon('swords', 14)} ${t('defenseAlertBtn')}</button>
      </div>
    `, { closeOnBackdrop: false });
    document.getElementById('btn-go-defend')?.addEventListener('click', () => {
      closeModal();
      openDeployModal({
        isAttack: false,
        originCityId: def.targetCityId,
        targetCityId: def.targetCityId,
        defenseInfo: def,
      });
    });
    return;
  }

  // 成功推進至下一季：統一先切入玩家選取中（或首府）的內城畫面，再播放 1.2s 動態光影換季過場
  Platform.trackEvent('SeasonReached', { season: g.season });
  saveGame();
  const eff = getSeasonEffect(g.season);
  const sIdx = getSeasonIdx(g.season);
  const oldSeason = prevSeason ?? Math.max(1, g.season - 1);
  const targetCityId = resolveOwnedDomesticCityId(g);
  const seasonChars = ['春', '夏', '秋', '冬'];
  const seasonSeal = seasonChars[sIdx] || '季';
  const seasonSub = `${tData('seasons', sIdx, 'name', eff.name)}・${tData('seasons', sIdx, 'role', eff.role)}：${tData('seasons', sIdx, 'shortDesc', eff.shortDesc)}`;

  const triggerPostSeasonModals = () => {
    evaluateAchievements(g);
    if (g._pendingCoalitionCityId) {
      const cid = g._pendingCoalitionCityId;
      g._pendingCoalitionCityId = null;
      saveGame();
      const coreCity = g.cities[cid];
      if (coreCity) {
        setTimeout(() => openFinalCoalitionModal(coreCity), 120);
        return;
      }
    }
    if (g.pendingEvent && modalBackdrop.classList.contains('hidden')) {
      setTimeout(() => {
        if (appState.game?.pendingEvent && modalBackdrop.classList.contains('hidden')) {
          openDynamicEventModal(appState.game.pendingEvent);
        }
      }, 120);
    } else if (!g.gameOver && Array.isArray(g.pendingBranchChoices) && g.pendingBranchChoices.length > 0 && modalBackdrop.classList.contains('hidden')) {
      openPendingBranchTalentModal();
    }
  };

  if (targetCityId) {
    appState.selectedCityId = targetCityId;
    appState.selectedTile = null;
    renderDomesticScreen();
    const stageEl = document.querySelector('.domestic-stage');
    const targetCity = g.cities[targetCityId];
    const buffers = appState.isoRenderer?.renderTransitionBuffers
      ? appState.isoRenderer.renderTransitionBuffers(targetCity, oldSeason, g.season)
      : null;

    if (stageEl && buffers) {
      playSeasonTransition({
        container: stageEl,
        buffers,
        seasonTitle: tSeasonLabel(g.season),
        seasonSeal,
        seasonSub,
        reduced: isReducedSeasonFx(),
        onSwap: () => {
          if (appState.isoRenderer && appState.game?.cities[targetCityId]) {
            appState.isoRenderer.render(appState.game.cities[targetCityId], appState.game.season, appState.selectedTile);
          }
        },
        onDone: () => {
          triggerPostSeasonModals();
        },
      });
      return;
    }
  }

  // Fallback: 無可顯示內城或 buffer 不可用時退回水墨轉場與大地圖
  playInkTransition(
    getFactionName(g, g.playerFaction),
    tSeasonLabel(g.season),
    seasonSub,
    1150,
  );
  renderWorldMap();
}

function openDynamicEventModal(ev) {
  const g = appState.game;
  const evTitle = tData('events', ev.id, 'title', ev.title);
  const evDesc = tData('events', ev.id, 'desc', ev.desc);
  openModal(`
    <div class="modal-header">
      <div class="modal-title">${icon('scroll', 16)} ${t('eventTitlePrefix')}${evTitle}</div>
    </div>
    <p style="font-size:13px; color:var(--ink-text); line-height:1.6; margin-bottom:12px;">${evDesc}</p>
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${ev.choices.map((ch, idx) => `
        <button class="build-item" data-ev-choice="${idx}" style="width:100%; padding:10px 12px;">
          <div class="build-item-name">${idx + 1}. ${tData('events', ev.id, `c${idx}`, ch.label)}</div>
        </button>
      `).join('')}
    </div>
  `, { closeOnBackdrop: false });

  modalBox.querySelectorAll('[data-ev-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.evChoice, 10);
      const res = applyDynamicEventChoice(g, ev.id, idx);
      if (!res.ok) return showToast(res.error);
      SFX.click();
      showToast(res.toast);
      saveGame();
      closeModal();
      if (appState.screen === 'domestic') renderDomesticScreen();
      else renderWorldMap();
    });
  });
}

// ================= 9. 天下一統過場動畫、視覺海報預覽與名將殿堂 =================
function loadImageSafe(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = src;
  });
}

function drawOctagonPath(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (Math.PI / 8) + i * (Math.PI / 4);
    const x = cx + Math.cos(ang) * r;
    const y = cy + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawMedalEmblem(ctx, cx, cy, r, medal) {
  ctx.save();
  ctx.shadowColor = 'rgba(250, 204, 21, 0.55)';
  ctx.shadowBlur = 22;

  const rimGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rimGrad.addColorStop(0, '#fef08a');
  rimGrad.addColorStop(0.5, '#d4a853');
  rimGrad.addColorStop(1, '#92641b');
  drawOctagonPath(ctx, cx, cy, r);
  ctx.fillStyle = rimGrad;
  ctx.fill();

  ctx.shadowBlur = 0;

  const innerGrad = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.08, cx, cy, r * 0.88);
  innerGrad.addColorStop(0, '#3a2210');
  innerGrad.addColorStop(1, '#120b07');
  drawOctagonPath(ctx, cx, cy, r * 0.86);
  ctx.fillStyle = innerGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.strokeStyle = '#fde047';
  ctx.fillStyle = '#fde047';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const ic = medal.icon || 'trophy';
  const s = r * 0.42;

  if (ic === 'crown' || ic === 'trophy') {
    ctx.beginPath();
    ctx.moveTo(cx - s, cy + s * 0.55);
    ctx.lineTo(cx - s * 1.1, cy - s * 0.45);
    ctx.lineTo(cx - s * 0.42, cy + s * 0.05);
    ctx.lineTo(cx, cy - s * 0.72);
    ctx.lineTo(cx + s * 0.42, cy + s * 0.05);
    ctx.lineTo(cx + s * 1.1, cy - s * 0.45);
    ctx.lineTo(cx + s, cy + s * 0.55);
    ctx.closePath();
    ctx.stroke();
    ctx.fillRect(cx - s * 0.9, cy + s * 0.65, s * 1.8, 5);
  } else if (ic === 'swords' || ic === 'flame') {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.85, cy + s * 0.85);
    ctx.lineTo(cx + s * 0.85, cy - s * 0.85);
    ctx.moveTo(cx + s * 0.85, cy + s * 0.85);
    ctx.lineTo(cx - s * 0.85, cy - s * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else if (ic === 'gem' || ic === 'spark') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx + s * 0.85, cy);
    ctx.lineTo(cx, cy + s);
    ctx.lineTo(cx - s * 0.85, cy);
    ctx.closePath();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.9);
    ctx.lineTo(cx + s * 0.85, cy - s * 0.45);
    ctx.lineTo(cx + s * 0.7, cy + s * 0.45);
    ctx.lineTo(cx, cy + s * 0.95);
    ctx.lineTo(cx - s * 0.7, cy + s * 0.45);
    ctx.lineTo(cx - s * 0.85, cy - s * 0.45);
    ctx.closePath();
    ctx.stroke();
  }

  const label = getLang() === 'en' ? (medal.nameEn || medal.name) : medal.name;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6dc';
  ctx.font = 'bold 27px serif';
  ctx.fillText(label, cx, cy + r + 36);
  ctx.restore();
}

async function renderShareCardCanvas(summary, ratioMode = '16:9', medalsOverride = null) {
  const isWide = ratioMode === '16:9';
  const isTall = ratioMode === '9:16';
  const w = isWide ? 1920 : 1080;
  const h = isWide ? 1080 : (ratioMode === '4:5' ? 1350 : 1920);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const mvpId = summary.collectedGenerals?.[0] || (summary.faction === 'shu' ? 'liubei' : summary.faction === 'wu' ? 'sunquan' : 'caocao');
  const mvpMeta = getGeneralMeta(mvpId);
  const bgSrc = summary.unified ? './assets/events/unification-victory.webp' : './assets/events/final-coalition.webp';
  const titleImgSrc = summary.unified ? './assets/events/title-unification.webp' : './assets/events/title-defeat.webp';
  const [bgImg, mvpImg, titleImg] = await Promise.all([
    loadImageSafe(bgSrc),
    loadImageSafe(mvpMeta?.cardImg),
    getLang() === 'en' ? Promise.resolve(null) : loadImageSafe(titleImgSrc),
  ]);

  const facDisp = tData('factions', summary.faction, 'name', summary.factionName);
  const medals = Array.isArray(medalsOverride) ? medalsOverride : getTopUnlockedMedals(3);
  const medalsToDraw = medals.length > 0 ? medals.slice(0, 3) : ACHIEVEMENTS.slice(0, 3);
  const validSeals = (Array.isArray(summary.earnedSeals) ? summary.earnedSeals : [])
    .map((sid) => FREE_MODE_MODIFIERS.find((x) => x.id === sid))
    .filter(Boolean);
  const statItems = [
    [tPair('歷經季數', 'SEASONS'), `${summary.seasons}`],
    [tPair('總勝率', 'WIN RATE'), `${summary.winRate}%`],
    [tPair('麾下名將', 'GENERALS'), `${summary.generalsCount}`],
    [tPair('最高繁榮', 'PROSPERITY'), `${summary.maxCityProsperity}`],
  ];

  if (isWide) {
    // ===== 16:9 橫幅霸業主視覺海報 (1920x1080) =====
    const baseGrad = ctx.createLinearGradient(0, 0, w, h);
    baseGrad.addColorStop(0, '#140d07');
    baseGrad.addColorStop(0.55, '#1d130b');
    baseGrad.addColorStop(1, '#0b0704');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    if (bgImg) {
      ctx.save();
      const sc = Math.max(w / bgImg.width, h / bgImg.height);
      const dw = bgImg.width * sc;
      const dh = bgImg.height * sc;
      ctx.drawImage(bgImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const leftFade = ctx.createLinearGradient(0, 0, w * 0.78, 0);
      leftFade.addColorStop(0, 'rgba(12, 8, 5, 0.90)');
      leftFade.addColorStop(0.54, 'rgba(15, 10, 6, 0.66)');
      leftFade.addColorStop(1, 'rgba(12, 8, 5, 0.20)');
      ctx.fillStyle = leftFade;
      ctx.fillRect(0, 0, w, h);

      const botFade = ctx.createLinearGradient(0, h * 0.45, 0, h);
      botFade.addColorStop(0, 'rgba(12, 8, 5, 0)');
      botFade.addColorStop(0.65, 'rgba(12, 8, 5, 0.68)');
      botFade.addColorStop(1, 'rgba(9, 6, 4, 0.94)');
      ctx.fillStyle = botFade;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 7;
    ctx.strokeRect(28, 28, w - 56, h - 56);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 44, w - 88, h - 88);

    // 左上：勢力印璽＋狂草書法題字圖
    ctx.save();
    ctx.fillStyle = '#991b1b';
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3.5;
    ctx.fillRect(88, 86, 118, 118);
    ctx.strokeRect(88, 86, 118, 118);
    ctx.fillStyle = '#fff6dc';
    ctx.font = 'bold 62px serif';
    ctx.textAlign = 'center';
    ctx.fillText(facDisp.slice(0, 1), 147, 168);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(tPair('墨甲三國・霸業戰報', 'INKSTEEL KINGDOMS · CAMPAIGN REPORT'), 232, 116);

    if (titleImg) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 22;
      const th = 148;
      const tw = Math.round(th * (titleImg.width / titleImg.height));
      ctx.drawImage(titleImg, 224, 124, tw, th);
      ctx.restore();
    } else {
      ctx.fillStyle = summary.unified ? '#fde047' : '#fca5a5';
      ctx.font = 'bold 84px serif';
      ctx.fillText(summary.unified ? tPair('天下一統', 'GRAND UNIFICATION') : tPair('沙場征戰', 'CAMPAIGN CHRONICLE'), 230, 212);
    }

    ctx.fillStyle = '#f3e9d2';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(
      summary.unified
        ? tPair(`十二名城歸心・${facDisp}定鼎九州｜${summary.chronicle}`, `All 12 Cities Unified under ${facDisp} · ${summary.seasons} Seasons`)
        : tPair(`${facDisp}・${summary.chronicle}`, `${facDisp} · ${summary.seasons} Seasons`),
      90,
      302
    );

    ctx.textAlign = 'left';
    ctx.fillStyle = '#d4a853';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(tPair('── 墨甲榮譽勳章 ──', '── INKSTEEL HONOR MEDALS ──'), 90, 382);

    const medR = 76;
    const medGap = 270;
    const medStartX = 195;
    const medCy = 496;
    medalsToDraw.forEach((m, idx) => {
      drawMedalEmblem(ctx, medStartX + idx * medGap, medCy, medR, m);
    });

    const statsY = 696;
    const boxW = 262;
    const boxH = 152;
    const boxGap = 24;
    const bx0 = 88;
    statItems.forEach(([k, v], i) => {
      const bx = bx0 + i * (boxW + boxGap);
      ctx.fillStyle = 'rgba(20, 13, 8, 0.78)';
      ctx.strokeStyle = 'rgba(212, 168, 83, 0.58)';
      ctx.lineWidth = 2.5;
      ctx.fillRect(bx, statsY, boxW, boxH);
      ctx.strokeRect(bx, statsY, boxW, boxH);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#d6c6ac';
      ctx.font = 'bold 25px sans-serif';
      ctx.fillText(k, bx + boxW / 2, statsY + 48);

      ctx.fillStyle = '#fff6dc';
      ctx.font = 'bold 50px serif';
      ctx.fillText(v, bx + boxW / 2, statsY + 116);
    });

    if (validSeals.length > 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 26px serif';
      const sealTxt = validSeals.map((m) => `【${tData('modifiers', m.id, 'sealName', m.sealName)}】`).join('  ');
      ctx.fillText(sealTxt, 88, 906);
    }

    if (mvpImg) {
      ctx.save();
      const pw = 450;
      const ph = 680;
      const px = w - pw - 96;
      const py = 126;
      ctx.shadowColor = 'rgba(212, 168, 83, 0.5)';
      ctx.shadowBlur = 32;
      ctx.strokeStyle = '#d4a853';
      ctx.lineWidth = 5;
      ctx.strokeRect(px, py, pw, ph);
      ctx.shadowBlur = 0;

      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();
      const sc = Math.max(pw / mvpImg.width, ph / mvpImg.height);
      const mw = mvpImg.width * sc;
      const mh = mvpImg.height * sc;
      ctx.drawImage(mvpImg, px + (pw - mw) / 2, py, mw, mh);

      const mFade = ctx.createLinearGradient(0, py + ph * 0.65, 0, py + ph);
      mFade.addColorStop(0, 'rgba(14, 9, 6, 0)');
      mFade.addColorStop(1, 'rgba(14, 9, 6, 0.94)');
      ctx.fillStyle = mFade;
      ctx.fillRect(px, py, pw, ph);

      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 34px serif';
      ctx.textAlign = 'center';
      const mvpName = tData('generals', mvpId, 'name', mvpMeta?.name || '');
      ctx.fillText(`MVP · ${mvpName}`, px + pw / 2, py + ph - 28);
      ctx.restore();
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#d4a853';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('Kintovale Studio ｜ three-kingdoms-93b.pages.dev', 90, h - 82);

    return { canvas, dataUrl: canvas.toDataURL('image/png') };
  }

  // ===== 9:16 限動版 / 4:5 貼文版 =====
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#181009');
  baseGrad.addColorStop(0.55, '#1e140c');
  baseGrad.addColorStop(1, '#0c0805');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  const heroH = isTall ? 880 : 620;
  if (bgImg) {
    ctx.save();
    const scale = Math.max(w / bgImg.width, heroH / bgImg.height);
    const dw = bgImg.width * scale;
    const dh = bgImg.height * scale;
    ctx.drawImage(bgImg, (w - dw) / 2, 0, dw, dh);
    const fade = ctx.createLinearGradient(0, heroH * 0.35, 0, heroH + 30);
    fade.addColorStop(0, 'rgba(18, 12, 8, 0.05)');
    fade.addColorStop(0.65, 'rgba(24, 16, 10, 0.72)');
    fade.addColorStop(1, '#1c120b');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, heroH + 40);
    ctx.restore();
  }

  if (mvpImg) {
    ctx.save();
    const pw = isTall ? 340 : 265;
    const ph = isTall ? 490 : 380;
    const px = w - pw - 68;
    const py = isTall ? 280 : 185;
    ctx.shadowColor = 'rgba(212, 168, 83, 0.45)';
    ctx.shadowBlur = 26;
    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 5;
    ctx.strokeRect(px, py, pw, ph);
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.rect(px, py, pw, ph);
    ctx.clip();
    const sc = Math.max(pw / mvpImg.width, ph / mvpImg.height);
    const mw = mvpImg.width * sc;
    const mh = mvpImg.height * sc;
    ctx.drawImage(mvpImg, px + (pw - mw) / 2, py, mw, mh);

    const mFade = ctx.createLinearGradient(0, py + ph * 0.65, 0, py + ph);
    mFade.addColorStop(0, 'rgba(14, 9, 6, 0)');
    mFade.addColorStop(1, 'rgba(14, 9, 6, 0.92)');
    ctx.fillStyle = mFade;
    ctx.fillRect(px, py, pw, ph);

    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 26px serif';
    ctx.textAlign = 'center';
    const mvpName = tData('generals', mvpId, 'name', mvpMeta?.name || '');
    ctx.fillText(`MVP · ${mvpName}`, px + pw / 2, py + ph - 22);
    ctx.restore();
  }

  ctx.strokeStyle = '#d4a853';
  ctx.lineWidth = 7;
  ctx.strokeRect(30, 30, w - 60, h - 60);
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(46, 46, w - 92, h - 92);

  ctx.save();
  ctx.fillStyle = '#991b1b';
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 3;
  ctx.fillRect(76, 86, 108, 108);
  ctx.strokeRect(76, 86, 108, 108);
  ctx.fillStyle = '#fff6dc';
  ctx.font = 'bold 54px serif';
  ctx.textAlign = 'center';
  ctx.fillText(facDisp.slice(0, 1), 130, 160);
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(tPair('墨甲三國・霸業戰報', 'INKSTEEL KINGDOMS · REPORT'), 208, 118);

  if (titleImg) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 18;
    const th = 112;
    const tw = Math.round(th * (titleImg.width / titleImg.height));
    ctx.drawImage(titleImg, 200, 126, tw, th);
    ctx.restore();
  } else {
    ctx.fillStyle = summary.unified ? '#fde047' : '#fca5a5';
    ctx.font = 'bold 64px serif';
    ctx.fillText(summary.unified ? tPair('天下一統', 'GRAND UNIFICATION') : tPair('沙場征戰', 'CAMPAIGN CHRONICLE'), 206, 198);
  }

  ctx.fillStyle = '#e7decb';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(
    summary.unified
      ? tPair(`十二名城歸心・${facDisp}定鼎九州`, `All 12 Cities Unified under ${facDisp}`)
      : tPair(`${facDisp}・${summary.chronicle}`, `${facDisp} · ${summary.seasons} Seasons`),
    78,
    isTall ? 310 : 262
  );

  const medalSectionY = isTall ? 930 : 665;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d4a853';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(tPair('── 墨甲榮譽勳章 ──', '── INKSTEEL HONOR MEDALS ──'), w / 2, medalSectionY);

  const count = medalsToDraw.length;
  const medR = isTall ? 78 : 66;
  const medGap = isTall ? 290 : 275;
  const startX = w / 2 - ((count - 1) * medGap) / 2;
  const medCy = medalSectionY + (isTall ? 128 : 106);
  medalsToDraw.forEach((m, idx) => {
    drawMedalEmblem(ctx, startX + idx * medGap, medCy, medR, m);
  });

  const statsY = isTall ? 1310 : 940;
  const boxW = 216;
  const boxH = isTall ? 148 : 126;
  const boxGap = 24;
  const rowW = boxW * 4 + boxGap * 3;
  const bx0 = (w - rowW) / 2;

  statItems.forEach(([k, v], i) => {
    const bx = bx0 + i * (boxW + boxGap);
    ctx.fillStyle = 'rgba(212, 168, 83, 0.12)';
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.45)';
    ctx.lineWidth = 2;
    ctx.fillRect(bx, statsY, boxW, boxH);
    ctx.strokeRect(bx, statsY, boxW, boxH);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#c4b299';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(k, bx + boxW / 2, statsY + (isTall ? 46 : 40));

    ctx.fillStyle = '#fff6dc';
    ctx.font = 'bold 44px serif';
    ctx.fillText(v, bx + boxW / 2, statsY + (isTall ? 112 : 96));
  });

  if (validSeals.length > 0) {
    const sealY = statsY + boxH + (isTall ? 74 : 52);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 26px serif';
    const sealTxt = validSeals.map((m) => `【${tData('modifiers', m.id, 'sealName', m.sealName)}】`).join('  ');
    ctx.fillText(sealTxt, w / 2, sealY);
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#d4a853';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('Kintovale Studio ｜ three-kingdoms-93b.pages.dev', w / 2, h - 78);

  return { canvas, dataUrl: canvas.toDataURL('image/png') };
}

function playUnificationCutscene(onDone) {
  try { SFX.setBgm('none'); } catch {}
  let finished = false;
  let endingStarted = false;
  let victoryBgmStarted = false;

  const startVictoryBgm = () => {
    if (victoryBgmStarted) return;
    victoryBgmStarted = true;
    try { SFX.setBgm('victory'); } catch {}
  };

  const isEn = getLang() === 'en';
  const overlay = document.createElement('div');
  overlay.className = 'unification-cutscene-overlay';
  overlay.innerHTML = `
    <div class="unification-stage">
      <video id="unif-video" class="unification-media" playsinline preload="auto" src="./assets/events/unification-victory.mp4"></video>
      <img id="unif-fallback-img" class="unification-media unification-kenburns hidden" src="./assets/events/unification-victory.webp" alt="Unification" />
      <div id="unif-vignette" class="unification-vignette"></div>
      <div id="unif-title-wrap" class="unification-title-wrap">
        <div class="unification-kicker">${tPair('十二名城歸心・墨甲定鼎九州', 'ALL TWELVE CITIES UNITED')}</div>
        ${isEn
          ? `<div class="unification-main-title">ALL UNDER HEAVEN</div>`
          : `<img class="unification-calligraphy-img" src="./assets/events/title-unification.webp" alt="天下一統" />`}
      </div>
      <button id="btn-unif-unmute" class="btn-ghost unification-unmute hidden" type="button">${icon('volume2', 13)} ${tPair('點擊開啟音效', 'Tap for Sound')}</button>
      <button id="btn-unif-skip" class="btn-ghost unification-skip" type="button">${tPair('跳過演出 >>', 'Skip >>')}</button>
    </div>
  `;
  document.body.appendChild(overlay);

  const video = overlay.querySelector('#unif-video');
  const fbImg = overlay.querySelector('#unif-fallback-img');
  const titleWrap = overlay.querySelector('#unif-title-wrap');
  const unmuteBtn = overlay.querySelector('#btn-unif-unmute');
  const timers = [];
  const addTimer = (fn, ms) => {
    const id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  };
  const clearAllTimers = () => {
    timers.forEach((id) => clearTimeout(id));
    timers.length = 0;
  };

  const finishImmediate = () => {
    if (finished) return;
    finished = true;
    clearAllTimers();
    startVictoryBgm();
    try { video.pause(); } catch {}
    overlay.classList.add('fade-out');
    setTimeout(() => {
      overlay.remove();
      if (onDone) onDone();
    }, 420);
  };

  // 電影級收尾：畫面先沉入純黑 -> 毛筆狂草大字在黑底留白 1.15s -> 文字緩慢暗掉 0.85s -> 進入滿版結算
  const beginBlackHoldExit = () => {
    if (endingStarted || finished) return;
    endingStarted = true;
    startVictoryBgm();
    video.classList.add('media-fade-black');
    fbImg.classList.add('media-fade-black');
    unmuteBtn?.classList.add('hidden');
    addTimer(() => {
      if (finished) return;
      titleWrap?.classList.add('title-fade-out');
      addTimer(() => {
        finishImmediate();
      }, 880);
    }, 1150);
  };

  const activateFallback = () => {
    if (finished || endingStarted) return;
    video.classList.add('hidden');
    fbImg.classList.remove('hidden');
    addTimer(() => startVictoryBgm(), 2400);
    addTimer(() => beginBlackHoldExit(), 4200);
  };

  addTimer(() => finishImmediate(), 9600);

  overlay.querySelector('#btn-unif-skip')?.addEventListener('click', () => {
    SFX.click();
    finishImmediate();
  });

  unmuteBtn?.addEventListener('click', () => {
    video.muted = false;
    unmuteBtn.classList.add('hidden');
  });

  video.muted = !!SFX.muted;
  video.addEventListener('error', activateFallback);
  video.addEventListener('ended', beginBlackHoldExit);
  video.addEventListener('timeupdate', () => {
    if (!video.duration || !Number.isFinite(video.duration)) return;
    const rem = video.duration - video.currentTime;
    if (rem <= 1.4 || video.currentTime >= 3.6) {
      startVictoryBgm();
    }
    if (rem <= 0.85) {
      video.classList.add('media-fade-black');
    }
  });

  const playPromise = video.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      video.muted = true;
      if (!SFX.muted) unmuteBtn?.classList.remove('hidden');
      video.play().catch(() => activateFallback());
    });
  }
}

function openShareCardPreviewModal(summary, { isGameOver = false, previewMedals = null } = {}) {
  closeModal();
  document.querySelectorAll('.ending-showcase-overlay').forEach((el) => el.remove());

  let exportRatio = '16:9';
  const isEn = getLang() === 'en';
  const facDisp = tData('factions', summary.faction, 'name', summary.factionName);
  const mvpId = summary.collectedGenerals?.[0] || (summary.faction === 'shu' ? 'liubei' : summary.faction === 'wu' ? 'sunquan' : 'caocao');
  const mvpMeta = getGeneralMeta(mvpId);
  const mvpName = tData('generals', mvpId, 'name', mvpMeta?.name || '');
  const bgSrc = summary.unified ? './assets/events/unification-victory.webp' : './assets/events/final-coalition.webp';
  const titleImgSrc = summary.unified ? './assets/events/title-unification.webp' : './assets/events/title-defeat.webp';
  const medals = (Array.isArray(previewMedals) ? previewMedals : getTopUnlockedMedals(3));
  const medalsToShow = medals.length > 0 ? medals.slice(0, 3) : ACHIEVEMENTS.slice(0, 3);
  const validSeals = (Array.isArray(summary.earnedSeals) ? summary.earnedSeals : [])
    .map((sid) => FREE_MODE_MODIFIERS.find((x) => x.id === sid))
    .filter(Boolean);

  const overlay = document.createElement('div');
  overlay.className = 'ending-showcase-overlay';
  overlay.innerHTML = `
    <img class="ending-bg-img" src="${bgSrc}" alt="Campaign Background" />
    <div class="ending-bg-scrim"></div>
    <div class="ending-frame-border"></div>
    <div class="ending-content-grid">
      <div class="ending-left-col">
        <div class="ending-hero-header">
          <div class="ending-faction-seal">${facDisp.slice(0, 1)}</div>
          <div class="ending-title-block">
            <div class="ending-kicker">${tPair('墨甲三國・霸業戰報', 'INKSTEEL KINGDOMS · CAMPAIGN REPORT')}</div>
            ${isEn
              ? `<div class="ending-title-text ${summary.unified ? 'win' : 'lose'}">${summary.unified ? 'GRAND UNIFICATION' : 'CAMPAIGN CHRONICLE'}</div>`
              : `<img class="ending-calligraphy-img" src="${titleImgSrc}" alt="${summary.unified ? '天下一統' : '沙場征戰'}" />`}
          </div>
        </div>

        <div class="ending-subtitle">
          ${summary.unified
            ? tPair(`十二名城歸心・${facDisp}定鼎九州｜${summary.chronicle}`, `All 12 Cities Unified under ${facDisp} · ${summary.seasons} Seasons`)
            : tPair(`${facDisp}・${summary.chronicle}｜霸業未竟・英名長存`, `${facDisp} · ${summary.seasons} Seasons · Chronicle Preserved`)}
          ${summary.unified && isGameOver ? `<span class="ending-hof-badge">${t('hofRecordedOnly')}</span>` : ''}
        </div>

        <div class="ending-section-label">${tPair('── 墨甲榮譽勳章 ──', '── INKSTEEL HONOR MEDALS ──')}</div>
        <div class="ending-medals-row">
          ${medalsToShow.map((m) => `
            <div class="ending-medal-item">
              <div class="ending-medal-oct">
                <div class="ending-medal-inner">${icon(m.icon || 'trophy', 24)}</div>
              </div>
              <div class="ending-medal-name">${isEn ? (m.nameEn || m.name) : m.name}</div>
            </div>
          `).join('')}
        </div>

        <div class="ending-stats-row">
          <div class="ending-stat-box"><span>${tPair('歷經季數', 'SEASONS')}</span><strong>${summary.seasons}</strong></div>
          <div class="ending-stat-box"><span>${tPair('總勝率', 'WIN RATE')}</span><strong>${summary.winRate}%</strong></div>
          <div class="ending-stat-box"><span>${tPair('麾下名將', 'GENERALS')}</span><strong>${summary.generalsCount}</strong></div>
          <div class="ending-stat-box"><span>${tPair('最高繁榮', 'PROSPERITY')}</span><strong>${summary.maxCityProsperity}</strong></div>
        </div>

        ${validSeals.length > 0 ? `
          <div class="ending-seals-row">
            ${validSeals.map((m) => `<span class="ending-seal-tag">【${tData('modifiers', m.id, 'sealName', m.sealName)}】</span>`).join('')}
          </div>
        ` : ''}
      </div>

      <div class="ending-right-col">
        ${mvpMeta?.cardImg ? `
          <div class="ending-mvp-card">
            <img class="ending-mvp-img" src="${mvpMeta.cardImg}" alt="${mvpName}" />
            <div class="ending-mvp-fade"></div>
            <div class="ending-mvp-label">MVP · ${mvpName}</div>
          </div>
        ` : ''}
        <div class="ending-action-bar">
          <button id="btn-open-format-sheet" class="btn-primary ending-cta-btn">${icon('spark', 15)} ${tPair('分享／下載戰報', 'Share / Download')}</button>
          ${isGameOver
            ? `<button id="btn-ending-home" class="btn-ghost ending-sec-btn">${t('returnTitle')}</button>`
            : `<button id="btn-ending-close" class="btn-ghost ending-sec-btn">${t('close')}</button>`}
        </div>
      </div>
    </div>

    <div id="share-format-sheet" class="share-format-sheet hidden">
      <div class="share-format-card">
        <div class="share-format-header">
          <span style="font-size:15px;font-weight:900;color:#fde047;">${icon('spark', 15)} ${tPair('選擇匯出海報格式', 'Choose Poster Format')}</span>
          <button id="btn-format-back" class="btn-ghost" style="padding:4px 12px;font-size:12px;">${tPair('返回畫面', 'Back')}</button>
        </div>
        <div class="share-format-grid">
          <button type="button" class="share-format-opt active" data-export-ratio="16:9">
            <strong>16:9 ${tPair('橫幅海報', 'Widescreen')}</strong>
            <span>${tPair('桌布・Discord・X・論壇', 'Desktop · Discord · X')}</span>
          </button>
          <button type="button" class="share-format-opt" data-export-ratio="9:16">
            <strong>9:16 ${tPair('限動直幅', 'Story Vertical')}</strong>
            <span>${tPair('IG / FB 限動・Threads', 'IG / FB Story · Reels')}</span>
          </button>
          <button type="button" class="share-format-opt" data-export-ratio="4:5">
            <strong>4:5 ${tPair('貼文直幅', 'Post Portrait')}</strong>
            <span>${tPair('IG / FB 動態貼文', 'IG / FB Feed Post')}</span>
          </button>
        </div>
        <div class="share-format-actions">
          <button id="btn-share-native" class="btn-primary">${icon('spark', 14)} ${tPair('一鍵分享戰報', 'Share Poster')}</button>
          <button id="btn-share-download" class="btn-ghost">${tPair('儲存圖片 (PNG)', 'Save PNG')}</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const sheet = overlay.querySelector('#share-format-sheet');
  const closeShowcase = () => {
    overlay.classList.add('fade-out');
    setTimeout(() => overlay.remove(), 260);
  };

  overlay.querySelector('#btn-ending-close')?.addEventListener('click', () => {
    SFX.click();
    closeShowcase();
  });

  overlay.querySelector('#btn-ending-home')?.addEventListener('click', () => {
    SFX.click();
    closeShowcase();
    SFX.setBgm('domestic');
    renderTitleScreen();
  });

  overlay.querySelector('#btn-open-format-sheet')?.addEventListener('click', () => {
    SFX.click();
    sheet?.classList.remove('hidden');
  });

  overlay.querySelector('#btn-format-back')?.addEventListener('click', () => {
    SFX.click();
    sheet?.classList.add('hidden');
  });

  overlay.querySelectorAll('[data-export-ratio]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.click();
      exportRatio = btn.dataset.exportRatio;
      overlay.querySelectorAll('[data-export-ratio]').forEach((b) => {
        b.classList.toggle('active', b.dataset.exportRatio === exportRatio);
      });
    });
  });

  const triggerDownload = (rendered) => {
    if (!rendered?.dataUrl) return;
    const link = document.createElement('a');
    link.download = `inksteel-kingdoms-${exportRatio.replace(':', 'x')}.png`;
    link.href = rendered.dataUrl;
    link.click();
    showToast(tPair(`已儲存 ${exportRatio} 墨甲戰報海報！`, `Saved ${exportRatio} Campaign Poster!`));
  };

  overlay.querySelector('#btn-share-download')?.addEventListener('click', async () => {
    SFX.click();
    const rendered = await renderShareCardCanvas(summary, exportRatio, previewMedals);
    triggerDownload(rendered);
  });

  overlay.querySelector('#btn-share-native')?.addEventListener('click', async () => {
    SFX.click();
    const rendered = await renderShareCardCanvas(summary, exportRatio, previewMedals);
    if (!rendered?.canvas) return;
    try {
      const blob = await new Promise((res) => rendered.canvas.toBlob(res, 'image/png'));
      const file = blob ? new File([blob], `inksteel-kingdoms-${exportRatio.replace(':', 'x')}.png`, { type: 'image/png' }) : null;
      if (file && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({
          title: tPair('《墨甲三國》天下一統戰報', 'Inksteel Kingdoms — Campaign Report'),
          text: tPair('我在《墨甲三國》完成了十二名城霸業！', 'I conquered Inksteel Kingdoms!'),
          files: [file],
        });
        return;
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
    triggerDownload(rendered);
  });
}

function openGameOverModal({ skipCutscene = false } = {}) {
  const g = appState.game;
  evaluateAchievements(g);
  const summary = computeHallOfFameSummary(g);
  recordDiscoveredGenerals(summary.collectedGenerals || []);
  if (summary.unified) {
    recordHallOfFame(summary);
    Platform.trackEvent('CampaignClear', { faction: summary.faction, seasons: summary.seasons });
  } else {
    SFX.lose();
  }

  if (summary.unified && !skipCutscene) {
    playUnificationCutscene(() => openShareCardPreviewModal(summary, { isGameOver: true }));
  } else {
    if (summary.unified) SFX.setBgm('victory');
    openShareCardPreviewModal(summary, { isGameOver: true });
  }
}

function openQaEventPanel() {
  if (!QA_DEBUG_MODE) return;
  const ensureMockSummary = (unified = true) => {
    if (appState.game) {
      const s = computeHallOfFameSummary(appState.game);
      return { ...s, unified };
    }
    return {
      faction: 'wei',
      factionName: '魏國',
      chronicle: '建安 4 年・秋',
      seasons: 15,
      battlesWon: 14,
      winRate: 93,
      maxCityProsperity: 2850,
      generalsCount: 9,
      collectedGenerals: ['caocao', 'lubu', 'zhaoyun'],
      earnedSeals: ['M1'],
      unified,
    };
  };

  openModal(`
    <div class="modal-header">
      <div class="modal-title" style="color:#fde047;">${icon('zap', 16)} QA 快速事件驗收開關（上線前改 QA_DEBUG_MODE = false）</div>
      <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;">
      <button class="btn-primary" id="qa-unif-full">${icon('crown', 14)} 1. 天下一統完整演出（動畫→勝利BGM→海報）</button>
      <button class="btn-ghost" id="qa-poster-win">${icon('spark', 14)} 2. 直接預覽「統一海報＋3枚立體勳章」</button>
      <button class="btn-ghost" id="qa-poster-lose">${icon('shield', 14)} 3. 預覽「戰敗結算海報」</button>
      <button class="btn-danger" id="qa-coalition-p1">${icon('flame', 14)} 4. 觸發「天下聯軍 Boss」事件彈窗</button>
      <button class="btn-danger" id="qa-coalition-p2">${icon('swords', 14)} 5. 觸發「破釜沉舟二階段」彈窗</button>
      <button class="btn-ghost" id="qa-promo-6">${icon('crown', 14)} 6. 觸發「6城大將軍晉升」彈窗</button>
      <button class="btn-ghost" id="qa-medal-banner">${icon('trophy', 14)} 7. 測試「墨甲勳章」頂部解鎖橫幅</button>
      <button class="btn-ghost" id="qa-grant-res" ${!appState.game ? 'disabled' : ''}>${icon('coins', 14)} 8. 發放測試軍資（+5000錢糧・解鎖T4）</button>
      <button class="btn-primary" id="qa-preview-season" ${!appState.game ? 'disabled' : ''}>${icon('spark', 14)} 9. 預覽「內城換季日落入夜日出」演出（目前：${getBuildingRenderMode() === '3d' ? '3D 試點' : '2D 手繪'}）</button>
    </div>
  `, { wide: true });

  document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
  document.getElementById('qa-unif-full')?.addEventListener('click', () => {
    SFX.click();
    closeModal();
    const sum = ensureMockSummary(true);
    playUnificationCutscene(() => openShareCardPreviewModal(sum, { isGameOver: false, previewMedals: [ACHIEVEMENTS[9], ACHIEVEMENTS[6], ACHIEVEMENTS[1]] }));
  });
  document.getElementById('qa-poster-win')?.addEventListener('click', () => {
    SFX.click();
    openShareCardPreviewModal(ensureMockSummary(true), { isGameOver: false, previewMedals: [ACHIEVEMENTS[9], ACHIEVEMENTS[6], ACHIEVEMENTS[1]] });
  });
  document.getElementById('qa-poster-lose')?.addEventListener('click', () => {
    SFX.click();
    openShareCardPreviewModal(ensureMockSummary(false), { isGameOver: false, previewMedals: ACHIEVEMENTS.slice(0, 3) });
  });
  document.getElementById('qa-coalition-p1')?.addEventListener('click', () => {
    SFX.click();
    const core = appState.game?.cities?.luoyang || { id: 'luoyang', name: '洛陽' };
    openFinalCoalitionModal(core);
  });
  document.getElementById('qa-coalition-p2')?.addEventListener('click', () => {
    SFX.click();
    openCoalitionPhase2Modal({ activatePhase2: () => showToast('QA：已模擬觸發二階段狂暴！') });
  });
  document.getElementById('qa-promo-6')?.addEventListener('click', () => {
    SFX.click();
    const r6 = RANK_TIERS.find((r) => r.minCities >= 6) || RANK_TIERS[RANK_TIERS.length - 1];
    openPromotionModal(r6, () => {});
  });
  document.getElementById('qa-medal-banner')?.addEventListener('click', () => {
    SFX.win();
    showAchievementBanner(ACHIEVEMENTS[9] || ACHIEVEMENTS[0]);
  });
  document.getElementById('qa-grant-res')?.addEventListener('click', () => {
    if (!appState.game) return;
    const g = appState.game;
    g.treasuries[g.playerFaction].gold += 5000;
    g.treasuries[g.playerFaction].food += 5000;
    const myCities = getFactionCities(g, g.playerFaction);
    if (myCities[0]) myCities[0].level = Math.max(3, myCities[0].level || 1);
    SFX.build();
    saveGame();
    showToast('QA：已發放 +5000 銅錢 / +5000 糧草並解鎖 T4 行商！');
    closeModal();
    if (appState.screen === 'map') renderWorldMap();
    else if (appState.screen === 'domestic') renderDomesticScreen();
  });
  document.getElementById('qa-preview-season')?.addEventListener('click', () => {
    if (!appState.game) return;
    const g = appState.game;
    const targetCityId = resolveOwnedDomesticCityId(g);
    if (!targetCityId) return;
    SFX.click();
    closeModal();
    appState.selectedCityId = targetCityId;
    appState.selectedTile = null;
    renderDomesticScreen();
    const stageEl = document.querySelector('.domestic-stage');
    const targetCity = g.cities[targetCityId];
    const nextSeason = g.season + 1;
    const sIdx = getSeasonIdx(nextSeason);
    const eff = getSeasonEffect(nextSeason);
    const seasonChars = ['春', '夏', '秋', '冬'];
    const buffers = appState.isoRenderer?.renderTransitionBuffers
      ? appState.isoRenderer.renderTransitionBuffers(targetCity, g.season, nextSeason)
      : null;
    if (stageEl && buffers) {
      playSeasonTransition({
        container: stageEl,
        buffers,
        seasonTitle: tSeasonLabel(nextSeason),
        seasonSeal: seasonChars[sIdx] || '季',
        seasonSub: `${tData('seasons', sIdx, 'name', eff.name)}・${tData('seasons', sIdx, 'role', eff.role)}：${tData('seasons', sIdx, 'shortDesc', eff.shortDesc)}`,
        reduced: isReducedSeasonFx(),
        onSwap: () => {
          if (appState.isoRenderer) appState.isoRenderer.render(targetCity, g.season, appState.selectedTile);
        },
        onDone: () => {
          showToast('QA：內城換季光影預覽完成');
        },
      });
    }
  });
}

function openPrivacyModal() {
  const isEn = getLang() === 'en';
  openModal(`
    <div class="modal-header">
      <div class="modal-title">${isEn ? 'Privacy Policy｜Inksteel Kingdoms' : '隱私權政策｜墨甲三國'}</div>
      <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
    </div>
    <div style="max-height:58dvh;overflow-y:auto;padding-right:6px;font-size:12.5px;line-height:1.65;color:var(--ink-text);">
      ${isEn ? `
        <p style="color:var(--ink-muted);margin-bottom:8px;">Kintovale Studio｜Last Updated: 2026-12-14</p>
        <p><strong>1. Local Saves &amp; Preferences:</strong> Campaign saves (Auto + 3 manual slots), Hall of Fame records, discovered generals, language, and audio settings are stored locally in your browser's <code>localStorage</code> (or host platform storage). We do not upload personal identity data to our own servers.</p>
        <p><strong>2. Anonymous Analytics:</strong> Web builds may use privacy-first analytics (Cloudflare Web Analytics) to record aggregate page views and anonymized gameplay milestones (tutorial completion, first siege outcome, season reached, campaign clear) to improve game balance.</p>
        <p><strong>3. Third-Party Platforms:</strong> No external ad networks are loaded on itch.io, Steam, or ad-free builds.</p>
        <p><strong>4. Contact:</strong> <span style="color:var(--gold-soft);">kintovale.studio@gmail.com</span></p>
      ` : `
        <p style="color:var(--ink-muted);margin-bottom:8px;">Kintovale Studio｜更新日期：2026-12-14</p>
        <p><strong>1. 本機存檔與設定：</strong>您的戰役進度（自動存檔＋3 組手動槽位）、名將殿堂紀錄、已發掘武將圖鑑、語言與音量設定皆僅儲存於您裝置瀏覽器的 <code>localStorage</code>（或所屬平台本機存檔），本工作室不會將您的個人身分資料上傳至自建伺服器。</p>
        <p><strong>2. 匿名流量與遊戲事件分析：</strong>網頁版可能透過 Cloudflare Web Analytics 收集去識別化的頁面瀏覽與基本遊戲里程碑事件（教學完成、初戰勝負、季數進度、統一破關），用於改善遊戲平衡與效能，不含姓名、電郵或精確定位。</p>
        <p><strong>3. 第三方平台與廣告：</strong>於 itch.io、Steam 或無廣告版本中不載入外部廣告。</p>
        <p><strong>4. 聯絡我們：</strong><span style="color:var(--gold-soft);">kintovale.studio@gmail.com</span></p>
      `}
    </div>
    <div class="modal-footer">
      <button id="btn-privacy-ok" class="btn-primary">${t('confirm')}</button>
    </div>
  `);
  document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
  document.getElementById('btn-privacy-ok')?.addEventListener('click', closeModal);
}

// ================= 10. 設定、音量滑桿、3 槽位存檔與匯出匯入 =================
function openSettingsModal() {
  let confirmReset = false;

  function renderSettings() {
    const bgmPct = Math.round(SFX.getBgmVolume() * 100);
    const sfxPct = Math.round(SFX.getSfxVolume() * 100);
    const lang = getLang();

    const slotRows = SAVE_SLOTS.map((sKey, idx) => {
      const data = loadFromSlot(sKey);
      const label = data ? `${getFactionName(data, data.playerFaction)} · ${tSeasonLabel(data.season)} (${getFactionCities(data, data.playerFaction).length}/12)` : t('emptySlot');
      return `
        <div class="save-slot-row">
          <span><strong>${t('slotLabel')} ${idx + 1}</strong>: ${label}</span>
          <div style="display:flex;gap:5px;">
            <button class="btn-ghost" data-save-slot="${sKey}" style="padding:2px 8px;font-size:11px;" ${!appState.game ? 'disabled' : ''}>${t('saveBtn')}</button>
            <button class="btn-ghost" data-load-slot="${sKey}" style="padding:2px 8px;font-size:11px;" ${!data ? 'disabled' : ''}>${t('loadBtn')}</button>
          </div>
        </div>
      `;
    }).join('');

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${t('settings')}</div>
        <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="sidebar-card">
          <div class="sidebar-kv">
            <span>${t('displayAudioTitle')}</span>
            <div style="display:flex;gap:6px;">
              <button class="btn-ghost" id="btn-settings-fs" style="padding:3px 10px;font-size:11.5px;">${icon('expand', 12)} ${t('fullscreen')}</button>
              <button class="btn-ghost" id="btn-settings-mute" style="padding:3px 10px;font-size:11.5px;${SFX.muted ? 'border-color:#ef4444;color:#fca5a5;' : ''}">${icon(SFX.muted ? 'volumeX' : 'volume2', 12)} ${SFX.muted ? tPair('已靜音', 'Muted') : tPair('音效開啟', 'Sound On')}</button>
            </div>
          </div>
        </div>

        <div class="sidebar-card">
          <div class="sidebar-kv"><span>${t('bgmVolume')}</span><strong id="lbl-bgm-pct">${bgmPct}%</strong></div>
          <div class="vol-row">
            <button class="btn-ghost" id="btn-bgm-dec" style="padding:2px 8px;font-size:11px;">-10%</button>
            <div class="vol-slider-track" id="track-bgm"><div class="vol-slider-fill" style="width:${bgmPct}%;"></div></div>
            <button class="btn-ghost" id="btn-bgm-inc" style="padding:2px 8px;font-size:11px;">+10%</button>
          </div>

          <div class="sidebar-kv" style="margin-top:6px;"><span>${t('sfxVolume')}</span><strong id="lbl-sfx-pct">${sfxPct}%</strong></div>
          <div class="vol-row">
            <button class="btn-ghost" id="btn-sfx-dec" style="padding:2px 8px;font-size:11px;">-10%</button>
            <div class="vol-slider-track" id="track-sfx"><div class="vol-slider-fill" style="width:${sfxPct}%;"></div></div>
            <button class="btn-ghost" id="btn-sfx-inc" style="padding:2px 8px;font-size:11px;">+10%</button>
          </div>
        </div>

        <div class="sidebar-card">
          <div class="sidebar-kv">
            <span>${t('languageLabel')}</span>
            <div style="display:flex;gap:6px;">
              <button class="btn-ghost" data-lang="zh-TW" style="padding:2px 9px;font-size:11px;${lang === 'zh-TW' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">繁體中文</button>
              <button class="btn-ghost" data-lang="en" style="padding:2px 9px;font-size:11px;${lang === 'en' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">English</button>
            </div>
          </div>
        </div>

        <div class="sidebar-card">
          <div class="sidebar-kv">
            <span>${tPair('換季光影動畫', 'Season Light FX')}</span>
            <button class="btn-ghost" id="btn-toggle-reduced-season" style="padding:2px 10px;font-size:11px;${isReducedSeasonFx() ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">${isReducedSeasonFx() ? tPair('精簡換季 (0.9s)', 'Fast (0.9s)') : tPair('完整光影 (2.6s)', 'Full (2.6s)')}</button>
          </div>
          <div class="sidebar-kv" style="margin-top:6px;">
            <span>${tPair('內城建築顯示', 'City Building Style')}</span>
            <button class="btn-ghost" id="btn-settings-bld-mode" style="padding:2px 10px;font-size:11px;${getBuildingRenderMode() === '3d' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">${getBuildingRenderMode() === '3d' ? tPair('建築：3D 水墨', 'Bldg: 3D Ink') : tPair('建築：2D 手繪', 'Bldg: 2D Art')}</button>
          </div>
        </div>

        <div class="sidebar-card">
          <div style="font-weight:800;color:var(--gold-soft);font-size:12px;margin-bottom:4px;">${t('saveSlotsTitle')}</div>
          ${slotRows}
        </div>

        <div class="sidebar-card">
          <div style="font-weight:800;color:var(--gold-soft);font-size:12px;margin-bottom:4px;">${t('exportImportTitle')}</div>
          <textarea id="save-string-box" class="ink-textarea" placeholder="${t('saveStrPlaceholder')}"></textarea>
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
            <button id="btn-export-str" class="btn-ghost" style="font-size:11.5px;" ${!appState.game ? 'disabled' : ''}>${t('exportBtn')}</button>
            <button id="btn-import-str" class="btn-primary" style="font-size:11.5px;">${t('importBtn')}</button>
            <button id="btn-settings-privacy" class="btn-ghost" style="margin-left:auto;font-size:11.5px;">${t('privacyPolicy')}</button>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;">
          ${confirmReset
            ? `<div style="display:flex;gap:6px;align-items:center;"><span style="font-size:12px;color:#fca5a5;">${t('confirmResetAsk')}</span><button id="btn-reset-confirm" class="btn-danger" style="font-size:11.5px;">${t('confirmResetBtn')}</button><button id="btn-reset-cancel" class="btn-ghost" style="font-size:11.5px;">${t('cancel')}</button></div>`
            : `<button id="btn-reset-ask" class="btn-danger" style="font-size:11.5px;">${t('resetAllSaves')}</button>`}
        </div>
      </div>
    `);

    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);

    const bindTrack = (trackId, setter) => {
      const trk = document.getElementById(trackId);
      if (!trk) return;
      trk.addEventListener('click', (e) => {
        const rect = trk.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        setter(Math.round(ratio * 20) / 20);
        SFX.click();
        renderSettings();
      });
    };
    bindTrack('track-bgm', (v) => SFX.setBgmVolume(v));
    bindTrack('track-sfx', (v) => SFX.setSfxVolume(v));
    document.getElementById('btn-bgm-dec')?.addEventListener('click', () => { SFX.setBgmVolume(SFX.getBgmVolume() - 0.1); SFX.click(); renderSettings(); });
    document.getElementById('btn-bgm-inc')?.addEventListener('click', () => { SFX.setBgmVolume(SFX.getBgmVolume() + 0.1); SFX.click(); renderSettings(); });
    document.getElementById('btn-sfx-dec')?.addEventListener('click', () => { SFX.setSfxVolume(SFX.getSfxVolume() - 0.1); SFX.click(); renderSettings(); });
    document.getElementById('btn-sfx-inc')?.addEventListener('click', () => { SFX.setSfxVolume(SFX.getSfxVolume() + 0.1); SFX.click(); renderSettings(); });
    document.getElementById('btn-toggle-reduced-season')?.addEventListener('click', () => {
      setReducedSeasonFx(!isReducedSeasonFx());
      SFX.click();
      renderSettings();
    });
    document.getElementById('btn-settings-bld-mode')?.addEventListener('click', () => {
      const next = getBuildingRenderMode() === '3d' ? '2d' : '3d';
      setBuildingRenderMode(next);
      SFX.click();
      renderSettings();
      if (appState.screen === 'domestic') renderDomesticScreen();
    });

    modalBox.querySelectorAll('[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setLang(btn.dataset.lang);
        syncLandscapeGateText();
        SFX.click();
        renderSettings();
        if (appState.screen === 'title') renderTitleScreen();
        else if (appState.screen === 'map') renderWorldMap();
        else if (appState.screen === 'domestic') renderDomesticScreen();
      });
    });

    modalBox.querySelectorAll('[data-save-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (saveToSlot(btn.dataset.saveSlot)) {
          SFX.click();
          showToast(tPair('已儲存至手動槽位！', 'Saved to slot!'));
          renderSettings();
        }
      });
    });

    modalBox.querySelectorAll('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const loaded = loadFromSlot(btn.dataset.loadSlot);
        if (!loaded) return showToast(tPair('讀取失敗', 'Load failed'));
        SFX.click();
        appState.game = loaded;
        appState.selectedCityId = getFactionCities(loaded, loaded.playerFaction)[0]?.id || 'xuchang';
        saveGame();
        closeModal();
        renderWorldMap();
        showToast(tPair('已讀取存檔進度！', 'Save loaded!'));
      });
    });

    document.getElementById('btn-export-str')?.addEventListener('click', () => {
      const box = document.getElementById('save-string-box');
      if (!box || !appState.game) return;
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(appState.game))));
      box.value = encoded;
      box.select();
      try { navigator.clipboard?.writeText(encoded); } catch {}
      SFX.click();
      showToast(tPair('已匯出存檔字串！', 'Save string exported!'));
    });

    document.getElementById('btn-import-str')?.addEventListener('click', () => {
      const box = document.getElementById('save-string-box');
      const raw = box?.value?.trim();
      if (!raw) return showToast(tPair('請先貼上存檔字串', 'Paste a save string first.'));
      try {
        const jsonStr = raw.startsWith('{') ? raw : decodeURIComponent(escape(atob(raw)));
        const parsed = JSON.parse(jsonStr);
        if (!parsed || !parsed.cities || !parsed.playerFaction) throw new Error('invalid');
        sanitizeGenerals(parsed);
        appState.game = parsed;
        appState.selectedCityId = getFactionCities(parsed, parsed.playerFaction)[0]?.id || 'xuchang';
        saveGame();
        SFX.click();
        closeModal();
        renderWorldMap();
        showToast(tPair('已成功匯入存檔！', 'Save imported!'));
      } catch {
        SFX.warn();
        showToast(tPair('存檔字串格式無效', 'Invalid save string format.'));
      }
    });

    document.getElementById('btn-settings-privacy')?.addEventListener('click', () => { SFX.click(); openPrivacyModal(); });
    document.getElementById('btn-reset-ask')?.addEventListener('click', () => { confirmReset = true; SFX.click(); renderSettings(); });
    document.getElementById('btn-reset-cancel')?.addEventListener('click', () => { confirmReset = false; SFX.click(); renderSettings(); });
    document.getElementById('btn-reset-confirm')?.addEventListener('click', () => {
      try { localStorage.removeItem(SAVE_KEY); } catch {}
      SFX.warn();
      confirmReset = false;
      showToast(tPair('已清除自動存檔', 'Auto-save cleared.'));
      closeModal();
      if (appState.screen === 'title') renderTitleScreen();
    });
  }

  renderSettings();
}

// ================= PC 快捷鍵（Space=戰場暫停 / 1-5=施放武將大絕 / Esc=關閉視窗） =================
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (e.key === 'Escape') {
      if (modalBackdrop && !modalBackdrop.classList.contains('hidden')) {
        closeModal();
      }
      return;
    }
    if (appState.screen === 'battle' && appState.battleEngine && !appState.battleEngine.finished) {
      if (e.code === 'Space') {
        e.preventDefault();
        document.getElementById('btn-battle-pause')?.click();
      } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        const btns = document.querySelectorAll('.ult-card');
        if (btns[idx] && !btns[idx].disabled) btns[idx].click();
      }
    }
  });
}

// ================= v3.6.4 版本更新通知與一鍵自動刷新 =================
const appUpdateState = { checkedAt: 0, latestVersion: null, notes: '', dismissed: false };

function renderUpdateBanner() {
  const existing = document.getElementById('app-update-banner');
  if (appUpdateState.dismissed || !appUpdateState.latestVersion || appUpdateState.latestVersion === GAME_VERSION) {
    if (existing) existing.remove();
    return;
  }
  const el = existing || document.createElement('div');
  el.id = 'app-update-banner';
  el.className = 'update-banner';
  const verText = appUpdateState.latestVersion;
  const safeNote = String(appUpdateState.notes || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const noteAttr = safeNote ? ` title="${safeNote}"` : '';
  el.innerHTML = `
    <span class="update-banner-text"${noteAttr}>${icon('spark', 13)} ${tPair(`發現新版本 ${verText}`, `New version ${verText} available`)}</span>
    <button id="btn-apply-update" class="btn-primary update-banner-btn">${tPair('立即更新', 'Update Now')}</button>
    <button id="btn-dismiss-update" class="btn-ghost update-banner-close">${tPair('稍後', 'Later')}</button>
  `;
  if (!existing) document.body.appendChild(el);
  const applyBtn = el.querySelector('#btn-apply-update');
  const closeBtn = el.querySelector('#btn-dismiss-update');
  if (applyBtn) {
    applyBtn.onclick = async () => {
      applyBtn.disabled = true;
      applyBtn.textContent = tPair('更新中...', 'Updating...');
      try { if (appState.game) saveGame(); } catch {}
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch {}
      const url = `${window.location.pathname}?v=${encodeURIComponent(verText)}&t=${Date.now()}`;
      window.location.replace(url);
    };
  }
  if (closeBtn) {
    closeBtn.onclick = () => {
      appUpdateState.dismissed = true;
      el.remove();
    };
  }
}

async function checkForAppUpdate(force = false) {
  const now = Date.now();
  if (!force && now - appUpdateState.checkedAt < 30000) return;
  appUpdateState.checkedAt = now;
  try {
    const res = await fetch(`./version.json?t=${now}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data && typeof data.version === 'string' && data.version && data.version !== GAME_VERSION) {
      appUpdateState.latestVersion = data.version;
      appUpdateState.notes = typeof data.notes === 'string' ? data.notes : '';
      renderUpdateBanner();
    }
  } catch {
    // 離線或本機 file:// 預覽時靜默忽略
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkForAppUpdate(false);
});

// ================= 啟動初始化 =================
async function boot() {
  try {
    checkForAppUpdate(true);
    await Platform.init();
    updateLandscapeGate();
    const coldDone = (() => {
      try { return localStorage.getItem(COLD_OPEN_KEY) === '1'; } catch { return true; }
    })();
    if (!coldDone && !loadSavedGame()) {
      startColdOpen();
    } else {
      renderTitleScreen();
    }
  } catch (err) {
    console.error('[墨甲三國] boot error:', err);
    renderTitleScreen();
  }
}

boot();


// ================= v3.3 自由模式開局設定頁 =================
function openFreeModeSetupModal() {
  const discovered = getDiscoveredGenerals();
  const rosterPool = discovered.length > 0 ? discovered.filter((id) => GENERALS[id]) : ['caocao', 'liubei', 'sunquan'];
  let pickedGens = [rosterPool[0] || 'caocao'];
  let startCityId = 'xuchang';
  const mods = { shuffle: false, besieged: false, lone_city: false, tactics: false };

  function render() {
    const genChips = rosterPool.map((gid) => {
      const gm = GENERALS[gid];
      const active = pickedGens.includes(gid);
      return `<button class="freemode-chip ${active ? 'active' : ''}" data-fm-gen="${gid}">${tData('generals', gid, 'name', gm.name)}</button>`;
    }).join('');

    const cityChips = CITIES.map((c) => {
      const active = !mods.shuffle && startCityId === c.id;
      return `<button class="freemode-chip ${active ? 'active' : ''}" data-fm-city="${c.id}" ${mods.shuffle ? 'disabled' : ''}>${tData('cities', c.id, 'name', c.name)}</button>`;
    }).join('');

    const modCards = FREE_MODE_MODIFIERS.map((m) => {
      const active = !!mods[m.key];
      const mName = tData('modifiers', m.id, 'name', m.name);
      const mDesc = tData('modifiers', m.id, 'desc', m.desc);
      const sealNm = tData('modifiers', m.id, 'sealName', m.sealName);
      return `
        <div class="freemode-mod-card ${active ? 'active' : ''}" data-fm-mod="${m.key}">
          <div>
            <div style="font-size:12.5px;font-weight:800;color:${active ? '#fde047' : '#fff6dc'};">${active ? '✓ ' : ''}${mName} <span class="pill pill-gold" style="font-size:10px;margin-left:4px;">${sealNm}</span></div>
            <div style="font-size:11px;color:var(--ink-muted);margin-top:2px;">${mDesc}</div>
          </div>
        </div>
      `;
    }).join('');

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('crown', 16)} ${t('freeModeTitle')}</div>
        <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;max-height:62dvh;overflow-y:auto;">
        <div class="freemode-section">
          <div style="font-size:12px;font-weight:800;color:var(--gold-soft);">${t('freeModePickGens')} (${pickedGens.length}/3)</div>
          <div class="freemode-chip-grid">${genChips}</div>
        </div>
        <div class="freemode-section ${mods.shuffle ? 'is-disabled' : ''}">
          <div style="font-size:12px;font-weight:800;color:var(--gold-soft);">${t('freeModePickCity')}</div>
          ${mods.shuffle ? `<div style="font-size:11px;color:#fde047;margin-top:3px;">${t('freeModeShuffleLocked')}</div>` : ''}
          <div class="freemode-chip-grid">${cityChips}</div>
        </div>
        <div class="freemode-section">
          <div style="font-size:12px;font-weight:800;color:var(--gold-soft);margin-bottom:5px;">${t('freeModeModifiers')}</div>
          <div style="display:flex;flex-direction:column;gap:5px;">${modCards}</div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn-ghost" id="btn-fm-cancel">${t('cancel')}</button>
        <button class="btn-primary" id="btn-fm-go" ${pickedGens.length === 0 ? 'disabled' : ''}>${icon('swords', 14)} ${t('freeModeStart')}</button>
      </div>
    `, { wide: true });

    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    document.getElementById('btn-fm-cancel')?.addEventListener('click', closeModal);
    modalBox.querySelectorAll('[data-fm-gen]').forEach((btn) => {
      btn.addEventListener('click', () => {
        SFX.click();
        const gid = btn.dataset.fmGen;
        if (pickedGens.includes(gid)) {
          if (pickedGens.length > 1) pickedGens = pickedGens.filter((x) => x !== gid);
        } else if (pickedGens.length < 3) {
          pickedGens.push(gid);
        } else {
          showToast(tPair('最多選擇 3 名初始武將', 'Max 3 starting generals'));
        }
        render();
      });
    });
    modalBox.querySelectorAll('[data-fm-city]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (mods.shuffle) return;
        SFX.click();
        startCityId = btn.dataset.fmCity;
        render();
      });
    });
    modalBox.querySelectorAll('[data-fm-mod]').forEach((card) => {
      card.addEventListener('click', () => {
        SFX.click();
        const k = card.dataset.fmMod;
        mods[k] = !mods[k];
        render();
      });
    });
    document.getElementById('btn-fm-go')?.addEventListener('click', () => {
      SFX.unlockAndPlay();
      SFX.click();
      closeModal();
      const newGame = createNewGame('player', {
        freeMode: true,
        startingGenerals: pickedGens,
        startCityId,
        modifiers: mods,
      });
      appState.game = newGame;
      appState.selectedCityId = newGame.selectedCityId;
      appState.mapZoom = 1.0;
      appState.mapPanX = 0;
      appState.mapPanY = 0;
      saveGame();
      runInkTransition(
        getFactionName(newGame, 'player'),
        tSeasonLabel(1),
        tPair('自由模式・群雄逐鹿', 'Free Mode · Rise of Warlords'),
        () => renderWorldMap()
      );
    });
  }
  render();
}

// ================= v3.3 武將 Lv.3 分支天賦佇列彈窗 =================
function openPendingBranchTalentModal(onComplete = null) {
  const g = appState.game;
  if (!g || !Array.isArray(g.pendingBranchChoices) || g.pendingBranchChoices.length === 0) {
    if (onComplete) onComplete();
    return;
  }
  const gid = g.pendingBranchChoices[0];
  const gs = g.generals[gid];
  const gm = GENERALS[gid];
  if (!gs || !gm || gs.branchTalent || gs.owner !== g.playerFaction) {
    g.pendingBranchChoices.shift();
    openPendingBranchTalentModal(onComplete);
    return;
  }
  const role = gm.role || 'warrior';
  const pool = BRANCH_TALENTS[role] || BRANCH_TALENTS.warrior;
  const gName = tData('generals', gid, 'name', gm.name);

  openModal(`
    <div class="modal-header">
      <div class="modal-title">${icon('crown', 16)} ${t('branchTitle')}</div>
      <span class="pill pill-gold">${gName} · Lv.${gs.level}</span>
    </div>
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
      <img src="${gm.avatarImg}" alt="${gName}" style="width:48px;height:48px;border-radius:8px;border:1.5px solid var(--gold-bright);object-fit:cover;" />
      <div style="font-size:12.5px;color:#fff6dc;line-height:1.45;">
        ${tPair(`【${gName}】功勳已達 Lv.3，請從以下兩項專屬分支天賦中擇一永久習得：`, `${gName} reached Lv.3! Choose one permanent branch talent:`)}
      </div>
    </div>
    <div class="branch-choice-grid">
      ${pool.map((tal) => {
        const tNm = tData('talents', tal.id, 'name', tal.name);
        const tDs = tData('talents', tal.id, 'desc', tal.desc);
        return `
          <button class="branch-choice-card" data-branch-id="${tal.id}">
            <div style="font-size:14px;font-weight:800;color:#fde047;">${tNm}</div>
            <div style="font-size:12px;color:#fff6dc;line-height:1.45;">${tDs}</div>
            <div style="margin-top:auto;font-size:11px;color:var(--gold-soft);font-weight:700;">→ ${t('branchChoose')}</div>
          </button>
        `;
      }).join('')}
    </div>
  `);

  modalBox.querySelectorAll('[data-branch-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.build();
      const res = chooseGeneralBranchTalent(g, gid, btn.dataset.branchId);
      if (res.ok) {
        showToast(res.toast);
        evaluateAchievements(g);
        saveGame();
      }
      closeModal();
      if (g.pendingBranchChoices.length > 0) {
        openPendingBranchTalentModal(onComplete);
      } else {
        if (appState.screen === 'map') renderWorldMap();
        else if (appState.screen === 'domestic') renderDomesticScreen();
        if (onComplete) onComplete();
      }
    });
  });
}

// ================= v3.3 0 AP 武將換裝挑選器（從武將詳情觸發） =================
function openEquipPickerForGeneral(generalId, onBack = null) {
  const g = appState.game;
  const gm = GENERALS[generalId];
  const gName = tData('generals', generalId, 'name', gm?.name || generalId);
  const equips = (g.warehouse || []).filter((w) => ITEMS[w.itemId]?.type === 'equip');

  openModal(`
    <div class="modal-header">
      <div class="modal-title">${icon('swords', 15)} ${gName} · ${t('equipChange')}</div>
      <button class="btn-ghost" id="btn-ep-back">${t('close')}</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:6px;max-height:55dvh;overflow-y:auto;">
      ${equips.length === 0 ? `<div style="font-size:12px;color:var(--ink-muted);padding:12px 0;">${t('whEmpty')}</div>` : equips.map((w) => {
        const meta = ITEMS[w.itemId];
        const iName = tData('items', meta.id, 'name', meta.name);
        const iDesc = tData('items', meta.id, 'desc', meta.desc);
        const eqBy = w.equippedBy ? tData('generals', w.equippedBy, 'name', GENERALS[w.equippedBy]?.name || w.equippedBy) : null;
        return `
          <div class="wh-row tier-${meta.tier}">
            <div class="item-icon-box" style="width:40px;height:40px;"><img src="${meta.img}" alt="${iName}" /></div>
            <div style="flex:1;min-width:0;">
              <div style="font-size:12.5px;font-weight:800;color:${meta.tier === 'gold' ? '#fde047' : '#93c5fd'};">${iName} ${eqBy ? `<span class="pill" style="font-size:10px;">${eqBy} ${t('whEquippedBy')}</span>` : ''}</div>
              <div style="font-size:11px;color:#e7e5e4;">${iDesc}</div>
            </div>
            <button class="btn-primary" data-pick-uid="${w.uid}" style="padding:4px 10px;font-size:11px;" ${w.equippedBy === generalId ? 'disabled' : ''}>${w.equippedBy === generalId ? t('whEquippedBy') : tPair('裝備', 'Equip')}</button>
          </div>
        `;
      }).join('')}
    </div>
  `);

  document.getElementById('btn-ep-back')?.addEventListener('click', () => { SFX.click(); if (onBack) onBack(); else closeModal(); });
  modalBox.querySelectorAll('[data-pick-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.build();
      const res = equipItemToGeneral(g, btn.dataset.pickUid, generalId);
      showToast(res.ok ? res.toast : res.error);
      saveGame();
      if (onBack) onBack(); else closeModal();
    });
  });
}

// ================= v3.4 行商市集（掛畫卷軸展開＋行商立繪＋方格倉庫） =================
function openMarketModal() {
  const g = appState.game;
  if (!g.market?.shelf || g.market.shelf.length === 0) {
    refreshMarketShelf(g, false);
  }
  if (g.market) g.market.hasNewStock = false;
  saveGame();

  let inspectMode = 'shelf'; // 'shelf' | 'warehouse'
  let selectedSlotIdx = 0;
  let selectedWhUid = null;
  let whTab = 'all';
  let showTierInfo = false;
  let shouldUnrollOnce = g.market && g.market.unrollPlayedSeason !== g.season;
  if (shouldUnrollOnce) {
    g.market.unrollPlayedSeason = g.season;
    saveGame();
  }

  const hasLegendaryOnShelf = () => (g.market?.shelf || []).some((sl) => !sl.sold && ITEMS[sl.itemId]?.tier === 'gold');
  let merchantLine = hasLegendaryOnShelf()
    ? tPair('噓——今日帳中藏有傳說級奇珍，客官切莫錯過！', 'Psst—a Legendary relic is on the shelf today!')
    : tPair('客官請看，這批皆是走遍九州收來的上等貨色！', 'Welcome, Lord! Finest curios from across the realm.');

  function render() {
    const cfg = getMarketConfig(g);
    const tr = g.treasuries[g.playerFaction];
    const shelf = g.market?.shelf || [];
    const selSlot = shelf[selectedSlotIdx] || shelf[0];
    const selMeta = selSlot ? ITEMS[selSlot.itemId] : null;
    const animClass = shouldUnrollOnce ? 'market-unroll-anim' : '';
    shouldUnrollOnce = false;

    const anySoldOut = shelf.length > 0 && shelf.some((sl) => sl.sold);
    const canManualRefresh = cfg.maxManualRefresh > 0 && cfg.usedRefresh < cfg.maxManualRefresh;
    const refreshDisabled = !canManualRefresh || tr.gold < cfg.nextRefreshCost;
    const refreshBtnLabel = cfg.maxManualRefresh <= 0
      ? tPair('手動刷新（T2 開放）', 'Refresh (Tier 2)')
      : (!canManualRefresh
        ? t('marketRefreshed')
        : tPair(`手動刷新 (${cfg.nextRefreshCost}錢 · ${cfg.usedRefresh}/${cfg.maxManualRefresh})`, `Refresh (${cfg.nextRefreshCost}G · ${cfg.usedRefresh}/${cfg.maxManualRefresh})`));

    const allLegendaries = ITEM_LIST.filter((i) => i.tier === 'gold' && !i.shopExclude);
    const ownedGoldSet = new Set((g.warehouse || []).map((w) => w.itemId));
    const tierInfoHtml = showTierInfo ? `
      <div class="market-tier-popover">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong style="color:var(--gold-bright);font-size:11.5px;">${t('marketTierRulesTitle')}（${tPair(`目前 T${cfg.tier}`, `Current T${cfg.tier}`)}）</strong>
          <button class="btn-ghost" id="btn-close-tier-info" style="padding:1px 6px;font-size:10px;">${t('close')}</button>
        </div>
        <div style="font-size:10.5px;color:#e7e5e4;line-height:1.45;margin-bottom:6px;">
          <div style="${cfg.tier === 1 ? 'color:#fde047;font-weight:700;' : ''}">${tPair('T1（第1季起）：2格｜白裝消耗品｜不可刷新', 'T1 (S1): 2 Slots | White consumables | Refresh locked')}</div>
          <div style="${cfg.tier === 2 ? 'color:#fde047;font-weight:700;' : ''}">${tPair('T2（3城或Lv.2城≥1）：3格｜開放藍裝＋10%傳說｜刷新1次(80錢)', 'T2 (3 cities or Lv.2≥1): 3 Slots | Blue + 10% Gold | 1 Refresh (80G)')}</div>
          <div style="${cfg.tier === 3 ? 'color:#fde047;font-weight:700;' : ''}">${tPair('T3（6城或Lv.2城≥2）：4格｜18%傳說｜刷新2次(80/240錢)', 'T3 (6 cities or Lv.2≥2): 4 Slots | 18% Gold | 2 Refreshes (80/240G)')}</div>
          <div style="${cfg.tier === 4 ? 'color:#fde047;font-weight:700;' : ''}">${tPair('T4（洛陽/長安/建業/梓潼或Lv.3城）：5格｜28%傳說｜秘庫特調(1200錢)', 'T4 (Luoyang/Changan/Jianye/Zitong or Lv.3): 5 Slots | 28% Gold | Secret Vault (1200G)')}</div>
        </div>
        <div style="font-size:10.5px;color:var(--gold-soft);font-weight:700;margin-bottom:3px;">${tPair(`傳說奇珍圖鑑 (${allLegendaries.filter((x) => ownedGoldSet.has(x.id)).length}/${allLegendaries.length})`, `Legendary Checklist (${allLegendaries.filter((x) => ownedGoldSet.has(x.id)).length}/${allLegendaries.length})`)}</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;">
          ${allLegendaries.map((lg) => {
            const owned = ownedGoldSet.has(lg.id);
            const nm = tData('items', lg.id, 'name', lg.name);
            return `<span class="pill ${owned ? 'pill-gold' : ''}" style="font-size:10px;opacity:${owned ? 1 : 0.55};">${owned ? '✓ ' : ''}${nm}</span>`;
          }).join('')}
        </div>
      </div>
    ` : '';

    const shelfHtml = shelf.map((sl, idx) => {
      const meta = ITEMS[sl.itemId];
      if (!meta) return '';
      const iName = tData('items', meta.id, 'name', meta.name);
      const iDesc = tData('items', meta.id, 'desc', meta.desc);
      const tierLabel = meta.tier === 'gold' ? t('tierGold') : meta.tier === 'blue' ? t('tierBlue') : t('tierWhite');
      const tierColor = meta.tier === 'gold' ? '#fde047' : meta.tier === 'blue' ? '#93c5fd' : '#cbd5e1';
      const canBuy = !sl.sold && tr.gold >= meta.cost;
      const isSel = inspectMode === 'shelf' && idx === selectedSlotIdx;
      return `
        <div class="item-card tier-${meta.tier} ${isSel ? 'selected' : ''} ${sl.sold ? 'sold' : ''}" data-mk-slot="${idx}">
          <div style="display:flex;align-items:center;gap:6px;">
            <div class="item-icon-box"><img src="${meta.img}" alt="${iName}" loading="eager" onerror="this.style.display='none';this.parentElement.innerHTML='<svg width=22 height=22 viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'#d4a853\' stroke-width=\'2\'><path d=\'M6 3h12l4 6-10 13L2 9Z\'/></svg>'" /></div>
            <div style="min-width:0;">
              <div style="font-size:11.5px;font-weight:800;color:${tierColor};line-height:1.25;">${iName}</div>
              <div style="font-size:10px;color:var(--gold-soft);font-weight:700;display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:2px;">
                <span>${meta.cost} ${t('goldUnit')}</span>
                <span style="font-size:9px;padding:0 4px;border-radius:999px;border:1px solid ${tierColor};color:${tierColor};">${tierLabel}</span>
              </div>
            </div>
          </div>
          <div style="font-size:10px;color:#e7e5e4;line-height:1.35;flex:1;">${iDesc}</div>
          <button class="btn-primary" data-mk-buy="${idx}" style="width:100%;padding:4px 6px;font-size:11px;" ${!canBuy ? 'disabled' : ''}>
            ${sl.sold ? t('marketSoldOut') : `${t('marketBuy')} (${meta.cost})`}
          </button>
        </div>
      `;
    }).join('');

    const whList = (g.warehouse || []).filter((w) => {
      const m = ITEMS[w.itemId];
      if (!m) return false;
      if (whTab === 'equip') return m.type === 'equip';
      if (whTab === 'consumable') return m.type === 'consumable';
      return true;
    });

    if (inspectMode === 'warehouse' && !whList.some((w) => w.uid === selectedWhUid)) {
      if (whList.length > 0) selectedWhUid = whList[0].uid;
      else { inspectMode = 'shelf'; selectedWhUid = null; }
    }

    const whGridHtml = whList.length === 0
      ? `<div style="font-size:11px;color:var(--ink-muted);padding:10px 4px;text-align:center;">${t('whEmpty')}</div>`
      : `<div class="market-wh-grid">${whList.map((w) => {
          const m = ITEMS[w.itemId];
          const iName = tData('items', m.id, 'name', m.name);
          const isSel = inspectMode === 'warehouse' && w.uid === selectedWhUid;
          const eqGen = w.equippedBy ? getGeneralMeta(w.equippedBy) : null;
          const eqAvatar = eqGen?.avatarImg || eqGen?.cardImg || '';
          const qtyTag = (w.qty || 1) > 1 ? `<span class="wh-tile-qty">×${w.qty}</span>` : '';
          const topBadge = eqGen
            ? `<span class="wh-tile-eq" title="${tData('generals', eqGen.id, 'name', eqGen.name)}"><img src="${eqAvatar}" alt="" /></span>`
            : (m.lockedNoSell ? `<span class="wh-tile-lock">${tPair('傳', 'L')}</span>` : '');
          return `
            <button class="wh-tile tier-${m.tier} ${isSel ? 'selected' : ''}" data-mk-wh="${w.uid}" title="${iName}">
              <img src="${m.img}" alt="${iName}" />
              ${topBadge}
              ${qtyTag}
            </button>
          `;
        }).join('')}</div>`;

    let compareHtml = '';
    if (inspectMode === 'warehouse' && selectedWhUid) {
      const wObj = (g.warehouse || []).find((w) => w.uid === selectedWhUid);
      const wm = wObj ? ITEMS[wObj.itemId] : null;
      if (wObj && wm) {
        const wName = tData('items', wm.id, 'name', wm.name);
        const wDesc = tData('items', wm.id, 'desc', wm.desc);
        const wTier = wm.tier === 'gold' ? t('tierGold') : wm.tier === 'blue' ? t('tierBlue') : t('tierWhite');
        const eqBy = wObj.equippedBy ? tData('generals', wObj.equippedBy, 'name', GENERALS[wObj.equippedBy]?.name || wObj.equippedBy) : null;
        const statusStr = eqBy
          ? tPair(`${eqBy} 裝備中`, `Equipped by ${eqBy}`)
          : (wm.lockedNoSell
            ? t('whLockedNoSell')
            : (wm.type === 'consumable' ? `${t('whTabConsumable')} ×${wObj.qty || 1}` : tPair('未裝備', 'Unequipped')));
        const sellBtn = (!eqBy && wm.tier === 'blue' && wm.sellPrice > 0)
          ? `<button class="btn-danger" id="btn-mk-sell-selected" data-mk-sell="${wObj.uid}" style="padding:3px 9px;font-size:11px;flex-shrink:0;">${t('whSell')} +${wm.sellPrice}</button>`
          : '';
        compareHtml = `
          <span style="min-width:0;line-height:1.35;">${tPair(`倉庫【${wTier}・${wName}】：${wDesc}｜${statusStr}`, `Warehouse [${wTier} · ${wName}]: ${wDesc} | ${statusStr}`)}</span>
          ${sellBtn}
        `;
      }
    } else if (selMeta) {
      const sameTierOwned = (g.warehouse || []).filter((w) => ITEMS[w.itemId]?.type === selMeta.type).length;
      const emptyCount = selMeta.type === 'equip'
        ? getFactionGenerals(g, g.playerFaction).filter((gs) => !getGeneralEquippedItem(g, gs.id)).length
        : 0;
      const emptySuffix = selMeta.type === 'equip'
        ? tPair(`｜未裝備武將：${emptyCount} 人`, ` | Unequipped Generals: ${emptyCount}`)
        : '';
      const selTierLabel = selMeta.tier === 'gold' ? t('tierGold') : selMeta.tier === 'blue' ? t('tierBlue') : t('tierWhite');
      compareHtml = `
        <span style="min-width:0;line-height:1.35;">${tPair(
          `預覽【${selTierLabel}・${selMeta.name}】：${selMeta.desc}｜倉庫同類物品：${sameTierOwned} 件`,
          `Selected [${selTierLabel} · ${tData('items', selMeta.id, 'name', selMeta.name)}]: ${tData('items', selMeta.id, 'desc', selMeta.desc)} | Owned similar: ${sameTierOwned}`
        ) + emptySuffix}</span>
      `;
    }

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('coins', 16)} ${t('marketTitle')}</div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button class="btn-ghost" id="btn-mk-to-wh" style="font-size:11.5px;">${t('warehouseTitle')}</button>
          <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
        </div>
      </div>
      <div class="market-scroll-roller"></div>
      <div class="market-shell ${animClass}">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;flex-shrink:0;">
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <span class="pill pill-gold">${icon('coins', 12)} ${tr.gold}</span>
            <button class="pill pill-clickable" id="btn-mk-tier-info" type="button" title="${t('marketTierRulesTitle')}">
              T${cfg.tier} · ${t('marketGoldRate')} ${cfg.goldPct}% (${cfg.slots}${tPair('格', ' Slots')}) ${icon('info', 11)}
            </button>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            ${cfg.hasSecretVault ? `
              <button class="btn-ghost" id="btn-mk-secret-vault" style="font-size:11px;padding:4px 10px;opacity:0.5;cursor:not-allowed;" disabled title="${tPair('平衡調整中，暫時關閉', 'Temporarily disabled for balancing')}">
                ${t('marketSecretVaultBtn')}
              </button>
            ` : ''}
            <button class="btn-ghost" id="btn-mk-refresh" style="font-size:11px;padding:4px 10px;" ${refreshDisabled ? 'disabled' : ''}>
              ${refreshBtnLabel}
            </button>
          </div>
        </div>
        ${tierInfoHtml}

        <div class="market-split">
          <div class="market-pane">
            <div class="market-shelf-grid">${shelfHtml}</div>
            ${anySoldOut ? `<div class="market-restock-hint">${t('marketRestockHint')}</div>` : ''}
          </div>
          <div class="market-right-col">
            <div class="market-merchant-stage">
              <div class="merchant-speech-bubble">
                <div class="merchant-name-tag">${tPair('九州行商', 'Wandering Merchant')}</div>
                <div class="merchant-speech-text">${merchantLine}</div>
              </div>
              <img class="merchant-portrait" src="./assets/market/merchant.webp" alt="${tPair('九州行商', 'Merchant')}" />
            </div>
            <div class="market-pane market-wh-pane">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-shrink:0;">
                <strong style="font-size:11.5px;color:var(--gold-soft);">${t('warehouseTitle')} (${(g.warehouse || []).length})</strong>
                <div class="wh-tabs">
                  <button class="wh-tab-btn ${whTab === 'all' ? 'active' : ''}" data-mk-tab="all">${t('whTabAll')}</button>
                  <button class="wh-tab-btn ${whTab === 'equip' ? 'active' : ''}" data-mk-tab="equip">${t('whTabEquip')}</button>
                  <button class="wh-tab-btn ${whTab === 'consumable' ? 'active' : ''}" data-mk-tab="consumable">${t('whTabConsumable')}</button>
                </div>
              </div>
              ${whGridHtml}
            </div>
          </div>
        </div>

        <div class="market-compare-strip">
          ${compareHtml}
        </div>
      </div>
    `, { wide: true });

    document.getElementById('btn-close-modal')?.addEventListener('click', () => {
      closeModal();
      if (appState.screen === 'map') renderWorldMap();
      else if (appState.screen === 'domestic') renderDomesticScreen();
    });
    document.getElementById('btn-mk-to-wh')?.addEventListener('click', () => { SFX.click(); openWarehouseModal(); });
    document.getElementById('btn-mk-tier-info')?.addEventListener('click', () => { SFX.click(); showTierInfo = !showTierInfo; render(); });
    document.getElementById('btn-close-tier-info')?.addEventListener('click', () => { SFX.click(); showTierInfo = false; render(); });
    document.getElementById('btn-mk-secret-vault')?.addEventListener('click', () => {
      const r = buySecretVaultItem(g);
      if (r.ok) {
        SFX.win();
        const nm = r.item ? tData('items', r.item.id, 'name', r.item.name) : '';
        showToast(tPair(`秘庫特調入手：【${nm}】！`, `Secret Vault acquired: ${nm}!`));
        merchantLine = tPair(`秘庫珍藏已奉上【${nm}】，願主公如虎添翼！`, `From the Secret Vault: ${nm}! May it bring you victory!`);
        evaluateAchievements(g);
        saveGame();
        render();
      } else {
        showToast(r.error);
      }
    });
    document.getElementById('btn-mk-refresh')?.addEventListener('click', () => {
      const r = refreshMarketShelf(g, true);
      if (r.ok) {
        SFX.build();
        showToast(r.toast);
        inspectMode = 'shelf';
        selectedSlotIdx = 0;
        merchantLine = hasLegendaryOnShelf()
          ? tPair('剛卸車就開出傳說級稀世奇珍，客官手氣真旺！', 'Fresh off the cart—a Legendary relic awaits!')
          : tPair('新貨剛卸車，客官快瞧瞧合不合眼緣！', 'Fresh caravan stock just unpacked—take a look!');
        saveGame();
        render();
      } else {
        showToast(r.error);
      }
    });
    modalBox.querySelectorAll('[data-mk-slot]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-mk-buy]')) return;
        SFX.click();
        inspectMode = 'shelf';
        selectedSlotIdx = Number(el.dataset.mkSlot);
        render();
      });
    });
    modalBox.querySelectorAll('[data-mk-wh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        SFX.click();
        inspectMode = 'warehouse';
        selectedWhUid = btn.dataset.mkWh;
        render();
      });
    });
    modalBox.querySelectorAll('[data-mk-buy]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = buyMarketItem(g, Number(btn.dataset.mkBuy));
        if (r.ok) {
          SFX.build();
          showToast(r.toast);
          merchantLine = tPair('好眼光！這件寶物配您麾下名將再合適不過！', 'Splendid choice! Worthy of your finest generals!');
          evaluateAchievements(g);
          saveGame();
          render();
        } else {
          showToast(r.error);
        }
      });
    });
    modalBox.querySelectorAll('[data-mk-sell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = sellWarehouseItem(g, btn.dataset.mkSell);
        if (r.ok) {
          SFX.click();
          showToast(r.toast);
          selectedWhUid = null;
          merchantLine = tPair('銀貨兩訖，多謝客官惠顧！', 'Fair coin for fair steel. Pleasure trading!');
          saveGame();
          render();
        } else {
          showToast(r.error);
        }
      });
    });
    modalBox.querySelectorAll('[data-mk-tab]').forEach((btn) => {
      btn.addEventListener('click', () => { SFX.click(); whTab = btn.dataset.mkTab; render(); });
    });
  }
  render();
}

// ================= v3.3 獨立倉庫彈窗（三向 0 AP 換裝＋3 種消耗品流程） =================
function openWarehouseModal(initialTab = 'all') {
  const g = appState.game;
  let tab = initialTab;
  let selectedUid = null;

  function openConsumableFlow(itemId) {
    if (itemId === 'c3_rations') {
      const r = useConsumableRations(g);
      if (r.ok) { SFX.build(); showToast(r.toast); saveGame(); render(); }
      else showToast(r.error);
      return;
    }
    if (itemId === 'c1_wine' || itemId === 'c4_taigong') {
      const isTaigong = itemId === 'c4_taigong';
      const xpAmt = isTaigong ? 400 : 150;
      const myGens = getFactionGenerals(g, g.playerFaction);
      openModal(`
        <div class="modal-header">
          <div class="modal-title">${tData('items', itemId, 'name', ITEMS[itemId].name)} (+${xpAmt} EXP)</div>
          <button class="btn-ghost" id="btn-c-back">${t('close')}</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:55dvh;overflow-y:auto;">
          ${myGens.map((gs) => {
            const gm = GENERALS[gs.id];
            const nextXp = GENERAL_XP_CURVE[gs.level + 1] || null;
            const gName = tData('generals', gs.id, 'name', gm.name);
            return `
              <div class="wh-row">
                <img src="${gm.avatarImg}" alt="${gName}" style="width:36px;height:36px;border-radius:6px;object-fit:cover;" />
                <div style="flex:1;">
                  <div style="font-size:12.5px;font-weight:800;color:#fff6dc;">${gName} · Lv.${gs.level}</div>
                  <div style="font-size:11px;color:var(--ink-muted);">EXP ${gs.xp || 0}${nextXp ? ` / ${nextXp}` : ' (MAX)'}</div>
                </div>
                <button class="btn-primary" data-wine-gen="${gs.id}" style="padding:4px 10px;font-size:11px;" ${gs.level >= GENERAL_MAX_LEVEL ? 'disabled' : ''}>${t('whUseBtn')}</button>
              </div>
            `;
          }).join('')}
        </div>
      `);
      document.getElementById('btn-c-back')?.addEventListener('click', () => { SFX.click(); render(); });
      modalBox.querySelectorAll('[data-wine-gen]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = isTaigong ? useConsumableTaigong(g, btn.dataset.wineGen) : useConsumableWine(g, btn.dataset.wineGen);
          if (r.ok) {
            SFX.build();
            showToast(r.toast);
            evaluateAchievements(g);
            saveGame();
            if (g.pendingBranchChoices?.length > 0) {
              openPendingBranchTalentModal(() => render());
            } else {
              render();
            }
          } else showToast(r.error);
        });
      });
      return;
    }
    if (itemId === 'c2_salve') {
      const woundedCities = getFactionCities(g, g.playerFaction).filter((c) => (c.wounded || 0) > 0);
      openModal(`
        <div class="modal-header">
          <div class="modal-title">${tData('items', 'c2_salve', 'name', ITEMS.c2_salve.name)} (50%)</div>
          <button class="btn-ghost" id="btn-c-back">${t('close')}</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;max-height:55dvh;overflow-y:auto;">
          ${woundedCities.length === 0 ? `<div style="font-size:12px;color:var(--ink-muted);padding:10px 0;">${tPair('目前全國各城均無傷兵。', 'No cities currently have wounded troops.')}</div>` : woundedCities.map((c) => {
            const heal = Math.max(1, Math.ceil(c.wounded * 0.5));
            return `
              <div class="wh-row">
                <div style="flex:1;">
                  <div style="font-size:12.5px;font-weight:800;color:#fff6dc;">${tData('cities', c.id, 'name', c.name)}</div>
                  <div style="font-size:11px;color:#86efac;">${tPair(`傷兵 ${c.wounded} → ${c.wounded - heal}（立即恢復 +${heal} 兵）`, `Wounded ${c.wounded} → ${c.wounded - heal} (+${heal} troops)`)}</div>
                </div>
                <button class="btn-primary" data-salve-city="${c.id}" style="padding:4px 10px;font-size:11px;">${t('whUseBtn')}</button>
              </div>
            `;
          }).join('')}
        </div>
      `);
      document.getElementById('btn-c-back')?.addEventListener('click', () => { SFX.click(); render(); });
      modalBox.querySelectorAll('[data-salve-city]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const r = useConsumableSalve(g, btn.dataset.salveCity);
          if (r.ok) { SFX.build(); showToast(r.toast); saveGame(); render(); }
          else showToast(r.error);
        });
      });
    }
  }

  function render() {
    const list = (g.warehouse || []).filter((w) => {
      const m = ITEMS[w.itemId];
      if (!m) return false;
      if (tab === 'equip') return m.type === 'equip';
      if (tab === 'consumable') return m.type === 'consumable';
      return true;
    });
    const selEntry = list.find((w) => w.uid === selectedUid) || list[0] || null;
    if (selEntry) selectedUid = selEntry.uid;
    const selMeta = selEntry ? ITEMS[selEntry.itemId] : null;
    const myGens = getFactionGenerals(g, g.playerFaction);

    const leftHtml = list.length === 0
      ? `<div style="font-size:12px;color:var(--ink-muted);padding:14px 4px;">${t('whEmpty')}</div>`
      : list.map((w) => {
          const m = ITEMS[w.itemId];
          const iName = tData('items', m.id, 'name', m.name);
          const eqBy = w.equippedBy ? tData('generals', w.equippedBy, 'name', GENERALS[w.equippedBy]?.name || w.equippedBy) : null;
          return `
            <div class="wh-row tier-${m.tier}" data-wh-sel="${w.uid}" style="cursor:pointer;${w.uid === selectedUid ? 'box-shadow:0 0 0 1.5px #fde047;' : ''}">
              <div class="item-icon-box" style="width:38px;height:38px;"><img src="${m.img}" alt="${iName}" /></div>
              <div style="flex:1;min-width:0;">
                <div style="font-size:12px;font-weight:800;color:${m.tier === 'gold' ? '#fde047' : m.tier === 'blue' ? '#93c5fd' : '#f1f5f9'};">${iName}${(w.qty || 1) > 1 ? ` ×${w.qty}` : ''}</div>
                <div style="font-size:10.5px;color:var(--ink-muted);">${eqBy ? `${icon('lock', 10)} ${eqBy} ${t('whEquippedBy')}` : tData('items', m.id, 'desc', m.desc)}</div>
              </div>
            </div>
          `;
        }).join('');

    let rightHtml = `<div style="font-size:12px;color:var(--ink-muted);padding:12px;">${t('whEmpty')}</div>`;
    if (selEntry && selMeta) {
      const iName = tData('items', selMeta.id, 'name', selMeta.name);
      const iDesc = tData('items', selMeta.id, 'desc', selMeta.desc);
      if (selMeta.type === 'consumable') {
        rightHtml = `
          <div style="display:flex;align-items:center;gap:9px;">
            <div class="item-icon-box"><img src="${selMeta.img}" alt="${iName}" /></div>
            <div>
              <div style="font-size:13.5px;font-weight:800;color:#fff6dc;">${iName} ×${selEntry.qty || 1}</div>
              <div style="font-size:11.5px;color:var(--ink-muted);margin-top:2px;">${iDesc}</div>
            </div>
          </div>
          <button class="btn-primary" id="btn-wh-use-item" style="width:100%;margin-top:8px;">${t('whUseBtn')} ${iName}</button>
        `;
      } else {
        const eqBy = selEntry.equippedBy;
        rightHtml = `
          <div style="display:flex;align-items:center;gap:9px;margin-bottom:6px;">
            <div class="item-icon-box"><img src="${selMeta.img}" alt="${iName}" /></div>
            <div style="flex:1;">
              <div style="font-size:13.5px;font-weight:800;color:${selMeta.tier === 'gold' ? '#fde047' : '#93c5fd'};">${iName}</div>
              <div style="font-size:11px;color:#e7e5e4;margin-top:2px;">${iDesc}</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
            ${eqBy ? `<button class="btn-ghost" id="btn-wh-unequip" style="font-size:11px;padding:4px 9px;">${t('whUnequipBtn')}</button>` : ''}
            ${(!eqBy && selMeta.tier === 'blue' && selMeta.sellPrice > 0) ? `<button class="btn-danger" id="btn-wh-sell" style="font-size:11px;padding:4px 9px;">${t('whSell')} (+${selMeta.sellPrice})</button>` : ''}
            ${selMeta.lockedNoSell ? `<span class="pill pill-gold" style="font-size:10px;">${icon('lock', 10)} ${t('whLockedNoSell')}</span>` : ''}
          </div>
          <div style="font-size:11.5px;font-weight:800;color:var(--gold-soft);margin-bottom:4px;">${eqBy ? t('whTransferBtn') : t('whGrantBtn')} (0 AP)</div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            ${myGens.map((gs) => {
              const gm = GENERALS[gs.id];
              const gName = tData('generals', gs.id, 'name', gm.name);
              const curEq = getGeneralEquippedItem(g, gs.id);
              const curNm = curEq ? tData('items', curEq.id, 'name', curEq.name) : t('equipEmpty');
              const isSame = eqBy === gs.id;
              return `
                <div class="wh-row" style="padding:4px 7px;">
                  <img src="${gm.avatarImg}" alt="${gName}" style="width:28px;height:28px;border-radius:5px;object-fit:cover;" />
                  <div style="flex:1;min-width:0;">
                    <div style="font-size:11.5px;font-weight:700;color:#fff6dc;">${gName} <small style="color:var(--gold-soft);">Lv.${gs.level}</small></div>
                    <div style="font-size:10px;color:var(--ink-muted);">${curNm}</div>
                  </div>
                  <button class="btn-primary" data-wh-grant="${gs.id}" style="padding:3px 8px;font-size:10.5px;" ${isSame ? 'disabled' : ''}>${isSame ? t('whEquippedBy') : (curEq ? tPair('互換', 'Swap') : tPair('授予', 'Equip'))}</button>
                </div>
              `;
            }).join('')}
          </div>
        `;
      }
    }

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('castle', 16)} ${t('warehouseTitle')}</div>
        <div style="display:flex;gap:6px;align-items:center;">
          ${isMarketUnlocked(g) ? `<button class="btn-ghost" id="btn-wh-to-mk" style="font-size:11.5px;">${t('marketTitle')}</button>` : ''}
          <button class="btn-ghost" id="btn-close-modal">${t('close')}</button>
        </div>
      </div>
      <div class="wh-tabs" style="margin-bottom:6px;">
        <button class="wh-tab-btn ${tab === 'all' ? 'active' : ''}" data-wh-tab="all">${t('whTabAll')}</button>
        <button class="wh-tab-btn ${tab === 'equip' ? 'active' : ''}" data-wh-tab="equip">${t('whTabEquip')}</button>
        <button class="wh-tab-btn ${tab === 'consumable' ? 'active' : ''}" data-wh-tab="consumable">${t('whTabConsumable')}</button>
      </div>
      <div class="market-split">
        <div class="market-pane">${leftHtml}</div>
        <div class="market-pane">${rightHtml}</div>
      </div>
    `, { wide: true });

    document.getElementById('btn-close-modal')?.addEventListener('click', () => {
      closeModal();
      if (appState.screen === 'map') renderWorldMap();
      else if (appState.screen === 'domestic') renderDomesticScreen();
    });
    document.getElementById('btn-wh-to-mk')?.addEventListener('click', () => { SFX.click(); openMarketModal(); });
    modalBox.querySelectorAll('[data-wh-tab]').forEach((btn) => {
      btn.addEventListener('click', () => { SFX.click(); tab = btn.dataset.whTab; render(); });
    });
    modalBox.querySelectorAll('[data-wh-sel]').forEach((el) => {
      el.addEventListener('click', () => { SFX.click(); selectedUid = el.dataset.whSel; render(); });
    });
    document.getElementById('btn-wh-use-item')?.addEventListener('click', () => {
      if (selMeta) openConsumableFlow(selMeta.id);
    });
    document.getElementById('btn-wh-unequip')?.addEventListener('click', () => {
      if (!selEntry?.equippedBy) return;
      const r = unequipGeneralItem(g, selEntry.equippedBy);
      if (r.ok) { SFX.click(); showToast(r.toast); saveGame(); render(); }
      else showToast(r.error);
    });
    document.getElementById('btn-wh-sell')?.addEventListener('click', () => {
      if (!selEntry) return;
      const r = sellWarehouseItem(g, selEntry.uid);
      if (r.ok) { SFX.click(); showToast(r.toast); saveGame(); selectedUid = null; render(); }
      else showToast(r.error);
    });
    modalBox.querySelectorAll('[data-wh-grant]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!selEntry) return;
        const r = equipItemToGeneral(g, selEntry.uid, btn.dataset.whGrant);
        if (r.ok) { SFX.build(); showToast(r.toast); saveGame(); render(); }
        else showToast(r.error);
      });
    });
  }
  render();
}

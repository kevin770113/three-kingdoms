/**
 * 《墨甲三國》v3.1 主控制器（橫屏 16:9・強制橫屏門檻・虎牢關30秒教學・雙軌BGM・無上限精神時光屋）
 */
import {
  GAME_VERSION,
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
} from './config/data.js';
import {
  createNewGame,
  getSeasonIdx,
  getSeasonEffect,
  getSeasonLabel,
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
} from './engine/gameState.js';
import { createBattleEngine } from './engine/battleEngine.js';
import { createBattleRenderer } from './ui/battleRenderer.js';
import { createIsoCityRenderer } from './ui/isoCityRenderer.js';
import { SFX } from './ui/sfx.js';
import { icon, cityPinSvg } from './ui/icons.js';
import { Platform } from './platform/platform-adapter.js';
import { t, tData, getLang, setLang } from './config/i18n.js';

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

function isFreeModeUnlocked() {
  return getHallOfFame().some((r) => r.unified);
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
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = msg;
  toastLayer.appendChild(el);
  setTimeout(() => el.remove(), 2100);
}

function openModal(html, { closeOnBackdrop = true } = {}) {
  modalBox.innerHTML = html;
  modalBackdrop.classList.remove('hidden');
  modalBackdrop.onclick = (e) => {
    if (closeOnBackdrop && e.target === modalBackdrop) closeModal();
  };
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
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
  seasonInkBadge.textContent = badge || '墨甲三國';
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

function renderAptBadgesHtml(gm) {
  const apt = gm?.aptitude || { infantry: 0, cavalry: 0, archer: 0 };
  const rows = [
    ['步', apt.infantry ?? 0],
    ['騎', apt.cavalry ?? 0],
    ['弓', apt.archer ?? 0],
  ];
  return rows.map(([lbl, lv]) => {
    const info = APTITUDE_LABELS[lv] || APTITUDE_LABELS[0];
    return `<span class="apt-pill ${getAptClass(lv)}">${lbl}${info.grade}</span>`;
  }).join('');
}

function playUltCutin(general, effectDesc) {
  if (cutinImgSlot) {
    cutinImgSlot.innerHTML = '';
    const img = document.createElement('img');
    img.className = 'cutin-img';
    img.alt = general.name || '大絕立繪';
    img.src = general.cardImg || './assets/generals/caocao.webp';
    cutinImgSlot.appendChild(img);
  }
  cutinName.textContent = `${general.name}・墨甲主將`;
  cutinSkill.textContent = general.ultSkill?.name || '無雙大絕';
  cutinEffect.textContent = effectDesc || general.ultSkill?.desc || '';
  cutinQuote.textContent = general.ultSkill?.quote ? `「${general.ultSkill.quote}」` : '';
  cutinLayer.classList.remove('hidden');
  setTimeout(() => {
    cutinLayer.classList.add('hidden');
    if (cutinImgSlot) cutinImgSlot.innerHTML = '';
  }, 1350);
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
      showToast('請關閉直向鎖定並將手機橫拿');
    } else {
      showToast('請將裝置旋轉為橫向以開始遊戲');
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

function updateLandscapeGate() {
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
            <button id="btn-title-settings" class="btn-ghost" style="padding:4px 9px;font-size:11.5px;">${t('settings')}</button>
            <button id="btn-title-fs" class="btn-icon" title="全螢幕">${icon('expand', 15)}</button>
            <button id="btn-title-mute" class="btn-icon" title="音效">${icon(SFX.muted ? 'volumeX' : 'volume2', 15)}</button>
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
            <div class="faction-detail-row"><strong>${t('factionTrait')}</strong>${tData('factions', facKey, 'desc', fac.desc)}</div>
            <div class="faction-detail-row"><strong>${t('leaderDomestic')}</strong>${tData('generals', leader.id, 'govDesc', leader.govDesc || leader.passive?.desc || '')}</div>
            <div class="faction-detail-row"><strong>${t('autoSkillLabel')}</strong>${tData('generals', leader.id, 'autoName', leader.autoSkill?.name || '')}${getLang() === 'en' ? '' : ` — ${leader.autoSkill?.desc || ''}`}</div>
            <div class="faction-detail-row"><strong>${t('ultSkillLabel')}</strong>${tData('generals', leader.id, 'ultName', leader.ultSkill?.name || '')}${getLang() === 'en' ? '' : ` — ${leader.ultSkill?.desc || ''}`}</div>
          </div>
        </div>

        <div class="title-actions">
          <button id="btn-start-new" class="btn-primary" style="width:100%; padding:10px;">
            ${icon('swords', 15)} ${tData('factions', facKey, 'name', fac.name)} · ${t('startNew')}
          </button>
          <div class="title-actions-row">
            ${saved
              ? `<button id="btn-continue" class="btn-ghost">${icon('play', 14)} ${t('continueGame')} (${tSeasonLabel(saved.season)})</button>`
              : `<button id="btn-replay-coldopen" class="btn-ghost">${icon('flame', 14)} ${t('coldOpenTutorial')}</button>`}
            <button id="btn-hof" class="btn-ghost">${icon('crown', 14)} ${t('hallOfFame')}（${hof.length}）</button>
          </div>
          <div class="title-actions-row">
            ${saved ? `<button id="btn-replay-coldopen" class="btn-ghost">${icon('flame', 13)} ${t('replayColdOpen')}</button>` : ''}
            <button id="btn-start-free" class="btn-ghost" style="opacity:0.62;border-style:dashed;">${icon('crown', 13)} ${t('freeModeSoon')}</button>
            <button id="btn-title-privacy" class="btn-ghost">${t('privacyPolicy')}</button>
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
    runInkTransition(FACTIONS[facKey].name, '初平1年・春', '春耕播種・蓄糧起兵', () => renderWorldMap());
  });

  document.getElementById('btn-start-free')?.addEventListener('click', () => {
    SFX.click();
    showToast(t('freeModeLockedToast'));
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
    const myCities = getFactionCities(saved, saved.playerFaction);
    appState.selectedCityId = myCities[0]?.id || 'xuchang';
    runInkTransition('重返沙盤', getSeasonLabel(saved.season), '繼續未竟霸業', () => renderWorldMap());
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

function openHallOfFameHistoryModal() {
  const hof = getHallOfFame();
  const rows = hof.length === 0
    ? '<p style="color:var(--ink-muted); padding:14px 0; text-align:center;">尚無統一紀錄。統一全天下 12 座名城即可登錄名將殿堂並解鎖「自由模式」！</p>'
    : hof.map((r, i) => `
      <div class="sidebar-card" style="margin-bottom:6px;">
        <div class="sidebar-kv">
          <strong>#${i + 1} ${r.factionName}（${r.chronicle}）</strong>
          <span class="pill pill-gold">勝率 ${r.winRate}%｜名將 ${r.generalsCount} 人</span>
        </div>
        <div style="font-size:11px;color:var(--ink-muted);">歷經 ${r.seasons} 季｜勝場 ${r.battlesWon}｜最高城池繁榮度 ${r.maxCityProsperity}｜${r.date || ''}</div>
      </div>
    `).join('');

  openModal(`
    <div class="modal-header">
      <div class="modal-title">${icon('crown', 16)} 名將殿堂</div>
      <button class="btn-ghost" id="btn-close-modal">關閉</button>
    </div>
    ${rows}
  `);
  document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
}

// ================= 2. 虎牢關 30 秒試玩前導戰 =================
function startColdOpen() {
  appState.coldOpenActive = true;
  const demoState = createNewGame('wei', { freeMode: true });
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
    targetCityName: '虎牢關',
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
  runInkTransition('虎牢關破', '墨甲三國', '群雄割據・請選擇起家勢力', () => renderTitleScreen());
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
        <span class="pill pill-gold">${tSeasonLabel(g.season)}</span>
        <span class="pill">${icon('castle', 13)} ${myCities.length}/12</span>
        <span class="pill">${icon('coins', 13)} ${tr.gold}</span>
        <span class="pill ${g.starving ? 'pill-danger' : ''}">${icon('wheat', 13)} ${tr.food} <small style="opacity:0.75;">(-${upkeepFood}/季)</small></span>
        <span class="pill pill-gold">${icon('swords', 13)} ${tData('ranks', rankMeta.tier, 'title', rankMeta.title)}｜${t('ordersLabel')} ${g.orders}/${g.maxOrders}</span>
        ${domesticCity ? `<span class="pill pill-gold">${icon('zap', 13)} ${t('domesticApLabel')} ${domesticCity.ap}/${domesticCity.maxAp || 3}</span>` : ''}
      </div>
      <div class="top-hud-group">
        <button id="hud-roster" class="btn-ghost">${icon('users', 13)} ${t('roster')}</button>
        <button id="hud-logs" class="btn-ghost">${icon('scroll', 13)} ${t('logs')}</button>
        <button id="hud-settings" class="btn-ghost">${t('settings')}</button>
        <button id="hud-fs" class="btn-icon" title="全螢幕">${icon('expand', 14)}</button>
        <button id="hud-mute" class="btn-icon" title="音效">${icon(SFX.muted ? 'volumeX' : 'volume2', 14)}</button>
        <button id="hud-home" class="btn-icon" title="主選單">${icon('home', 14)}</button>
      </div>
    </header>
  `;
}

function bindTopHudEvents() {
  document.getElementById('hud-roster')?.addEventListener('click', () => { SFX.click(); openRosterModal(); });
  document.getElementById('hud-logs')?.addEventListener('click', () => { SFX.click(); openLogsModal(); });
  document.getElementById('hud-settings')?.addEventListener('click', () => { SFX.click(); openSettingsModal(); });
  document.getElementById('hud-fs')?.addEventListener('click', toggleFullscreen);
  document.getElementById('hud-mute')?.addEventListener('click', () => {
    SFX.toggleMute();
    if (appState.screen === 'map') renderWorldMap();
    else if (appState.screen === 'domestic') renderDomesticScreen();
  });
  document.getElementById('hud-home')?.addEventListener('click', () => {
    SFX.click();
    saveGame();
    runInkTransition('墨甲三國', '返回主選單', '進度已自動保存', () => renderTitleScreen());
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
  const attackableSet = new Set(Object.keys(attackableMap));

  // 繪製雙層微彎水墨官道 SVG（貝茲曲線貼合地形，僅高亮當前選中城池路線）
  const drawnPairs = new Set();
  const roadLines = [];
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

      roadLines.push(`
        <path d="${dPath}" fill="none"
          stroke="rgba(246, 232, 198, ${highlight ? '0.68' : '0.32'})"
          stroke-width="${highlight ? '1.15' : '0.70'}" stroke-linecap="round" />
        <path d="${dPath}" fill="none"
          stroke="${isAttackRoad ? '#ef4444' : highlight ? '#fde047' : isSea ? 'rgba(59,130,246,0.72)' : 'rgba(42, 27, 15, 0.55)'}"
          stroke-width="${highlight ? '0.68' : '0.38'}" stroke-dasharray="${isSea ? '1.3 1.2' : '2.0 1.4'}" stroke-linecap="round" />
      `);
    }
  }

  // 12 名城 2.5D 微型水墨城池物件＋勢力戰旗＋極簡銘牌
  const pinsHtml = CITIES.map((cMeta) => {
    const c = g.cities[cMeta.id];
    const ownerColor = FACTIONS[c.owner]?.color || '#64748b';
    const isSel = c.id === selCity.id;
    const isAtk = attackableSet.has(c.id);
    const isBoss = c.id === 'luoyang';
    const isCap = c.id === FACTIONS[c.owner]?.capitalId;
    const spriteSrc = isBoss
      ? './assets/map/city-imperial.webp'
      : c.level >= 3
        ? './assets/map/city-lv3.webp'
        : './assets/map/city-lv1.webp';
    return `
      <div class="city-pin ${isSel ? 'selected' : ''} ${isAtk ? 'attackable' : ''} ${isCap ? 'is-capital' : ''} ${isBoss ? 'is-boss' : ''}"
           data-city="${c.id}" style="left:${(cMeta.x * 100).toFixed(2)}%; top:${(cMeta.y * 100).toFixed(2)}%;">
        <div class="city-pin-model">
          <span class="city-pin-aura" style="background:radial-gradient(ellipse at center, ${ownerColor} 0%, rgba(0,0,0,0) 72%);"></span>
          <img class="city-pin-sprite" src="${spriteSrc}" alt="${c.name}" />
        </div>
        <div class="city-pin-tag">${tData('cities', c.id, 'name', c.name)}</div>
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
              <svg class="map-roads-svg" viewBox="0 0 100 100" preserveAspectRatio="none">${roadLines.join('')}</svg>
              ${pinsHtml}
            </div>
          </div>
        </div>
        <div class="map-zoom-bar">
          <button id="btn-zoom-in" class="btn-ghost">＋</button>
          <button id="btn-zoom-out" class="btn-ghost">－</button>
          <button id="btn-zoom-reset" class="btn-ghost">復位</button>
        </div>
      </div>

      <aside class="map-sidebar">
        <div style="display:flex; flex-direction:column; gap:7px;">
          <div class="sidebar-city-head">
            <div class="sidebar-city-name">${tData('cities', selCity.id, 'name', selCity.name)} <small style="font-size:12px; color:${FACTIONS[selCity.owner]?.color || '#ccc'};">(Lv.${selCity.level} · ${tData('factions', selCity.owner, 'name', FACTIONS[selCity.owner]?.name || t('neutral'))})</small></div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:4px;">
            ${selCity.terrainTalent ? `<span class="pill pill-gold">${tData('cities', selCity.id, 'talentName', selCity.terrainTalent.name)}</span>` : ''}
            ${isMine && selCity.wounded > 0 ? `<span class="pill pill-danger">傷兵 ${selCity.wounded}（僅防守）</span>` : ''}
          </div>
          ${selCity.terrainTalent ? `<div style="font-size:11px; color:var(--ink-muted);">${tData('cities', selCity.id, 'talentDesc', selCity.terrainTalent.desc)}</div>` : ''}

          ${isMine ? `
            <div class="sidebar-card">
              <div class="sidebar-kv"><span>本城內政 AP</span><strong style="color:var(--gold-soft);">${selCity.ap ?? 3} / ${selCity.maxAp || 3}</strong></div>
              <div class="sidebar-kv"><span>可出擊兵力</span><strong>${selCity.troops} / ${cap}</strong></div>
              <div class="sidebar-kv"><span>城防耐久</span><strong>${selCity.fortHp} / ${maxFort}</strong></div>
              <div class="sidebar-kv"><span>每季產出</span><strong style="color:#86efac;">+${out.gold}錢 / +${out.food}糧 / +${out.troops}兵</strong></div>
              ${spec ? `<div style="font-size:11px; color:var(--gold-soft);">Lv.3 專屬：${spec.name}（${spec.desc}）</div>` : ''}
            </div>

            <div class="sidebar-card">
              <div class="sidebar-kv"><span>駐守太守／武將</span><span>${stationed.length} 人</span></div>
              <div style="font-size:11.5px; color:var(--ink-text);">
                ${stationed.length ? stationed.map((s) => `${getGeneralMeta(s.id).name} Lv.${s.level}`).join('、') : '<span style="color:var(--ink-muted);">暫無駐守武將</span>'}
              </div>
            </div>
          ` : `
            <div class="sidebar-card sidebar-fog-card">
              <span class="fog-badge">戰場迷霧・情報未明</span>
              <div class="sidebar-kv"><span>可出擊兵力</span><strong class="fog-val">？？？ / ？？？</strong></div>
              <div class="sidebar-kv"><span>城防耐久</span><strong class="fog-val">？？？ / ？？？</strong></div>
              <div class="sidebar-kv"><span>每季產出</span><strong class="fog-val">+？錢 / +？糧 / +？兵</strong></div>
            </div>

            <div class="sidebar-card sidebar-fog-card">
              <div class="sidebar-kv"><span>駐守太守／武將</span><strong class="fog-val">？？？ 人</strong></div>
              <div style="font-size:11.5px; color:#94a3b8;">情報未明（攻城或偵查後方可知）</div>
            </div>
          `}
          <div class="sidebar-intel-card">
            <div style="display:flex;justify-content:space-between;color:var(--gold-soft);font-weight:700;">
              <span>${t('nextSeasonLabel')} ${tData('seasons', getSeasonIdx(g.season + 1), 'name', getSeasonEffect(g.season + 1).name)}・${tData('seasons', getSeasonIdx(g.season + 1), 'role', getSeasonEffect(g.season + 1).role)}</span>
              <span>${t('rankClassLabel')} ${tData('ranks', g.rankTier || 0, 'title', RANK_TIERS[g.rankTier || 0]?.title)}</span>
            </div>
            <div>${tData('seasons', getSeasonIdx(g.season + 1), 'shortDesc', getSeasonEffect(g.season + 1).shortDesc)}</div>
            ${canUseEmpireDelegation(g) ? `
              <div style="margin-top:4px;padding-top:5px;border-top:1px solid rgba(212,168,83,0.18);">
                <div class="policy-btn-row" style="margin-bottom:4px;">
                  <button class="btn-ghost" data-set-policy="internal" style="padding:2px 4px;font-size:10.5px;${(g.delegationPolicy || 'internal') === 'internal' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">充實內政</button>
                  <button class="btn-ghost" data-set-policy="military" style="padding:2px 4px;font-size:10.5px;${g.delegationPolicy === 'military' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">積極備戰</button>
                  <button class="btn-ghost" data-set-policy="rest" style="padding:2px 4px;font-size:10.5px;${g.delegationPolicy === 'rest' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">休養存資</button>
                </div>
                <button id="btn-delegate-all" class="btn-ghost" style="width:100%;font-size:11.5px;border-color:var(--gold-bright);color:var(--gold-bright);">${t('autoBuildEmpire')}</button>
              </div>
            ` : ''}
          </div>
        </div>

        <div class="sidebar-actions">
          <button id="btn-enter-domestic" class="btn-primary" ${!isMine ? 'disabled' : ''}>${icon('castle', 14)} ${t('enterDomestic')}</button>
          <button id="btn-transfer" class="btn-ghost" ${!isMine ? 'disabled' : ''}>${icon('repeat', 14)} ${t('transferAssign')}</button>
          <button id="btn-attack" class="btn-danger" ${(!canAttackFromHere && !canAttackSelected) ? 'disabled' : ''}>${icon('swords', 14)} ${canAttackSelected ? t('attackThisCity') : t('attackFromHere')}</button>
          <button id="btn-end-season" class="btn-ghost" style="border-color:var(--gold-bright); color:var(--gold-bright);">${icon('fastForward', 14)} ${t('endSeason')}</button>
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
    runInkTransition(selCity.name, '城內內政', '修築農商・強兵蓄糧', () => renderDomesticScreen());
  });

  document.getElementById('btn-transfer')?.addEventListener('click', () => {
    SFX.click();
    openTransferModal(selCity.id);
  });

  document.getElementById('btn-attack')?.addEventListener('click', () => {
    SFX.click();
    if ((g.orders ?? 0) < 1) {
      showToast('本季出征軍令已用盡，請按「結束本季」或升官擴編軍令！');
      return;
    }
    if (canAttackSelected) {
      const origins = attackableMap[selCity.id] || [];
      if (origins.length > 0) initiateAttackFlow(origins[0], selCity.id);
    } else if (canAttackFromHere) {
      const targets = selCity.neighbors.filter((nid) => g.cities[nid].owner !== fac);
      if (targets.length > 0) initiateAttackFlow(selCity.id, targets[0]);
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

  // 若有未處理的二選一動態事件，自動彈出
  if (g.pendingEvent) {
    openDynamicEventModal(g.pendingEvent);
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
    const cards = BUILDING_LIST.map((b) => {
      const cost = getBuildCost(g, fac, b.id);
      const canAfford = g.treasuries[fac].gold >= cost && (city.ap ?? 0) >= 1;
      return `
        <button class="build-item" data-build="${b.id}" ${!canAfford ? 'disabled' : ''}>
          <div class="build-item-name">${tData('buildings', b.id, 'name', b.name)} (${cost})</div>
          <div class="build-item-meta">+${b.outputs[0]} ${b.unitLabel}｜${b.adjText}</div>
        </button>
      `;
    }).join('');
    tilePanelHtml = `
      <div class="sidebar-card">
        <div class="sidebar-kv"><strong>空地 (${selTile.r + 1}, ${selTile.c + 1}) 直接建造（1 AP）</strong></div>
        <div class="build-grid">${cards}</div>
      </div>
    `;
  } else if (selCell.type === 'hall') {
    tilePanelHtml = `
      <div class="sidebar-card">
        <div class="sidebar-kv"><strong>城池主府 Lv.${city.level}</strong></div>
        <div style="font-size:11.5px; color:var(--ink-muted);">升城可擴展建地（3×3 → 4×3 → 4×4）、提升城防與兵力上限，Lv.3 解鎖名城專屬奇觀！</div>
      </div>
    `;
  } else {
    const bMeta = BUILDINGS[selCell.type];
    const canUp = selCell.level < 3;
    const uCost = canUp ? getUpgradeBuildingCost(g, fac, selCell.type, selCell.level + 1) : 0;
    const canAffordUp = canUp && g.treasuries[fac].gold >= uCost && (city.ap ?? 0) >= 1;
    tilePanelHtml = `
      <div class="sidebar-card">
        <div class="sidebar-kv"><strong>${bMeta.name} Lv.${selCell.level}</strong><span class="pill">+${bMeta.outputs[selCell.level - 1]} ${bMeta.unitLabel}</span></div>
        <div style="font-size:11.5px; color:var(--ink-muted);">${bMeta.adjText}</div>
        <div style="display:flex; gap:6px; margin-top:4px;">
          ${canUp
            ? `<button id="btn-tile-upgrade" class="btn-primary" style="flex:1;" ${!canAffordUp ? 'disabled' : ''}>升級至 Lv.${selCell.level + 1}（${uCost}錢・1 AP）</button>`
            : `<span class="pill pill-gold" style="flex:1; justify-content:center;">已達最高等級 Lv.3</span>`}
          <button id="btn-tile-demolish" class="btn-danger">拆除</button>
        </div>
      </div>
    `;
  }

  screenRoot.innerHTML = `
    ${renderTopHudHtml(`<button id="btn-back-map" class="btn-ghost">${icon('arrowLeft', 14)} ${t('backToMap')}</button>`, city)}
    <div class="domestic-layout">
      <div class="domestic-stage">
        <canvas id="iso-city-canvas" class="iso-canvas"></canvas>
        <div class="domestic-stage-hud">
          <span class="pill pill-gold">${tData('cities', city.id, 'name', city.name)} Lv.${city.level}（${getCityGridDims(city.level).rows}×${getCityGridDims(city.level).cols}）</span>
          <span class="pill">${seasonEff.name}・${seasonEff.role}：${seasonEff.shortDesc}</span>
        </div>
      </div>

      <aside class="domestic-sidebar">
        <div class="sidebar-card">
          <div class="sidebar-kv">
            <strong>城池產出（每季）</strong>
            <strong style="color:#86efac;">+${out.gold}錢 / +${out.food}糧 / +${out.troops}兵</strong>
          </div>
          ${nextLv ? `
            <button id="btn-upgrade-city" class="btn-primary" style="width:100%;" ${(g.treasuries[fac].gold < upgCost.gold || g.treasuries[fac].food < upgCost.food || (city.ap ?? 0) < 1) ? 'disabled' : ''}>
              升城至 Lv.${nextLv}（${upgCost.gold}錢 ${upgCost.food}糧・1 AP）
            </button>` : `<span class="pill pill-gold" style="justify-content:center;">名城已達最高等級 Lv.3</span>`}
        </div>

        <div class="sidebar-card">
          <div class="sidebar-kv">
            <span>城內兵力</span>
            <strong>${city.troops} / ${cap} ${city.wounded > 0 ? `<small style="color:#fca5a5;">（傷兵 ${city.wounded}）</small>` : ''}</strong>
          </div>
          <div style="display:grid; grid-template-columns:1.35fr 1fr; gap:6px;">
            <button id="btn-recruit" class="btn-ghost" ${(city.recruitedThisSeason || (city.ap ?? 0) < 1 || g.treasuries[fac].gold < 150 || g.treasuries[fac].food < 150) ? 'disabled' : ''}>
              ${city.recruitedThisSeason ? '本季已徵兵' : '緊急徵兵 (+150)'}
            </button>
            <button id="btn-disband" class="btn-ghost" ${city.troops <= 100 ? 'disabled' : ''}>
              遣散 100 (0AP)
            </button>
          </div>
        </div>

        ${tilePanelHtml}
        ${canUseSingleCityDelegation(g) ? `
          <div class="delegation-bar">
            <div class="sidebar-kv">
              <strong style="color:var(--gold-soft);font-size:12px;">四鎮委任・本城託管（僅耗銅錢）</strong>
              <span class="pill" style="font-size:10px;">剩餘 ${city.ap ?? 0} AP</span>
            </div>
            <div class="policy-btn-row">
              <button class="btn-ghost" data-dom-policy="internal" style="padding:3px 4px;font-size:11px;${(g.delegationPolicy || 'internal') === 'internal' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">1.充實內政</button>
              <button class="btn-ghost" data-dom-policy="military" style="padding:3px 4px;font-size:11px;${g.delegationPolicy === 'military' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">2.積極備戰</button>
              <button class="btn-ghost" data-dom-policy="rest" style="padding:3px 4px;font-size:11px;${g.delegationPolicy === 'rest' ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">3.休養存資</button>
            </div>
            <button id="btn-delegate-city" class="btn-primary" style="width:100%;font-size:12px;" ${(city.ap ?? 0) <= 0 ? 'disabled' : ''}>${t('autoBuildCity')}（自動耗盡剩餘 AP）</button>
          </div>
        ` : ''}
      </aside>
    </div>
  `;

  bindTopHudEvents();

  const canvas = document.getElementById('iso-city-canvas');
  const iso = createIsoCityRenderer(canvas);
  appState.isoRenderer = iso;
  iso.render(city, g.season, appState.selectedTile);

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = iso.screenToGrid(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) {
      SFX.click();
      appState.selectedTile = hit;
      renderDomesticScreen();
    }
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
    runInkTransition('大漢版圖', getSeasonLabel(g.season), '運籌帷幄・決勝千里', () => renderWorldMap());
  });

  document.getElementById('btn-upgrade-city')?.addEventListener('click', () => {
    const res = upgradeCity(g, city.id);
    if (!res.ok) return showToast(res.error);
    SFX.build();
    showToast(res.toast || '升城成功！');
    saveGame();
    renderDomesticScreen();
  });

  document.getElementById('btn-recruit')?.addEventListener('click', () => {
    const res = emergencyRecruit(g, city.id);
    if (!res.ok) return showToast(res.error);
    SFX.click();
    showToast(res.toast || '緊急徵兵完成！');
    saveGame();
    renderDomesticScreen();
  });

  document.getElementById('btn-disband')?.addEventListener('click', () => {
    const res = disbandTroops(g, city.id, 100);
    if (!res.ok) return showToast(res.error);
    SFX.click();
    showToast(res.toast || '已遣散 100 名士兵');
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
      showToast(res.toast || `已建造 ${BUILDINGS[bId].name}`);
      saveGame();
      renderDomesticScreen();
      if (appState.isoRenderer) {
        appState.isoRenderer.triggerBuildFx(selTile.r, selTile.c, `${BUILDINGS[bId].name} 落成`);
      }
    });
  });

  document.getElementById('btn-tile-upgrade')?.addEventListener('click', () => {
    if (!selTile) return;
    const res = upgradeBuilding(g, city.id, selTile.r, selTile.c);
    if (!res.ok) return showToast(res.error);
    SFX.build();
    showToast(res.toast || '建築升級成功！');
    saveGame();
    renderDomesticScreen();
    if (appState.isoRenderer) {
      appState.isoRenderer.triggerBuildFx(selTile.r, selTile.c, '升級完成！');
    }
  });

  document.getElementById('btn-tile-demolish')?.addEventListener('click', () => {
    if (!selTile) return;
    const res = demolishBuilding(g, city.id, selTile.r, selTile.c);
    if (!res.ok) return showToast(res.error);
    SFX.click();
    showToast(res.toast || '已拆除建築');
    saveGame();
    renderDomesticScreen();
  });
}

// ================= 5. 調兵／駐將、武將名冊、戰報 Modal =================
function openTransferModal(fromCityId) {
  const g = appState.game;
  const fac = g.playerFaction;
  const fromCity = g.cities[fromCityId];
  const otherCities = getFactionCities(g, fac).filter((c) => c.id !== fromCityId);
  const myGens = getFactionGenerals(g, fac);
  let targetId = otherCities[0]?.id || null;
  let transferAmt = 200;

  function renderTransfer() {
    const maxMovable = Math.max(0, fromCity.troops - 100);
    const targetCity = targetId ? g.cities[targetId] : null;
    const targetRoom = targetCity ? Math.max(0, getCityTroopCap(targetCity) - targetCity.troops) : 0;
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

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('repeat', 16)} ${fromCity.name} 調兵與駐將</div>
        <button class="btn-ghost" id="btn-close-modal">關閉</button>
      </div>
      <div class="sidebar-card" style="margin-bottom:10px;">
        <div class="sidebar-kv"><strong>跨城調兵（0 AP）</strong><span>本城可調：${maxMovable}｜目標空位：${targetRoom}</span></div>
        ${otherCities.length === 0 ? '<div style="font-size:12px;color:var(--ink-muted);">目前僅有 1 座城池，攻下更多城池後即可跨城調兵。</div>' : `
          <div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:4px;">
            ${otherCities.map((c) => `
              <button class="unit-choice-btn ${c.id === targetId ? 'active' : ''}" data-tr-city="${c.id}">
                ${c.name}（${c.troops}/${getCityTroopCap(c)}）
              </button>
            `).join('')}
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:8px;">
            <span style="font-size:12px;">調派數量（上限 ${effectiveMax}）：</span>
            <div class="stepper-group">
              <button class="step-btn" id="btn-tr-minus" ${!canMinus ? 'disabled' : ''}>-50</button>
              <span class="step-val">${transferAmt}</span>
              <button class="step-btn" id="btn-tr-plus" ${!canPlus ? 'disabled' : ''}>+50</button>
              <button class="step-btn" id="btn-tr-max" ${!canMax ? 'disabled' : ''}>最大</button>
            </div>
            <button id="btn-do-transfer" class="btn-primary" ${effectiveMax <= 0 || transferAmt <= 0 ? 'disabled' : ''}>執行調兵</button>
          </div>
        `}
      </div>
      <div class="sidebar-card">
        <div class="sidebar-kv"><strong>指派本城駐守太守／武將（0 AP）</strong></div>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:4px;">
          ${myGens.map((gs) => {
            const gm = getGeneralMeta(gs.id);
            const here = gs.cityId === fromCityId;
            return `<button class="btn-ghost" data-assign-gen="${gs.id}" style="${here ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">
              ${gm.name} Lv.${gs.level} ${here ? '（駐守中）' : `（於 ${g.cities[gs.cityId]?.name || '在野'}）`}
            </button>`;
          }).join('')}
        </div>
      </div>
    `);

    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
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
      showToast(res.toast || '調兵完成！');
      saveGame();
      closeModal();
      renderWorldMap();
    });
    modalBox.querySelectorAll('[data-assign-gen]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = assignGeneral(g, btn.dataset.assignGen, fromCityId);
        if (!res.ok) return showToast(res.error);
        SFX.click();
        showToast(res.toast || '已指派駐守武將');
        saveGame();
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

  function renderRoster() {
    if (pickingCityForGid) {
      const gm = getGeneralMeta(pickingCityForGid);
      const gs = g.generals[pickingCityForGid];
      openModal(`
        <div class="modal-header">
          <div class="modal-title">${icon('castle', 16)} 指派【${gm.name}】駐守城池</div>
          <button class="btn-ghost" id="btn-roster-back">返回名冊</button>
        </div>
        <div style="font-size:12px; color:var(--ink-muted); margin-bottom:8px;">${gm.govDesc || gm.passive?.desc || ''}</div>
        <div class="pick-grid">
          ${myCities.map((c) => `
            <button class="pick-card ${gs?.cityId === c.id ? 'active' : ''}" data-pick-city="${c.id}">
              <div>
                <strong style="color:var(--gold-soft);">${c.name} (Lv.${c.level})</strong>
                <div style="font-size:11px; color:var(--ink-muted);">兵力 ${c.troops}/${getCityTroopCap(c)}</div>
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
          assignGeneral(g, pickingCityForGid, btn.dataset.pickCity);
          SFX.click();
          showToast(`已指派 ${gm.name} 駐守 ${g.cities[btn.dataset.pickCity]?.name}`);
          pickingCityForGid = null;
          saveGame();
          renderRoster();
          if (appState.screen === 'map') renderWorldMap();
        });
      });
      return;
    }

    const cards = myGens.map((gs) => {
      const gm = getGeneralMeta(gs.id);
      const bonus = getGeneralLevelBonus(gs);
      const nextXp = gs.level < GENERAL_MAX_LEVEL ? GENERAL_XP_CURVE[gs.level + 1] : null;
      const cityName = g.cities[gs.cityId]?.name || '待機';
      return `
        <div class="roster-card">
          <img class="roster-avatar" src="${gm.avatarImg || gm.cardImg || './assets/avatars/caocao.webp'}" alt="${gm.name}" />
          <div style="flex:1; min-width:0;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
              <strong style="color:var(--gold-soft);">${gm.name} <small>Lv.${gs.level}</small></strong>
              <span class="pill" style="font-size:10px;">${gm.govRole === 'econ' ? '商貿型' : gm.govRole === 'agro' ? '農政型' : gm.govRole === 'military' ? '軍事型' : '全才型'}</span>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:3px; margin:3px 0;">
              ${renderAptBadgesHtml(gm)}
            </div>
            <div style="font-size:11px; color:var(--ink-muted);">
              功勳 ${gs.xp || 0}${nextXp ? `/${nextXp}` : '（滿級）'}｜+${Math.round((bonus.atkBonus || 0) * 100)}% 攻防
              ${gs.defeatedThisSeason ? '｜<span style="color:#fca5a5;">本季休養</span>' : ''}
            </div>
            <div style="font-size:11px; margin-top:2px;">
              ${bonus.skillEvo ? '<span style="color:#86efac;">[戰法進化]</span> ' : ''}${gm.autoSkill?.name || ''} ／ ${bonus.ultEvo ? '<span style="color:#fde047;">[大絕進化]</span> ' : ''}${gm.ultSkill?.name || ''}
            </div>
            <div style="margin-top:5px; display:flex; align-items:center; justify-content:space-between; gap:6px;">
              <span style="font-size:11px; color:var(--ink-muted);">駐守：<strong style="color:#fff6dc;">${cityName}</strong></span>
              <button class="btn-ghost" data-change-city="${gs.id}" style="padding:2px 8px; font-size:11px;">調派駐守</button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('users', 16)} 麾下墨甲武將（${myGens.length} 人）</div>
        <button class="btn-ghost" id="btn-close-modal">關閉</button>
      </div>
      <div class="roster-grid">${cards}</div>
    `);

    document.getElementById('btn-close-modal')?.addEventListener('click', closeModal);
    modalBox.querySelectorAll('[data-change-city]').forEach((btn) => {
      btn.addEventListener('click', () => {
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
      <div class="modal-title">${icon('scroll', 16)} 編年史戰報</div>
      <button class="btn-ghost" id="btn-close-modal">關閉</button>
    </div>
    <div style="max-height:60dvh; overflow-y:auto;">${rows || '尚無戰報'}</div>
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
  const maxTroopsPool = isAttack ? origin.troops : (origin.troops + (origin.wounded || 0));
  const initialCount = Math.min(deployLimit, Math.max(1, Math.floor(maxTroopsPool / 100)));
  const perSquadDefault = Math.max(100, Math.min(260, Math.floor(maxTroopsPool / initialCount / 10) * 10));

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
          <div class="modal-title">${icon('users', 16)} 挑選 #${pickingGenForIdx + 1} 領軍武將</div>
          <button class="btn-ghost" id="btn-pick-gen-back">返回編組</button>
        </div>
        <div class="pick-grid">
          ${candidates.map((cand) => {
            const gm = getGeneralMeta(cand.id);
            const usedByOther = squads.some((x, xi) => xi !== pickingGenForIdx && x.generalId === cand.id);
            return `
              <button class="pick-card ${sq.generalId === cand.id ? 'active' : ''}" data-pick-gen="${cand.id}" ${usedByOther ? 'disabled style="opacity:0.42;"' : ''}>
                <img class="roster-avatar" style="width:38px;height:38px;" src="${gm.avatarImg || gm.cardImg || './assets/avatars/caocao.webp'}" alt="${gm.name}" />
                <div style="min-width:0;">
                  <div style="font-size:12px;font-weight:800;color:var(--gold-soft);">${cand.isNpc ? `守城校尉 ${cand.idx + 1}` : `${gm.name} Lv.${cand.level}`}</div>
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
            ${isOcc ? `<strong>#${occIdx + 1} ${gm.name}</strong><small>${UNIT_TYPES[sq.unitType]?.name || ''}</small>` : `<span style="color:var(--ink-muted);">${c === 2 ? '前排' : c === 1 ? '中軍' : '後排'}</span>`}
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
        const ratioTag = ratio > 1 ? ` <small style="color:#fde68a;">(${ratio}倍耗兵)</small>` : '';
        return `
          <button class="unit-choice-btn ${sq.unitType === uk ? 'active' : ''}" data-sq-unit="${idx}:${uk}" ${!canSwitch ? 'disabled title="城內餘兵不足"' : ''}>
            ${uMeta.name} <small style="opacity:0.85;">${aptInfo.grade}</small>${ratioTag}
          </button>
        `;
      }).join('');

      return `
        <div class="sidebar-card" data-sq-card="${idx}" style="cursor:pointer; padding:6px 8px; ${idx === activeSquadIdx ? 'border-color:var(--gold-bright);' : ''}">
          <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
            <span class="pill pill-gold">#${idx + 1}</span>
            <button class="btn-ghost" data-open-gen-pick="${idx}" style="padding:3px 8px; font-size:11.5px;">
              ${gm.name}${genObj ? ` Lv.${genObj.level}` : ' (NPC)'} ▾
            </button>
            <div class="stepper-group">
              <button class="step-btn" data-sq-step="${idx}:-50" ${sq.troops <= 100 ? 'disabled' : ''}>-50</button>
              <span class="step-val">${sq.troops}</span>
              <button class="step-btn" data-sq-step="${idx}:50" ${remainingCommon < 50 * curRatio || sq.troops + 50 > 500 ? 'disabled' : ''}>+50</button>
            </div>
            ${curRatio > 1 ? `<span style="font-size:10.5px; color:#fde68a;">耗 ${curCommonCost} 城兵</span>` : ''}
            ${squads.length > 1 ? `<button class="btn-ghost" data-remove-sq="${idx}" style="margin-left:auto;padding:3px 7px;font-size:11px;color:#fca5a5;border-color:rgba(239,68,68,0.45);">撤下</button>` : ''}
          </div>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-top:3px;">
            <div class="unit-btn-row">${unitBtns}</div>
            <div style="display:flex; gap:2px;">${renderAptBadgesHtml(gm)}</div>
          </div>
        </div>
      `;
    }).join('');

    const quickInfo = isAttack ? canQuickResolveBattle(g, originCityId, currentTargetId, squads) : { eligible: false, ratio: 0 };
    openModal(`
      <div class="modal-header">
        <div class="modal-title">${icon('swords', 16)} ${isAttack ? `從 ${origin.name} 出征攻城` : `防守 ${origin.name}（${FACTIONS[defenseInfo.attackerFaction]?.name || ''}來犯！）`}</div>
        ${isAttack ? '<button class="btn-ghost" id="btn-close-modal">取消</button>' : ''}
      </div>

      ${isAttack ? `
        <div style="display:flex; gap:6px; align-items:center; margin-bottom:6px; flex-wrap:wrap;">
          <span style="font-size:12px;">目標：</span>
          ${targets.map((tid) => `
            <button class="unit-choice-btn ${tid === currentTargetId ? 'active' : ''}" data-atk-target="${tid}">
              ${g.cities[tid].name}（Lv.${g.cities[tid].level}・守軍 ？？？）
            </button>
          `).join('')}
          <span class="pill" style="margin-left:auto;">耗糧 ${foodCost}</span>
        </div>
      ` : `<div style="margin-bottom:6px; font-size:12.5px; color:#fde68a;">敵軍自 <strong>${g.cities[defenseInfo.originCityId]?.name}</strong> 進犯！可用守軍（含傷兵）：<strong>${maxTroopsPool}</strong></div>`}

      <div class="deploy-grid">
        <div class="deploy-left-col">
          <div style="display:flex; justify-content:space-between; align-items:center; position:sticky; top:0; background:#1d140d; padding:2px 0 4px; z-index:2;">
            <span style="font-size:12px; font-weight:800; color:var(--gold-soft);">出戰編組（${squads.length}/${deployLimit} 隊・消耗城兵 ${totalCommon}/${maxTroopsPool}）</span>
            ${squads.length < deployLimit ? `<button id="btn-add-squad" class="btn-ghost" ${remainingCommon < 100 ? 'disabled' : ''} style="padding:2px 8px; font-size:11px; border-color:var(--gold-bright); color:var(--gold-bright);">＋新增編組</button>` : ''}
          </div>
          ${squadRowsHtml}
        </div>
        <div class="deploy-right-col">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
              <span style="font-size:12px; font-weight:800; color:var(--gold-soft);">3×3 手動布陣</span>
              <div style="display:flex; gap:4px;">
                ${Object.values(FORMATIONS).map((fm) => `<button class="btn-ghost" data-fm="${fm.id}" style="padding:2px 6px; font-size:11px; ${selectedFormation === fm.id ? 'border-color:var(--gold-bright);color:var(--gold-bright);' : ''}">${fm.name}</button>`).join('')}
              </div>
            </div>
            <div style="font-size:10.5px; color:var(--ink-muted); margin-top:2px;">先點左側編組，再點格子移動或互換位置</div>
            <div class="formation-grid-3x3">${gridHtml}</div>
          </div>
          <div class="deploy-actions-inline" style="flex-wrap:wrap;">
            ${isAttack ? '<button id="btn-deploy-cancel" class="btn-ghost">返回地圖</button>' : ''}
            ${isAttack && quickInfo.eligible ? `<button id="btn-quick-resolve" class="btn-primary">${t('quickResolve')} (${quickInfo.ratio.toFixed(1)}x)</button>` : ''}
            <button id="btn-launch-battle" class="btn-danger">${icon('swords', 14)} ${t('launchBattle')}</button>
          </div>
        </div>
      </div>
    `, { closeOnBackdrop: isAttack });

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
          showToast(`${UNIT_TYPES[uk]?.name}須消耗 ${100 * newRatio} 城兵（目前可用額度 ${budget}）`);
          return;
        }
        sq.unitType = uk;
        if (sq.troops * newRatio > budget) {
          sq.troops = Math.max(100, Math.min(500, maxAff));
          showToast(`已依 2:1 耗兵自動調整為 ${sq.troops} 精銳（耗 ${sq.troops * newRatio} 城兵）`);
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
          if (remainingCommon < delta * ratio || squads[idx].troops + delta > 500) return;
          squads[idx].troops += delta;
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
          <div class="modal-title" style="color:#86efac;">一鍵速戰・大獲全勝！</div>
        </div>
        <ul style="margin:6px 0 12px 18px; font-size:12.5px; line-height:1.55;">${lines}</ul>
        <div class="modal-footer">
          <button id="btn-qr-continue" class="btn-primary">繼續霸業</button>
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
      runInkTransition('鳴鼓出征', config.targetCityName, isAttack ? '破城奪關・勢如破竹' : '固守城池・禦敵於外', () => launchBattle(g, config, battleContext));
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

  const engine = createBattleEngine(stateRef, config);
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
              <span>${config.targetCityName}</span>
              <span id="hud-def-hp">${Math.round(engine.forts.defender.hp)}</span>
            </div>
            <div class="fort-bar-track"><div id="hud-def-bar" class="fort-bar-fill" style="width:100%; background:#ef4444;"></div></div>
          </div>
          <button id="btn-battle-pause" class="btn-ghost" style="padding:4px 8px; font-size:11px;">${t('pause')}</button>
          <button id="btn-battle-speed" class="btn-ghost" style="padding:4px 8px; font-size:11px;">1x</button>
          <button id="btn-battle-mute" class="btn-icon" style="width:28px; height:28px;">${icon(SFX.muted ? 'volumeX' : 'volume2', 13)}</button>
        </div>
      </div>

      ${config.isColdOpen ? `
        <div class="cold-open-banner">
          <span>虎牢關試玩：集滿下方軍令氣條，點擊「呂布」釋放天下無雙破城！</span>
          <button id="btn-skip-coldopen" class="btn-ghost" style="padding:3px 9px; font-size:11px;">跳過教學</button>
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
        ${outcome.playerWon ? '大獲全勝！' : '戰局失利，重整旗鼓'}
      </div>
    </div>
    <ul style="margin:6px 0 12px 18px; font-size:12.5px; line-height:1.55;">${lines}</ul>
    <div class="modal-footer">
      <button id="btn-battle-continue" class="btn-primary">繼續霸業</button>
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
    const goWorld = () => runInkTransition('凱旋班師', getSeasonLabel(g.season), '重整軍備・再圖天下', () => renderWorldMap());
    if (report.promotion) {
      openPromotionModal(report.promotion, goWorld);
    } else {
      goWorld();
    }
  });
}


function openPromotionModal(rank, onDone) {
  SFX.win();
  openModal(`
    <div class="modal-header">
      <div class="modal-title" style="color:var(--gold-bright);">${icon('crown', 17)} 加官進爵・朝廷封賞</div>
    </div>
    <img class="promo-event-img" src="./assets/events/rank-promotion.webp" alt="加官進爵" />
    <div class="sidebar-card" style="margin-bottom:10px;">
      <div style="font-size:15px; font-weight:900; color:var(--gold-bright);">晉升官階：【${rank.title}】</div>
      <div style="font-size:12.5px; color:var(--ink-text); line-height:1.55;">
        ${rank.desc}。出征軍令上限永久提升至 <strong>${rank.maxOrders}</strong> 枚（本季立刻 <strong>+1 軍令</strong>），另賜軍資 <strong>+${rank.rewardGold} 銅錢</strong>！
      </div>
    </div>
    <div class="modal-footer">
      <button id="btn-promo-ok" class="btn-primary">領旨謝恩</button>
    </div>
  `, { closeOnBackdrop: false });
  document.getElementById('btn-promo-ok')?.addEventListener('click', () => {
    SFX.click();
    closeModal();
    if (onDone) onDone();
  });
}

// ================= 8. 換季、多城防禦佇列、二選一動態事件 =================
function handleEndSeason() {
  const g = appState.game;
  appState.pendingAiLogs = [];
  const step = startEndSeason(g);
  handleSeasonStepResult(step);
}

function handleSeasonStepResult(step) {
  const g = appState.game;
  if (!step || step.type === 'gameover') {
    openGameOverModal();
    return;
  }

  if (step.type === 'defense') {
    appState.pendingAiLogs = step.aiLogs || [];
    const def = step.defense;
    const attFac = FACTIONS[def.attackerFaction]?.name || '敵軍';
    const targetName = g.cities[def.targetCityId]?.name || '';
    const originName = g.cities[def.originCityId]?.name || '';
    openModal(`
      <div class="modal-header">
        <div class="modal-title" style="color:#fca5a5;">${icon('flame', 16)} 急報！${attFac}進犯 ${targetName}</div>
      </div>
      <p style="font-size:13px; line-height:1.6;">
        敵軍自 <strong>${originName}</strong> 出兵攻打我方 <strong>${targetName}</strong>！請立即編組守軍迎戰（本城傷兵亦可參與防守）。
      </p>
      <div class="modal-footer">
        <button id="btn-go-defend" class="btn-danger">${icon('swords', 14)} 立即編組守城</button>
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

  // 成功推進至下一季
  Platform.trackEvent('SeasonReached', { season: g.season });
  saveGame();
  const eff = getSeasonEffect(g.season);
  playInkTransition(
    FACTIONS[g.playerFaction].name,
    getSeasonLabel(g.season),
    `${eff.name}・${eff.role}：${eff.shortDesc}`,
    1150,
  );
  renderWorldMap();
}

function openDynamicEventModal(ev) {
  const g = appState.game;
  openModal(`
    <div class="modal-header">
      <div class="modal-title">${icon('scroll', 16)} 三國政令・${ev.title}</div>
    </div>
    <p style="font-size:13px; color:var(--ink-text); line-height:1.6; margin-bottom:12px;">${ev.desc}</p>
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${ev.choices.map((ch, idx) => `
        <button class="build-item" data-ev-choice="${idx}" style="width:100%; padding:10px 12px;">
          <div class="build-item-name">${idx + 1}. ${ch.label}</div>
          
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
      renderWorldMap();
    });
  });
}

// ================= 9. 統一大結局與名將殿堂 =================
function exportShareCard(summary, ratioMode = '9:16') {
  const w = 1080;
  const h = ratioMode === '4:5' ? 1350 : 1920;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#1c120b');
  grad.addColorStop(0.5, '#2b1b10');
  grad.addColorStop(1, '#120b07');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#d4a853';
  ctx.lineWidth = 10;
  ctx.strokeRect(36, 36, w - 72, h - 72);

  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 72px serif';
  ctx.textAlign = 'center';
  ctx.fillText('墨甲三國・統一戰報', w / 2, 190);

  ctx.fillStyle = summary.unified ? '#86efac' : '#fca5a5';
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(summary.unified ? '天下歸心・十二名城一統' : '沙場征戰・霸業紀實', w / 2, 275);

  const mvpId = summary.collectedGenerals?.[0] || 'caocao';
  const mvpName = getGeneralMeta(mvpId).name;
  const rows = [
    ['主戰勢力', summary.factionName],
    ['歷經季數', `${summary.chronicle}（${summary.seasons} 季）`],
    ['總勝場／勝率', `${summary.battlesWon} 勝（${summary.winRate}%）`],
    ['最高城池繁榮度', `${summary.maxCityProsperity}`],
    ['麾下代表名將', `${mvpName} 等 ${summary.generalsCount} 人`],
  ];

  ctx.textAlign = 'left';
  rows.forEach(([k, v], idx) => {
    const y = 460 + idx * 140;
    ctx.fillStyle = 'rgba(212,168,83,0.14)';
    ctx.fillRect(110, y - 62, w - 220, 96);
    ctx.fillStyle = '#c4b299';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(k, 150, y);
    ctx.fillStyle = '#fff6dc';
    ctx.textAlign = 'right';
    ctx.fillText(v, w - 150, y);
    ctx.textAlign = 'left';
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#d4a853';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('Kintovale Studio｜https://three-kingdoms-93b.pages.dev/', w / 2, h - 110);

  const link = document.createElement('a');
  link.download = `inksteel-kingdoms-report-${ratioMode.replace(':', 'x')}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  showToast(`已匯出 ${ratioMode} 墨甲統一戰報圖卡！`);
}

function openGameOverModal() {
  const g = appState.game;
  const summary = computeHallOfFameSummary(g);
  recordDiscoveredGenerals(summary.collectedGenerals || []);
  if (summary.unified) {
    recordHallOfFame(summary);
    Platform.trackEvent('CampaignClear', { faction: summary.faction, seasons: summary.seasons });
    SFX.win();
  } else {
    SFX.lose();
  }

  openModal(`
    <div class="modal-header">
      <div class="modal-title" style="color:${summary.unified ? '#fde047' : '#fca5a5'};">
        ${summary.unified ? '天下歸心・墨甲一統！' : '城池盡失・霸業未竟'}
      </div>
    </div>
    <div class="sidebar-card" style="margin-bottom:10px;">
      <div class="sidebar-kv"><span>勢力</span><strong>${summary.factionName}</strong></div>
      <div class="sidebar-kv"><span>歷經紀年</span><strong>${summary.chronicle}（共 ${summary.seasons} 季）</strong></div>
      <div class="sidebar-kv"><span>總勝場／勝率</span><strong>${summary.battlesWon} 勝（${summary.winRate}%）</strong></div>
      <div class="sidebar-kv"><span>最高城池繁榮度</span><strong>${summary.maxCityProsperity}</strong></div>
      <div class="sidebar-kv"><span>收集墨甲名將</span><strong>${summary.generalsCount} 人（已保存圖鑑）</strong></div>
    </div>
    ${summary.unified ? `<p style="font-size:12.5px; color:#86efac;">${t('hofRecordedOnly')}</p>` : ''}
    <div class="modal-footer" style="flex-wrap:wrap;">
      <button id="btn-share-916" class="btn-ghost">匯出 9:16 戰報圖卡</button>
      <button id="btn-share-45" class="btn-ghost">匯出 4:5 戰報圖卡</button>
      <button id="btn-go-home" class="btn-primary">返回主選單</button>
    </div>
  `, { closeOnBackdrop: false });

  document.getElementById('btn-share-916')?.addEventListener('click', () => { SFX.click(); exportShareCard(summary, '9:16'); });
  document.getElementById('btn-share-45')?.addEventListener('click', () => { SFX.click(); exportShareCard(summary, '4:5'); });
  document.getElementById('btn-go-home')?.addEventListener('click', () => {
    closeModal();
    renderTitleScreen();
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
      const label = data ? `${FACTIONS[data.playerFaction]?.name || ''}・${getSeasonLabel(data.season)}（${getFactionCities(data, data.playerFaction).length}/12城）` : '空槽位';
      return `
        <div class="save-slot-row">
          <span><strong>槽位 ${idx + 1}</strong>：${label}</span>
          <div style="display:flex;gap:5px;">
            <button class="btn-ghost" data-save-slot="${sKey}" style="padding:2px 8px;font-size:11px;" ${!appState.game ? 'disabled' : ''}>儲存</button>
            <button class="btn-ghost" data-load-slot="${sKey}" style="padding:2px 8px;font-size:11px;" ${!data ? 'disabled' : ''}>讀取</button>
          </div>
        </div>
      `;
    }).join('');

    openModal(`
      <div class="modal-header">
        <div class="modal-title">${t('settings')}</div>
        <button class="btn-ghost" id="btn-close-modal">關閉</button>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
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
          <div style="font-weight:800;color:var(--gold-soft);font-size:12px;margin-bottom:4px;">${t('saveSlotsTitle')}</div>
          ${slotRows}
        </div>

        <div class="sidebar-card">
          <div style="font-weight:800;color:var(--gold-soft);font-size:12px;margin-bottom:4px;">${t('exportImportTitle')}</div>
          <textarea id="save-string-box" class="ink-textarea" placeholder="貼上存檔字串並點擊「匯入載入」，或按「匯出目前進度」..."></textarea>
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
            <button id="btn-export-str" class="btn-ghost" style="font-size:11.5px;" ${!appState.game ? 'disabled' : ''}>匯出目前進度</button>
            <button id="btn-import-str" class="btn-primary" style="font-size:11.5px;">匯入字串載入</button>
            <button id="btn-settings-privacy" class="btn-ghost" style="margin-left:auto;font-size:11.5px;">${t('privacyPolicy')}</button>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;">
          ${confirmReset
            ? `<div style="display:flex;gap:6px;align-items:center;"><span style="font-size:12px;color:#fca5a5;">確定清除自動存檔？</span><button id="btn-reset-confirm" class="btn-danger" style="font-size:11.5px;">確認清除</button><button id="btn-reset-cancel" class="btn-ghost" style="font-size:11.5px;">取消</button></div>`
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

    modalBox.querySelectorAll('[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setLang(btn.dataset.lang);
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
          showToast('已儲存至手動槽位！');
          renderSettings();
        }
      });
    });

    modalBox.querySelectorAll('[data-load-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const loaded = loadFromSlot(btn.dataset.loadSlot);
        if (!loaded) return showToast('讀取失敗');
        SFX.click();
        appState.game = loaded;
        appState.selectedCityId = getFactionCities(loaded, loaded.playerFaction)[0]?.id || 'xuchang';
        saveGame();
        closeModal();
        renderWorldMap();
        showToast('已讀取存檔進度！');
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
      showToast('已匯出存檔字串！');
    });

    document.getElementById('btn-import-str')?.addEventListener('click', () => {
      const box = document.getElementById('save-string-box');
      const raw = box?.value?.trim();
      if (!raw) return showToast('請先貼上存檔字串');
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
        showToast('已成功匯入存檔！');
      } catch {
        SFX.warn();
        showToast('存檔字串格式無效');
      }
    });

    document.getElementById('btn-settings-privacy')?.addEventListener('click', () => { SFX.click(); openPrivacyModal(); });
    document.getElementById('btn-reset-ask')?.addEventListener('click', () => { confirmReset = true; SFX.click(); renderSettings(); });
    document.getElementById('btn-reset-cancel')?.addEventListener('click', () => { confirmReset = false; SFX.click(); renderSettings(); });
    document.getElementById('btn-reset-confirm')?.addEventListener('click', () => {
      try { localStorage.removeItem(SAVE_KEY); } catch {}
      SFX.warn();
      confirmReset = false;
      showToast('已清除自動存檔');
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

// ================= 啟動初始化 =================
async function boot() {
  try {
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

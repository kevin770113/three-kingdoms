/**
 * 《墨甲三國》主控制器 (Phase 1A v1.1 視覺與體驗重製版)
 * 零外部依賴、零 Emoji、古風 SVG 圖示系統、極簡水墨大地圖、2.5D 完整建築城鎮與攻城戰
 */
import {
  MAX_SEASONS,
  FACTIONS,
  APTITUDE_LABELS,
  CITY_LEVEL_CONFIG,
  SPECIAL_BUILDINGS,
  CITIES,
  GENERALS,
  NPC_LIEUTENANT_IDS,
  UNIT_TYPES,
  FORMATIONS,
  BUILDINGS,
  BUILDING_LIST,
} from './config/data.js';
import {
  getSeasonLabel,
  createNewGame,
  getFactionCities,
  getFactionGenerals,
  sanitizeGenerals,
  getCityGridDims,
  getCityTotalBuildingLevels,
  getCityTroopCap,
  getCityMaxFortHp,
  computeCityOutputs,
  getBuildCost,
  getUpgradeBuildingCost,
  getCityUpgradeCost,
  buildBuilding,
  upgradeBuilding,
  demolishBuilding,
  upgradeCity,
  emergencyRecruit,
  transferTroops,
  assignGeneral,
  getCityLevelSum,
  getDeployLimit,
  getUnlockedSpecialUnits,
  calcSquadCommonUsed,
  calcBattleFoodCost,
  getAttackableTargets,
  validateDeployment,
  buildEnemyDefenderSquads,
  resolveBattleResult,
  startEndSeason,
  finalizeSeasonAdvance,
} from './engine/gameState.js';
import { createBattleEngine } from './engine/battleEngine.js';
import { createIsoCityRenderer } from './ui/isoCityRenderer.js';
import { createBattleRenderer } from './ui/battleRenderer.js';
import { icon, cityPinSvg } from './ui/icons.js';
import { SFX } from './ui/sfx.js';
import { Platform } from './platform/platform-adapter.js';

const SAVE_KEY = 'tk_phase1a_save_v1';

const app = {
  screen: 'title', // 'title' | 'map' | 'domestic' | 'prep' | 'battle' | 'gameover'
  state: null,
  selectedFaction: 'wei',
  selectedCityId: 'xuchang',
  domesticCityId: null,
  isoRenderer: null,
  prep: null,
  battle: null,
};

const $root = document.getElementById('screen-root');
const $toastLayer = document.getElementById('toast-layer');
const $modalBackdrop = document.getElementById('modal-backdrop');
const $modalBox = document.getElementById('modal-box');
const $cutinLayer = document.getElementById('cutin-layer');
const $cutinImg = document.getElementById('cutin-img');
const $cutinName = document.getElementById('cutin-name');
const $cutinSkill = document.getElementById('cutin-skill');
const $cutinEffect = document.getElementById('cutin-effect');
const $cutinQuote = document.getElementById('cutin-quote');
const $seasonInkLayer = document.getElementById('season-ink-layer');
const $seasonInkBadge = document.getElementById('season-ink-badge');
const $seasonInkTitle = document.getElementById('season-ink-title');
const $seasonInkSub = document.getElementById('season-ink-sub');

const SEASON_THEMES = [
  { name: '春', sub: '初春花開・萬象更新' },
  { name: '夏', sub: '盛夏炎陽・萬木蔥鬱' },
  { name: '秋', sub: '深秋楓紅・糧倉豐收' },
  { name: '冬', sub: '寒冬瑞雪・整軍備戰' },
];

function playSeasonInkTransition(seasonNum, onDone) {
  if (!$seasonInkLayer || typeof setTimeout === 'undefined') {
    onDone?.();
    return;
  }
  const year = Math.floor((seasonNum - 1) / 4) + 1;
  const theme = SEASON_THEMES[(seasonNum - 1) % 4] || SEASON_THEMES[0];
  $seasonInkBadge.textContent = `第 ${seasonNum} 季・換季`;
  $seasonInkTitle.textContent = `初平${year}年・${theme.name}`;
  $seasonInkSub.textContent = theme.sub;
  $seasonInkLayer.classList.remove('hidden');
  void $seasonInkLayer.offsetWidth;
  setTimeout(() => {
    $seasonInkLayer.classList.add('hidden');
    onDone?.();
  }, 1300);
}

// ============== 通用工具（Toast / Modal / Cut-in / 存檔） ==============

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getFullGenerals(st, fac) {
  return getFactionGenerals(st, fac).map((gs) => ({ ...GENERALS[gs.id], ...gs }));
}

function showToast(msg) {
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = msg;
  $toastLayer.appendChild(el);
  setTimeout(() => el.remove(), 1900);
}

function closeModal() {
  $modalBackdrop.classList.add('hidden');
  $modalBox.innerHTML = '';
}

function openModal({ title, bodyHtml, actions = [] }) {
  $modalBox.innerHTML = `
    <div class="modal-title">
      <span>${esc(title)}</span>
      <button type="button" class="btn btn-sm btn-icon" id="modal-close-x" aria-label="關閉">${icon('close', 15)}</button>
    </div>
    <div class="modal-body">${bodyHtml}</div>
    <div class="modal-actions" id="modal-actions"></div>
  `;
  const $closeX = $modalBox.querySelector('#modal-close-x');
  $closeX.addEventListener('click', () => {
    SFX.click();
    closeModal();
  });

  const $actWrap = $modalBox.querySelector('#modal-actions');
  if (actions.length === 0) {
    actions = [{ label: '確定', className: 'btn-gold', onClick: closeModal }];
  }
  actions.forEach((act) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${act.className || ''}`;
    b.textContent = act.label;
    if (act.disabled) b.disabled = true;
    b.addEventListener('click', () => {
      SFX.click();
      if (act.onClick) act.onClick();
    });
    $actWrap.appendChild(b);
  });

  $modalBackdrop.classList.remove('hidden');
}

$modalBackdrop.addEventListener('click', (e) => {
  if (e.target === $modalBackdrop) closeModal();
});

function showCutin(general) {
  if (!general || !general.cardImg) return;
  $cutinImg.src = general.cardImg;
  $cutinName.textContent = `${general.name}・${general.courtesy}`;
  $cutinSkill.textContent = `【${general.ultSkill.name}】`;
  if ($cutinEffect) $cutinEffect.textContent = `發動效果：${general.ultSkill.desc}`;
  $cutinQuote.textContent = general.ultSkill.quote || '';
  $cutinLayer.classList.remove('hidden');
  if (app.battle?.engine) {
    app.battle.engine.paused = true;
    clearTimeout(app.battle.cutinTimer);
    app.battle.cutinTimer = setTimeout(() => {
      $cutinLayer.classList.add('hidden');
      if (app.battle?.engine && !app.battle.engine.finished) {
        app.battle.engine.paused = false;
      }
    }, 1350);
  } else {
    setTimeout(() => $cutinLayer.classList.add('hidden'), 1000);
  }
}

function saveGame() {
  if (app.state) Platform.saveData(SAVE_KEY, app.state);
}

function loadSavedGame() {
  const saved = Platform.loadData(SAVE_KEY, null);
  if (saved && saved.cities && saved.treasuries && !saved.gameOver) {
    sanitizeGenerals(saved);
    return saved;
  }
  return null;
}

function muteButtonHtml() {
  return `<button type="button" class="btn btn-sm btn-icon" data-action="toggle-mute" aria-label="切換靜音">${icon(Platform.muted ? 'soundOff' : 'soundOn', 16)}</button>`;
}

function bindMuteButtons(container) {
  container.querySelectorAll('[data-action="toggle-mute"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      Platform.setMuted(!Platform.muted);
      btn.innerHTML = icon(Platform.muted ? 'soundOff' : 'soundOn', 16);
      if (!Platform.muted) SFX.click();
    });
  });
}

// ============== 畫面切換總控 ==============

function render() {
  stopBattleLoop();
  if (app.isoRenderer?.stop) app.isoRenderer.stop();
  if (app.state?.gameOver && app.screen !== 'gameover' && app.screen !== 'title') {
    app.screen = 'gameover';
  }
  if (app.screen === 'title') renderTitle();
  else if (app.screen === 'map') renderMap();
  else if (app.screen === 'domestic') renderDomestic();
  else if (app.screen === 'prep') renderPrep();
  else if (app.screen === 'battle') renderBattle();
  else if (app.screen === 'gameover') renderGameOver();
}

function stopBattleLoop() {
  if (app.battle?.rafId) {
    cancelAnimationFrame(app.battle.rafId);
    app.battle.rafId = null;
  }
  if (app.battle?.cutinTimer) {
    clearTimeout(app.battle.cutinTimer);
    app.battle.cutinTimer = null;
  }
  $cutinLayer.classList.add('hidden');
}

// ============== 1. 標題與勢力選擇頁 ==============

function renderTitle() {
  const saved = loadSavedGame();
  const factionIds = ['wei', 'shu', 'wu'];
  const cardsHtml = factionIds.map((fid) => {
    const f = FACTIONS[fid];
    const g = GENERALS[f.monarchId];
    const sel = app.selectedFaction === fid ? 'selected' : '';
    return `
      <div class="faction-card ${sel}" data-faction="${fid}">
        <img src="${g.cardImg}" alt="${esc(g.name)}" />
        <div class="faction-card-info">
          <div class="faction-card-name" style="color:${f.light}">${esc(f.name)}</div>
          <div class="faction-card-desc">${esc(g.name)}領軍<br/>${esc(f.desc)}</div>
        </div>
      </div>
    `;
  }).join('');

  const curFac = FACTIONS[app.selectedFaction];
  const curGen = GENERALS[curFac.monarchId];

  $root.innerHTML = `
    <div class="title-screen">
      <div class="top-hud">
        <span class="pill pill-gold">${icon('flag', 13)} Kintovale Studio｜Phase 1A v1.1</span>
        <div class="hud-group">${muteButtonHtml()}</div>
      </div>
      <div class="title-hero">
        <div class="title-badge">15 分鐘輕量三國策略爭霸</div>
        <h1 class="title-h1">墨甲三國</h1>
        <p class="title-sub">16 季極速霸業・三階擴格種田・2.5D 陣型攻城・墨甲武將大絕 Cut-in</p>
      </div>
      <div class="faction-grid">${cardsHtml}</div>
      <div class="wood-card">
        <div class="wood-card-title">
          <span>${icon('crown', 14)} ${esc(curFac.name)}・主帥 ${esc(curGen.name)}</span>
          <span class="pill pill-gold">起家名城：${esc(CITIES.find((c) => c.id === curFac.capitalId).name)}</span>
        </div>
        <div style="font-size:12px;line-height:1.55;color:var(--parchment-muted)">
          <div><b>勢力特性：</b>${esc(curFac.desc)}</div>
          <div><b>武將內政：</b>${esc(`${curGen.passive.name}：${curGen.passive.desc}`)}</div>
          <div><b>自動戰法：</b>${esc(curGen.autoSkill.name)} — ${esc(curGen.autoSkill.desc)}</div>
          <div><b>手控大絕：</b>${esc(curGen.ultSkill.name)} — ${esc(curGen.ultSkill.desc)}</div>
        </div>
      </div>
      <div class="action-row">
        <button type="button" class="btn btn-gold" id="btn-start-new">${icon('sword', 15)} 以【${esc(curFac.short)}】開啟新霸業</button>
        ${saved ? `<button type="button" class="btn" id="btn-continue-save">${icon('scroll', 15)} 繼續存檔（第 ${saved.season} 季・${esc(FACTIONS[saved.playerFaction].short)}）</button>` : ''}
      </div>
    </div>
  `;

  bindMuteButtons($root);
  $root.querySelectorAll('.faction-card').forEach((card) => {
    card.addEventListener('click', () => {
      SFX.unlock();
      SFX.click();
      app.selectedFaction = card.dataset.faction;
      renderTitle();
    });
  });

  $root.querySelector('#btn-start-new').addEventListener('click', () => {
    SFX.unlock();
    SFX.drum();
    app.state = createNewGame(app.selectedFaction);
    app.selectedCityId = FACTIONS[app.selectedFaction].capitalId;
    saveGame();
    Platform.gameplayStart();
    app.screen = 'map';
    render();
    showToast(`【${FACTIONS[app.selectedFaction].name}】舉旗起兵！第 1–4 季為保護種田期`);
  });

  const $cont = $root.querySelector('#btn-continue-save');
  if ($cont && saved) {
    $cont.addEventListener('click', () => {
      SFX.unlock();
      SFX.click();
      app.state = saved;
      const myCities = getFactionCities(saved, saved.playerFaction);
      app.selectedCityId = myCities[0]?.id || FACTIONS[saved.playerFaction].capitalId;
      Platform.gameplayStart();
      app.screen = 'map';
      render();
      showToast(`已載入第 ${saved.season} 季存檔！`);
    });
  }
}

// ============== 2. 水墨十二城大地圖（極簡乾淨版：僅顯示城池圖示＋城名） ==============

function renderMap() {
  const st = app.state;
  const fac = st.playerFaction;
  const tr = st.treasuries[fac];
  const myCities = getFactionCities(st, fac);
  const attackableMap = getAttackableTargets(st);
  const canAttackThisSeason = st.seasonActionChosen !== 'attack';

  if (!st.cities[app.selectedCityId]) {
    app.selectedCityId = myCities[0]?.id || 'xuchang';
  }
  const selCity = st.cities[app.selectedCityId];

  // 繪製雙向官道與官渡-會稽弧形海路（繞過東部海域不穿陸地）
  const drawnEdges = new Set();
  const roadPaths = [];
  for (const c of CITIES) {
    for (const nid of c.neighbors) {
      const key = [c.id, nid].sort().join('--');
      if (drawnEdges.has(key)) continue;
      drawnEdges.add(key);
      const nb = CITIES.find((x) => x.id === nid);
      if (!nb) continue;
      const x1 = c.x * 100, y1 = c.y * 100;
      const x2 = nb.x * 100, y2 = nb.y * 100;
      const isSea = (c.id === 'guandu' && nid === 'kuaiji') || (c.id === 'kuaiji' && nid === 'guandu');
      if (isSea) {
        roadPaths.push(`<path d="M ${x1} ${y1} Q 96 54 ${x2} ${y2}" fill="none" stroke="#2563eb" stroke-width="0.68" stroke-dasharray="1.8,1.6" stroke-linecap="round" opacity="0.72" />`);
      } else {
        roadPaths.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#4a3728" stroke-width="0.62" stroke-dasharray="1.5,1.4" stroke-linecap="round" opacity="0.72" />`);
      }
    }
  }

  // 極簡城池標記：僅顯示古風城樓圖示＋城名（點擊才在底部顯示詳情）
  const nodesHtml = Object.values(st.cities).map((c) => {
    const fInfo = FACTIONS[c.owner];
    const isSel = c.id === selCity.id;
    const isAtk = canAttackThisSeason && attackableMap.has(c.id);
    const pin = cityPinSvg(fInfo.color, c.tier === 'capital', c.tier === 'boss');
    return `
      <button type="button" class="city-node ${isSel ? 'selected' : ''} ${isAtk ? 'attackable' : ''}"
        style="left:${(c.x * 100).toFixed(1)}%;top:${(c.y * 100).toFixed(1)}%" data-city="${c.id}" aria-label="${esc(c.name)}">
        ${pin}
        <span class="city-name-plate">${esc(c.name)}</span>
      </button>
    `;
  }).join('');

  // 底部選中城池詳細面板
  const isMine = selCity.owner === fac;
  const fInfo = FACTIONS[selCity.owner];
  const out = computeCityOutputs(st, selCity);
  const spec = SPECIAL_BUILDINGS[selCity.id];
  const stationed = isMine ? getFullGenerals(st, fac).filter((g) => g.cityId === selCity.id) : [];

  let briefSub = '';
  let actionsHtml = '';

  if (isMine) {
    briefSub = `兵力 ${selCity.troops}/${out.troopCap}｜產出 銅錢+${out.gold} 糧草+${out.food} 新兵+${out.troops}/季`;
    if (stationed.length) briefSub += `｜駐將：${stationed.map((g) => g.name).join('、')}`;
    const adjacentEnemies = selCity.neighbors.filter((nid) => st.cities[nid].owner !== fac);
    actionsHtml = `
      <button type="button" class="btn btn-gold" id="btn-open-domestic">${icon('city', 15)} 進入內政</button>
      <button type="button" class="btn" id="btn-city-logistics">${icon('transfer', 15)} 調兵／駐將</button>
      ${adjacentEnemies.length > 0 && canAttackThisSeason && selCity.troops >= 100
        ? `<button type="button" class="btn btn-danger" id="btn-pick-attack">${icon('sword', 15)} 從此出兵</button>`
        : ''}
      <button type="button" class="btn ${st.ap === 0 || tr.gold < 100 ? 'btn-gold' : ''}" id="btn-end-season">${icon('next', 15)} 結束本季</button>
    `;
  } else {
    const discoverG = selCity.discoverGeneral ? GENERALS[selCity.discoverGeneral] : null;
    const discoverHint = discoverG && st.generals[discoverG.id]?.owner !== fac
      ? `｜${selCity.homeFaction === 'neutral' ? '在野名將' : '守將'}：${discoverG.name}（破城${selCity.homeFaction === 'neutral' ? '必降' : '可招降'}）`
      : '｜守將：守城校尉';
    briefSub = `${fInfo.name}｜Lv.${selCity.level}｜守軍 ${selCity.troops}｜主堡 HP ${getCityMaxFortHp(st, selCity)}${discoverHint}`;
    const canHitThis = canAttackThisSeason && attackableMap.has(selCity.id);
    actionsHtml = `
      ${canHitThis
        ? `<button type="button" class="btn btn-danger" id="btn-attack-selected">${icon('sword', 15)} 攻打【${esc(selCity.name)}】</button>`
        : `<button type="button" class="btn" disabled>${canAttackThisSeason ? '須與我方有兵城池相鄰' : '本季已出兵攻城'}</button>`}
      <button type="button" class="btn ${st.ap === 0 || tr.gold < 100 ? 'btn-gold' : ''}" id="btn-end-season">${icon('next', 15)} 結束本季</button>
    `;
  }

  const phaseHint = st.season <= 4 ? '保護種田期' : st.season <= 10 ? '中央爭奪期' : '全軍總攻期';

  $root.innerHTML = `
    <div class="map-screen">
      <div class="top-hud">
        <div class="hud-group">
          <span class="pill pill-gold">${esc(getSeasonLabel(st.season))}・${phaseHint}</span>
          <span class="pill">${icon('city', 13)} ${myCities.length}/12</span>
        </div>
        <div class="hud-group">
          <span class="pill pill-gold">${icon('gold', 13)} ${tr.gold}</span>
          <span class="pill">${icon('food', 13)} ${tr.food}</span>
          <span class="pill pill-ap">${icon('ap', 13)} ${st.ap}/${st.maxAp} AP</span>
          <button type="button" class="btn btn-sm" id="btn-roster">${icon('roster', 14)} 武將</button>
          <button type="button" class="btn btn-sm btn-icon" id="btn-logs" aria-label="戰報">${icon('scroll', 15)}</button>
          ${muteButtonHtml()}
        </div>
      </div>

      <div class="map-viewport">
        <div class="map-stage">
          <svg class="map-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
            ${roadPaths.join('')}
          </svg>
          ${nodesHtml}
        </div>
      </div>

      <div class="bottom-panel">
        <div class="city-brief">
          <div>
            <div class="city-brief-title">
              ${esc(selCity.name)}（Lv.${selCity.level}・${esc(fInfo.name)}）
              <span style="font-size:11px;color:${selCity.level >= 3 ? 'var(--green)' : 'var(--parchment-muted)'}">
                ${selCity.level >= 3 ? `已啟用【${esc(spec.name)}】` : `Lv.3解鎖：${esc(spec.name)}`}
              </span>
            </div>
            <div class="city-brief-sub">${esc(briefSub)}</div>
          </div>
        </div>
        <div class="action-row">${actionsHtml}</div>
      </div>
    </div>
  `;

  bindMuteButtons($root);

  $root.querySelectorAll('.city-node').forEach((node) => {
    node.addEventListener('click', () => {
      SFX.click();
      app.selectedCityId = node.dataset.city;
      renderMap();
    });
  });

  $root.querySelector('#btn-roster').addEventListener('click', () => {
    SFX.click();
    openRosterModal();
  });

  $root.querySelector('#btn-logs').addEventListener('click', () => {
    SFX.click();
    openLogsModal();
  });

  $root.querySelector('#btn-open-domestic')?.addEventListener('click', () => {
    SFX.click();
    app.domesticCityId = selCity.id;
    app.screen = 'domestic';
    render();
  });

  $root.querySelector('#btn-city-logistics')?.addEventListener('click', () => {
    SFX.click();
    openLogisticsModal(selCity.id);
  });

  $root.querySelector('#btn-pick-attack')?.addEventListener('click', () => {
    SFX.click();
    const enemies = selCity.neighbors
      .map((nid) => st.cities[nid])
      .filter((nb) => nb && nb.owner !== fac);
    if (enemies.length === 1) {
      startAttackPrep(enemies[0].id, [selCity.id]);
    } else {
      openModal({
        title: `從【${selCity.name}】選擇進攻目標`,
        bodyHtml: `<div class="action-row" style="flex-direction:column">` +
          enemies.map((e) => `
            <button type="button" class="btn btn-danger" data-target="${e.id}">
              ${icon('sword', 14)} ${esc(e.name)}（${esc(FACTIONS[e.owner].short)}・Lv.${e.level}・守軍 ${e.troops}）
            </button>
          `).join('') + `</div>`,
        actions: [{ label: '取消', onClick: closeModal }],
      });
      $modalBox.querySelectorAll('[data-target]').forEach((b) => {
        b.addEventListener('click', () => {
          SFX.click();
          closeModal();
          startAttackPrep(b.dataset.target, [selCity.id]);
        });
      });
    }
  });

  $root.querySelector('#btn-attack-selected')?.addEventListener('click', () => {
    SFX.click();
    const origins = attackableMap.get(selCity.id) || [];
    startAttackPrep(selCity.id, origins);
  });

  $root.querySelector('#btn-end-season')?.addEventListener('click', () => {
    SFX.click();
    handleEndSeasonClick();
  });
}

function openRosterModal() {
  const st = app.state;
  const myGenerals = getFullGenerals(st, st.playerFaction);
  const cards = myGenerals.map((g) => {
    const city = st.cities[g.cityId];
    return `
      <div class="roster-card" data-gid="${g.id}">
        <img src="${g.cardImg}" alt="${esc(g.name)}" />
        <div class="roster-card-meta">
          <div style="font-weight:800;color:var(--gold-bright)">${esc(g.name)}・${esc(g.courtesy)}</div>
          <div style="color:var(--parchment-muted)">駐防：${city ? esc(city.name) : '機動待命'}</div>
          <div>步${APTITUDE_LABELS[g.aptitude.infantry].grade} / 弓${APTITUDE_LABELS[g.aptitude.archer].grade} / 騎${APTITUDE_LABELS[g.aptitude.cavalry].grade}</div>
        </div>
      </div>
    `;
  }).join('');

  openModal({
    title: `麾下墨甲武將（${myGenerals.length} 名）`,
    bodyHtml: `<div class="roster-grid">${cards}</div><div style="margin-top:8px;font-size:11px;color:var(--parchment-muted)">點擊立繪查看完整戰法與大絕詳情</div>
      <div class="report-card" style="margin-top:10px">
        <div class="report-card-title">天下未歸降名將情報</div>
        <div class="report-item">${
          Object.values(st.generals)
            .filter((g) => g.owner !== st.playerFaction)
            .map((g) => {
              const c = st.cities[g.cityId];
              const gInfo = GENERALS[g.id];
              return `${esc(gInfo.name)}：駐於【${c ? esc(c.name) : '未知'}】（${c?.homeFaction === 'neutral' ? '破城必降' : '破城可招降'}）`;
            }).join('｜') || '天下名將皆已歸心！'
        }</div>
      </div>`,
    actions: [{ label: '關閉', className: 'btn-gold', onClick: closeModal }],
  });

  $modalBox.querySelectorAll('.roster-card').forEach((card) => {
    card.addEventListener('click', () => {
      SFX.click();
      const g = GENERALS[card.dataset.gid];
      if (!g) return;
      openModal({
        title: `${g.name}・${g.courtesy}`,
        bodyHtml: `
          <div style="text-align:center;margin-bottom:8px">
            <img src="${g.cardImg}" alt="${esc(g.name)}" style="width:180px;aspect-ratio:2/3;object-fit:cover;border-radius:10px;border:2px solid var(--gold)" />
          </div>
          <div><b>兵種適性：</b>步 ${APTITUDE_LABELS[g.aptitude.infantry].grade}｜弓 ${APTITUDE_LABELS[g.aptitude.archer].grade}｜騎 ${APTITUDE_LABELS[g.aptitude.cavalry].grade}</div>
          <div><b>內政被動：</b>${esc(`${g.passive.name}：${g.passive.desc}`)}</div>
          <div><b>自動戰法（CD ${g.autoSkill.cd}s）：</b>${esc(g.autoSkill.name)} — ${esc(g.autoSkill.desc)}</div>
          <div><b>手控大絕：</b>${esc(g.ultSkill.name)} — ${esc(g.ultSkill.desc)}</div>
          <div style="color:var(--gold-bright);margin-top:4px;font-style:italic">${esc(g.ultSkill.quote)}</div>
        `,
        actions: [
          { label: '返回名錄', onClick: openRosterModal },
          { label: '關閉', className: 'btn-gold', onClick: closeModal },
        ],
      });
    });
  });
}

function openLogsModal() {
  const st = app.state;
  const unlocked = getUnlockedSpecialUnits(st, st.playerFaction);
  const specText = unlocked.length
    ? unlocked.map((id) => UNIT_TYPES[id].name).join('、')
    : '尚未解鎖（許昌／洛陽／建業升至 Lv.3 解鎖）';
  const logs = st.log.slice(0, 14).map((l) => `• ${esc(l)}`).join('\n') || '尚無戰報紀錄。';

  openModal({
    title: '軍情戰報與規則速覽',
    bodyHtml: `
      <div><b>已解鎖特殊兵種：</b><span class="delta-green">${esc(specText)}</span></div>
      <div><b>單場出戰武將上限：</b>${getDeployLimit(st, st.playerFaction)} 名</div>
      <div style="margin-top:8px;padding:8px;border-radius:8px;background:rgba(0,0,0,0.35);font-size:12px">${logs}</div>
    `,
    actions: [
      { label: '返回主選單', onClick: () => { closeModal(); app.screen = 'title'; render(); } },
      { label: '關閉', className: 'btn-gold', onClick: closeModal },
    ],
  });
}

function runSeasonAdvanceFlow() {
  const st = app.state;
  const res = startEndSeason(st);
  saveGame();
  if (res.pendingDefense) {
    SFX.warn();
    const pd = res.pendingDefense;
    const enemyFac = FACTIONS[pd.enemyFaction];
    const targetCity = st.cities[pd.targetCityId];
    const originCity = st.cities[pd.enemyOriginCityId];
    openModal({
      title: `【敵軍來犯】${targetCity.name}告急！`,
      bodyHtml: `【${esc(enemyFac.name)}】自【${esc(originCity.name)}】發動進攻（敵軍兵力約 ${originCity.troops}）！\n請立即編組【${esc(targetCity.name)}】守軍迎戰！`,
      actions: [{
        label: '立即布陣守城',
        className: 'btn-danger',
        onClick: () => {
          closeModal();
          startDefensePrep(pd, res.aiLogs);
        },
      }],
    });
  } else if (res.gameOver) {
    presentSeasonSummary(res);
  } else {
    playSeasonInkTransition(st.season, () => presentSeasonSummary(res));
  }
}

function handleEndSeasonClick() {
  const st = app.state;
  const tr = st.treasuries[st.playerFaction];
  const doAdvance = () => runSeasonAdvanceFlow();

  if (st.ap > 0) {
    const lowGoldNote = tr.gold < 100
      ? '\n目前銅錢不足 100，無法繼續建造或徵兵，建議直接結束本季領取下季稅收。'
      : '';
    openModal({
      title: '確認強制跳過剩餘 AP？',
      bodyHtml: `本季尚餘 <span class="delta-green">${st.ap} AP</span> 尚未消耗，確定跳過並進入下季結算嗎？${lowGoldNote}`,
      actions: [
        { label: '留在目前畫面', onClick: closeModal },
        { label: '跳過並結束本季', className: 'btn-gold', onClick: () => { closeModal(); doAdvance(); } },
      ],
    });
  } else {
    doAdvance();
  }
}

function presentSeasonSummary(res) {
  saveGame();
  if (res.gameOver) {
    app.screen = 'gameover';
    render();
    return;
  }
  SFX.coin();
  const s = res.playerSummary;
  const evHtml = res.event
    ? `<div class="report-card ${res.event.good ? 'reward' : 'warn'}"><div class="report-card-title">換季事件｜${esc(res.event.name)}</div><div class="report-item">${esc(res.event.detail)}</div></div>`
    : '';
  const aiHtml = res.aiLogs?.length
    ? `<div class="report-card"><div class="report-card-title">天下勢力動向</div>${res.aiLogs.map((l) => `<div class="report-item">${esc(l)}</div>`).join('')}</div>`
    : '';

  openModal({
    title: `進入 ${getSeasonLabel(app.state.season)}`,
    bodyHtml: `
      <div class="report-stack">
        <div class="report-card">
          <div class="report-card-title">全國本季產出結算</div>
          <div class="report-stat-grid">
            <div class="report-stat-cell"><div class="report-stat-lbl">銅錢收入</div><div class="report-stat-num delta-green">+${s.gold}</div></div>
            <div class="report-stat-cell"><div class="report-stat-lbl">糧草收入</div><div class="report-stat-num delta-green">+${s.food}</div></div>
            <div class="report-stat-cell"><div class="report-stat-lbl">全國新兵</div><div class="report-stat-num delta-green">+${s.troops}</div></div>
          </div>
        </div>
        ${evHtml}
        ${aiHtml}
      </div>
    `,
    actions: [{
      label: '展開新季佈局',
      className: 'btn-gold',
      onClick: () => {
        closeModal();
        app.screen = 'map';
        render();
      },
    }],
  });
}

// ============== 3. 2.5D 等距內政城鎮畫面（含常駐強制換季按鈕） ==============

function renderDomestic() {
  const st = app.state;
  const fac = st.playerFaction;
  const tr = st.treasuries[fac];
  const city = st.cities[app.domesticCityId];
  if (!city || city.owner !== fac) {
    app.screen = 'map';
    render();
    return;
  }

  const out = computeCityOutputs(st, city);
  const dims = getCityGridDims(city.level);
  const needEndSeason = st.ap === 0 || (tr.gold < 100 && st.activeEffects.freeBuildTickets === 0);
  const hintMsg = st.ap === 0
    ? '本季 AP 已耗盡，點擊右下【結束本季】領取下季產出'
    : (tr.gold < 100 && st.activeEffects.freeBuildTickets === 0)
      ? '銅錢不足 100，可點擊【結束本季】直接跳過剩餘 AP'
      : '';

  $root.innerHTML = `
    <div class="domestic-screen">
      <div class="top-hud">
        <div class="hud-group">
          <button type="button" class="btn btn-sm" id="btn-back-map">${icon('back', 14)} 大地圖</button>
          <span class="pill pill-gold">${esc(city.name)} Lv.${city.level}（${dims.rows}×${dims.cols}）</span>
        </div>
        <div class="hud-group">
          <span class="pill pill-gold">${icon('gold', 13)} ${tr.gold}</span>
          <span class="pill">${icon('food', 13)} ${tr.food}</span>
          <span class="pill pill-ap">${icon('ap', 13)} ${st.ap}/${st.maxAp} AP</span>
          ${muteButtonHtml()}
        </div>
      </div>

      <div class="iso-canvas-wrap">
        <canvas id="iso-canvas"></canvas>
        <div class="iso-overlay-bar">
          <span class="pill">每季 錢+${out.gold} 糧+${out.food} 兵+${out.troops}</span>
          <span class="pill">兵力 ${city.troops}/${out.troopCap}｜堡 ${getCityMaxFortHp(st, city)}</span>
        </div>
        ${hintMsg ? `<div class="iso-hint-banner">${esc(hintMsg)}</div>` : ''}
      </div>

      <div class="domestic-dock">
        <button type="button" class="dock-btn" id="dock-agri"><span class="ico">${icon('agro', 18)}</span><span>農政建築</span></button>
        <button type="button" class="dock-btn" id="dock-mil"><span class="ico">${icon('mil', 18)}</span><span>軍事建築</span></button>
        <button type="button" class="dock-btn" id="dock-upgrade"><span class="ico">${icon('upgrade', 18)}</span><span>城池擴建</span></button>
        <button type="button" class="dock-btn" id="dock-troops"><span class="ico">${icon('troops', 18)}</span><span>徵兵調兵</span></button>
        <button type="button" class="dock-btn ${needEndSeason ? 'pulse-next' : ''}" id="dock-end-season"><span class="ico">${icon('next', 18)}</span><span>結束本季</span></button>
      </div>
    </div>
  `;

  bindMuteButtons($root);
  const canvas = $root.querySelector('#iso-canvas');
  app.isoRenderer = createIsoCityRenderer(canvas);
  app.isoRenderer.render(city, st.season);

  const onResize = () => {
    if (app.screen === 'domestic' && app.isoRenderer) {
      app.isoRenderer.render(st.cities[app.domesticCityId]);
    }
  };
  window.addEventListener('resize', onResize, { once: true });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = app.isoRenderer.screenToGrid(e.clientX - rect.left, e.clientY - rect.top);
    if (!hit) return;
    SFX.click();
    openTileModal(city.id, hit.r, hit.c);
  });

  $root.querySelector('#btn-back-map').addEventListener('click', () => {
    SFX.click();
    app.screen = 'map';
    render();
  });

  $root.querySelector('#dock-agri').addEventListener('click', () => {
    SFX.click();
    openQuickBuildModal(city.id, 'agro');
  });

  $root.querySelector('#dock-mil').addEventListener('click', () => {
    SFX.click();
    openQuickBuildModal(city.id, 'mil');
  });

  $root.querySelector('#dock-upgrade').addEventListener('click', () => {
    SFX.click();
    openCityUpgradeModal(city.id);
  });

  $root.querySelector('#dock-troops').addEventListener('click', () => {
    SFX.click();
    openLogisticsModal(city.id);
  });

  $root.querySelector('#dock-end-season').addEventListener('click', () => {
    SFX.click();
    handleEndSeasonClick();
  });
}

function findFirstEmptyTile(city) {
  const dims = getCityGridDims(city.level);
  for (let r = 0; r < dims.rows; r++) {
    for (let c = 0; c < dims.cols; c++) {
      if (!city.grid[`${r},${c}`]) return { r, c };
    }
  }
  return null;
}

function openQuickBuildModal(cityId, category) {
  const city = app.state.cities[cityId];
  const empty = findFirstEmptyTile(city);
  if (!empty) {
    showToast('目前城內已無空地！可點擊建築升級／拆除，或將城池擴建升階。');
    return;
  }
  openTileModal(cityId, empty.r, empty.c, category);
}

function openTileModal(cityId, r, c, filterCategory = null) {
  const st = app.state;
  const fac = st.playerFaction;
  const city = st.cities[cityId];
  const key = `${r},${c}`;
  const cell = city.grid[key];

  if (!cell) {
    const list = filterCategory
      ? BUILDING_LIST.filter((b) => b.category === filterCategory)
      : BUILDING_LIST;
    const freeTicket = st.activeEffects.freeBuildTickets > 0;
    const cardsHtml = list.map((b) => {
      const cost = freeTicket ? 0 : getBuildCost(st, fac, b.id);
      return `
        <button type="button" class="build-card" data-bid="${b.id}" style="text-align:left">
          <div style="display:flex;align-items:center;gap:6px">
            <img class="build-card-thumb" src="${b.img}" alt="${esc(b.name)}" />
            <div style="flex:1;min-width:0">
              <div class="build-card-head">
                <span>${esc(b.name)}</span>
                <span style="color:${cost === 0 ? 'var(--green)' : 'var(--gold-bright)'}">${cost} 錢</span>
              </div>
              <div class="build-card-out">Lv.1 +${b.outputs[0]} ${esc(b.unitLabel)}</div>
            </div>
          </div>
          <div class="build-card-adj">相鄰：${esc(b.adjText)}</div>
        </button>
      `;
    }).join('');

    openModal({
      title: `建造建築（地塊 ${r + 1},${c + 1}・耗 1 AP）`,
      bodyHtml: `${freeTicket ? '<div class="delta-green" style="margin-bottom:6px">【免費建築券生效】本季建造任一建築免銅錢！</div>' : ''}<div class="build-list">${cardsHtml}</div>`,
      actions: [{ label: '取消', onClick: closeModal }],
    });

    $modalBox.querySelectorAll('[data-bid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = buildBuilding(st, cityId, r, c, btn.dataset.bid);
        if (!res.ok) {
          SFX.warn();
          showToast(res.error);
          return;
        }
        SFX.build();
        saveGame();
        closeModal();
        renderDomestic();
        showToast(res.toast || `已在${city.name}建成【${BUILDINGS[btn.dataset.bid].name}】！`);
      });
    });
    return;
  }

  if (cell.type === 'hall') {
    openCityUpgradeModal(cityId);
    return;
  }

  const b = BUILDINGS[cell.type];
  const canUp = cell.level < 3;
  const nextCost = canUp ? getUpgradeBuildingCost(st, fac, cell.type, cell.level + 1) : 0;
  const refund = Math.floor((cell.invested || b.baseCost) * 0.5);

  const actions = [];
  if (canUp) {
    actions.push({
      label: `升級至 Lv.${cell.level + 1}（${nextCost} 錢・1 AP）`,
      className: 'btn-gold',
      onClick: () => {
        const res = upgradeBuilding(st, cityId, r, c);
        if (!res.ok) {
          SFX.warn();
          showToast(res.error);
          return;
        }
        SFX.upgrade();
        saveGame();
        closeModal();
        renderDomestic();
        showToast(res.toast || `【${b.name}】升至 Lv.${cell.level}！`);
      },
    });
  }
  actions.push({
    label: `拆除（0 AP・退 ${refund} 錢）`,
    className: 'btn-danger',
    onClick: () => {
      const res = demolishBuilding(st, cityId, r, c);
      if (res.ok) {
        SFX.click();
        saveGame();
        closeModal();
        renderDomestic();
        showToast(res.toast || `已拆除【${b.name}】，退還 ${refund} 銅錢（0 AP）`);
      }
    },
  });

  openModal({
    title: `${b.name}（Lv.${cell.level}）`,
    bodyHtml: `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
        <img src="${b.img}" alt="${esc(b.name)}" style="width:60px;height:60px;object-fit:contain" />
        <div>
          <div><b>目前效果：</b>+${b.outputs[cell.level - 1]} ${esc(b.unitLabel)}</div>
          <div><b>相鄰加成：</b>${esc(b.adjText)}</div>
        </div>
      </div>
      <div style="color:var(--parchment-muted)">${canUp ? `升至 Lv.${cell.level + 1} 產出提升至 +${b.outputs[cell.level]} ${esc(b.unitLabel)}，並計入城池總建築等級。` : '此建築已達最高等級 Lv.3！'}</div>
    `,
    actions,
  });
}

function openCityUpgradeModal(cityId) {
  const st = app.state;
  const fac = st.playerFaction;
  const city = st.cities[cityId];
  const spec = SPECIAL_BUILDINGS[city.id];
  const totalLv = getCityTotalBuildingLevels(city);

  if (city.level >= 3) {
    openModal({
      title: `${city.name} 已達最高階 Lv.3`,
      bodyHtml: `城內規模 4×4，並已永久啟用專屬建築：\n<b style="color:var(--gold-bright)">【${esc(spec.name)}】</b>\n${esc(spec.desc)}`,
      actions: [{ label: '確定', className: 'btn-gold', onClick: closeModal }],
    });
    return;
  }

  const nextLv = city.level + 1;
  const cfg = CITY_LEVEL_CONFIG[nextLv];
  const cost = getCityUpgradeCost(st, fac, nextLv);

  openModal({
    title: `城池擴建：${city.name} Lv.${city.level} → Lv.${nextLv}`,
    bodyHtml: `
      <div>• 城內網格擴充：<span class="delta-green">${cfg.rows}×${cfg.cols} 格</span></div>
      <div>• 基礎駐兵上限：<span class="delta-green">${cfg.baseTroopCap} 兵</span></div>
      <div>• 主堡基礎血量：<span class="delta-green">${cfg.fortHp} HP</span></div>
      <div>• 需求條件：城內總建築等級 ${totalLv} / ${cost.reqLevels}、${cost.gold} 銅錢、${cost.food} 糧草、消耗 1 AP</div>
      <div style="margin-top:8px;padding:8px;border-radius:8px;background:rgba(212,168,83,0.12);border:1px solid var(--gold-dim)">
        <b>Lv.3 專屬建築預覽【${esc(spec.name)}】：</b>\n${esc(spec.desc)}
      </div>
    `,
    actions: [
      { label: '取消', onClick: closeModal },
      {
        label: `擴建升階（${cost.gold} 錢・${cost.food} 糧・1 AP）`,
        className: 'btn-gold',
        onClick: () => {
          const res = upgradeCity(st, cityId);
          if (!res.ok) {
            SFX.warn();
            showToast(res.error);
            return;
          }
          SFX.upgrade();
          saveGame();
          closeModal();
          renderDomestic();
          if (res.modal) {
            openModal({
              title: res.modal.title,
              bodyHtml: esc(res.modal.body),
              actions: [{ label: '確定', className: 'btn-gold', onClick: closeModal }],
            });
          } else {
            showToast(`${city.name} 已擴建至 Lv.${city.level}！`);
          }
        },
      },
    ],
  });
}

function openLogisticsModal(cityId) {
  const st = app.state;
  const fac = st.playerFaction;
  const city = st.cities[cityId];
  const otherCities = getFactionCities(st, fac).filter((c) => c.id !== cityId && city.neighbors.includes(c.id));
  const myGenerals = getFullGenerals(st, fac);

  const transferHtml = otherCities.length
    ? `
      <div style="display:flex;gap:6px;align-items:center;margin-top:6px">
        <select id="logi-to" style="flex:1;padding:8px;border-radius:8px;background:#1a120d;color:#f4e7cb;border:1px solid var(--gold-dim)">
          ${otherCities.map((c) => `<option value="${c.id}">${esc(c.name)}（現有 ${c.troops}/${getCityTroopCap(c)}）</option>`).join('')}
        </select>
        <input id="logi-amt" type="number" min="50" max="${city.troops}" step="50" value="${Math.min(200, city.troops)}" style="width:86px;padding:8px;border-radius:8px;background:#1a120d;color:#f4e7cb;border:1px solid var(--gold-dim)" />
        <button type="button" class="btn btn-sm btn-gold" id="btn-do-transfer">調兵</button>
      </div>
    `
    : `<div style="font-size:12px;color:var(--parchment-muted)">尚無相鄰連通的我方城池，攻下相鄰城後即可 0 AP 跨城調兵。</div>`;

  const generalRows = myGenerals.map((g) => {
    const here = g.cityId === cityId;
    const curC = st.cities[g.cityId];
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid rgba(212,168,83,0.18)">
        <div>
          <b>${esc(g.name)}</b> <span style="font-size:11px;color:var(--parchment-muted)">(${curC ? esc(curC.name) : '待命'})</span>
          <div style="font-size:11px;color:var(--green)">${esc(`${g.passive.name}：${g.passive.desc}`)}</div>
        </div>
        <button type="button" class="btn btn-sm ${here ? '' : 'btn-gold'}" data-assign="${g.id}" ${here ? 'disabled' : ''}>
          ${here ? '已駐此城' : '調駐此城'}
        </button>
      </div>
    `;
  }).join('');

  openModal({
    title: `${city.name} 徵兵・調兵・駐將`,
    bodyHtml: `
      <div style="padding-bottom:8px;border-bottom:1px solid rgba(212,168,83,0.25)">
        <b>1. 緊急徵兵（消耗 1 AP・100 銅錢・100 糧草 → +250 兵）</b>
        <div style="margin-top:6px"><button type="button" class="btn btn-gold btn-sm" id="btn-do-recruit">立即緊急徵兵 (+250)</button></div>
      </div>
      <div style="padding:8px 0;border-bottom:1px solid rgba(212,168,83,0.25)">
        <b>2. 跨城調兵（0 AP・目前本城 ${city.troops} 兵）</b>
        ${transferHtml}
      </div>
      <div style="padding-top:8px">
        <b>3. 駐防武將指派（0 AP・內政加成全國生效）</b>
        ${generalRows}
      </div>
    `,
    actions: [{ label: '完成', className: 'btn-gold', onClick: closeModal }],
  });

  $modalBox.querySelector('#btn-do-recruit')?.addEventListener('click', () => {
    const res = emergencyRecruit(st, cityId);
    if (!res.ok) {
      SFX.warn();
      showToast(res.error);
      return;
    }
    SFX.drum();
    saveGame();
    closeModal();
    render();
    showToast(res.toast || `${city.name} 緊急徵兵完成！`);
  });

  $modalBox.querySelector('#btn-do-transfer')?.addEventListener('click', () => {
    const toId = $modalBox.querySelector('#logi-to').value;
    const amt = parseInt($modalBox.querySelector('#logi-amt').value, 10) || 0;
    const res = transferTroops(st, cityId, toId, amt);
    if (!res.ok) {
      SFX.warn();
      showToast(res.error);
      return;
    }
    SFX.click();
    saveGame();
    closeModal();
    render();
    showToast(res.toast || `已從${city.name}調兵至${st.cities[toId].name}（0 AP）`);
  });

  $modalBox.querySelectorAll('[data-assign]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = assignGeneral(st, btn.dataset.assign, cityId);
      if (res.ok) {
        SFX.click();
        saveGame();
        closeModal();
        render();
        showToast(res.toast || `已指派武將駐防${city.name}（0 AP）`);
      }
    });
  });
}

// ============== 4. 戰前編隊畫面（攻城與守城共用） ==============

function getAvailableDeployGenerals(state, faction) {
  const named = getFullGenerals(state, faction);
  const npcs = NPC_LIEUTENANT_IDS.map((id) => GENERALS[id]);
  return [...named, ...npcs];
}

function buildDefaultPlayerSquads(state, originCityId) {
  const city = state.cities[originCityId];
  const pool = getAvailableDeployGenerals(state, state.playerFaction);
  const limit = Math.min(getDeployLimit(state, state.playerFaction), pool.length);
  const maxUsable = Math.floor(city.troops / 50) * 50;
  const count = Math.max(1, Math.min(limit, Math.floor(city.troops / 100)));
  const squads = [];
  let rem = Math.min(city.troops, maxUsable || city.troops);

  for (let i = 0; i < count; i++) {
    const g = pool[i];
    const share = i === count - 1
      ? Math.max(100, rem)
      : Math.max(100, Math.floor(rem / (count - i) / 50) * 50);
    rem = Math.max(0, rem - share);
    const bestClass = g.isNpc
      ? (['infantry', 'archer', 'cavalry'][i % 3])
      : ['cavalry', 'archer', 'infantry'].sort((a, b) => g.aptitude[b] - g.aptitude[a])[0];
    squads.push({ generalId: g.id, unitType: bestClass, troops: share });
  }
  return squads;
}

function startAttackPrep(targetCityId, originOptions, skipApConfirm = false) {
  const st = app.state;
  const originCityId = originOptions[0];
  if (!originCityId) {
    showToast('沒有相鄰且兵力 >= 100 的我方城池可出兵！');
    return;
  }
  if (!skipApConfirm && st.ap > 0) {
    const targetName = st.cities[targetCityId]?.name || '敵城';
    openModal({
      title: '尚有未使用之內政 AP',
      bodyHtml: `本季尚餘 <span class="delta-green">${st.ap} AP</span> 尚未消耗。<br>攻打【${esc(targetName)}】結束後將<b>直接結束本季並進入換季</b>，確定要直接出征嗎？`,
      actions: [
        { label: '先回城內政', onClick: closeModal },
        { label: '確定直接出征', className: 'btn-danger', onClick: () => { closeModal(); startAttackPrep(targetCityId, originOptions, true); } },
      ],
    });
    return;
  }
  const targetCity = st.cities[targetCityId];
  app.prep = {
    mode: 'attack',
    targetCityId,
    originCityId,
    originOptions,
    enemyFaction: targetCity.owner,
    enemyOriginCityId: targetCityId,
    enemySquads: buildEnemyDefenderSquads(st, targetCityId),
    formation: 'wedge',
    squads: buildDefaultPlayerSquads(st, originCityId),
    pendingAiLogs: [],
  };
  applyPresetFormation(app.prep, 'wedge');
  app.screen = 'prep';
  render();
}

function startDefensePrep(pendingDefense, aiLogs) {
  const st = app.state;
  const targetCity = st.cities[pendingDefense.targetCityId];
  const enemyOrigin = st.cities[pendingDefense.enemyOriginCityId];

  const invaderTroops = Math.max(200, Math.round(enemyOrigin.troops * 0.75));
  const aiGenerals = getFactionGenerals(st, pendingDefense.enemyFaction).map((g) => g.id);
  const count = invaderTroops >= 800 ? Math.min(3, Math.max(2, aiGenerals.length)) : 2;
  const per = Math.floor(invaderTroops / count);
  const unitCycle = ['cavalry', 'infantry', 'archer'];
  const enemySquads = [];
  for (let i = 0; i < count; i++) {
    enemySquads.push({
      generalId: aiGenerals[i] || 'deputy',
      unitType: unitCycle[i % unitCycle.length],
      troops: per,
    });
  }

  if (targetCity.troops < 100) targetCity.troops = 100;

  app.prep = {
    mode: 'defense',
    targetCityId: pendingDefense.targetCityId,
    originCityId: pendingDefense.targetCityId,
    originOptions: [pendingDefense.targetCityId],
    enemyFaction: pendingDefense.enemyFaction,
    enemyOriginCityId: pendingDefense.enemyOriginCityId,
    enemySquads,
    formation: 'square',
    squads: buildDefaultPlayerSquads(st, pendingDefense.targetCityId),
    pendingAiLogs: aiLogs || [],
  };
  applyPresetFormation(app.prep, 'square');
  app.screen = 'prep';
  render();
}

function applyPresetFormation(prep, formKey) {
  prep.formation = formKey;
  prep.isCustomFormation = false;
  const preset = FORMATIONS[formKey]?.gridSlots || [
    { col: 2, row: 1 }, { col: 0, row: 0 }, { col: 0, row: 2 }, { col: 1, row: 1 },
  ];
  prep.customSlots = {};
  prep.squads.forEach((sq, idx) => {
    const sl = preset[idx % preset.length];
    prep.customSlots[sq.generalId] = { col: sl.col, row: sl.row };
  });
}

function syncPrepSlots(prep) {
  if (!prep.customSlots) {
    applyPresetFormation(prep, prep.formation || 'wedge');
    return;
  }
  const activeIds = new Set(prep.squads.map((s) => s.generalId));
  for (const gid of Object.keys(prep.customSlots)) {
    if (!activeIds.has(gid)) delete prep.customSlots[gid];
  }
  const usedKey = new Set(
    Object.values(prep.customSlots).map((sl) => `${sl.col},${sl.row}`)
  );
  const preset = FORMATIONS[prep.formation]?.gridSlots || [
    { col: 2, row: 1 }, { col: 0, row: 0 }, { col: 0, row: 2 }, { col: 1, row: 1 },
  ];
  const allCells = [
    ...preset,
    { col: 2, row: 0 }, { col: 2, row: 1 }, { col: 2, row: 2 },
    { col: 1, row: 0 }, { col: 1, row: 1 }, { col: 1, row: 2 },
    { col: 0, row: 0 }, { col: 0, row: 1 }, { col: 0, row: 2 },
  ];
  for (const sq of prep.squads) {
    if (!prep.customSlots[sq.generalId]) {
      const free = allCells.find((c) => !usedKey.has(`${c.col},${c.row}`)) || { col: 1, row: 1 };
      prep.customSlots[sq.generalId] = { col: free.col, row: free.row };
      usedKey.add(`${free.col},${free.row}`);
    }
  }
}

function openFormationModal() {
  const p = app.prep;
  if (!p) return;
  syncPrepSlots(p);
  let selectedGid = p.squads[0]?.generalId || null;

  const renderFormModal = () => {
    const rowLabels = ['上路', '中路', '下路'];
    const cellAt = (col, row) => {
      for (const sq of p.squads) {
        const sl = p.customSlots[sq.generalId];
        if (sl && sl.col === col && sl.row === row) return sq;
      }
      return null;
    };

    const gridCells = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const sq = cellAt(col, row);
        if (sq) {
          const g = GENERALS[sq.generalId];
          const ut = UNIT_TYPES[sq.unitType];
          const isSel = selectedGid === sq.generalId;
          gridCells.push(`
            <button type="button" class="form-cell occupied ${isSel ? 'selected' : ''}" data-fcol="${col}" data-frow="${row}" data-fgid="${sq.generalId}">
              <img class="form-cell-avatar" src="${g.avatarImg}" alt="${esc(g.name)}" />
              <div class="form-cell-name">${esc(g.name)}</div>
              <div class="form-cell-unit">${esc(ut.badge)}・${sq.troops}</div>
            </button>
          `);
        } else {
          gridCells.push(`
            <button type="button" class="form-cell" data-fcol="${col}" data-frow="${row}">
              <div class="form-cell-empty">${rowLabels[row]}</div>
            </button>
          `);
        }
      }
    }

    const presetBtns = Object.values(FORMATIONS).map((f) => `
      <button type="button" class="btn btn-sm ${!p.isCustomFormation && p.formation === f.id ? 'btn-gold' : ''}" data-fpreset="${f.id}">${esc(f.name)}</button>
    `).join('');

    openModal({
      title: `手動排陣（${p.isCustomFormation ? '自訂陣型' : FORMATIONS[p.formation].name}）`,
      bodyHtml: `
        <div class="form-modal-hint">點選武將後，再點擊任意空格移動或與其他武將互換位置；右側為朝向敵軍的前軍防線。</div>
        <div class="form-preset-bar">${presetBtns}</div>
        <div class="form-col-headers">
          <span>後軍（遠程）</span>
          <span>中軍（策應）</span>
          <span>前軍 → 敵陣</span>
        </div>
        <div class="form-grid">${gridCells.join('')}</div>
      `,
      actions: [{
        label: '確認陣型',
        className: 'btn-gold',
        onClick: () => {
          closeModal();
          renderPrep();
        },
      }],
    });

    $modalBox.querySelectorAll('[data-fpreset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        SFX.click();
        applyPresetFormation(p, btn.dataset.fpreset);
        renderFormModal();
      });
    });

    $modalBox.querySelectorAll('.form-cell').forEach((cell) => {
      cell.addEventListener('click', () => {
        SFX.click();
        const col = parseInt(cell.dataset.fcol, 10);
        const row = parseInt(cell.dataset.frow, 10);
        const targetGid = cell.dataset.fgid || null;

        if (!selectedGid) {
          if (targetGid) {
            selectedGid = targetGid;
            renderFormModal();
          }
          return;
        }
        if (targetGid === selectedGid) {
          selectedGid = null;
          renderFormModal();
          return;
        }
        const prevSlot = { ...p.customSlots[selectedGid] };
        if (targetGid) {
          // 互換位置
          p.customSlots[selectedGid] = { col, row };
          p.customSlots[targetGid] = prevSlot;
        } else {
          // 移動至空格
          p.customSlots[selectedGid] = { col, row };
        }
        p.isCustomFormation = true;
        selectedGid = null;
        renderFormModal();
      });
    });
  };

  renderFormModal();
}

function renderPrep() {
  const st = app.state;
  const p = app.prep;
  syncPrepSlots(p);
  const fac = st.playerFaction;
  const tr = st.treasuries[fac];
  const isAttack = p.mode === 'attack';
  const originCity = st.cities[p.originCityId];
  const targetCity = st.cities[p.targetCityId];
  const myGenerals = getAvailableDeployGenerals(st, fac);
  const cityLvSum = getCityLevelSum(st, fac);
  const deployLimit = getDeployLimit(st, fac);
  const unlockedSpecial = getUnlockedSpecialUnits(st, fac);
  const unitChoices = ['infantry', 'archer', 'cavalry', ...unlockedSpecial];

  const totalCommonUsed = p.squads.reduce((s, sq) => s + calcSquadCommonUsed(sq), 0);
  const foodCost = calcBattleFoodCost(p.squads, isAttack);
  const check = validateDeployment(st, p.originCityId, p.squads, isAttack);

  const originSelectHtml = isAttack && p.originOptions.length > 1
    ? `
      <div class="wood-card">
        <div class="wood-card-title"><span>${icon('flag', 13)} 選擇出發城池</span></div>
        <select id="prep-origin" style="width:100%;padding:8px;border-radius:8px;background:#1a120d;color:#f4e7cb;border:1px solid var(--gold-dim)">
          ${p.originOptions.map((cid) => {
            const c = st.cities[cid];
            return `<option value="${cid}" ${cid === p.originCityId ? 'selected' : ''}>${esc(c.name)}（可用兵力 ${c.troops}）</option>`;
          }).join('')}
        </select>
      </div>
    `
    : '';

  const formHtml = Object.values(FORMATIONS).map((f) => `
    <button type="button" class="form-btn ${!p.isCustomFormation && p.formation === f.id ? 'active' : ''}" data-form="${f.id}">
      <div style="font-weight:800">${esc(f.name)}</div>
      <div style="font-size:10px;opacity:0.85;margin-top:2px">${esc(f.desc)}</div>
    </button>
  `).join('');

  const selectedIds = new Set(p.squads.map((s) => s.generalId));
  const addableGenerals = myGenerals.filter((g) => !selectedIds.has(g.id));

  const squadsHtml = p.squads.map((sq, idx) => {
    const g = GENERALS[sq.generalId];
    const ut = UNIT_TYPES[sq.unitType];
    const apt = APTITUDE_LABELS[g.aptitude[ut.baseClass] ?? 0];
    const commonUsed = calcSquadCommonUsed(sq);
    const otherUsed = totalCommonUsed - commonUsed;
    const maxTroopsForThis = Math.max(100, Math.floor((originCity.troops - otherUsed) / ut.ratio / 50) * 50);

    return `
      <div class="squad-row" data-idx="${idx}">
        <div class="squad-top">
          <div style="display:flex;align-items:center;gap:8px">
            <img class="squad-avatar" src="${g.avatarImg}" alt="${esc(g.name)}" />
            <div>
              <div style="font-weight:800;color:var(--gold-bright)">${esc(g.name)}${g.isNpc ? '<span class="npc-tag">偏將・無大絕</span>' : ''} <span style="font-size:11px;color:${g.isNpc ? 'var(--parchment-muted)' : 'var(--green)'}">[${apt.grade} 適性]</span></div>
              <div style="font-size:11px;color:var(--parchment-muted)">
                ${esc(ut.name)} ${sq.troops} 人${ut.isSpecial ? `（折算 ${commonUsed} 通用兵）` : ''}
              </div>
            </div>
          </div>
          ${p.squads.length > 1 ? `<button type="button" class="btn btn-sm btn-danger" data-remove="${idx}">移除</button>` : ''}
        </div>
        <div class="unit-pills">
          ${unitChoices.map((uid) => {
            const u = UNIT_TYPES[uid];
            const gApt = APTITUDE_LABELS[g.aptitude[u.baseClass] ?? 0].grade;
            return `<button type="button" class="unit-pill ${sq.unitType === uid ? 'active' : ''}" data-uid="${uid}" data-sidx="${idx}">${u.isSpecial ? '[精]' : ''}${esc(u.name)}(${gApt})</button>`;
          }).join('')}
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <input type="range" min="100" max="${Math.max(100, maxTroopsForThis)}" step="50" value="${Math.min(sq.troops, Math.max(100, maxTroopsForThis))}" data-slider="${idx}" style="flex:1;accent-color:#d4a853" />
          <span style="font-size:12px;font-weight:800;min-width:58px;text-align:right">${sq.troops} 人</span>
        </div>
      </div>
    `;
  }).join('');

  $root.innerHTML = `
    <div class="prep-screen">
      <div class="top-hud">
        <div class="hud-group">
          ${isAttack ? `<button type="button" class="btn btn-sm" id="btn-cancel-prep">${icon('back', 14)} 返回</button>` : `<span class="pill" style="color:var(--red)">${icon('shield', 13)} 緊急守城戰</span>`}
          <span class="pill pill-gold">${isAttack ? `攻打【${esc(targetCity.name)}】` : `死守【${esc(targetCity.name)}】`}</span>
        </div>
        <div class="hud-group">
          <span class="pill">${icon('food', 13)} 國庫 ${tr.food}</span>
          ${muteButtonHtml()}
        </div>
      </div>

      <div class="wood-card">
        <div class="wood-card-title">
          <span>${icon('city', 13)} 敵情偵察：${esc(FACTIONS[p.enemyFaction].name)}</span>
          <span class="pill">敵軍 ${p.enemySquads.reduce((s, e) => s + e.troops, 0)} 兵</span>
        </div>
        <div style="font-size:12px;color:var(--parchment-muted)">
          敵方陣容：${p.enemySquads.map((e) => `${GENERALS[e.generalId].name}(${UNIT_TYPES[e.unitType].name} ${e.troops})`).join('、')}
        </div>
      </div>

      ${originSelectHtml}

      <div class="wood-card">
        <div class="wood-card-title">
          <span>${icon('flag', 13)} 選擇軍陣${p.isCustomFormation ? '（目前：自訂陣型）' : ''}</span>
          <button type="button" class="btn btn-sm btn-gold" id="btn-manual-formation">手動佈陣</button>
        </div>
        <div class="formation-row">${formHtml}</div>
      </div>

      <div class="wood-card">
        <div class="wood-card-title">
          <span>${icon('sword', 13)} 我方出戰編隊（${p.squads.length}/${deployLimit} 名｜城池總等級 ${cityLvSum}）</span>
          <span class="pill ${totalCommonUsed > originCity.troops ? 'delta-red' : 'pill-gold'}">兵力 ${totalCommonUsed}/${originCity.troops}</span>
        </div>
        ${squadsHtml}
        ${p.squads.length < deployLimit && addableGenerals.length > 0
          ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">` +
            addableGenerals.map((g) => `<button type="button" class="btn btn-sm" data-add-gen="${g.id}">＋ 加入 ${esc(g.name)}</button>`).join('') +
            `</div>`
          : ''}
      </div>

      <div class="wood-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div style="font-size:12px">
          <div>${isAttack ? '出征軍糧消耗（開戰扣除）' : '守城軍糧消耗（戰後扣除）'}：<b class="${isAttack && tr.food < foodCost ? 'delta-red' : 'delta-green'}">${foodCost} 糧草</b></div>
          ${!check.ok ? `<div class="delta-red">${esc(check.error)}</div>` : `<div style="color:var(--parchment-muted)">兵力與糧草皆已就緒，點擊擊鼓開戰！</div>`}
        </div>
        <button type="button" class="btn btn-gold" id="btn-launch-battle" ${check.ok ? '' : 'disabled'}>${icon('sword', 15)} 擊鼓開戰</button>
      </div>
    </div>
  `;

  bindMuteButtons($root);

  $root.querySelector('#btn-cancel-prep')?.addEventListener('click', () => {
    SFX.click();
    app.prep = null;
    app.screen = 'map';
    render();
  });

  $root.querySelector('#prep-origin')?.addEventListener('change', (e) => {
    p.originCityId = e.target.value;
    p.squads = buildDefaultPlayerSquads(st, p.originCityId);
    applyPresetFormation(p, p.formation);
    renderPrep();
  });

  $root.querySelector('#btn-manual-formation')?.addEventListener('click', () => {
    SFX.click();
    openFormationModal();
  });

  $root.querySelectorAll('[data-form]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.click();
      applyPresetFormation(p, btn.dataset.form);
      renderPrep();
    });
  });

  $root.querySelectorAll('[data-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.click();
      const idx = parseInt(btn.dataset.sidx, 10);
      const uid = btn.dataset.uid;
      p.squads[idx].unitType = uid;
      const ut = UNIT_TYPES[uid];
      const otherUsed = p.squads.reduce((s, sq, i) => i === idx ? s : s + calcSquadCommonUsed(sq), 0);
      const maxT = Math.max(100, Math.floor((originCity.troops - otherUsed) / ut.ratio / 50) * 50);
      if (p.squads[idx].troops > maxT) p.squads[idx].troops = maxT;
      renderPrep();
    });
  });

  $root.querySelectorAll('[data-slider]').forEach((sl) => {
    sl.addEventListener('input', () => {
      const idx = parseInt(sl.dataset.slider, 10);
      p.squads[idx].troops = parseInt(sl.value, 10);
      renderPrep();
    });
  });

  $root.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.click();
      p.squads.splice(parseInt(btn.dataset.remove, 10), 1);
      renderPrep();
    });
  });

  $root.querySelectorAll('[data-add-gen]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.click();
      const gid = btn.dataset.addGen;
      const g = GENERALS[gid];
      const bestClass = ['cavalry', 'archer', 'infantry'].sort((a, b) => g.aptitude[b] - g.aptitude[a])[0];
      const remCommon = originCity.troops - totalCommonUsed;
      const take = Math.max(100, Math.min(200, Math.floor(remCommon / 50) * 50));
      p.squads.push({ generalId: gid, unitType: bestClass, troops: take });
      renderPrep();
    });
  });

  $root.querySelector('#btn-launch-battle')?.addEventListener('click', () => {
    const v = validateDeployment(st, p.originCityId, p.squads, isAttack);
    if (!v.ok) {
      SFX.warn();
      showToast(v.error);
      return;
    }
    SFX.drum();
    if (isAttack) st.treasuries[fac].food -= v.foodCost;
    const context = {
      mode: p.mode,
      originCityId: p.originCityId,
      targetCityId: p.targetCityId,
      enemyFaction: p.enemyFaction,
      enemyOriginCityId: p.enemyOriginCityId,
      playerSquads: p.squads.map((s) => ({ ...s, slot: p.customSlots?.[s.generalId] ? { ...p.customSlots[s.generalId] } : null })),
      enemySquads: p.enemySquads.map((s) => ({ ...s })),
      playerFormation: p.formation,
      enemyFormation: isAttack ? 'square' : 'wedge',
      foodCost: v.foodCost,
      pendingAiLogs: p.pendingAiLogs,
    };
    const engine = createBattleEngine(st, context);
    app.battle = { engine, renderer: null, rafId: null, lastTs: 0, context, cutinTimer: null };
    app.screen = 'battle';
    render();
  });
}

// ============== 5. 2.5D 即時攻城戰畫面 ==============

function renderBattle() {
  const b = app.battle;
  const eng = b.engine;
  const targetCity = app.state.cities[b.context.targetCityId];
  const playerUnits = eng.getPlayerUnits();

  const namedPlayerUnits = playerUnits.filter((u) => !u.isNpc && GENERALS[u.generalId]?.ultSkill);
  const ultBtnsHtml = namedPlayerUnits.map((u) => {
    const g = GENERALS[u.generalId];
    return `
      <button type="button" class="ult-btn" data-ult="${u.generalId}">
        <img src="${g.avatarImg}" alt="${esc(g.name)}" />
        <span style="font-size:11px;font-weight:800">${esc(g.name)}</span>
        <span style="font-size:10px;color:var(--gold-bright)">${esc(g.ultSkill.name)}</span>
      </button>
    `;
  }).join('');

  $root.innerHTML = `
    <div class="battle-screen">
      <div class="battle-hud-bar">
        <div class="fort-hp-box">
          <div class="fort-hp-head">
            <span>${eng.isPlayerAttacker ? '我方大營' : '敵方大營'}</span>
            <span id="hud-att-fort">${Math.round(eng.forts.attacker.hp)}</span>
          </div>
          <div class="fort-hp-track"><div class="fort-hp-fill att" id="hud-att-bar" style="width:100%"></div></div>
        </div>
        <div class="battle-timer-badge">
          <div class="battle-timer-label">軍糧時限</div>
          <div class="battle-timer-val" id="hud-timer">${eng.timeLeft.toFixed(1)}s</div>
        </div>
        <div class="fort-hp-box">
          <div class="fort-hp-head">
            <span>${esc(targetCity.name)}</span>
            <span id="hud-def-fort">${Math.round(eng.forts.defender.hp)}</span>
          </div>
          <div class="fort-hp-track"><div class="fort-hp-fill def" id="hud-def-bar" style="width:100%"></div></div>
        </div>
        <div class="hud-group" style="flex-wrap:nowrap">
          <button type="button" class="btn btn-sm" id="btn-speed">${eng.speed}x</button>
          ${muteButtonHtml()}
        </div>
      </div>

      <div class="battle-canvas-wrap">
        <canvas id="battle-canvas"></canvas>
      </div>

      <div class="battle-bottom">
        <div class="gauge-wrap">
          <div class="gauge-fill" id="gauge-fill" style="width:${eng.gauge}%"></div>
          <div class="gauge-text" id="gauge-text">軍令氣條 ${Math.floor(eng.gauge)}%（滿 100% 點擊武將發動大絕）</div>
        </div>
        <div class="ult-bar" id="ult-bar">${ultBtnsHtml}</div>
      </div>
    </div>
  `;

  bindMuteButtons($root);

  const canvas = $root.querySelector('#battle-canvas');
  b.renderer = createBattleRenderer(canvas);

  const $attFort = $root.querySelector('#hud-att-fort');
  const $attBar = $root.querySelector('#hud-att-bar');
  const $defFort = $root.querySelector('#hud-def-fort');
  const $defBar = $root.querySelector('#hud-def-bar');
  const $timer = $root.querySelector('#hud-timer');
  const $gaugeFill = $root.querySelector('#gauge-fill');
  const $gaugeText = $root.querySelector('#gauge-text');
  const $speedBtn = $root.querySelector('#btn-speed');

  $speedBtn.addEventListener('click', () => {
    SFX.click();
    eng.speed = eng.speed === 1 ? 2 : 1;
    $speedBtn.textContent = `${eng.speed}x`;
  });

  $root.querySelectorAll('[data-ult]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gid = btn.dataset.ult;
      const res = eng.castUltimate(gid);
      if (!res) {
        if (eng.gauge < 100) showToast('軍令氣條尚未集滿 100%！');
        return;
      }
      SFX.ult();
      showCutin(res.general);
    });
  });

  const stepFrame = (ts) => {
    if (app.screen !== 'battle' || !app.battle) return;
    if (!b.lastTs) b.lastTs = ts;
    const dt = Math.min(0.05, (ts - b.lastTs) / 1000);
    b.lastTs = ts;

    eng.tick(dt);

    let played = 0;
    while (eng.sfxQueue.length > 0 && played < 2) {
      const s = eng.sfxQueue.shift();
      if (SFX[s]) SFX[s]();
      played++;
    }
    eng.sfxQueue.length = 0;

    b.renderer.render(eng);

    const attHp = Math.max(0, Math.round(eng.forts.attacker.hp));
    const defHp = Math.max(0, Math.round(eng.forts.defender.hp));
    $attFort.textContent = `${attHp}`;
    $attBar.style.width = `${Math.max(0, Math.min(100, (attHp / eng.forts.attacker.maxHp) * 100))}%`;
    $defFort.textContent = `${defHp}`;
    $defBar.style.width = `${Math.max(0, Math.min(100, (defHp / eng.forts.defender.maxHp) * 100))}%`;
    $timer.textContent = `${Math.max(0, eng.timeLeft).toFixed(1)}s`;
    const gPct = Math.floor(eng.gauge);
    $gaugeFill.style.width = `${Math.min(100, eng.gauge)}%`;
    $gaugeText.textContent = gPct >= 100 ? '軍令已滿 100%！立即點擊武將發動大絕' : `軍令氣條 ${gPct}%`;

    $root.querySelectorAll('[data-ult]').forEach((btn) => {
      const u = eng.units.find((x) => x.isPlayer && x.generalId === btn.dataset.ult);
      btn.classList.toggle('dead', !u || !u.alive);
      btn.classList.toggle('ready', Boolean(u && u.alive && eng.gauge >= 100));
    });

    if (eng.finished) {
      stopBattleLoop();
      finishBattle(b.context, eng.getOutcome());
      return;
    }

    b.rafId = requestAnimationFrame(stepFrame);
  };

  b.rafId = requestAnimationFrame(stepFrame);
}

function finishBattle(context, outcome) {
  const st = app.state;
  const report = resolveBattleResult(st, context, outcome);
  saveGame();

  if (report.playerWon) SFX.victory();
  else SFX.defeat();

  const lossLines = [];
  const rewardLines = [];
  const statusLines = [];
  for (const line of report.lines) {
    if (line.includes('耗糧') || line.includes('戰損')) lossLines.push(line);
    else if (line.includes('掠奪') || line.includes('禮包') || line.includes('招賢') || line.includes('招降')) rewardLines.push(line);
    else statusLines.push(line);
  }
  const sectionsHtml = [
    lossLines.length
      ? `<div class="report-card ${report.playerWon ? '' : 'warn'}"><div class="report-card-title">軍糧與兵力戰損</div>${lossLines.map((l) => `<div class="report-item">${esc(l)}</div>`).join('')}</div>`
      : '',
    rewardLines.length
      ? `<div class="report-card reward"><div class="report-card-title">戰利品與招賢獎勵</div>${rewardLines.map((l) => `<div class="report-item">${esc(l)}</div>`).join('')}</div>`
      : '',
    statusLines.length
      ? `<div class="report-card"><div class="report-card-title">駐防與戰局變動</div>${statusLines.map((l) => `<div class="report-item">${esc(l)}</div>`).join('')}</div>`
      : '',
  ].filter(Boolean).join('');

  openModal({
    title: report.title,
    bodyHtml: `<div class="report-stack">${sectionsHtml}</div>`,
    actions: [{
      label: context.mode === 'defense' ? '完成守城並進入下一季' : '班師回朝並換季',
      className: 'btn-gold',
      onClick: () => {
        closeModal();
        app.battle = null;
        app.prep = null;
        if (st.gameOver) {
          app.screen = 'gameover';
          render();
          return;
        }
        if (context.mode === 'defense') {
          const adv = finalizeSeasonAdvance(st, context.pendingAiLogs || []);
          if (adv.gameOver) presentSeasonSummary(adv);
          else playSeasonInkTransition(st.season, () => presentSeasonSummary(adv));
        } else {
          app.screen = 'map';
          render();
          runSeasonAdvanceFlow();
        }
      },
    }],
  });
}

// ============== 6. 結局結算畫面 ==============

function renderGameOver() {
  const st = app.state;
  const go = st.gameOver;
  Platform.gameplayStop();

  const rankRows = go.ranking.map((r, i) => `
    <div style="display:flex;justify-content:space-between;padding:6px 8px;border-radius:8px;background:${r.faction === st.playerFaction ? 'rgba(212,168,83,0.18)' : 'rgba(0,0,0,0.28)'};margin-bottom:5px">
      <span><b>#${i + 1} ${esc(r.name)}</b></span>
      <span>${r.cities} 城｜${r.totalTroops} 兵｜${r.gold} 錢</span>
    </div>
  `).join('');

  $root.innerHTML = `
    <div class="title-screen">
      <div class="top-hud">
        <span class="pill pill-gold">${go.victory ? '霸業達成' : '歷史定格'}</span>
        <div class="hud-group">${muteButtonHtml()}</div>
      </div>

      <div class="title-hero">
        <div class="title-badge">${go.victory ? 'VICTORY' : 'DEFEAT'}</div>
        <h1 class="title-h1">${go.victory ? '一統三國・天下歸心' : '霸業未竟・捲土重來'}</h1>
        <p class="title-sub">${esc(go.reason)}</p>
      </div>

      <div class="wood-card">
        <div class="wood-card-title"><span>${icon('crown', 14)} 天下勢力排名</span></div>
        ${rankRows}
      </div>

      <div class="wood-card">
        <div class="wood-card-title"><span>${icon('scroll', 14)} 本局戰績統計</span></div>
        <div style="font-size:13px;line-height:1.7">
          <div>• 歷經季數：第 ${st.season} / ${MAX_SEASONS} 季</div>
          <div>• 勝場／敗場：${st.stats.battlesWon} 勝 ${st.stats.battlesLost} 敗</div>
          <div>• 攻克城池數：${st.stats.citiesCaptured} 座</div>
          <div>• 招降名將數：${st.stats.generalsRecruited} 名</div>
          <div>• 累計總收入：${st.stats.totalGoldEarned} 銅錢</div>
        </div>
      </div>

      <div class="action-row">
        <button type="button" class="btn btn-gold" id="btn-play-again">開啟全新一局</button>
      </div>
    </div>
  `;

  bindMuteButtons($root);
  $root.querySelector('#btn-play-again').addEventListener('click', () => {
    SFX.click();
    app.state = null;
    app.screen = 'title';
    render();
  });
}

// ============== 啟動初始化 ==============

async function boot() {
  await Platform.init();
  render();
}

boot();

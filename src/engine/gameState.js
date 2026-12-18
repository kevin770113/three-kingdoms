/**
 * 《墨甲三國》v3.1 核心戰略狀態機（無時限精神時光屋＋四季天時＋傷兵／維持費／遣散／武將育成／多線守城佇列／動態二選一事件）
 */
import {
  SEASON_NAMES, SEASON_EFFECTS, FACTIONS, CITY_LEVEL_CONFIG,
  CITIES, GENERALS, UNIT_TYPES, BUILDINGS, SPECIAL_BUILDINGS,
  DYNAMIC_EVENTS, NPC_LIEUTENANT_IDS, GENERAL_MAX_LEVEL, GENERAL_XP_CURVE,
  isNpcGeneralId,
  getGeneralMeta,
  APTITUDE_LABELS,
  RANK_TIERS,
  SPECIAL_BUILDING_COST,
  BRANCH_TALENTS,
  FREE_MODE_MODIFIERS,
  FREE_MODE_FACTION_PALETTES,
  ITEMS,
  ITEM_LIST,
  MARKET_MANUAL_REFRESH_COST,
  MARKET_MANUAL_REFRESH_COST_2ND,
  MARKET_SECRET_VAULT_COST,
  COALITION_ELITE_GENERALS,
  CITY_TERRAIN_TILES,
  REGIONAL_GARRISON_BIAS,
} from '../config/data.js';
import { getLang, tData, tPair } from '../config/i18n.js';

function locCity(c) {
  return c ? tData('cities', c.id, 'name', c.name) : '';
}
export function getActiveFactions(state) {
  if (Array.isArray(state?.activeFactions) && state.activeFactions.length) {
    return state.activeFactions;
  }
  return ['wei', 'shu', 'wu'];
}

export function getFactionMeta(state, fac) {
  if (state?.factionMeta && state.factionMeta[fac]) return state.factionMeta[fac];
  return FACTIONS[fac] || FACTIONS.neutral;
}

export function getFactionName(state, fac) {
  const fm = state?.factionMeta?.[fac];
  if (fm) {
    if (getLang() === 'en') return fm.enName || fm.name;
    return fm.name;
  }
  return tData('factions', fac, 'name', FACTIONS[fac]?.name || fac);
}

function locFac(fac, state = null) {
  return getFactionName(state, fac);
}
function locGen(gid) {
  return tData('generals', gid, 'name', GENERALS[gid]?.name || gid);
}
function locBldg(bid) {
  return tData('buildings', bid, 'name', BUILDINGS[bid]?.name || bid);
}
function locSpec(cid) {
  return tData('specials', cid, 'name', SPECIAL_BUILDINGS[cid]?.name || '');
}

export function getSeasonIdx(season) {
  return (season - 1) % 4;
}

export function getSeasonEffect(season) {
  return SEASON_EFFECTS[getSeasonIdx(season)] || SEASON_EFFECTS[0];
}

export function getSeasonLabel(season) {
  const year = Math.floor((season - 1) / 4) + 1;
  const sIdx = getSeasonIdx(season);
  const eff = SEASON_EFFECTS[sIdx];
  if (getLang() === 'en') {
    const sName = tData('seasons', sIdx, 'name', SEASON_NAMES[sIdx]);
    const sRole = tData('seasons', sIdx, 'role', eff.role);
    return `Yr.${year} ${sName} (${sRole})`;
  }
  return `初平${year}年・${SEASON_NAMES[sIdx]}（${eff.role}）`;
}

function createEmptyGrid(level) {
  const { rows, cols } = CITY_LEVEL_CONFIG[level];
  const grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => null));
  grid[0][0] = { type: 'hall', level };
  return grid;
}

function expandGrid(oldGrid, newLevel) {
  const { rows, cols } = CITY_LEVEL_CONFIG[newLevel];
  const grid = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (oldGrid[r] && oldGrid[r][c] ? { ...oldGrid[r][c] } : null))
  );
  grid[0][0] = { type: 'hall', level: newLevel };
  return grid;
}

export function buildCityTerrainTiles(cityId, level = 1) {
  const def = CITY_TERRAIN_TILES[cityId];
  if (!def) return [];
  const tiles = [
    {
      r: def.lv1[0], c: def.lv1[1], stage: 1,
      name: def.name, nameEn: def.nameEn, sprite: def.sprite,
      match: def.match, bonus: def.bonus,
    },
  ];
  if (level >= 2 && Array.isArray(def.lv2)) {
    tiles.push({
      r: def.lv2[0], c: def.lv2[1], stage: 2,
      name: def.name, nameEn: def.nameEn, sprite: def.sprite,
      match: def.match, bonus: def.bonus,
    });
  }
  return tiles;
}

export function getTerrainTileAt(city, r, c) {
  if (!city) return null;
  const tiles = Array.isArray(city.terrainTiles)
    ? city.terrainTiles
    : buildCityTerrainTiles(city.id, city.level || 1);
  return tiles.find((t) => t.r === r && t.c === c) || null;
}

export function getTerrainBonusForCell(city, r, c, bType) {
  if (!bType || bType === 'hall' || bType === 'special') return 0;
  const tile = getTerrainTileAt(city, r, c);
  if (!tile) return 0;
  if (tile.match === 'ALL' || (Array.isArray(tile.match) && tile.match.includes(bType))) {
    return tile.bonus || 0;
  }
  return 0;
}

export function isCityScouted(state, cityId) {
  const city = state?.cities?.[cityId];
  if (!city) return false;
  if (city.owner === state.playerFaction || city.isFinalCoalition) return true;
  return (city.scoutedUntilSeason || 0) >= (state.season || 1);
}

export function canScoutCity(state, cityId) {
  const city = state?.cities?.[cityId];
  if (!city || city.owner === state.playerFaction || city.isFinalCoalition) return false;
  if (isCityScouted(state, cityId)) return false;
  return (city.neighbors || []).some((nid) => state.cities?.[nid]?.owner === state.playerFaction);
}

export function scoutCity(state, cityId) {
  const city = state?.cities?.[cityId];
  if (!canScoutCity(state, cityId)) {
    return { ok: false, error: tPair('此城目前無須或無法派遣斥候偵查。', 'This city cannot be scouted right now.') };
  }
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];
  const cost = 50;
  if ((tr?.gold || 0) < cost) {
    return { ok: false, error: tPair(`銅錢不足（斥候偵查需 ${cost} 銅錢，目前 ${tr?.gold || 0}）。`, `Not enough Gold (need ${cost}, have ${tr?.gold || 0}).`) };
  }
  tr.gold -= cost;
  city.scoutedUntilSeason = (state.season || 1) + 1;
  const cName = locCity(city);
  const msg = tPair(
    `斥候潛入【${cName}】探明守軍虛實（-50 銅錢，情報有效 2 季）`,
    `Scouts infiltrated ${cName} (-50 Gold, intel valid for 2 seasons)`
  );
  state.logs.unshift(`${getSeasonLabel(state.season)}：${msg}`);
  if (state.logs.length > 36) state.logs.length = 36;
  return { ok: true, toast: msg };
}

export function getCityIncomingTroops(state, cityId) {
  if (!Array.isArray(state?.inTransitTroops)) return 0;
  return state.inTransitTroops
    .filter((t) => t.toCityId === cityId)
    .reduce((sum, t) => sum + (t.amount || 0), 0);
}

export function getCityDeployableTroops(city) {
  const cap = getCityTroopCap(city);
  const total = city?.troops || 0;
  const deployable = Math.min(total, cap);
  const overflow = Math.max(0, total - cap);
  return { deployable, overflow, cap };
}


function computeCityDistances(startCityId) {
  const dist = { [startCityId]: 0 };
  const q = [startCityId];
  const byId = Object.fromEntries(CITIES.map((c) => [c.id, c]));
  while (q.length) {
    const cur = q.shift();
    for (const nb of (byId[cur]?.neighbors || [])) {
      if (dist[nb] === undefined) {
        dist[nb] = dist[cur] + 1;
        q.push(nb);
      }
    }
  }
  return dist;
}

function shuffleArr(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function assignFreeModeAiCities(playerStartId, modifiers) {
  const byId = Object.fromEntries(CITIES.map((c) => [c.id, c]));
  const dist = computeCityDistances(playerStartId);
  const allOthers = CITIES.map((c) => c.id).filter((id) => id !== playerStartId);
  const safeOthers = allOthers.filter((id) => (dist[id] ?? 99) >= 2);
  const preferPool = (!modifiers.besieged && safeOthers.length >= 3) ? safeOthers : allOthers;

  if (!modifiers.lone_city) {
    const picks = shuffleArr(preferPool).slice(0, 3);
    return picks.map((id) => [id]);
  }

  // M3 孤城崛起：3 AI 各 2 座城（優先主城與玩家距離 >= 2 且第 2 城相鄰）
  for (let attempt = 0; attempt < 250; attempt++) {
    const used = new Set([playerStartId]);
    const pool = shuffleArr(attempt < 180 ? preferPool : allOthers);
    const result = [];
    let ok = true;
    for (let i = 0; i < 3; i++) {
      const c1 = pool.find((id) => !used.has(id));
      if (!c1) { ok = false; break; }
      used.add(c1);
      const adj = shuffleArr((byId[c1]?.neighbors || []).filter((nb) => !used.has(nb)));
      const c2 = adj[0] || shuffleArr(allOthers.filter((id) => !used.has(id)))[0];
      if (!c2) { ok = false; break; }
      used.add(c2);
      result.push([c1, c2]);
    }
    if (ok && result.length === 3) return result;
  }
  const fallback = shuffleArr(allOthers);
  return [[fallback[0], fallback[1]], [fallback[2], fallback[3]], [fallback[4], fallback[5]]];
}

export function createNewGame(playerFaction = 'wei', options = {}) {
  const isFree = !!options.freeMode;
  const modifiers = isFree ? {
    shuffle: !!options.modifiers?.shuffle,
    besieged: !!options.modifiers?.besieged,
    lone_city: !!options.modifiers?.lone_city,
    tactics: !!options.modifiers?.tactics,
  } : { shuffle: false, besieged: false, lone_city: false, tactics: false };

  const cities = {};
  for (const c of CITIES) {
    cities[c.id] = {
      id: c.id,
      name: c.name,
      owner: isFree ? 'neutral' : c.initialOwner,
      homeFaction: c.homeFaction,
      tier: c.tier,
      level: 1,
      troops: c.initTroops,
      wounded: 0,
      fortHp: c.initFortHp,
      grid: createEmptyGrid(1),
      neighbors: [...c.neighbors],
      seaLinks: c.seaLinks ? [...c.seaLinks] : [],
      x: c.x,
      y: c.y,
      discoverGeneral: c.discoverGeneral,
      futureGeneral: c.futureGeneral || null,
      mvpFirstCaptureBonus: c.mvpFirstCaptureBonus,
      firstCaptured: false,
      terrainTalent: c.terrainTalent || null,
      terrainTiles: buildCityTerrainTiles(c.id, 1),
      scoutedUntilSeason: 0,
      unpacified: false,
      blitzYieldBlocked: false,
      recruitedThisSeason: false,
      ap: 3,
      maxAp: 3,
    };
  }

  const generals = {};
  for (const g of Object.values(GENERALS)) {
    let owner = 'neutral';
    let cityId = null;
    if (!isFree) {
      if (g.id === 'caocao') { owner = 'wei'; cityId = 'xuchang'; }
      else if (g.id === 'liubei') { owner = 'shu'; cityId = 'chengdu'; }
      else if (g.id === 'sunquan') { owner = 'wu'; cityId = 'jianye'; }
      else if (g.id === 'zhaoyun') { owner = 'neutral'; cityId = 'changan'; }
      else if (g.id === 'lubu') { owner = 'neutral'; cityId = 'luoyang'; }
      else if (g.id === 'huangyueying') { owner = 'neutral'; cityId = 'xiangyang'; }
      else if (g.id === 'xiahoudun') { owner = 'neutral'; cityId = 'ye'; }
      else if (g.id === 'zhangliao') { owner = 'neutral'; cityId = 'guandu'; }
      else if (g.id === 'guanyu') { owner = 'neutral'; cityId = 'hanzhong'; }
      else if (g.id === 'zhugeliang') { owner = 'neutral'; cityId = 'zitong'; }
      else if (g.id === 'zhouyu') { owner = 'neutral'; cityId = 'chibi'; }
      else if (g.id === 'sunshangxiang') { owner = 'neutral'; cityId = 'kuaiji'; }
    }
    generals[g.id] = {
      id: g.id,
      owner,
      cityId,
      level: 1,
      xp: 0,
      defeatedThisSeason: false,
      branchTalent: null,
      equippedItemId: null,
      inTransitTo: null,
      arriveSeason: 0,
    };
  }

  let actualPlayerFaction = playerFaction;
  let capId = FACTIONS[playerFaction]?.capitalId || 'xuchang';
  let activeFactions = ['wei', 'shu', 'wu'];
  let factionMeta = null;
  let treasuries = {
    wei: { gold: 300, food: 300 },
    shu: { gold: 300, food: 300 },
    wu: { gold: 300, food: 300 },
    neutral: { gold: 9999, food: 9999 },
  };

  if (isFree) {
    actualPlayerFaction = 'player';
    activeFactions = ['player', 'ai1', 'ai2', 'ai3'];
    const validPicked = [...new Set((options.startingGenerals || []).filter((gid) => GENERALS[gid]))].slice(0, 3);
    if (validPicked.length === 0) validPicked.push('caocao');

    const allCityIds = CITIES.map((c) => c.id);
    capId = (!modifiers.shuffle && options.startCityId && cities[options.startCityId])
      ? options.startCityId
      : allCityIds[Math.floor(Math.random() * allCityIds.length)];

    // 玩家起手城
    const pCity = cities[capId];
    pCity.owner = 'player';
    pCity.level = 1;
    pCity.troops = modifiers.lone_city ? 300 : 600;
    pCity.fortHp = CITY_LEVEL_CONFIG[1].fortHp;
    pCity.discoverGeneral = null;
    for (const gid of validPicked) {
      generals[gid].owner = 'player';
      generals[gid].cityId = capId;
    }

    // 剩餘武將隨機抽出 3 位 AI 君主 + 各 2 名部將（共 9 位）
    const remainingGens = shuffleArr(Object.keys(GENERALS).filter((gid) => !validPicked.includes(gid)));
    const aiCityPairs = assignFreeModeAiCities(capId, modifiers);
    const aiKeys = ['ai1', 'ai2', 'ai3'];

    const leadGen = GENERALS[validPicked[0]];
    const leadEn = tData('generals', leadGen.id, 'name', leadGen.name);
    factionMeta = {
      player: {
        ...FREE_MODE_FACTION_PALETTES.player,
        monarchId: leadGen.id,
        capitalId: capId,
        name: `${leadGen.name}軍`,
        enName: `${leadEn}'s Army`,
        backyard: [],
      },
      neutral: { ...FACTIONS.neutral },
    };

    for (let i = 0; i < 3; i++) {
      const aKey = aiKeys[i];
      const aiCities = aiCityPairs[i];
      const aiCap = aiCities[0];
      const monarchId = remainingGens.shift() || null;
      const sub1 = remainingGens.shift() || null;
      const sub2 = remainingGens.shift() || null;
      const mMeta = monarchId ? GENERALS[monarchId] : null;
      const mEn = mMeta ? tData('generals', mMeta.id, 'name', mMeta.name) : `Warlord ${i + 1}`;

      factionMeta[aKey] = {
        ...FREE_MODE_FACTION_PALETTES[aKey],
        monarchId,
        capitalId: aiCap,
        name: mMeta ? `${mMeta.name}軍` : `群雄${i + 1}軍`,
        enName: mMeta ? `${mEn}'s Army` : `Warlord ${i + 1}`,
        backyard: [],
      };

      for (const cid of aiCities) {
        const cObj = cities[cid];
        cObj.owner = aKey;
        cObj.discoverGeneral = null;
        if (modifiers.lone_city) {
          cObj.level = 2;
          cObj.grid = expandGrid(createEmptyGrid(1), 2);
          cObj.terrainTiles = buildCityTerrainTiles(cObj.id, 2);
          cObj.grid[0][1] = { type: 'farm', level: 1 };
          cObj.grid[1][0] = { type: 'barracks', level: 1 };
          cObj.grid[1][1] = { type: 'market', level: 1 };
          cObj.troops = 900;
          cObj.fortHp = CITY_LEVEL_CONFIG[2].fortHp;
        } else {
          cObj.level = 1;
          cObj.troops = 600;
          cObj.fortHp = CITY_LEVEL_CONFIG[1].fortHp;
        }
      }

      if (monarchId) { generals[monarchId].owner = aKey; generals[monarchId].cityId = aiCap; }
      if (sub1) { generals[sub1].owner = aKey; generals[sub1].cityId = aiCap; }
      if (sub2) { generals[sub2].owner = aKey; generals[sub2].cityId = aiCities[1] || aiCap; }
    }

    // 剩餘 1–2 名在野武將隨機分配到中立城池
    const neutralCityIds = shuffleArr(allCityIds.filter((id) => cities[id].owner === 'neutral'));
    for (const cid of neutralCityIds) {
      cities[cid].discoverGeneral = null;
      if (modifiers.shuffle) {
        cities[cid].troops = Math.max(350, Math.round(cities[cid].troops * (0.85 + Math.random() * 0.3)));
      }
    }
    remainingGens.forEach((gid, idx) => {
      const targetCid = neutralCityIds[idx % Math.max(1, neutralCityIds.length)] || null;
      generals[gid].owner = 'neutral';
      generals[gid].cityId = targetCid;
      if (targetCid) cities[targetCid].discoverGeneral = gid;
    });

    treasuries = {
      player: { gold: 300, food: 300 },
      ai1: { gold: modifiers.lone_city ? 500 : 300, food: modifiers.lone_city ? 500 : 300 },
      ai2: { gold: modifiers.lone_city ? 500 : 300, food: modifiers.lone_city ? 500 : 300 },
      ai3: { gold: modifiers.lone_city ? 500 : 300, food: modifiers.lone_city ? 500 : 300 },
      neutral: { gold: 9999, food: 9999 },
    };
  }

  const state = {
    version: '3.6',
    inTransitTroops: [],
    playerFaction: actualPlayerFaction,
    activeFactions,
    factionMeta,
    freeMode: isFree,
    freeModeModifiers: modifiers,
    season: 1,
    rankTier: 0,
    orders: 3,
    delegationPolicy: 'internal',
    maxOrders: 3,
    selectedCityId: capId,
    cities,
    generals,
    treasuries,
    warehouse: [],
    market: {
      shelf: [],
      manualRefreshedThisSeason: false,
      manualRefreshCountThisSeason: 0,
      secretVaultUsedThisSeason: false,
      hasNewStock: false,
      lastRefreshSeason: 0,
      unrollPlayedSeason: 0,
    },
    finalCoalitionTriggered: false,
    luoyangBossDropped: false,
    pendingBranchChoices: [],
    usedEvents: [],
    pendingEvent: null,
    pendingDefenses: [],
    starving: false,
    activeEffects: {
      foodYieldBonus: 0,
      goldYieldBonus: 0,
      cavBuffSeasons: 0,
      arcBuffSeasons: 0,
      freeBuildTickets: 0,
      nextBattleGaugeStart: 0,
      nextAtkRationsBuff: false,
    },
    stats: {
      battlesWon: 0,
      battlesLost: 0,
      citiesCaptured: 0,
      maxCityProsperity: 0,
    },
    logs: [],
    gameOver: false,
    winnerFaction: null,
  };

  const facLabelZh = factionMeta ? factionMeta[actualPlayerFaction].name : FACTIONS[actualPlayerFaction].name;
  const facLabelEn = getFactionName(state, actualPlayerFaction);
  state.logs.push(
    isFree
      ? tPair(
          `初平1年・春：自由模式開啟！以【${facLabelZh}】起兵【${cities[capId].name}】，群雄逐鹿中原！`,
          `Yr.1 Spring: Free Mode begun! [${facLabelEn}] rises from [${locCity(cities[capId])}]!`
        )
      : tPair(
          `初平1年・春：以【${facLabelZh}】開啟無時限一統天下霸業！首 3 季為開局休養保護期。`,
          `Yr.1 Spring: Campaign begun as [${facLabelEn}]! First 3 seasons are opening truce.`
        )
  );
  refreshMarketShelf(state, false);
  return state;
}

export function getFactionCities(state, faction) {
  return Object.values(state.cities).filter((c) => c.owner === faction);
}

export function getFactionGenerals(state, faction) {
  return Object.values(state.generals).filter((g) => g.owner === faction);
}

export function getAvailableFactionGenerals(state, faction) {
  return Object.values(state.generals).filter((g) => g.owner === faction && !g.defeatedThisSeason && !g.inTransitTo);
}

export function getGeneralLevelBonus(genState) {
  const rawLv = Number(genState?.level);
  const lv = Number.isFinite(rawLv) && rawLv >= 1 ? Math.min(GENERAL_MAX_LEVEL, Math.floor(rawLv)) : 1;
  const pct = Math.round((lv - 1) * 4) / 100;
  return {
    level: lv,
    statMult: Math.round(100 + (lv - 1) * 4) / 100,
    atkBonus: pct,
    autoEvo: lv >= 6,
    skillEvo: lv >= 6,
    ultEvo: lv >= 9,
    branchTalent: genState?.branchTalent || null,
  };
}

export function getGeneralEquippedItem(state, generalId) {
  const gs = state?.generals?.[generalId];
  if (!gs || !gs.equippedItemId || !Array.isArray(state?.warehouse)) return null;
  const entry = state.warehouse.find((w) => w.uid === gs.equippedItemId);
  return entry ? (ITEMS[entry.itemId] || null) : null;
}

export function hasPlayerEquippedItem(state, itemId) {
  if (!state || !Array.isArray(state.warehouse)) return false;
  const fac = state.playerFaction;
  return state.warehouse.some((w) => w.itemId === itemId && w.equippedBy && state.generals?.[w.equippedBy]?.owner === fac);
}

export function grantGeneralXp(state, generalId, amount) {
  const gs = state.generals[generalId];
  if (!gs || !amount) return null;
  const sealMult = (gs.owner === state.playerFaction && hasPlayerEquippedItem(state, 't7_seal')) ? 1.30 : 1.0;
  gs.xp = (gs.xp || 0) + Math.round(amount * sealMult);
  let leveledUp = false;
  let reachedBranch = false;
  while (gs.level < GENERAL_MAX_LEVEL && gs.xp >= GENERAL_XP_CURVE[gs.level + 1]) {
    gs.level += 1;
    leveledUp = true;
  }
  if (gs.owner === state.playerFaction && gs.level >= 3 && !gs.branchTalent) {
    if (!Array.isArray(state.pendingBranchChoices)) state.pendingBranchChoices = [];
    if (!state.pendingBranchChoices.includes(generalId)) {
      state.pendingBranchChoices.push(generalId);
      reachedBranch = true;
    }
  }
  return leveledUp ? { generalId, level: gs.level, name: GENERALS[generalId]?.name || generalId, reachedBranch } : null;
}

export function chooseGeneralBranchTalent(state, generalId, talentId) {
  const gs = state?.generals?.[generalId];
  const gm = GENERALS[generalId];
  if (!gs || !gm || gs.owner !== state.playerFaction) return { ok: false, error: tPair('無效的武將。', 'Invalid general.') };
  const role = gm.role || 'warrior';
  const pool = BRANCH_TALENTS[role] || BRANCH_TALENTS.warrior;
  const picked = pool.find((x) => x.id === talentId);
  if (!picked) return { ok: false, error: tPair('無效的天賦選項。', 'Invalid talent choice.') };
  gs.branchTalent = picked.id;
  if (Array.isArray(state.pendingBranchChoices)) {
    state.pendingBranchChoices = state.pendingBranchChoices.filter((id) => id !== generalId);
  }
  return {
    ok: true,
    talent: picked,
    toast: tPair(
      `${locGen(generalId)}習得 Lv.3 天賦【${picked.name}】！`,
      `${locGen(generalId)} learned Lv.3 Talent [${tData('talents', picked.id, 'name', picked.name)}]!`
    ),
  };
}

export function sanitizeGenerals(state) {
  if (!state || !state.generals || !state.cities) return state;
  if (!Array.isArray(state.pendingDefenses)) state.pendingDefenses = [];
  if (!Array.isArray(state.activeFactions) || !state.activeFactions.length) state.activeFactions = ['wei', 'shu', 'wu'];
  if (!state.freeModeModifiers) state.freeModeModifiers = { shuffle: false, besieged: false, lone_city: false, tactics: false };
  if (typeof state.freeModeModifiers.tactics !== 'boolean') state.freeModeModifiers.tactics = false;
  if (!Array.isArray(state.inTransitTroops)) state.inTransitTroops = [];
  if (!Array.isArray(state.warehouse)) state.warehouse = [];
  if (!state.market) state.market = { shelf: [], manualRefreshedThisSeason: false, hasNewStock: false, lastRefreshSeason: 0 };
  if (!Array.isArray(state.pendingBranchChoices)) state.pendingBranchChoices = [];
  if (state.activeEffects && typeof state.activeEffects.nextAtkRationsBuff !== 'boolean') {
    state.activeEffects.nextAtkRationsBuff = false;
  }
  if (typeof state.starving !== 'boolean') state.starving = false;
  if (typeof state.rankTier !== 'number') {
    const cnt = getFactionCities(state, state.playerFaction).length;
    let rt = 0;
    for (const r of RANK_TIERS) if (cnt >= r.minCities) rt = r.tier;
    state.rankTier = rt;
  }
  const rMeta = RANK_TIERS[state.rankTier] || RANK_TIERS[0];
  if (typeof state.maxOrders !== 'number') state.maxOrders = rMeta.maxOrders;
  if (typeof state.orders !== 'number') state.orders = state.maxOrders;
  for (const c of Object.values(state.cities)) {
    if (typeof c.wounded !== 'number') c.wounded = 0;
    if (typeof c.unpacified !== 'boolean') c.unpacified = false;
    if (typeof c.blitzYieldBlocked !== 'boolean') c.blitzYieldBlocked = false;
    if (typeof c.recruitedThisSeason !== 'boolean') c.recruitedThisSeason = false;
    if (typeof c.ap !== 'number') c.ap = 3;
    if (typeof c.maxAp !== 'number') c.maxAp = 3;
    if (!c.terrainTalent) {
      const def = CITIES.find((x) => x.id === c.id);
      if (def) c.terrainTalent = def.terrainTalent || null;
    }
    if (typeof c.scoutedUntilSeason !== 'number') c.scoutedUntilSeason = 0;
    c.terrainTiles = buildCityTerrainTiles(c.id, c.level || 1);
  }
  for (const g of Object.values(state.generals)) {
    if (typeof g.level !== 'number') g.level = 1;
    if (typeof g.xp !== 'number') g.xp = 0;
    if (typeof g.defeatedThisSeason !== 'boolean') g.defeatedThisSeason = false;
    if (g.branchTalent === undefined) g.branchTalent = null;
    if (g.equippedItemId === undefined) g.equippedItemId = null;
    if (g.inTransitTo === undefined) g.inTransitTo = null;
    if (typeof g.arriveSeason !== 'number') g.arriveSeason = 0;
    if (g.inTransitTo && (!state.cities[g.inTransitTo] || state.cities[g.inTransitTo].owner !== g.owner)) {
      g.inTransitTo = null;
      g.arriveSeason = 0;
    }
    if (g.owner === state.playerFaction && g.level >= 3 && !g.branchTalent && !state.pendingBranchChoices.includes(g.id)) {
      state.pendingBranchChoices.push(g.id);
    }
    if (g.owner === 'neutral') continue;
    const ownerCities = getFactionCities(state, g.owner);
    if (ownerCities.length === 0) {
      g.owner = state.playerFaction;
      const pCities = getFactionCities(state, state.playerFaction);
      g.cityId = pCities[0]?.id || null;
      continue;
    }
    const curCity = g.cityId ? state.cities[g.cityId] : null;
    if (!curCity || curCity.owner !== g.owner) {
      g.cityId = ownerCities[0].id;
    }
  }
  return state;
}

export function hasGeneral(state, faction, generalId) {
  return state.generals[generalId]?.owner === faction;
}

export function hasSpecialBuildingBuilt(city) {
  if (!city || !Array.isArray(city.grid)) return false;
  for (const row of city.grid) {
    for (const cell of row) {
      if (cell && cell.type === 'special') return true;
    }
  }
  return false;
}

export function hasLv3City(state, faction, cityId) {
  const c = state.cities[cityId];
  return Boolean(c && c.owner === faction && c.level >= 3 && hasSpecialBuildingBuilt(c));
}

export function getCityGridDims(level) {
  return CITY_LEVEL_CONFIG[level];
}

export function getCityTotalBuildingLevels(city) {
  let sum = 0;
  for (let r = 0; r < city.grid.length; r++) {
    for (let c = 0; c < city.grid[r].length; c++) {
      const cell = city.grid[r][c];
      if (cell && cell.type !== 'hall') sum += cell.level;
    }
  }
  return sum;
}

export function getCityTroopCap(city) {
  let cap = CITY_LEVEL_CONFIG[city.level].baseTroopCap;
  for (let r = 0; r < city.grid.length; r++) {
    for (let c = 0; c < city.grid[r].length; c++) {
      const cell = city.grid[r][c];
      if (cell && cell.type === 'house') {
        const tBonus = getTerrainBonusForCell(city, r, c, 'house');
        cap += Math.round(BUILDINGS.house.outputs[cell.level - 1] * (1 + tBonus));
      }
    }
  }
  if (city.owner === 'neutral') {
    const cMeta = CITIES.find((x) => x.id === city.id);
    if (cMeta?.initTroops) cap = Math.max(cap, cMeta.initTroops);
  }
  return cap;
}

export function getCityMaxFortHp(state, city) {
  const base = city.owner === 'neutral'
    ? (CITIES.find((x) => x.id === city.id)?.initFortHp || 1000)
    : CITY_LEVEL_CONFIG[city.level].fortHp;
  let bonusPct = 0;
  for (let r = 0; r < city.grid.length; r++) {
    for (let c = 0; c < city.grid[r].length; c++) {
      const cell = city.grid[r][c];
      if (cell && cell.type === 'beacon') {
        const tBonus = getTerrainBonusForCell(city, r, c, 'beacon');
        bonusPct += Math.round(BUILDINGS.beacon.outputs[cell.level - 1] * (1 + tBonus));
      }
    }
  }
  if (city.owner !== 'neutral' && hasLv3City(state, city.owner, 'hanzhong')) {
    bonusPct += 35;
  }
  if (city.tempFortHpBonusPct) bonusPct += city.tempFortHpBonusPct;
  return Math.round(base * (1 + bonusPct / 100));
}

function getAdjacentCells(grid, r, c) {
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const out = [];
  for (const [dr, dc] of dirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (grid[nr] && grid[nr][nc]) out.push(grid[nr][nc]);
  }
  return out;
}

export function isSynergyPair(tA, tB) {
  if (!tA || !tB) return false;
  const pair = (a, b) => (tA === a && tB === b) || (tA === b && tB === a);
  return pair('farm', 'waterwheel')
    || pair('market', 'house')
    || pair('barracks', 'forge')
    || pair('barracks', 'house')
    || pair('granary', 'farm')
    || pair('beacon', 'barracks');
}

export function getCityAdjacencyPairs(city) {
  const pairs = [];
  if (!city?.grid) return pairs;
  const rows = city.grid.length;
  for (let r = 0; r < rows; r++) {
    const cols = city.grid[r].length;
    for (let c = 0; c < cols; c++) {
      const a = city.grid[r][c];
      if (!a) continue;
      if (c + 1 < cols && city.grid[r][c + 1] && isSynergyPair(a.type, city.grid[r][c + 1].type)) {
        pairs.push({ r1: r, c1: c, r2: r, c2: c + 1, typeA: a.type, typeB: city.grid[r][c + 1].type });
      }
      if (r + 1 < rows && city.grid[r + 1]?.[c] && isSynergyPair(a.type, city.grid[r + 1][c].type)) {
        pairs.push({ r1: r, c1: c, r2: r + 1, c2: c, typeA: a.type, typeB: city.grid[r + 1][c].type });
      }
    }
  }
  return pairs;
}

export function getCellOutputBreakdown(state, city, r, c) {
  const cell = city?.grid?.[r]?.[c];
  if (!cell) return null;
  const b = BUILDINGS[cell.type];
  if (!b) return null;
  const val = b.outputs[Math.min(cell.level - 1, b.outputs.length - 1)] || 0;
  const adj = getAdjacentCells(city.grid, r, c);
  const fac = city.owner;
  const hasLiuBei = fac !== 'neutral' && hasGeneral(state, fac, 'liubei');
  const adjGlobalMult = 1 + (fac !== 'neutral' && hasLv3City(state, fac, 'changan') ? 0.15 : 0);
  const tRate = getTerrainBonusForCell(city, r, c, cell.type);
  const tTile = getTerrainTileAt(city, r, c);
  const tMeta = {
    terrainPct: Math.round(tRate * 100),
    terrainName: tTile ? (getLang() === 'en' ? tTile.nameEn : tTile.name) : '',
  };

  if (cell.type === 'farm') {
    const cnt = adj.filter((x) => x.type === 'waterwheel').length;
    const bonus = Math.round(val * cnt * 0.25 * (hasLiuBei ? 1.2 : 1.0) * adjGlobalMult);
    const terrainBonus = Math.round((val + bonus) * tRate);
    return { base: val, adjBonus: bonus, terrainBonus, ...tMeta, unit: tPair('糧', 'F'), adjCount: cnt };
  }
  if (cell.type === 'market') {
    const cnt = adj.filter((x) => x.type === 'house').length;
    const bonus = Math.round(val * cnt * 0.25 * (hasLiuBei ? 1.2 : 1.0) * adjGlobalMult);
    const terrainBonus = Math.round((val + bonus) * tRate);
    return { base: val, adjBonus: bonus, terrainBonus, ...tMeta, unit: tPair('錢', 'G'), adjCount: cnt };
  }
  if (cell.type === 'house') {
    const baseG = b.goldBonus || 40;
    const terrainBonus = Math.round(baseG * tRate);
    return { base: baseG, adjBonus: 0, terrainBonus, ...tMeta, unit: tPair('錢', 'G'), adjCount: 0 };
  }
  if (cell.type === 'barracks') {
    const cnt = adj.filter((x) => x.type === 'forge' || x.type === 'house').length;
    const bonus = Math.round(val * cnt * 0.20 * adjGlobalMult);
    const terrainBonus = Math.round((val + bonus) * tRate);
    return { base: val, adjBonus: bonus, terrainBonus, ...tMeta, unit: tPair('兵', 'Tr'), adjCount: cnt };
  }
  if (cell.type === 'granary') {
    const cnt = adj.filter((x) => x.type === 'farm').length;
    const bonusFood = Math.round(cnt * 40 * adjGlobalMult);
    const terrainBonus = Math.round(bonusFood * tRate);
    return { base: val, adjBonus: bonusFood, terrainBonus, ...tMeta, unit: tPair('秒軍糧', 's Grain'), extraUnit: tPair('糧', 'F'), adjCount: cnt };
  }
  if (cell.type === 'beacon') {
    const cnt = adj.filter((x) => x.type === 'barracks').length;
    const bonusDef = Math.round(cnt * 8 * adjGlobalMult);
    const terrainBonus = Math.round(val * tRate);
    return { base: val, adjBonus: bonusDef, terrainBonus, ...tMeta, unit: tPair('%城防', '% Fort'), extraUnit: tPair('%守軍防', '% DEF'), adjCount: cnt };
  }
  if (cell.type === 'forge') {
    const terrainBonus = Math.round(val * tRate);
    return { base: val, adjBonus: 0, terrainBonus, ...tMeta, unit: tPair('%攻', '% ATK'), adjCount: 0 };
  }
  if (cell.type === 'waterwheel') {
    const terrainBonus = Math.round(val * tRate);
    return { base: val, adjBonus: 0, terrainBonus, ...tMeta, unit: tPair('糧', 'F'), adjCount: 0 };
  }
  return { base: val, adjBonus: 0, terrainBonus: 0, ...tMeta, unit: '', adjCount: 0 };
}

export function previewBuildDelta(state, city, r, c, buildingId) {
  if (!city?.grid?.[r] || city.grid[r][c]) return null;
  const before = computeCityOutputs(state, city);
  const beforePairs = getCityAdjacencyPairs(city).length;
  city.grid[r][c] = { type: buildingId, level: 1 };
  const after = computeCityOutputs(state, city);
  const afterPairs = getCityAdjacencyPairs(city).length;
  city.grid[r][c] = null;
  return {
    gold: after.gold - before.gold,
    food: after.food - before.food,
    troops: after.troops - before.troops,
    atkBonusPct: after.atkBonusPct - before.atkBonusPct,
    grainBonusSec: after.grainBonusSec - before.grainBonusSec,
    defDefBonusPct: after.defDefBonusPct - before.defDefBonusPct,
    newLinks: Math.max(0, afterPairs - beforePairs),
  };
}

export function getCityStationedGenerals(state, cityId) {
  const city = state.cities[cityId];
  if (!city) return [];
  return Object.values(state.generals).filter((g) => g.owner === city.owner && g.cityId === cityId && !g.inTransitTo);
}

export function computeCityOutputs(state, city) {
  const fac = city.owner;
  const seasonEff = getSeasonEffect(state.season);
  const hasLiuBei = fac !== 'neutral' && hasGeneral(state, fac, 'liubei');
  const hasSunQuan = fac !== 'neutral' && hasGeneral(state, fac, 'sunquan');
  const hasChengdu3 = fac !== 'neutral' && hasLv3City(state, fac, 'chengdu');
  const hasZitong3 = fac !== 'neutral' && hasLv3City(state, fac, 'zitong');
  // v3.6：地形加成僅針對該特殊地塊上建築單獨生效

  // 太守駐守專精加成
  const stationed = getCityStationedGenerals(state, city.id);
  let govFarmBonus = 0;
  let govMarketBonus = 0;
  let govBarracksBonus = 0;
  let govAllBonus = 0;
  let hasZhuGeLiangStationed = false;
  for (const gs of stationed) {
    const meta = GENERALS[gs.id];
    if (!meta) continue;
    if (gs.id === 'liubei') govFarmBonus += 0.15;
    else if (gs.id === 'sunquan') govMarketBonus += 0.15;
    else if (gs.id === 'caocao' || gs.id === 'zhaoyun') govBarracksBonus += 0.12;
    else if (gs.id === 'xiahoudun') govBarracksBonus += 0.20;
    else if (gs.id === 'zhugeliang') hasZhuGeLiangStationed = true;
    else if (gs.id === 'huangyueying') govAllBonus += 0.10;
    if (gs.branchTalent === 'grand_minister') govAllBonus += 0.25;
    const eqItem = getGeneralEquippedItem(state, gs.id);
    if (eqItem?.effect?.governYieldBonus) govAllBonus += eqItem.effect.governYieldBonus;
  }
  const adjGlobalMult = hasZhuGeLiangStationed ? 1.5 : 1.0;

  let gold = 40;
  let food = 40;
  let troops = 40;
  let atkBonusPct = 0;
  let armorPiercePct = 0;
  let hasForge = false;
  let grainBonusSec = 0;
  let defDefBonusPct = 0;
  let defGaugeBonus = 0;
  let atkStartGaugeBonus = 0;
  let defFortArrowBonusPct = 0;
  let atkOpeningDrSec = 0;
  let atkOpeningDrPct = 0;

  for (let r = 0; r < city.grid.length; r++) {
    for (let c = 0; c < city.grid[r].length; c++) {
      const cell = city.grid[r][c];
      if (!cell || cell.type === 'hall' || cell.type === 'special') continue;
      const b = BUILDINGS[cell.type];
      if (!b) continue;
      const val = b.outputs[cell.level - 1];
      const adj = getAdjacentCells(city.grid, r, c);
      const tMult = 1 + getTerrainBonusForCell(city, r, c, cell.type);

      if (cell.type === 'farm') {
        const waterwheels = adj.filter((x) => x.type === 'waterwheel').length;
        const adjStep = 0.25 * (hasLiuBei ? 1.2 : 1.0) * adjGlobalMult;
        food += Math.round(val * (1 + waterwheels * adjStep) * tMult);
      } else if (cell.type === 'waterwheel') {
        food += Math.round(val * tMult);
      } else if (cell.type === 'market') {
        const houses = adj.filter((x) => x.type === 'house').length;
        const adjStep = 0.25 * (hasLiuBei ? 1.2 : 1.0) * adjGlobalMult;
        let mGold = val * (1 + houses * adjStep) * tMult;
        if (hasSunQuan) mGold *= 1.25;
        gold += Math.round(mGold);
      } else if (cell.type === 'house') {
        gold += Math.round((b.goldBonus || 40) * tMult);
      } else if (cell.type === 'barracks') {
        const helpers = adj.filter((x) => x.type === 'forge' || x.type === 'house').length;
        troops += Math.round(val * (1 + helpers * 0.20 * adjGlobalMult) * tMult);
      } else if (cell.type === 'forge') {
        hasForge = true;
        atkBonusPct += Math.round(val * tMult);
        const apVal = b.armorPierce?.[cell.level - 1] || 0;
        armorPiercePct += Math.round(apVal * tMult);
      } else if (cell.type === 'granary') {
        grainBonusSec += val;
        const farms = adj.filter((x) => x.type === 'farm').length;
        food += Math.round(farms * 40 * adjGlobalMult * tMult);
      } else if (cell.type === 'beacon') {
        defGaugeBonus += 10;
        defFortArrowBonusPct = Math.max(defFortArrowBonusPct, b.defFortArrowBonus || 25);
        const sgVal = b.atkStartGauge?.[cell.level - 1] || 0;
        atkStartGaugeBonus += Math.round(sgVal * tMult);
        const bars = adj.filter((x) => x.type === 'barracks').length;
        if (bars > 0) {
          defDefBonusPct += Math.round(bars * 8 * adjGlobalMult);
          const drSec = b.openingDrSec?.[cell.level - 1] || 8;
          atkOpeningDrSec = Math.max(atkOpeningDrSec, drSec);
          atkOpeningDrPct = Math.max(atkOpeningDrPct, b.openingDrPct || 15);
        }
      }
    }
  }

  // 全國、太守與季節倍率
  const allMult = 1 + govAllBonus;
  let foodMult = seasonEff.farmMult * allMult * (1 + govFarmBonus);
  let goldMult = seasonEff.taxMult * allMult * (1 + govMarketBonus);
  let troopsMult = seasonEff.barracksMult * allMult * (1 + govBarracksBonus);

  if (hasChengdu3) foodMult *= 1.30;
  if (hasZitong3) goldMult *= 1.25;
  if (fac === state.playerFaction) {
    foodMult *= (1 + (state.activeEffects.foodYieldBonus || 0));
    goldMult *= (1 + (state.activeEffects.goldYieldBonus || 0));
    if (hasPlayerEquippedItem(state, 't7_seal')) goldMult *= 1.15;
  } else if (fac !== 'neutral' && state.freeModeModifiers?.besieged) {
    troopsMult *= 1.20;
  }

  gold = Math.max(0, Math.round(gold * goldMult));
  food = Math.max(0, Math.round(food * foodMult));
  troops = Math.max(0, Math.round(troops * troopsMult));

  return {
    gold,
    food,
    troops,
    atkBonusPct: Math.min(25, atkBonusPct),
    armorPiercePct: Math.min(20, armorPiercePct),
    hasForge,
    grainBonusSec: Math.min(6, grainBonusSec),
    defDefBonusPct,
    defGaugeBonus,
    atkStartGaugeBonus,
    defFortArrowBonusPct,
    atkOpeningDrSec,
    atkOpeningDrPct,
  };
}

export function computeFactionTotalUpkeep(state, faction) {
  const cities = getFactionCities(state, faction);
  let totalTroops = 0;
  for (const c of cities) totalTroops += (c.troops || 0) + (c.wounded || 0);
  const inTransit = (state.inTransitTroops || [])
    .filter((t) => t.faction === faction)
    .reduce((sum, t) => sum + (t.amount || 0), 0);
  totalTroops += inTransit;
  const taxable = Math.max(0, totalTroops - 500);
  return { totalTroops, inTransitTroops: inTransit, upkeepFood: Math.round((taxable * 6) / 100) };
}

export function getCostDiscount(state, faction) {
  const seasonMult = getSeasonEffect(state.season).buildCostMult;
  const hyyMult = hasGeneral(state, faction, 'huangyueying') ? 0.80 : 1.0;
  return seasonMult * hyyMult;
}

export function getBuildCost(state, faction, buildingId) {
  if (buildingId === 'special') {
    return Math.round(SPECIAL_BUILDING_COST * getCostDiscount(state, faction));
  }
  if (faction === state.playerFaction && state.activeEffects.freeBuildTickets > 0) {
    return 0;
  }
  return Math.round(BUILDINGS[buildingId].baseCost * getCostDiscount(state, faction));
}

export function getUpgradeBuildingCost(state, faction, buildingId, nextLevel) {
  const mult = nextLevel === 2 ? 1.5 : 2.5;
  return Math.round(BUILDINGS[buildingId].baseCost * mult * getCostDiscount(state, faction));
}

export function getCityUpgradeCost(state, faction, nextLevel) {
  const cfg = CITY_LEVEL_CONFIG[nextLevel];
  const d = getCostDiscount(state, faction);
  return {
    gold: Math.round(cfg.goldCost * d),
    food: Math.round(cfg.foodCost * d),
    reqLevels: cfg.upgradeReqLevels,
  };
}

export function buildBuilding(state, cityId, r, c, buildingId) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  const cName = locCity(city);
  if (!city || city.owner !== fac) return { ok: false, error: tPair('無法於非我方城池建造。', 'Cannot build in a city you do not own.') };
  if ((city.ap ?? 0) <= 0) return { ok: false, error: tPair(`${cName}本季內政 AP 已用盡，請換季或切換其他城池。`, `${cName} has no City AP left this season.`) };
  if (!city.grid[r] || city.grid[r][c] !== null) return { ok: false, error: tPair('此地塊已有建築。', 'This tile is already occupied.') };

  if (buildingId === 'special') {
    if (city.level < 3) return { ok: false, error: tPair('須先將城池升至 Lv.3 才可建造名城專屬奇觀。', 'Upgrade city to Lv.3 first to unlock its Unique Wonder.') };
    if (!SPECIAL_BUILDINGS[city.id]) return { ok: false, error: tPair('此城無專屬奇觀。', 'This city has no Unique Wonder.') };
    if (hasSpecialBuildingBuilt(city)) return { ok: false, error: tPair('此城已建成名城專屬奇觀（每城限建 1 座）。', 'Unique Wonder already built here (limit 1 per city).') };
    const cost = getBuildCost(state, fac, 'special');
    const tr = state.treasuries[fac];
    if (tr.gold < cost) return { ok: false, error: tPair(`銅錢不足（需要 ${cost}，目前 ${tr.gold}）。`, `Not enough Gold (need ${cost}, have ${tr.gold}).`) };
    tr.gold -= cost;
    city.grid[r][c] = { type: 'special', level: 1, specialId: city.id };
    city.ap -= 1;
    const sName = locSpec(city.id);
    return {
      ok: true,
      isSpecial: true,
      toast: tPair(`於${cName}落成名城專屬奇觀「${sName}」(-${cost} 銅錢)`, `Built Unique Wonder "${sName}" in ${cName} (-${cost} Gold)`),
    };
  }

  const tr = state.treasuries[fac];
  const usedTicket = state.activeEffects.freeBuildTickets > 0;
  const cost = getBuildCost(state, fac, buildingId);
  if (tr.gold < cost) return { ok: false, error: tPair(`銅錢不足（需要 ${cost}，目前 ${tr.gold}）。`, `Not enough Gold (need ${cost}, have ${tr.gold}).`) };

  tr.gold -= cost;
  if (usedTicket) state.activeEffects.freeBuildTickets -= 1;
  city.grid[r][c] = { type: buildingId, level: 1 };
  city.ap -= 1;
  const bName = locBldg(buildingId);
  return {
    ok: true,
    toast: tPair(
      `於${cName}建造「${bName}」${usedTicket ? '（使用免費券）' : `(-${cost} 銅錢)`}`,
      `Built ${bName} in ${cName} ${usedTicket ? '(Free Ticket)' : `(-${cost} Gold)`}`
    ),
  };
}

export function upgradeBuilding(state, cityId, r, c) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  const cName = locCity(city);
  if (!city || city.owner !== fac) return { ok: false, error: tPair('無法於非我方城池升級。', 'Cannot upgrade in a non-owned city.') };
  if ((city.ap ?? 0) <= 0) return { ok: false, error: tPair(`${cName}本季內政 AP 已用盡。`, `${cName} has no City AP left.`) };
  const cell = city.grid[r]?.[c];
  if (!cell || cell.type === 'hall') return { ok: false, error: tPair('無法升級此地塊。', 'Cannot upgrade this tile.') };
  if (cell.type === 'special') return { ok: false, error: tPair('名城專屬奇觀已達最高效能，無須升級。', 'Unique Wonders are already at maximum effect.') };
  if (cell.level >= city.level) return { ok: false, error: tPair(`建築等級不可超過城池等級（目前 Lv.${city.level}），請先擴建城池！`, `Building level cannot exceed City Lv.${city.level}. Upgrade the city first!`) };
  if (cell.level >= 3) return { ok: false, error: tPair('已達最高等級 Lv.3。', 'Already at max Lv.3.') };

  const nextLv = cell.level + 1;
  const cost = getUpgradeBuildingCost(state, fac, cell.type, nextLv);
  const tr = state.treasuries[fac];
  if (tr.gold < cost) return { ok: false, error: tPair(`銅錢不足（升級需 ${cost}，目前 ${tr.gold}）。`, `Not enough Gold (need ${cost}, have ${tr.gold}).`) };

  tr.gold -= cost;
  cell.level = nextLv;
  city.ap -= 1;
  return {
    ok: true,
    toast: tPair(`${locBldg(cell.type)}升至 Lv.${nextLv}（-${cost} 銅錢）`, `${locBldg(cell.type)} upgraded to Lv.${nextLv} (-${cost} Gold)`),
  };
}

export function demolishBuilding(state, cityId, r, c) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  if (!city || city.owner !== fac) return { ok: false, error: tPair('無法拆除。', 'Cannot demolish.') };
  const cell = city.grid[r]?.[c];
  if (!cell || cell.type === 'hall') return { ok: false, error: tPair('無法拆除主府。', 'Cannot demolish the Main Hall.') };

  if (cell.type === 'special') {
    const refund = Math.round(SPECIAL_BUILDING_COST * 0.5);
    city.grid[r][c] = null;
    state.treasuries[fac].gold += refund;
    const sName = locSpec(city.id);
    return {
      ok: true,
      toast: tPair(`拆除名城奇觀「${sName}」（0 AP，退還 +${refund} 銅錢）`, `Demolished "${sName}" (0 AP, +${refund} Gold refunded)`),
    };
  }

  const b = BUILDINGS[cell.type];
  let totalSpent = b.baseCost;
  if (cell.level >= 2) totalSpent += Math.round(b.baseCost * 1.5);
  if (cell.level >= 3) totalSpent += Math.round(b.baseCost * 2.5);
  const refund = Math.round(totalSpent * 0.5);
  city.grid[r][c] = null;
  state.treasuries[fac].gold += refund;
  return {
    ok: true,
    toast: tPair(`拆除${locBldg(cell.type)}（0 AP，退還 +${refund} 銅錢）`, `Demolished ${locBldg(cell.type)} (0 AP, +${refund} Gold)`),
  };
}

export function upgradeCity(state, cityId) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  const cName = locCity(city);
  if (!city || city.owner !== fac) return { ok: false, error: tPair('非我方城池。', 'Not your city.') };
  if ((city.ap ?? 0) <= 0) return { ok: false, error: tPair(`${cName}本季內政 AP 已用盡。`, `${cName} has no City AP left.`) };
  if (city.level >= 3) return { ok: false, error: tPair('此城已達 Lv.3 核心名城。', 'City is already at max Lv.3.') };

  const nextLv = city.level + 1;
  const req = getCityUpgradeCost(state, fac, nextLv);
  const curSum = getCityTotalBuildingLevels(city);
  if (curSum < req.reqLevels) {
    return { ok: false, error: tPair(`擴建至 Lv.${nextLv} 需本城建築總等級 >= ${req.reqLevels}（目前 ${curSum}）。`, `Need total building levels >= ${req.reqLevels} (current ${curSum}).`) };
  }
  const tr = state.treasuries[fac];
  if (tr.gold < req.gold || tr.food < req.food) {
    return { ok: false, error: tPair(`資源不足（需 ${req.gold} 銅錢＋${req.food} 糧草）。`, `Not enough resources (need ${req.gold} Gold + ${req.food} Food).`) };
  }

  tr.gold -= req.gold;
  tr.food -= req.food;
  city.level = nextLv;
  city.grid = expandGrid(city.grid, nextLv);
  city.terrainTiles = buildCityTerrainTiles(city.id, nextLv);
  city.fortHp = getCityMaxFortHp(state, city);
  city.ap -= 1;

  let unlockedMarketNow = false;
  if (nextLv === 2 && (!state.market?.shelf || state.market.shelf.length === 0)) {
    refreshMarketShelf(state, false);
    unlockedMarketNow = true;
  }
  const spec = nextLv === 3 ? SPECIAL_BUILDINGS[city.id] : null;
  return {
    ok: true,
    nextLv,
    spec,
    unlockedMarketNow,
    showWonderHint: nextLv === 3 && !!spec,
    toast: spec
      ? tPair(`${cName}擴建至 Lv.3！已解鎖名城奇觀「${locSpec(city.id)}」，請於空地建造啟用！`, `${cName} upgraded to Lv.3! Unique Wonder "${locSpec(city.id)}" unlocked—build it on an empty tile!`)
      : (unlockedMarketNow
        ? tPair(`${cName}擴建至 Lv.2！已開放「行商市集」，可於上方軍務抽屜採購裝備與寶物！`, `${cName} upgraded to Lv.2! Travelling Market is now unlocked in the Affairs drawer!`)
        : tPair(`${cName}擴建至 Lv.${nextLv}！`, `${cName} upgraded to Lv.${nextLv}!`)),
  };
}

export function emergencyRecruit(state, cityId) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  const cName = locCity(city);
  if (!city || city.owner !== fac) return { ok: false, error: tPair('無法於非我方城池徵兵。', 'Cannot recruit in a non-owned city.') };
  if ((city.ap ?? 0) <= 0) return { ok: false, error: tPair(`${cName}本季內政 AP 已用盡。`, `${cName} has no City AP left.`) };
  if (city.recruitedThisSeason) return { ok: false, error: tPair(`${cName}本季已執行過緊急徵兵（每城每季限 1 次）。`, `${cName} already recruited this season (1/season).`) };

  const cap = getCityTroopCap(city);
  if (city.troops >= cap) return { ok: false, error: tPair(`${cName}兵力已達上限（${cap}），請多蓋民居或調兵！`, `${cName} troop cap reached (${cap}). Build Houses or transfer!`) };
  const tr = state.treasuries[fac];
  if (tr.gold < 150 || tr.food < 150) return { ok: false, error: tPair('資源不足（緊急徵兵需 150 銅錢＋150 糧草）。', 'Need 150 Gold + 150 Food for Emergency Levy.') };

  tr.gold -= 150;
  tr.food -= 150;
  const added = Math.min(150, cap - city.troops);
  city.troops += added;
  city.recruitedThisSeason = true;
  city.ap -= 1;
  return {
    ok: true,
    toast: tPair(`${cName}緊急徵兵 +${added} 通用兵（-150錢 -150糧）`, `${cName} Emergency Levy +${added} Troops (-150G -150F)`),
  };
}

// v3.1 新增：0 AP 遣散士兵（減輕糧草維持費）
export function disbandTroops(state, cityId, amount = 100) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  const cName = locCity(city);
  if (!city || city.owner !== fac) return { ok: false, error: tPair('僅能遣散我方城池士兵。', 'Can only disband your own troops.') };
  const qty = Math.min(city.troops, Math.max(0, Math.floor(Number(amount) || 0)));
  if (qty <= 0) return { ok: false, error: tPair('目前無可遣散的健康兵力。', 'No active troops to disband.') };
  city.troops -= qty;
  return { ok: true, toast: tPair(`${cName}已遣散 ${qty} 名士兵（0 AP，減輕季末糧草維持費）`, `${cName} disbanded ${qty} troops (0 AP, lowers Food upkeep)`) };
}

export function transferTroops(state, fromCityId, toCityId, amount) {
  const from = state.cities[fromCityId];
  const to = state.cities[toCityId];
  const fac = state.playerFaction;
  if (!from || !to || from.owner !== fac || to.owner !== fac) {
    return { ok: false, error: tPair('僅能於我方城池間調兵。', 'Can only transfer between owned cities.') };
  }
  if (!from.neighbors.includes(toCityId)) {
    return { ok: false, error: tPair('僅能於相鄰連通的我方城池之間調兵。', 'Can only transfer between adjacent owned cities.') };
  }
  const qty = Math.floor(Number(amount) || 0);
  if (qty <= 0 || qty > from.troops) return { ok: false, error: tPair('調動健康兵力數量無效（傷兵不可跨城調動）。', 'Invalid active troop count (wounded cannot transfer).') };
  const cap = getCityTroopCap(to);
  const incoming = getCityIncomingTroops(state, toCityId);
  const space = cap - (to.troops || 0) - (to.wounded || 0) - incoming;
  if (space <= 0) {
    return { ok: false, error: tPair(`${locCity(to)}可用兵額已滿（上限 ${cap}，含在途 ${incoming} 與傷兵 ${to.wounded || 0}）。`, `${locCity(to)} troop room full (cap ${cap}, incoming ${incoming}, wounded ${to.wounded || 0}).`) };
  }
  const actual = Math.min(qty, space);
  from.troops -= actual;
  if (!Array.isArray(state.inTransitTroops)) state.inTransitTroops = [];
  const entry = {
    id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    faction: fac,
    fromCityId,
    toCityId,
    amount: actual,
    arriveSeason: (state.season || 1) + 1,
  };
  state.inTransitTroops.push(entry);
  return {
    ok: true,
    transit: entry,
    toast: tPair(
      `調兵 ${actual} 出發（${locCity(from)} → ${locCity(to)}，次季抵達｜本季可 0 AP 撤回）`,
      `Dispatched ${actual} troops (${locCity(from)} → ${locCity(to)}, arrives next season | 0 AP recall)`
    ),
  };
}

export function recallInTransitTroops(state, transitId) {
  if (!Array.isArray(state.inTransitTroops)) return { ok: false, error: tPair('無在途調兵紀錄。', 'No in-transit troops found.') };
  const idx = state.inTransitTroops.findIndex((t) => t.id === transitId && t.faction === state.playerFaction);
  if (idx === -1) return { ok: false, error: tPair('找不到對應的在途調兵。', 'In-transit dispatch not found.') };
  const [entry] = state.inTransitTroops.splice(idx, 1);
  const from = state.cities[entry.fromCityId];
  const fallback = getFactionCities(state, state.playerFaction)[0];
  const dest = (from && from.owner === state.playerFaction) ? from : fallback;
  if (dest) dest.troops = (dest.troops || 0) + entry.amount;
  return {
    ok: true,
    toast: tPair(
      `已撤回調兵 ${entry.amount} 返回【${locCity(dest)}】（0 AP）`,
      `Recalled ${entry.amount} troops back to ${locCity(dest)} (0 AP)`
    ),
  };
}

export function assignGeneral(state, generalId, cityId) {
  const g = state.generals[generalId];
  const city = state.cities[cityId];
  if (!g || g.owner !== state.playerFaction) return { ok: false, error: tPair('非我方武將。', 'General not owned.') };
  if (!city || city.owner !== state.playerFaction) return { ok: false, error: tPair('非我方城池。', 'City not owned.') };
  if (g.cityId === cityId && !g.inTransitTo) {
    return { ok: false, error: tPair(`${locGen(generalId)}目前已在【${locCity(city)}】任職。`, `${locGen(generalId)} is already stationed in ${locCity(city)}.`) };
  }
  g.inTransitTo = cityId;
  g.arriveSeason = (state.season || 1) + 1;
  return {
    ok: true,
    toast: tPair(
      `${locGen(generalId)}已啟程赴任【${locCity(city)}】（本季無法出戰／駐守，次季抵達｜可 0 AP 撤回）`,
      `${locGen(generalId)} en route to ${locCity(city)} (unavailable this season, arrives next season | 0 AP recall)`
    ),
  };
}

export function recallGeneralTransit(state, generalId) {
  const g = state.generals[generalId];
  if (!g || g.owner !== state.playerFaction || !g.inTransitTo) {
    return { ok: false, error: tPair('此武將目前未在赴任途中。', 'General is not currently in transit.') };
  }
  g.inTransitTo = null;
  g.arriveSeason = 0;
  return {
    ok: true,
    toast: tPair(
      `已召回【${locGen(generalId)}】留任原城（0 AP）`,
      `Recalled ${locGen(generalId)} to original city (0 AP)`
    ),
  };
}

export function getCityLevelSum(state, faction) {
  return getFactionCities(state, faction).reduce((sum, c) => sum + (c.level || 1), 0);
}

// v3.1：開局即 3 將，總城池等級 >=8 開 4 將，>=16 開 5 將；鄴城 Lv.3 提前 +1，硬上限 5
export function getDeployLimit(state, faction) {
  const lvSum = getCityLevelSum(state, faction);
  let base = 3;
  if (lvSum >= 16) base = 5;
  else if (lvSum >= 8) base = 4;
  if (hasLv3City(state, faction, 'ye')) base += 1;
  return Math.min(5, base);
}

export function getUnlockedSpecialUnits(state, faction) {
  const list = [];
  if (hasLv3City(state, faction, 'xuchang')) list.push('tiger_guard');
  if (hasLv3City(state, faction, 'luoyang')) list.push('tiger_cavalry');
  if (hasLv3City(state, faction, 'jianye')) list.push('brocade_crossbow');
  return list;
}

export function calcSquadCommonUsed(squad) {
  const u = UNIT_TYPES[squad.unitType];
  return squad.troops * (u ? u.ratio : 1);
}

export function calcBattleFoodCost(state, originCityId, squads, isAttack) {
  const origin = state?.cities?.[originCityId];
  const originHasForge = Boolean(origin?.grid?.some((row) => row.some((cell) => cell?.type === 'forge')));
  let total = 0;
  for (const s of squads) {
    const u = UNIT_TYPES[s.unitType];
    if (!u) continue;
    const per100 = isAttack ? u.atkFoodPer100 : u.defFoodPer100;
    let sqFood = (s.troops / 100) * per100;
    if (isAttack && u.isSpecial && originHasForge) {
      sqFood *= 0.75;
    }
    if (isAttack && state && s.generalId) {
      const eq = getGeneralEquippedItem(state, s.generalId);
      if (eq?.effect?.squadMarchFoodMult) sqFood *= eq.effect.squadMarchFoodMult;
    }
    total += sqFood;
  }
  if (isAttack && state) {
    const seasonEff = getSeasonEffect(state.season);
    total *= seasonEff.atkFoodMult;
    if (state.activeEffects?.nextAtkRationsBuff) total *= 0.70;
  }
  return Math.round(total);
}

export function getAttackableTargets(state) {
  const fac = state.playerFaction;
  const targets = new Map();
  for (const c of getFactionCities(state, fac)) {
    if (c.troops < 100) continue;
    for (const nid of c.neighbors) {
      const target = state.cities[nid];
      if (target && target.owner !== fac) {
        if (!targets.has(nid)) targets.set(nid, []);
        targets.get(nid).push(c.id);
      }
    }
  }
  return targets;
}

export function validateDeployment(state, originCityId, squads, isAttack) {
  const fac = state.playerFaction;
  const city = state.cities[originCityId];
  if (isAttack && (state.orders ?? 0) < 1) {
    return { ok: false, error: tPair('本季出征軍令已用盡，請按「結束本季」或升官擴編軍令。', 'No Military Orders left this season. End Season or earn a higher rank.') };
  }
  const limit = getDeployLimit(state, fac);
  if (!squads.length) return { ok: false, error: tPair('請至少指派 1 名武將出戰。', 'Assign at least 1 general.') };
  if (squads.length > limit) return { ok: false, error: tPair(`本場最多出戰 ${limit} 名武將。`, `Max ${limit} generals allowed.`) };

  const seenGen = new Set();
  let totalCommon = 0;
  const unlocked = new Set(getUnlockedSpecialUnits(state, fac));
  for (const s of squads) {
    if (seenGen.has(s.generalId)) return { ok: false, error: tPair('同一武將不可重複編隊。', 'Duplicate general in squads.') };
    if (state.generals?.[s.generalId]?.inTransitTo) {
      return { ok: false, error: tPair(`${locGen(s.generalId)}正在赴任途中，本季無法出戰。`, `${locGen(s.generalId)} is in transit and cannot fight this season.`) };
    }
    seenGen.add(s.generalId);
    const u = UNIT_TYPES[s.unitType];
    if (!u) return { ok: false, error: tPair('無效兵種。', 'Invalid unit type.') };
    if (u.isSpecial && !unlocked.has(u.id)) return { ok: false, error: tPair(`尚未解鎖特殊兵種「${u.name}」。`, `Elite unit "${tData('units', u.id, 'name', u.name)}" not unlocked yet.`) };
    if (s.troops < 100) return { ok: false, error: tPair('每位出戰武將至少須配置 100 兵力。', 'Each squad needs at least 100 troops.') };
    totalCommon += calcSquadCommonUsed(s);
  }
  const { deployable, overflow, cap } = getCityDeployableTroops(city);
  const availableTroops = isAttack ? deployable : (city.troops + (city.wounded || 0));
  if (totalCommon > availableTroops) {
    if (isAttack && overflow > 0) {
      return {
        ok: false,
        error: tPair(
          `${locCity(city)}可出征兵力上限為 ${deployable}（溢兵 ${overflow} 不可出戰，請擴建民居或調兵）。`,
          `${locCity(city)} deployable cap is ${deployable} (${overflow} overflow troops cannot attack).`
        ),
      };
    }
    return { ok: false, error: tPair(`${locCity(city)}可用兵力不足（需求 ${totalCommon}，目前 ${availableTroops}）。`, `Not enough troops in ${locCity(city)} (need ${totalCommon}, have ${availableTroops}).`) };
  }
  const foodCost = calcBattleFoodCost(state, originCityId, squads, isAttack);
  if (isAttack && state.treasuries[fac].food < foodCost) {
    return { ok: false, error: tPair(`國庫糧草不足以出征（需 ${foodCost}，目前 ${state.treasuries[fac].food}）。`, `Not enough Food to march (need ${foodCost}, have ${state.treasuries[fac].food}).`) };
  }
  return { ok: true, totalCommon, foodCost };
}

export function buildCoalitionEnemySquads(state, targetCityId) {
  const playerFac = state.playerFaction;
  const nonPlayerNamed = Object.values(state.generals)
    .filter((g) => g.owner !== playerFac && GENERALS[g.id])
    .sort((a, b) => (b.level || 1) - (a.level || 1));

  const pickedIds = nonPlayerNamed.slice(0, 5).map((g) => g.id);
  const fallbacks = ['coalition_guard', 'coalition_vanguard', 'coalition_guard_2', 'coalition_vanguard_2', 'coalition_guard_3'];
  let fbIdx = 0;
  while (pickedIds.length < 5 && fbIdx < fallbacks.length) {
    pickedIds.push(fallbacks[fbIdx++]);
  }

  const eliteUnits = ['tiger_cavalry', 'tiger_guard', 'brocade_crossbow', 'tiger_cavalry', 'tiger_guard'];
  return pickedIds.map((gid, i) => {
    const meta = getGeneralMeta(gid);
    let uType = eliteUnits[i % eliteUnits.length];
    if (meta?.aptitude) {
      const a = meta.aptitude;
      if (a.cavalry >= a.infantry && a.cavalry >= a.archer) uType = 'tiger_cavalry';
      else if (a.archer >= a.infantry && a.archer >= a.cavalry) uType = 'brocade_crossbow';
      else uType = 'tiger_guard';
    }
    return {
      generalId: gid,
      unitType: uType,
      troops: 500,
      forceLevel: 9,
      isCoalitionBoss: true,
    };
  });
}

export function buildEnemyDefenderSquads(state, targetCityId) {
  const city = state.cities[targetCityId];
  if (city?.isFinalCoalition && city.owner !== state.playerFaction) {
    return buildCoalitionEnemySquads(state, targetCityId);
  }
  const fac = city.owner;
  const totalTroops = Math.max(100, (city.troops || 0) + (city.wounded || 0));

  const bias = REGIONAL_GARRISON_BIAS[city.id] || 'shield_inf';
  const strongM4 = !!state.freeModeModifiers?.tactics;
  const biasMap = strongM4
    ? {
        heavy_cav: ['cavalry', 'cavalry', 'cavalry', 'infantry', 'cavalry'],
        volley_archer: ['archer', 'archer', 'archer', 'infantry', 'archer'],
        shield_inf: ['infantry', 'infantry', 'infantry', 'archer', 'infantry'],
      }
    : {
        heavy_cav: ['cavalry', 'cavalry', 'infantry', 'cavalry', 'infantry'],
        volley_archer: ['archer', 'archer', 'infantry', 'archer', 'infantry'],
        shield_inf: ['infantry', 'infantry', 'archer', 'infantry', 'archer'],
      };
  const classes = biasMap[bias] || biasMap.shield_inf;

  if (fac === 'neutral') {
    if (city.id === 'luoyang') {
      return [
        { generalId: 'lubu', unitType: classes[0], troops: Math.round(totalTroops * 0.55) },
        { generalId: 'npc_deputy_1', unitType: classes[1], troops: Math.round(totalTroops * 0.25) },
        { generalId: 'npc_deputy_2', unitType: classes[2], troops: Math.max(100, totalTroops - Math.round(totalTroops * 0.80)) },
      ];
    }
    if (city.id === 'changan') {
      return [
        { generalId: 'zhaoyun', unitType: classes[0], troops: Math.round(totalTroops * 0.60) },
        { generalId: 'npc_deputy_1', unitType: classes[1], troops: Math.max(100, totalTroops - Math.round(totalTroops * 0.60)) },
      ];
    }
    if (city.id === 'xiangyang') {
      return [
        { generalId: 'huangyueying', unitType: strongM4 ? classes[0] : 'archer', troops: Math.round(totalTroops * 0.55) },
        { generalId: 'npc_deputy_1', unitType: classes[1], troops: Math.max(100, totalTroops - Math.round(totalTroops * 0.55)) },
      ];
    }
    if (totalTroops >= 400) {
      const p1 = Math.round(totalTroops * 0.38);
      const p2 = Math.round(totalTroops * 0.32);
      const p3 = Math.max(100, totalTroops - p1 - p2);
      return [
        { generalId: 'npc_deputy_1', unitType: classes[0], troops: p1 },
        { generalId: 'npc_deputy_2', unitType: classes[1], troops: p2 },
        { generalId: 'npc_deputy_3', unitType: classes[2], troops: p3 },
      ];
    }
    if (totalTroops >= 250) {
      const p1 = Math.round(totalTroops * 0.55);
      const p2 = Math.max(100, totalTroops - p1);
      return [
        { generalId: 'npc_deputy_1', unitType: classes[0], troops: p1 },
        { generalId: 'npc_deputy_2', unitType: classes[1], troops: p2 },
      ];
    }
    return [{ generalId: 'npc_deputy_1', unitType: classes[0], troops: totalTroops }];
  }

  const stationedGens = Object.values(state.generals).filter((g) => g.owner === fac && g.cityId === targetCityId && !g.inTransitTo);
  const deployCap = getDeployLimit(state, fac);
  const maxByTroops = Math.max(1, Math.min(deployCap, Math.floor(totalTroops / 150) || 1));
  const chosenIds = stationedGens.slice(0, maxByTroops).map((g) => g.id);
  let npcIdx = 0;
  while (chosenIds.length < maxByTroops && npcIdx < NPC_LIEUTENANT_IDS.length) {
    chosenIds.push(NPC_LIEUTENANT_IDS[npcIdx++]);
  }
  const count = Math.max(1, chosenIds.length);
  const per = Math.max(100, Math.floor(totalTroops / count));
  return chosenIds.map((gid, i) => ({
    generalId: gid,
    unitType: classes[i % classes.length],
    troops: i === 0 ? Math.max(100, totalTroops - per * (count - 1)) : per,
  }));
}

export function buildEnemyAttackerSquads(state, defenseInfo) {
  const fac = defenseInfo?.attackerFaction || 'neutral';
  const originCityId = defenseInfo?.originCityId;
  const totalTroops = Math.max(150, defenseInfo?.sendTroops || 250);
  const stationedGens = Object.values(state.generals).filter((g) => g.owner === fac && (!originCityId || g.cityId === originCityId));
  const fallbackGens = stationedGens.length
    ? stationedGens
    : Object.values(state.generals).filter((g) => g.owner === fac);
  const deployCap = getDeployLimit(state, fac);
  const maxByTroops = Math.max(1, Math.min(deployCap, Math.floor(totalTroops / 150) || 1));
  const chosenIds = fallbackGens.slice(0, maxByTroops).map((g) => g.id);
  let npcIdx = 0;
  while (chosenIds.length < maxByTroops && npcIdx < NPC_LIEUTENANT_IDS.length) {
    chosenIds.push(NPC_LIEUTENANT_IDS[npcIdx++]);
  }
  const count = Math.max(1, chosenIds.length);
  const per = Math.max(100, Math.floor(totalTroops / count));
  const classes = ['cavalry', 'infantry', 'archer', 'infantry', 'archer'];
  return chosenIds.map((gid, i) => ({
    generalId: gid,
    unitType: classes[i % classes.length],
    troops: i === 0 ? Math.max(100, totalTroops - per * (count - 1)) : per,
  }));
}


export function grantRandomLegendaryOrTaigong(state, preferredIds = null) {
  if (!state.warehouse) state.warehouse = [];
  const ownedGoldIds = new Set(state.warehouse.filter((w) => ITEMS[w.itemId]?.uniquePerRun).map((w) => w.itemId));
  const allGolds = ITEM_LIST.filter((i) => i.tier === 'gold');
  let pool = [];
  if (Array.isArray(preferredIds) && preferredIds.length > 0) {
    pool = preferredIds.map((id) => ITEMS[id]).filter((it) => it && !ownedGoldIds.has(it.id));
  }
  if (pool.length === 0) {
    pool = allGolds.filter((g) => !ownedGoldIds.has(g.id));
  }
  const picked = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : ITEMS.c4_taigong;
  const uid = `it_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  state.warehouse.push({ uid, itemId: picked.id, equippedBy: null });
  return picked;
}

export function checkAndTriggerFinalCoalition(state) {
  if (state.finalCoalitionTriggered || state.gameOver) return null;
  const myCities = getFactionCities(state, state.playerFaction);
  if (myCities.length < 9) return null;
  const remaining = Object.values(state.cities).filter((c) => c.owner !== state.playerFaction);
  if (remaining.length === 0) return null;

  let core = remaining.find((c) => c.id === 'luoyang');
  if (!core) {
    core = remaining.slice().sort((a, b) => (b.level - a.level) || ((b.troops + (b.wounded || 0)) - (a.troops + (a.wounded || 0))))[0];
  }
  state.finalCoalitionTriggered = true;
  core.isFinalCoalition = true;
  core.troops = 2500;
  core.wounded = 0;
  core.fortHp = getCityMaxFortHp(state, core);
  return core;
}

export function resolveBattleResult(state, battleContext, outcome) {
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];
  const isAttack = battleContext.mode === 'attack';
  const originCity = state.cities[battleContext.originCityId];
  const targetCity = state.cities[battleContext.targetCityId];
  const lines = [];
  const levelUps = [];

  // 我方戰損與 30% 傷兵（v3.1：進入 city.wounded，當季不可出征僅可守城）
  let playerCommonDeployed = 0;
  let playerCommonAlive = 0;
  for (const u of outcome.playerUnits) {
    const ratio = UNIT_TYPES[u.unitType].ratio;
    const initCommon = u.initTroops * ratio;
    const aliveCommon = Math.round((u.hp / u.maxHp) * initCommon);
    playerCommonDeployed += initCommon;
    playerCommonAlive += Math.max(0, aliveCommon);
    if (!isNpcGeneralId(u.generalId) && state.generals[u.generalId]) {
      const xpGain = outcome.playerWon ? 75 : 35;
      const lvUp = grantGeneralXp(state, u.generalId, xpGain);
      if (lvUp) levelUps.push(lvUp);
      if (!u.alive && !isAttack) {
        state.generals[u.generalId].defeatedThisSeason = true;
      }
    }
  }
  const playerCommonLost = Math.max(0, playerCommonDeployed - playerCommonAlive);
  const hasQingnangBattle = outcome.playerUnits.some((u) => getGeneralEquippedItem(state, u.generalId)?.id === 't5_qingnang')
    || (!isAttack && targetCity && getCityStationedGenerals(state, targetCity.id).some((g) => getGeneralEquippedItem(state, g.id)?.id === 't5_qingnang'));
  const woundedRate = 0.30 + (hasQingnangBattle ? 0.15 : 0);
  const playerWounded = Math.round(playerCommonLost * woundedRate);
  const playerPermLost = playerCommonLost - playerWounded;

  // 敵方戰損
  let enemyCommonDeployed = 0;
  let enemyCommonAlive = 0;
  for (const u of outcome.enemyUnits) {
    const ratio = UNIT_TYPES[u.unitType].ratio;
    const initCommon = u.initTroops * ratio;
    const aliveCommon = Math.round((u.hp / u.maxHp) * initCommon);
    enemyCommonDeployed += initCommon;
    enemyCommonAlive += Math.max(0, aliveCommon);
  }
  const enemyLost = Math.max(0, enemyCommonDeployed - enemyCommonAlive);
  const enemyWounded = Math.round(enemyLost * 0.30);

  state.activeEffects.nextBattleGaugeStart = 0;
  if (isAttack && state.activeEffects.nextAtkRationsBuff) state.activeEffects.nextAtkRationsBuff = false;

  if (isAttack) {
    originCity.troops = Math.max(0, originCity.troops - playerCommonDeployed);
    lines.push(tPair(`出征耗糧：-${battleContext.foodCost} 糧草`, `March Food Cost: -${battleContext.foodCost} Food`));
    lines.push(tPair(`我軍戰損：陣亡 ${playerCommonLost}，${playerWounded} 名轉入傷兵營（隔季康復）｜永久損失 ${playerPermLost}`, `Casualties: ${playerCommonLost} (${playerWounded} wounded, recover next season | ${playerPermLost} lost)`));

    if (outcome.playerWon) {
      state.stats.battlesWon += 1;
      state.stats.citiesCaptured += 1;
      const prevOwner = targetCity.owner;

      targetCity.owner = fac;
      targetCity.unpacified = false;
      targetCity.ap = 3;
      targetCity.maxAp = 3;
      targetCity.fortHp = Math.round(getCityMaxFortHp(state, targetCity) * 0.50);

      // 存活兵力進駐新城，傷兵留於新城休養（或溢回原城）
      const cap = getCityTroopCap(targetCity);
      const intoNew = Math.min(cap, playerCommonAlive);
      const overflow = Math.max(0, playerCommonAlive - intoNew);
      targetCity.troops = intoNew;
      targetCity.wounded = playerWounded;
      if (overflow > 0) {
        const origCap = getCityTroopCap(originCity);
        originCity.troops = Math.min(origCap, originCity.troops + overflow);
      }

      const lootMult = hasGeneral(state, fac, 'lubu') ? 2 : 1;
      const guanyuGoldMult = hasGeneral(state, fac, 'guanyu') ? 1.25 : 1.0;
      const lootGold = Math.round((120 + targetCity.level * 60) * lootMult * guanyuGoldMult);
      const lootFood = (100 + targetCity.level * 50) * lootMult;
      tr.gold += lootGold;
      tr.food += lootFood;
      lines.push(tPair(`攻克【${locCity(targetCity)}】！掠奪 +${lootGold} 銅錢、+${lootFood} 糧草（城防 50%）`, `Captured ${locCity(targetCity)}! Plundered +${lootGold} Gold, +${lootFood} Food (Fort 50%)`));

      if (targetCity.mvpFirstCaptureBonus && !targetCity.firstCaptured && !targetCity.discoverGeneral) {
        targetCity.firstCaptured = true;
        tr.gold += 300;
        tr.food += 200;
        const space = getCityTroopCap(targetCity) - targetCity.troops;
        const bonusTroops = Math.min(250, Math.max(0, space));
        targetCity.troops += bonusTroops;
        lines.push(`首佔軍資大禮包：+300 銅錢、+200 糧草、+${bonusTroops} 通用兵！`);
      }

      // 武將發掘／招降／撤退
      const stationedEnemyGens = prevOwner === 'neutral'
        ? (targetCity.discoverGeneral && state.generals[targetCity.discoverGeneral]?.owner === 'neutral'
          ? [state.generals[targetCity.discoverGeneral]] : [])
        : Object.values(state.generals).filter((g) => g.owner === prevOwner && g.cityId === targetCity.id);

      const remainingPrevCities = prevOwner !== 'neutral'
        ? getFactionCities(state, prevOwner).filter((c) => c.id !== targetCity.id)
        : [];
      const isFactionEliminated = prevOwner !== 'neutral' && remainingPrevCities.length === 0;

      for (const gs of stationedEnemyGens) {
        const gMeta = GENERALS[gs.id];
        if (!gMeta) continue;
        let chance = (targetCity.homeFaction === fac || prevOwner === 'neutral') ? 0.70 : 0.50;
        if (hasGeneral(state, fac, 'caocao')) chance += 0.20;
        if (hasLv3City(state, fac, 'kuaiji')) chance += 0.20;
        if (isFactionEliminated) chance = 1.0;
        chance = Math.min(1.0, chance);

        if (Math.random() <= chance) {
          gs.owner = fac;
          gs.cityId = targetCity.id;
          if (gs.level >= 3 && !gs.branchTalent) {
            if (!state.pendingBranchChoices) state.pendingBranchChoices = [];
            if (!state.pendingBranchChoices.includes(gs.id)) state.pendingBranchChoices.push(gs.id);
          }
          lines.push(isFactionEliminated
            ? `【${locFac(prevOwner, state)}】覆滅，名將【${gMeta.name}】無處可退，率部歸降！`
            : `名將歸心！成功招降【${gMeta.name}】（機率 ${Math.round(chance * 100)}%）並進駐${targetCity.name}！`);
        } else if (remainingPrevCities.length > 0) {
          const retreatCity = remainingPrevCities.sort((a, b) => b.level - a.level || b.troops - a.troops)[0];
          gs.cityId = retreatCity.id;
          lines.push(`招降失敗（機率 ${Math.round(chance * 100)}%），【${gMeta.name}】突圍撤回【${retreatCity.name}】！`);
        } else {
          lines.push(`【${gMeta.name}】婉拒招降，仍隱於【${targetCity.name}】待機。`);
        }
      }

      const wasCoalitionCity = !!targetCity.isFinalCoalition;
      if (wasCoalitionCity) {
        targetCity.isFinalCoalition = false;
        for (const c of Object.values(state.cities)) {
          if (c.owner !== fac) {
            c.owner = fac;
            c.unpacified = false;
          }
        }
        lines.push(tPair('天下聯軍主力潰敗！殘餘各城望風歸降，十二名城瞬間一統！', 'Grand Coalition shattered! All remaining cities surrender — 12 Cities Unified!'));
      }

      let luoyangDrop = null;
      if (targetCity.id === 'luoyang' && !state.luoyangBossDropped) {
        state.luoyangBossDropped = true;
        if (!wasCoalitionCity) {
          luoyangDrop = grantRandomLegendaryOrTaigong(state, ['t1_redhare', 't2_halberd']);
          lines.push(tPair(`首克洛陽・神兵入庫！獲得【${luoyangDrop.name}】！`, `First Capture of Luoyang! Acquired [${luoyangDrop.name}]!`));
        }
      }

      const curCityCount = getFactionCities(state, fac).length;
      if (!state.stats.maxCitiesOwned || curCityCount > state.stats.maxCitiesOwned) {
        state.stats.maxCitiesOwned = curCityCount;
      }

      if (curCityCount === CITIES.length) {
        state.gameOver = true;
        state.winnerFaction = fac;
        lines.push(tPair('天下歸一！你已率領墨甲大軍一統十二名城！', 'China Unified! Your Inksteel legions rule all 12 cities!'));
      } else {
        const coalitionCore = checkAndTriggerFinalCoalition(state);
        if (coalitionCore) {
          state._pendingCoalitionCityId = coalitionCore.id;
          lines.push(tPair(`天下震動！殘餘群雄於【${locCity(coalitionCore)}】集結天下聯軍！`, `The realm trembles! Remaining warlords rally the Grand Coalition at ${locCity(coalitionCore)}!`));
        }
      }
      if (luoyangDrop) state._lastLuoyangDrop = luoyangDrop;
    } else {
      state.stats.battlesLost += 1;
      const origCap = getCityTroopCap(originCity);
      originCity.troops = Math.min(origCap, originCity.troops + playerCommonAlive);
      originCity.wounded = (originCity.wounded || 0) + playerWounded;
      targetCity.troops = Math.max(100, enemyCommonAlive);
      targetCity.wounded = (targetCity.wounded || 0) + enemyWounded;
      targetCity.fortHp = Math.max(100, Math.round(outcome.defenderFortHp));
      lines.push(tPair(`攻城受挫！存活 ${playerCommonAlive} 兵與 ${playerWounded} 傷兵撤回【${locCity(originCity)}】。`, `Siege repelled! ${playerCommonAlive} active & ${playerWounded} wounded retreated to ${locCity(originCity)}.`));
    }
  } else {
    // 守城戰結算
    const defFood = calcBattleFoodCost(state, targetCity.id, battleContext.playerSquads, false);
    tr.food = Math.max(0, tr.food - defFood);
    lines.push(`守城耗糧：-${defFood} 糧草`);

    const enemyOrigin = state.cities[battleContext.enemyOriginCityId];
    if (outcome.playerWon) {
      state.stats.battlesWon += 1;
      // 扣除上陣健康兵與傷兵，再放回存活與新傷兵
      const totalBefore = targetCity.troops + (targetCity.wounded || 0);
      const undeployed = Math.max(0, totalBefore - playerCommonDeployed);
      targetCity.troops = Math.min(getCityTroopCap(targetCity), undeployed + playerCommonAlive);
      targetCity.wounded = playerWounded;
      targetCity.fortHp = Math.max(200, Math.round(outcome.defenderFortHp));
      if (enemyOrigin) {
        enemyOrigin.troops = Math.max(100, enemyOrigin.troops - enemyCommonDeployed + enemyCommonAlive);
      }
      lines.push(tPair(`成功守住【${locCity(targetCity)}】！敵軍敗退（我方 ${playerWounded} 傷兵待下季康復）。`, `Defended ${locCity(targetCity)}! Enemy routed (${playerWounded} wounded recover next season).`));
    } else {
      state.stats.battlesLost += 1;
      const enemyFac = battleContext.enemyFaction;
      targetCity.owner = enemyFac;
      targetCity.troops = Math.max(150, enemyCommonAlive);
      targetCity.wounded = enemyWounded;
      targetCity.fortHp = Math.round(getCityMaxFortHp(state, targetCity) * 0.5);
      if (enemyOrigin) enemyOrigin.troops = Math.max(100, enemyOrigin.troops - enemyCommonDeployed);

      const myRemaining = getFactionCities(state, fac);
      for (const gs of Object.values(state.generals)) {
        if (gs.owner === fac && gs.cityId === targetCity.id) {
          gs.cityId = myRemaining[0]?.id || null;
        }
      }
      lines.push(`【${targetCity.name}】失守，落入${locFac(enemyFac, state)}之手！`);
      if (myRemaining.length === 0) {
        state.gameOver = true;
        state.winnerFaction = enemyFac;
        lines.push('我方所有城池皆已淪陷，霸業中斷！');
      }
    }
  }

  for (const lv of levelUps) {
    const tag = lv.level === 3
      ? tPair('（解鎖 Lv.3 分支天賦！）', ' (Lv.3 Branch Talent Unlocked!)')
      : lv.level === 6
        ? tPair('（自動戰法強化 +25%！）', ' (Auto Skill +25% Unlocked!)')
        : lv.level === 9
          ? tPair('（無雙大絕進化 +30%！）', ' (Ultimate +30% Unlocked!)')
          : '';
    lines.push(tPair(`武將進階！【${lv.name}】升至 Lv.${lv.level}${tag}`, `Level Up! ${locGen(lv.generalId)} reached Lv.${lv.level}${tag}`));
  }

  state.logs.unshift(`${getSeasonLabel(state.season)}：${lines[lines.length - 1]}`);
  if (state.logs.length > 36) state.logs.length = 36;

  let promotion = null;
  if (outcome.playerWon && isAttack) {
    const ownedCount = getFactionCities(state, fac).length;
    let bestTier = null;
    for (const r of RANK_TIERS) {
      if (ownedCount >= r.minCities && r.tier > (state.rankTier || 0)) {
        bestTier = r;
      }
    }
    if (bestTier) {
      state.rankTier = bestTier.tier;
      state.maxOrders = bestTier.maxOrders;
      state.orders = Math.min(bestTier.maxOrders, (state.orders || 0) + 1);
      if (bestTier.rewardGold > 0) tr.gold += bestTier.rewardGold;
      promotion = bestTier;
      lines.push(`朝廷封賞：晉升【${bestTier.title}】！軍令上限提升至 ${bestTier.maxOrders}（立刻 +1 軍令，賞賜 +${bestTier.rewardGold} 銅錢）`);
    }
  }

  return {
    playerWon: outcome.playerWon,
    lines,
    levelUps,
    promotion,
    gameOver: state.gameOver,
    isAttack,
    targetCityName: targetCity.name,
  };
}

// ===== AI 回合與多線守城佇列（遵循季節＋反霸雙線夾擊） =====
function runAiDomestic(state, fac) {
  const myCities = getFactionCities(state, fac);
  const tr = state.treasuries[fac];
  const seasonEff = getSeasonEffect(state.season);
  for (const city of myCities) {
    const cap = getCityTroopCap(city);
    // v3.3：AI 自有 Lv.3 城且銅錢 >= 700 時自動建造名城奇觀
    if (city.level >= 3 && !hasSpecialBuildingBuilt(city) && SPECIAL_BUILDINGS[city.id] && tr.gold >= 700) {
      let spot = null;
      let fallbackLow = null;
      for (let r = 0; r < city.grid.length; r++) {
        for (let c = 0; c < city.grid[r].length; c++) {
          const cell = city.grid[r][c];
          if (cell === null && !spot) spot = { r, c };
          else if (cell && cell.type !== 'hall' && cell.type !== 'special') {
            if (!fallbackLow || cell.level < fallbackLow.level) fallbackLow = { r, c, level: cell.level };
          }
        }
      }
      const targetSlot = spot || fallbackLow;
      if (targetSlot) {
        tr.gold -= SPECIAL_BUILDING_COST;
        city.grid[targetSlot.r][targetSlot.c] = { type: 'special', level: 1, specialId: city.id };
        continue;
      }
    }
    // AI 優先種田擴建
    if (city.level < 3 && tr.gold >= 400 && tr.food >= 200) {
      const req = CITY_LEVEL_CONFIG[city.level + 1];
      if (getCityTotalBuildingLevels(city) >= req.upgradeReqLevels) {
        tr.gold -= req.goldCost;
        tr.food -= req.foodCost;
        city.level += 1;
        city.grid = expandGrid(city.grid, city.level);
        city.fortHp = getCityMaxFortHp(state, city);
        continue;
      }
    }
    if (tr.gold >= 150) {
      let placed = false;
      for (let r = 0; r < city.grid.length && !placed; r++) {
        for (let c = 0; c < city.grid[r].length && !placed; c++) {
          if (city.grid[r][c] === null) {
            const types = ['farm', 'barracks', 'market', 'house', 'waterwheel', 'forge'];
            const pick = types[(state.season + r + c) % types.length];
            city.grid[r][c] = { type: pick, level: 1 };
            tr.gold -= BUILDINGS[pick].baseCost;
            placed = true;
          }
        }
      }
    }
    const recruitBoost = seasonEff.id === 'winter' ? 120 : 160;
    if (city.troops < cap && tr.gold >= 100 && tr.food >= 100) {
      tr.gold -= 100;
      tr.food -= 100;
      city.troops = Math.min(cap, city.troops + recruitBoost);
    }
  }
}

function evaluateAiActions(state) {
  const playerFac = state.playerFaction;
  const aiFactions = getActiveFactions(state).filter((f) => f !== playerFac);
  const protectEndSeason = state.freeModeModifiers?.besieged ? 1 : 3;
  const aiLogs = [];
  const playerDefenses = [];
  const seasonEff = getSeasonEffect(state.season);
  const playerCityCount = getFactionCities(state, playerFac).length;

  for (const fac of aiFactions) {
    const myCities = getFactionCities(state, fac);
    if (myCities.length === 0) continue;

    // 冬季 AI 傾向休養種田，除非極度強勢
    if (seasonEff.id === 'winter' && Math.random() < 0.65) {
      runAiDomestic(state, fac);
      aiLogs.push(`${locFac(fac, state)}趁嚴寒冬休，加緊屯田整軍。`);
      continue;
    }

    // 保護期：標準為第 1–3 季（四面楚歌縮短為第 1 季），只打鄰近中立城或種田
    if (state.season <= protectEndSeason) {
      let acted = false;
      const fm = getFactionMeta(state, fac);
      const backyardList = (fm?.backyard && fm.backyard.length)
        ? fm.backyard
        : [...new Set(myCities.flatMap((c) => c.neighbors))].filter((id) => state.cities[id]?.owner === 'neutral');
      for (const bid of backyardList) {
        const target = state.cities[bid];
        if (!target || target.owner !== 'neutral') continue;
        const origin = myCities.find((c) => c.neighbors.includes(bid) && c.troops >= target.troops * 1.15);
        if (origin) {
          origin.troops = Math.max(150, origin.troops - Math.round(target.troops * 0.55));
          target.owner = fac;
          target.troops = Math.max(250, Math.round(origin.troops * 0.5));
          target.fortHp = getCityMaxFortHp(state, target);
          aiLogs.push(`${locFac(fac, state)}攻下中立城【${target.name}】。`);
          acted = true;
          break;
        }
      }
      if (!acted) {
        runAiDomestic(state, fac);
        aiLogs.push(`${locFac(fac, state)}致力內政開墾與徵兵。`);
      }
      continue;
    }

    // 第 4 季起：秋季進攻慾望大幅提高；玩家 >5 城時 AI 觸發反霸雙線夾擊
    const ratioReq = seasonEff.id === 'autumn' ? 1.0 : (playerCityCount > 5 ? 1.05 : 1.15);
    const candidates = [];
    for (const origin of myCities) {
      if (origin.troops < 320) continue;
      for (const nid of origin.neighbors) {
        const t = state.cities[nid];
        if (!t || t.owner === fac) continue;
        const defTroops = (t.troops || 0) + (t.wounded || 0);
        if (origin.troops >= defTroops * ratioReq) {
          let score = origin.troops - defTroops;
          if (t.owner === 'neutral') score += 160;
          if (t.owner === playerFac && playerCityCount > 5) score += 420; // 反霸制衡
          if (seasonEff.id === 'autumn') score += 120;
          candidates.push({ origin, target: t, score });
        }
      }
    }

    if (candidates.length === 0) {
      runAiDomestic(state, fac);
      aiLogs.push(`${locFac(fac, state)}進行內政擴建與蓄勢。`);
      continue;
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (best.target.owner === playerFac) {
      // v3.1：取消每季 1 場守城上限，加入多線守城佇列
      const sendTroops = Math.max(250, Math.round(best.origin.troops * 0.72));
      playerDefenses.push({
        attackerFaction: fac,
        originCityId: best.origin.id,
        targetCityId: best.target.id,
        sendTroops,
      });
      aiLogs.push(`${locFac(fac, state)}自【${best.origin.name}】出兵 ${sendTroops}，進犯我方【${best.target.name}】！`);
    } else {
      const target = best.target;
      const origin = best.origin;
      const prevOwner = target.owner;
      const send = Math.round(origin.troops * 0.70);
      const win = send >= target.troops * 0.95;
      if (win) {
        origin.troops = Math.max(150, origin.troops - send);
        target.owner = fac;
        target.troops = Math.max(200, Math.round(send * 0.62));
        target.fortHp = getCityMaxFortHp(state, target);
        aiLogs.push(`${locFac(fac, state)}攻克${prevOwner === 'neutral' ? '中立城' : locFac(prevOwner, state)}【${target.name}】！`);
      } else {
        origin.troops = Math.max(150, origin.troops - Math.round(send * 0.45));
        target.troops = Math.max(120, target.troops - Math.round(send * 0.35));
        aiLogs.push(`${locFac(fac, state)}攻打【${target.name}】失利撤軍。`);
      }
    }
  }

  return { aiLogs, playerDefenses };
}

export function startEndSeason(state) {
  if (state.gameOver) return { type: 'gameover' };
  const { aiLogs, playerDefenses } = evaluateAiActions(state);
  if (playerDefenses.length > 0) {
    state.pendingDefenses = playerDefenses;
    return { type: 'defense', defense: state.pendingDefenses.shift(), aiLogs };
  }
  return finalizeSeasonAdvance(state, aiLogs);
}

export function popNextPendingDefense(state, aiLogs = []) {
  if (state.gameOver) return { type: 'gameover' };
  while (state.pendingDefenses && state.pendingDefenses.length > 0) {
    const next = state.pendingDefenses.shift();
    const target = state.cities[next.targetCityId];
    const origin = state.cities[next.originCityId];
    if (target && target.owner === state.playerFaction && origin && origin.owner === next.attackerFaction) {
      return { type: 'defense', defense: next, aiLogs };
    }
  }
  return finalizeSeasonAdvance(state, aiLogs);
}

export function finalizeSeasonAdvance(state, aiLogs = []) {
  const playerFac = state.playerFaction;
  const seasonEff = getSeasonEffect(state.season);
  const yieldSummary = { gold: 0, food: 0, troops: 0, upkeepFood: 0, woundedHealed: 0, arrivals: [] };

  // 0.5. Step 2：結算在途調兵與赴任武將（於自動產出之前抵達；目標失守則折返原城，允許暫時溢兵但不可出戰）
  const nextSeasonNum = (state.season || 1) + 1;
  if (Array.isArray(state.inTransitTroops) && state.inTransitTroops.length > 0) {
    const remaining = [];
    for (const tr of state.inTransitTroops) {
      if ((tr.arriveSeason || 0) <= nextSeasonNum) {
        const target = state.cities[tr.toCityId];
        const origin = state.cities[tr.fromCityId];
        let dest = null;
        let bounced = false;
        if (target && target.owner === tr.faction) {
          dest = target;
        } else if (origin && origin.owner === tr.faction) {
          dest = origin;
          bounced = true;
        } else {
          dest = getFactionCities(state, tr.faction)[0] || null;
          bounced = true;
        }
        if (dest) {
          dest.troops = (dest.troops || 0) + (tr.amount || 0);
          if (tr.faction === playerFac) {
            const cap = getCityTroopCap(dest);
            const ov = Math.max(0, dest.troops - cap);
            yieldSummary.arrivals.push(
              bounced
                ? tPair(
                    `調兵 ${tr.amount} 因目標易主折返【${locCity(dest)}】${ov > 0 ? `（溢兵 ${ov} 不可出戰）` : ''}`,
                    `${tr.amount} troops bounced to ${locCity(dest)}${ov > 0 ? ` (${ov} overflow locked)` : ''}`
                  )
                : tPair(
                    `調兵 ${tr.amount} 已抵達【${locCity(dest)}】`,
                    `${tr.amount} troops arrived at ${locCity(dest)}`
                  )
            );
          }
        }
      } else {
        remaining.push(tr);
      }
    }
    state.inTransitTroops = remaining;
  }

  for (const gs of Object.values(state.generals)) {
    if (gs.inTransitTo && (gs.arriveSeason || 0) <= nextSeasonNum) {
      const target = state.cities[gs.inTransitTo];
      if (target && target.owner === gs.owner) {
        gs.cityId = gs.inTransitTo;
        if (gs.owner === playerFac) {
          yieldSummary.arrivals.push(tPair(`${locGen(gs.id)}已抵達【${locCity(target)}】就任太守`, `${locGen(gs.id)} arrived at ${locCity(target)}`));
        }
      } else {
        const cur = state.cities[gs.cityId];
        if (!cur || cur.owner !== gs.owner) {
          gs.cityId = getFactionCities(state, gs.owner)[0]?.id || null;
        }
      }
      gs.inTransitTo = null;
      gs.arriveSeason = 0;
    }
  }

  // 1. 全國所有勢力換季結算產出、城防修復、未安撫解除、傷兵康復與維持費
  for (const fac of getActiveFactions(state)) {
    const myCities = getFactionCities(state, fac);
    if (myCities.length === 0) continue;
    let facGold = 0;
    let facFood = 0;
    let facTroops = 0;

    for (const c of myCities) {
      const out = computeCityOutputs(state, c);
      facGold += out.gold;
      facFood += out.food;
      const cap = getCityTroopCap(c);
      const addT = Math.min(out.troops, Math.max(0, cap - c.troops));
      c.troops += addT;
      facTroops += addT;

      // 城防每季自動修復 25% 上限
      const maxFort = getCityMaxFortHp(state, c);
      if (c.fortHp < maxFort) c.fortHp = Math.min(maxFort, c.fortHp + Math.round(maxFort * 0.25));

      // 未安撫標記過 1 季後解除，重置閃擊懲罰與徵兵次數
      c.unpacified = false;
      c.blitzYieldBlocked = false;
      c.recruitedThisSeason = false;
      c.ap = c.maxAp || 3;

      if (fac === playerFac) {
        const pros = getCityTotalBuildingLevels(c) * 100 + c.level * 300;
        if (pros > (state.stats.maxCityProsperity || 0)) state.stats.maxCityProsperity = pros;
      }
    }

    state.treasuries[fac].gold += facGold;
    state.treasuries[fac].food += facFood;

    // 計算常備軍維持費：max(0, totalTroops - 500) * 6 / 100
    const { upkeepFood } = computeFactionTotalUpkeep(state, fac);
    const starved = state.treasuries[fac].food < upkeepFood;
    state.treasuries[fac].food = Math.max(0, state.treasuries[fac].food - upkeepFood);

    // 傷兵康復：糧足 100%、缺糧 50%（夏季練兵季缺糧仍康復 75%）
    const healRate = starved ? (seasonEff.woundedBoost ? 0.75 : 0.50) : 1.0;
    let healedSum = 0;
    for (const c of myCities) {
      if ((c.wounded || 0) > 0) {
        const healAmt = Math.round(c.wounded * healRate);
        const cap = getCityTroopCap(c);
        if (c.troops < cap) {
          c.troops = Math.min(cap, c.troops + healAmt);
        }
        c.wounded = Math.max(0, c.wounded - healAmt);
        healedSum += healAmt;
      }
    }

    if (fac === playerFac) {
      state.starving = starved;
      yieldSummary.gold = facGold;
      yieldSummary.food = facFood;
      yieldSummary.troops = facTroops;
      yieldSummary.upkeepFood = upkeepFood;
      yieldSummary.woundedHealed = healedSum;
    }
  }

  // 2. 駐守內政武將獲得微量功勳並解除戰敗鎖定 + AI 武將自動隨季成長（永不鎖定 branchTalent）
  const playerGens = Object.values(state.generals).filter((g) => g.owner === playerFac);
  const playerMaxGenLv = playerGens.reduce((m, g) => Math.max(m, g.level || 1), 1);
  const isHardFree = !!(state.freeModeModifiers?.besieged || state.freeModeModifiers?.loneCity);
  const aiCap = isHardFree ? 8 : 7;
  const targetAiLv = Math.max(1, Math.min(aiCap, 1 + Math.floor((state.season - 1) / 3), playerMaxGenLv));
  const targetNeutralLv = state.season >= 4 ? Math.max(1, targetAiLv - 1) : 1;

  for (const gs of Object.values(state.generals)) {
    gs.defeatedThisSeason = false;
    if (gs.owner === playerFac && gs.cityId) {
      grantGeneralXp(state, gs.id, 20);
    } else if (gs.owner !== playerFac) {
      const capLv = gs.owner === 'neutral' ? targetNeutralLv : targetAiLv;
      if ((gs.level || 1) < capLv) {
        gs.level = capLv;
        gs.xp = GENERAL_XP_CURVE[Math.min(capLv, GENERAL_MAX_LEVEL)] || 0;
      }
    }
  }

  for (const c of Object.values(state.cities)) {
    if (c.tempFortHpBonusPct) c.tempFortHpBonusPct = 0;
    if (c.isFinalCoalition && c.owner !== playerFac) {
      c.troops = 2500;
      c.wounded = 0;
      c.fortHp = getCityMaxFortHp(state, c);
    }
  }

  // 3. 換季推進（無上限編年史）
  state.season += 1;
  const curRank = RANK_TIERS[state.rankTier || 0] || RANK_TIERS[0];
  state.maxOrders = state.maxOrders || curRank.maxOrders;
  state.orders = state.maxOrders;
  state.activeEffects.foodYieldBonus = 0;
  state.activeEffects.goldYieldBonus = 0;
  if (state.activeEffects.cavBuffSeasons > 0) state.activeEffects.cavBuffSeasons -= 1;
  if (state.activeEffects.arcBuffSeasons > 0) state.activeEffects.arcBuffSeasons -= 1;

  // 3.5. 季末自動刷新 4 階行商市集貨架
  refreshMarketShelf(state, false);

  // 4. 每 2–3 季隨機觸發三國動態二選一抉擇事件（第 3 季起每逢單數或每 2 季）
  let triggeredEvent = null;
  if (state.season >= 3 && state.season % 2 === 1) {
    let pool = DYNAMIC_EVENTS.filter((e) => !state.usedEvents.includes(e.id));
    if (pool.length === 0) {
      state.usedEvents = [];
      pool = DYNAMIC_EVENTS;
    }
    triggeredEvent = pool[Math.floor(Math.random() * pool.length)];
    state.usedEvents.push(triggeredEvent.id);
    state.pendingEvent = triggeredEvent;
  }

  state.logs.unshift(tPair(
    `進入【${getSeasonLabel(state.season)}】：產出 +${yieldSummary.gold}錢 +${yieldSummary.food}糧 -${yieldSummary.upkeepFood}維持糧 +${yieldSummary.troops}兵${yieldSummary.woundedHealed ? `（傷兵康復 +${yieldSummary.woundedHealed}）` : ''}`,
    `${getSeasonLabel(state.season)}: +${yieldSummary.gold}G +${yieldSummary.food}F -${yieldSummary.upkeepFood} Upkeep +${yieldSummary.troops}T${yieldSummary.woundedHealed ? ` (Healed +${yieldSummary.woundedHealed})` : ''}`
  ));
  if (state.logs.length > 36) state.logs.length = 36;

  return {
    type: 'advanced',
    yieldSummary,
    aiLogs,
    triggeredEvent,
    starved: state.starving,
  };
}

export function applyDynamicEventChoice(state, eventId, choiceIdx) {
  const ev = DYNAMIC_EVENTS.find((e) => e.id === eventId);
  if (!ev || !ev.choices[choiceIdx]) return { ok: false, error: tPair('無效選項', 'Invalid choice') };
  const choice = ev.choices[choiceIdx];
  const eff = choice.effect || {};
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];

  if (eff.gold && eff.gold < 0 && tr.gold < Math.abs(eff.gold)) {
    return { ok: false, error: tPair(`銅錢不足（需 ${Math.abs(eff.gold)}，目前 ${tr.gold}）。`, `Not enough Gold (need ${Math.abs(eff.gold)}, have ${tr.gold}).`) };
  }
  if (eff.food && eff.food < 0 && tr.food < Math.abs(eff.food)) {
    return { ok: false, error: tPair(`糧草不足（需 ${Math.abs(eff.food)}，目前 ${tr.food}）。`, `Not enough Food (need ${Math.abs(eff.food)}, have ${tr.food}).`) };
  }

  if (eff.gold) tr.gold = Math.max(0, tr.gold + eff.gold);
  if (eff.food) tr.food = Math.max(0, tr.food + eff.food);
  if (eff.foodYieldBonus) state.activeEffects.foodYieldBonus += eff.foodYieldBonus;
  if (eff.goldYieldBonus) state.activeEffects.goldYieldBonus += eff.goldYieldBonus;
  if (eff.cavBuffSeasons) state.activeEffects.cavBuffSeasons = Math.max(state.activeEffects.cavBuffSeasons, eff.cavBuffSeasons);
  if (eff.arcBuffSeasons) state.activeEffects.arcBuffSeasons = Math.max(state.activeEffects.arcBuffSeasons, eff.arcBuffSeasons);
  if (eff.freeBuildTickets) state.activeEffects.freeBuildTickets += eff.freeBuildTickets;
  if (eff.nextBattleGaugeStart) state.activeEffects.nextBattleGaugeStart = Math.max(state.activeEffects.nextBattleGaugeStart, eff.nextBattleGaugeStart);

  const myCities = getFactionCities(state, fac);
  if (eff.randomCityTroops && myCities.length) {
    const pick = myCities[Math.floor(Math.random() * myCities.length)];
    pick.troops = Math.min(getCityTroopCap(pick), pick.troops + eff.randomCityTroops);
  }
  if (eff.maxCityTroopsDelta && myCities.length) {
    const top = [...myCities].sort((a, b) => b.troops - a.troops)[0];
    top.troops = Math.max(100, top.troops + eff.maxCityTroopsDelta);
  }
  if (eff.healAllWounded) {
    for (const c of myCities) {
      if ((c.wounded || 0) > 0) {
        c.troops = Math.min(getCityTroopCap(c), c.troops + c.wounded);
        c.wounded = 0;
      }
    }
  }
  if (eff.allGeneralXp) {
    for (const gs of getFactionGenerals(state, fac)) {
      grantGeneralXp(state, gs.id, eff.allGeneralXp);
    }
  }

  const evTitle = tData('events', ev.id, 'title', ev.title);
  const cLabel = tData('events', ev.id, `c${choiceIdx}`, choice.label);
  state.pendingEvent = null;
  state.logs.unshift(tPair(`三國政令【${evTitle}】：選擇「${cLabel}」`, `Edict [${evTitle}]: ${cLabel}`));
  return { ok: true, toast: tPair(`已執行【${evTitle}】決策！`, `Executed edict: ${evTitle}`) };
}

export function computeHallOfFameSummary(state) {
  const fac = state.playerFaction;
  const totalBattles = (state.stats.battlesWon || 0) + (state.stats.battlesLost || 0);
  const winRate = totalBattles > 0 ? Math.round((state.stats.battlesWon / totalBattles) * 100) : 100;
  const collectedGenerals = getFactionGenerals(state, fac).map((g) => g.id);
  const myCities = getFactionCities(state, fac);
  const maxPros = Math.max(state.stats.maxCityProsperity || 0, ...myCities.map((c) => getCityTotalBuildingLevels(c) * 100 + c.level * 300));
  return {
    faction: fac,
    factionName: locFac(fac, state),
    seasons: state.season,
    chronicle: getSeasonLabel(state.season),
    winRate,
    battlesWon: state.stats.battlesWon || 0,
    maxCityProsperity: maxPros,
    generalsCount: collectedGenerals.length,
    collectedGenerals,
    unified: state.winnerFaction === fac,
    freeMode: !!state.freeMode,
    modifiers: state.freeModeModifiers || { shuffle: false, besieged: false, lone_city: false, tactics: false },
    earnedSeals: (state.winnerFaction === fac && state.freeMode)
      ? FREE_MODE_MODIFIERS.filter((m) => state.freeModeModifiers?.[m.key]).map((m) => m.id)
      : [],
  };
}

// ================= @DELEGATION: 官階解鎖單城／全國一鍵委任（只耗銅錢與本城AP） =================
export function canUseSingleCityDelegation(state) {
  return (state?.rankTier || 0) >= 1;
}

export function canUseEmpireDelegation(state) {
  return (state?.rankTier || 0) >= 2;
}

function scoreAdjacencyForSlot(grid, r, c, bType) {
  const adj = getAdjacentCells(grid, r, c);
  let score = 0;
  for (const nb of adj) {
    if (!nb || nb.type === 'hall') continue;
    if (bType === 'farm' && (nb.type === 'waterwheel' || nb.type === 'granary')) score += 3;
    else if (bType === 'waterwheel' && nb.type === 'farm') score += 3;
    else if (bType === 'market' && nb.type === 'house') score += 3;
    else if (bType === 'house' && (nb.type === 'market' || nb.type === 'barracks')) score += 2.5;
    else if (bType === 'barracks' && (nb.type === 'forge' || nb.type === 'house' || nb.type === 'beacon')) score += 2.5;
    else if ((bType === 'forge' || bType === 'beacon') && nb.type === 'barracks') score += 2.5;
    else if (bType === 'granary' && nb.type === 'farm') score += 2.5;
  }
  return score;
}

export function delegateCityBuild(state, cityId, policy = 'internal') {
  const city = state?.cities?.[cityId];
  const cName = locCity(city);
  if (!city || city.owner !== state.playerFaction) return { ok: false, error: tPair('無效的城池', 'Invalid city') };
  if (policy === 'rest') {
    return { ok: true, actions: [], spentGold: 0, msg: tPair(`${cName}：休養存資源（保留銅錢與 ${city.ap} AP）`, `${cName}: Rest & Save (kept Gold & ${city.ap} AP)`) };
  }
  if ((city.ap || 0) <= 0) {
    return { ok: false, error: tPair(`${cName} 本季內政 AP 已用盡`, `${cName} has no City AP left`) };
  }

  const fac = state.playerFaction;
  const talent = city.terrainTalent || {};
  let baseList = policy === 'military'
    ? ['barracks', 'forge', 'house', 'beacon', 'granary']
    : ['farm', 'waterwheel', 'market', 'house'];

  // 依據城池地形天賦微調優先權
  if (policy === 'internal') {
    if (talent.marketMult && !talent.farmMult) baseList = ['market', 'house', 'farm', 'waterwheel'];
    else if (talent.houseMult) baseList = ['house', 'market', 'farm', 'waterwheel'];
  }

  const actions = [];
  let guard = 10;
  while ((city.ap || 0) > 0 && guard-- > 0) {
    const gold = state.treasuries[fac].gold;
    // Step 1: 優先升級場上符合方針且等級 < 3 的建築
    let bestUpgrade = null;
    for (let r = 0; r < city.grid.length; r++) {
      for (let c = 0; c < city.grid[r].length; c++) {
        const cell = city.grid[r][c];
        if (!cell || cell.type === 'hall' || cell.type === 'special' || cell.level >= 3) continue;
        const prioIdx = baseList.indexOf(cell.type);
        if (prioIdx === -1) continue;
        const cost = getUpgradeBuildingCost(state, fac, cell.type, cell.level + 1);
        if (gold >= cost) {
          const score = (10 - prioIdx) * 10 - cell.level * 2;
          if (!bestUpgrade || score > bestUpgrade.score) {
            bestUpgrade = { r, c, type: cell.type, nextLv: cell.level + 1, cost, score };
          }
        }
      }
    }
    if (bestUpgrade) {
      const res = upgradeBuilding(state, cityId, bestUpgrade.r, bestUpgrade.c);
      if (res.ok) {
        actions.push(tPair(`升級 ${locBldg(bestUpgrade.type)} Lv.${bestUpgrade.nextLv}`, `Upgraded ${locBldg(bestUpgrade.type)} Lv.${bestUpgrade.nextLv}`));
        continue;
      }
    }

    // Step 2: 在空地尋找「正交相鄰分數最高」且銅錢足夠的建造方案
    let bestBuild = null;
    for (let r = 0; r < city.grid.length; r++) {
      for (let c = 0; c < city.grid[r].length; c++) {
        if (city.grid[r][c] !== null) continue;
        for (let pi = 0; pi < baseList.length; pi++) {
          const bType = baseList[pi];
          const cost = getBuildCost(state, fac, bType);
          if (gold < cost) continue;
          const adjScore = scoreAdjacencyForSlot(city.grid, r, c, bType);
          const tMatchBonus = getTerrainBonusForCell(city, r, c, bType) > 0 ? 18 : 0;
          const totalScore = adjScore * 10 + tMatchBonus + (baseList.length - pi);
          if (!bestBuild || totalScore > bestBuild.score) {
            bestBuild = { r, c, bType, cost, score: totalScore };
          }
        }
      }
    }
    if (bestBuild) {
      const res = buildBuilding(state, cityId, bestBuild.r, bestBuild.c, bestBuild.bType);
      if (res.ok) {
        actions.push(tPair(`建造 ${locBldg(bestBuild.bType)}`, `Built ${locBldg(bestBuild.bType)}`));
        continue;
      }
    }
    break;
  }

  if (actions.length === 0) {
    return { ok: false, error: tPair(`${cName} 銅錢不足或已無合適空地可託管`, `${cName}: Not enough Gold or no valid empty tile.`) };
  }
  return { ok: true, actions, msg: tPair(`${cName} 託管完成：${actions.join('、')}`, `${cName} Auto-Build: ${actions.join(', ')}`) };
}

export function delegateAllCities(state, policy = 'internal') {
  if (!canUseEmpireDelegation(state)) return { ok: false, error: tPair('需晉升【大將軍】（佔領 6 城）方可使用全國一鍵委任', 'Requires Grand General rank (6 cities) for Empire Auto-Build.') };
  if (policy === 'rest') return { ok: true, totalActions: 0, msg: tPair('全國休養方針：保留銅錢與內政 AP', 'Empire Rest Policy: saved Gold & City AP.') };
  const myCities = getFactionCities(state, state.playerFaction);
  let totalActions = 0;
  const summaries = [];
  for (const c of myCities) {
    if ((c.ap || 0) <= 0) continue;
    const res = delegateCityBuild(state, c.id, policy);
    if (res.ok && res.actions.length > 0) {
      totalActions += res.actions.length;
      summaries.push(`${locCity(c)}(${res.actions.length})`);
    }
  }
  if (totalActions === 0) return { ok: false, error: tPair('各城已無剩餘 AP 或銅錢不足', 'No City AP left or not enough Gold.') };
  return { ok: true, totalActions, msg: tPair(`全國委任完成：${summaries.join('、')}`, `Empire Auto-Build done: ${summaries.join(', ')}`) };
}

// ================= 一鍵速戰（戰力 >= 2.0x 跳過戰場直接結算） =================
export function estimateSquadsPower(state, originCityId, squads, isPlayer = true) {
  let total = 0;
  const originCity = originCityId ? state.cities[originCityId] : null;
  const atkPct = (isPlayer && originCity) ? (computeCityOutputs(state, originCity).atkBonusPct || 0) / 100 : 0;
  for (const sq of squads) {
    const unit = UNIT_TYPES[sq.unitType] || UNIT_TYPES.infantry;
    const gm = getGeneralMeta(sq.generalId);
    const gs = state.generals?.[sq.generalId];
    const lvBonus = getGeneralLevelBonus(gs);
    const aptLv = gm?.aptitude?.[unit.baseClass] ?? 2;
    const aptBonus = APTITUDE_LABELS[aptLv]?.bonus || 0;
    const effHp = (sq.troops / 100) * unit.hp100 * (1 + aptBonus) * lvBonus.statMult;
    const effAtk = (sq.troops / 100) * unit.atk100 * (1 + aptBonus) * lvBonus.statMult * (1 + atkPct);
    total += effHp * 0.45 + effAtk * 4.2 + unit.def * 1.1;
  }
  return Math.round(total);
}

function getCounterClassMultiplier(atkClass, defClass, isM4) {
  const wins = (atkClass === 'infantry' && defClass === 'cavalry')
    || (atkClass === 'cavalry' && defClass === 'archer')
    || (atkClass === 'archer' && defClass === 'infantry');
  const loses = (defClass === 'infantry' && atkClass === 'cavalry')
    || (defClass === 'cavalry' && atkClass === 'archer')
    || (defClass === 'archer' && atkClass === 'infantry');
  if (wins) return isM4 ? 1.45 : 1.25;
  if (loses) return isM4 ? 0.75 : 0.85;
  return 1.0;
}

export function canQuickResolveBattle(state, originCityId, targetCityId, squads) {
  const targetCity = state.cities?.[targetCityId];
  if (!targetCity) return { eligible: false, atkPower: 0, defPower: 1, ratio: 0 };
  const isFirstLuoyang = targetCity.id === 'luoyang' && !state.luoyangBossDropped;
  if (isFirstLuoyang || targetCity.isFinalCoalition) {
    return { eligible: false, atkPower: 0, defPower: 1, ratio: 0, blockedBoss: true };
  }
  const isM4 = !!state.freeModeModifiers?.tactics;
  if (isM4 && !isCityScouted(state, targetCityId)) {
    return { eligible: false, atkPower: 0, defPower: 1, ratio: 0, blockedFog: true };
  }
  const enemySquads = buildEnemyDefenderSquads(state, targetCityId);
  // 計算兵種剋制綜合係數（納入速戰戰力比）
  let counterSum = 0;
  let counterCnt = 0;
  for (const ps of squads) {
    const pCls = UNIT_TYPES[ps.unitType]?.baseClass || 'infantry';
    for (const es of enemySquads) {
      const eCls = UNIT_TYPES[es.unitType]?.baseClass || 'infantry';
      counterSum += getCounterClassMultiplier(pCls, eCls, isM4);
      counterCnt += 1;
    }
  }
  const avgCounter = counterCnt > 0 ? (counterSum / counterCnt) : 1.0;
  const atkPower = Math.round(estimateSquadsPower(state, originCityId, squads, true) * avgCounter);
  const fortPower = (targetCity.fortHp || 800) * 0.35;
  const defPower = Math.max(1, estimateSquadsPower(state, targetCityId, enemySquads, false) + fortPower);
  const ratio = atkPower / defPower;
  return { eligible: ratio >= 1.5, atkPower, defPower, ratio, avgCounter };
}

export function executeQuickResolveBattle(state, battleContext) {
  const totalDeployedCommon = battleContext.playerSquads.reduce((s, sq) => s + calcSquadCommonUsed(sq), 0);
  const targetCity = state.cities[battleContext.targetCityId];
  const enemySquads = buildEnemyDefenderSquads(state, battleContext.targetCityId);
  const enemyTotalCommon = enemySquads.reduce((s, sq) => s + calcSquadCommonUsed(sq), 0);

  // 壓倒性勝仗標準戰損（約 8% 總兵力陣亡，其中 30% 轉傷兵）
  const playerLostTotal = Math.max(10, Math.round(totalDeployedCommon * 0.08));
  const playerSurvivingCommon = Math.max(0, totalDeployedCommon - playerLostTotal);
  const ratioSurv = totalDeployedCommon > 0 ? playerSurvivingCommon / totalDeployedCommon : 1;

  const outcome = {
    playerWon: true,
    isQuickResolve: true,
    playerUnits: battleContext.playerSquads.map((sq) => ({
      generalId: sq.generalId,
      unitType: sq.unitType,
      initTroops: sq.troops,
      maxHp: 1000,
      hp: Math.max(50, Math.round(1000 * ratioSurv)),
      alive: true,
    })),
    enemyUnits: enemySquads.map((sq) => ({
      generalId: sq.generalId,
      unitType: sq.unitType,
      initTroops: sq.troops,
      maxHp: 1000,
      hp: 0,
      alive: false,
    })),
    defenderFortHp: 0,
  };
  return resolveBattleResult(state, battleContext, outcome);
}

// ================= v3.3 行商市集、倉庫、三向 0 AP 換裝與消耗品 =================
export function isMarketUnlocked(state) {
  return !!state?.cities;
}

export function getMarketConfig(state) {
  const myCities = getFactionCities(state, state.playerFaction);
  const cityCount = myCities.length;
  const lv2Count = myCities.filter((c) => (c.level || 1) >= 2).length;
  const hasLv3 = myCities.some((c) => (c.level || 1) >= 3);
  const hasT4Hub = myCities.some((c) => ['luoyang', 'changan', 'jianye', 'zitong'].includes(c.id));

  let tier = 1;
  if (hasT4Hub || hasLv3) tier = 4;
  else if (cityCount >= 6 || lv2Count >= 2) tier = 3;
  else if (cityCount >= 3 || lv2Count >= 1) tier = 2;

  const tierMap = {
    1: { slots: 2, goldChance: 0.0, allowBlue: false, maxManualRefresh: 0, hasSecretVault: false },
    2: { slots: 3, goldChance: 0.10, allowBlue: true, maxManualRefresh: 1, hasSecretVault: false },
    3: { slots: 4, goldChance: 0.18, allowBlue: true, maxManualRefresh: 2, hasSecretVault: false },
    4: { slots: 5, goldChance: 0.28, allowBlue: true, maxManualRefresh: 2, hasSecretVault: true },
  };
  const cfg = tierMap[tier];
  const usedRefresh = state.market?.manualRefreshCountThisSeason ?? (state.market?.manualRefreshedThisSeason ? 1 : 0);
  const nextRefreshCost = usedRefresh === 0 ? MARKET_MANUAL_REFRESH_COST : MARKET_MANUAL_REFRESH_COST_2ND;

  return {
    unlocked: true,
    tier,
    lv2Count,
    cityCount,
    slots: cfg.slots,
    goldChance: cfg.goldChance,
    goldPct: Math.round(cfg.goldChance * 100),
    allowBlue: cfg.allowBlue,
    maxManualRefresh: cfg.maxManualRefresh,
    usedRefresh,
    nextRefreshCost,
    hasSecretVault: cfg.hasSecretVault,
    secretVaultUsed: !!state.market?.secretVaultUsedThisSeason,
  };
}

export function refreshMarketShelf(state, isManual = false) {
  if (!state.market) {
    state.market = {
      shelf: [], manualRefreshedThisSeason: false, manualRefreshCountThisSeason: 0,
      secretVaultUsedThisSeason: false, hasNewStock: false, lastRefreshSeason: 0, unrollPlayedSeason: 0,
    };
  }
  const cfg = getMarketConfig(state);
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];

  if (isManual) {
    if (cfg.maxManualRefresh <= 0) {
      return { ok: false, error: tPair('T1 行商暫未開放手動刷新（達 3 城或任一 Lv.2 城解鎖 T2）。', 'Manual refresh unlocks at Market Tier 2 (3 cities or any Lv.2 city).') };
    }
    const used = state.market.manualRefreshCountThisSeason ?? (state.market.manualRefreshedThisSeason ? 1 : 0);
    if (used >= cfg.maxManualRefresh) {
      return { ok: false, error: tPair(`本季手動刷新次數已用盡（${used}/${cfg.maxManualRefresh}）。`, `Manual refreshes exhausted this season (${used}/${cfg.maxManualRefresh}).`) };
    }
    const cost = used === 0 ? MARKET_MANUAL_REFRESH_COST : MARKET_MANUAL_REFRESH_COST_2ND;
    if (tr.gold < cost) {
      return { ok: false, error: tPair(`銅錢不足（本次手動刷新需 ${cost} 銅錢）。`, `Not enough Gold (need ${cost}G).`) };
    }
    tr.gold -= cost;
    state.market.manualRefreshCountThisSeason = used + 1;
    state.market.manualRefreshedThisSeason = true;
  } else {
    state.market.manualRefreshCountThisSeason = 0;
    state.market.manualRefreshedThisSeason = false;
    state.market.secretVaultUsedThisSeason = false;
    state.market.hasNewStock = true;
  }

  const ownedGoldIds = new Set((state.warehouse || []).filter((w) => ITEMS[w.itemId]?.uniquePerRun).map((w) => w.itemId));
  const consumables = ITEM_LIST.filter((i) => i.tier === 'white' && !i.shopExclude);
  const blues = ITEM_LIST.filter((i) => i.tier === 'blue' && !i.shopExclude);
  const golds = ITEM_LIST.filter((i) => i.tier === 'gold' && !i.shopExclude);
  const availGolds = golds.filter((g) => !ownedGoldIds.has(g.id));

  const spawnGold = cfg.goldChance > 0 && availGolds.length > 0 && Math.random() < cfg.goldChance;
  const goldSlotIdx = spawnGold ? Math.floor(Math.random() * cfg.slots) : -1;
  const goldPicked = spawnGold ? availGolds[Math.floor(Math.random() * availGolds.length)] : null;

  const shelf = [];
  for (let i = 0; i < cfg.slots; i++) {
    let picked = null;
    if (i === goldSlotIdx && goldPicked) {
      picked = goldPicked;
    } else if (cfg.allowBlue && Math.random() < 0.55) {
      picked = blues[Math.floor(Math.random() * blues.length)];
    } else {
      picked = consumables[Math.floor(Math.random() * consumables.length)];
    }
    shelf.push({ slotIdx: i, itemId: picked.id, sold: false });
  }

  state.market.shelf = shelf;
  state.market.lastRefreshSeason = state.season;
  return { ok: true, shelf, cfg };
}

export function buySecretVaultItem(state) {
  const cfg = getMarketConfig(state);
  if (!cfg.hasSecretVault) {
    return { ok: false, error: tPair('需達行商 T4（擁有洛陽／長安／建業／梓潼任一，或任一 Lv.3 城）開放秘庫特調。', 'Unlocks at Market Tier 4 (own Luoyang/Changan/Jianye/Zitong or any Lv.3 city).') };
  }
  if (state.market?.secretVaultUsedThisSeason) {
    return { ok: false, error: tPair('本季秘庫特調已使用（每季限 1 次）。', 'Secret Vault already used this season (max 1/season).') };
  }
  const tr = state.treasuries[state.playerFaction];
  if (tr.gold < MARKET_SECRET_VAULT_COST) {
    return { ok: false, error: tPair(`銅錢不足（秘庫特調需 ${MARKET_SECRET_VAULT_COST} 銅錢）。`, `Not enough Gold (need ${MARKET_SECRET_VAULT_COST}G).`) };
  }
  tr.gold -= MARKET_SECRET_VAULT_COST;
  if (!state.market) state.market = { shelf: [], manualRefreshedThisSeason: false, manualRefreshCountThisSeason: 0, secretVaultUsedThisSeason: true, hasNewStock: false, lastRefreshSeason: state.season };
  state.market.secretVaultUsedThisSeason = true;
  const item = grantRandomLegendaryOrTaigong(state);
  return { ok: true, item };
}

export function buyMarketItem(state, slotIdx) {
  const slot = state.market?.shelf?.[slotIdx];
  if (!slot || slot.sold) return { ok: false, error: tPair('此商品已售罄。', 'This item is sold out.') };
  const item = ITEMS[slot.itemId];
  if (!item) return { ok: false, error: tPair('無效商品。', 'Invalid item.') };
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];
  if (tr.gold < item.cost) {
    return { ok: false, error: tPair(`銅錢不足（需 ${item.cost}，目前 ${tr.gold}）。`, `Not enough Gold (need ${item.cost}, have ${tr.gold}).`) };
  }
  if (!Array.isArray(state.warehouse)) state.warehouse = [];
  if (item.uniquePerRun && state.warehouse.some((w) => w.itemId === item.id)) {
    return { ok: false, error: tPair('此傳說級裝備每局限擁 1 件。', 'Legendary gear: limit 1 per campaign.') };
  }

  tr.gold -= item.cost;
  slot.sold = true;

  if (item.type === 'consumable') {
    const existing = state.warehouse.find((w) => w.itemId === item.id);
    if (existing) existing.qty = (existing.qty || 1) + 1;
    else state.warehouse.push({ uid: `c_${item.id}`, itemId: item.id, qty: 1, equippedBy: null });
  } else {
    const uid = `eq_${item.id}_${Date.now()}_${Math.floor(Math.random() * 9999)}`;
    state.warehouse.push({ uid, itemId: item.id, qty: 1, equippedBy: null });
  }
  const iName = tData('items', item.id, 'name', item.name);
  return {
    ok: true,
    toast: tPair(`已購入「${iName}」並存入倉庫（-${item.cost} 銅錢）`, `Purchased "${iName}" (-${item.cost}G) → Warehouse`),
  };
}

export function sellWarehouseItem(state, uid) {
  if (!Array.isArray(state.warehouse)) return { ok: false, error: tPair('倉庫為空。', 'Warehouse is empty.') };
  const idx = state.warehouse.findIndex((w) => w.uid === uid);
  if (idx === -1) return { ok: false, error: tPair('找不到該物品。', 'Item not found.') };
  const entry = state.warehouse[idx];
  const item = ITEMS[entry.itemId];
  if (!item) return { ok: false, error: tPair('無效物品。', 'Invalid item.') };
  if (item.lockedNoSell) return { ok: false, error: tPair('傳說級裝備已鎖定，不可出售。', 'Legendary gear is locked and cannot be sold.') };
  if (item.type === 'consumable' || !item.sellPrice) return { ok: false, error: tPair('消耗品不可出售。', 'Consumables cannot be sold.') };
  if (entry.equippedBy) return { ok: false, error: tPair('此裝備正由武將配戴中，請先卸下再出售。', 'Unequip this item before selling.') };

  state.warehouse.splice(idx, 1);
  state.treasuries[state.playerFaction].gold += item.sellPrice;
  const iName = tData('items', item.id, 'name', item.name);
  return {
    ok: true,
    toast: tPair(`已出售「${iName}」（+${item.sellPrice} 銅錢）`, `Sold "${iName}" (+${item.sellPrice}G)`),
  };
}

export function equipItemToGeneral(state, uid, generalId) {
  const entry = (state.warehouse || []).find((w) => w.uid === uid);
  const gs = state.generals?.[generalId];
  if (!entry || !gs || gs.owner !== state.playerFaction) {
    return { ok: false, error: tPair('無效的裝備或武將。', 'Invalid item or general.') };
  }
  const item = ITEMS[entry.itemId];
  if (!item || item.type !== 'equip') {
    return { ok: false, error: tPair('此物品不可裝備。', 'This item cannot be equipped.') };
  }
  if (entry.equippedBy === generalId) {
    return { ok: true, toast: tPair('該武將已配戴此裝備。', 'Already equipped on this general.') };
  }

  // 若此件裝備原由他將配戴，先卸除原持有者
  if (entry.equippedBy && state.generals[entry.equippedBy]) {
    state.generals[entry.equippedBy].equippedItemId = null;
  }

  // 若目標武將已有裝備，自動互換退回倉庫
  let swappedName = null;
  if (gs.equippedItemId) {
    const prevEntry = state.warehouse.find((w) => w.uid === gs.equippedItemId);
    if (prevEntry) {
      prevEntry.equippedBy = null;
      const prevMeta = ITEMS[prevEntry.itemId];
      swappedName = prevMeta ? tData('items', prevMeta.id, 'name', prevMeta.name) : '';
    }
  }

  entry.equippedBy = generalId;
  gs.equippedItemId = uid;
  const iName = tData('items', item.id, 'name', item.name);
  const gName = locGen(generalId);
  return {
    ok: true,
    swapped: !!swappedName,
    toast: swappedName
      ? tPair(`已為【${gName}】換裝「${iName}」，原裝備「${swappedName}」已退回倉庫（0 AP）`, `Equipped "${iName}" on ${gName}; "${swappedName}" returned to Warehouse (0 AP)`)
      : tPair(`已為【${gName}】裝備「${iName}」（0 AP）`, `Equipped "${iName}" on ${gName} (0 AP)`),
  };
}

export function unequipGeneralItem(state, generalId) {
  const gs = state.generals?.[generalId];
  if (!gs || gs.owner !== state.playerFaction || !gs.equippedItemId) {
    return { ok: false, error: tPair('該武將目前未配戴裝備。', 'This general has no item equipped.') };
  }
  const entry = (state.warehouse || []).find((w) => w.uid === gs.equippedItemId);
  let iName = '';
  if (entry) {
    entry.equippedBy = null;
    const item = ITEMS[entry.itemId];
    iName = item ? tData('items', item.id, 'name', item.name) : '';
  }
  gs.equippedItemId = null;
  return {
    ok: true,
    toast: tPair(`已將「${iName}」自【${locGen(generalId)}】收回倉庫（0 AP）`, `Unequipped "${iName}" from ${locGen(generalId)} (0 AP)`),
  };
}

function consumeWarehouseConsumable(state, itemId) {
  const idx = (state.warehouse || []).findIndex((w) => w.itemId === itemId && (w.qty || 1) > 0);
  if (idx === -1) return false;
  const entry = state.warehouse[idx];
  if ((entry.qty || 1) > 1) entry.qty -= 1;
  else state.warehouse.splice(idx, 1);
  return true;
}

export function useConsumableWine(state, generalId) {
  const gs = state.generals?.[generalId];
  if (!gs || gs.owner !== state.playerFaction) return { ok: false, error: tPair('非我方武將。', 'Invalid general.') };
  if (gs.level >= GENERAL_MAX_LEVEL) return { ok: false, error: tPair('該武將已達最高等級 Lv.10。', 'General is already max Lv.10.') };
  if (!consumeWarehouseConsumable(state, 'c1_wine')) return { ok: false, error: tPair('倉庫中無陳年杜康酒。', 'No Aged Dukang Wine in Warehouse.') };
  const lvUp = grantGeneralXp(state, generalId, 150);
  const gName = locGen(generalId);
  return {
    ok: true,
    lvUp,
    toast: lvUp
      ? tPair(`【${gName}】痛飲陳年杜康酒，+150 經驗並升至 Lv.${lvUp.level}！`, `${gName} drank Aged Dukang Wine (+150 EXP → Lv.${lvUp.level})!`)
      : tPair(`【${gName}】飲用陳年杜康酒，獲得 +150 功勳經驗！`, `${gName} gained +150 Merit EXP!`),
  };
}

export function useConsumableSalve(state, cityId) {
  const city = state.cities?.[cityId];
  if (!city || city.owner !== state.playerFaction) return { ok: false, error: tPair('非我方城池。', 'Not your city.') };
  if ((city.wounded || 0) <= 0) return { ok: false, error: tPair('此城目前無傷兵需要救治。', 'No wounded troops in this city.') };
  if (!consumeWarehouseConsumable(state, 'c2_salve')) return { ok: false, error: tPair('倉庫中無華佗金瘡藥。', 'No Hua Tuo Healing Salve in Warehouse.') };
  const healAmt = Math.max(1, Math.ceil(city.wounded * 0.50));
  const cap = getCityTroopCap(city);
  city.wounded = Math.max(0, city.wounded - healAmt);
  city.troops = Math.min(cap, city.troops + healAmt);
  return {
    ok: true,
    healed: healAmt,
    toast: tPair(`於【${locCity(city)}】施用華佗金瘡藥，立即治癒 ${healAmt} 名傷兵！`, `Used Healing Salve in ${locCity(city)}: healed ${healAmt} wounded!`),
  };
}

export function useConsumableRations(state) {
  if (state.activeEffects?.nextAtkRationsBuff) {
    return { ok: false, error: tPair('急行乾糧袋效果已啟用中，不可疊加。', 'Forced-March Rations already active (cannot stack).') };
  }
  if (!consumeWarehouseConsumable(state, 'c3_rations')) return { ok: false, error: tPair('倉庫中無急行乾糧袋。', 'No Forced-March Rations in Warehouse.') };
  state.activeEffects.nextAtkRationsBuff = true;
  return {
    ok: true,
    toast: tPair('已備妥急行乾糧袋：下次出征行軍糧 -30%、軍糧時限 +5s！', 'Forced-March Rations active: next attack Food -30%, Grain Timer +5s!'),
  };
}


export function useConsumableTaigong(state, generalId) {
  const gs = state.generals?.[generalId];
  if (!gs || gs.owner !== state.playerFaction) return { ok: false, error: tPair('請選擇我方武將。', 'Select one of your generals.') };
  if (gs.level >= GENERAL_MAX_LEVEL) return { ok: false, error: tPair('該武將已達最高等級 Lv.10。', 'General is already max Lv.10.') };
  if (!consumeWarehouseConsumable(state, 'c4_taigong')) return { ok: false, error: tPair('倉庫中沒有太公兵書。', 'No Taigong Art of War in warehouse.') };
  const lvUp = grantGeneralXp(state, generalId, ITEMS.c4_taigong.effect.exp);
  const gName = locGen(generalId);
  return {
    ok: true,
    generalId,
    lvUp,
    toast: lvUp
      ? tPair(`【${gName}】研讀太公兵書，+400 經驗並升至 Lv.${lvUp.level}！`, `${gName} studied Taigong Art of War (+400 EXP → Lv.${lvUp.level})!`)
      : tPair(`【${gName}】研讀太公兵書，獲得 +400 功勳經驗！`, `${gName} gained +400 Merit EXP!`),
  };
}

export function getCapitulationInfo(state, cityId) {
  const city = state.cities?.[cityId];
  const fac = state.playerFaction;
  if (!city || city.owner === fac) return { eligible: false, reason: '' };

  if (city.id === 'luoyang' && !state.luoyangBossDropped) {
    return { eligible: false, reason: tPair('洛陽尚有呂布鎮守，無法勸降', 'Luoyang is held by Lu Bu and cannot capitulate') };
  }
  if (city.isFinalCoalition) {
    return { eligible: false, reason: tPair('天下聯軍死戰到底，無法勸降', 'Grand Coalition fights to the death') };
  }
  if (city.owner !== 'neutral') {
    const enemyCities = getFactionCities(state, city.owner);
    if (enemyCities.length <= 1) {
      return { eligible: false, reason: tPair('敵國最後都城無法勸降', 'Last capital cannot capitulate') };
    }
  }
  if (city.capitulateLockedSeason === state.season) {
    return { eligible: false, reason: tPair('本季勸降已遭拒，需待下季', 'Capitulation rejected this season') };
  }

  const neighbors = (city.neighbors || []).map((nid) => state.cities[nid]).filter(Boolean);
  const adjPlayerCities = neighbors.filter((n) => n.owner === fac);
  if (adjPlayerCities.length === 0) {
    return { eligible: false, reason: tPair('需先與此城相鄰', 'Must border this city') };
  }

  const fullSurround = neighbors.length > 0 && neighbors.every((n) => n.owner === fac);
  const myCitiesCount = getFactionCities(state, fac).length;
  const maxAdjTroops = adjPlayerCities.reduce((m, c) => Math.max(m, c.troops || 0), 0);
  const targetTroops = (city.troops || 0) + (city.wounded || 0);
  const lateOverwhelm = myCitiesCount >= 8 && targetTroops < maxAdjTroops * 0.4;

  if (!fullSurround && !lateOverwhelm) {
    return { eligible: false, reason: tPair('需四面合圍，或我方 ≥ 8 城且敵兵力低於鄰城 40%', 'Requires full encirclement or 8+ cities with target troops < 40% of adjacent city') };
  }

  const stationedEnemy = Object.values(state.generals).filter((g) => g.owner === city.owner && g.cityId === city.id);
  const noEnemyGen = stationedEnemy.length === 0;
  const hasNamedOrMonarch = stationedEnemy.some((g) => GENERALS[g.id]);
  const tripleTroops = maxAdjTroops >= targetTroops * 3;

  let rate = 45;
  if (fullSurround) rate += 20;
  if (noEnemyGen) rate += 15;
  if (tripleTroops) rate += 10;
  if (hasNamedOrMonarch) rate -= 15;
  rate = Math.max(25, Math.min(85, rate));

  const tr = state.treasuries[fac];
  const canAfford = (state.orders || 0) >= 1 && tr.gold >= 200 && tr.food >= 200;

  return {
    eligible: true,
    canAfford,
    rate,
    fullSurround,
    noEnemyGen,
    tripleTroops,
    hasNamedOrMonarch,
    costGold: 200,
    costFood: 200,
    costOrders: 1,
  };
}

export function executeCapitulation(state, cityId) {
  const info = getCapitulationInfo(state, cityId);
  if (!info.eligible) return { ok: false, error: info.reason || tPair('目前不符合勸降條件', 'Not eligible for capitulation') };
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];
  if ((state.orders || 0) < 1) return { ok: false, error: tPair('本季軍令不足（需 1 軍令）', 'Not enough Orders (need 1)') };
  if (tr.gold < 200 || tr.food < 200) return { ok: false, error: tPair('資源不足（需 200 銅錢與 200 糧草）', 'Need 200 Gold and 200 Food') };

  state.orders -= 1;
  tr.gold -= 200;
  tr.food -= 200;

  const city = state.cities[cityId];
  const prevOwner = city.owner;
  const roll = Math.random() * 100;

  if (roll < info.rate) {
    city.owner = fac;
    city.unpacified = false;
    city.ap = 3;
    city.maxAp = 3;
    city.troops = Math.max(100, Math.round((city.troops || 0) * 0.5));
    city.wounded = 0;
    city.fortHp = Math.round(getCityMaxFortHp(state, city) * 0.65);

    const remEnemy = prevOwner !== 'neutral' ? getFactionCities(state, prevOwner).filter((c) => c.id !== city.id) : [];
    const stationed = Object.values(state.generals).filter((g) => g.owner === prevOwner && g.cityId === city.id);
    for (const gs of stationed) {
      if (remEnemy.length === 0 || Math.random() < 0.6) {
        gs.owner = fac;
        gs.cityId = city.id;
        if (gs.level >= 3 && !gs.branchTalent) {
          if (!state.pendingBranchChoices) state.pendingBranchChoices = [];
          if (!state.pendingBranchChoices.includes(gs.id)) state.pendingBranchChoices.push(gs.id);
        }
      } else {
        gs.cityId = remEnemy[0].id;
      }
    }

    state.stats.citiesCaptured = (state.stats.citiesCaptured || 0) + 1;
    state.stats.capitulations = (state.stats.capitulations || 0) + 1;
    const curCount = getFactionCities(state, fac).length;
    if (!state.stats.maxCitiesOwned || curCount > state.stats.maxCitiesOwned) state.stats.maxCitiesOwned = curCount;

    let coalitionCity = null;
    if (curCount === CITIES.length) {
      state.gameOver = true;
      state.winnerFaction = fac;
    } else {
      coalitionCity = checkAndTriggerFinalCoalition(state);
    }

    return { ok: true, success: true, rate: info.rate, city, coalitionCity };
  }

  city.capitulateLockedSeason = state.season;
  city.tempFortHpBonusPct = (city.tempFortHpBonusPct || 0) + 15;
  city.fortHp = Math.min(getCityMaxFortHp(state, city), Math.round((city.fortHp || 1000) * 1.15));
  return { ok: true, success: false, rate: info.rate, city };
}

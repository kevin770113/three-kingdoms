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
} from '../config/data.js';
import { getLang, tData, tPair } from '../config/i18n.js';

function locCity(c) {
  return c ? tData('cities', c.id, 'name', c.name) : '';
}
function locFac(fac) {
  return tData('factions', fac, 'name', FACTIONS[fac]?.name || fac);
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

export function createNewGame(playerFaction = 'wei', options = {}) {
  const cities = {};
  for (const c of CITIES) {
    cities[c.id] = {
      id: c.id,
      name: c.name,
      owner: c.initialOwner,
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
    generals[g.id] = {
      id: g.id,
      owner,
      cityId,
      level: 1,
      xp: 0,
      defeatedThisSeason: false,
    };
  }

  // 自由模式：允許玩家指定額外初始武將進駐首都
  const capId = FACTIONS[playerFaction].capitalId;
  if (options.freeMode && Array.isArray(options.startingGenerals)) {
    for (const gid of options.startingGenerals) {
      if (generals[gid]) {
        generals[gid].owner = playerFaction;
        generals[gid].cityId = capId;
      }
    }
  }

  const treasuries = {
    wei: { gold: 300, food: 300 },
    shu: { gold: 300, food: 300 },
    wu: { gold: 300, food: 300 },
    neutral: { gold: 9999, food: 9999 },
  };

  return {
    version: '3.1',
    playerFaction,
    freeMode: !!options.freeMode,
    season: 1,
    rankTier: 0,
    orders: 3,
    delegationPolicy: 'internal',
    maxOrders: 3,
    selectedCityId: capId,
    cities,
    generals,
    treasuries,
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
    },
    stats: {
      battlesWon: 0,
      battlesLost: 0,
      citiesCaptured: 0,
      maxCityProsperity: 0,
    },
    logs: [
      tPair(
        `初平1年・春：以【${FACTIONS[playerFaction].name}】開啟無時限一統天下霸業！首 3 季為開局休養保護期。`,
        `Yr.1 Spring: Campaign begun as [${locFac(playerFaction)}]! First 3 seasons are opening truce.`
      ),
    ],
    gameOver: false,
    winnerFaction: null,
  };
}

export function getFactionCities(state, faction) {
  return Object.values(state.cities).filter((c) => c.owner === faction);
}

export function getFactionGenerals(state, faction) {
  return Object.values(state.generals).filter((g) => g.owner === faction);
}

export function getAvailableFactionGenerals(state, faction) {
  return Object.values(state.generals).filter((g) => g.owner === faction && !g.defeatedThisSeason);
}

export function getGeneralLevelBonus(genState) {
  const rawLv = Number(genState?.level);
  const lv = Number.isFinite(rawLv) && rawLv >= 1 ? Math.min(GENERAL_MAX_LEVEL, Math.floor(rawLv)) : 1;
  const pct = (lv - 1) * 0.02;
  return {
    level: lv,
    statMult: 1 + pct,
    atkBonus: pct,
    autoEvo: lv >= 4,
    skillEvo: lv >= 4,
    ultEvo: lv >= 7,
  };
}

export function grantGeneralXp(state, generalId, amount) {
  const gs = state.generals[generalId];
  if (!gs || !amount) return null;
  gs.xp = (gs.xp || 0) + Math.round(amount);
  let leveledUp = false;
  while (gs.level < GENERAL_MAX_LEVEL && gs.xp >= GENERAL_XP_CURVE[gs.level + 1]) {
    gs.level += 1;
    leveledUp = true;
  }
  return leveledUp ? { generalId, level: gs.level, name: GENERALS[generalId]?.name || generalId } : null;
}

export function sanitizeGenerals(state) {
  if (!state || !state.generals || !state.cities) return state;
  if (!Array.isArray(state.pendingDefenses)) state.pendingDefenses = [];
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
  }
  for (const g of Object.values(state.generals)) {
    if (typeof g.level !== 'number') g.level = 1;
    if (typeof g.xp !== 'number') g.xp = 0;
    if (typeof g.defeatedThisSeason !== 'boolean') g.defeatedThisSeason = false;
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
  const houseMult = city.terrainTalent?.houseMult || 1.0;
  for (const row of city.grid) {
    for (const cell of row) {
      if (cell && cell.type === 'house') {
        cap += Math.round(BUILDINGS.house.outputs[cell.level - 1] * houseMult);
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
  for (const row of city.grid) {
    for (const cell of row) {
      if (cell && cell.type === 'beacon') {
        bonusPct += BUILDINGS.beacon.outputs[cell.level - 1];
      }
    }
  }
  if (city.owner !== 'neutral' && hasLv3City(state, city.owner, 'hanzhong')) {
    bonusPct += 35;
  }
  const talentMult = city.terrainTalent?.fortHpMult || 1.0;
  return Math.round(base * (1 + bonusPct / 100) * talentMult);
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

export function getCityStationedGenerals(state, cityId) {
  const city = state.cities[cityId];
  if (!city) return [];
  return Object.values(state.generals).filter((g) => g.owner === city.owner && g.cityId === cityId);
}

export function computeCityOutputs(state, city) {
  const fac = city.owner;
  const seasonEff = getSeasonEffect(state.season);
  const hasLiuBei = fac !== 'neutral' && hasGeneral(state, fac, 'liubei');
  const hasSunQuan = fac !== 'neutral' && hasGeneral(state, fac, 'sunquan');
  const hasChengdu3 = fac !== 'neutral' && hasLv3City(state, fac, 'chengdu');
  const hasZitong3 = fac !== 'neutral' && hasLv3City(state, fac, 'zitong');
  const talent = city.terrainTalent || {};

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
  }
  const adjGlobalMult = hasZhuGeLiangStationed ? 1.5 : 1.0;

  let gold = 40;
  let food = 40;
  let troops = 40;
  let atkBonusPct = 0;
  let grainBonusSec = 0;
  let defDefBonusPct = 0;
  let defGaugeBonus = 0;

  for (let r = 0; r < city.grid.length; r++) {
    for (let c = 0; c < city.grid[r].length; c++) {
      const cell = city.grid[r][c];
      if (!cell || cell.type === 'hall' || cell.type === 'special') continue;
      const b = BUILDINGS[cell.type];
      if (!b) continue;
      const val = b.outputs[cell.level - 1];
      const adj = getAdjacentCells(city.grid, r, c);

      if (cell.type === 'farm') {
        // v3.1：良田僅相鄰水車 +25%（最多 4 面），移除良田互疊
        const waterwheels = adj.filter((x) => x.type === 'waterwheel').length;
        const adjStep = 0.25 * (hasLiuBei ? 1.2 : 1.0) * adjGlobalMult;
        food += Math.round(val * (1 + waterwheels * adjStep) * (talent.farmMult || 1.0));
      } else if (cell.type === 'waterwheel') {
        food += val;
      } else if (cell.type === 'market') {
        const houses = adj.filter((x) => x.type === 'house').length;
        const adjStep = 0.25 * (hasLiuBei ? 1.2 : 1.0) * adjGlobalMult;
        let mGold = val * (1 + houses * adjStep) * (talent.marketMult || 1.0);
        if (hasSunQuan) mGold *= 1.25;
        gold += Math.round(mGold);
      } else if (cell.type === 'house') {
        gold += Math.round((b.goldBonus || 40) * (talent.houseMult || 1.0));
      } else if (cell.type === 'barracks') {
        const helpers = adj.filter((x) => x.type === 'forge' || x.type === 'house').length;
        troops += Math.round(val * (1 + helpers * 0.20 * adjGlobalMult) * (talent.barracksMult || 1.0));
      } else if (cell.type === 'forge') {
        atkBonusPct += Math.round(val * (talent.forgeMult || 1.0));
      } else if (cell.type === 'granary') {
        grainBonusSec += val;
        const farms = adj.filter((x) => x.type === 'farm').length;
        food += Math.round(farms * 40 * adjGlobalMult * (talent.granaryMult || 1.0));
      } else if (cell.type === 'beacon') {
        defGaugeBonus += 10;
        const bars = adj.filter((x) => x.type === 'barracks').length;
        defDefBonusPct += Math.round(bars * 8 * adjGlobalMult);
      }
    }
  }

  // 全國、地形、太守與季節倍率
  const allMult = (talent.allYieldMult || 1.0) * (1 + govAllBonus);
  let foodMult = seasonEff.farmMult * allMult * (1 + govFarmBonus);
  let goldMult = seasonEff.taxMult * allMult * (1 + govMarketBonus);
  let troopsMult = seasonEff.barracksMult * allMult * (1 + govBarracksBonus);

  if (hasChengdu3) foodMult *= 1.30;
  if (hasZitong3) goldMult *= 1.25;
  if (fac === state.playerFaction) {
    foodMult *= (1 + (state.activeEffects.foodYieldBonus || 0));
    goldMult *= (1 + (state.activeEffects.goldYieldBonus || 0));
  }

  gold = Math.max(0, Math.round(gold * goldMult));
  food = Math.max(0, Math.round(food * foodMult));
  troops = Math.max(0, Math.round(troops * troopsMult));

  return {
    gold,
    food,
    troops,
    atkBonusPct: Math.min(20, atkBonusPct),
    grainBonusSec: Math.min(6, grainBonusSec),
    defDefBonusPct,
    defGaugeBonus,
  };
}

export function computeFactionTotalUpkeep(state, faction) {
  const cities = getFactionCities(state, faction);
  let totalTroops = 0;
  for (const c of cities) totalTroops += (c.troops || 0) + (c.wounded || 0);
  const taxable = Math.max(0, totalTroops - 500);
  return { totalTroops, upkeepFood: Math.round((taxable * 6) / 100) };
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
  city.fortHp = getCityMaxFortHp(state, city);
  city.ap -= 1;

  const spec = nextLv === 3 ? SPECIAL_BUILDINGS[city.id] : null;
  return {
    ok: true,
    nextLv,
    spec,
    toast: spec
      ? tPair(`${cName}擴建至 Lv.3！已解鎖名城奇觀「${locSpec(city.id)}」，請於空地建造啟用！`, `${cName} upgraded to Lv.3! Unique Wonder "${locSpec(city.id)}" unlocked—build it on an empty tile!`)
      : tPair(`${cName}擴建至 Lv.${nextLv}！`, `${cName} upgraded to Lv.${nextLv}!`),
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
  const space = cap - to.troops;
  if (space <= 0) return { ok: false, error: tPair(`${locCity(to)}兵力已達上限（${cap}）。`, `${locCity(to)} troop cap reached (${cap}).`) };
  const actual = Math.min(qty, space);
  from.troops -= actual;
  to.troops += actual;
  return { ok: true, toast: tPair(`調兵 ${actual}（${locCity(from)} → ${locCity(to)}，0 AP）`, `Transferred ${actual} troops (${locCity(from)} → ${locCity(to)}, 0 AP)`) };
}

export function assignGeneral(state, generalId, cityId) {
  const g = state.generals[generalId];
  const city = state.cities[cityId];
  if (!g || g.owner !== state.playerFaction) return { ok: false, error: tPair('非我方武將。', 'General not owned.') };
  if (!city || city.owner !== state.playerFaction) return { ok: false, error: tPair('非我方城池。', 'City not owned.') };
  g.cityId = cityId;
  return { ok: true, toast: tPair(`${locGen(generalId)}已進駐【${locCity(city)}】擔任太守（0 AP）`, `${locGen(generalId)} stationed as Governor of ${locCity(city)} (0 AP)`) };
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
  let total = 0;
  for (const s of squads) {
    const u = UNIT_TYPES[s.unitType];
    if (!u) continue;
    const per100 = isAttack ? u.atkFoodPer100 : u.defFoodPer100;
    total += (s.troops / 100) * per100;
  }
  if (isAttack && state) {
    const seasonEff = getSeasonEffect(state.season);
    total *= seasonEff.atkFoodMult;
    const origin = state.cities[originCityId];
    if (origin?.terrainTalent?.marchFoodMult) total *= origin.terrainTalent.marchFoodMult;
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
    seenGen.add(s.generalId);
    const u = UNIT_TYPES[s.unitType];
    if (!u) return { ok: false, error: tPair('無效兵種。', 'Invalid unit type.') };
    if (u.isSpecial && !unlocked.has(u.id)) return { ok: false, error: tPair(`尚未解鎖特殊兵種「${u.name}」。`, `Elite unit "${tData('units', u.id, 'name', u.name)}" not unlocked yet.`) };
    if (s.troops < 100) return { ok: false, error: tPair('每位出戰武將至少須配置 100 兵力。', 'Each squad needs at least 100 troops.') };
    totalCommon += calcSquadCommonUsed(s);
  }
  const availableTroops = isAttack ? city.troops : (city.troops + (city.wounded || 0));
  if (totalCommon > availableTroops) {
    return { ok: false, error: tPair(`${locCity(city)}可用兵力不足（需求 ${totalCommon}，目前 ${availableTroops}）。`, `Not enough troops in ${locCity(city)} (need ${totalCommon}, have ${availableTroops}).`) };
  }
  const foodCost = calcBattleFoodCost(state, originCityId, squads, isAttack);
  if (isAttack && state.treasuries[fac].food < foodCost) {
    return { ok: false, error: tPair(`國庫糧草不足以出征（需 ${foodCost}，目前 ${state.treasuries[fac].food}）。`, `Not enough Food to march (need ${foodCost}, have ${state.treasuries[fac].food}).`) };
  }
  return { ok: true, totalCommon, foodCost };
}

export function buildEnemyDefenderSquads(state, targetCityId) {
  const city = state.cities[targetCityId];
  const fac = city.owner;
  const totalTroops = Math.max(100, (city.troops || 0) + (city.wounded || 0));

  if (fac === 'neutral') {
    if (city.id === 'luoyang') {
      return [
        { generalId: 'lubu', unitType: 'cavalry', troops: Math.round(totalTroops * 0.55) },
        { generalId: 'npc_deputy_1', unitType: 'infantry', troops: Math.round(totalTroops * 0.25) },
        { generalId: 'npc_deputy_2', unitType: 'archer', troops: Math.max(100, totalTroops - Math.round(totalTroops * 0.80)) },
      ];
    }
    if (city.id === 'changan') {
      return [
        { generalId: 'zhaoyun', unitType: 'cavalry', troops: Math.round(totalTroops * 0.60) },
        { generalId: 'npc_deputy_1', unitType: 'infantry', troops: Math.max(100, totalTroops - Math.round(totalTroops * 0.60)) },
      ];
    }
    if (city.id === 'xiangyang') {
      return [
        { generalId: 'huangyueying', unitType: 'archer', troops: Math.round(totalTroops * 0.55) },
        { generalId: 'npc_deputy_1', unitType: 'infantry', troops: Math.max(100, totalTroops - Math.round(totalTroops * 0.55)) },
      ];
    }
    if (totalTroops >= 400) {
      const p1 = Math.round(totalTroops * 0.38);
      const p2 = Math.round(totalTroops * 0.32);
      const p3 = Math.max(100, totalTroops - p1 - p2);
      return [
        { generalId: 'npc_deputy_1', unitType: 'infantry', troops: p1 },
        { generalId: 'npc_deputy_2', unitType: 'cavalry', troops: p2 },
        { generalId: 'npc_deputy_3', unitType: 'archer', troops: p3 },
      ];
    }
    if (totalTroops >= 250) {
      const p1 = Math.round(totalTroops * 0.55);
      const p2 = Math.max(100, totalTroops - p1);
      return [
        { generalId: 'npc_deputy_1', unitType: 'infantry', troops: p1 },
        { generalId: 'npc_deputy_2', unitType: 'archer', troops: p2 },
      ];
    }
    return [{ generalId: 'npc_deputy_1', unitType: 'infantry', troops: totalTroops }];
  }

  const stationedGens = Object.values(state.generals).filter((g) => g.owner === fac && g.cityId === targetCityId);
  const deployCap = getDeployLimit(state, fac);
  const maxByTroops = Math.max(1, Math.min(deployCap, Math.floor(totalTroops / 150) || 1));
  const chosenIds = stationedGens.slice(0, maxByTroops).map((g) => g.id);
  let npcIdx = 0;
  while (chosenIds.length < maxByTroops && npcIdx < NPC_LIEUTENANT_IDS.length) {
    chosenIds.push(NPC_LIEUTENANT_IDS[npcIdx++]);
  }
  const count = Math.max(1, chosenIds.length);
  const per = Math.max(100, Math.floor(totalTroops / count));
  const classes = ['infantry', 'archer', 'cavalry', 'infantry', 'archer'];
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
  const playerWounded = Math.round(playerCommonLost * 0.30);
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
          lines.push(isFactionEliminated
            ? `【${FACTIONS[prevOwner].name}】覆滅，名將【${gMeta.name}】無處可退，率部歸降！`
            : `名將歸心！成功招降【${gMeta.name}】（機率 ${Math.round(chance * 100)}%）並進駐${targetCity.name}！`);
        } else if (remainingPrevCities.length > 0) {
          const retreatCity = remainingPrevCities.sort((a, b) => b.level - a.level || b.troops - a.troops)[0];
          gs.cityId = retreatCity.id;
          lines.push(`招降失敗（機率 ${Math.round(chance * 100)}%），【${gMeta.name}】突圍撤回【${retreatCity.name}】！`);
        } else {
          lines.push(`【${gMeta.name}】婉拒招降，仍隱於【${targetCity.name}】待機。`);
        }
      }

      if (getFactionCities(state, fac).length === CITIES.length) {
        state.gameOver = true;
        state.winnerFaction = fac;
        lines.push('天下歸一！你已率領墨甲大軍一統十二名城！');
      }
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
      lines.push(`【${targetCity.name}】失守，落入${FACTIONS[enemyFac].name}之手！`);
      if (myRemaining.length === 0) {
        state.gameOver = true;
        state.winnerFaction = enemyFac;
        lines.push('我方所有城池皆已淪陷，霸業中斷！');
      }
    }
  }

  for (const lv of levelUps) {
    lines.push(`武將進階！【${lv.name}】升至 Lv.${lv.level}${lv.level === 4 ? '（自動技強化解鎖！）' : lv.level === 7 ? '（主將大絕進化解鎖！）' : ''}`);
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
  const aiFactions = ['wei', 'shu', 'wu'].filter((f) => f !== playerFac);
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
      aiLogs.push(`${FACTIONS[fac].name}趁嚴寒冬休，加緊屯田整軍。`);
      continue;
    }

    // 第 1–3 季保護期：只打自家後院中立城或種田
    if (state.season <= 3) {
      let acted = false;
      for (const bid of FACTIONS[fac].backyard) {
        const target = state.cities[bid];
        if (!target || target.owner !== 'neutral') continue;
        const origin = myCities.find((c) => c.neighbors.includes(bid) && c.troops >= target.troops * 1.15);
        if (origin) {
          origin.troops = Math.max(150, origin.troops - Math.round(target.troops * 0.55));
          target.owner = fac;
          target.troops = Math.max(250, Math.round(origin.troops * 0.5));
          target.fortHp = getCityMaxFortHp(state, target);
          aiLogs.push(`${FACTIONS[fac].name}攻下中立城【${target.name}】。`);
          acted = true;
          break;
        }
      }
      if (!acted) {
        runAiDomestic(state, fac);
        aiLogs.push(`${FACTIONS[fac].name}致力內政開墾與徵兵。`);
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
      aiLogs.push(`${FACTIONS[fac].name}進行內政擴建與蓄勢。`);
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
      aiLogs.push(`${FACTIONS[fac].name}自【${best.origin.name}】出兵 ${sendTroops}，進犯我方【${best.target.name}】！`);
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
        aiLogs.push(`${FACTIONS[fac].name}攻克${prevOwner === 'neutral' ? '中立城' : FACTIONS[prevOwner].name}【${target.name}】！`);
      } else {
        origin.troops = Math.max(150, origin.troops - Math.round(send * 0.45));
        target.troops = Math.max(120, target.troops - Math.round(send * 0.35));
        aiLogs.push(`${FACTIONS[fac].name}攻打【${target.name}】失利撤軍。`);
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
  const yieldSummary = { gold: 0, food: 0, troops: 0, upkeepFood: 0, woundedHealed: 0 };

  // 1. 全國所有勢力換季結算產出、城防修復、未安撫解除、傷兵康復與維持費
  for (const fac of ['wei', 'shu', 'wu']) {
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
        c.troops = Math.min(cap, c.troops + healAmt);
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

  // 2. 駐守內政武將獲得微量功勳並解除戰敗鎖定
  for (const gs of Object.values(state.generals)) {
    gs.defeatedThisSeason = false;
    if (gs.owner === playerFac && gs.cityId) {
      grantGeneralXp(state, gs.id, 20);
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
  if (!ev || !ev.choices[choiceIdx]) return { ok: false, error: '無效選項' };
  const choice = ev.choices[choiceIdx];
  const eff = choice.effect || {};
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];

  if (eff.gold && eff.gold < 0 && tr.gold < Math.abs(eff.gold)) {
    return { ok: false, error: `銅錢不足（需 ${Math.abs(eff.gold)}，目前 ${tr.gold}）。` };
  }
  if (eff.food && eff.food < 0 && tr.food < Math.abs(eff.food)) {
    return { ok: false, error: `糧草不足（需 ${Math.abs(eff.food)}，目前 ${tr.food}）。` };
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
    factionName: FACTIONS[fac].name,
    seasons: state.season,
    chronicle: getSeasonLabel(state.season),
    winRate,
    battlesWon: state.stats.battlesWon || 0,
    maxCityProsperity: maxPros,
    generalsCount: collectedGenerals.length,
    collectedGenerals,
    unified: state.winnerFaction === fac,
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
          const totalScore = adjScore * 10 + (baseList.length - pi);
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

export function canQuickResolveBattle(state, originCityId, targetCityId, squads) {
  const targetCity = state.cities?.[targetCityId];
  if (!targetCity) return { eligible: false, atkPower: 0, defPower: 1, ratio: 0 };
  const atkPower = estimateSquadsPower(state, originCityId, squads, true);
  const enemySquads = buildEnemyDefenderSquads(state, targetCityId);
  const fortPower = (targetCity.fortHp || 800) * 0.35;
  const defPower = Math.max(1, estimateSquadsPower(state, targetCityId, enemySquads, false) + fortPower);
  const ratio = atkPower / defPower;
  return { eligible: ratio >= 2.0, atkPower, defPower, ratio };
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

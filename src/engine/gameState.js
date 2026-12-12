/**
 * 《墨甲三國》核心大戰略與內政引擎（純邏輯、支援雲端無頭測試）
 */
import {
  FACTIONS, CITIES, GENERALS, MVP_GENERAL_IDS, NPC_LIEUTENANT_IDS, BUILDINGS,
  SPECIAL_BUILDINGS, CITY_LEVEL_CONFIG, UNIT_TYPES, SEASON_EVENTS, MAX_SEASONS,
} from '../config/data.js';

export function getSeasonLabel(season) {
  const year = Math.floor((season - 1) / 4) + 1;
  const q = ['春', '夏', '秋', '冬'][(season - 1) % 4];
  return `第 ${season} 季（初平${year}年・${q}）`;
}

export function createNewGame(playerFaction = 'wei') {
  const cities = {};
  for (const c of CITIES) {
    // 4x4 grid stored as 16 slots keyed by (r, c); slot (0,0) is Main Hall ('hall')
    const grid = {};
    grid['0,0'] = { type: 'hall', level: 1, invested: 0 };
    cities[c.id] = {
      ...c,
      owner: c.initialOwner,
      level: 1,
      troops: c.initTroops,
      fortHp: c.initFortHp,
      grid,
      firstCapturedByPlayer: c.initialOwner === playerFaction,
      upgradeLockedSeason: 0,
    };
  }

  // Initialize 6 MVP generals
  const generals = {};
  for (const gid of MVP_GENERAL_IDS) {
    const g = GENERALS[gid];
    let owner = 'neutral';
    let cityId = null;
    if (gid === 'caocao') { owner = 'wei'; cityId = 'xuchang'; }
    else if (gid === 'liubei') { owner = 'shu'; cityId = 'chengdu'; }
    else if (gid === 'sunquan') { owner = 'wu'; cityId = 'jianye'; }
    else if (gid === 'zhaoyun') { owner = 'neutral'; cityId = 'changan'; }
    else if (gid === 'lubu') { owner = 'neutral'; cityId = 'luoyang'; }
    else if (gid === 'huangyueying') { owner = 'neutral'; cityId = 'xiangyang'; }
    generals[gid] = {
      id: gid,
      owner,
      cityId,
    };
  }

  // Faction treasuries (player + AI)
  const treasuries = {
    wei: { gold: 400, food: 300 },
    shu: { gold: 400, food: 300 },
    wu: { gold: 400, food: 300 },
  };

  return {
    version: '1.5-phase1a',
    playerFaction,
    season: 1,
    ap: 3,
    maxAp: 3,
    seasonActionChosen: null, // null | 'domestic' | 'attack'
    cities,
    generals,
    treasuries,
    usedEventIds: [],
    activeEffects: {
      foodMult: 1,
      marketMult: 1,
      cavalryBuffSeasons: 0,
      archerBuffSeasons: 0,
      freeBuildTickets: 0,
      nextBattleGaugeStart: 0,
      attackFoodTimeDelta: 0,
    },
    stats: {
      battlesWon: 0,
      battlesLost: 0,
      citiesCaptured: 0,
      generalsRecruited: 1,
      totalGoldEarned: 400,
    },
    gameOver: null, // null | { victory: boolean, reason: string, ranking: Array }
    log: [`你選擇了【${FACTIONS[playerFaction].name}】，自${cities[FACTIONS[playerFaction].capitalId].name}起兵爭霸天下！`],
  };
}

export function getFactionCities(state, faction) {
  return Object.values(state.cities).filter((c) => c.owner === faction);
}

export function getFactionGenerals(state, faction) {
  return Object.values(state.generals).filter((g) => g.owner === faction);
}

/**
 * 修正舊存檔或任何異常狀態下「武將駐守城池與其歸屬勢力不符」的情況
 */
export function sanitizeGenerals(state) {
  if (!state || !state.generals || !state.cities) return;
  for (const g of Object.values(state.generals)) {
    const city = state.cities[g.cityId];
    if (g.owner === 'neutral') continue;
    if (city && city.owner === g.owner) continue;
    const ownedCities = getFactionCities(state, g.owner)
      .sort((a, b) => (b.level - a.level) || (b.troops - a.troops));
    if (ownedCities.length > 0) {
      g.cityId = ownedCities[0].id;
    } else {
      // 該勢力已無城池，歸降玩家主城避免憑空消失
      const pCities = getFactionCities(state, state.playerFaction);
      if (pCities.length > 0) {
        g.owner = state.playerFaction;
        g.cityId = pCities[0].id;
      }
    }
  }
}

export function hasGeneral(state, faction, generalId) {
  return state.generals[generalId]?.owner === faction;
}

export function hasLv3City(state, faction, cityId) {
  const c = state.cities[cityId];
  return Boolean(c && c.owner === faction && c.level >= 3);
}

export function getCityGridDims(level) {
  const cfg = CITY_LEVEL_CONFIG[level] || CITY_LEVEL_CONFIG[1];
  return { rows: cfg.rows, cols: cfg.cols };
}

export function getCityTotalBuildingLevels(city) {
  let sum = 0;
  for (const [k, cell] of Object.entries(city.grid)) {
    if (k === '0,0' || !cell || cell.type === 'hall') continue;
    sum += cell.level || 0;
  }
  return sum;
}

export function getCityTroopCap(city) {
  const cfg = CITY_LEVEL_CONFIG[city.level] || CITY_LEVEL_CONFIG[1];
  let cap = cfg.baseTroopCap;
  for (const cell of Object.values(city.grid)) {
    if (cell && cell.type === 'house') {
      cap += BUILDINGS.house.outputs[cell.level - 1];
    }
  }
  return cap;
}

export function getCityMaxFortHp(state, city) {
  let base;
  if (city.owner === 'neutral') {
    base = city.initFortHp;
  } else {
    base = (CITY_LEVEL_CONFIG[city.level] || CITY_LEVEL_CONFIG[1]).fortHp;
  }
  let pctBonus = 0;
  for (const cell of Object.values(city.grid)) {
    if (cell && cell.type === 'beacon') {
      pctBonus += BUILDINGS.beacon.outputs[cell.level - 1] / 100;
    }
  }
  if (city.owner !== 'neutral' && hasLv3City(state, city.owner, 'hanzhong')) {
    pctBonus += 0.35;
  }
  return Math.round(base * (1 + pctBonus));
}

function getAdjacentCells(city, r, c) {
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const res = [];
  for (const [dr, dc] of dirs) {
    const cell = city.grid[`${r + dr},${c + dc}`];
    if (cell && cell.type !== 'hall') res.push(cell);
  }
  return res;
}

/**
 * 嚴格遵守 GDD v1.5 單向相鄰去重規則計算單城每季產出與戰鬥加成
 */
export function computeCityOutputs(state, city) {
  const faction = city.owner;
  const isPlayer = faction === state.playerFaction;
  const liubeiBonus = faction !== 'neutral' && hasGeneral(state, faction, 'liubei') ? 0.20 : 0;
  const sunquanMarketBonus = faction !== 'neutral' && hasGeneral(state, faction, 'sunquan') ? 0.25 : 0;
  const chengduFoodBonus = faction !== 'neutral' && hasLv3City(state, faction, 'chengdu') ? 0.30 : 0;
  const zitongGoldBonus = faction !== 'neutral' && hasLv3City(state, faction, 'zitong') ? 0.25 : 0;

  let gold = 40; // 主府基礎稅收
  let food = 40; // 主府基礎糧收
  let troops = 40; // 主府基礎徵兵
  let cityAtkBonus = 0;
  let cityFoodTimeBonus = 0;
  let cityDefDefenseBonus = 0;
  let cityDefenseGaugeBonus = 0;

  for (const [key, cell] of Object.entries(city.grid)) {
    if (!cell || cell.type === 'hall') continue;
    const [r, c] = key.split(',').map(Number);
    const adj = getAdjacentCells(city, r, c);
    const b = BUILDINGS[cell.type];
    if (!b) continue;
    const val = b.outputs[cell.level - 1];

    if (cell.type === 'farm') {
      // 良田單向結算相鄰水車或良田 +25%
      const adjCount = adj.filter((a) => a.type === 'waterwheel' || a.type === 'farm').length;
      const adjMult = 1 + adjCount * (0.25 * (1 + liubeiBonus));
      food += Math.round(val * adjMult);
    } else if (cell.type === 'waterwheel') {
      // 水車本身產糧；對良田加成已由良田單向結算，絕不重複計算
      food += val;
    } else if (cell.type === 'market') {
      // 市集單向結算相鄰民居 +25%
      const adjHouse = adj.filter((a) => a.type === 'house').length;
      const adjMult = 1 + adjHouse * (0.25 * (1 + liubeiBonus));
      const marketMult = 1 + sunquanMarketBonus + (isPlayer ? (state.activeEffects.marketMult - 1) : 0);
      gold += Math.round(val * adjMult * marketMult);
    } else if (cell.type === 'house') {
      gold += b.goldBonus;
    } else if (cell.type === 'barracks') {
      // 兵營單向結算相鄰鍛造坊或民居 +20%
      const adjCount = adj.filter((a) => a.type === 'forge' || a.type === 'house').length;
      const adjMult = 1 + adjCount * 0.20;
      troops += Math.round(val * adjMult);
    } else if (cell.type === 'forge') {
      cityAtkBonus += val / 100;
    } else if (cell.type === 'granary') {
      cityFoodTimeBonus += val;
      const adjFarm = adj.filter((a) => a.type === 'farm').length;
      food += adjFarm * 40;
    } else if (cell.type === 'beacon') {
      cityDefenseGaugeBonus += 10;
      const adjBarracks = adj.filter((a) => a.type === 'barracks').length;
      cityDefDefenseBonus += adjBarracks * 0.08;
    }
  }

  // 全國倍率
  const globalFoodMult = (1 + chengduFoodBonus) * (isPlayer ? state.activeEffects.foodMult : 1);
  const globalGoldMult = 1 + zitongGoldBonus;
  food = Math.max(0, Math.round(food * globalFoodMult));
  gold = Math.max(0, Math.round(gold * globalGoldMult));

  return {
    gold,
    food,
    troops,
    troopCap: getCityTroopCap(city),
    atkBonus: Math.min(0.20, cityAtkBonus),
    foodTimeBonus: Math.min(6, cityFoodTimeBonus),
    defenseDefBonus: cityDefDefenseBonus,
    defenseGaugeBonus: cityDefenseGaugeBonus,
  };
}

export function getCostDiscount(state, faction) {
  return hasGeneral(state, faction, 'huangyueying') ? 0.80 : 1.0;
}

export function getBuildCost(state, faction, buildingId) {
  const b = BUILDINGS[buildingId];
  if (!b) return 9999;
  if (faction === state.playerFaction && state.activeEffects.freeBuildTickets > 0) return 0;
  return Math.round(b.baseCost * getCostDiscount(state, faction));
}

export function getUpgradeBuildingCost(state, faction, buildingId, nextLevel) {
  const b = BUILDINGS[buildingId];
  const mult = nextLevel === 2 ? 1.5 : 2.5;
  return Math.round(b.baseCost * mult * getCostDiscount(state, faction));
}

export function getCityUpgradeCost(state, faction, nextLevel) {
  const cfg = CITY_LEVEL_CONFIG[nextLevel];
  const disc = getCostDiscount(state, faction);
  return {
    gold: Math.round(cfg.goldCost * disc),
    food: Math.round(cfg.foodCost * disc),
    reqLevels: cfg.upgradeReqLevels,
  };
}

export function buildBuilding(state, cityId, r, c, buildingId) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  if (!city || city.owner !== fac) return { ok: false, error: '無法於非我方城池建造。' };
  if (state.seasonActionChosen === 'attack') return { ok: false, error: '本季已發動攻城，無法執行內政。' };
  if (state.ap <= 0) return { ok: false, error: '本季內政行動點（AP）已耗盡，請點「結束本季」。' };

  const dims = getCityGridDims(city.level);
  if (r < 0 || c < 0 || r >= dims.rows || c >= dims.cols) return { ok: false, error: '超出城池可用地塊範圍。' };
  const key = `${r},${c}`;
  if (city.grid[key]) return { ok: false, error: '該地塊已有建築。' };

  const cost = getBuildCost(state, fac, buildingId);
  const tr = state.treasuries[fac];
  if (tr.gold < cost) return { ok: false, error: `銅錢不足（需 ${cost} 銅錢，目前 ${tr.gold}）。` };

  const usedTicket = cost === 0 && state.activeEffects.freeBuildTickets > 0;
  if (usedTicket) state.activeEffects.freeBuildTickets -= 1;
  else tr.gold -= cost;

  city.grid[key] = { type: buildingId, level: 1, invested: cost };
  state.ap -= 1;
  state.seasonActionChosen = 'domestic';
  const b = BUILDINGS[buildingId];
  return {
    ok: true,
    toast: `已在${city.name}建造【${b.name} Lv.1】${usedTicket ? '（使用免費建築券）' : `（-${cost} 銅錢）`}｜剩餘 ${state.ap} AP`,
  };
}

export function upgradeBuilding(state, cityId, r, c) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  if (!city || city.owner !== fac) return { ok: false, error: '無法操作非我方城池。' };
  if (state.seasonActionChosen === 'attack') return { ok: false, error: '本季已發動攻城。' };
  if (state.ap <= 0) return { ok: false, error: '本季 AP 已耗盡。' };

  const cell = city.grid[`${r},${c}`];
  if (!cell || cell.type === 'hall') return { ok: false, error: '此格無可升級建築。' };
  if (cell.level >= 3) return { ok: false, error: '此建築已達最高 Lv.3。' };
  if (cell.level >= city.level) return { ok: false, error: `建築等級不可超過城池等級（目前城池 Lv.${city.level}），請先擴建城池！` };

  const nextLv = cell.level + 1;
  const cost = getUpgradeBuildingCost(state, fac, cell.type, nextLv);
  const tr = state.treasuries[fac];
  if (tr.gold < cost) return { ok: false, error: `銅錢不足（升級需 ${cost} 銅錢，目前 ${tr.gold}）。` };

  tr.gold -= cost;
  cell.level = nextLv;
  cell.invested = (cell.invested || 0) + cost;
  state.ap -= 1;
  state.seasonActionChosen = 'domestic';
  const b = BUILDINGS[cell.type];
  return {
    ok: true,
    toast: `${city.name}【${b.name}】升至 Lv.${nextLv}（-${cost} 銅錢）｜剩餘 ${state.ap} AP`,
  };
}

export function demolishBuilding(state, cityId, r, c) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  if (!city || city.owner !== fac) return { ok: false, error: '無法操作非我方城池。' };
  const key = `${r},${c}`;
  const cell = city.grid[key];
  if (!cell || cell.type === 'hall') return { ok: false, error: '主府不可拆除。' };

  const refund = Math.floor((cell.invested || BUILDINGS[cell.type].baseCost) * 0.5);
  state.treasuries[fac].gold += refund;
  const bName = BUILDINGS[cell.type].name;
  delete city.grid[key];
  return {
    ok: true,
    toast: `已免費拆除【${bName}】，退還 +${refund} 銅錢（不耗 AP）`,
  };
}

export function upgradeCity(state, cityId) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  if (!city || city.owner !== fac) return { ok: false, error: '無法升階非我方城池。' };
  if (state.seasonActionChosen === 'attack') return { ok: false, error: '本季已發動攻城。' };
  if (state.ap <= 0) return { ok: false, error: '本季 AP 已耗盡。' };
  if (city.level >= 3) return { ok: false, error: `${city.name}已達最高 Lv.3 核心名城！` };
  if (city.upgradeLockedSeason === state.season) {
    return { ok: false, error: `${city.name}本季遭細作縱火，無法擴地升階！` };
  }

  const nextLv = city.level + 1;
  const totalLv = getCityTotalBuildingLevels(city);
  const cost = getCityUpgradeCost(state, fac, nextLv);
  if (totalLv < cost.reqLevels) {
    return { ok: false, error: `本城建築總等級不足（需 >= ${cost.reqLevels}，目前 ${totalLv}）。` };
  }
  const tr = state.treasuries[fac];
  if (tr.gold < cost.gold || tr.food < cost.food) {
    return { ok: false, error: `資源不足（需 ${cost.gold} 銅錢＋${cost.food} 糧草）。` };
  }

  tr.gold -= cost.gold;
  tr.food -= cost.food;
  city.level = nextLv;
  city.fortHp = getCityMaxFortHp(state, city);
  state.ap -= 1;
  state.seasonActionChosen = 'domestic';

  const spec = nextLv === 3 ? SPECIAL_BUILDINGS[city.id] : null;
  const specText = spec
    ? `\n\n【名城解鎖】免費啟用專屬建築：【${spec.name}】\n${spec.desc}`
    : '';
  const dims = getCityGridDims(nextLv);
  return {
    ok: true,
    modal: {
      title: `【城池升階】${city.name}升階為 Lv.${nextLv}！`,
      body: `城池版圖擴張至 ${dims.rows}×${dims.cols}，主堡血量提升至 ${city.fortHp}，基礎兵力上限升至 ${CITY_LEVEL_CONFIG[nextLv].baseTroopCap}！${specText}`,
      tone: 'gold',
    },
  };
}

export function emergencyRecruit(state, cityId) {
  const city = state.cities[cityId];
  const fac = state.playerFaction;
  if (!city || city.owner !== fac) return { ok: false, error: '無法於非我方城池徵兵。' };
  if (state.seasonActionChosen === 'attack') return { ok: false, error: '本季已發動攻城。' };
  if (state.ap <= 0) return { ok: false, error: '本季 AP 已耗盡。' };

  const cap = getCityTroopCap(city);
  if (city.troops >= cap) return { ok: false, error: `${city.name}兵力已達上限（${cap}），請多蓋民居或調兵！` };
  const tr = state.treasuries[fac];
  if (tr.gold < 100 || tr.food < 100) return { ok: false, error: '資源不足（緊急徵兵需 100 銅錢＋100 糧草）。' };

  tr.gold -= 100;
  tr.food -= 100;
  const added = Math.min(250, cap - city.troops);
  city.troops += added;
  state.ap -= 1;
  state.seasonActionChosen = 'domestic';
  return {
    ok: true,
    toast: `${city.name}緊急徵兵 +${added} 通用兵（-100錢 -100糧）｜剩餘 ${state.ap} AP`,
  };
}

export function transferTroops(state, fromCityId, toCityId, amount) {
  const from = state.cities[fromCityId];
  const to = state.cities[toCityId];
  const fac = state.playerFaction;
  if (!from || !to || from.owner !== fac || to.owner !== fac) {
    return { ok: false, error: '僅能於我方城池間調兵。' };
  }
  if (!from.neighbors.includes(toCityId)) {
    return { ok: false, error: '僅能於相鄰連通的我方城池之間調兵。' };
  }
  const qty = Math.floor(Number(amount) || 0);
  if (qty <= 0 || qty > from.troops) return { ok: false, error: '調動兵力數量無效。' };
  const cap = getCityTroopCap(to);
  const actual = Math.min(qty, Math.max(0, cap - to.troops));
  if (actual <= 0) return { ok: false, error: `${to.name}兵力已達上限（${cap}）。` };

  from.troops -= actual;
  to.troops += actual;
  return {
    ok: true,
    toast: `已從${from.name}調撥 ${actual} 通用兵至${to.name}（0 AP）`,
  };
}

export function assignGeneral(state, generalId, cityId) {
  const g = state.generals[generalId];
  const city = state.cities[cityId];
  if (!g || g.owner !== state.playerFaction) return { ok: false, error: '未持有該武將。' };
  if (!city || city.owner !== state.playerFaction) return { ok: false, error: '無法駐守非我方城池。' };
  g.cityId = cityId;
  return {
    ok: true,
    toast: `${GENERALS[generalId].name}已調任駐守【${city.name}】（0 AP）`,
  };
}

export function getCityLevelSum(state, faction) {
  return getFactionCities(state, faction).reduce((sum, c) => sum + (c.level || 1), 0);
}

export function getDeployLimit(state, faction) {
  const base = Math.max(1, Math.min(3, getCityLevelSum(state, faction)));
  return base + (hasLv3City(state, faction, 'ye') ? 1 : 0);
}

export function getUnlockedSpecialUnits(state, faction) {
  const unlocked = [];
  if (hasLv3City(state, faction, 'xuchang')) unlocked.push('tiger_guard');
  if (hasLv3City(state, faction, 'luoyang')) unlocked.push('tiger_cavalry');
  if (hasLv3City(state, faction, 'jianye')) unlocked.push('brocade_crossbow');
  return unlocked;
}

export function calcSquadCommonUsed(squad) {
  const ut = UNIT_TYPES[squad.unitType];
  return squad.troops * (ut ? ut.ratio : 1);
}

export function calcBattleFoodCost(squads, isAttack) {
  let total = 0;
  for (const s of squads) {
    const ut = UNIT_TYPES[s.unitType];
    if (!ut) continue;
    const rate = isAttack ? ut.attackFoodPer100 : ut.defenseFoodPer100;
    total += (s.troops / 100) * rate;
  }
  return Math.ceil(total);
}

export function getAttackableTargets(state) {
  const fac = state.playerFaction;
  const targets = new Map(); // targetId -> Array<originCityId>
  for (const c of getFactionCities(state, fac)) {
    if (c.troops < 100) continue;
    for (const nid of c.neighbors) {
      const nb = state.cities[nid];
      if (nb && nb.owner !== fac) {
        if (!targets.has(nid)) targets.set(nid, []);
        targets.get(nid).push(c.id);
      }
    }
  }
  return targets;
}

export function validateDeployment(state, originCityId, squads, isAttack) {
  const city = state.cities[originCityId];
  const fac = state.playerFaction;
  if (!city || city.owner !== fac) return { ok: false, error: '出發城池無效。' };
  if (!squads || squads.length === 0) return { ok: false, error: '至少須指派 1 名武將出戰！' };
  const limit = getDeployLimit(state, fac);
  if (squads.length > limit) return { ok: false, error: `單場最多出戰 ${limit} 名武將。` };

  const unlocked = new Set(getUnlockedSpecialUnits(state, fac));
  let totalCommon = 0;
  const seenG = new Set();
  for (const s of squads) {
    if (seenG.has(s.generalId)) return { ok: false, error: '同一名武將不可重複出戰。' };
    seenG.add(s.generalId);
    const ut = UNIT_TYPES[s.unitType];
    if (!ut) return { ok: false, error: '無效兵種。' };
    if (ut.isSpecial && !unlocked.has(ut.id)) return { ok: false, error: `尚未解鎖特殊兵種【${ut.name}】。` };
    if (s.troops < 100) return { ok: false, error: `每位出戰武將至少須配置 100 ${ut.isSpecial ? '精銳兵（200通用兵）' : '普通兵'}！` };
    totalCommon += calcSquadCommonUsed(s);
  }
  if (totalCommon > city.troops) {
    return { ok: false, error: `消耗通用兵力（${totalCommon}）超過${city.name}可用兵力（${city.troops}）。` };
  }
  const foodCost = calcBattleFoodCost(squads, isAttack);
  if (isAttack && state.treasuries[fac].food < foodCost) {
    return { ok: false, error: `國庫糧草不足（出征需 ${foodCost} 糧草，目前 ${state.treasuries[fac].food}）。` };
  }
  return { ok: true, totalCommon, foodCost };
}

/**
 * 依據目標城池生成敵方守軍編隊
 */
export function buildEnemyDefenderSquads(state, targetCityId) {
  const city = state.cities[targetCityId];
  const troops = Math.max(100, city.troops);

  if (city.owner === 'neutral') {
    if (city.id === 'luoyang') {
      const main = Math.max(200, Math.round(troops * 0.55));
      const sub1 = Math.max(100, Math.round((troops - main) * 0.5));
      const sub2 = Math.max(100, troops - main - sub1);
      return [
        { generalId: 'lubu', unitType: 'cavalry', troops: main },
        { generalId: 'deputy', unitType: 'infantry', troops: sub1 },
        { generalId: 'deputy', unitType: 'archer', troops: sub2 },
      ];
    }
    if (city.id === 'changan') {
      const main = Math.max(200, Math.round(troops * 0.6));
      const sub = Math.max(100, troops - main);
      return [
        { generalId: 'zhaoyun', unitType: 'cavalry', troops: main },
        { generalId: 'deputy', unitType: 'infantry', troops: sub },
      ];
    }
    if (city.id === 'xiangyang') {
      const main = Math.max(200, Math.round(troops * 0.6));
      const sub = Math.max(100, troops - main);
      return [
        { generalId: 'huangyueying', unitType: 'archer', troops: main },
        { generalId: 'deputy', unitType: 'infantry', troops: sub },
      ];
    }
    // 外圍 6 座低難度空城：1 隊 Lv.2 雜牌武將
    return [{ generalId: 'deputy', unitType: 'infantry', troops }];
  }

  // AI 勢力城池守軍（僅派出實際駐守該城的具名武將，其餘由守城校尉填補）
  const aiGenerals = getFactionGenerals(state, city.owner)
    .filter((g) => g.cityId === targetCityId)
    .map((g) => g.id);
  const count = troops >= 900 ? Math.min(3, Math.max(2, aiGenerals.length)) : (troops >= 450 ? 2 : 1);
  const per = Math.floor(troops / count);
  const rem = troops - per * count;
  const unitCycle = ['infantry', 'archer', 'cavalry'];
  const squads = [];
  for (let i = 0; i < count; i++) {
    const gid = aiGenerals[i] || 'deputy';
    squads.push({
      generalId: gid,
      unitType: unitCycle[i % unitCycle.length],
      troops: per + (i === 0 ? rem : 0),
    });
  }
  return squads;
}

/**
 * 戰後結算（含 30% 傷兵回補、特殊兵 1:2 折回、進駐溢出回原城、MVP 首佔禮包、武將發掘招降）
 */
export function resolveBattleResult(state, battleContext, outcome) {
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];
  const isAttack = battleContext.mode === 'attack';
  const originCity = state.cities[battleContext.originCityId];
  const targetCity = state.cities[battleContext.targetCityId];
  const lines = [];

  // 計算我方通用兵戰損（精銳 1 = 2 通用兵；陣亡回補 30% 傷兵 -> 永久陣亡 70%）
  let playerCommonDeployed = 0;
  let playerCommonAlive = 0;
  for (const u of outcome.playerUnits) {
    const ratio = UNIT_TYPES[u.unitType].ratio;
    const initCommon = u.initTroops * ratio;
    const aliveCommon = Math.round((u.hp / u.maxHp) * initCommon);
    playerCommonDeployed += initCommon;
    playerCommonAlive += Math.max(0, aliveCommon);
  }
  const playerCommonLost = Math.max(0, playerCommonDeployed - playerCommonAlive);
  const playerWoundedRecovered = Math.round(playerCommonLost * 0.30);
  const playerCommonReturning = Math.min(playerCommonDeployed, playerCommonAlive + playerWoundedRecovered);
  const playerPermLost = playerCommonDeployed - playerCommonReturning;

  // 計算敵方通用兵戰損（同樣 30% 傷兵回補）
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
  const enemyReturning = Math.min(enemyCommonDeployed, enemyCommonAlive + Math.round(enemyLost * 0.30));

  // 清除下一場起跳氣條 buff
  state.activeEffects.nextBattleGaugeStart = 0;

  if (isAttack) {
    // 先從出發城扣除實際出征通用兵
    originCity.troops = Math.max(0, originCity.troops - playerCommonDeployed);
    // 攻城開戰前糧草已在出發時扣除（此處計錄於報告）
    lines.push(`出征耗糧：-${battleContext.foodCost} 糧草`);
    lines.push(`我軍戰損：陣亡 ${playerCommonLost}，傷兵回補 +${playerWoundedRecovered}（淨損 ${playerPermLost} 兵）`);

    if (outcome.playerWon) {
      state.stats.battlesWon += 1;
      state.stats.citiesCaptured += 1;
      const prevOwner = targetCity.owner;

      // 攻下 AI 城保留等級與建築；攻下中立城維持 Lv.1
      targetCity.owner = fac;
      targetCity.fortHp = getCityMaxFortHp(state, targetCity);

      // 剩餘出征兵力直接進駐新城，溢出退回原城
      const newCap = getCityTroopCap(targetCity);
      const garrisoned = Math.min(playerCommonReturning, newCap);
      const overflow = playerCommonReturning - garrisoned;
      targetCity.troops = garrisoned;
      if (overflow > 0) {
        const originCap = getCityTroopCap(originCity);
        originCity.troops = Math.min(originCap, originCity.troops + overflow);
      }

      // 戰利品（呂布被動雙倍掠奪）
      const lubuMult = hasGeneral(state, fac, 'lubu') ? 2 : 1;
      const lootGold = (targetCity.tier === 'boss' ? 400 : targetCity.tier === 'mid' ? 250 : 150) * lubuMult;
      const lootFood = (targetCity.tier === 'boss' ? 300 : targetCity.tier === 'mid' ? 180 : 120) * lubuMult;
      tr.gold += lootGold;
      tr.food += lootFood;
      state.stats.totalGoldEarned += lootGold;
      lines.push(`【破城大捷】攻克「${targetCity.name}」！掠奪 +${lootGold} 銅錢、+${lootFood} 糧草${lubuMult > 1 ? '（呂布雙倍掠奪！）' : ''}`);
      lines.push(`駐防安排：${garrisoned} 兵進駐${targetCity.name}${overflow > 0 ? `，溢出 ${overflow} 兵退回${originCity.name}` : ''}`);

      // MVP 6 座外圍城首次攻下軍資大禮包
      if (targetCity.mvpFirstCaptureBonus && !targetCity.firstCapturedByPlayer) {
        targetCity.firstCapturedByPlayer = true;
        tr.gold += 300;
        tr.food += 200;
        const addT = Math.min(250, Math.max(0, getCityTroopCap(targetCity) - targetCity.troops));
        targetCity.troops += addT;
        lines.push(`【首佔軍資禮包】銅錢 +300、糧草 +200、${targetCity.name}通用兵 +${addT}！`);
      } else {
        targetCity.firstCapturedByPlayer = true;
      }

      // 檢查舊主人是否尚有其他城池可退守
      const prevRemainingCities = prevOwner === 'neutral'
        ? []
        : getFactionCities(state, prevOwner).sort((a, b) => (b.level - a.level) || (b.troops - a.troops));
      const factionEliminated = prevOwner !== 'neutral' && prevRemainingCities.length === 0;

      // 收集所有駐守該城（或該城預設歸屬）的敵方具名武將
      const candidateSet = new Set();
      for (const g of Object.values(state.generals)) {
        if (g.owner !== fac && g.cityId === targetCity.id) candidateSet.add(g.id);
      }
      if (targetCity.discoverGeneral && state.generals[targetCity.discoverGeneral]?.owner === prevOwner) {
        const dg = state.generals[targetCity.discoverGeneral];
        if (!dg.cityId || dg.cityId === targetCity.id) candidateSet.add(dg.id);
      }
      // 若勢力滅亡，連同該勢力所有殘餘武將一併清算收編
      if (factionEliminated) {
        for (const g of Object.values(state.generals)) {
          if (g.owner === prevOwner) candidateSet.add(g.id);
        }
      }

      for (const candidateId of candidateSet) {
        const gState = state.generals[candidateId];
        if (!gState || gState.owner === fac) continue;
        const gName = GENERALS[candidateId].name;
        const isNeutralWild = prevOwner === 'neutral';
        const guaranteed = isNeutralWild || factionEliminated;
        let chance = guaranteed ? 1.0 : 0.50;
        if (!guaranteed) {
          if (hasGeneral(state, fac, 'caocao')) chance += 0.20;
          if (hasLv3City(state, fac, 'kuaiji')) chance += 0.20;
          chance = Math.min(1.0, chance);
        }
        const roll = Math.random();
        if (roll <= chance) {
          gState.owner = fac;
          gState.cityId = targetCity.id;
          state.stats.generalsRecruited += 1;
          const reasonNote = factionEliminated ? '勢力覆滅歸心' : `成功率 ${Math.round(chance * 100)}%`;
          lines.push(`【招賢成功】名將「${gName}」感佩主公威名，正式歸降麾下！（${reasonNote}）`);
        } else {
          // 招降失敗且舊勢力尚有城池 → 確實撤退至該勢力最核心的剩餘城池！
          const retreatCity = prevRemainingCities[0];
          gState.cityId = retreatCity.id;
          lines.push(`【突圍撤退】名將「${gName}」趁亂突圍，退守【${retreatCity.name}】！（招降率 ${Math.round(chance * 100)}%，未命中）`);
        }
      }

      if (factionEliminated) {
        lines.push(`【勢力滅亡】「${FACTIONS[prevOwner].name}」城池盡失，已正式滅亡！`);
      }
    } else {
      state.stats.battlesLost += 1;
      // 剩餘兵力退回原出發城
      originCity.troops = Math.min(getCityTroopCap(originCity), originCity.troops + playerCommonReturning);
      // 敵城主堡下場重置滿血，但守軍保留實際戰損（含 30% 回補）
      targetCity.troops = Math.max(100, enemyReturning);
      targetCity.fortHp = getCityMaxFortHp(state, targetCity);
      lines.push(`【攻城受挫】撤回${originCity.name}，但重創敵軍！${targetCity.name}守軍降至 ${targetCity.troops} 兵。`);
    }
    state.seasonActionChosen = 'attack';
  } else {
    // 守城戰結算：戰後扣除守城軍糧（不足扣至 0）
    const defFood = calcBattleFoodCost(battleContext.playerSquads, false);
    const actualFoodDeduct = Math.min(tr.food, defFood);
    tr.food = Math.max(0, tr.food - defFood);
    lines.push(`守城耗糧：-${actualFoodDeduct} 糧草`);
    lines.push(`我軍戰損：陣亡 ${playerCommonLost}，傷兵回補 +${playerWoundedRecovered}（淨損 ${playerPermLost} 兵）`);

    const attackerCity = state.cities[battleContext.enemyOriginCityId];
    if (outcome.playerWon) {
      state.stats.battlesWon += 1;
      const keepNotDeployed = Math.max(0, targetCity.troops - playerCommonDeployed);
      targetCity.troops = Math.min(getCityTroopCap(targetCity), keepNotDeployed + playerCommonReturning);
      targetCity.fortHp = getCityMaxFortHp(state, targetCity);
      if (attackerCity) {
        attackerCity.troops = Math.min(getCityTroopCap(attackerCity), Math.max(100, attackerCity.troops - enemyCommonDeployed + enemyReturning));
      }
      lines.push(`【守城大捷】成功守住【${targetCity.name}】！擊退敵軍來犯！`);
    } else {
      state.stats.battlesLost += 1;
      const invaderFac = battleContext.enemyFaction;
      targetCity.owner = invaderFac;
      targetCity.troops = Math.max(150, Math.min(getCityTroopCap(targetCity), enemyReturning));
      targetCity.fortHp = getCityMaxFortHp(state, targetCity);
      lines.push(`【城池陷落】「${targetCity.name}」失守，落入【${FACTIONS[invaderFac].name}】之手！`);
    }
  }

  // 立即檢查統一或滅亡
  checkImmediateEnd(state);
  return {
    title: outcome.playerWon
      ? (isAttack ? `【破城大捷】攻克${targetCity.name}！` : `【守城大捷】保住${targetCity.name}！`)
      : (isAttack ? `【攻城失利】撤回${originCity.name}` : `【城池失守】${targetCity.name}陷落`),
    lines,
    playerWon: outcome.playerWon,
  };
}

function checkImmediateEnd(state) {
  const playerCities = getFactionCities(state, state.playerFaction);
  if (playerCities.length === 12) {
    state.gameOver = {
      victory: true,
      reason: `僅用 ${state.season} 季即攻克全境 12 座名城，提早統一天下！`,
      ranking: computeFinalRanking(state),
    };
  } else if (playerCities.length === 0) {
    state.gameOver = {
      victory: false,
      reason: '我方最後一座城池已陷落，霸業功敗垂成。',
      ranking: computeFinalRanking(state),
    };
  }
}

export function computeFinalRanking(state) {
  return ['wei', 'shu', 'wu']
    .map((fid) => {
      const cs = getFactionCities(state, fid);
      const totalTroops = cs.reduce((s, c) => s + c.troops, 0);
      const gold = state.treasuries[fid].gold;
      return {
        faction: fid,
        name: FACTIONS[fid].name,
        cities: cs.length,
        totalTroops,
        gold,
        tieBreaker: totalTroops + gold,
      };
    })
    .sort((a, b) => b.cities - a.cities || b.tieBreaker - a.tieBreaker);
}

/**
 * AI 執行本季行動（嚴格遵守 v1.5 三階段與每季最多 1 場攻打玩家邊界）
 */
function runAiTurns(state) {
  const aiFactions = ['wei', 'shu', 'wu'].filter((f) => f !== state.playerFaction);
  const season = state.season;
  const aiLogs = [];
  const pendingPlayerAttacks = [];

  // 計算各勢力佔城數（供 >=6 城制衡權重 +40% 使用）
  const cityCounts = {
    wei: getFactionCities(state, 'wei').length,
    shu: getFactionCities(state, 'shu').length,
    wu: getFactionCities(state, 'wu').length,
  };

  for (const fac of aiFactions) {
    const myCities = getFactionCities(state, fac);
    if (myCities.length === 0) continue;

    // 先幫 AI 做簡化內政成長（補兵＋升建築）
    const tr = state.treasuries[fac];
    // 找最強可出兵城池
    const sortedCities = [...myCities].sort((a, b) => b.troops - a.troops);
    const strongest = sortedCities[0];

    // 第 1–4 季：絕對保護期（嚴禁打玩家與打另一 AI，只打自家後院 2 座中立城並種田）
    if (season <= 4) {
      let attackedBackyard = false;
      for (const bid of FACTIONS[fac].backyard) {
        const target = state.cities[bid];
        if (target && target.owner === 'neutral') {
          const origin = myCities.find((c) => c.neighbors.includes(bid) && c.troops >= target.troops * 1.1);
          if (origin) {
            // AI 輕鬆攻下後院中立城
            const loss = Math.round(target.troops * 0.45);
            const moved = Math.max(200, Math.round((origin.troops - loss) * 0.55));
            origin.troops = Math.max(150, origin.troops - loss - moved);
            target.owner = fac;
            target.troops = moved;
            target.fortHp = getCityMaxFortHp(state, target);
            aiLogs.push(`【天下動向】${FACTIONS[fac].name}攻克中立城【${target.name}】`);
            attackedBackyard = true;
            break;
          }
        }
      }
      if (!attackedBackyard) {
        aiDoDomestic(state, fac, myCities);
      }
      continue;
    }

    // 第 5–16 季：中央決戰與總攻期
    const ratioThreshold = season <= 10 ? 1.15 : 1.0;
    const candidates = [];
    for (const origin of myCities) {
      if (origin.troops < 350) continue;
      for (const nid of origin.neighbors) {
        const target = state.cities[nid];
        if (!target || target.owner === fac) continue;
        if (origin.troops < target.troops * ratioThreshold) continue;

        let score = origin.troops - target.troops;
        if (target.owner === 'neutral') score += 320; // 優先搶中立名城
        else if (cityCounts[target.owner] >= 6) score = Math.round(score * 1.4) + 250; // >=6 城動態包夾 +40%
        candidates.push({ origin, target, score, power: origin.troops });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (!best) {
      aiDoDomestic(state, fac, myCities);
      continue;
    }

    if (best.target.owner === state.playerFaction) {
      pendingPlayerAttacks.push({
        enemyFaction: fac,
        enemyOriginCityId: best.origin.id,
        targetCityId: best.target.id,
        power: best.power,
      });
    } else {
      // AI 打中立或另一家 AI（快速模擬結算）
      const atkPower = best.origin.troops;
      const defPower = best.target.troops;
      if (atkPower >= defPower * 1.05) {
        const loss = Math.round(defPower * 0.55);
        const stay = Math.max(150, Math.round((atkPower - loss) * 0.45));
        const send = Math.max(180, atkPower - loss - stay);
        best.origin.troops = stay;
        const oldOwner = best.target.owner;
        best.target.owner = fac;
        best.target.troops = Math.min(getCityTroopCap(best.target), send);
        best.target.fortHp = getCityMaxFortHp(state, best.target);
        aiLogs.push(`【天下動向】${FACTIONS[fac].name}自${best.origin.name}攻陷【${best.target.name}】（原屬${FACTIONS[oldOwner].name}）`);
      } else {
        best.origin.troops = Math.max(150, Math.round(atkPower * 0.6));
        best.target.troops = Math.max(150, Math.round(defPower * 0.65));
        aiLogs.push(`【天下動向】${FACTIONS[fac].name}進攻${best.target.name}遭擊退`);
      }
    }
  }

  // 每季最多僅觸發 1 場 AI 攻打玩家的守城戰（由總戰力較強者出兵）
  let pendingDefense = null;
  if (pendingPlayerAttacks.length > 0) {
    pendingPlayerAttacks.sort((a, b) => b.power - a.power);
    pendingDefense = pendingPlayerAttacks[0];
    // 其餘 AI 改行內政
    for (let i = 1; i < pendingPlayerAttacks.length; i++) {
      const otherFac = pendingPlayerAttacks[i].enemyFaction;
      aiDoDomestic(state, otherFac, getFactionCities(state, otherFac));
    }
  }

  return { aiLogs, pendingDefense };
}

function aiDoDomestic(state, fac, myCities) {
  const tr = state.treasuries[fac];
  const target = myCities[Math.floor(Math.random() * myCities.length)];
  if (!target) return;
  const cap = getCityTroopCap(target);
  // AI 自動種田或補兵
  const dims = getCityGridDims(target.level);
  let built = false;
  if (tr.gold >= 150) {
    for (let r = 0; r < dims.rows && !built; r++) {
      for (let c = 0; c < dims.cols && !built; c++) {
        const k = `${r},${c}`;
        if (!target.grid[k]) {
          const pool = ['farm', 'market', 'barracks', 'house'];
          const pick = pool[(state.season + r + c) % pool.length];
          target.grid[k] = { type: pick, level: 1, invested: BUILDINGS[pick].baseCost };
          tr.gold -= BUILDINGS[pick].baseCost;
          built = true;
        }
      }
    }
  }
  if (target.troops < cap) {
    target.troops = Math.min(cap, target.troops + 220);
  }
  // 檢查 AI 城池升階
  if (target.level < 3) {
    const nextLv = target.level + 1;
    const req = CITY_LEVEL_CONFIG[nextLv].upgradeReqLevels;
    if (getCityTotalBuildingLevels(target) >= req && tr.gold >= CITY_LEVEL_CONFIG[nextLv].goldCost) {
      tr.gold -= CITY_LEVEL_CONFIG[nextLv].goldCost;
      target.level = nextLv;
      target.fortHp = getCityMaxFortHp(state, target);
    }
  }
}

/**
 * 推進換季：先跑 AI 回合（若有敵襲先回傳 pendingDefense），敵襲打完或無敵襲後呼叫 finalizeSeasonAdvance()
 */
export function startEndSeason(state) {
  const { aiLogs, pendingDefense } = runAiTurns(state);
  if (aiLogs.length > 0) state.log.unshift(...aiLogs);
  if (pendingDefense) {
    return { pendingDefense, aiLogs };
  }
  return finalizeSeasonAdvance(state, aiLogs);
}

export function finalizeSeasonAdvance(state, aiLogs = []) {
  // 1. 換季自動結算全國所有勢力城池產出
  const playerSummary = { gold: 0, food: 0, troops: 0 };
  for (const city of Object.values(state.cities)) {
    if (city.owner === 'neutral') continue;
    const out = computeCityOutputs(state, city);
    state.treasuries[city.owner].gold += out.gold;
    state.treasuries[city.owner].food += out.food;
    const addedTroops = Math.min(out.troops, Math.max(0, out.troopCap - city.troops));
    city.troops += addedTroops;
    if (city.owner === state.playerFaction) {
      playerSummary.gold += out.gold;
      playerSummary.food += out.food;
      playerSummary.troops += addedTroops;
      state.stats.totalGoldEarned += out.gold;
    }
  }

  // 2. 檢查是否第 16 季結束
  checkImmediateEnd(state);
  if (!state.gameOver && state.season >= MAX_SEASONS) {
    const ranking = computeFinalRanking(state);
    const won = ranking[0].faction === state.playerFaction;
    state.gameOver = {
      victory: won,
      reason: won
        ? `第 ${MAX_SEASONS} 季結束，你以 ${ranking[0].cities} 座城池問鼎天下霸主！`
        : `第 ${MAX_SEASONS} 季結束，【${ranking[0].name}】以 ${ranking[0].cities} 城稱霸天下。`,
      ranking,
    };
    return { seasonAdvanced: false, playerSummary, event: null, aiLogs, gameOver: state.gameOver };
  }

  // 3. 換季重置 AP 與暫時效果
  state.season += 1;
  state.ap = state.maxAp;
  state.seasonActionChosen = null;
  state.activeEffects.foodMult = 1;
  state.activeEffects.marketMult = 1;
  state.activeEffects.freeBuildTickets = 0;
  state.activeEffects.attackFoodTimeDelta = 0;
  if (state.activeEffects.cavalryBuffSeasons > 0) state.activeEffects.cavalryBuffSeasons -= 1;
  if (state.activeEffects.archerBuffSeasons > 0) state.activeEffects.archerBuffSeasons -= 1;

  // 4. 偶數季（2, 4, 6, 8, 10, 12, 14）抽取不重複換季三國事件直接生效
  let triggeredEvent = null;
  if (state.season % 2 === 0 && state.season <= 14) {
    const pool = SEASON_EVENTS.filter((e) => !state.usedEventIds.includes(e.id));
    if (pool.length > 0) {
      triggeredEvent = pool[Math.floor(Math.random() * pool.length)];
      state.usedEventIds.push(triggeredEvent.id);
      const detail = applySeasonEvent(state, triggeredEvent);
      triggeredEvent = { ...triggeredEvent, detail };
      state.log.unshift(`【換季事件】第 ${state.season} 季【${triggeredEvent.name}】：${detail}`);
    }
  }

  return {
    seasonAdvanced: true,
    playerSummary,
    event: triggeredEvent,
    aiLogs,
    gameOver: state.gameOver,
  };
}

function applySeasonEvent(state, ev) {
  const fac = state.playerFaction;
  const tr = state.treasuries[fac];
  const myCities = getFactionCities(state, fac);

  switch (ev.id) {
    case 'E01':
      state.activeEffects.foodMult = 1.30;
      return '本季全國糧草產出提升 +30%！';
    case 'E02':
      tr.gold += 350;
      state.activeEffects.marketMult = 1.20;
      return '國庫立刻 +350 銅錢，且本季市集產出 +20%！';
    case 'E03': {
      const c = myCities[Math.floor(Math.random() * myCities.length)];
      if (c) {
        const add = Math.min(300, Math.max(0, getCityTroopCap(c) - c.troops));
        c.troops += add;
        return `【${c.name}】獲得流民投奔，免費 +${add} 通用兵力！`;
      }
      return '流民慕名投奔！';
    }
    case 'E04':
      state.activeEffects.cavalryBuffSeasons = 2;
      return '本季與下季我方出戰騎兵移速與 ATK +12%！';
    case 'E05':
      state.activeEffects.archerBuffSeasons = 2;
      return '本季與下季我方出戰弓兵 ATK +12%！';
    case 'E06':
      state.activeEffects.freeBuildTickets += 1;
      return '獲得【免費建築券 ×1】，本季建造任一建築免銅錢！';
    case 'E07':
      state.activeEffects.nextBattleGaugeStart = 35;
      return '下一場戰鬥開局軍令氣條直接從 35% 起跳！';
    case 'E08':
      state.activeEffects.foodMult = 0.75;
      return '本季全國糧草產出減少 -25%！';
    case 'E09': {
      const top = [...myCities].sort((a, b) => b.troops - a.troops)[0];
      if (top) {
        const loss = Math.round(top.troops * 0.10);
        top.troops = Math.max(0, top.troops - loss);
        return `【${top.name}】受疫病流言影響，損失 ${loss} 通用兵力。`;
      }
      return '軍中疫病流言四起。';
    }
    case 'E10': {
      const lost = Math.min(200, tr.gold);
      tr.gold = Math.max(0, tr.gold - 200);
      return `商道遭劫，國庫損失 ${lost} 銅錢。`;
    }
    case 'E11':
      state.activeEffects.attackFoodTimeDelta = -4;
      return '本季出征攻城戰場剩餘軍糧時限 -4 秒（守城不受影響）。';
    case 'E12': {
      const lost = Math.min(200, tr.food);
      tr.food = Math.max(0, tr.food - 200);
      // 找一座前線城池（與非我方城相鄰）
      const frontline = myCities.filter((c) => c.neighbors.some((n) => state.cities[n].owner !== fac));
      const pick = (frontline.length ? frontline : myCities)[Math.floor(Math.random() * (frontline.length || myCities.length))];
      if (pick) pick.upgradeLockedSeason = state.season;
      return `國庫損失 ${lost} 糧草，且【${pick ? pick.name : '前線城池'}】本季禁止擴地升階！`;
    }
    default:
      return ev.desc;
  }
}

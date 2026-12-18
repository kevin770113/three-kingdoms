/**
 * 《墨甲三國》v3.1 橫屏 16:9 史詩攻城戰鬥引擎
 * - 陣型推進 (MARCHING) → 接戰自動靠前 (ENGAGED)，無左手搖桿
 * - 實戰小兵數嚴格由小隊 HP 比例決定（動態上限：3隊 6–10 隻、4–5隊 5–7 隻）
 * - 純視覺無雙擊飛雜兵墨煙演出（不干擾真實 HP 與傷兵數學）
 * - 移除外圍箭塔與營舍，僅守方主堡化為定點 D 級弓兵發射拋物線箭雨
 * - 主動技「全軍衝鋒」(CD 4.5s) ＋ 3–5 位武將大絕 Cut-in ＋ 斬將頓幀／破城慢動作
 */
import {
  GENERALS, UNIT_TYPES, FORMATIONS, APTITUDE_LABELS,
  getGeneralMeta, isNpcGeneralId,
} from '../config/data.js';
import {
  computeCityOutputs, getCityMaxFortHp, hasGeneral, hasLv3City,
  getSeasonEffect, getGeneralLevelBonus, getCityStationedGenerals, getGeneralEquippedItem,
} from './gameState.js';
import { tData, tPair } from '../config/i18n.js';

export const BATTLE_W = 1280;
export const BATTLE_H = 600;
export const FORT_RADIUS = 52;
export const FORT_DEF = 30;
export const ATT_FORT_POS = { x: 110, y: 300 };
export const DEF_FORT_POS = { x: 1165, y: 300 };
export const DEFENDER_ALERT_DIST = 430;

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function getAptBonus(generalId, unitType) {
  const g = getGeneralMeta(generalId);
  const u = UNIT_TYPES[unitType];
  if (!g || !u) return 0;
  const lv = g.aptitude[u.baseClass] ?? 2;
  return APTITUDE_LABELS[lv]?.bonus ?? 0;
}

function getFormationOffsets(formationId, count, isAttacker) {
  const form = FORMATIONS[formationId] || FORMATIONS.wedge;
  const baseX = isAttacker ? 310 : 940;
  const sign = isAttacker ? 1 : -1;
  const out = [];
  for (let i = 0; i < count; i++) {
    const sl = form.slots[i] || { dx: -30 - i * 18, dy: (i % 2 === 0 ? -1 : 1) * 90 };
    out.push({
      x: baseX + sign * sl.dx,
      y: Math.max(110, Math.min(BATTLE_H - 110, 300 + sl.dy)),
    });
  }
  return out;
}

function getCustomSlotPos(slot, isAttacker) {
  const colXAtt = [225, 340, 455];
  const colXDef = [1045, 930, 815];
  const rowY = [165, 300, 435];
  const r = Math.max(0, Math.min(2, slot.row ?? 1));
  const c = Math.max(0, Math.min(2, slot.col ?? 1));
  return {
    x: isAttacker ? colXAtt[c] : colXDef[c],
    y: rowY[r],
  };
}

function pushDecal(engine, decal) {
  engine.fx.decals.push(decal);
  if (engine.fx.decals.length > 40) {
    engine.fx.decals.shift();
  }
}

function spawnBurstParticles(engine, x, y, count, color, kind = 'spark') {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = (kind === 'rubble' ? 65 : 55) + Math.random() * 130;
    engine.fx.particles.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd * 0.55,
      z: 6 + Math.random() * 12,
      vz: (kind === 'rubble' ? 115 : 85) + Math.random() * 95,
      size: kind === 'rubble' ? (3 + Math.random() * 3.5) : (2.2 + Math.random() * 2.5),
      color,
      kind,
      life: 0.45 + Math.random() * 0.4,
      maxLife: 0.85,
    });
  }
}

function spawnDust(engine, x, y, count = 2) {
  for (let i = 0; i < count; i++) {
    engine.fx.dust.push({
      x: x + (Math.random() - 0.5) * 18,
      y: y + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 22,
      vy: -6 - Math.random() * 14,
      r: 6 + Math.random() * 9,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
    });
  }
}

// 純視覺無雙擊飛雜兵（完全不扣實際兵力或 HP，單純演繹一刀掃飛噴墨煙爽感）
function spawnVisualKnockbackFodder(engine, x, y, dir, count, color) {
  for (let i = 0; i < count; i++) {
    const spread = (Math.random() - 0.5) * 1.1;
    const spd = 155 + Math.random() * 150;
    engine.fx.knockbacks.push({
      x: x + (Math.random() - 0.5) * 24,
      y: y + (Math.random() - 0.5) * 20,
      vx: Math.cos(spread) * spd * dir,
      vy: Math.sin(spread) * spd * 0.55,
      z: 6,
      vz: 135 + Math.random() * 95,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 8),
      color,
      life: 0.52 + Math.random() * 0.24,
      maxLife: 0.76,
    });
  }
}

export function createBattleEngine(state, config) {
  const isColdOpen = !!config.isColdOpen;
  const isPlayerAttacker = config.mode === 'attack';
  const playerFac = state.playerFaction;
  const enemyFac = config.enemyFaction;
  const originCity = state.cities[config.originCityId];
  const targetCity = state.cities[config.targetCityId];
  const seasonIdx = (state.season - 1) % 4;
  const seasonEff = getSeasonEffect(state.season);

  const originOut = originCity ? computeCityOutputs(state, originCity) : { atkBonusPct: 0, armorPiercePct: 0, grainBonusSec: 0, atkStartGaugeBonus: 0, atkOpeningDrSec: 0, atkOpeningDrPct: 0 };
  const targetOut = targetCity ? computeCityOutputs(state, targetCity) : { defDefBonusPct: 0, defGaugeBonus: 0, defFortArrowBonusPct: 0 };

  let grainTimer = isColdOpen ? 30 : 30;
  if (!isColdOpen && isPlayerAttacker) {
    grainTimer += originOut.grainBonusSec || 0;
    if (hasGeneral(state, playerFac, 'zhaoyun')) grainTimer += 4;
    if (hasLv3City(state, playerFac, 'chengdu')) grainTimer += 6;
    if (state.activeEffects?.nextAtkRationsBuff) grainTimer += 5;
    const maxEquipGrainBonus = (config.playerSquads || []).reduce(
      (mx, sc) => Math.max(mx, getGeneralEquippedItem(state, sc.generalId)?.effect?.grainBonusSec || 0),
      0
    );
    if (maxEquipGrainBonus > 0) grainTimer += maxEquipGrainBonus;
  }

  const attFortMax = isColdOpen ? 1600 : (isPlayerAttacker ? 1000 : getCityMaxFortHp(state, originCity || targetCity));
  const defFortMax = isColdOpen ? 1400 : (targetCity ? Math.max(targetCity.fortHp || 800, getCityMaxFortHp(state, targetCity) * 0.5) : 1000);
  const defFortStart = isColdOpen ? 1400 : (targetCity ? (targetCity.fortHp || defFortMax) : defFortMax);

  const playerHasChangan3 = !isColdOpen && hasLv3City(state, playerFac, 'changan');
  const playerHasChibi3 = !isColdOpen && hasLv3City(state, playerFac, 'chibi');
  const playerHasGuandu3 = !isColdOpen && isPlayerAttacker && hasLv3City(state, playerFac, 'guandu');

  // 氣條充能倍率硬上限 +50%
  let gaugeBonus = 0;
  if (!isColdOpen && hasLv3City(state, playerFac, 'xiangyang')) gaugeBonus += 0.25;
  if (!isColdOpen && !isPlayerAttacker && targetOut.defGaugeBonus) gaugeBonus += targetOut.defGaugeBonus / 100;
  if (!isColdOpen) {
    for (const sc of (config.playerSquads || [])) {
      const gs = state.generals?.[sc.generalId];
      if (gs?.branchTalent === 'master_tactician') gaugeBonus += 0.15;
      const eq = getGeneralEquippedItem(state, sc.generalId);
      if (eq?.effect?.gaugeChargeBonus) gaugeBonus += eq.effect.gaugeChargeBonus;
    }
  }
  const gaugeChargeMult = 1 + Math.min(0.50, gaugeBonus);

  // 初始氣條（v3.6：納入出征城烽火校場加成，硬上限 75% 防止開局瞬發大絕）
  let startGauge = isColdOpen ? 62 : Math.max(20, state.activeEffects.nextBattleGaugeStart || 0);
  if (!isColdOpen && isPlayerAttacker && originOut.atkStartGaugeBonus) {
    startGauge += originOut.atkStartGaugeBonus;
  }
  if (!isColdOpen) {
    for (const sc of (config.playerSquads || [])) {
      const eq = getGeneralEquippedItem(state, sc.generalId);
      if (eq?.effect?.startGaugeBonus) startGauge += eq.effect.startGaugeBonus;
    }
  }
  startGauge = Math.min(75, startGauge);

  // 動態視覺人數上限：3 隊每隊 6–10 隻、4–5 隊每隊 5–7 隻
  function makeSquads(squadConfigs, isPlayer, side, formationId) {
    const isAtt = side === 'attacker';
    const slots = getFormationOffsets(formationId, squadConfigs.length, isAtt);
    const totalSquads = squadConfigs.length;
    const minSoldiers = totalSquads >= 4 ? 5 : 6;
    const maxSoldiers = totalSquads >= 4 ? 7 : 10;

    return squadConfigs.map((sc, idx) => {
      const g = getGeneralMeta(sc.generalId);
      const u = UNIT_TYPES[sc.unitType] || UNIT_TYPES.infantry;
      const genState = (!isColdOpen && !isNpcGeneralId(sc.generalId)) ? state.generals[sc.generalId] : null;
      const lvInfo = sc.forceLevel
        ? { level: sc.forceLevel, statMult: 1 + (sc.forceLevel - 1) * 0.04, autoEvo: sc.forceLevel >= 6, ultEvo: sc.forceLevel >= 9 }
        : (isColdOpen && isPlayer
          ? { level: 8, statMult: 1.25, autoEvo: true, ultEvo: true }
          : getGeneralLevelBonus(genState));

      const apt = getAptBonus(sc.generalId, sc.unitType);
      let effectiveTroops = sc.troops;
      if (isPlayer && playerHasGuandu3) effectiveTroops = Math.round(effectiveTroops * 1.15);

      const eqItem = (isPlayer && !isColdOpen && !isNpcGeneralId(sc.generalId))
        ? getGeneralEquippedItem(state, sc.generalId)
        : null;
      const itemAtkB = eqItem?.effect?.squadAtkBonus || 0;
      const itemDefB = eqItem?.effect?.squadDefBonus || 0;
      const itemSpdB = eqItem?.effect?.squadSpdBonus || 0;
      const branchDefB = (isPlayer && !isColdOpen && genState?.branchTalent === 'iron_commander') ? 0.15 : 0;

      const hpMult = (isPlayer && playerHasChangan3 ? 1.12 : 1.0) * lvInfo.statMult;
      const defMult = (isPlayer && playerHasChangan3 ? 1.12 : 1.0)
        * (isPlayer && !isPlayerAttacker ? (1 + (targetOut.defDefBonusPct || 0) / 100) : 1.0)
        * lvInfo.statMult
        * (1 + branchDefB + itemDefB);
      let atkMult = (isPlayer && isPlayerAttacker ? (1 + (originOut.atkBonusPct || 0) / 100) : 1.0)
        * lvInfo.statMult
        * (1 + itemAtkB);

      if (isPlayer && !isColdOpen) {
        if (state.starving && isPlayerAttacker) atkMult *= 0.85;
        if (config.isBlitzFromUnpacified && isPlayerAttacker) atkMult *= 0.85;
        if (state.activeEffects.cavBuffSeasons > 0 && u.baseClass === 'cavalry') atkMult *= 1.15;
        if (state.activeEffects.arcBuffSeasons > 0 && u.baseClass === 'archer') atkMult *= 1.15;
      }

      const maxHp = Math.max(80, Math.round((effectiveTroops / 100) * u.hp100 * (1 + apt) * hpMult));
      const baseAtk = Math.max(10, (effectiveTroops / 100) * u.atk100 * (1 + apt) * atkMult);
      const baseDef = Math.max(5, Math.round(u.def * (1 + apt) * defMult));
      const baseSpd = u.spd
        * (isPlayer && !isColdOpen && state.activeEffects.cavBuffSeasons > 0 && u.baseClass === 'cavalry' ? 1.15 : 1.0)
        * (1 + itemSpdB);

      const autoBaseCd = g.autoSkill ? (g.autoSkill.cd - (lvInfo.autoEvo ? 0.8 : 0)) : 999;
      const autoCd = g.autoSkill ? Math.max(3.5, autoBaseCd * (isPlayer && playerHasChibi3 ? 0.85 : 1.0)) : 999;
      const pos = sc.slot ? getCustomSlotPos(sc.slot, isAtt) : slots[idx];

      // 依兵力與動態上限決定視覺士兵數（主將 1 + 小兵 N）
      const visualSoldiers = Math.max(minSoldiers, Math.min(maxSoldiers, Math.round(effectiveTroops / 65)));

      return {
        uid: `${side}_${idx}_${sc.generalId}`,
        generalId: sc.generalId,
        name: g.name,
        isNpc: Boolean(g.isNpc || isNpcGeneralId(sc.generalId)),
        isPlayer,
        side,
        unitType: sc.unitType,
        baseClass: u.baseClass,
        isSpecial: u.isSpecial,
        level: lvInfo.level,
        autoEvo: lvInfo.autoEvo,
        ultEvo: lvInfo.ultEvo,
        baseArmorPierce: eqItem?.effect?.armorPierce || 0,
        cityArmorPierce: (isPlayer && isPlayerAttacker && !isColdOpen) ? ((originOut.armorPiercePct || 0) / 100) : 0,
        killGaugeBonus: eqItem?.effect?.killGaugeBonus || 0,
        fortDmgMult: (isPlayer && !isColdOpen && genState?.branchTalent === 'siege_breaker') ? 1.25 : 1.0,
        initTroops: sc.troops,
        troops: sc.troops,
        maxHp,
        hp: maxHp,
        baseAtk,
        baseDef,
        baseSpd,
        rng: u.rng,
        aspd: u.aspd,
        x: pos.x,
        y: pos.y,
        alive: true,
        facingRight: isAtt,
        atkTimer: 0.25 + idx * 0.14,
        autoSkillCd: autoCd,
        autoSkillTimer: Math.min(autoCd, 2.2 + idx * 0.7),
        skillDmgMult: (isPlayer && playerHasChibi3 ? 1.15 : 1.0) * (lvInfo.autoEvo ? 1.25 : 1.0),
        visualSoldiers,
        soldiers: [], // 視覺寬陣士兵座標（僅跟隨主將與小隊 HP 比例逐隻退場）
        buffs: {
          atkMult: 1, atkTimer: 0,
          spdMult: 1, spdTimer: 0,
          aspdMult: 1, aspdTimer: 0,
          shield: 0, shieldTimer: 0,
          immuneCcTimer: 0,
          lifesteal: 0, lifestealTimer: 0,
          defDebuff: 0, defDebuffTimer: 0,
          dmgReduce: (isPlayer && isPlayerAttacker && !isColdOpen && (originOut.atkOpeningDrSec || 0) > 0) ? ((originOut.atkOpeningDrPct || 15) / 100) : 0,
          dmgReduceTimer: (isPlayer && isPlayerAttacker && !isColdOpen) ? (originOut.atkOpeningDrSec || 0) : 0,
        },
        hitFlash: 0,
        shakeT: 0,
        lungeT: 0,
        lungeDx: 0,
        lungeDy: 0,
        blockRipple: 0,
        seed: idx * 3.1 + (isAtt ? 0.4 : 4.2),
      };
    });
  }

  const playerSide = isPlayerAttacker ? 'attacker' : 'defender';
  const enemySide = isPlayerAttacker ? 'defender' : 'attacker';

  const playerUnits = makeSquads(config.playerSquads, true, playerSide, config.playerFormation || 'wedge');
  const enemyUnits = makeSquads(config.enemySquads, false, enemySide, config.enemyFormation || 'square');
  const units = [...playerUnits, ...enemyUnits];

  // 為每個小隊生成「寬陣」視覺士兵（前盾後矛／楔形騎陣／弧形弓陣，絕不垂直排成一柱）
  for (const sq of units) {
    const dir = sq.facingRight ? 1 : -1;
    const n = sq.visualSoldiers;
    const cols = sq.baseClass === 'archer' ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const rowsTotal = Math.ceil(n / cols);
      const rowCentered = row - (rowsTotal - 1) / 2;
      let ox = -dir * (18 + col * 19) + (Math.random() - 0.5) * 6;
      let oy = rowCentered * 26 + (col % 2 === 0 ? -5 : 5);
      if (sq.baseClass === 'cavalry') {
        ox = -dir * (20 + Math.abs(rowCentered) * 16 + col * 14);
        oy = rowCentered * 30;
      } else if (sq.baseClass === 'archer') {
        ox = -dir * (18 + col * 18 + Math.abs(rowCentered) * 6);
        oy = rowCentered * 28;
      }
      sq.soldiers.push({
        ox, oy,
        x: sq.x + ox,
        y: sq.y + oy,
        seed: sq.seed + i * 1.7,
        lungeT: 0,
        hitFlash: 0,
        alive: true,
      });
    }
  }

  // 守方主堡城頭箭雨參數（定點 D 級弓兵：Lv1/2/3 = 150/250/350 等效）
  const defCityLevel = isColdOpen ? 2 : (targetCity?.level || 1);
  const defFortArrows = defCityLevel >= 3 ? 4 : defCityLevel === 2 ? 3 : 2;
  const defEquivTroops = defCityLevel >= 3 ? 350 : defCityLevel === 2 ? 250 : 150;
  let defFortVolleyDmg = (defEquivTroops / 100) * UNIT_TYPES.archer.atk100 * 0.80; // D 級 -20%
  if (seasonEff.defFortArrowMult) defFortVolleyDmg *= seasonEff.defFortArrowMult;
  if (!isColdOpen && targetOut.defFortArrowBonusPct) defFortVolleyDmg *= (1 + targetOut.defFortArrowBonusPct / 100);
  if (!isColdOpen && targetCity) {
    const defStationed = getCityStationedGenerals(state, targetCity.id);
    if (defStationed.some((g) => g.id === 'lubu')) defFortVolleyDmg *= 1.12;
  }

  const engine = {
    isColdOpen,
    isPlayerAttacker,
    playerFaction: playerFac,
    enemyFaction: enemyFac,
    cityName: isColdOpen ? tPair('虎牢關', 'Hulao Pass') : (targetCity ? tData('cities', targetCity.id, 'name', targetCity.name) : tPair('敵城', 'Enemy City')),
    seasonIdx,
    elapsed: 0,
    showcaseTimer: 0.6,
    timeLeft: grainTimer,
    maxTime: grainTimer,
    speed: 1,
    paused: false,
    tacticMode: 'generals',
    isCoalitionBattle: !!(targetCity?.isFinalCoalition && !isColdOpen),
    isTacticsM4: !!(!isColdOpen && state.freeModeModifiers?.tactics),
    phase2Triggered: false,
    phase2Active: false,
    onPhase2Trigger: config.onPhase2Trigger || null,
    setTacticMode(mode) {
      this.tacticMode = mode === 'fort' ? 'fort' : 'generals';
    },
    activatePhase2() {
      if (this.phase2Active) return;
      this.phase2Active = true;
      this.paused = false;
      this.timeLeft = 25;
      this.maxTime = Math.max(this.maxTime, 25);
      this.gaugeChargeMult *= 1.25;
      for (const u of this.units) {
        if (!u.alive) continue;
        u.atk = Math.round(u.atk * 1.35);
        u.baseSpd *= 1.15;
      }
      this.sfxQueue.push('ult');
    },
    finished: false,
    winnerSide: null,
    attackerState: 'MARCHING',
    defenderState: 'IDLE',
    gauge: startGauge,
    gaugeChargeMult,
    chargeCd: 0,
    chargeMaxCd: 4.5,
    screenShake: 0,
    hitStopTimer: 0,
    slowMoTimer: 0,
    ultSpotlightTimer: 0,
    ultSpotlightColor: '#fde047',
    activeUltBanner: null,
    activeBuffBanners: [],
    forts: {
      attacker: {
        x: ATT_FORT_POS.x, y: ATT_FORT_POS.y,
        hp: attFortMax, maxHp: attFortMax,
        hitFlash: 0, shakeT: 0,
      },
      defender: {
        x: DEF_FORT_POS.x, y: DEF_FORT_POS.y,
        hp: defFortStart, maxHp: defFortMax,
        level: defCityLevel,
        arrowCount: defFortArrows,
        volleyDmg: defFortVolleyDmg,
        arrowTimer: 1.2,
        hitFlash: 0, shakeT: 0,
        lastGaugeMilestone: Math.floor((defFortStart / Math.max(1, defFortMax)) * 10),
      },
    },
    structures: [], // v3.1：無箭塔、無營舍
    units,
    fx: {
      projectiles: [],
      slashes: [],
      rings: [],
      particles: [],
      dust: [],
      knockbacks: [],
      decals: [],
      texts: [],
      ultBeams: [],
    },
    sfxQueue: [],

    getPlayerUnits() { return this.units.filter((u) => u.isPlayer); },
    getEnemyUnits() { return this.units.filter((u) => !u.isPlayer); },

    // 主動技能：全軍衝鋒（CD 4.5s）
    triggerAllCharge() {
      if (this.finished || this.chargeCd > 0) return false;
      this.chargeCd = this.chargeMaxCd;
      this.sfxQueue.push('charge');
      this.screenShake = Math.max(this.screenShake, 0.25);

      const pUnits = this.units.filter((u) => u.isPlayer && u.alive);
      const eUnits = this.units.filter((u) => !u.isPlayer && u.alive);
      const dir = this.isPlayerAttacker ? 1 : -1;

      for (const u of pUnits) {
        u.buffs.spdMult = Math.max(u.buffs.spdMult, 1.38);
        u.buffs.spdTimer = Math.max(u.buffs.spdTimer, 1.8);
        u.lungeT = 0.20;
        u.lungeDx = dir * 18;
        u.lungeDy = 0;
        spawnDust(this, u.x - dir * 12, u.y, 4);
        this.fx.rings.push({ x: u.x, y: u.y, r: 54, color: '#fbbf24', life: 0.45, maxLife: 0.45 });
        // 前排直線擊退＋純視覺無雙墨煙擊飛
        for (const e of eUnits) {
          if (dist(u, e) <= 135) {
            applyDamageToUnit(this, u, e, u.baseAtk * 0.45, 0.1, false);
            if (e.buffs.immuneCcTimer <= 0) {
              e.x = Math.max(150, Math.min(BATTLE_W - 150, e.x + dir * 32));
            }
            spawnVisualKnockbackFodder(this, e.x, e.y, dir, 3, '#1c1917');
          }
        }
      }
      if (pUnits[0]) {
        this.fx.texts.push({
          x: pUnits[0].x, y: pUnits[0].y - 52,
          text: tPair('全軍衝鋒！', 'ALL CHARGE!'), color: '#fde047', life: 1.2, maxLife: 1.2, big: true,
        });
      }
      return true;
    },

    castUltimate(idOrUid) {
      if (this.finished || this.gauge < 100) return null;
      const caster = this.units.find((u) => u.isPlayer && u.alive && (u.generalId === idOrUid || u.uid === idOrUid));
      if (!caster || caster.isNpc || !GENERALS[caster.generalId]?.ultSkill) return null;

      this.gauge = 0;
      const generalId = caster.generalId;
      const g = GENERALS[generalId];
      const evo = caster.ultEvo;
      const allies = this.units.filter((u) => u.side === caster.side && u.alive);
      const enemies = this.units.filter((u) => u.side !== caster.side && u.alive);
      const enemyFort = caster.side === 'attacker' ? this.forts.defender : this.forts.attacker;
      const dir = caster.side === 'attacker' ? 1 : -1;

      this.sfxQueue.push('ult');
      this.screenShake = Math.max(this.screenShake, 0.42);
      this.ultSpotlightTimer = 0.65;
      this.ultSpotlightColor = g.accent || '#fde047';
      const locGName = tData('generals', generalId, 'name', g.name);
      const locUltName = tData('generals', generalId, 'ultName', g.ultSkill.name);
      const ultDesc = evo && g.ultSkill.evoDesc
        ? tData('generals', generalId, 'ultEvoDesc', g.ultSkill.evoDesc)
        : tData('generals', generalId, 'ultDesc', g.ultSkill.desc);
      const durMap = {
        caocao: evo ? 6.5 : 5.0,
        liubei: evo ? 6.0 : 4.0,
        sunquan: evo ? 6.5 : 5.0,
        lubu: evo ? 6.5 : 5.0,
        zhaoyun: 2.5,
        huangyueying: 2.5,
        xiahoudun: evo ? 5.5 : 4.0,
        zhangliao: 2.8,
        guanyu: 3.0,
        zhugeliang: evo ? 5.0 : 4.0,
        zhouyu: evo ? 5.0 : 4.0,
        sunshangxiang: evo ? 6.5 : 5.0,
      };
      const bannerDur = durMap[generalId] || 3.2;
      this.activeUltBanner = {
        title: `${locGName} [${locUltName}]${evo ? tPair('・進化', ' EVO') : ''}`,
        desc: ultDesc,
        color: g.accent || '#fde047',
        life: bannerDur,
      };
      this.activeBuffBanners = this.activeBuffBanners.filter((b) => b.gid !== generalId);
      this.activeBuffBanners.push({
        gid: generalId,
        title: `${locGName} [${locUltName}]`,
        desc: ultDesc,
        color: g.accent || '#fde047',
        life: bannerDur,
        maxLife: bannerDur,
      });

      // 半屏壓場招牌特效
      this.fx.ultBeams.push({
        x: caster.x, y: caster.y, dir,
        color: g.accent || '#fde047',
        style: generalId,
        life: 0.85, maxLife: 0.85,
      });
      this.fx.rings.push({ x: caster.x, y: caster.y, r: 190, color: g.accent || '#fde047', life: 0.8, maxLife: 0.8 });
      this.fx.texts.push({ x: caster.x, y: caster.y - 54, text: `[${locUltName}]`, color: '#fde047', life: 1.7, maxLife: 1.7, big: true });
      spawnBurstParticles(this, caster.x, caster.y, 24, g.accent || '#fde047', 'spark');

      // 大絕純視覺無雙清場演出（掃飛大片敵軍雜兵爆成墨煙！）
      for (const e of enemies.slice(0, 3)) {
        spawnVisualKnockbackFodder(this, e.x, e.y, dir, 5, '#0f172a');
      }

      if (generalId === 'caocao') {
        const atkB = evo ? 1.28 : 1.20;
        const spdB = evo ? 1.22 : 1.15;
        const dur = evo ? 6.5 : 5.0;
        for (const a of allies) {
          a.buffs.atkMult = atkB; a.buffs.atkTimer = dur;
          a.buffs.spdMult = spdB; a.buffs.spdTimer = dur;
          this.fx.rings.push({ x: a.x, y: a.y, r: 70, color: '#60a5fa', life: 0.6, maxLife: 0.6 });
        }
      } else if (generalId === 'liubei') {
        const healPct = evo ? 0.16 : 0.10;
        const dur = evo ? 6.0 : 4.0;
        for (const a of allies) {
          const heal = Math.round(a.maxHp * healPct);
          a.hp = Math.min(a.maxHp, a.hp + heal);
          a.buffs.immuneCcTimer = dur;
          this.fx.texts.push({ x: a.x, y: a.y - 34, text: `+${heal}`, color: '#4ade80', life: 1.1, maxLife: 1.1 });
        }
      } else if (generalId === 'sunquan') {
        const shPct = evo ? 0.13 : 0.08;
        const aspdB = evo ? 1.30 : 1.20;
        const dur = evo ? 6.5 : 5.0;
        for (const a of allies) {
          a.buffs.shield = Math.round(a.maxHp * shPct);
          a.buffs.shieldTimer = dur;
          if (a.baseClass === 'archer') { a.buffs.aspdMult = aspdB; a.buffs.aspdTimer = dur; }
        }
      } else if (generalId === 'zhaoyun') {
        const dash = 135;
        caster.x = Math.max(140, Math.min(BATTLE_W - 140, caster.x + dir * dash));
        const dmgM = evo ? 1.90 : 1.45;
        const healPct = evo ? 0.11 : 0.06;
        for (const e of enemies) {
          if (dist(caster, e) <= 130) applyDamageToUnit(this, caster, e, caster.baseAtk * dmgM, 0.15, true);
        }
        if (dist(caster, enemyFort) <= 130 + FORT_RADIUS) {
          applyDamageToFort(this, caster, enemyFort, caster.baseAtk * dmgM);
        }
        for (const a of allies) {
          a.hp = Math.min(a.maxHp, a.hp + Math.round(a.maxHp * healPct));
        }
        pushDecal(this, { x: caster.x, y: caster.y + 8, kind: 'scorch', r: 34, life: 14, maxLife: 14 });
      } else if (generalId === 'lubu') {
        const dur = evo ? 6.5 : 5.0;
        caster.buffs.atkMult = evo ? 1.38 : 1.25;
        caster.buffs.atkTimer = dur;
        caster.buffs.lifesteal = evo ? 0.18 : 0.12;
        caster.buffs.lifestealTimer = dur;
        // 呂布天下無雙額外震擊周圍敵軍與城關（配合虎牢關破城）
        for (const e of enemies) {
          if (dist(caster, e) <= 165) applyDamageToUnit(this, caster, e, caster.baseAtk * (evo ? 1.45 : 1.15), 0.25, true);
        }
        if (dist(caster, enemyFort) <= 165 + FORT_RADIUS) {
          applyDamageToFort(this, caster, enemyFort, caster.baseAtk * (evo ? 1.65 : 1.25));
        }
        pushDecal(this, { x: caster.x, y: caster.y + 8, kind: 'scorch', r: 42, life: 16, maxLife: 16 });
      } else if (generalId === 'huangyueying') {
        this.timeLeft = Math.min(this.maxTime + 8, this.timeLeft + (evo ? 5 : 3));
        const shots = evo ? 4 : 3;
        const shotM = evo ? 0.80 : 0.60;
        for (let k = 0; k < shots; k++) {
          const target = enemies[k % Math.max(1, enemies.length)] || enemyFort;
          this.fx.projectiles.push({
            x: caster.x, y: caster.y - 24,
            tx: target.x, ty: target.y - 12,
            startX: caster.x, startY: caster.y - 24,
            t: 0, dur: 0.34 + k * 0.08,
            color: '#f59e0b', big: true,
            onHit: () => {
              if (target === enemyFort) applyDamageToFort(this, caster, enemyFort, caster.baseAtk * shotM);
              else if (target.alive) applyDamageToUnit(this, caster, target, caster.baseAtk * shotM, 0.2, true);
              pushDecal(this, { x: target.x, y: target.y + 6, kind: 'scorch', r: 20, life: 12, maxLife: 12 });
            },
          });
        }
      } else if (generalId === 'xiahoudun') {
        const dur = evo ? 5.5 : 4.0;
        caster.buffs.dmgReduce = evo ? 0.42 : 0.30;
        caster.buffs.dmgReduceTimer = dur;
        for (const e of enemies) {
          if (dist(caster, e) <= 200) {
            e.x += (caster.x - e.x) * 0.25;
            if (evo) applyDamageToUnit(this, caster, e, caster.baseAtk * 0.9, 0.1, true);
          }
        }
      } else if (generalId === 'zhangliao') {
        const dmgM = evo ? 1.75 : 1.30;
        caster.x = Math.max(140, Math.min(BATTLE_W - 140, caster.x + dir * 110));
        for (const e of enemies) {
          if (Math.abs(e.x - caster.x) <= 220 && Math.abs(e.y - caster.y) <= 95) {
            applyDamageToUnit(this, caster, e, caster.baseAtk * dmgM, 0.15, true);
            if (e.buffs.immuneCcTimer <= 0) e.x = Math.max(120, Math.min(BATTLE_W - 120, e.x + dir * 50));
          }
        }
      } else if (generalId === 'guanyu') {
        const dmgM = evo ? 2.10 : 1.60;
        const debuff = evo ? 0.78 : 0.85;
        for (const e of enemies) {
          if (dist(caster, e) <= 130) {
            applyDamageToUnit(this, caster, e, caster.baseAtk * dmgM, 0.2, true);
            e.buffs.atkMult = Math.min(e.buffs.atkMult || 1, debuff);
            e.buffs.atkTimer = 4.0;
          }
        }
        if (dist(caster, enemyFort) <= 130 + FORT_RADIUS) {
          applyDamageToFort(this, caster, enemyFort, caster.baseAtk * dmgM);
        }
      } else if (generalId === 'zhugeliang') {
        const dmgM = evo ? 1.65 : 1.20;
        const center = enemies[0] || enemyFort;
        for (const e of enemies) {
          if (dist(center, e) <= 150) {
            applyDamageToUnit(this, caster, e, caster.baseAtk * dmgM, 0.2, true);
            e.buffs.spdMult = 0.70; e.buffs.spdTimer = evo ? 5.0 : 4.0;
          }
        }
        pushDecal(this, { x: center.x, y: center.y + 8, kind: 'scorch', r: 44, life: 14, maxLife: 14 });
      } else if (generalId === 'zhouyu') {
        const dmgM = evo ? 1.85 : 1.35;
        const center = enemies[0] || enemyFort;
        for (const e of enemies) {
          if (Math.abs(e.x - center.x) <= 165 && Math.abs(e.y - center.y) <= 125) {
            applyDamageToUnit(this, caster, e, caster.baseAtk * dmgM, 0.2, true);
          }
        }
        if (Math.abs(enemyFort.x - center.x) <= 185) {
          applyDamageToFort(this, caster, enemyFort, caster.baseAtk * (dmgM * 0.75));
        }
        pushDecal(this, { x: center.x, y: center.y + 8, kind: 'scorch', r: 52, life: 16, maxLife: 16 });
      } else if (generalId === 'sunshangxiang') {
        const dur = evo ? 6.5 : 5.0;
        caster.buffs.aspdMult = evo ? 1.42 : 1.30;
        caster.buffs.aspdTimer = dur;
        caster.buffs.pierceBonus = evo ? 0.35 : 0.25;
        caster.buffs.pierceTimer = dur;
      }

      return { general: g, desc: this.activeUltBanner.desc };
    },

    tick(rawDt) {
      if (this.paused || this.finished) return;
      let dt = Math.min(0.05, rawDt) * this.speed;

      // 頓幀（Hit-stop）與破城慢動作
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
        this.screenShake = Math.max(0, this.screenShake - rawDt * 0.5);
        return;
      }
      if (this.slowMoTimer > 0) {
        this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
        dt *= 0.30;
      }

      this.elapsed += dt;
      this.screenShake = Math.max(0, this.screenShake - rawDt * 1.4);
      this.ultSpotlightTimer = Math.max(0, this.ultSpotlightTimer - rawDt);
      if (this.chargeCd > 0) this.chargeCd = Math.max(0, this.chargeCd - dt);
      if (this.activeUltBanner) {
        this.activeUltBanner.life -= rawDt;
        if (this.activeUltBanner.life <= 0) this.activeUltBanner = null;
      }
      if (this.activeBuffBanners.length) {
        for (const b of this.activeBuffBanners) b.life -= dt;
        this.activeBuffBanners = this.activeBuffBanners.filter((b) => b.life > 0);
      }

      // 0.6s 列陣展示期（不扣軍糧）
      if (this.showcaseTimer > 0) {
        this.showcaseTimer = Math.max(0, this.showcaseTimer - dt);
        updateFx(this, dt);
        return;
      }

      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        const aliveA = this.units.some((u) => u.side === 'attacker' && u.alive);
        const aliveD = this.units.some((u) => u.side === 'defender' && u.alive);
        if (this.isCoalitionBattle && !this.phase2Triggered && aliveA && aliveD) {
          this.phase2Triggered = true;
          this.paused = true;
          if (typeof this.onPhase2Trigger === 'function') this.onPhase2Trigger(this);
          return;
        }
        finishBattle(this, 'defender');
        return;
      }

      // 自然氣條充能 +4.0/s
      this.gauge = Math.min(100, this.gauge + 4.0 * dt * this.gaugeChargeMult);

      const attUnits = this.units.filter((u) => u.side === 'attacker' && u.alive);
      const defUnits = this.units.filter((u) => u.side === 'defender' && u.alive);

      // 狀態機切換：MARCHING -> ENGAGED
      if (this.attackerState === 'MARCHING') {
        for (const a of attUnits) {
          if (dist(a, this.forts.defender) <= a.rng + FORT_RADIUS) {
            this.attackerState = 'ENGAGED';
            break;
          }
          if (defUnits.some((d) => dist(a, d) <= a.rng + 16)) {
            this.attackerState = 'ENGAGED';
            break;
          }
        }
      }
      if (this.defenderState === 'IDLE') {
        for (const d of defUnits) {
          if (attUnits.some((a) => dist(d, a) <= DEFENDER_ALERT_DIST)) {
            this.defenderState = 'ENGAGED';
            break;
          }
        }
      }

      // 攻方行軍最慢移速
      const marchSpd = attUnits.length ? Math.min(...attUnits.map((u) => u.baseSpd * (u.buffs.spdTimer > 0 ? u.buffs.spdMult : 1))) : 60;

      // 更新雙方主堡（僅守方主堡發射城頭箭雨）
      this.forts.attacker.hitFlash = Math.max(0, this.forts.attacker.hitFlash - dt);
      this.forts.attacker.shakeT = Math.max(0, this.forts.attacker.shakeT - dt);
      const df = this.forts.defender;
      df.hitFlash = Math.max(0, df.hitFlash - dt);
      df.shakeT = Math.max(0, df.shakeT - dt);

      if (df.hp > 0 && attUnits.length > 0) {
        const rateMult = df.hp < df.maxHp * 0.40 ? 0.75 : 1.0;
        df.arrowTimer -= dt * rateMult;
        if (df.arrowTimer <= 0) {
          const inRange = attUnits.filter((a) => dist(df, a) <= 310 + FORT_RADIUS);
          if (inRange.length > 0) {
            df.arrowTimer = 2.0;
            this.sfxQueue.push('bow');
            const perArrowDmg = df.volleyDmg / df.arrowCount;
            for (let k = 0; k < df.arrowCount; k++) {
              const target = inRange[k % inRange.length];
              const ox = (Math.random() - 0.5) * 28;
              const oy = (Math.random() - 0.5) * 18;
              this.fx.projectiles.push({
                x: df.x - 12, y: df.y - 54,
                startX: df.x - 12, startY: df.y - 54,
                tx: target.x + ox, ty: target.y - 10 + oy,
                t: 0, dur: 0.44 + k * 0.05,
                color: '#fca5a5', fortArrow: true,
                onHit: () => {
                  if (target.alive) {
                    applyFortArrowDamage(this, target, perArrowDmg);
                  }
                  pushDecal(this, { x: target.x + ox, y: target.y + 6 + oy, kind: 'arrow', dir: -1, life: 16, maxLife: 16 });
                },
              });
            }
          } else {
            df.arrowTimer = 0.25;
          }
        }
      }

      // 更新每個武將小隊
      for (const u of this.units) {
        if (!u.alive) continue;
        u.hitFlash = Math.max(0, u.hitFlash - dt);
        u.shakeT = Math.max(0, u.shakeT - dt);
        u.lungeT = Math.max(0, u.lungeT - dt);
        u.blockRipple = Math.max(0, u.blockRipple - dt);
        tickBuffs(u, dt);

        const enemies = u.side === 'attacker' ? defUnits : attUnits;
        const enemyFort = u.side === 'attacker' ? this.forts.defender : this.forts.attacker;
        const spd = u.baseSpd * (u.buffs.spdTimer > 0 ? u.buffs.spdMult : 1);

        // 移動邏輯
        if (u.side === 'attacker' && this.attackerState === 'MARCHING') {
          u.x += marchSpd * dt;
          u.facingRight = true;
          if (Math.random() < dt * 3.5) spawnDust(this, u.x - 10, u.y + 4, 1);
        } else if (u.side === 'defender' && this.defenderState === 'IDLE') {
          u.facingRight = false;
        } else {
          // 尋敵（黃月英優先鎖定敵主堡；玩家可切換「優先集火敵將／強拆主堡」）
          let target = null;
          let targetIsFort = false;
          const playerFortFocus = u.isPlayer && this.tacticMode === 'fort';
          if ((u.generalId === 'huangyueying' && dist(u, enemyFort) <= u.rng + FORT_RADIUS + 40)
              || (playerFortFocus && dist(u, enemyFort) <= u.rng + FORT_RADIUS + 120)) {
            target = enemyFort;
            targetIsFort = true;
          } else {
            let bestD = Infinity;
            for (const e of enemies) {
              const d = dist(u, e);
              if (d < bestD) { bestD = d; target = e; }
            }
            const fortDist = dist(u, enemyFort) - FORT_RADIUS;
            if (!target || (playerFortFocus && fortDist < bestD + 60) || (!u.isPlayer && fortDist < bestD - 25)) {
              target = enemyFort;
              targetIsFort = true;
            }
          }

          if (target) {
            const dx = target.x - u.x;
            const dy = target.y - u.y;
            const d = Math.hypot(dx, dy) || 1;
            u.facingRight = dx >= 0;
            const stopDist = targetIsFort ? (u.rng + FORT_RADIUS - 8) : (u.rng - 6);

            if (d > stopDist) {
              u.x += (dx / d) * spd * dt;
              u.y += (dy / d) * spd * dt;
              if (Math.random() < dt * 4.5) spawnDust(this, u.x, u.y + 4, 1);
            } else {
              // 攻擊計時
              const aspdMult = u.buffs.aspdTimer > 0 ? u.buffs.aspdMult : 1;
              u.atkTimer -= dt * aspdMult;
              if (u.atkTimer <= 0) {
                u.atkTimer = u.aspd;
                performBasicAttack(this, u, target, targetIsFort);
              }
            }
          }
        }

        // Boids 同側小隊防重疊
        for (const other of this.units) {
          if (other === u || !other.alive || other.side !== u.side) continue;
          const dx = u.x - other.x;
          const dy = u.y - other.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < 62) {
            const push = (62 - d) * 1.4 * dt;
            u.x += (dx / d) * push;
            u.y += (dy / d) * push;
          }
        }
        u.x = Math.max(150, Math.min(BATTLE_W - 150, u.x));
        u.y = Math.max(95, Math.min(BATTLE_H - 95, u.y));

        // 個人自動技
        if (!u.isNpc && getGeneralMeta(u.generalId)?.autoSkill && (this.attackerState === 'ENGAGED' || this.defenderState === 'ENGAGED')) {
          u.autoSkillTimer -= dt;
          if (u.autoSkillTimer <= 0) {
            u.autoSkillTimer = u.autoSkillCd;
            triggerAutoSkill(this, u, enemies, enemyFort);
          }
        }

        // 同步寬陣視覺士兵位置與存活數量（嚴格由小隊 HP 比例決定）
        const aliveCount = Math.max(1, Math.ceil((u.hp / u.maxHp) * u.soldiers.length));
        const dir = u.facingRight ? 1 : -1;
        for (let i = 0; i < u.soldiers.length; i++) {
          const s = u.soldiers[i];
          const shouldAlive = u.alive && i < aliveCount;
          if (s.alive && !shouldAlive) {
            s.alive = false;
            spawnBurstParticles(this, s.x, s.y, 5, '#44403c', 'rubble');
            pushDecal(this, { x: s.x, y: s.y + 4, kind: 'weapon', life: 12, maxLife: 12 });
          }
          if (!s.alive) continue;
          const tx = u.x + (s.ox * (u.facingRight ? 1 : -1) * (u.side === 'attacker' ? 1 : -1));
          const ty = u.y + s.oy;
          s.x += (tx - s.x) * Math.min(1, dt * 8);
          s.y += (ty - s.y) * Math.min(1, dt * 8);
          s.lungeT = Math.max(0, s.lungeT - dt);
          s.hitFlash = Math.max(0, s.hitFlash - dt);
        }
      }

      updateFx(this, dt);

      // 檢查勝負
      if (this.forts.defender.hp <= 0) {
        finishBattle(this, 'attacker');
      } else if (this.forts.attacker.hp <= 0) {
        finishBattle(this, 'defender');
      } else if (this.units.filter((u) => u.side === 'attacker' && u.alive).length === 0) {
        finishBattle(this, 'defender');
      }
    },

    getOutcome() {
      const playerWon = (this.winnerSide === 'attacker' && this.isPlayerAttacker) || (this.winnerSide === 'defender' && !this.isPlayerAttacker);
      return {
        playerWon,
        winnerSide: this.winnerSide,
        timeLeft: this.timeLeft,
        attackerFortHp: Math.max(0, this.forts.attacker.hp),
        defenderFortHp: Math.max(0, this.forts.defender.hp),
        playerUnits: this.units.filter((u) => u.isPlayer).map((u) => ({
          generalId: u.generalId, unitType: u.unitType, initTroops: u.initTroops,
          hp: Math.max(0, u.hp), maxHp: u.maxHp, alive: u.alive,
        })),
        enemyUnits: this.units.filter((u) => !u.isPlayer).map((u) => ({
          generalId: u.generalId, unitType: u.unitType, initTroops: u.initTroops,
          hp: Math.max(0, u.hp), maxHp: u.maxHp, alive: u.alive,
        })),
      };
    },
  };

  return engine;
}

function tickBuffs(u, dt) {
  const b = u.buffs;
  if (b.atkTimer > 0) { b.atkTimer = Math.max(0, b.atkTimer - dt); if (b.atkTimer === 0) b.atkMult = 1; }
  if (b.spdTimer > 0) { b.spdTimer = Math.max(0, b.spdTimer - dt); if (b.spdTimer === 0) b.spdMult = 1; }
  if (b.aspdTimer > 0) { b.aspdTimer = Math.max(0, b.aspdTimer - dt); if (b.aspdTimer === 0) b.aspdMult = 1; }
  if (b.shieldTimer > 0) { b.shieldTimer = Math.max(0, b.shieldTimer - dt); if (b.shieldTimer === 0) b.shield = 0; }
  if (b.immuneCcTimer > 0) b.immuneCcTimer = Math.max(0, b.immuneCcTimer - dt);
  if (b.lifestealTimer > 0) { b.lifestealTimer = Math.max(0, b.lifestealTimer - dt); if (b.lifestealTimer === 0) b.lifesteal = 0; }
  if (b.defDebuffTimer > 0) { b.defDebuffTimer = Math.max(0, b.defDebuffTimer - dt); if (b.defDebuffTimer === 0) b.defDebuff = 0; }
  if (b.dmgReduceTimer > 0) { b.dmgReduceTimer = Math.max(0, b.dmgReduceTimer - dt); if (b.dmgReduceTimer === 0) b.dmgReduce = 0; }
  if (b.pierceTimer > 0) { b.pierceTimer = Math.max(0, b.pierceTimer - dt); if (b.pierceTimer === 0) b.pierceBonus = 0; }
}

function performBasicAttack(engine, attacker, target, targetIsFort) {
  const atk = attacker.baseAtk * (attacker.buffs.atkTimer > 0 ? attacker.buffs.atkMult : 1);
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const d = Math.hypot(dx, dy) || 1;
  const dir = dx >= 0 ? 1 : -1;

  attacker.lungeT = 0.14;
  attacker.lungeDx = (dx / d) * 11;
  attacker.lungeDy = (dy / d) * 6;
  for (const s of attacker.soldiers) if (s.alive) s.lungeT = 0.12;

  if (attacker.baseClass === 'archer') {
    engine.sfxQueue.push('bow');
    const isSpecial = attacker.isSpecial;
    engine.fx.projectiles.push({
      x: attacker.x, y: attacker.y - 22,
      startX: attacker.x, startY: attacker.y - 22,
      tx: target.x, ty: target.y - 12,
      t: 0, dur: 0.30,
      color: isSpecial ? '#fde047' : '#e7e5e4',
      big: isSpecial,
      onHit: () => {
        if (targetIsFort) applyDamageToFort(engine, attacker, target, atk);
        else if (target.alive) applyDamageToUnit(engine, attacker, target, atk, isSpecial ? 0.15 : 0, false);
        pushDecal(engine, { x: target.x + (Math.random() - 0.5) * 18, y: target.y + 6, kind: 'arrow', dir, life: 14, maxLife: 14 });
      },
    });
  } else {
    engine.sfxQueue.push('slash');
    engine.fx.slashes.push({
      x: target.x - dir * 10, y: target.y - 16,
      angle: Math.atan2(dy, dx),
      r: attacker.isSpecial ? 42 : 34,
      color: attacker.isPlayer ? '#fef08a' : '#fca5a5',
      life: 0.18, maxLife: 0.18,
    });
    if (targetIsFort) {
      applyDamageToFort(engine, attacker, target, atk);
    } else {
      applyDamageToUnit(engine, attacker, target, atk, 0, false);
      // 主將揮砍時觸發純視覺無雙擊飛雜兵（墨煙消散，不扣額外 HP）
      if (!attacker.isNpc && Math.random() < 0.72) {
        spawnVisualKnockbackFodder(engine, target.x, target.y, dir, attacker.isSpecial ? 3 : 2, '#1c1917');
      }
    }
  }
}

function triggerAutoSkill(engine, u, enemies, enemyFort) {
  const g = GENERALS[u.generalId];
  if (!g?.autoSkill) return;
  const dir = u.facingRight ? 1 : -1;
  engine.fx.rings.push({ x: u.x, y: u.y, r: 78, color: g.accent || '#fde047', life: 0.52, maxLife: 0.52 });
  const locAutoName = tData('generals', u.generalId, 'autoName', g.autoSkill.name);
  engine.fx.texts.push({ x: u.x, y: u.y - 44, text: `[${locAutoName}]`, color: '#fde047', life: 1.25, maxLife: 1.25, big: true });
  spawnBurstParticles(engine, u.x, u.y, 10, g.accent || '#fde047', 'spark');

  const atk = u.baseAtk * (u.buffs.atkTimer > 0 ? u.buffs.atkMult : 1) * u.skillDmgMult;
  if (u.generalId === 'caocao') {
    const allies = engine.units.filter((a) => a.side === u.side && a.alive);
    const dur = u.autoEvo ? 5 : 4;
    const mult = u.autoEvo ? 1.22 : 1.15;
    u.buffs.aspdMult = mult; u.buffs.aspdTimer = dur;
    const nearest = allies.filter((a) => a !== u).sort((a, b) => dist(u, a) - dist(u, b))[0];
    if (nearest) { nearest.buffs.aspdMult = mult; nearest.buffs.aspdTimer = dur; }
  } else if (u.generalId === 'liubei') {
    const allies = engine.units.filter((a) => a.side === u.side && a.alive);
    const pct = u.autoEvo ? 0.09 : 0.06;
    const lowest = [...allies].sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
    for (const t of new Set([u, lowest].filter(Boolean))) {
      const heal = Math.round(t.maxHp * pct);
      t.hp = Math.min(t.maxHp, t.hp + heal);
      engine.fx.texts.push({ x: t.x, y: t.y - 32, text: `+${heal}`, color: '#4ade80', life: 0.9, maxLife: 0.9 });
    }
  } else if (u.generalId === 'sunquan') {
    const nearest = [...enemies].sort((a, b) => dist(u, a) - dist(u, b))[0];
    if (nearest && dist(u, nearest) <= 300) {
      applyDamageToUnit(engine, u, nearest, atk * 1.20, 0, true);
      spawnVisualKnockbackFodder(engine, nearest.x, nearest.y, dir, 2, '#1c1917');
    }
    for (const a of engine.units) {
      if (a.side === u.side && a.alive && a.baseClass === 'archer') {
        a.buffs.aspdMult = u.autoEvo ? 1.18 : 1.12;
        a.buffs.aspdTimer = 3.5;
      }
    }
  } else if (u.generalId === 'zhaoyun') {
    for (const e of enemies) {
      if (dist(u, e) <= 115) {
        applyDamageToUnit(engine, u, e, atk * 1.25, 0.1, true);
        spawnVisualKnockbackFodder(engine, e.x, e.y, dir, 3, '#1c1917');
      }
    }
    u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * (u.autoEvo ? 0.07 : 0.04)));
  } else if (u.generalId === 'lubu') {
    for (const e of enemies) {
      if (dist(u, e) <= 125) {
        applyDamageToUnit(engine, u, e, atk * 1.35, u.autoEvo ? 0.25 : 0.15, true);
        spawnVisualKnockbackFodder(engine, e.x, e.y, dir, 4, '#0f172a');
      }
    }
    if (dist(u, enemyFort) <= 125 + FORT_RADIUS) {
      applyDamageToFort(engine, u, enemyFort, atk * 1.1);
    }
  } else if (u.generalId === 'huangyueying') {
    if (dist(u, enemyFort) <= 320 + FORT_RADIUS) {
      applyDamageToFort(engine, u, enemyFort, atk * 1.40);
    } else if (enemies[0]) {
      applyDamageToUnit(engine, u, enemies[0], atk * 1.40, 0.15, true);
    }
  } else if (u.generalId === 'xiahoudun') {
    const shPct = u.autoEvo ? 0.12 : 0.08;
    u.buffs.shield = Math.round(u.maxHp * shPct);
    u.buffs.shieldTimer = 4.5;
    for (const e of enemies) {
      if (dist(u, e) <= 95) applyDamageToUnit(engine, u, e, atk * (u.autoEvo ? 1.10 : 0.80), 0.1, true);
    }
  } else if (u.generalId === 'zhangliao') {
    for (const e of enemies) {
      if (dist(u, e) <= 115) {
        applyDamageToUnit(engine, u, e, atk * (u.autoEvo ? 1.60 : 1.25), 0.12, true);
        e.buffs.defDebuff = u.autoEvo ? 0.28 : 0.20;
        e.buffs.defDebuffTimer = u.autoEvo ? 4.0 : 3.0;
      }
    }
  } else if (u.generalId === 'guanyu') {
    for (const e of enemies) {
      if (dist(u, e) <= 125) {
        applyDamageToUnit(engine, u, e, atk * (u.autoEvo ? 1.70 : 1.30), 0.15, true);
        spawnVisualKnockbackFodder(engine, e.x, e.y, dir, 3, '#1c1917');
      }
    }
  } else if (u.generalId === 'zhugeliang') {
    const target = [...enemies].sort((a, b) => dist(u, a) - dist(u, b))[0];
    if (target && dist(u, target) <= 300) {
      for (const e of enemies) {
        if (dist(target, e) <= 85) {
          e.buffs.spdMult = u.autoEvo ? 0.70 : 0.80; e.buffs.spdTimer = u.autoEvo ? 4.2 : 3.0;
          e.buffs.aspdMult = u.autoEvo ? 0.75 : 0.82; e.buffs.aspdTimer = u.autoEvo ? 4.2 : 3.0;
        }
      }
    }
  } else if (u.generalId === 'zhouyu') {
    const target = [...enemies].sort((a, b) => dist(u, a) - dist(u, b))[0];
    if (target) {
      for (const e of enemies) {
        if (dist(target, e) <= 95) {
          applyDamageToUnit(engine, u, e, atk * (u.autoEvo ? 1.20 : 0.88), 0.12, true);
        }
      }
    }
  } else if (u.generalId === 'sunshangxiang') {
    const sorted = [...enemies].filter((e) => dist(u, e) <= 310).sort((a, b) => dist(u, b) - dist(u, a));
    const backline = sorted[0];
    if (backline) {
      const m = u.autoEvo ? 0.85 : 0.65;
      applyDamageToUnit(engine, u, backline, atk * m, 0.15, true);
      applyDamageToUnit(engine, u, backline, atk * m, 0.15, true);
    }
  }
}

function applyDamageToUnit(engine, attacker, target, rawAtk, pierce, isSkill) {
  if (!target.alive) return;
  if (target.side === 'attacker' && engine.attackerState === 'MARCHING') engine.attackerState = 'ENGAGED';
  if (target.side === 'defender' && engine.defenderState === 'IDLE') engine.defenderState = 'ENGAGED';

  const attMeta = UNIT_TYPES[attacker.unitType] || UNIT_TYPES.infantry;
  const tgtMeta = UNIT_TYPES[target.unitType] || UNIT_TYPES.infantry;
  const isCounter = attMeta.counters === target.baseClass;
  const isCountered = tgtMeta.counters === attacker.baseClass;
  const counterMult = isCounter
    ? (engine.isTacticsM4 ? 1.45 : 1.25)
    : (isCountered && engine.isTacticsM4 ? 0.75 : 1.0);
  const extraPierce = (attacker.buffs.pierceTimer > 0 ? (attacker.buffs.pierceBonus || 0) : 0)
    + (!isSkill ? (attacker.baseArmorPierce || 0) : 0)
    + (attacker.cityArmorPierce || 0);
  const effDef = Math.max(0, target.baseDef * (1 - (target.buffs.defDebuffTimer > 0 ? target.buffs.defDebuff : 0)) * (1 - Math.min(0.9, pierce + extraPierce)));
  const dr = target.buffs.dmgReduceTimer > 0 ? (target.buffs.dmgReduce || 0) : 0;
  let dmg = Math.max(4, Math.round(rawAtk * counterMult * (100 / (100 + effDef)) * (1 - dr)));

  if (target.buffs.shield > 0) {
    const absorb = Math.min(target.buffs.shield, dmg);
    target.buffs.shield -= absorb;
    dmg -= absorb;
    target.blockRipple = 0.26;
  }

  const prevHp = target.hp;
  target.hp = Math.max(0, target.hp - dmg);
  target.hitFlash = 0.09;
  target.shakeT = 0.16;
  if (target.unitType === 'tiger_guard') target.blockRipple = 0.26;
  for (const s of target.soldiers) if (s.alive && Math.random() < 0.45) s.hitFlash = 0.08;

  if (attacker.buffs.lifesteal > 0 && dmg > 0) {
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.round(dmg * attacker.buffs.lifesteal));
  }

  // 戰損充能（每損 100 等效通用兵 +6.0）
  const lostRatio = (prevHp - target.hp) / Math.max(1, target.maxHp);
  const lostEquivTroops = lostRatio * target.initTroops * (UNIT_TYPES[target.unitType]?.ratio || 1);
  engine.gauge = Math.min(100, engine.gauge + (lostEquivTroops / 100) * 6.0 * engine.gaugeChargeMult);

  engine.fx.texts.push({
    x: target.x + (Math.random() - 0.5) * 18,
    y: target.y - 30,
    text: `${counterMult > 1 ? tPair('剋!', 'CRIT! ') : ''}-${dmg}`,
    color: isSkill ? '#fde047' : (counterMult > 1 ? '#fb923c' : '#f5f5f4'),
    life: 0.72, maxLife: 0.72,
  });

  if (target.hp <= 0) {
    target.alive = false;
    spawnBurstParticles(engine, target.x, target.y, 16, '#fbbf24', 'spark');
    pushDecal(engine, { x: target.x, y: target.y + 6, kind: 'scorch', r: 22, life: 16, maxLife: 16 });
    if (!target.isPlayer) {
      const killGain = (12 + (attacker.killGaugeBonus || 0)) * engine.gaugeChargeMult;
      engine.gauge = Math.min(100, engine.gauge + killGain);
      engine.hitStopTimer = 0.12;
      engine.screenShake = Math.max(engine.screenShake, 0.28);
      engine.fx.rings.push({ x: target.x, y: target.y, r: 95, color: '#fde047', life: 0.65, maxLife: 0.65 });
      const locTgt = tData('generals', target.generalId, 'name', target.name);
      engine.fx.texts.push({ x: target.x, y: target.y - 46, text: tPair(`斬將！${locTgt}敗退 (+12%氣條)`, `SLAIN! ${locTgt} (+12% Gauge)`), color: '#fde047', life: 1.5, maxLife: 1.5, big: true });
    } else {
      const locTgt = tData('generals', target.generalId, 'name', target.name);
      engine.fx.texts.push({ x: target.x, y: target.y - 42, text: tPair(`${locTgt}撤退`, `${locTgt} Retreated`), color: '#f87171', life: 1.3, maxLife: 1.3 });
    }
  }
}

function applyFortArrowDamage(engine, target, rawDmg) {
  if (!target.alive) return;
  if (target.side === 'attacker' && engine.attackerState === 'MARCHING') engine.attackerState = 'ENGAGED';
  const dmg = Math.max(3, Math.round(rawDmg * (100 / (100 + target.baseDef))));
  const prevHp = target.hp;
  target.hp = Math.max(0, target.hp - dmg);
  target.hitFlash = 0.08;
  target.shakeT = 0.12;

  const lostRatio = (prevHp - target.hp) / Math.max(1, target.maxHp);
  const lostEquiv = lostRatio * target.initTroops * (UNIT_TYPES[target.unitType]?.ratio || 1);
  engine.gauge = Math.min(100, engine.gauge + (lostEquiv / 100) * 6.0 * engine.gaugeChargeMult);

  engine.fx.texts.push({ x: target.x, y: target.y - 26, text: `${tPair('箭', 'ARW')}-${dmg}`, color: '#fca5a5', life: 0.6, maxLife: 0.6 });
  if (target.hp <= 0) {
    target.alive = false;
    spawnBurstParticles(engine, target.x, target.y, 12, '#ef4444', 'rubble');
  }
}

function applyDamageToFort(engine, attacker, fort, rawAtk) {
  if (fort.hp <= 0) return;
  const dmg = Math.max(5, Math.round(rawAtk * (attacker.fortDmgMult || 1.0) * (100 / (100 + FORT_DEF))));
  fort.hp = Math.max(0, fort.hp - dmg);
  fort.hitFlash = 0.10;
  fort.shakeT = 0.18;
  spawnBurstParticles(engine, fort.x + (Math.random() - 0.5) * 32, fort.y - 12, 6, '#d6d3d1', 'rubble');
  engine.fx.texts.push({ x: fort.x, y: fort.y - 54, text: `-${dmg}`, color: '#fbbf24', life: 0.75, maxLife: 0.75 });

  // 每削去敵主堡 10% HP 氣條 +4%
  if (fort === engine.forts.defender && attacker.isPlayer) {
    const curM = Math.floor((fort.hp / Math.max(1, fort.maxHp)) * 10);
    if (curM < fort.lastGaugeMilestone) {
      const diff = fort.lastGaugeMilestone - curM;
      fort.lastGaugeMilestone = curM;
      engine.gauge = Math.min(100, engine.gauge + diff * 4 * engine.gaugeChargeMult);
    }
  }
}

function finishBattle(engine, winnerSide) {
  if (engine.finished) return;
  engine.finished = true;
  engine.winnerSide = winnerSide;
  engine.slowMoTimer = 0.35;
  engine.screenShake = 0.55;
  engine.sfxQueue.push('fortFall');
  const fallenFort = winnerSide === 'attacker' ? engine.forts.defender : engine.forts.attacker;
  spawnBurstParticles(engine, fallenFort.x, fallenFort.y - 10, 32, '#f97316', 'rubble');
  spawnBurstParticles(engine, fallenFort.x, fallenFort.y - 18, 22, '#fde047', 'spark');
}

function updateFx(engine, dt) {
  for (let i = engine.fx.projectiles.length - 1; i >= 0; i--) {
    const p = engine.fx.projectiles[i];
    p.t += dt;
    const u = Math.min(1, p.t / p.dur);
    p.x = p.startX + (p.tx - p.startX) * u;
    p.y = p.startY + (p.ty - p.startY) * u - Math.sin(u * Math.PI) * (p.fortArrow ? 68 : 34);
    if (u >= 1) {
      if (p.onHit) p.onHit();
      engine.fx.projectiles.splice(i, 1);
    }
  }
  for (let i = engine.fx.slashes.length - 1; i >= 0; i--) {
    engine.fx.slashes[i].life -= dt;
    if (engine.fx.slashes[i].life <= 0) engine.fx.slashes.splice(i, 1);
  }
  for (let i = engine.fx.rings.length - 1; i >= 0; i--) {
    engine.fx.rings[i].life -= dt;
    if (engine.fx.rings[i].life <= 0) engine.fx.rings.splice(i, 1);
  }
  for (let i = engine.fx.ultBeams.length - 1; i >= 0; i--) {
    engine.fx.ultBeams[i].life -= dt;
    if (engine.fx.ultBeams[i].life <= 0) engine.fx.ultBeams.splice(i, 1);
  }
  for (let i = engine.fx.particles.length - 1; i >= 0; i--) {
    const pt = engine.fx.particles[i];
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vz -= 420 * dt;
    pt.z += pt.vz * dt;
    if (pt.z < 0) { pt.z = 0; pt.vz *= -0.42; pt.vx *= 0.65; }
    if (pt.life <= 0) engine.fx.particles.splice(i, 1);
  }
  for (let i = engine.fx.dust.length - 1; i >= 0; i--) {
    const d = engine.fx.dust[i];
    d.life -= dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.r += dt * 12;
    if (d.life <= 0) engine.fx.dust.splice(i, 1);
  }
  for (let i = engine.fx.knockbacks.length - 1; i >= 0; i--) {
    const k = engine.fx.knockbacks[i];
    k.life -= dt;
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.vz -= 460 * dt;
    k.z = Math.max(0, k.z + k.vz * dt);
    k.rot += k.vrot * dt;
    if (k.life <= 0) {
      // 落地消散成水墨煙霧
      spawnDust(engine, k.x, k.y, 2);
      engine.fx.knockbacks.splice(i, 1);
    }
  }
  for (let i = engine.fx.decals.length - 1; i >= 0; i--) {
    engine.fx.decals[i].life -= dt;
    if (engine.fx.decals[i].life <= 0) engine.fx.decals.splice(i, 1);
  }
  for (let i = engine.fx.texts.length - 1; i >= 0; i--) {
    const tx = engine.fx.texts[i];
    tx.life -= dt;
    tx.y -= 22 * dt;
    if (tx.life <= 0) engine.fx.texts.splice(i, 1);
  }
}

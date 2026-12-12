/**
 * 《墨甲三國》v2.0 2.5D 獨立多兵混戰＋微型城鎮攻防引擎
 * 邏輯平面：1000 × 600；每支武將隊伍展開為 1 名領軍武將＋N 隻獨立作戰小兵（Boids 分離推擠、各自索敵）
 * 守方右側依城池等級佈設主城＋可摧毀外圍箭塔與營舍，支援碎石／火星物理粒子與全場微震
 */
import {
  GENERALS, UNIT_TYPES, FORMATIONS, APTITUDE_LABELS,
} from '../config/data.js';
import {
  computeCityOutputs, hasGeneral, hasLv3City, getCityMaxFortHp,
} from './gameState.js';

export const BATTLE_W = 1000;
export const BATTLE_H = 600;
export const FORT_RADIUS = 44;
export const FORT_DEF = 30;
export const ATT_FORT_POS = { x: 85, y: 300 };
export const DEF_FORT_POS = { x: 905, y: 300 };
export const DEFENDER_ALERT_DIST = 390;

export function createBattleEngine(state, config) {
  const isPlayerAttacker = config.mode === 'attack';
  const playerFac = state.playerFaction;
  const originCity = state.cities[config.originCityId];
  const targetCity = state.cities[config.targetCityId];

  const playerOriginOut = originCity && originCity.owner === playerFac ? computeCityOutputs(state, originCity) : null;
  const playerTargetOut = targetCity && targetCity.owner === playerFac ? computeCityOutputs(state, targetCity) : null;

  const pChangan = hasLv3City(state, playerFac, 'changan');
  const pChibi = hasLv3City(state, playerFac, 'chibi');
  const pXiangyang = hasLv3City(state, playerFac, 'xiangyang');
  const pGuandu = isPlayerAttacker && hasLv3City(state, playerFac, 'guandu');

  let maxTime = 32;
  if (isPlayerAttacker) {
    if (hasGeneral(state, playerFac, 'zhaoyun')) maxTime += 4;
    if (hasLv3City(state, playerFac, 'chengdu')) maxTime += 6;
    if (playerOriginOut) maxTime += playerOriginOut.foodTimeBonus;
    maxTime += state.activeEffects.attackFoodTimeDelta || 0;
  }
  maxTime = Math.max(20, maxTime);

  const squads = [];
  const entities = [];

  const spawnSquad = (squad, side, idx, formationKey, isPlayerSide) => {
    const g = GENERALS[squad.generalId] || GENERALS.deputy;
    const ut = UNIT_TYPES[squad.unitType] || UNIT_TYPES.infantry;
    const aptLv = g.aptitude[ut.baseClass] ?? 0;
    const aptBonus = APTITUDE_LABELS[aptLv].bonus;

    const effectiveTroops = (isPlayerSide && pGuandu) ? Math.round(squad.troops * 1.15) : squad.troops;
    const commonEq = effectiveTroops * ut.ratio;

    let totalHp = (effectiveTroops / 100) * ut.hpPer100 * (1 + aptBonus);
    let totalAtk = (effectiveTroops / 100) * ut.atkPer100 * (1 + aptBonus);
    let def = ut.def * (1 + aptBonus);
    let spd = ut.spd;

    if (isPlayerSide) {
      if (isPlayerAttacker && playerOriginOut) totalAtk *= (1 + playerOriginOut.atkBonus);
      if (!isPlayerAttacker && playerTargetOut) def *= (1 + playerTargetOut.defenseDefBonus);
      if (pChangan) { totalHp *= 1.12; def *= 1.12; }
      if (ut.baseClass === 'cavalry' && state.activeEffects.cavalryBuffSeasons > 0) {
        totalAtk *= 1.12; spd *= 1.12;
      }
      if (ut.baseClass === 'archer' && state.activeEffects.archerBuffSeasons > 0) {
        totalAtk *= 1.12;
      }
    }

    const form = FORMATIONS[formationKey] || FORMATIONS.wedge;
    const presetSlots = form.gridSlots || [
      { col: 2, row: 1 }, { col: 0, row: 0 }, { col: 0, row: 2 }, { col: 1, row: 1 },
    ];
    const slot = (squad.slot && typeof squad.slot.col === 'number' && typeof squad.slot.row === 'number')
      ? squad.slot
      : presetSlots[idx % presetSlots.length];
    const dirSign = side === 'attacker' ? 1 : -1;
    const anchorX = side === 'attacker' ? 245 : 745;
    const anchorY = 300;
    const baseX = anchorX + (slot.col - 1) * 95 * dirSign;
    const baseY = anchorY + (slot.row - 1) * 135;

    const squadId = `${side}_${idx}_${g.id}`;
    const soldierCount = Math.max(4, Math.min(12, Math.round(commonEq / 55)));
    const leaderHp = Math.max(40, Math.round(totalHp * 0.34));
    const soldierHp = Math.max(20, Math.round((totalHp * 0.66) / soldierCount));
    const leaderAtk = totalAtk * 0.34;
    const soldierAtk = (totalAtk * 0.66) / soldierCount;

    const makeBuffs = () => ({
      atkMult: 1, atkTimer: 0,
      spdMult: 1, spdTimer: 0,
      aspdMult: 1, aspdTimer: 0,
      shield: 0, shieldTimer: 0,
      lifesteal: 0, lifestealTimer: 0,
      immuneCcTimer: 0,
      defShred: 0, defShredTimer: 0,
    });

    const squadRec = {
      squadId,
      side,
      isPlayer: isPlayerSide,
      generalId: g.id,
      name: g.name,
      isNpc: Boolean(g.isNpc),
      unitType: ut.id,
      baseClass: ut.baseClass,
      isSpecial: ut.isSpecial,
      initTroops: squad.troops,
      commonEq,
      totalMaxHp: leaderHp + soldierHp * soldierCount,
      lostCommonTracked: 0,
      leaderUid: `${squadId}_L`,
      memberUids: [],
    };

    // 1. 領軍武將實體（身形高大、帶披風與光環、施放自動技與主動大絕）
    const leader = {
      uid: squadRec.leaderUid,
      squadId,
      isLeader: true,
      side,
      isPlayer: isPlayerSide,
      generalId: g.id,
      name: g.name,
      isNpc: Boolean(g.isNpc),
      unitType: ut.id,
      baseClass: ut.baseClass,
      isSpecial: ut.isSpecial,
      hp: leaderHp,
      maxHp: leaderHp,
      atk: leaderAtk,
      def: def * 1.1,
      spd,
      rng: ut.rng,
      atkInterval: ut.atkInterval,
      atkTimer: 0.2 + idx * 0.07,
      skillCd: (g.autoSkill?.cd || 9) * (isPlayerSide && pChibi ? 0.85 : 1),
      skillTimer: 2.0 + idx * 0.45,
      skillDmgMult: isPlayerSide && pChibi ? 1.15 : 1,
      x: baseX,
      y: baseY,
      facingRight: side === 'attacker',
      alive: true,
      buffs: makeBuffs(),
      hitFlash: 0,
      shakeT: 0,
      lungeT: 0,
      lungeDx: 0,
      lungeDy: 0,
      blockRipple: 0,
      chargeTrail: [],
      seed: idx * 3.1 + 0.5,
    };
    entities.push(leader);
    squadRec.memberUids.push(leader.uid);

    // 2. N 隻獨立作戰 2.5D 小兵實體（圍繞主將列陣，交戰後各自獨立索敵與散開包圍）
    for (let k = 0; k < soldierCount; k++) {
      const ring = k < 6 ? 1 : 2;
      const angle = (k / (ring === 1 ? Math.min(6, soldierCount) : Math.max(1, soldierCount - 6))) * Math.PI * 2 + ring * 0.45;
      const rx = (ring === 1 ? 26 : 48) * (ut.baseClass === 'cavalry' ? 1.15 : 1);
      const ry = (ring === 1 ? 24 : 44);
      const sx = Math.max(118, Math.min(882, baseX + Math.cos(angle) * rx - dirSign * (ring === 1 ? 4 : 10)));
      const sy = Math.max(76, Math.min(524, baseY + Math.sin(angle) * ry));

      const sUid = `${squadId}_S${k}`;
      entities.push({
        uid: sUid,
        squadId,
        isLeader: false,
        side,
        isPlayer: isPlayerSide,
        generalId: g.id,
        name: g.name,
        isNpc: Boolean(g.isNpc),
        unitType: ut.id,
        baseClass: ut.baseClass,
        isSpecial: ut.isSpecial,
        hp: soldierHp,
        maxHp: soldierHp,
        atk: soldierAtk,
        def,
        spd: spd * (0.95 + (k % 3) * 0.05),
        rng: ut.rng,
        atkInterval: ut.atkInterval * (0.94 + (k % 4) * 0.04),
        atkTimer: 0.15 + (k % 5) * 0.12,
        skillCd: 999,
        skillTimer: 999,
        skillDmgMult: 1,
        x: sx,
        y: sy,
        facingRight: side === 'attacker',
        alive: true,
        buffs: makeBuffs(),
        hitFlash: 0,
        shakeT: 0,
        lungeT: 0,
        lungeDx: 0,
        lungeDy: 0,
        blockRipple: 0,
        chargeTrail: [],
        seed: idx * 7 + k * 1.73,
      });
      squadRec.memberUids.push(sUid);
    }

    squads.push(squadRec);
  };

  const attSquads = isPlayerAttacker ? config.playerSquads : config.enemySquads;
  const defSquads = isPlayerAttacker ? config.enemySquads : config.playerSquads;
  const attForm = isPlayerAttacker ? config.playerFormation : config.enemyFormation;
  const defForm = isPlayerAttacker ? config.enemyFormation : config.playerFormation;

  attSquads.forEach((sq, i) => spawnSquad(sq, 'attacker', i, attForm, isPlayerAttacker));
  defSquads.forEach((sq, i) => spawnSquad(sq, 'defender', i, defForm, !isPlayerAttacker));

  // 守方微型城鎮防線：依目標城池等級配置外圍可摧毀建築（含守城箭塔會射箭反擊！）
  const cityLv = targetCity?.level || 1;
  const structures = [];
  const towerHp = 180 + cityLv * 70;
  const houseHp = 150 + cityLv * 55;
  structures.push({
    id: 'def_tower_n', side: 'defender', isPlayer: !isPlayerAttacker,
    type: 'beacon', name: '北箭塔',
    x: 815, y: 185, radius: 28,
    hp: towerHp, maxHp: towerHp, def: 22,
    destroyed: false, hitFlash: 0, shakeT: 0,
    canShoot: true, rng: 265, atk: 14 + cityLv * 4, atkTimer: 0.9, atkInterval: 1.45,
  });
  structures.push({
    id: 'def_house_s', side: 'defender', isPlayer: !isPlayerAttacker,
    type: cityLv >= 2 ? 'beacon' : 'house',
    name: cityLv >= 2 ? '南箭塔' : '外圍民居',
    x: 825, y: 418, radius: 28,
    hp: cityLv >= 2 ? towerHp : houseHp,
    maxHp: cityLv >= 2 ? towerHp : houseHp,
    def: 18,
    destroyed: false, hitFlash: 0, shakeT: 0,
    canShoot: cityLv >= 2, rng: 265, atk: 14 + cityLv * 4, atkTimer: 1.2, atkInterval: 1.5,
  });
  if (cityLv >= 2) {
    structures.push({
      id: 'def_barracks_m', side: 'defender', isPlayer: !isPlayerAttacker,
      type: 'barracks', name: '前哨營帳',
      x: 770, y: 300, radius: 28,
      hp: houseHp + 50, maxHp: houseHp + 50, def: 20,
      destroyed: false, hitFlash: 0, shakeT: 0,
      canShoot: false, rng: 0, atk: 0, atkTimer: 99, atkInterval: 99,
    });
  }

  const attFortMaxHp = originCity ? getCityMaxFortHp(state, originCity) : 1000;
  const defFortMaxHp = getCityMaxFortHp(state, targetCity);

  let initGauge = state.activeEffects.nextBattleGaugeStart || 0;
  if (!isPlayerAttacker && playerTargetOut) {
    initGauge += playerTargetOut.defenseGaugeBonus;
  }
  const gaugeRateMult = pXiangyang ? 1.25 : 1.0;

  const engine = {
    mode: config.mode,
    season: state.season || 1,
    isPlayerAttacker,
    playerFaction: playerFac,
    enemyFaction: isPlayerAttacker ? targetCity.owner : config.enemyFaction,
    timeLeft: maxTime,
    maxTime,
    elapsed: 0,
    prepFreezeTimer: 0.65,
    speed: 1,
    paused: false,
    finished: false,
    winnerSide: null,

    attackerState: 'MARCHING',
    defenderState: 'IDLE',

    forts: {
      attacker: { x: ATT_FORT_POS.x, y: ATT_FORT_POS.y, hp: attFortMaxHp, maxHp: attFortMaxHp, def: FORT_DEF, hitFlash: 0, shakeT: 0, lostPctSteps: 0 },
      defender: { x: DEF_FORT_POS.x, y: DEF_FORT_POS.y, hp: defFortMaxHp, maxHp: defFortMaxHp, def: FORT_DEF, hitFlash: 0, shakeT: 0, lostPctSteps: 0 },
    },
    structures,
    squads,
    entities,
    // 兼容舊介面：units 指向各小隊領軍武將（供底部大絕列檢查存活狀態）
    units: entities.filter((e) => e.isLeader),

    gauge: Math.min(100, initGauge),
    gaugeRateMult,
    screenShake: 0,
    activeUltBanner: null, // { title, desc, color, life }

    fx: {
      projectiles: [],
      slashes: [],
      rings: [],
      particles: [],
      texts: [],
    },
    sfxQueue: [],

    getPlayerUnits() { return this.units.filter((u) => u.isPlayer); },
    getEnemyUnits() { return this.units.filter((u) => !u.isPlayer); },

    castUltimate(generalId) {
      if (this.finished || this.gauge < 100) return null;
      const caster = this.units.find((u) => u.isPlayer && u.alive && u.generalId === generalId);
      if (!caster || caster.isNpc || !GENERALS[caster.generalId]?.ultSkill) return null;

      this.gauge = 0;
      const g = GENERALS[generalId];
      const allies = this.entities.filter((e) => e.side === caster.side && e.alive);
      const enemies = this.entities.filter((e) => e.side !== caster.side && e.alive);
      const enemyFort = caster.side === 'attacker' ? this.forts.defender : this.forts.attacker;
      const dir = caster.side === 'attacker' ? 1 : -1;

      this.sfxQueue.push('ult');
      this.screenShake = Math.max(this.screenShake, 0.35);
      this.activeUltBanner = {
        title: `${g.name}【${g.ultSkill.name}】`,
        desc: g.ultSkill.desc,
        color: g.accent || '#fde047',
        life: 3.2,
      };
      this.fx.rings.push({ x: caster.x, y: caster.y, r: 150, color: g.accent || '#fde047', life: 0.75, maxLife: 0.75 });
      this.fx.texts.push({ x: caster.x, y: caster.y - 44, text: `【${g.ultSkill.name}】`, color: '#fde047', life: 1.6, maxLife: 1.6, big: true });
      spawnBurstParticles(this, caster.x, caster.y, 18, g.accent || '#fde047', 'spark');

      if (generalId === 'caocao') {
        for (const a of allies) {
          a.buffs.atkMult = 1.20; a.buffs.atkTimer = 5;
          a.buffs.spdMult = 1.15; a.buffs.spdTimer = 5;
          if (a.isLeader) this.fx.rings.push({ x: a.x, y: a.y, r: 58, color: '#60a5fa', life: 0.55, maxLife: 0.55 });
        }
      } else if (generalId === 'liubei') {
        for (const a of allies) {
          const heal = Math.round(a.maxHp * 0.10);
          a.hp = Math.min(a.maxHp, a.hp + heal);
          a.buffs.immuneCcTimer = 4;
          if (a.isLeader) {
            this.fx.texts.push({ x: a.x, y: a.y - 26, text: `+${heal} 回血`, color: '#4ade80', life: 1.0, maxLife: 1.0 });
            spawnBurstParticles(this, a.x, a.y, 10, '#4ade80', 'heal');
          }
        }
      } else if (generalId === 'sunquan') {
        for (const a of allies) {
          a.buffs.shield = Math.max(a.buffs.shield, Math.round(a.maxHp * 0.08));
          a.buffs.shieldTimer = 5;
          if (a.baseClass === 'archer') {
            a.buffs.aspdMult = 1.20; a.buffs.aspdTimer = 5;
          }
          if (a.isLeader) this.fx.rings.push({ x: a.x, y: a.y, r: 58, color: '#38bdf8', life: 0.55, maxLife: 0.55 });
        }
      } else if (generalId === 'zhaoyun') {
        caster.x = Math.max(120, Math.min(880, caster.x + dir * 120));
        this.fx.rings.push({ x: caster.x, y: caster.y, r: 95, color: '#93c5fd', life: 0.65, maxLife: 0.65 });
        spawnBurstParticles(this, caster.x, caster.y, 16, '#93c5fd', 'spark');
        const ultAtk = caster.atk * 2.6 * caster.skillDmgMult;
        for (const e of enemies) {
          if (Math.hypot(e.x - caster.x, e.y - caster.y) <= 95) {
            applyEntityDamage(this, caster, e, ultAtk, 0);
          }
        }
        if (Math.hypot(enemyFort.x - caster.x, enemyFort.y - caster.y) <= 95 + FORT_RADIUS) {
          applyFortDamage(this, caster, enemyFort, ultAtk, 0);
        }
        for (const a of allies) {
          a.hp = Math.min(a.maxHp, a.hp + Math.round(a.maxHp * 0.06));
        }
      } else if (generalId === 'lubu') {
        for (const a of allies) {
          if (a.squadId === caster.squadId) {
            a.buffs.atkMult = 1.25; a.buffs.atkTimer = 5;
            a.buffs.lifesteal = 0.12; a.buffs.lifestealTimer = 5;
          }
        }
        this.fx.rings.push({ x: caster.x, y: caster.y, r: 110, color: '#ef4444', life: 0.65, maxLife: 0.65 });
      } else if (generalId === 'huangyueying') {
        this.timeLeft = Math.min(this.maxTime + 6, this.timeLeft + 3);
        this.fx.texts.push({ x: caster.x, y: caster.y - 54, text: '軍糧 +3s!', color: '#fbbf24', life: 1.2, maxLife: 1.2, big: true });
        const fortDist = Math.hypot(enemyFort.x - caster.x, enemyFort.y - caster.y);
        const nearestE = findNearestEntity(caster, enemies);
        const ultAtk = caster.atk * 1.6 * caster.skillDmgMult;
        for (let k = 0; k < 3; k++) {
          if (fortDist <= 300 + FORT_RADIUS) {
            applyFortDamage(this, caster, enemyFort, ultAtk, 0);
            this.fx.projectiles.push({ x0: caster.x, y0: caster.y, x1: enemyFort.x, y1: enemyFort.y, t: 0, dur: 0.28 + k * 0.07, arc: 48, color: '#fbbf24', heavy: true });
          } else if (nearestE && Math.hypot(nearestE.x - caster.x, nearestE.y - caster.y) <= 300) {
            applyEntityDamage(this, caster, nearestE, ultAtk, 0);
            this.fx.projectiles.push({ x0: caster.x, y0: caster.y, x1: nearestE.x, y1: nearestE.y, t: 0, dur: 0.28 + k * 0.07, arc: 42, color: '#fbbf24', heavy: true });
          }
        }
      }

      return { general: g, caster };
    },

    tick(rawDt) {
      if (this.finished || this.paused) return;
      const dt = Math.min(0.05, rawDt) * this.speed;
      this.elapsed += dt;

      if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt);
      if (this.activeUltBanner) {
        this.activeUltBanner.life -= dt;
        if (this.activeUltBanner.life <= 0) this.activeUltBanner = null;
      }

      updateFx(this.fx, dt);
      if (this.prepFreezeTimer > 0) {
        this.prepFreezeTimer = Math.max(0, this.prepFreezeTimer - dt);
        return;
      }

      this.timeLeft -= dt;
      this.gauge = Math.min(100, this.gauge + 4.0 * this.gaugeRateMult * dt);

      for (const f of [this.forts.attacker, this.forts.defender]) {
        if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
        if (f.shakeT > 0) f.shakeT = Math.max(0, f.shakeT - dt);
      }
      for (const stObj of this.structures) {
        if (stObj.hitFlash > 0) stObj.hitFlash = Math.max(0, stObj.hitFlash - dt);
        if (stObj.shakeT > 0) stObj.shakeT = Math.max(0, stObj.shakeT - dt);
      }

      const aliveAttackers = this.entities.filter((e) => e.side === 'attacker' && e.alive);
      const aliveDefenders = this.entities.filter((e) => e.side === 'defender' && e.alive);
      const aliveDefStructures = this.structures.filter((s) => s.side === 'defender' && !s.destroyed);

      // 警戒觸發
      if (this.defenderState === 'IDLE') {
        outer: for (const a of aliveAttackers) {
          for (const d of aliveDefenders) {
            if (Math.hypot(a.x - d.x, a.y - d.y) <= DEFENDER_ALERT_DIST) {
              this.defenderState = 'ENGAGED';
              break outer;
            }
          }
          if (Math.hypot(a.x - DEF_FORT_POS.x, a.y - DEF_FORT_POS.y) <= DEFENDER_ALERT_DIST) {
            this.defenderState = 'ENGAGED';
            break;
          }
        }
      }

      if (this.attackerState === 'MARCHING') {
        for (const a of aliveAttackers) {
          const fortDist = Math.hypot(a.x - DEF_FORT_POS.x, a.y - DEF_FORT_POS.y);
          if (fortDist <= a.rng + FORT_RADIUS) { this.attackerState = 'ENGAGED'; break; }
          for (const s of aliveDefStructures) {
            if (Math.hypot(a.x - s.x, a.y - s.y) <= a.rng + s.radius) { this.attackerState = 'ENGAGED'; break; }
          }
          if (this.attackerState === 'ENGAGED') break;
          for (const d of aliveDefenders) {
            if (Math.hypot(a.x - d.x, a.y - d.y) <= a.rng + 28) { this.attackerState = 'ENGAGED'; break; }
          }
          if (this.attackerState === 'ENGAGED') break;
        }
      }

      // 守方箭塔自動射箭反擊
      for (const stObj of aliveDefStructures) {
        if (!stObj.canShoot || aliveAttackers.length === 0) continue;
        stObj.atkTimer -= dt;
        if (stObj.atkTimer <= 0) {
          const nearestA = findNearestEntity(stObj, aliveAttackers);
          if (nearestA && Math.hypot(nearestA.x - stObj.x, nearestA.y - stObj.y) <= stObj.rng) {
            stObj.atkTimer = stObj.atkInterval;
            this.fx.projectiles.push({
              x0: stObj.x, y0: stObj.y - 24, x1: nearestA.x, y1: nearestA.y - 6,
              t: 0, dur: 0.28, arc: 36, color: '#fde68a', heavy: false,
            });
            applyEntityDamage(this, {
              side: 'defender', isPlayer: stObj.isPlayer, unitType: 'archer', baseClass: 'archer',
              buffs: { lifestealTimer: 0, lifesteal: 0 },
            }, nearestA, stObj.atk, 0);
          } else {
            stObj.atkTimer = 0.25;
          }
        }
      }

      // 攻方整體推進統一移速
      let marchSpeed = 999;
      if (this.attackerState === 'MARCHING' && aliveAttackers.length > 0) {
        for (const a of aliveAttackers) {
          const effSpd = a.spd * (a.buffs.spdTimer > 0 ? a.buffs.spdMult : 1);
          if (effSpd < marchSpeed) marchSpeed = effSpd;
        }
      }

      // 逐個體更新（移動＋Boids 防重疊推擠＋攻擊＋領軍武將自動技）
      const allAlive = [...aliveAttackers, ...aliveDefenders];
      for (const u of allAlive) {
        tickBuffs(u, dt);
        if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
        if (u.shakeT > 0) u.shakeT = Math.max(0, u.shakeT - dt);
        if (u.lungeT > 0) u.lungeT = Math.max(0, u.lungeT - dt);
        if (u.blockRipple > 0) u.blockRipple = Math.max(0, u.blockRipple - dt);

        const enemies = u.side === 'attacker' ? aliveDefenders : aliveAttackers;
        const enemyStructures = u.side === 'attacker' ? aliveDefStructures : [];
        const enemyFort = u.side === 'attacker' ? this.forts.defender : this.forts.attacker;
        const effSpd = u.spd * (u.buffs.spdTimer > 0 ? u.buffs.spdMult : 1);

        if (u.side === 'attacker' && this.attackerState === 'MARCHING') {
          u.x += marchSpeed * dt;
          u.facingRight = true;
          recordChargeTrail(u);
        } else if (u.side === 'defender' && this.defenderState === 'IDLE') {
          u.facingRight = false;
        } else {
          const target = pickTarget(u, enemies, enemyStructures, enemyFort);
          if (target) {
            u.facingRight = target.x >= u.x;
            const dist = Math.hypot(target.x - u.x, target.y - u.y);
            const stopRange = target.isFort
              ? Math.min(u.rng, 180) + FORT_RADIUS
              : target.isStructure
                ? Math.min(u.rng, 180) + target.radius
                : u.rng;

            if (dist > stopRange) {
              let vx = ((target.x - u.x) / dist) * effSpd;
              let vy = ((target.y - u.y) / dist) * effSpd;

              // Boids 個體微推擠分離，讓小兵自動散開包抄而不是疊成一個點
              let sepX = 0;
              let sepY = 0;
              const minSep = u.isLeader ? 28 : 22;
              for (const other of allAlive) {
                if (other === u || other.side !== u.side) continue;
                const dx = u.x - other.x;
                const dy = u.y - other.y;
                const d2 = dx * dx + dy * dy;
                if (d2 > 0.01 && d2 < minSep * minSep) {
                  const d = Math.sqrt(d2);
                  const push = (minSep - d) / minSep;
                  sepX += (dx / d) * push * 55;
                  sepY += (dy / d) * push * 55;
                }
              }
              u.x = Math.max(110, Math.min(890, u.x + (vx + sepX) * dt));
              u.y = Math.max(72, Math.min(528, u.y + (vy + sepY) * dt));
              recordChargeTrail(u);
            } else {
              const aspd = u.buffs.aspdTimer > 0 ? u.buffs.aspdMult : 1;
              u.atkTimer -= dt * aspd;
              if (u.atkTimer <= 0) {
                u.atkTimer = u.atkInterval;
                performBasicAttack(this, u, target);
              }
            }
          }
        }

        // 僅領軍武將自動觸發武將戰法（並於場上呈現醒目技能橫幅與專屬特效）
        if (u.isLeader) {
          const isEngaged = (u.side === 'attacker' && this.attackerState === 'ENGAGED') ||
                            (u.side === 'defender' && this.defenderState === 'ENGAGED');
          if (isEngaged) {
            u.skillTimer -= dt;
            if (u.skillTimer <= 0) {
              const fired = tryCastAutoSkill(this, u, enemies, enemyFort);
              u.skillTimer = fired ? u.skillCd : 0.6;
            }
          }
        }
      }

      // 勝負判定
      if (this.forts.defender.hp <= 0) {
        this.finished = true;
        this.winnerSide = 'attacker';
      } else if (this.forts.attacker.hp <= 0 || this.timeLeft <= 0) {
        this.finished = true;
        this.winnerSide = 'defender';
      } else if (this.entities.filter((e) => e.side === 'attacker' && e.alive).length === 0) {
        this.finished = true;
        this.winnerSide = 'defender';
      }
    },

    getOutcome() {
      const playerWon = (this.isPlayerAttacker && this.winnerSide === 'attacker') ||
                        (!this.isPlayerAttacker && this.winnerSide === 'defender');

      // 依小隊彙總剩餘血量比例，完全相容 gameState.resolveBattleResult 戰損結算
      const summarizeSquads = (forPlayer) => this.squads
        .filter((sq) => sq.isPlayer === forPlayer)
        .map((sq) => {
          const members = this.entities.filter((e) => e.squadId === sq.squadId);
          const curHp = members.reduce((acc, m) => acc + (m.alive ? m.hp : 0), 0);
          return {
            generalId: sq.generalId,
            unitType: sq.unitType,
            initTroops: sq.initTroops,
            hp: Math.round(curHp),
            maxHp: Math.max(1, Math.round(sq.totalMaxHp)),
          };
        });

      return {
        playerWon,
        winnerSide: this.winnerSide,
        timeLeft: Math.max(0, this.timeLeft),
        attackerFortHp: Math.max(0, Math.round(this.forts.attacker.hp)),
        defenderFortHp: Math.max(0, Math.round(this.forts.defender.hp)),
        playerUnits: summarizeSquads(true),
        enemyUnits: summarizeSquads(false),
      };
    },
  };

  return engine;
}

// ===== 輔助函式 =====

function tickBuffs(u, dt) {
  const b = u.buffs;
  if (b.atkTimer > 0) { b.atkTimer -= dt; if (b.atkTimer <= 0) b.atkMult = 1; }
  if (b.spdTimer > 0) { b.spdTimer -= dt; if (b.spdTimer <= 0) b.spdMult = 1; }
  if (b.aspdTimer > 0) { b.aspdTimer -= dt; if (b.aspdTimer <= 0) b.aspdMult = 1; }
  if (b.shieldTimer > 0) { b.shieldTimer -= dt; if (b.shieldTimer <= 0) b.shield = 0; }
  if (b.lifestealTimer > 0) { b.lifestealTimer -= dt; if (b.lifestealTimer <= 0) b.lifesteal = 0; }
  if (b.immuneCcTimer > 0) b.immuneCcTimer -= dt;
  if (b.defShredTimer > 0) { b.defShredTimer -= dt; if (b.defShredTimer <= 0) b.defShred = 0; }
}

function recordChargeTrail(u) {
  if (u.unitType !== 'tiger_cavalry') return;
  u.chargeTrail.push({ x: u.x, y: u.y, life: 0.25 });
  if (u.chargeTrail.length > 5) u.chargeTrail.shift();
}

function findNearestEntity(origin, list) {
  let best = null;
  let bestD = Infinity;
  for (const e of list) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - origin.x, e.y - origin.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

function pickTarget(u, enemies, enemyStructures, enemyFort) {
  // 1. 優先鎖定最近敵方士兵／武將（在 260 範圍內優先接戰）
  let bestE = null;
  let bestED = Infinity;
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y);
    if (d < bestED) { bestED = d; bestE = e; }
  }
  // 2. 檢查最近外圍可破壞建築
  let bestS = null;
  let bestSD = Infinity;
  for (const s of enemyStructures) {
    if (s.destroyed) continue;
    const d = Math.hypot(s.x - u.x, s.y - u.y);
    if (d < bestSD) { bestSD = d; bestS = s; }
  }

  if (bestE && (bestED <= 230 || !bestS || bestED <= bestSD + 40)) {
    return { x: bestE.x, y: bestE.y, isFort: false, isStructure: false, ref: bestE };
  }
  if (bestS) {
    return { x: bestS.x, y: bestS.y, isFort: false, isStructure: true, radius: bestS.radius, ref: bestS };
  }
  if (bestE) {
    return { x: bestE.x, y: bestE.y, isFort: false, isStructure: false, ref: bestE };
  }
  return { x: enemyFort.x, y: enemyFort.y, isFort: true, isStructure: false, ref: enemyFort };
}

function spawnBurstParticles(engine, x, y, count, color, kind = 'spark') {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = kind === 'rubble' ? (40 + Math.random() * 90) : (35 + Math.random() * 85);
    engine.fx.particles.push({
      x,
      y,
      z: 6 + Math.random() * 10,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd * 0.55,
      vz: kind === 'heal' ? (50 + Math.random() * 40) : (75 + Math.random() * 95),
      size: kind === 'rubble' ? (2.8 + Math.random() * 3.2) : (2.0 + Math.random() * 2.2),
      color,
      kind, // 'spark' | 'rubble' | 'heal' | 'smoke'
      life: kind === 'rubble' ? 0.85 : 0.55,
      maxLife: kind === 'rubble' ? 0.85 : 0.55,
    });
  }
  if (engine.fx.particles.length > 160) {
    engine.fx.particles.splice(0, engine.fx.particles.length - 160);
  }
}

function performBasicAttack(engine, u, target) {
  const rawAtk = u.atk * (u.buffs.atkTimer > 0 ? u.buffs.atkMult : 1);
  const dx = target.x - u.x;
  const dy = target.y - u.y;
  const dist = Math.max(1, Math.hypot(dx, dy));

  // 攻擊微幅前撲動畫
  u.lungeT = 0.14;
  u.lungeDx = (dx / dist) * 6;
  u.lungeDy = (dy / dist) * 4;

  if (u.baseClass === 'archer') {
    const heavy = u.unitType === 'brocade_crossbow' || u.isLeader;
    engine.fx.projectiles.push({
      x0: u.x, y0: u.y - 10, x1: target.x, y1: target.y - 8,
      t: 0, dur: Math.max(0.18, Math.min(0.38, dist / 760)),
      arc: 22 + Math.min(40, dist * 0.14),
      color: heavy ? '#fde047' : '#f8fafc',
      heavy,
    });
    if (u.isLeader) engine.sfxQueue.push('arrow');
  } else {
    const ang = Math.atan2(dy, dx);
    engine.fx.slashes.push({
      x: u.x + (dx / dist) * 18,
      y: u.y + (dy / dist) * 14 - 4,
      angle: ang,
      r: u.isLeader ? 24 : 16,
      color: u.isPlayer ? '#fef9c3' : '#fecaca',
      life: 0.18,
      maxLife: 0.18,
    });
    if (u.isLeader) engine.sfxQueue.push('hit');
  }

  if (target.isFort) {
    applyFortDamage(engine, u, target.ref, rawAtk, 0);
  } else if (target.isStructure) {
    applyStructureDamage(engine, u, target.ref, rawAtk, 0);
  } else {
    applyEntityDamage(engine, u, target.ref, rawAtk, 0);
  }
}

function updateSquadGaugeOnDamage(engine, entity) {
  const sq = engine.squads.find((s) => s.squadId === entity.squadId);
  if (!sq) return;
  const members = engine.entities.filter((e) => e.squadId === sq.squadId);
  const curHp = members.reduce((acc, m) => acc + (m.alive ? m.hp : 0), 0);
  const lostCommon = Math.floor(((sq.totalMaxHp - curHp) / sq.totalMaxHp) * sq.commonEq);
  const prevSteps = Math.floor(sq.lostCommonTracked / 100);
  const newSteps = Math.floor(lostCommon / 100);
  if (newSteps > prevSteps) {
    const gained = (newSteps - prevSteps) * 6.0 * engine.gaugeRateMult;
    engine.gauge = Math.min(100, engine.gauge + gained);
    sq.lostCommonTracked = lostCommon;
  }
}

function applyEntityDamage(engine, attacker, defender, rawAtk, piercePct = 0) {
  if (!defender.alive) return 0;
  if (defender.side === 'attacker' && engine.attackerState === 'MARCHING') engine.attackerState = 'ENGAGED';
  if (defender.side === 'defender' && engine.defenderState === 'IDLE') engine.defenderState = 'ENGAGED';

  const utA = UNIT_TYPES[attacker.unitType] || UNIT_TYPES.infantry;
  const counterMult = utA.counters === defender.baseClass ? 1.25 : 1.0;
  let effDef = defender.def * (1 - (defender.buffs.defShredTimer > 0 ? defender.buffs.defShred : 0));
  effDef = effDef * (1 - piercePct);
  let dmg = Math.max(1, Math.round(rawAtk * counterMult * (100 / (100 + Math.max(0, effDef)))));

  if (defender.buffs.shield > 0) {
    const absorbed = Math.min(defender.buffs.shield, dmg);
    defender.buffs.shield -= absorbed;
    dmg -= absorbed;
  }

  defender.hp = Math.max(0, defender.hp - dmg);
  defender.hitFlash = 0.15;
  defender.shakeT = 0.18;
  if (defender.unitType === 'tiger_guard') defender.blockRipple = 0.26;

  // 受擊火星飛濺（兵種剋制或主將受擊爆出更明顯金紅火星）
  if (counterMult > 1 || defender.isLeader) {
    spawnBurstParticles(engine, defender.x, defender.y - 6, counterMult > 1 ? 6 : 3, counterMult > 1 ? '#fde047' : '#fb923c', 'spark');
  } else if (Math.random() < 0.45) {
    spawnBurstParticles(engine, defender.x, defender.y - 6, 2, '#fef08a', 'spark');
  }

  if (attacker.buffs?.lifestealTimer > 0 && dmg > 0 && attacker.alive) {
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.round(dmg * attacker.buffs.lifesteal));
  }

  updateSquadGaugeOnDamage(engine, defender);

  if (defender.hp <= 0) {
    defender.alive = false;
    spawnBurstParticles(engine, defender.x, defender.y, defender.isLeader ? 12 : 5, '#44403c', 'smoke');
    if (defender.isLeader) {
      engine.screenShake = Math.max(engine.screenShake, 0.25);
      engine.fx.texts.push({ x: defender.x, y: defender.y - 28, text: `${defender.name}撤退!`, color: '#f87171', life: 1.1, maxLife: 1.1, big: true });
      if (!defender.isPlayer) {
        const killBonus = 12 * engine.gaugeRateMult;
        engine.gauge = Math.min(100, engine.gauge + killBonus);
        engine.fx.texts.push({ x: defender.x, y: defender.y - 46, text: `斬將 +${Math.round(killBonus)}% 氣條`, color: '#fde047', life: 1.1, maxLife: 1.1 });
      }
    }
  } else if (defender.isLeader || counterMult > 1 || dmg >= 22) {
    engine.fx.texts.push({
      x: defender.x + (Math.random() - 0.5) * 18,
      y: defender.y - 20,
      text: `${counterMult > 1 ? '剋!' : ''}-${dmg}`,
      color: counterMult > 1 ? '#fde047' : '#ffffff',
      life: 0.55,
      maxLife: 0.55,
    });
  }
  return dmg;
}

function applyStructureDamage(engine, attacker, stObj, rawAtk, piercePct = 0) {
  if (stObj.destroyed) return 0;
  const effDef = stObj.def * (1 - piercePct);
  const dmg = Math.max(1, Math.round(rawAtk * (100 / (100 + effDef))));
  stObj.hp = Math.max(0, stObj.hp - dmg);
  stObj.hitFlash = 0.15;
  stObj.shakeT = 0.22;
  spawnBurstParticles(engine, stObj.x, stObj.y - 10, 4, '#fbbf24', 'spark');
  spawnBurstParticles(engine, stObj.x, stObj.y - 8, 3, '#57534e', 'rubble');

  if (stObj.hp <= 0) {
    stObj.destroyed = true;
    engine.screenShake = Math.max(engine.screenShake, 0.28);
    spawnBurstParticles(engine, stObj.x, stObj.y - 12, 14, '#44403c', 'rubble');
    spawnBurstParticles(engine, stObj.x, stObj.y - 12, 12, '#fbbf24', 'spark');
    engine.fx.rings.push({ x: stObj.x, y: stObj.y, r: 58, color: '#f97316', life: 0.45, maxLife: 0.45 });
    engine.fx.texts.push({ x: stObj.x, y: stObj.y - 36, text: `摧毀${stObj.name}!`, color: '#fde047', life: 1.1, maxLife: 1.1, big: true });
    if (attacker.isPlayer) {
      const bonus = 8 * engine.gaugeRateMult;
      engine.gauge = Math.min(100, engine.gauge + bonus);
    }
  }
  return dmg;
}

function applyFortDamage(engine, attacker, fort, rawAtk, piercePct = 0) {
  const effDef = fort.def * (1 - piercePct);
  const dmg = Math.max(1, Math.round(rawAtk * (100 / (100 + effDef))));
  fort.hp = Math.max(0, fort.hp - dmg);
  fort.hitFlash = 0.15;
  fort.shakeT = 0.22;
  spawnBurstParticles(engine, fort.x + (Math.random() - 0.5) * 30, fort.y - 18, 3, '#fb923c', 'spark');
  spawnBurstParticles(engine, fort.x + (Math.random() - 0.5) * 24, fort.y - 14, 2, '#57534e', 'rubble');

  if (attacker.isPlayer && fort.maxHp > 0) {
    const newSteps = Math.floor(((fort.maxHp - fort.hp) / fort.maxHp) * 10);
    if (newSteps > (fort.lostPctSteps || 0)) {
      const gained = (newSteps - (fort.lostPctSteps || 0)) * 4 * engine.gaugeRateMult;
      engine.gauge = Math.min(100, engine.gauge + gained);
      fort.lostPctSteps = newSteps;
      engine.screenShake = Math.max(engine.screenShake, 0.2);
    }
  }
  if (dmg >= 8 || fort.hp <= 0) {
    engine.fx.texts.push({ x: fort.x + (Math.random() - 0.5) * 20, y: fort.y - 52, text: `-${dmg}`, color: '#fb923c', life: 0.65, maxLife: 0.65 });
  }
  return dmg;
}

function tryCastAutoSkill(engine, u, enemies, enemyFort) {
  const allies = engine.entities.filter((a) => a.side === u.side && a.alive);
  const dir = u.side === 'attacker' ? 1 : -1;
  const g = GENERALS[u.generalId] || GENERALS.deputy;
  const rawAtk = u.atk * 2.2 * (u.buffs.atkTimer > 0 ? u.buffs.atkMult : 1) * u.skillDmgMult;

  const announceAuto = (color) => {
    engine.fx.texts.push({ x: u.x, y: u.y - 38, text: `【${g.autoSkill.name}】`, color, life: 1.15, maxLife: 1.15, big: true });
    engine.fx.rings.push({ x: u.x, y: u.y, r: 52, color, life: 0.45, maxLife: 0.45 });
  };

  if (u.generalId === 'caocao') {
    for (const a of allies) {
      if (Math.hypot(a.x - u.x, a.y - u.y) <= 160) {
        a.buffs.aspdMult = 1.15; a.buffs.aspdTimer = 4;
      }
    }
    announceAuto('#93c5fd');
    spawnBurstParticles(engine, u.x, u.y - 8, 8, '#60a5fa', 'spark');
    return true;
  }

  if (u.generalId === 'liubei') {
    for (const a of allies) {
      if (Math.hypot(a.x - u.x, a.y - u.y) <= 180) {
        const heal = Math.round(a.maxHp * 0.08);
        a.hp = Math.min(a.maxHp, a.hp + heal);
      }
    }
    announceAuto('#4ade80');
    spawnBurstParticles(engine, u.x, u.y - 8, 10, '#4ade80', 'heal');
    return true;
  }

  if (u.generalId === 'sunquan') {
    const nearest = findNearestEntity(u, enemies);
    if (!nearest || Math.hypot(nearest.x - u.x, nearest.y - u.y) > 300) return false;
    applyEntityDamage(engine, u, nearest, rawAtk * 1.25, 0);
    engine.fx.projectiles.push({ x0: u.x, y0: u.y - 10, x1: nearest.x, y1: nearest.y - 8, t: 0, dur: 0.24, arc: 34, color: '#f87171', heavy: true });
    for (const a of allies) {
      if (a.baseClass === 'archer') { a.buffs.aspdMult = 1.12; a.buffs.aspdTimer = 3; }
    }
    announceAuto('#fca5a5');
    return true;
  }

  if (u.generalId === 'zhaoyun') {
    let hit = false;
    for (const e of enemies) {
      const dx = (e.x - u.x) * dir;
      if (dx >= -20 && dx <= 115 && Math.abs(e.y - u.y) <= 55) {
        applyEntityDamage(engine, u, e, rawAtk * 1.2, 0);
        hit = true;
      }
    }
    if (Math.hypot(enemyFort.x - u.x, enemyFort.y - u.y) <= 115 + FORT_RADIUS) {
      applyFortDamage(engine, u, enemyFort, rawAtk * 1.2, 0);
      hit = true;
    }
    if (!hit) return false;
    u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * 0.05));
    announceAuto('#93c5fd');
    engine.fx.slashes.push({ x: u.x + dir * 48, y: u.y, angle: dir > 0 ? 0 : Math.PI, r: 44, color: '#93c5fd', life: 0.32, maxLife: 0.32 });
    return true;
  }

  if (u.generalId === 'lubu') {
    let hit = false;
    for (const e of enemies) {
      if (Math.hypot(e.x - u.x, e.y - u.y) <= 110) {
        applyEntityDamage(engine, u, e, rawAtk * 1.35, 0.15);
        hit = true;
      }
    }
    if (Math.hypot(enemyFort.x - u.x, enemyFort.y - u.y) <= 110 + FORT_RADIUS) {
      applyFortDamage(engine, u, enemyFort, rawAtk * 1.35, 0.15);
      hit = true;
    }
    if (!hit) return false;
    announceAuto('#f87171');
    engine.fx.rings.push({ x: u.x, y: u.y, r: 105, color: '#ef4444', life: 0.42, maxLife: 0.42 });
    spawnBurstParticles(engine, u.x, u.y - 6, 10, '#ef4444', 'spark');
    return true;
  }

  if (u.generalId === 'huangyueying') {
    if (Math.hypot(enemyFort.x - u.x, enemyFort.y - u.y) <= 300 + FORT_RADIUS) {
      applyFortDamage(engine, u, enemyFort, rawAtk * 1.4, 0);
      engine.fx.projectiles.push({ x0: u.x, y0: u.y - 10, x1: enemyFort.x, y1: enemyFort.y - 14, t: 0, dur: 0.26, arc: 44, color: '#f59e0b', heavy: true });
      announceAuto('#fbbf24');
      return true;
    }
    const nearest = findNearestEntity(u, enemies);
    if (!nearest || Math.hypot(nearest.x - u.x, nearest.y - u.y) > 300) return false;
    applyEntityDamage(engine, u, nearest, rawAtk * 1.4, 0);
    engine.fx.projectiles.push({ x0: u.x, y0: u.y - 10, x1: nearest.x, y1: nearest.y - 8, t: 0, dur: 0.26, arc: 36, color: '#f59e0b', heavy: true });
    announceAuto('#fbbf24');
    return true;
  }

  // NPC 偏將極低幅自保
  u.buffs.shield = Math.max(u.buffs.shield, Math.round(u.maxHp * 0.03));
  u.buffs.shieldTimer = 2.5;
  return true;
}

function updateFx(fx, dt) {
  for (let i = fx.projectiles.length - 1; i >= 0; i--) {
    fx.projectiles[i].t += dt;
    if (fx.projectiles[i].t >= fx.projectiles[i].dur) fx.projectiles.splice(i, 1);
  }
  for (let i = fx.slashes.length - 1; i >= 0; i--) {
    fx.slashes[i].life -= dt;
    if (fx.slashes[i].life <= 0) fx.slashes.splice(i, 1);
  }
  for (let i = fx.rings.length - 1; i >= 0; i--) {
    fx.rings[i].life -= dt;
    if (fx.rings[i].life <= 0) fx.rings.splice(i, 1);
  }
  for (let i = fx.particles.length - 1; i >= 0; i--) {
    const p = fx.particles[i];
    p.life -= dt;
    if (p.life <= 0) { fx.particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'heal' || p.kind === 'smoke') {
      p.z += p.vz * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    } else {
      // 重力拋物線＋落地反彈（Thronefall 碎石與金黃火星手感）
      p.vz -= 340 * dt;
      p.z += p.vz * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz = -p.vz * 0.42;
        p.vx *= 0.65;
        p.vy *= 0.65;
      }
    }
  }
  for (let i = fx.texts.length - 1; i >= 0; i--) {
    fx.texts[i].life -= dt;
    if (fx.texts[i].life <= 0) fx.texts.splice(i, 1);
  }
}

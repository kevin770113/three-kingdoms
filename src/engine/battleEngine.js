/**
 * 《墨甲三國》2.5D 平面即時陣型戰鬥引擎（GDD v1.5 定案）
 * 邏輯平面：1000 × 600；攻方主堡 (80, 300)、守方主堡 (920, 300)、主堡半徑 R_fort = 40
 */
import {
  GENERALS, UNIT_TYPES, FORMATIONS, APTITUDE_LABELS, FACTIONS,
} from '../config/data.js';
import {
  computeCityOutputs, hasGeneral, hasLv3City, getCityMaxFortHp,
} from './gameState.js';

export const BATTLE_W = 1000;
export const BATTLE_H = 600;
export const FORT_RADIUS = 40;
export const FORT_DEF = 30;
export const ATT_FORT_POS = { x: 80, y: 300 };
export const DEF_FORT_POS = { x: 920, y: 300 };
export const DEFENDER_ALERT_DIST = 360;

export function createBattleEngine(state, config) {
  // config: { mode: 'attack'|'defense', originCityId, targetCityId, playerSquads, enemySquads, playerFormation, enemyFormation }
  const isPlayerAttacker = config.mode === 'attack';
  const playerFac = state.playerFaction;
  const originCity = state.cities[config.originCityId];
  const targetCity = state.cities[config.targetCityId];

  // 計算戰前 Buff（鍛造坊 ATK、長安 Lv.3 HP/DEF +12%、赤壁 Lv.3 CD -15% / 技傷 +15%、事件騎/弓加成、官渡 Lv.3 先鋒 +15%）
  const playerOriginOut = originCity && originCity.owner === playerFac ? computeCityOutputs(state, originCity) : null;
  const playerTargetOut = targetCity && targetCity.owner === playerFac ? computeCityOutputs(state, targetCity) : null;

  const pChangan = hasLv3City(state, playerFac, 'changan');
  const pChibi = hasLv3City(state, playerFac, 'chibi');
  const pXiangyang = hasLv3City(state, playerFac, 'xiangyang');
  const pGuandu = isPlayerAttacker && hasLv3City(state, playerFac, 'guandu');

  // 計算戰場軍糧時限（基礎 30s）
  let maxTime = 30;
  if (isPlayerAttacker) {
    if (hasGeneral(state, playerFac, 'zhaoyun')) maxTime += 4;
    if (hasLv3City(state, playerFac, 'chengdu')) maxTime += 6;
    if (playerOriginOut) maxTime += playerOriginOut.foodTimeBonus;
    maxTime += state.activeEffects.attackFoodTimeDelta || 0;
  }
  maxTime = Math.max(18, maxTime);

  const buildUnit = (squad, side, idx, formationKey, isPlayerSide) => {
    const g = GENERALS[squad.generalId] || GENERALS.deputy;
    const ut = UNIT_TYPES[squad.unitType];
    const aptLv = g.aptitude[ut.baseClass] ?? 0;
    const aptBonus = APTITUDE_LABELS[aptLv].bonus;

    // 官渡 Lv.3 遠征先鋒免費 +15% 兵力（只算作戰戰力，不扣原城兵力）
    const effectiveTroops = (isPlayerSide && pGuandu) ? Math.round(squad.troops * 1.15) : squad.troops;

    let hp = (effectiveTroops / 100) * ut.hpPer100 * (1 + aptBonus);
    let atk = (effectiveTroops / 100) * ut.atkPer100 * (1 + aptBonus);
    let def = ut.def * (1 + aptBonus);
    let spd = ut.spd;

    if (isPlayerSide) {
      if (isPlayerAttacker && playerOriginOut) atk *= (1 + playerOriginOut.atkBonus);
      if (!isPlayerAttacker && playerTargetOut) def *= (1 + playerTargetOut.defenseDefBonus);
      if (pChangan) { hp *= 1.12; def *= 1.12; }
      if (ut.baseClass === 'cavalry' && state.activeEffects.cavalryBuffSeasons > 0) {
        atk *= 1.12; spd *= 1.12;
      }
      if (ut.baseClass === 'archer' && state.activeEffects.archerBuffSeasons > 0) {
        atk *= 1.12;
      }
    }

    const form = FORMATIONS[formationKey] || FORMATIONS.wedge;
    const presetSlots = form.gridSlots || [{ col: 2, row: 1 }, { col: 0, row: 0 }, { col: 0, row: 2 }, { col: 1, row: 1 }];
    const slot = (squad.slot && typeof squad.slot.col === 'number' && typeof squad.slot.row === 'number')
      ? squad.slot
      : presetSlots[idx % presetSlots.length];
    const dirSign = side === 'attacker' ? 1 : -1;
    const anchorX = side === 'attacker' ? 250 : 750;
    const anchorY = 300;
    const off = {
      dx: (slot.col - 1) * 105 * dirSign,
      dy: (slot.row - 1) * 140,
    };

    // 視覺護衛小兵數量：每 100 普通兵 / 每 50 特殊精銳 = 1 隻，上限 8 隻
    const commonEq = effectiveTroops * ut.ratio;
    const maxGuards = Math.max(1, Math.min(8, Math.round(commonEq / 100)));

    return {
      uid: `${side}_${idx}_${g.id}`,
      side, // 'attacker' | 'defender'
      isPlayer: isPlayerSide,
      generalId: g.id,
      isNpc: Boolean(g.isNpc),
      name: g.name,
      unitType: ut.id,
      baseClass: ut.baseClass,
      isSpecial: ut.isSpecial,
      initTroops: squad.troops,
      effectiveTroops,
      commonEq,
      hp: Math.round(hp),
      maxHp: Math.round(hp),
      atk,
      def,
      spd,
      rng: ut.rng,
      atkInterval: ut.atkInterval,
      atkTimer: 0.25 + idx * 0.08,
      skillCd: g.autoSkill.cd * (isPlayerSide && pChibi ? 0.85 : 1),
      skillTimer: 2.2 + idx * 0.4,
      skillDmgMult: isPlayerSide && pChibi ? 1.15 : 1,
      x: anchorX + off.dx,
      y: anchorY + off.dy,
      alive: true,
      maxGuards,
      lostCommonTracked: 0, // 用於精準結算每損 100 通用兵 +3.5 氣條
      buffs: {
        atkMult: 1, atkTimer: 0,
        spdMult: 1, spdTimer: 0,
        aspdMult: 1, aspdTimer: 0,
        shield: 0, shieldTimer: 0,
        lifesteal: 0, lifestealTimer: 0,
        immuneCcTimer: 0,
        defShred: 0, defShredTimer: 0,
      },
      hitFlash: 0,
      blockRipple: 0, // 虎衛玄甲軍金藍護盾波紋
      chargeTrail: [], // 虎豹騎赤金殘影
    };
  };

  const attSquads = isPlayerAttacker ? config.playerSquads : config.enemySquads;
  const defSquads = isPlayerAttacker ? config.enemySquads : config.playerSquads;
  const attForm = isPlayerAttacker ? config.playerFormation : config.enemyFormation;
  const defForm = isPlayerAttacker ? config.enemyFormation : config.playerFormation;

  const units = [
    ...attSquads.map((s, i) => buildUnit(s, 'attacker', i, attForm, isPlayerAttacker)),
    ...defSquads.map((s, i) => buildUnit(s, 'defender', i, defForm, !isPlayerAttacker)),
  ];

  // 主堡血量
  const attFortMaxHp = isPlayerAttacker
    ? getCityMaxFortHp(state, originCity)
    : getCityMaxFortHp(state, state.cities[config.enemyOriginCityId] || targetCity);
  const defFortMaxHp = getCityMaxFortHp(state, targetCity);

  // 初始軍令氣條
  let initGauge = state.activeEffects.nextBattleGaugeStart || 0;
  if (!isPlayerAttacker && playerTargetOut) {
    initGauge += playerTargetOut.defenseGaugeBonus;
  }
  const gaugeRateMult = pXiangyang ? 1.25 : 1.0;

  const engine = {
    mode: config.mode,
    isPlayerAttacker,
    playerFaction: playerFac,
    enemyFaction: isPlayerAttacker ? targetCity.owner : config.enemyFaction,
    timeLeft: maxTime,
    maxTime,
    elapsed: 0,
    prepFreezeTimer: 0.6,
    speed: 1,
    paused: false,
    finished: false,
    winnerSide: null, // 'attacker' | 'defender'

    // 嚴格雙條件行軍狀態機（v1.5 定案）
    attackerState: 'MARCHING', // 'MARCHING' | 'ENGAGED'
    defenderState: 'IDLE', // 'IDLE' | 'ENGAGED'

    forts: {
      attacker: { x: ATT_FORT_POS.x, y: ATT_FORT_POS.y, hp: attFortMaxHp, maxHp: attFortMaxHp, def: FORT_DEF, hitFlash: 0, lostPctSteps: 0 },
      defender: { x: DEF_FORT_POS.x, y: DEF_FORT_POS.y, hp: defFortMaxHp, maxHp: defFortMaxHp, def: FORT_DEF, hitFlash: 0, lostPctSteps: 0 },
    },

    units,
    gauge: Math.min(100, initGauge),
    gaugeRateMult,

    // 視覺特效佇列
    fx: {
      projectiles: [],
      slashes: [],
      rings: [],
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
      const allies = this.units.filter((u) => u.side === caster.side && u.alive);
      const enemies = this.units.filter((u) => u.side !== caster.side && u.alive);
      const enemyFort = caster.side === 'attacker' ? this.forts.defender : this.forts.attacker;
      const dir = caster.side === 'attacker' ? 1 : -1;

      this.sfxQueue.push('ult');
      this.fx.rings.push({ x: caster.x, y: caster.y, r: 120, color: g.accent, life: 0.65, maxLife: 0.65 });
      this.fx.texts.push({ x: caster.x, y: caster.y - 38, text: `【${g.ultSkill.name}】`, color: '#fde047', life: 1.4, maxLife: 1.4, big: true });

      if (generalId === 'caocao') {
        for (const a of allies) {
          a.buffs.atkMult = 1.20; a.buffs.atkTimer = 5;
          a.buffs.spdMult = 1.15; a.buffs.spdTimer = 5;
        }
      } else if (generalId === 'liubei') {
        for (const a of allies) {
          const heal = Math.round(a.maxHp * 0.10);
          a.hp = Math.min(a.maxHp, a.hp + heal);
          a.buffs.immuneCcTimer = 4;
          this.fx.texts.push({ x: a.x, y: a.y - 24, text: `+${heal}`, color: '#4ade80', life: 0.9, maxLife: 0.9 });
        }
      } else if (generalId === 'sunquan') {
        for (const a of allies) {
          a.buffs.shield = Math.max(a.buffs.shield, Math.round(a.maxHp * 0.08));
          a.buffs.shieldTimer = 5;
          if (a.baseClass === 'archer') {
            a.buffs.aspdMult = 1.20; a.buffs.aspdTimer = 5;
          }
        }
      } else if (generalId === 'zhaoyun') {
        // 朝敵陣突進 120，終點 R=80 造成 145% ATK 並為全軍回 6% HP
        caster.x = Math.max(120, Math.min(880, caster.x + dir * 120));
        this.fx.rings.push({ x: caster.x, y: caster.y, r: 80, color: '#93c5fd', life: 0.55, maxLife: 0.55 });
        for (const e of enemies) {
          if (Math.hypot(e.x - caster.x, e.y - caster.y) <= 80) {
            applyDamage(this, caster, e, caster.atk * 1.45 * caster.skillDmgMult, 0);
          }
        }
        // 嚴禁隔空打主堡：僅座標觸及主堡半徑才扣血
        if (Math.hypot(enemyFort.x - caster.x, enemyFort.y - caster.y) <= 80 + FORT_RADIUS) {
          applyFortDamage(this, caster, enemyFort, caster.atk * 1.45 * caster.skillDmgMult, 0);
        }
        for (const a of allies) {
          const heal = Math.round(a.maxHp * 0.06);
          a.hp = Math.min(a.maxHp, a.hp + heal);
        }
      } else if (generalId === 'lubu') {
        caster.buffs.atkMult = 1.25; caster.buffs.atkTimer = 5;
        caster.buffs.lifesteal = 0.12; caster.buffs.lifestealTimer = 5;
      } else if (generalId === 'huangyueying') {
        // 立即補充 3 秒軍糧，對 280 內前線／主堡連射 3 發 60% ATK 巨箭
        this.timeLeft = Math.min(this.maxTime + 6, this.timeLeft + 3);
        this.fx.texts.push({ x: caster.x, y: caster.y - 52, text: '軍糧 +3s!', color: '#fbbf24', life: 1.1, maxLife: 1.1 });
        const fortDist = Math.hypot(enemyFort.x - caster.x, enemyFort.y - caster.y);
        const nearestE = findNearestEnemy(caster, enemies);
        for (let k = 0; k < 3; k++) {
          if (fortDist <= 280 + FORT_RADIUS) {
            applyFortDamage(this, caster, enemyFort, caster.atk * 0.60 * caster.skillDmgMult, 0);
            this.fx.projectiles.push({ x0: caster.x, y0: caster.y, x1: enemyFort.x, y1: enemyFort.y, t: 0, dur: 0.25 + k * 0.06, color: '#fbbf24', heavy: true });
          } else if (nearestE && Math.hypot(nearestE.x - caster.x, nearestE.y - caster.y) <= 280) {
            applyDamage(this, caster, nearestE, caster.atk * 0.60 * caster.skillDmgMult, 0);
            this.fx.projectiles.push({ x0: caster.x, y0: caster.y, x1: nearestE.x, y1: nearestE.y, t: 0, dur: 0.25 + k * 0.06, color: '#fbbf24', heavy: true });
          }
        }
      }

      return { general: g, caster };
    },

    tick(rawDt) {
      if (this.finished || this.paused) return;
      const dt = Math.min(0.05, rawDt) * this.speed;
      this.elapsed += dt;
      if (this.prepFreezeTimer > 0) {
        this.prepFreezeTimer = Math.max(0, this.prepFreezeTimer - dt);
        return;
      }
      this.timeLeft -= dt;

      // 氣條自然充能 +4.0/s（確保標準 15~20s 戰鬥穩定開出大絕）
      this.gauge = Math.min(100, this.gauge + 4.0 * this.gaugeRateMult * dt);

      // 更新特效與 Buff 計時
      updateFx(this.fx, dt);
      for (const f of [this.forts.attacker, this.forts.defender]) {
        if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
      }

      const aliveAttackers = this.units.filter((u) => u.side === 'attacker' && u.alive);
      const aliveDefenders = this.units.filter((u) => u.side === 'defender' && u.alive);

      // 檢查守方警戒觸發（任意攻方進入 360 單位）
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

      // 檢查攻方行軍解除條件 1（任意攻方進入自身射程）
      if (this.attackerState === 'MARCHING') {
        for (const a of aliveAttackers) {
          const fortDist = Math.hypot(a.x - DEF_FORT_POS.x, a.y - DEF_FORT_POS.y);
          if (fortDist <= a.rng + FORT_RADIUS) {
            this.attackerState = 'ENGAGED';
            break;
          }
          for (const d of aliveDefenders) {
            if (Math.hypot(a.x - d.x, a.y - d.y) <= a.rng) {
              this.attackerState = 'ENGAGED';
              break;
            }
          }
          if (this.attackerState === 'ENGAGED') break;
        }
      }

      // 計算攻方行軍統一移速 = min(SPD)
      let marchSpeed = 999;
      if (this.attackerState === 'MARCHING' && aliveAttackers.length > 0) {
        for (const a of aliveAttackers) {
          const effSpd = a.spd * (a.buffs.spdTimer > 0 ? a.buffs.spdMult : 1);
          if (effSpd < marchSpeed) marchSpeed = effSpd;
        }
      }

      // 逐單位更新
      for (const u of this.units) {
        if (!u.alive) continue;
        tickBuffs(u, dt);
        if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
        if (u.blockRipple > 0) u.blockRipple = Math.max(0, u.blockRipple - dt);

        const enemies = u.side === 'attacker' ? aliveDefenders : aliveAttackers;
        const enemyFort = u.side === 'attacker' ? this.forts.defender : this.forts.attacker;
        const effSpd = u.spd * (u.buffs.spdTimer > 0 ? u.buffs.spdMult : 1);

        // 1. 移動
        if (u.side === 'attacker' && this.attackerState === 'MARCHING') {
          u.x += marchSpeed * dt;
          recordChargeTrail(u);
        } else if (u.side === 'defender' && this.defenderState === 'IDLE') {
          // 原地列陣
        } else {
          const target = pickTarget(u, enemies, enemyFort);
          if (target) {
            const dist = Math.hypot(target.x - u.x, target.y - u.y);
            const stopRange = target.isFort ? u.rng + FORT_RADIUS : u.rng;
            if (dist > stopRange) {
              const vx = ((target.x - u.x) / dist) * effSpd;
              const vy = ((target.y - u.y) / dist) * effSpd;
              u.x = Math.max(115, Math.min(885, u.x + vx * dt));
              u.y = Math.max(70, Math.min(530, u.y + vy * dt));
              recordChargeTrail(u);
            } else {
              // 2. 普攻
              const aspd = u.buffs.aspdTimer > 0 ? u.buffs.aspdMult : 1;
              u.atkTimer -= dt * aspd;
              if (u.atkTimer <= 0) {
                u.atkTimer = u.atkInterval;
                performBasicAttack(this, u, target);
              }
            }
          }
        }

        // 3. 自動技（接戰後冷卻運作）
        const isEngaged = (u.side === 'attacker' && this.attackerState === 'ENGAGED') ||
                          (u.side === 'defender' && this.defenderState === 'ENGAGED');
        if (isEngaged) {
          u.skillTimer -= dt;
          if (u.skillTimer <= 0) {
            const fired = tryCastAutoSkill(this, u, enemies, enemyFort);
            if (fired) u.skillTimer = u.skillCd;
            else u.skillTimer = 0.5;
          }
        }
      }

      // 4. 勝負判定
      if (this.forts.defender.hp <= 0) {
        this.finished = true;
        this.winnerSide = 'attacker';
      } else if (this.forts.attacker.hp <= 0 || this.timeLeft <= 0) {
        this.finished = true;
        this.winnerSide = 'defender';
      } else if (this.units.filter((u) => u.side === 'attacker' && u.alive).length === 0) {
        this.finished = true;
        this.winnerSide = 'defender';
      }
    },

    getOutcome() {
      const playerWon = (this.isPlayerAttacker && this.winnerSide === 'attacker') ||
                        (!this.isPlayerAttacker && this.winnerSide === 'defender');
      return {
        playerWon,
        winnerSide: this.winnerSide,
        timeLeft: Math.max(0, this.timeLeft),
        playerUnits: this.getPlayerUnits().map((u) => ({
          generalId: u.generalId, unitType: u.unitType, initTroops: u.initTroops, hp: Math.max(0, u.hp), maxHp: u.maxHp,
        })),
        enemyUnits: this.getEnemyUnits().map((u) => ({
          generalId: u.generalId, unitType: u.unitType, initTroops: u.initTroops, hp: Math.max(0, u.hp), maxHp: u.maxHp,
        })),
      };
    },
  };

  return engine;
}

function recordChargeTrail(u) {
  if (u.unitType === 'tiger_cavalry') {
    u.chargeTrail.push({ x: u.x, y: u.y, life: 0.25 });
    if (u.chargeTrail.length > 6) u.chargeTrail.shift();
  }
}

function tickBuffs(u, dt) {
  const b = u.buffs;
  if (b.atkTimer > 0) { b.atkTimer -= dt; if (b.atkTimer <= 0) b.atkMult = 1; }
  if (b.spdTimer > 0) { b.spdTimer -= dt; if (b.spdTimer <= 0) b.spdMult = 1; }
  if (b.aspdTimer > 0) { b.aspdTimer -= dt; if (b.aspdTimer <= 0) b.aspdMult = 1; }
  if (b.shieldTimer > 0) { b.shieldTimer -= dt; if (b.shieldTimer <= 0) b.shield = 0; }
  if (b.lifestealTimer > 0) { b.lifestealTimer -= dt; if (b.lifestealTimer <= 0) b.lifesteal = 0; }
  if (b.immuneCcTimer > 0) b.immuneCcTimer -= dt;
  if (b.defShredTimer > 0) { b.defShredTimer -= dt; if (b.defShredTimer <= 0) b.defShred = 0; }
  for (let i = u.chargeTrail.length - 1; i >= 0; i--) {
    u.chargeTrail[i].life -= dt;
    if (u.chargeTrail[i].life <= 0) u.chargeTrail.splice(i, 1);
  }
}

function updateFx(fx, dt) {
  for (const list of [fx.projectiles, fx.slashes, fx.rings, fx.texts]) {
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      if ('t' in it) {
        it.t += dt;
        if (it.t >= it.dur) list.splice(i, 1);
      } else {
        it.life -= dt;
        if (it.life <= 0) list.splice(i, 1);
      }
    }
  }
}

function findNearestEnemy(u, enemies) {
  let best = null;
  let bestD = Infinity;
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - u.x, e.y - u.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

function pickTarget(u, enemies, enemyFort) {
  const nearest = findNearestEnemy(u, enemies);
  const fortDist = Math.hypot(enemyFort.x - u.x, enemyFort.y - u.y) - FORT_RADIUS;
  if (!nearest) return { isFort: true, x: enemyFort.x, y: enemyFort.y, ref: enemyFort };
  const eDist = Math.hypot(nearest.x - u.x, nearest.y - u.y);
  if (fortDist <= u.rng && fortDist < eDist) {
    return { isFort: true, x: enemyFort.x, y: enemyFort.y, ref: enemyFort };
  }
  return { isFort: false, x: nearest.x, y: nearest.y, ref: nearest };
}

function performBasicAttack(engine, u, target) {
  const rawAtk = u.atk * (u.buffs.atkTimer > 0 ? u.buffs.atkMult : 1);
  if (u.baseClass === 'archer') {
    engine.sfxQueue.push('bow');
    engine.fx.projectiles.push({
      x0: u.x, y0: u.y, x1: target.x, y1: target.y, t: 0, dur: 0.22,
      color: u.unitType === 'brocade_crossbow' ? '#fbbf24' : '#fef08a',
      heavy: u.unitType === 'brocade_crossbow',
    });
  } else {
    engine.sfxQueue.push('clash');
    engine.fx.slashes.push({ x: (u.x + target.x) / 2, y: (u.y + target.y) / 2, color: u.isPlayer ? '#fde047' : '#f87171', life: 0.18, maxLife: 0.18 });
  }

  if (target.isFort) {
    applyFortDamage(engine, u, target.ref, rawAtk, 0);
  } else {
    applyDamage(engine, u, target.ref, rawAtk, 0);
  }
}

function applyDamage(engine, attacker, defender, rawAtk, piercePct = 0) {
  if (!defender.alive) return 0;
  // 任何一方受傷立即解除行軍 / 警戒
  if (defender.side === 'attacker' && engine.attackerState === 'MARCHING') engine.attackerState = 'ENGAGED';
  if (defender.side === 'defender' && engine.defenderState === 'IDLE') engine.defenderState = 'ENGAGED';

  const utA = UNIT_TYPES[attacker.unitType];
  const counterMult = utA.counters === defender.baseClass ? 1.25 : 1.0;
  let effDef = defender.def * (1 - (defender.buffs.defShredTimer > 0 ? defender.buffs.defShred : 0));
  effDef = effDef * (1 - piercePct);
  let dmg = Math.max(1, Math.round(rawAtk * counterMult * (100 / (100 + Math.max(0, effDef)))));

  // 護盾吸收
  if (defender.buffs.shield > 0) {
    const absorbed = Math.min(defender.buffs.shield, dmg);
    defender.buffs.shield -= absorbed;
    dmg -= absorbed;
  }

  defender.hp = Math.max(0, defender.hp - dmg);
  defender.hitFlash = 0.14;
  if (defender.unitType === 'tiger_guard') defender.blockRipple = 0.26;

  // 呂布大絕吸血
  if (attacker.buffs.lifestealTimer > 0 && dmg > 0) {
    const heal = Math.round(dmg * attacker.buffs.lifesteal);
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
  }

  // 軍令氣條激戰充能：雙方每損失 100 折合通用兵，我方氣條 +6.0
  const currentLostCommon = Math.floor(((defender.maxHp - defender.hp) / defender.maxHp) * defender.commonEq);
  const prevSteps = Math.floor(defender.lostCommonTracked / 100);
  const newSteps = Math.floor(currentLostCommon / 100);
  if (newSteps > prevSteps) {
    const gained = (newSteps - prevSteps) * 6.0 * engine.gaugeRateMult;
    engine.gauge = Math.min(100, engine.gauge + gained);
    defender.lostCommonTracked = currentLostCommon;
  }

  if (defender.hp <= 0) {
    defender.alive = false;
    engine.fx.texts.push({ x: defender.x, y: defender.y - 26, text: `${defender.name}撤退!`, color: '#f87171', life: 1.0, maxLife: 1.0 });
    if (!defender.isPlayer) {
      const killBonus = 12 * engine.gaugeRateMult;
      engine.gauge = Math.min(100, engine.gauge + killBonus);
      engine.fx.texts.push({ x: defender.x, y: defender.y - 44, text: `斬將 +${Math.round(killBonus)}% 氣條`, color: '#fde047', life: 1.0, maxLife: 1.0 });
    }
  } else if (dmg >= 15) {
    engine.fx.texts.push({
      x: defender.x + (Math.random() - 0.5) * 20, y: defender.y - 20,
      text: `${counterMult > 1 ? '剋!' : ''}-${dmg}`,
      color: counterMult > 1 ? '#fde047' : '#ffffff',
      life: 0.6, maxLife: 0.6,
    });
  }
  return dmg;
}

function applyFortDamage(engine, attacker, fort, rawAtk, piercePct = 0) {
  const effDef = fort.def * (1 - piercePct);
  const dmg = Math.max(1, Math.round(rawAtk * (100 / (100 + effDef))));
  fort.hp = Math.max(0, fort.hp - dmg);
  fort.hitFlash = 0.14;
  if (attacker.isPlayer && fort.maxHp > 0) {
    const newSteps = Math.floor(((fort.maxHp - fort.hp) / fort.maxHp) * 10);
    if (newSteps > (fort.lostPctSteps || 0)) {
      const gained = (newSteps - (fort.lostPctSteps || 0)) * 4 * engine.gaugeRateMult;
      engine.gauge = Math.min(100, engine.gauge + gained);
      fort.lostPctSteps = newSteps;
    }
  }
  engine.fx.texts.push({ x: fort.x, y: fort.y - 45, text: `-${dmg}`, color: '#fb923c', life: 0.65, maxLife: 0.65 });
  return dmg;
}

function tryCastAutoSkill(engine, u, enemies, enemyFort) {
  const allies = engine.units.filter((a) => a.side === u.side && a.alive);
  const dir = u.side === 'attacker' ? 1 : -1;
  const g = GENERALS[u.generalId] || GENERALS.deputy;
  const rawAtk = u.atk * (u.buffs.atkTimer > 0 ? u.buffs.atkMult : 1) * u.skillDmgMult;

  if (u.generalId === 'caocao') {
    const other = allies.filter((a) => a.uid !== u.uid).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
    u.buffs.aspdMult = 1.15; u.buffs.aspdTimer = 4;
    if (other) { other.buffs.aspdMult = 1.15; other.buffs.aspdTimer = 4; }
    engine.fx.texts.push({ x: u.x, y: u.y - 30, text: g.autoSkill.name, color: '#93c5fd', life: 0.85, maxLife: 0.85 });
    return true;
  }

  if (u.generalId === 'liubei') {
    const lowest = [...allies].sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
    const targets = new Set([u, lowest].filter(Boolean));
    for (const a of targets) {
      const heal = Math.round(a.maxHp * 0.06);
      a.hp = Math.min(a.maxHp, a.hp + heal);
      engine.fx.texts.push({ x: a.x, y: a.y - 24, text: `+${heal}`, color: '#4ade80', life: 0.8, maxLife: 0.8 });
    }
    return true;
  }

  if (u.generalId === 'sunquan') {
    const nearest = findNearestEnemy(u, enemies);
    if (!nearest || Math.hypot(nearest.x - u.x, nearest.y - u.y) > 280) return false;
    applyDamage(engine, u, nearest, rawAtk * 1.20, 0);
    engine.fx.projectiles.push({ x0: u.x, y0: u.y, x1: nearest.x, y1: nearest.y, t: 0, dur: 0.22, color: '#f87171', heavy: true });
    for (const a of allies) {
      if (a.baseClass === 'archer') { a.buffs.aspdMult = 1.12; a.buffs.aspdTimer = 3; }
    }
    return true;
  }

  if (u.generalId === 'zhaoyun') {
    // 面前長 100×寬 80 內敵軍受 125% ATK 並自回 4% HP
    let hit = false;
    for (const e of enemies) {
      const dx = (e.x - u.x) * dir;
      const dy = Math.abs(e.y - u.y);
      if (dx >= -10 && dx <= 100 && dy <= 40) {
        applyDamage(engine, u, e, rawAtk * 1.25, 0);
        hit = true;
      }
    }
    const fdx = (enemyFort.x - u.x) * dir;
    if (fdx >= -10 && fdx <= 100 + FORT_RADIUS && Math.abs(enemyFort.y - u.y) <= 40 + FORT_RADIUS) {
      applyFortDamage(engine, u, enemyFort, rawAtk * 1.25, 0);
      hit = true;
    }
    if (!hit) return false;
    u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * 0.04));
    engine.fx.slashes.push({ x: u.x + dir * 45, y: u.y, color: '#93c5fd', life: 0.3, maxLife: 0.3 });
    return true;
  }

  if (u.generalId === 'lubu') {
    // 面前半徑 R=100 內敵軍受 135% ATK（穿甲 15%）
    let hit = false;
    for (const e of enemies) {
      if (Math.hypot(e.x - u.x, e.y - u.y) <= 100) {
        applyDamage(engine, u, e, rawAtk * 1.35, 0.15);
        hit = true;
      }
    }
    if (Math.hypot(enemyFort.x - u.x, enemyFort.y - u.y) <= 100 + FORT_RADIUS) {
      applyFortDamage(engine, u, enemyFort, rawAtk * 1.35, 0.15);
      hit = true;
    }
    if (!hit) return false;
    engine.fx.rings.push({ x: u.x, y: u.y, r: 100, color: '#ef4444', life: 0.35, maxLife: 0.35 });
    return true;
  }

  if (u.generalId === 'huangyueying') {
    // 280 內優先鎖定敵主堡（否則打最近敵軍），造成 140% ATK
    if (Math.hypot(enemyFort.x - u.x, enemyFort.y - u.y) <= 280 + FORT_RADIUS) {
      applyFortDamage(engine, u, enemyFort, rawAtk * 1.40, 0);
      engine.fx.projectiles.push({ x0: u.x, y0: u.y, x1: enemyFort.x, y1: enemyFort.y, t: 0, dur: 0.25, color: '#f59e0b', heavy: true });
      return true;
    }
    const nearest = findNearestEnemy(u, enemies);
    if (!nearest || Math.hypot(nearest.x - u.x, nearest.y - u.y) > 280) return false;
    applyDamage(engine, u, nearest, rawAtk * 1.40, 0);
    engine.fx.projectiles.push({ x0: u.x, y0: u.y, x1: nearest.x, y1: nearest.y, t: 0, dur: 0.25, color: '#f59e0b', heavy: true });
    return true;
  }

  // deputy
  u.buffs.shield = Math.max(u.buffs.shield, Math.round(u.maxHp * 0.05));
  u.buffs.shieldTimer = 3;
  return true;
}

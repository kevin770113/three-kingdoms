/**
 * 《墨甲三國》v2.0 2.5D 微型軍團混戰 Canvas 渲染器（Thronefall 視覺張力＋水墨墨甲風格）
 * - 取消大頭貼圓圈：以「飄逸披風高大領軍武將＋獨立作戰 2.5D 精兵」呈現真實混戰
 * - 守方微型城鎮（主城＋外圍箭塔／營舍，受擊震動、摧毀變廢墟）
 * - 統一斜向陰影、白芯弧形刀光、拋物線長尾箭雨、重力彈跳碎石火星、四季戰場天氣
 */
import { FACTIONS, GENERALS, UNIT_TYPES } from '../config/data.js';
import { BATTLE_W, BATTLE_H } from '../engine/battleEngine.js';

const UNIT_SPRITE_PATHS = {
  infantry: './assets/units/infantry.webp',
  cavalry: './assets/units/cavalry.webp',
  archer: './assets/units/archer.webp',
  tiger_guard: './assets/units/tiger_guard.webp',
  tiger_cavalry: './assets/units/tiger_cavalry.webp',
  brocade_crossbow: './assets/units/brocade_crossbow.webp',
};

const STRUCT_SPRITE_PATHS = {
  beacon: './assets/buildings/beacon.webp',
  house: './assets/buildings/house.webp',
  barracks: './assets/buildings/barracks.webp',
  hall: './assets/buildings/hall.webp',
};

export function createBattleRenderer(canvas) {
  const avatarCache = new Map();
  const unitSpriteCache = new Map();
  const structSpriteCache = new Map();
  let bgImg = null;

  // 四季戰場環境天氣粒子（雪／花瓣／楓葉／塵光）
  const weather = Array.from({ length: 30 }, (_, i) => ({
    x: (i * 0.173) % 1,
    y: (i * 0.271) % 1,
    sz: 1.8 + (i % 4) * 0.9,
    vx: 0.02 + (i % 5) * 0.008,
    vy: 0.045 + (i % 4) * 0.015,
    ph: i * 1.1,
  }));

  if (typeof Image !== 'undefined') {
    bgImg = new Image(); bgImg.src = './assets/battle-bg.webp';
    for (const [k, src] of Object.entries(UNIT_SPRITE_PATHS)) {
      const im = new Image(); im.src = src;
      unitSpriteCache.set(k, im);
    }
    for (const [k, src] of Object.entries(STRUCT_SPRITE_PATHS)) {
      const im = new Image(); im.src = src;
      structSpriteCache.set(k, im);
    }
    const dep = new Image(); dep.src = './assets/avatars/deputy.webp';
    avatarCache.set('./assets/avatars/deputy.webp', dep);
  }

  function getAvatar(generalId) {
    const g = GENERALS[generalId] || GENERALS.deputy;
    const key = g?.avatarImg || './assets/avatars/deputy.webp';
    if (!avatarCache.has(key)) {
      const img = new Image(); img.src = key;
      avatarCache.set(key, img);
    }
    const im = avatarCache.get(key);
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  function getUnitSprite(unitType) {
    const im = unitSpriteCache.get(unitType) || unitSpriteCache.get('infantry');
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  function getStructSprite(type) {
    const im = structSpriteCache.get(type) || structSpriteCache.get('house');
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  function render(engine) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(300, Math.round(rect.width));
    const H = Math.max(240, Math.round(rect.height));
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const t = engine.elapsed || 0;
    const seasonIdx = ((engine.season || 1) - 1) % 4;

    // 輕微全場震屏（大絕、斬將、破塔觸發）
    if (engine.screenShake > 0) {
      const mag = engine.screenShake * 14;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    const padX = W * 0.05;
    const padY = H * 0.13;
    const usableW = W - padX * 2;
    const usableH = H - padY * 2;

    const toScreen = (lx, ly) => {
      const nx = lx / BATTLE_W;
      const ny = ly / BATTLE_H;
      return {
        x: padX + nx * usableW,
        y: padY + ny * usableH + (0.5 - nx) * (usableH * 0.14),
      };
    };

    // 1. 戰場地形底圖＋四季色調氛圍（冬季帶冷藍雪夜光感、秋季暖楓、春季柔和）
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      const ir = bgImg.naturalWidth / bgImg.naturalHeight;
      const cr = W / H;
      let dw = W, dh = H, dx = 0, dy = 0;
      if (cr > ir) { dh = W / ir; dy = (H - dh) / 2; }
      else { dw = H * ir; dx = (W - dw) / 2; }
      ctx.drawImage(bgImg, dx, dy, dw, dh);
      const seasonOverlays = [
        'rgba(28, 22, 16, 0.22)', // 春
        'rgba(22, 16, 10, 0.18)', // 夏
        'rgba(62, 28, 12, 0.26)', // 秋
        'rgba(18, 34, 58, 0.42)', // 冬（冷冽雪夜對比感！）
      ];
      ctx.fillStyle = seasonOverlays[seasonIdx] || seasonOverlays[0];
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = seasonIdx === 3 ? '#26354d' : '#4a4030';
      ctx.fillRect(0, 0, W, H);
    }

    const playerCol = (FACTIONS[engine.playerFaction] || FACTIONS.wei).color;
    const enemyCol = (FACTIONS[engine.enemyFaction] || FACTIONS.neutral).color;
    const attCol = engine.isPlayerAttacker ? playerCol : enemyCol;
    const defCol = engine.isPlayerAttacker ? enemyCol : playerCol;

    // 2. 收集所有需要 Y 軸深度排序的場景物件（主堡、外圍建築、所有士兵與領軍武將）
    const drawQueue = [];

    drawQueue.push({
      y: engine.forts.attacker.y,
      fn: () => drawFort(ctx, toScreen(engine.forts.attacker.x, engine.forts.attacker.y), engine.forts.attacker, attCol, engine.isPlayerAttacker ? '我方大營' : '敵方大營', getStructSprite('barracks'), true, t),
    });
    drawQueue.push({
      y: engine.forts.defender.y,
      fn: () => drawFort(ctx, toScreen(engine.forts.defender.x, engine.forts.defender.y), engine.forts.defender, defCol, engine.isPlayerAttacker ? '敵方城關' : '我方城關', getStructSprite('hall'), false, t),
    });

    for (const s of (engine.structures || [])) {
      drawQueue.push({
        y: s.y,
        fn: () => drawStructure(ctx, toScreen(s.x, s.y), s, defCol),
      });
    }

    for (const e of (engine.entities || [])) {
      if (!e.alive) continue;
      drawQueue.push({
        y: e.y,
        fn: () => drawEntity(ctx, toScreen, e, e.isPlayer ? playerCol : enemyCol, t),
      });
    }

    drawQueue.sort((a, b) => a.y - b.y);
    for (const item of drawQueue) item.fn();

    // 3. 戰鬥特效：拋物線長尾箭矢、白芯弧形刀氣、光圈、重力彈跳碎石／火星粒子
    for (const p of engine.fx.projectiles) {
      const k = Math.min(1, p.t / p.dur);
      const kPrev = Math.max(0, k - 0.18);
      const posAt = (u) => {
        const sp = toScreen(p.x0 + (p.x1 - p.x0) * u, p.y0 + (p.y1 - p.y0) * u);
        const arcY = Math.sin(u * Math.PI) * (p.arc || 26);
        return { x: sp.x, y: sp.y - arcY };
      };
      const cur = posAt(k);
      const prev = posAt(kPrev);
      ctx.save();
      const grad = ctx.createLinearGradient(prev.x, prev.y, cur.x, cur.y);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, p.color || '#ffffff');
      ctx.strokeStyle = grad;
      ctx.lineWidth = p.heavy ? 3.2 : 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(cur.x, cur.y);
      ctx.stroke();
      ctx.restore();
    }

    for (const s of engine.fx.slashes) {
      const sp = toScreen(s.x, s.y);
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(s.angle || 0);
      ctx.globalAlpha = alpha;
      // 外層光暈＋內層銳利白芯月牙刀氣
      ctx.strokeStyle = s.color || '#fde047';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, s.r || 18, -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, s.r || 18, -0.85, 0.85);
      ctx.stroke();
      ctx.restore();
    }

    for (const r of engine.fx.rings) {
      const sp = toScreen(r.x, r.y);
      const scale = usableW / BATTLE_W;
      const prog = 1 - (r.life / r.maxLife);
      const rad = (r.r * (0.45 + prog * 0.65)) * scale;
      ctx.save();
      ctx.globalAlpha = (r.life / r.maxLife) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rad, rad * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const pt of (engine.fx.particles || [])) {
      const sp = toScreen(pt.x, pt.y);
      const alpha = Math.min(1, (pt.life / pt.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (pt.kind === 'rubble') {
        // 碎石陰影＋深色石塊
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(sp.x - pt.size * 0.5, sp.y + 1, pt.size, pt.size * 0.5);
        ctx.fillStyle = pt.color;
        ctx.fillRect(sp.x - pt.size * 0.5, sp.y - pt.z - pt.size * 0.5, pt.size, pt.size);
      } else if (pt.kind === 'heal') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 2;
        const yz = sp.y - pt.z;
        ctx.beginPath();
        ctx.moveTo(sp.x - 3.5, yz); ctx.lineTo(sp.x + 3.5, yz);
        ctx.moveTo(sp.x, yz - 3.5); ctx.lineTo(sp.x, yz + 3.5);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y - pt.z, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const tx of engine.fx.texts) {
      const sp = toScreen(tx.x, tx.y);
      const rise = (1 - tx.life / tx.maxLife) * 24;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (tx.life / tx.maxLife) * 1.5);
      ctx.font = tx.big ? 'bold 14px -apple-system, "Noto Sans TC", sans-serif' : 'bold 10px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 3;
      ctx.strokeText(tx.text, sp.x, sp.y - rise);
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.text, sp.x, sp.y - rise);
      ctx.restore();
    }

    // 4. 四季戰場環境天氣（冬季飄雪／秋季楓葉／春季花瓣）
    drawBattleWeather(ctx, W, H, seasonIdx, t);

    // 5. 開戰列陣提示 or 主動大絕生效中狀態橫幅
    if (engine.prepFreezeTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.prepFreezeTimer * 2.2);
      ctx.fillStyle = 'rgba(20, 14, 9, 0.78)';
      ctx.strokeStyle = '#d4a853';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(W / 2 - 78, H * 0.14, 156, 30, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 13px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('列陣完畢・全軍出擊', W / 2, H * 0.14 + 15);
      ctx.restore();
    } else if (engine.activeUltBanner) {
      const b = engine.activeUltBanner;
      ctx.save();
      ctx.globalAlpha = Math.min(1, b.life * 1.6);
      const bw = Math.min(W - 24, 310);
      ctx.fillStyle = 'rgba(18, 12, 8, 0.88)';
      ctx.strokeStyle = b.color || '#fde047';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(W / 2 - bw / 2, 10, bw, 40, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 12px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${b.title} 發動！`, W / 2, 24);
      ctx.fillStyle = '#e7e5e4';
      ctx.font = 'bold 10px -apple-system, "Noto Sans TC", sans-serif';
      ctx.fillText(b.desc, W / 2, 40);
      ctx.restore();
    }
  }

  function drawEntity(ctx, toScreen, e, col, t) {
    const sp = toScreen(e.x, e.y);
    const shakeX = e.shakeT > 0 ? Math.sin(t * 95 + e.seed) * 3.5 : 0;
    const lungeX = e.lungeT > 0 ? e.lungeDx * (e.lungeT / 0.14) : 0;
    const lungeY = e.lungeT > 0 ? e.lungeDy * (e.lungeT / 0.14) : 0;
    const x = sp.x + shakeX + lungeX;
    const y = sp.y + lungeY;

    const isCav = e.unitType === 'cavalry' || e.unitType === 'tiger_cavalry';
    const baseSz = isCav ? 38 : 30;
    const drawSz = e.isLeader ? Math.round(baseSz * 1.38) : baseSz;
    const bob = Math.sin(t * (isCav ? 11 : 7.5) + e.seed) * (isCav ? 2.1 : 1.2);

    ctx.save();

    // 虎豹騎衝鋒殘影
    if (e.unitType === 'tiger_cavalry' && e.chargeTrail?.length > 0) {
      for (const tr of e.chargeTrail) {
        const tp = toScreen(tr.x, tr.y);
        ctx.beginPath();
        ctx.arc(tp.x, tp.y - 4, e.isLeader ? 12 : 7, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(251, 113, 133, ${tr.life * 1.2})`;
        ctx.fill();
      }
    }

    // 統一斜向深色落地陰影（朝左下方拉長，立體接地感）
    ctx.fillStyle = 'rgba(10, 8, 6, 0.48)';
    ctx.beginPath();
    ctx.ellipse(x - 4, y + 6, drawSz * 0.34, drawSz * 0.14, -0.18, 0, Math.PI * 2);
    ctx.fill();

    // 陣營腳底辨識光環（領軍武將帶鎏金雙環，小兵為細緻陣營底圈）
    ctx.beginPath();
    ctx.ellipse(x, y + 5, drawSz * (e.isLeader ? 0.36 : 0.25), drawSz * (e.isLeader ? 0.15 : 0.10), 0, 0, Math.PI * 2);
    ctx.strokeStyle = e.isLeader ? (e.isNpc ? '#cbd5e1' : '#fde047') : col;
    ctx.lineWidth = e.isLeader ? 2.0 : 1.2;
    ctx.globalAlpha = e.isLeader ? 0.92 : 0.72;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 持續 Buff 戰場光效（攻擊金焰／護盾藍罩／攻速疾風）
    if (e.buffs.atkTimer > 0 || e.buffs.aspdTimer > 0) {
      ctx.beginPath();
      ctx.ellipse(x, y + 4, drawSz * 0.42, drawSz * 0.19, 0, 0, Math.PI * 2);
      ctx.strokeStyle = e.buffs.lifestealTimer > 0 ? 'rgba(239,68,68,0.9)' : 'rgba(251,191,36,0.9)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }
    if (e.buffs.shield > 0) {
      ctx.beginPath();
      ctx.arc(x, y - drawSz * 0.34, drawSz * 0.44, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }
    if (e.blockRipple > 0) {
      ctx.beginPath();
      ctx.arc(x, y - drawSz * 0.34, drawSz * 0.45 + (0.26 - e.blockRipple) * 32, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(96, 165, 250, ${e.blockRipple * 3.5})`;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    // 領軍武將背側飄逸陣營披風＋高挑軍旗（Thronefall 英雄辨識感！）
    if (e.isLeader) {
      const dir = e.facingRight ? 1 : -1;
      const flap = Math.sin(t * 9 + e.seed) * 4;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x - dir * 4, y - drawSz * 0.56 + bob);
      ctx.quadraticCurveTo(x - dir * 16, y - drawSz * 0.30 + bob + flap * 0.5, x - dir * 21, y - 2 + bob + flap);
      ctx.lineTo(x - dir * 8, y + 2 + bob);
      ctx.closePath();
      ctx.fill();

      drawBanner(ctx, x - dir * 14, y + 4, col, e.isNpc ? 24 : 34, t + e.seed);
    }

    // 繪製 2.5D 墨甲精兵去背圖
    const spr = getUnitSprite(e.unitType);
    if (spr) {
      ctx.save();
      ctx.translate(x, y + 6 + bob);
      if (!e.facingRight) ctx.scale(-1, 1);
      if (e.hitFlash > 0) ctx.filter = 'brightness(2.1)';
      ctx.drawImage(spr, -drawSz / 2, -drawSz + 2, drawSz, drawSz);
      ctx.restore();
    }

    // 血條：小兵僅在受傷後顯示精巧細條（如 Thronefall 風格），領軍武將常駐名牌＋小頭像徽章
    if (e.isLeader) {
      const bw = 44;
      const bx = x - bw / 2;
      const by = y - drawSz - 4;
      ctx.fillStyle = 'rgba(14, 10, 7, 0.85)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
      ctx.fillStyle = e.isPlayer ? '#4ade80' : '#f87171';
      ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 4);

      // 極簡領軍名牌＋袖珍圓頭像（不遮擋戰場，一眼認出武將）
      const av = getAvatar(e.generalId);
      const avR = 8;
      if (av) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx - avR - 2, by - 6, avR, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(av, bx - avR * 2 - 2, by - 6 - avR, avR * 2, avR * 2);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(bx - avR - 2, by - 6, avR, 0, Math.PI * 2);
        ctx.strokeStyle = e.isNpc ? '#cbd5e1' : '#fde047';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 10px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.lineWidth = 2.5;
      const badge = UNIT_TYPES[e.unitType]?.badge ? `[${UNIT_TYPES[e.unitType].badge}]` : '';
      ctx.strokeText(`${badge}${e.name}`, x + (av ? 4 : 0), by - 4);
      ctx.fillText(`${badge}${e.name}`, x + (av ? 4 : 0), by - 4);
    } else if (e.hp < e.maxHp) {
      const bw = 18;
      const bx = x - bw / 2;
      const by = y - drawSz - 2;
      ctx.fillStyle = 'rgba(12, 9, 6, 0.8)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = e.isPlayer ? '#4ade80' : '#f87171';
      ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 2.5);
    }

    ctx.restore();
  }

  function drawStructure(ctx, sp, s, color) {
    ctx.save();
    const shakeX = s.shakeT > 0 ? (Math.random() - 0.5) * 5 : 0;
    const x = sp.x + shakeX;
    const y = sp.y;

    if (s.destroyed) {
      // 坍塌廢墟石堆＋焦黑殘痕
      ctx.fillStyle = 'rgba(14, 11, 8, 0.52)';
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 26, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      const rocks = [[-12, 2, 9, 6], [4, 4, 10, 7], [-3, -3, 8, 6], [10, -2, 7, 5], [-9, 6, 6, 4]];
      for (const [rx, ry, rw, rh] of rocks) {
        ctx.fillStyle = '#57534e';
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 1;
        ctx.fillRect(x + rx, y + ry, rw, rh);
        ctx.strokeRect(x + rx, y + ry, rw, rh);
      }
      ctx.restore();
      return;
    }

    // 統一斜向陰影
    const sh = ctx.createRadialGradient(x - 6, y + 10, 6, x - 6, y + 10, 34);
    sh.addColorStop(0, 'rgba(12, 9, 6, 0.58)');
    sh.addColorStop(1, 'rgba(12, 9, 6, 0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(x - 6, y + 10, 34, 14, -0.15, 0, Math.PI * 2);
    ctx.fill();

    const sz = 62;
    const spr = getStructSprite(s.type);
    if (spr) {
      if (s.hitFlash > 0) ctx.filter = 'brightness(1.9)';
      ctx.drawImage(spr, x - sz / 2, y + 14 - sz, sz, sz);
      ctx.filter = 'none';
    }

    if (s.hp < s.maxHp) {
      const bw = 38;
      const by = y - sz + 12;
      ctx.fillStyle = 'rgba(14, 10, 7, 0.85)';
      ctx.fillRect(x - bw / 2 - 1, by - 1, bw + 2, 6);
      ctx.fillStyle = color;
      ctx.fillRect(x - bw / 2, by, bw * Math.max(0, s.hp / s.maxHp), 4);
    }
    ctx.restore();
  }

  function drawFort(ctx, sp, fort, color, label, fortImg, isLeft, time) {
    ctx.save();
    const shakeX = fort.shakeT > 0 ? (Math.random() - 0.5) * 6 : 0;
    const x = sp.x + shakeX;
    const baseY = sp.y + 22;

    const outerShadow = ctx.createRadialGradient(x - 8, baseY, 10, x - 8, baseY, 62);
    outerShadow.addColorStop(0, 'rgba(14, 10, 6, 0.65)');
    outerShadow.addColorStop(0.55, 'rgba(24, 18, 10, 0.35)');
    outerShadow.addColorStop(1, 'rgba(24, 18, 10, 0)');
    ctx.fillStyle = outerShadow;
    ctx.beginPath();
    ctx.ellipse(x - 8, baseY, 62, 24, -0.12, 0, Math.PI * 2);
    ctx.fill();

    const sz = 108;
    if (fortImg && fortImg.complete && fortImg.naturalWidth > 0) {
      if (fort.hitFlash > 0) ctx.filter = 'brightness(1.85)';
      ctx.drawImage(fortImg, x - sz / 2, baseY + 14 - sz, sz, sz);
      ctx.filter = 'none';
    }

    drawBanner(ctx, x + (isLeft ? 34 : -34), baseY + 4, color, 34, time);

    const bw = 68;
    const barY = baseY - sz + 8;
    ctx.fillStyle = 'rgba(20, 12, 8, 0.88)';
    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2 - 2, barY - 1, bw + 4, 10, 4);
    ctx.fill();
    ctx.stroke();

    const ratio = Math.max(0, Math.min(1, fort.hp / fort.maxHp));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, barY + 1, bw * ratio, 6, 2);
    ctx.fill();

    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 10px -apple-system, "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = 2.4;
    const title = `${label} ${Math.max(0, Math.round(fort.hp))}`;
    ctx.strokeText(title, x, barY - 5);
    ctx.fillText(title, x, barY - 5);
    ctx.restore();
  }

  function drawBanner(ctx, x, y, color, height, phase) {
    const wave = Math.sin(phase * 5.4) * 2.4;
    ctx.save();
    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - height);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - height);
    ctx.quadraticCurveTo(x + 6, y - height + 2 + wave, x + 12, y - height + 4 + wave * 0.6);
    ctx.lineTo(x + 9, y - height + 9 + wave * 0.4);
    ctx.lineTo(x, y - height + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBattleWeather(ctx, W, H, seasonIdx, t) {
    ctx.save();
    for (const w of weather) {
      const px = ((w.x + t * w.vx + Math.sin(t * 1.4 + w.ph) * 0.02) % 1 + 1) % 1 * W;
      const py = ((w.y + t * w.vy) % 1 + 1) % 1 * H;
      if (seasonIdx === 3) {
        // 冬：飄雪（Thronefall 風格雪花點）
        ctx.fillStyle = 'rgba(241, 248, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(px, py, w.sz * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else if (seasonIdx === 2) {
        // 秋：落葉
        ctx.fillStyle = 'rgba(234, 128, 48, 0.75)';
        ctx.fillRect(px, py, w.sz * 1.3, w.sz * 0.8);
      } else if (seasonIdx === 0) {
        // 春：花瓣
        ctx.fillStyle = 'rgba(252, 185, 204, 0.72)';
        ctx.beginPath();
        ctx.ellipse(px, py, w.sz, w.sz * 0.55, t + w.ph, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 夏：微風光塵
        ctx.fillStyle = 'rgba(253, 230, 138, 0.35)';
        ctx.beginPath();
        ctx.arc(px, py, w.sz * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  return { render };
}

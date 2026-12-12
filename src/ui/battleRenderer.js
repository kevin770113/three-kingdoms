/**
 * 《墨甲三國》2.5D 斜俯視角戰場 Canvas 渲染器（v1.2 水墨精兵方陣＋主堡接地修正）
 * 邏輯平面 1000 × 600 以斜向 2.5D 透視投影至任意直屏／16:9 視窗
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

export function createBattleRenderer(canvas) {
  const avatarCache = new Map();
  const unitSpriteCache = new Map();
  let bgImg = null;
  let attFortImg = null;
  let defFortImg = null;

  if (typeof Image !== 'undefined') {
    bgImg = new Image(); bgImg.src = './assets/battle-bg.webp';
    attFortImg = new Image(); attFortImg.src = './assets/buildings/barracks.webp';
    defFortImg = new Image(); defFortImg.src = './assets/buildings/hall.webp';
    for (const [k, src] of Object.entries(UNIT_SPRITE_PATHS)) {
      const im = new Image();
      im.src = src;
      unitSpriteCache.set(k, im);
    }
    // 預載通用守城校尉頭像
    const dep = new Image();
    dep.src = './assets/avatars/deputy.webp';
    avatarCache.set('deputy', dep);
  }

  function getAvatar(generalId) {
    const g = GENERALS[generalId] || GENERALS.deputy;
    const key = g?.avatarImg || './assets/avatars/deputy.webp';
    if (!avatarCache.has(key)) {
      const img = new Image();
      img.src = key;
      avatarCache.set(key, img);
    }
    const im = avatarCache.get(key);
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  function getUnitSprite(unitType) {
    const im = unitSpriteCache.get(unitType) || unitSpriteCache.get('infantry');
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

    const padX = W * 0.06;
    const padY = H * 0.14;
    const usableW = W - padX * 2;
    const usableH = H - padY * 2;

    const toScreen = (lx, ly) => {
      const nx = lx / BATTLE_W;
      const ny = ly / BATTLE_H;
      const sx = padX + nx * usableW;
      const sy = padY + ny * usableH + (0.5 - nx) * (usableH * 0.16);
      return { x: sx, y: sy };
    };

    // 1. 戰場地形底圖（2.5D 古風水墨沙場）
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      const ir = bgImg.naturalWidth / bgImg.naturalHeight;
      const cr = W / H;
      let dw = W, dh = H, dx = 0, dy = 0;
      if (cr > ir) { dh = W / ir; dy = (H - dh) / 2; }
      else { dw = H * ir; dx = (W - dw) / 2; }
      ctx.drawImage(bgImg, dx, dy, dw, dh);
      ctx.fillStyle = 'rgba(20, 14, 9, 0.20)';
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#443d2e');
      grad.addColorStop(0.5, '#5b523d');
      grad.addColorStop(1, '#3b3426');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    const playerCol = (FACTIONS[engine.playerFaction] || FACTIONS.wei).color;
    const enemyCol = (FACTIONS[engine.enemyFaction] || FACTIONS.neutral).color;
    const attCol = engine.isPlayerAttacker ? playerCol : enemyCol;
    const defCol = engine.isPlayerAttacker ? enemyCol : playerCol;

    // 2. 繪製雙方主堡（貼地多層水墨陰影＋旗幟，徹底消除漂浮感）
    drawFort(ctx, toScreen(engine.forts.attacker.x, engine.forts.attacker.y), engine.forts.attacker, attCol, engine.isPlayerAttacker ? '我方大營' : '敵方大營', attFortImg, true, (engine.elapsed || 0));
    drawFort(ctx, toScreen(engine.forts.defender.x, engine.forts.defender.y), engine.forts.defender, defCol, engine.isPlayerAttacker ? '敵方城關' : '我方城關', defFortImg, false, (engine.elapsed || 0));

    // 3. 依 Y 軸深度排序繪製所有存活武將與 2.5D 精兵方陣
    const sorted = [...engine.units].filter((u) => u.alive).sort((a, b) => a.y - b.y);
    for (const u of sorted) {
      const sp = toScreen(u.x, u.y);
      const col = u.isPlayer ? playerCol : enemyCol;
      const facingRight = u.side === 'attacker';

      // 虎豹騎衝鋒赤金殘影
      if (u.unitType === 'tiger_cavalry' && u.chargeTrail.length > 0) {
        for (const tr of u.chargeTrail) {
          const tp = toScreen(tr.x, tr.y);
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, 13, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(251,113,133,${tr.life * 1.4})`;
          ctx.fill();
        }
      }

      // 護衛 2.5D 小兵方陣（隨剩餘血量逐隻退場，後方與側翼分層排列）
      const aliveGuards = Math.max(1, Math.ceil((u.hp / u.maxHp) * u.maxGuards));
      const dir = facingRight ? 1 : -1;
      const guardSlots = [
        [-26 * dir, -16], [22 * dir, -14],
        [-32 * dir, 5], [26 * dir, 7],
        [-22 * dir, 21], [20 * dir, 20],
        [-38 * dir, -7], [-10 * dir, -24],
      ];

      // 先畫上排（Y 較小）的護衛小兵，避免遮擋主將
      for (let i = 0; i < aliveGuards; i++) {
        const [ox, oy] = guardSlots[i % guardSlots.length];
        if (oy < 2) {
          drawGuardSprite(ctx, sp.x + ox, sp.y + oy, u.unitType, col, facingRight, (engine.elapsed || 0), i, u.hitFlash > 0);
        }
      }

      // 武將本體貼地柔邊陰影
      const gShadow = ctx.createRadialGradient(sp.x, sp.y + 14, 3, sp.x, sp.y + 14, 22);
      gShadow.addColorStop(0, 'rgba(10, 6, 3, 0.58)');
      gShadow.addColorStop(1, 'rgba(10, 6, 3, 0)');
      ctx.fillStyle = gShadow;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y + 14, 22, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      // 武將背側軍旗標記（具名武將顯示高飄陣營旌旗）
      drawBanner(ctx, sp.x - dir * 13, sp.y + 8, col, u.isNpc ? 22 : 30, (engine.elapsed || 0) + (u.x * 0.02));

      // 護盾光環 / 虎衛金藍格擋波紋
      if (u.buffs.shield > 0) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y - 4, 24, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56,189,248,0.85)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      if (u.blockRipple > 0) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y - 4, 24 + (0.26 - u.blockRipple) * 35, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(96,165,250,${u.blockRipple * 3.5})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // 武將玄鐵鎏金底座與圓形頭像徽章（NPC 亦使用真實守城校尉立繪）
      const R = u.isNpc ? 16 : 19;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - 4, R + 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#1d140e';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(sp.x, sp.y - 4, R, 0, Math.PI * 2);
      ctx.fillStyle = u.hitFlash > 0 ? '#ffffff' : '#2a1d13';
      ctx.fill();
      ctx.clip();
      const av = getAvatar(u.generalId);
      if (av) {
        ctx.drawImage(av, sp.x - R, sp.y - 4 - R, R * 2, R * 2);
      }
      if (u.hitFlash > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fillRect(sp.x - R, sp.y - 4 - R, R * 2, R * 2);
      }
      ctx.restore();

      // 鎏金／陣營雙層外框
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - 4, R, 0, Math.PI * 2);
      ctx.strokeStyle = u.isSpecial ? '#fde047' : (u.isNpc ? '#a8a29e' : '#d4a853');
      ctx.lineWidth = u.isSpecial ? 3 : 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(sp.x, sp.y - 4, R + 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // 再畫下排（Y 較大）前景護衛小兵，創造立體層次
      for (let i = 0; i < aliveGuards; i++) {
        const [ox, oy] = guardSlots[i % guardSlots.length];
        if (oy >= 2) {
          drawGuardSprite(ctx, sp.x + ox, sp.y + oy, u.unitType, col, facingRight, (engine.elapsed || 0), i, u.hitFlash > 0);
        }
      }

      // 血條與武將名字銘牌
      const bw = 46;
      const bx = sp.x - bw / 2;
      const by = sp.y - R - 15;
      ctx.fillStyle = 'rgba(18, 12, 8, 0.85)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
      ctx.fillStyle = u.isPlayer ? '#4ade80' : '#f87171';
      ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 5);

      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 10px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 2.5;
      const badge = UNIT_TYPES[u.unitType]?.badge ? `[${UNIT_TYPES[u.unitType].badge}]` : '';
      const labelTxt = `${badge}${u.name}`;
      ctx.strokeText(labelTxt, sp.x, by - 4);
      ctx.fillText(labelTxt, sp.x, by - 4);
    }

    // 4. 特效：箭矢、斬擊、範圍光圈、浮動傷害字
    for (const p of engine.fx.projectiles) {
      const k = Math.min(1, p.t / p.dur);
      const x = p.x0 + (p.x1 - p.x0) * k;
      const y = p.y0 + (p.y1 - p.y0) * k;
      const sp = toScreen(x, y);
      const prev = toScreen(x - (p.x1 - p.x0) * 0.08, y - (p.y1 - p.y0) * 0.08);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(sp.x, sp.y);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.heavy ? 3.2 : 2;
      ctx.stroke();
    }

    for (const s of engine.fx.slashes) {
      const sp = toScreen(s.x, s.y);
      ctx.save();
      ctx.globalAlpha = s.life / s.maxLife;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 18, -0.8, 1.3);
      ctx.stroke();
      ctx.restore();
    }

    for (const r of engine.fx.rings) {
      const sp = toScreen(r.x, r.y);
      const scale = usableW / BATTLE_W;
      ctx.save();
      ctx.globalAlpha = (r.life / r.maxLife) * 0.7;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, r.r * scale, r.r * scale * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const t of engine.fx.texts) {
      const sp = toScreen(t.x, t.y);
      const rise = (1 - t.life / t.maxLife) * 22;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.font = t.big ? 'bold 15px sans-serif' : 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(t.text, sp.x, sp.y - rise);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, sp.x, sp.y - rise);
      ctx.restore();
    }

    if (engine.prepFreezeTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, engine.prepFreezeTimer * 2.2);
      ctx.fillStyle = 'rgba(20, 14, 9, 0.72)';
      ctx.strokeStyle = '#d4a853';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(W / 2 - 74, H * 0.16, 148, 30, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 14px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('列陣完畢・全軍出擊', W / 2, H * 0.16 + 15);
      ctx.restore();
    }
  }

  function drawBanner(ctx, x, y, color, height, phase) {
    const wave = Math.sin(phase * 5.2) * 2.2;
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
    ctx.quadraticCurveTo(x + 6, y - height + 2 + wave, x + 11, y - height + 4 + wave * 0.6);
    ctx.lineTo(x + 8, y - height + 9 + wave * 0.4);
    ctx.lineTo(x, y - height + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFort(ctx, sp, fort, color, label, fortImg, isLeft, time) {
    ctx.save();

    // 貼地多層柔邊水墨陰影與土台融合（無生硬漂浮外框）
    const baseY = sp.y + 22;
    const outerShadow = ctx.createRadialGradient(sp.x, baseY, 10, sp.x, baseY, 58);
    outerShadow.addColorStop(0, 'rgba(18, 12, 7, 0.62)');
    outerShadow.addColorStop(0.55, 'rgba(28, 20, 12, 0.34)');
    outerShadow.addColorStop(1, 'rgba(28, 20, 12, 0)');
    ctx.fillStyle = outerShadow;
    ctx.beginPath();
    ctx.ellipse(sp.x, baseY, 58, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // 繪製放大且重心貼地的 2.5D 古建築透明素材
    const sz = 108;
    if (fortImg && fortImg.complete && fortImg.naturalWidth > 0) {
      if (fort.hitFlash > 0) {
        ctx.filter = 'brightness(1.8)';
      }
      ctx.drawImage(fortImg, sp.x - sz / 2, baseY + 14 - sz, sz, sz);
      ctx.filter = 'none';
    } else {
      ctx.fillStyle = fort.hitFlash > 0 ? '#ffffff' : '#57483a';
      ctx.fillRect(sp.x - 24, sp.y - 18, 48, 36);
    }

    // 營門側插立陣營軍旗標示歸屬
    drawBanner(ctx, sp.x + (isLeft ? 34 : -34), baseY + 4, color, 34, time);

    // 精緻鎏金主堡銘牌與血條
    const bw = 68;
    const barY = baseY - sz + 8;
    ctx.fillStyle = 'rgba(20, 12, 8, 0.88)';
    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(sp.x - bw / 2 - 2, barY - 1, bw + 4, 10, 4);
    ctx.fill();
    ctx.stroke();

    const ratio = Math.max(0, Math.min(1, fort.hp / fort.maxHp));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(sp.x - bw / 2, barY + 1, bw * ratio, 6, 2);
    ctx.fill();

    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 10px -apple-system, "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = 2.4;
    const title = `${label} ${Math.max(0, Math.round(fort.hp))}`;
    ctx.strokeText(title, sp.x, barY - 5);
    ctx.fillText(title, sp.x, barY - 5);
    ctx.restore();
  }

  function drawGuardSprite(ctx, x, y, unitType, factionColor, facingRight, time, idx, hitFlash) {
    const isCav = unitType === 'cavalry' || unitType === 'tiger_cavalry';
    const drawSz = isCav ? 42 : 34;
    const bob = Math.sin(time * (isCav ? 10 : 7) + idx * 1.35) * (isCav ? 2.0 : 1.3);

    ctx.save();
    // 貼地柔影＋細微陣營腳環
    ctx.beginPath();
    ctx.ellipse(x, y + 6, isCav ? 11 : 8, isCav ? 4.5 : 3.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(12, 8, 5, 0.42)';
    ctx.fill();
    ctx.strokeStyle = factionColor;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.globalAlpha = 1;

    const spr = getUnitSprite(unitType);
    if (spr) {
      ctx.translate(x, y + 6 + bob);
      if (!facingRight) ctx.scale(-1, 1);
      if (hitFlash) ctx.filter = 'brightness(1.75)';
      ctx.drawImage(spr, -drawSz / 2, -drawSz + 2, drawSz, drawSz);
      ctx.filter = 'none';
    } else {
      ctx.fillStyle = factionColor;
      ctx.beginPath();
      ctx.arc(x, y - 2 + bob, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return { render };
}

/**
 * 2.5D 斜俯視角戰場 Canvas 渲染器（Thronefall 極簡披風小人＋三大特殊兵種外觀升級）
 * 邏輯平面 1000 × 600 以斜向 2.5D 透視投影至任意直屏／16:9 視窗
 */
import { FACTIONS, GENERALS, UNIT_TYPES } from '../config/data.js';
import { BATTLE_W, BATTLE_H } from '../engine/battleEngine.js';

export function createBattleRenderer(canvas) {
  const avatarCache = new Map();
  let bgImg = null;
  if (typeof Image !== 'undefined') {
    bgImg = new Image();
    bgImg.src = './assets/battle-bg.webp';
  }

  function getAvatar(generalId) {
    const g = GENERALS[generalId];
    if (!g || !g.avatarImg) return null;
    if (!avatarCache.has(generalId)) {
      const img = new Image();
      img.src = g.avatarImg;
      avatarCache.set(generalId, img);
    }
    const im = avatarCache.get(generalId);
    return im.complete && im.naturalWidth > 0 ? im : null;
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

    // 將邏輯座標 (0..1000, 0..600) 映射為微斜俯視角（左下往右上推進感）
    const padX = W * 0.06;
    const padY = H * 0.14;
    const usableW = W - padX * 2;
    const usableH = H - padY * 2;

    const toScreen = (lx, ly) => {
      const nx = lx / BATTLE_W; // 0..1
      const ny = ly / BATTLE_H; // 0..1
      // 左下到右上微微傾斜 14% 高度，創造 2.5D 攻城推進感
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
      ctx.fillStyle = 'rgba(20, 14, 9, 0.22)';
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#443d2e');
      grad.addColorStop(0.5, '#5b523d');
      grad.addColorStop(1, '#3b3426');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // 戰場斜向棋盤地紋
    ctx.strokeStyle = 'rgba(244,231,203,0.07)';
    ctx.lineWidth = 1;
    for (let gx = 100; gx <= 900; gx += 100) {
      const p1 = toScreen(gx, 20);
      const p2 = toScreen(gx, 580);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    for (let gy = 100; gy <= 500; gy += 100) {
      const p1 = toScreen(40, gy);
      const p2 = toScreen(960, gy);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }

    // 陣營色
    const playerCol = (FACTIONS[engine.playerFaction] || FACTIONS.wei).color;
    const enemyCol = (FACTIONS[engine.enemyFaction] || FACTIONS.neutral).color;
    const attCol = engine.isPlayerAttacker ? playerCol : enemyCol;
    const defCol = engine.isPlayerAttacker ? enemyCol : playerCol;

    // 2. 繪製雙方主堡
    drawFort(ctx, toScreen(engine.forts.attacker.x, engine.forts.attacker.y), engine.forts.attacker, attCol, engine.isPlayerAttacker ? '我方主堡' : '敵方主堡');
    drawFort(ctx, toScreen(engine.forts.defender.x, engine.forts.defender.y), engine.forts.defender, defCol, engine.isPlayerAttacker ? '敵方主堡' : '我方主堡');

    // 3. 依 Y 軸深度排序繪製所有存活單位＋護衛小兵
    const sorted = [...engine.units].filter((u) => u.alive).sort((a, b) => a.y - b.y);
    for (const u of sorted) {
      const sp = toScreen(u.x, u.y);
      const col = u.isPlayer ? playerCol : enemyCol;

      // 虎豹騎衝鋒赤金殘影
      if (u.unitType === 'tiger_cavalry' && u.chargeTrail.length > 0) {
        for (const tr of u.chargeTrail) {
          const tp = toScreen(tr.x, tr.y);
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, 12, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(251,113,133,${tr.life * 1.4})`;
          ctx.fill();
        }
      }

      // 護衛小兵方陣（隨 HP 比例逐隻退場）
      const aliveGuards = Math.max(0, Math.ceil((u.hp / u.maxHp) * u.maxGuards));
      const guardOffsets = [
        [-22, -10], [22, -10], [-26, 6], [26, 6],
        [-14, 16], [14, 16], [-14, -18], [14, -18],
      ];
      for (let i = 0; i < aliveGuards; i++) {
        const [ox, oy] = guardOffsets[i % guardOffsets.length];
        drawGuard(ctx, sp.x + ox, sp.y + oy, u.unitType, col);
      }

      // 女將本體陰影與光環
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y + 12, 16, 7, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fill();

      // 護盾光環 / 虎衛金藍格擋波紋
      if (u.buffs.shield > 0) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y - 4, 21, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56,189,248,0.85)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      if (u.blockRipple > 0) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y - 4, 22 + (0.26 - u.blockRipple) * 35, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(96,165,250,${u.blockRipple * 3.5})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // 女將圓形頭像徽章
      const R = 16;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - 4, R, 0, Math.PI * 2);
      ctx.fillStyle = u.hitFlash > 0 ? '#ffffff' : col;
      ctx.fill();
      ctx.clip();
      const av = getAvatar(u.generalId);
      if (av) {
        ctx.drawImage(av, sp.x - R, sp.y - 4 - R, R * 2, R * 2);
      } else {
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(u.name[0], sp.x, sp.y - 4);
      }
      ctx.restore();

      // 鎏金外框
      ctx.beginPath();
      ctx.arc(sp.x, sp.y - 4, R, 0, Math.PI * 2);
      ctx.strokeStyle = u.isSpecial ? '#fde047' : col;
      ctx.lineWidth = u.isSpecial ? 3 : 2.2;
      ctx.stroke();

      // 血條與名字
      const bw = 42;
      const bx = sp.x - bw / 2;
      const by = sp.y - 28;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
      ctx.fillStyle = u.isPlayer ? '#4ade80' : '#f87171';
      ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 5);

      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      const utIcon = UNIT_TYPES[u.unitType]?.icon || '';
      ctx.fillText(`${utIcon}${u.name}`, sp.x, by - 4);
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
  }

  function drawFort(ctx, sp, fort, color, label) {
    // 偽立體中式箭樓主堡
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + 18, 28, 12, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fill();

    ctx.fillStyle = fort.hitFlash > 0 ? '#ffffff' : '#57483a';
    ctx.fillRect(sp.x - 20, sp.y - 16, 40, 32);
    ctx.strokeStyle = '#d4a853';
    ctx.lineWidth = 2;
    ctx.strokeRect(sp.x - 20, sp.y - 16, 40, 32);

    // 城樓屋頂
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y - 34);
    ctx.lineTo(sp.x + 26, sp.y - 14);
    ctx.lineTo(sp.x - 26, sp.y - 14);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 主堡血條
    const bw = 56;
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillRect(sp.x - bw / 2 - 1, sp.y - 46, bw + 2, 9);
    ctx.fillStyle = color;
    ctx.fillRect(sp.x - bw / 2, sp.y - 45, bw * Math.max(0, fort.hp / fort.maxHp), 7);

    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${label} ${Math.max(0, Math.round(fort.hp))}`, sp.x, sp.y - 50);
  }

  function drawGuard(ctx, x, y, unitType, factionColor) {
    // 落地陰影
    ctx.beginPath();
    ctx.ellipse(x, y + 5, 5, 2.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();

    // 披風幾何小人身體
    ctx.beginPath();
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x + 5, y + 4);
    ctx.lineTo(x - 5, y + 4);
    ctx.closePath();
    ctx.fillStyle = unitType === 'tiger_guard' ? '#1e293b' : (unitType === 'tiger_cavalry' ? '#7f1d1d' : factionColor);
    ctx.fill();

    // 頭部
    ctx.beginPath();
    ctx.arc(x, y - 7, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#fde68a';
    ctx.fill();

    // 特殊兵種專屬外觀（v1.5 10.4）
    if (unitType === 'tiger_guard') {
      // 鎏金大塔盾
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.fillRect(x + 2, y - 6, 4.5, 9);
      ctx.strokeRect(x + 2, y - 6, 4.5, 9);
    } else if (unitType === 'tiger_cavalry') {
      // 具裝鐵甲戰馬輪廓＋赤纓
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x - 6, y + 1, 12, 4);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x - 1, y - 11, 2, 4);
    } else if (unitType === 'brocade_crossbow') {
      // 猩紅長羽冠＋金邊連弩
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x - 4, y - 13); ctx.stroke();
      ctx.strokeStyle = '#fde047';
      ctx.beginPath(); ctx.moveTo(x + 3, y - 4); ctx.lineTo(x + 7, y - 2); ctx.stroke();
    }
  }

  return { render };
}

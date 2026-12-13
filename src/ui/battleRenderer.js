/**
 * 《墨甲三國》v3.1 橫屏 16:9 史詩戰場渲染器
 * - 精準接地：所有建築與底部對齊士兵皆採緊貼腳底的深色接觸陰影（Contact Shadow），徹底根治浮空感
 * - 5 項史詩升級：遠景烽火狼煙＋腳下揚塵、寬陣與長桿戰旗、40 上限地面戰痕殘留、主城三階段燃燒戰損、大絕 0.6s 壓暗聚光＋半屏特效
 * - 純視覺無雙擊飛雜兵翻滾爆墨煙演出
 */
import { FACTIONS, GENERALS, UNIT_TYPES, getGeneralMeta } from '../config/data.js';
import { BATTLE_W, BATTLE_H } from '../engine/battleEngine.js';

const imgCache = new Map();
function loadImg(src) {
  if (!src) return null;
  if (!imgCache.has(src)) {
    const img = new Image();
    img.src = src;
    imgCache.set(src, img);
  }
  const img = imgCache.get(src);
  return (img && img.complete && img.naturalWidth > 0) ? img : null;
}

const SEASON_WASH = [
  'rgba(255, 210, 175, 0.08)', // 春暖
  'rgba(255, 240, 190, 0.05)', // 夏明
  'rgba(234, 110, 45, 0.13)',  // 秋殘陽
  'rgba(120, 175, 235, 0.14)', // 冬冷霧
];

export function createBattleRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const weatherParticles = Array.from({ length: 34 }, () => ({
    x: Math.random(), y: Math.random(),
    s: 1.5 + Math.random() * 2.5,
    vx: -0.02 - Math.random() * 0.03,
    vy: 0.04 + Math.random() * 0.07,
    phase: Math.random() * Math.PI * 2,
  }));

  function render(engine) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth || 840;
    const H = canvas.clientHeight || 472;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // 螢幕震動
    if (engine.screenShake > 0) {
      const mag = engine.screenShake * 11;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    const t = engine.elapsed || 0;
    const padX = W * 0.02;
    const usableW = W - padX * 2;
    const usableH = H;
    const toScreen = (bx, by) => ({
      x: padX + (bx / BATTLE_W) * usableW,
      y: (by / BATTLE_H) * usableH,
    });
    const sc = Math.min(usableW / BATTLE_W, usableH / BATTLE_H);

    // 1. 16:9 橫屏戰場底圖
    const bg = loadImg('./assets/battle-bg.webp');
    if (bg) {
      const scale = Math.max(W / bg.naturalWidth, H / bg.naturalHeight);
      const dw = bg.naturalWidth * scale;
      const dh = bg.naturalHeight * scale;
      ctx.drawImage(bg, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      ctx.fillStyle = '#5c4732';
      ctx.fillRect(0, 0, W, H);
    }

    // 季節大氣色調濾鏡
    ctx.fillStyle = SEASON_WASH[engine.seasonIdx || 0];
    ctx.fillRect(0, 0, W, H);

    // 2. 遠景烽火狼煙（敵城後方飄升）
    drawWarSmoke(ctx, toScreen(engine.forts.defender.x + 18, engine.forts.defender.y - 68), t);

    // 3. 地面戰痕殘留層（插地箭矢、焦黑火痕、斷裂兵器，上限 40）
    for (const d of (engine.fx.decals || [])) {
      const sp = toScreen(d.x, d.y);
      const alpha = Math.min(0.75, (d.life / d.maxLife) * 1.1);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (d.kind === 'scorch') {
        const rg = ctx.createRadialGradient(sp.x, sp.y, 2, sp.x, sp.y, d.r * sc);
        rg.addColorStop(0, 'rgba(15, 10, 6, 0.72)');
        rg.addColorStop(1, 'rgba(15, 10, 6, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, d.r * sc, d.r * sc * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.kind === 'arrow') {
        ctx.strokeStyle = '#292524';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - (d.dir || 1) * 9, sp.y - 10);
        ctx.stroke();
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(sp.x - (d.dir || 1) * 10, sp.y - 12, 3, 2);
      } else if (d.kind === 'weapon') {
        ctx.strokeStyle = '#57534e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sp.x - 6, sp.y);
        ctx.lineTo(sp.x + 7, sp.y - 3);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. 貼地揚塵煙霧（讓大軍與土地真正融在一起）
    for (const d of (engine.fx.dust || [])) {
      const sp = toScreen(d.x, d.y);
      const a = Math.max(0, (d.life / d.maxLife) * 0.36);
      ctx.fillStyle = `rgba(196, 168, 130, ${a})`;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, d.r * sc * 1.25, d.r * sc * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. 大絕施放 0.6s 全戰場壓暗聚光
    if (engine.ultSpotlightTimer > 0) {
      const dim = Math.min(0.48, engine.ultSpotlightTimer * 0.85);
      ctx.fillStyle = `rgba(8, 5, 3, ${dim})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 6. Y 軸深度排序繪製（我方大營、敵方主堡、所有寬陣小兵與領軍武將）
    const pCol = FACTIONS[engine.playerFaction]?.color || '#3b82f6';
    const eCol = FACTIONS[engine.enemyFaction]?.color || '#ef4444';
    const attCol = engine.isPlayerAttacker ? pCol : eCol;
    const defCol = engine.isPlayerAttacker ? eCol : pCol;

    const queue = [];
    queue.push({
      y: engine.forts.attacker.y,
      fn: () => drawFort(ctx, toScreen(engine.forts.attacker.x, engine.forts.attacker.y), engine.forts.attacker, attCol, engine.isPlayerAttacker ? '我方大營' : '敵方大營', loadImg('./assets/buildings/barracks.webp'), true, t, sc),
    });
    queue.push({
      y: engine.forts.defender.y,
      fn: () => drawFort(ctx, toScreen(engine.forts.defender.x, engine.forts.defender.y), engine.forts.defender, defCol, engine.cityName, loadImg('./assets/buildings/hall.webp'), false, t, sc),
    });

    for (const u of engine.units) {
      if (!u.alive) continue;
      const col = u.isPlayer ? pCol : eCol;
      for (const s of u.soldiers) {
        if (!s.alive) continue;
        queue.push({
          y: s.y,
          fn: () => drawSoldier(ctx, toScreen(s.x, s.y), u, s, col, t, sc),
        });
      }
      queue.push({
        y: u.y + 1,
        fn: () => drawLeader(ctx, toScreen(u.x, u.y), u, col, t, sc),
      });
    }

    queue.sort((a, b) => a.y - b.y);
    for (const item of queue) item.fn();

    // 7. 純視覺無雙擊飛雜兵（翻滾飛出＋爆成墨煙）
    for (const k of (engine.fx.knockbacks || [])) {
      const sp = toScreen(k.x, k.y);
      const a = Math.max(0, k.life / k.maxLife);
      ctx.save();
      ctx.translate(sp.x, sp.y - k.z * sc);
      ctx.rotate(k.rot);
      ctx.globalAlpha = a * 0.92;
      // 墨煙拖尾
      ctx.fillStyle = 'rgba(18, 16, 14, 0.55)';
      ctx.beginPath();
      ctx.arc(-6, 0, 9 * sc, 0, Math.PI * 2);
      ctx.fill();
      // 飛出小兵剪影
      ctx.fillStyle = k.color || '#1c1917';
      ctx.fillRect(-5 * sc, -9 * sc, 10 * sc, 16 * sc);
      ctx.fillStyle = '#e7e5e4';
      ctx.beginPath();
      ctx.arc(0, -11 * sc, 4 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. 半屏招牌大絕特效
    for (const bm of (engine.fx.ultBeams || [])) {
      const sp = toScreen(bm.x, bm.y);
      const p = 1 - bm.life / bm.maxLife;
      const a = Math.max(0, bm.life / bm.maxLife);
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      const grad = ctx.createLinearGradient(sp.x, sp.y, sp.x + bm.dir * W * 0.55, sp.y);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.25, bm.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      const bh = (64 + p * 86) * sc;
      ctx.fillRect(bm.dir > 0 ? sp.x : sp.x - W * 0.55, sp.y - bh / 2, W * 0.55, bh);
      ctx.restore();
    }

    // 9. 拋物線箭矢、白芯月牙刀氣、衝擊光環、重力碎石火花
    for (const p of engine.fx.projectiles) {
      const sp = toScreen(p.x, p.y);
      const dx = p.tx - p.startX;
      const dy = p.ty - p.startY;
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(ang);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.big ? 3.2 : (p.fortArrow ? 2.4 : 1.8);
      ctx.beginPath();
      ctx.moveTo(-14, 0);
      ctx.lineTo(6, 0);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(6, 0, p.big ? 3 : 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const sl of engine.fx.slashes) {
      const sp = toScreen(sl.x, sl.y);
      const a = sl.life / sl.maxLife;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sl.angle);
      ctx.globalAlpha = a;
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 6 * a;
      ctx.beginPath();
      ctx.arc(0, 0, sl.r * sc, -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * a;
      ctx.beginPath();
      ctx.arc(0, 0, sl.r * sc, -0.8, 0.8);
      ctx.stroke();
      ctx.restore();
    }

    for (const r of engine.fx.rings) {
      const sp = toScreen(r.x, r.y);
      const prog = 1 - r.life / r.maxLife;
      const rad = r.r * (0.4 + prog * 0.65) * sc;
      ctx.save();
      ctx.globalAlpha = (r.life / r.maxLife) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rad, rad * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const pt of engine.fx.particles) {
      const sp = toScreen(pt.x, pt.y);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (pt.life / pt.maxLife) * 1.4);
      ctx.fillStyle = pt.color;
      ctx.fillRect(sp.x - pt.size / 2, sp.y - pt.z * sc - pt.size / 2, pt.size, pt.size);
      ctx.restore();
    }

    // 10. 飄浮傷害與技能文字
    for (const tx of engine.fx.texts) {
      const sp = toScreen(tx.x, tx.y);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (tx.life / tx.maxLife) * 1.5);
      ctx.font = tx.big ? '900 14px -apple-system, "Noto Sans TC", sans-serif' : '800 11px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText(tx.text, sp.x, sp.y);
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.text, sp.x, sp.y);
      ctx.restore();
    }

    // 11. 四季天氣粒子＋電影暗角
    drawSeasonWeather(ctx, W, H, engine.seasonIdx || 0, weatherParticles, t);
    const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.max(W, H) * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(10, 7, 4, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // 12. 頂部主動技持續效果狀態橫幅（3.2s）
    if (engine.activeUltBanner) {
      const b = engine.activeUltBanner;
      const bw = Math.min(W * 0.62, 420);
      const bx = (W - bw) / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(20, 12, 7, 0.90)';
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(bx, 12, bw, 42, 8);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.font = '800 12px -apple-system, "Noto Sans TC", sans-serif';
      ctx.fillText(`${b.title} 發動！`, W / 2, 29);
      ctx.fillStyle = '#f5f5f4';
      ctx.font = '600 10.5px -apple-system, "Noto Sans TC", sans-serif';
      ctx.fillText(b.desc, W / 2, 45);
      ctx.restore();
    }

    ctx.restore();
  }

  return { render };
}

function drawWarSmoke(ctx, sp, t) {
  for (let i = 0; i < 6; i++) {
    const p = ((t * 0.18 + i * 0.17) % 1);
    const x = sp.x + Math.sin(t * 0.9 + i) * 14 - p * 36;
    const y = sp.y - p * 90;
    const r = 14 + p * 28;
    ctx.fillStyle = `rgba(28, 22, 18, ${(1 - p) * 0.24})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBanner(ctx, x, y, color, h, t) {
  ctx.save();
  ctx.strokeStyle = '#3b2412';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h);
  ctx.stroke();

  const wave = Math.sin(t * 8 + x * 0.1) * 4;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - h + 2);
  ctx.quadraticCurveTo(x + 11, y - h + 5 + wave * 0.5, x + 22, y - h + 4 + wave);
  ctx.lineTo(x + 17, y - h + 13 + wave * 0.7);
  ctx.lineTo(x, y - h + 15);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();
}

function drawSoldier(ctx, sp, u, s, col, t, sc) {
  const drawSz = Math.round((u.isSpecial ? 40 : 34) * Math.max(0.75, sc * 1.15));
  const bob = Math.abs(Math.sin(t * 10 + s.seed)) * 1.6;
  const x = sp.x;
  const y = sp.y;

  // 緊貼腳底的深色接觸陰影（Contact Shadow，消除浮空感）
  ctx.fillStyle = 'rgba(12, 8, 5, 0.56)';
  ctx.beginPath();
  ctx.ellipse(x - 1, y, drawSz * 0.26, drawSz * 0.10, 0, 0, Math.PI * 2);
  ctx.fill();

  const spr = loadImg(UNIT_TYPES[u.unitType]?.spriteImg);
  if (spr) {
    ctx.save();
    ctx.translate(x, y + 1 - bob);
    if (!u.facingRight) ctx.scale(-1, 1);
    if (s.hitFlash > 0) ctx.filter = 'brightness(2.0)';
    ctx.drawImage(spr, -drawSz / 2, -drawSz, drawSz, drawSz);
    ctx.restore();
  }
}

function drawLeader(ctx, sp, u, col, t, sc) {
  const shakeX = u.shakeT > 0 ? Math.sin(t * 95 + u.seed) * 3.5 : 0;
  const lungeX = u.lungeT > 0 ? u.lungeDx * (u.lungeT / 0.14) : 0;
  const lungeY = u.lungeT > 0 ? u.lungeDy * (u.lungeT / 0.14) : 0;
  const x = sp.x + shakeX + lungeX;
  const y = sp.y + lungeY;
  const drawSz = Math.round((u.isNpc ? 46 : 54) * Math.max(0.78, sc * 1.15));
  const bob = Math.abs(Math.sin(t * 9 + u.seed)) * 2.0;

  ctx.save();
  // 緊貼腳底的深色接觸陰影
  ctx.fillStyle = 'rgba(10, 7, 4, 0.62)';
  ctx.beginPath();
  ctx.ellipse(x - 2, y, drawSz * 0.30, drawSz * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // 貼地主將鎏金雙環（緊貼 y，不浮空）
  ctx.beginPath();
  ctx.ellipse(x, y, drawSz * 0.33, drawSz * 0.13, 0, 0, Math.PI * 2);
  ctx.strokeStyle = u.isNpc ? '#cbd5e1' : '#fde047';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  if (u.buffs.atkTimer > 0 || u.buffs.spdTimer > 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, drawSz * 0.42, drawSz * 0.17, 0, 0, Math.PI * 2);
    ctx.strokeStyle = u.buffs.lifestealTimer > 0 ? '#ef4444' : '#fbbf24';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (u.buffs.shield > 0 || u.blockRipple > 0) {
    ctx.beginPath();
    ctx.arc(x, y - drawSz * 0.42, drawSz * 0.44, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // 主將飄逸陣營披風＋長桿軍旗
  const dir = u.facingRight ? 1 : -1;
  const flap = Math.sin(t * 9 + u.seed) * 4;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x - dir * 5, y - drawSz * 0.60 - bob);
  ctx.quadraticCurveTo(x - dir * 18, y - drawSz * 0.32 - bob + flap * 0.4, x - dir * 24, y - 4 - bob + flap);
  ctx.lineTo(x - dir * 8, y - 2 - bob);
  ctx.closePath();
  ctx.fill();
  drawBanner(ctx, x - dir * 16, y, col, u.isNpc ? 30 : 44, t + u.seed);

  // 繪製底部齊平的 2.5D 主將兵種精靈
  const spr = loadImg(UNIT_TYPES[u.unitType]?.spriteImg);
  if (spr) {
    ctx.save();
    ctx.translate(x, y + 1 - bob);
    if (!u.facingRight) ctx.scale(-1, 1);
    if (u.hitFlash > 0) ctx.filter = 'brightness(2.1)';
    ctx.drawImage(spr, -drawSz / 2, -drawSz, drawSz, drawSz);
    ctx.restore();
  }

  // 領軍名牌＋袖珍頭像＋血條
  const bw = 50;
  const bx = x - bw / 2;
  const by = y - drawSz - 6;
  ctx.fillStyle = 'rgba(14, 10, 7, 0.88)';
  ctx.fillRect(bx - 1, by - 1, bw + 2, 6);
  ctx.fillStyle = u.isPlayer ? '#4ade80' : '#f87171';
  ctx.fillRect(bx, by, bw * Math.max(0, u.hp / u.maxHp), 4);

  const av = loadImg(getGeneralMeta(u.generalId)?.avatarImg);
  const avR = 9;
  if (av) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx - avR - 2, by - 5, avR, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(av, bx - avR * 2 - 2, by - 5 - avR, avR * 2, avR * 2);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(bx - avR - 2, by - 5, avR, 0, Math.PI * 2);
    ctx.strokeStyle = u.isNpc ? '#cbd5e1' : '#fde047';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 10.5px -apple-system, "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = 'rgba(0,0,0,0.9)';
  ctx.lineWidth = 2.6;
  const badge = UNIT_TYPES[u.unitType]?.badge ? `[${UNIT_TYPES[u.unitType].badge}]` : '';
  const lvTag = !u.isNpc && u.level > 1 ? `Lv${u.level}` : '';
  ctx.strokeText(`${badge}${u.name}${lvTag}`, x + (av ? 5 : 0), by - 4);
  ctx.fillText(`${badge}${u.name}${lvTag}`, x + (av ? 5 : 0), by - 4);
  ctx.restore();
}

function drawFort(ctx, sp, fort, color, label, fortImg, isLeft, t, sc) {
  ctx.save();
  const shakeX = fort.shakeT > 0 ? (Math.random() - 0.5) * 6 : 0;
  const x = sp.x + shakeX;
  const baseY = sp.y + 18;
  const sz = Math.round(132 * Math.max(0.75, sc * 1.15));

  // 緊貼建築菱形地基的深色接觸陰影（不偏移漂浮）
  ctx.fillStyle = 'rgba(18, 12, 7, 0.55)';
  ctx.beginPath();
  ctx.ellipse(x, baseY - 6, sz * 0.44, sz * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(10, 6, 3, 0.35)';
  ctx.beginPath();
  ctx.ellipse(x, baseY - 4, sz * 0.50, sz * 0.20, 0, 0, Math.PI * 2);
  ctx.fill();

  if (fortImg) {
    if (fort.hitFlash > 0) ctx.filter = 'brightness(1.85)';
    ctx.drawImage(fortImg, x - sz / 2, baseY - sz + 4, sz, sz);
    ctx.filter = 'none';
  }

  // 三階段城防戰損視覺（<60% 冒煙裂痕、<25% 熊熊烈火）
  const ratio = Math.max(0, Math.min(1, fort.hp / Math.max(1, fort.maxHp)));
  if (ratio < 0.60) {
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.7 + i * 0.25) % 1;
      ctx.fillStyle = `rgba(30, 24, 20, ${(1 - p) * 0.55})`;
      ctx.beginPath();
      ctx.arc(x - 16 + i * 11, baseY - sz * 0.45 - p * 42, 7 + p * 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (ratio < 0.25) {
    for (let i = 0; i < 5; i++) {
      const flicker = Math.sin(t * 16 + i * 2) * 5;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(249, 115, 22, 0.85)' : 'rgba(250, 204, 21, 0.85)';
      ctx.beginPath();
      ctx.arc(x - 22 + i * 11, baseY - sz * 0.38 + flicker * 0.4, 7 + Math.abs(flicker) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 主城帥旗
  drawBanner(ctx, x + (isLeft ? sz * 0.34 : -sz * 0.34), baseY - 12, color, 46, t);

  // 主堡血條
  const bw = 82;
  const barY = baseY - sz - 6;
  ctx.fillStyle = 'rgba(20, 12, 8, 0.9)';
  ctx.strokeStyle = '#d4a853';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(x - bw / 2 - 2, barY - 1, bw + 4, 10, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x - bw / 2, barY + 1, bw * ratio, 6, 2);
  ctx.fill();

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 11px -apple-system, "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = 'rgba(0,0,0,0.9)';
  ctx.lineWidth = 2.8;
  ctx.strokeText(`${label} ${Math.round(fort.hp)}`, x, barY - 5);
  ctx.fillText(`${label} ${Math.round(fort.hp)}`, x, barY - 5);
  ctx.restore();
}

function drawSeasonWeather(ctx, W, H, seasonIdx, list, t) {
  ctx.save();
  for (const p of list) {
    const x = ((p.x + t * p.vx + 10) % 1) * W;
    const y = ((p.y + t * p.vy + 10) % 1) * H;
    if (seasonIdx === 3) {
      ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
      ctx.beginPath();
      ctx.arc(x, y, p.s, 0, Math.PI * 2);
      ctx.fill();
    } else if (seasonIdx === 2) {
      ctx.fillStyle = 'rgba(234, 88, 12, 0.72)';
      ctx.beginPath();
      ctx.ellipse(x, y, p.s * 1.5, p.s * 0.7, t + p.phase, 0, Math.PI * 2);
      ctx.fill();
    } else if (seasonIdx === 0) {
      ctx.fillStyle = 'rgba(251, 207, 232, 0.65)';
      ctx.beginPath();
      ctx.ellipse(x, y, p.s * 1.2, p.s * 0.7, t + p.phase, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(254, 243, 199, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y, p.s * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

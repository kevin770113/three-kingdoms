/**
 * 《墨甲三國》v3.9.0 橫屏 16:9 史詩水墨戰場渲染器
 * - 3D 建築底座對等：攻方大營改採 camp_player_albedo.webp、守方主城改採 main_hall_1_albedo.webp，移除廉價深色橢圓陰影，改用輪廓羽化接觸 AO＋接地塵土
 * - 礦物陣營披風與肩甲：小兵與主將均披覆低飽和礦物陣營色（花青玄金／暗朱砂赭赤／石綠玄金），混戰一秒辨識敵我
 * - 水墨筆觸戰鬥特效：飛濺墨滴＋朱砂火星（取代灰方塊）、箭矢墨煙拖尾、地面墨暈焦痕、大絕 120ms 水墨反白頓幀
 * - 錯層防重疊戰鬥文字：依 X 欄位分軌錯開 Y 高度＋濃墨外框，徹底消除傷害數字與技能名牌互疊
 */
import { FACTIONS, UNIT_TYPES, getGeneralMeta } from '../config/data.js';
import { BATTLE_W, BATTLE_H } from '../engine/battleEngine.js';
import { t, tData, getLang } from '../config/i18n.js';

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
  'rgba(244, 212, 178, 0.08)', // 春暖
  'rgba(248, 236, 194, 0.05)', // 夏明
  'rgba(224, 114, 52, 0.13)',  // 秋殘陽
  'rgba(126, 168, 214, 0.14)', // 冬冷霧
];

const MINERAL_FACTION_PALETTE = {
  wei:     { cape: '#274469', trim: '#d8b464', banner: '#2c4f7c' }, // 花青玄金
  shu:     { cape: '#26593b', trim: '#d6ae5e', banner: '#2d6a46' }, // 石綠玄金
  wu:      { cape: '#9e2a2b', trim: '#dfb668', banner: '#a83232' }, // 暗朱砂鎏金
  neutral: { cape: '#6b5344', trim: '#c7a46b', banner: '#7a5f4d' }, // 赭石古銅
};

function getMineralFaction(factionId, isPlayer, fallbackCol) {
  if (MINERAL_FACTION_PALETTE[factionId]) return MINERAL_FACTION_PALETTE[factionId];
  if (isPlayer) return { cape: '#274469', trim: '#d8b464', banner: fallbackCol || '#2c4f7c' };
  return { cape: '#8f2c27', trim: '#c9884a', banner: fallbackCol || '#9e2a2b' };
}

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

    const elapsed = engine.elapsed || 0;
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
    drawWarSmoke(ctx, toScreen(engine.forts.defender.x + 18, engine.forts.defender.y - 68), elapsed);

    // 3. 地面水墨戰痕殘留層（墨暈焦痕、插地箭矢、斷裂兵器，上限 40）
    for (const d of (engine.fx.decals || [])) {
      const sp = toScreen(d.x, d.y);
      const alpha = Math.min(0.76, (d.life / d.maxLife) * 1.15);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (d.kind === 'scorch') {
        // 多瓣有機水墨暈染焦痕
        const rx = d.r * sc * 1.12;
        const ry = d.r * sc * 0.46;
        const rg = ctx.createRadialGradient(sp.x, sp.y, 1.5, sp.x, sp.y, rx);
        rg.addColorStop(0, 'rgba(18, 16, 18, 0.72)');
        rg.addColorStop(0.55, 'rgba(32, 22, 16, 0.42)');
        rg.addColorStop(1, 'rgba(24, 18, 14, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.ellipse(sp.x, sp.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        // 外緣墨點飛濺
        ctx.fillStyle = 'rgba(22, 18, 20, 0.48)';
        for (let i = 0; i < 3; i++) {
          const ang = (d.x * 0.13 + i * 2.1);
          ctx.beginPath();
          ctx.ellipse(
            sp.x + Math.cos(ang) * rx * 0.72,
            sp.y + Math.sin(ang) * ry * 0.72,
            2.4 * sc,
            1.3 * sc,
            ang,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      } else if (d.kind === 'arrow') {
        ctx.strokeStyle = '#292420';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - (d.dir || 1) * 9, sp.y - 10);
        ctx.stroke();
        ctx.fillStyle = '#efe5cf';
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
      const a = Math.max(0, (d.life / d.maxLife) * 0.34);
      ctx.fillStyle = `rgba(196, 168, 130, ${a})`;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, d.r * sc * 1.25, d.r * sc * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. 大絕施放 0.6s 全戰場壓暗聚光
    if (engine.ultSpotlightTimer > 0) {
      const dim = Math.min(0.46, engine.ultSpotlightTimer * 0.82);
      ctx.fillStyle = `rgba(12, 10, 8, ${dim})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 6. Y 軸深度排序繪製（3D 我方大營、3D 敵方主城、所有寬陣小兵與領軍武將）
    const pCol = FACTIONS[engine.playerFaction]?.color || '#2c4f7c';
    const eCol = FACTIONS[engine.enemyFaction]?.color || '#9e2a2b';
    const pMineral = getMineralFaction(engine.playerFaction, true, pCol);
    const eMineral = getMineralFaction(engine.enemyFaction, false, eCol);
    const attMineral = engine.isPlayerAttacker ? pMineral : eMineral;
    const defMineral = engine.isPlayerAttacker ? eMineral : pMineral;

    // 3D 底座資產（優先 1.4.3 3D WebP，載入前平滑回退 2D）
    const camp3dImg = loadImg('./assets/buildings_3d/camp_player_albedo.webp') || loadImg('./assets/buildings/barracks.webp');
    const keep3dImg = loadImg('./assets/buildings_3d/main_hall_1_albedo.webp') || loadImg('./assets/buildings/hall.webp');

    const queue = [];
    queue.push({
      y: engine.forts.attacker.y,
      fn: () => drawFort(
        ctx,
        toScreen(engine.forts.attacker.x, engine.forts.attacker.y),
        engine.forts.attacker,
        attMineral,
        engine.isPlayerAttacker ? t('ourCamp') : t('enemyCamp'),
        camp3dImg,
        true,
        elapsed,
        sc
      ),
    });
    queue.push({
      y: engine.forts.defender.y,
      fn: () => drawFort(
        ctx,
        toScreen(engine.forts.defender.x, engine.forts.defender.y),
        engine.forts.defender,
        defMineral,
        engine.cityName,
        keep3dImg,
        false,
        elapsed,
        sc
      ),
    });

    for (const u of engine.units) {
      if (!u.alive) continue;
      const mineral = u.isPlayer ? pMineral : eMineral;
      for (const s of u.soldiers) {
        if (!s.alive) continue;
        queue.push({
          y: s.y,
          fn: () => drawSoldier(ctx, toScreen(s.x, s.y), u, s, mineral, elapsed, sc),
        });
      }
      queue.push({
        y: u.y + 1,
        fn: () => drawLeader(ctx, toScreen(u.x, u.y), u, mineral, elapsed, sc),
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
      ctx.fillStyle = 'rgba(20, 18, 22, 0.56)';
      ctx.beginPath();
      ctx.ellipse(-6, 0, 10 * sc, 6.5 * sc, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = k.color || '#1c1917';
      ctx.fillRect(-5 * sc, -9 * sc, 10 * sc, 16 * sc);
      ctx.fillStyle = '#e7e2d8';
      ctx.beginPath();
      ctx.arc(0, -11 * sc, 4 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. 半屏招牌大絕水墨刀氣
    for (const bm of (engine.fx.ultBeams || [])) {
      const sp = toScreen(bm.x, bm.y);
      const p = 1 - bm.life / bm.maxLife;
      const a = Math.max(0, bm.life / bm.maxLife);
      ctx.save();
      ctx.globalAlpha = a * 0.88;
      const grad = ctx.createLinearGradient(sp.x, sp.y, sp.x + bm.dir * W * 0.55, sp.y);
      grad.addColorStop(0, '#f4ece0');
      grad.addColorStop(0.24, bm.color);
      grad.addColorStop(0.75, 'rgba(22, 24, 30, 0.55)');
      grad.addColorStop(1, 'rgba(22, 24, 30, 0)');
      ctx.fillStyle = grad;
      const bh = (62 + p * 84) * sc;
      ctx.fillRect(bm.dir > 0 ? sp.x : sp.x - W * 0.55, sp.y - bh / 2, W * 0.55, bh);
      ctx.restore();
    }

    // 9. 拋物線箭矢（附水墨煙絲拖尾）、月牙刀氣、衝擊光環、飛濺墨滴與朱砂火星
    for (const p of engine.fx.projectiles) {
      const sp = toScreen(p.x, p.y);
      const dx = p.tx - p.startX;
      const dy = p.ty - p.startY;
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(ang);

      // 水墨煙絲拖尾
      const trailLen = p.big ? 30 : (p.fortArrow ? 24 : 18);
      const trailGrad = ctx.createLinearGradient(-trailLen, 0, 4, 0);
      trailGrad.addColorStop(0, 'rgba(26, 22, 20, 0)');
      trailGrad.addColorStop(0.65, 'rgba(32, 28, 28, 0.36)');
      trailGrad.addColorStop(1, p.color || '#c9973e');
      ctx.strokeStyle = trailGrad;
      ctx.lineWidth = p.big ? 4.2 : (p.fortArrow ? 2.8 : 2.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-trailLen, 0);
      ctx.lineTo(5, 0);
      ctx.stroke();

      // 箭簇金屬亮點
      ctx.fillStyle = '#f4ece0';
      ctx.beginPath();
      ctx.ellipse(6, 0, p.big ? 3.8 : 2.4, p.big ? 1.8 : 1.1, 0, 0, Math.PI * 2);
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
      // 外層墨邊刀弧
      ctx.strokeStyle = 'rgba(18, 20, 26, 0.72)';
      ctx.lineWidth = 8.5 * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, sl.r * sc, -1.0, 1.0);
      ctx.stroke();
      // 主色刀氣
      ctx.strokeStyle = sl.color;
      ctx.lineWidth = 5.2 * a;
      ctx.beginPath();
      ctx.arc(0, 0, sl.r * sc, -0.94, 0.94);
      ctx.stroke();
      // 宣紙亮鋒
      ctx.strokeStyle = '#f4ece0';
      ctx.lineWidth = 2.2 * a;
      ctx.beginPath();
      ctx.arc(0, 0, sl.r * sc, -0.78, 0.78);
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
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rad, rad * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 飛濺墨滴＋朱砂火星（徹底取代灰方塊 fillRect）
    for (const pt of engine.fx.particles) {
      const sp = toScreen(pt.x, pt.y);
      const py = sp.y - pt.z * sc;
      const a = Math.min(1, (pt.life / pt.maxLife) * 1.45);
      const vx = pt.vx || 0;
      const vy = (pt.vy || 0) - (pt.vz || 0) * 0.5;
      const ang = Math.atan2(vy, vx);
      const rad = Math.max(1.4, pt.size * 0.65);

      ctx.save();
      ctx.translate(sp.x, py);
      ctx.rotate(ang);
      ctx.globalAlpha = a;

      // 判定是否為灰白石塊／一般受擊 -> 改繪濃墨飛濺滴；暖色火花 -> 繪朱砂金星
      const isSpark = /ef44|f973|fbbf|fde0|d977|f59e|c92a|ff/i.test(pt.color || '');
      if (isSpark) {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad * 1.65, rad * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f6ecd6';
        ctx.beginPath();
        ctx.arc(rad * 0.4, 0, rad * 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 濃墨滴＋尾絲
        ctx.fillStyle = 'rgba(20, 22, 28, 0.88)';
        ctx.beginPath();
        ctx.ellipse(0, 0, rad * 1.55, rad * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(158, 42, 43, 0.36)';
        ctx.beginPath();
        ctx.arc(-rad * 0.65, 0, rad * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 10. 錯層防重疊飄浮傷害與技能文字（依 X 欄分軌錯開 Y 高度，避開武將名牌）
    const activeTexts = (engine.fx.texts || []).map((tx) => {
      const sp = toScreen(tx.x, tx.y);
      return { tx, x: sp.x, y: sp.y - 10 };
    });
    const laneBottomY = new Map();
    for (const item of activeTexts) {
      const colKey = Math.round(item.x / 56);
      const minGap = item.tx.big ? 20 : 14;
      let drawY = item.y;
      if (laneBottomY.has(colKey)) {
        const prevY = laneBottomY.get(colKey);
        if (Math.abs(drawY - prevY) < minGap) {
          drawY = prevY - minGap;
        }
      }
      drawY = Math.max(22, drawY);
      laneBottomY.set(colKey, drawY);

      const { tx } = item;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (tx.life / tx.maxLife) * 1.5);
      ctx.font = tx.big
        ? '900 13.5px "Noto Serif TC", "Songti TC", -apple-system, sans-serif'
        : '800 11px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(18, 14, 11, 0.94)';
      ctx.lineWidth = tx.big ? 3.8 : 3.2;
      ctx.strokeText(tx.text, item.x, drawY);
      ctx.fillStyle = tx.color || '#f4e8c8';
      ctx.fillText(tx.text, item.x, drawY);
      ctx.restore();
    }

    // 11. 大絕施放前 ~120ms 水墨反白頓幀閃光（Ink-Negative Hit-Stop）
    if (engine.ultSpotlightTimer > 0.48) {
      const flashRatio = Math.min(1, (engine.ultSpotlightTimer - 0.48) / 0.12);
      ctx.save();
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = `rgba(235, 226, 206, ${flashRatio * 0.42})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 12. 四季天氣粒子＋古宣墨韻暗角
    drawSeasonWeather(ctx, W, H, engine.seasonIdx || 0, weatherParticles, elapsed);
    const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.max(W, H) * 0.72);
    vig.addColorStop(0, 'rgba(18, 14, 10, 0)');
    vig.addColorStop(1, 'rgba(14, 10, 7, 0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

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

function drawBanner(ctx, x, y, mineral, h, t) {
  ctx.save();
  ctx.strokeStyle = '#3b2412';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h);
  ctx.stroke();

  const wave = Math.sin(t * 8 + x * 0.1) * 4;
  ctx.fillStyle = mineral.banner;
  ctx.beginPath();
  ctx.moveTo(x, y - h + 2);
  ctx.quadraticCurveTo(x + 11, y - h + 5 + wave * 0.5, x + 22, y - h + 4 + wave);
  ctx.lineTo(x + 17, y - h + 13 + wave * 0.7);
  ctx.lineTo(x, y - h + 15);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = mineral.trim;
  ctx.lineWidth = 1.0;
  ctx.stroke();
  ctx.restore();
}

function drawSoldier(ctx, sp, u, s, mineral, t, sc) {
  const drawSz = Math.round((u.isSpecial ? 40 : 34) * Math.max(0.75, sc * 1.15));
  const bob = Math.abs(Math.sin(t * 10 + s.seed)) * 1.6;
  const x = sp.x;
  const y = sp.y;
  const dir = u.facingRight ? 1 : -1;

  // 柔和羽化接觸陰影
  const ao = ctx.createRadialGradient(x - 1, y, 1, x - 1, y, drawSz * 0.26);
  ao.addColorStop(0, 'rgba(18, 12, 8, 0.42)');
  ao.addColorStop(1, 'rgba(18, 12, 8, 0)');
  ctx.fillStyle = ao;
  ctx.beginPath();
  ctx.ellipse(x - 1, y, drawSz * 0.26, drawSz * 0.10, 0, 0, Math.PI * 2);
  ctx.fill();

  // 小兵礦物陣營半披風（於墨甲後方飄動，一秒辨識敵我）
  const flap = Math.sin(t * 10 + s.seed) * 2.2;
  ctx.save();
  ctx.fillStyle = mineral.cape;
  ctx.beginPath();
  ctx.moveTo(x - dir * 2, y - drawSz * 0.56 - bob);
  ctx.quadraticCurveTo(x - dir * 10, y - drawSz * 0.34 - bob + flap * 0.4, x - dir * 13, y - drawSz * 0.14 - bob + flap);
  ctx.lineTo(x - dir * 4, y - drawSz * 0.12 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = mineral.trim;
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.restore();

  const spr = loadImg(UNIT_TYPES[u.unitType]?.spriteImg);
  if (spr) {
    ctx.save();
    ctx.translate(x, y + 1 - bob);
    if (!u.facingRight) ctx.scale(-1, 1);
    if (s.hitFlash > 0) ctx.filter = 'brightness(2.0)';
    ctx.drawImage(spr, -drawSz / 2, -drawSz, drawSz, drawSz);
    ctx.restore();
  }

  // 礦物肩甲微光飾條（強化混戰陣營辨識）
  ctx.save();
  ctx.fillStyle = mineral.trim;
  ctx.globalAlpha = 0.82;
  ctx.beginPath();
  ctx.ellipse(x - dir * 2.5, y - drawSz * 0.55 - bob, 3.2 * sc, 1.8 * sc, -dir * 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLeader(ctx, sp, u, mineral, t, sc) {
  const shakeX = u.shakeT > 0 ? Math.sin(t * 95 + u.seed) * 3.5 : 0;
  const lungeX = u.lungeT > 0 ? u.lungeDx * (u.lungeT / 0.14) : 0;
  const lungeY = u.lungeT > 0 ? u.lungeDy * (u.lungeT / 0.14) : 0;
  const x = sp.x + shakeX + lungeX;
  const y = sp.y + lungeY;
  const drawSz = Math.round((u.isNpc ? 46 : 54) * Math.max(0.78, sc * 1.15));
  const bob = Math.abs(Math.sin(t * 9 + u.seed)) * 2.0;

  ctx.save();
  // 柔和羽化接觸陰影
  const ao = ctx.createRadialGradient(x - 1, y, 2, x - 1, y, drawSz * 0.32);
  ao.addColorStop(0, 'rgba(16, 11, 7, 0.48)');
  ao.addColorStop(1, 'rgba(16, 11, 7, 0)');
  ctx.fillStyle = ao;
  ctx.beginPath();
  ctx.ellipse(x - 1, y, drawSz * 0.32, drawSz * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // 貼地主將鎏金雙環
  ctx.beginPath();
  ctx.ellipse(x, y, drawSz * 0.33, drawSz * 0.13, 0, 0, Math.PI * 2);
  ctx.strokeStyle = u.isNpc ? '#cbd5e1' : mineral.trim;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  if (u.buffs.atkTimer > 0 || u.buffs.spdTimer > 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, drawSz * 0.42, drawSz * 0.17, 0, 0, Math.PI * 2);
    ctx.strokeStyle = u.buffs.lifestealTimer > 0 ? '#c92a2a' : '#d8b464';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (u.buffs.shield > 0 || u.blockRipple > 0) {
    ctx.beginPath();
    ctx.arc(x, y - drawSz * 0.42, drawSz * 0.44, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(72, 168, 214, 0.82)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // 主將礦物色雙層披風＋玄金滾邊＋長桿軍旗
  const dir = u.facingRight ? 1 : -1;
  const flap = Math.sin(t * 9 + u.seed) * 4;
  ctx.fillStyle = mineral.cape;
  ctx.beginPath();
  ctx.moveTo(x - dir * 5, y - drawSz * 0.62 - bob);
  ctx.quadraticCurveTo(x - dir * 20, y - drawSz * 0.34 - bob + flap * 0.4, x - dir * 26, y - 4 - bob + flap);
  ctx.lineTo(x - dir * 8, y - 2 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = mineral.trim;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  drawBanner(ctx, x - dir * 16, y, mineral, u.isNpc ? 30 : 44, t + u.seed);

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
  ctx.fillStyle = 'rgba(18, 14, 11, 0.88)';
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
    ctx.strokeStyle = u.isNpc ? '#cbd5e1' : mineral.trim;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.fillStyle = '#f6ecd6';
  ctx.font = 'bold 10.5px -apple-system, "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(18, 14, 11, 0.94)';
  ctx.lineWidth = 2.8;
  const rawBadge = UNIT_TYPES[u.unitType]?.badge || '';
  const locBadge = getLang() === 'en' ? tData('units', u.unitType, 'badge', rawBadge) : rawBadge;
  const badge = locBadge ? `[${locBadge}]` : '';
  const locName = tData('generals', u.generalId, 'name', u.name);
  const lvTag = !u.isNpc && u.level > 1 ? ` Lv${u.level}` : '';
  ctx.strokeText(`${badge}${locName}${lvTag}`, x + (av ? 5 : 0), by - 4);
  ctx.fillText(`${badge}${locName}${lvTag}`, x + (av ? 5 : 0), by - 4);
  ctx.restore();
}

function drawFort(ctx, sp, fort, mineral, label, fortImg, isLeft, t, sc) {
  ctx.save();
  const shakeX = fort.shakeT > 0 ? (Math.random() - 0.5) * 6 : 0;
  const x = sp.x + shakeX;
  const baseY = sp.y + 18;
  const sz = Math.round(142 * Math.max(0.76, sc * 1.16));

  // v3.9.0：移除廉價深色大橢圓，改為極柔和的輪廓羽化接觸 AO＋接地暖塵
  const dustGrad = ctx.createRadialGradient(x, baseY - 6, sz * 0.14, x, baseY - 6, sz * 0.44);
  dustGrad.addColorStop(0, 'rgba(34, 24, 16, 0.22)');
  dustGrad.addColorStop(0.62, 'rgba(176, 148, 112, 0.12)');
  dustGrad.addColorStop(1, 'rgba(176, 148, 112, 0)');
  ctx.fillStyle = dustGrad;
  ctx.beginPath();
  ctx.ellipse(x, baseY - 6, sz * 0.44, sz * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  if (fortImg) {
    ctx.save();
    if (fort.hitFlash > 0) ctx.filter = 'brightness(1.75)';
    ctx.drawImage(fortImg, x - sz / 2, baseY - sz + 8, sz, sz);
    ctx.restore();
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
      ctx.fillStyle = i % 2 === 0 ? 'rgba(224, 92, 34, 0.85)' : 'rgba(236, 184, 52, 0.85)';
      ctx.beginPath();
      ctx.arc(x - 22 + i * 11, baseY - sz * 0.38 + flicker * 0.4, 7 + Math.abs(flicker) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 主城帥旗
  drawBanner(ctx, x + (isLeft ? sz * 0.34 : -sz * 0.34), baseY - 12, mineral, 46, t);

  // 主堡血條
  const bw = 84;
  const barY = baseY - sz - 2;
  ctx.fillStyle = 'rgba(22, 16, 12, 0.90)';
  ctx.strokeStyle = mineral.trim;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(x - bw / 2 - 2, barY - 1, bw + 4, 10, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = mineral.banner;
  ctx.beginPath();
  ctx.roundRect(x - bw / 2, barY + 1, bw * ratio, 6, 2);
  ctx.fill();

  ctx.fillStyle = '#f6ecd6';
  ctx.font = 'bold 11px -apple-system, "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(18, 14, 11, 0.94)';
  ctx.lineWidth = 3.0;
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
      ctx.fillStyle = 'rgba(241, 245, 249, 0.76)';
      ctx.beginPath();
      ctx.arc(x, y, p.s, 0, Math.PI * 2);
      ctx.fill();
    } else if (seasonIdx === 2) {
      ctx.fillStyle = 'rgba(214, 88, 28, 0.70)';
      ctx.beginPath();
      ctx.ellipse(x, y, p.s * 1.5, p.s * 0.7, t + p.phase, 0, Math.PI * 2);
      ctx.fill();
    } else if (seasonIdx === 0) {
      ctx.fillStyle = 'rgba(246, 206, 224, 0.62)';
      ctx.beginPath();
      ctx.ellipse(x, y, p.s * 1.2, p.s * 0.7, t + p.phase, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(248, 236, 198, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y, p.s * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

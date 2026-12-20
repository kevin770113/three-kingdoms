/**
 * 《墨甲三國》v3.1 橫向 2.5D 斜俯視角城鎮全景 Canvas 渲染器
 * 結合 4:3 橫向春／夏／秋／冬四張對齊水墨全景底圖 + 9 座去背古建築 + 四季飄落粒子 + 建造落地煙塵與漂浮產出字
 */
import { BUILDINGS, FACTIONS, SPECIAL_BUILDINGS } from '../config/data.js';
import { getCityGridDims, hasSpecialBuildingBuilt, getCityAdjacencyPairs, getTerrainTileAt, isSynergyPair } from '../engine/gameState.js';
import { getLang, t, tData, tPair } from '../config/i18n.js';

const BLD_SPRITE_PATHS = {
  hall: './assets/buildings/hall.webp',
  farm: './assets/buildings/farm.webp',
  waterwheel: './assets/buildings/waterwheel.webp',
  market: './assets/buildings/market.webp',
  house: './assets/buildings/house.webp',
  barracks: './assets/buildings/barracks.webp',
  forge: './assets/buildings/forge.webp',
  granary: './assets/buildings/granary.webp',
  beacon: './assets/buildings/beacon.webp',
  wonder_military: './assets/buildings/wonder-military.webp',
  wonder_economy: './assets/buildings/wonder-economy.webp',
  wonder_strategy: './assets/buildings/wonder-strategy.webp',
};

// v3.7.4 3D 精修版預設開啟（保留 2D/3D 即時切換供 QA 對比）
const BLD_MODE_STORAGE_KEY = 'inksteel_bld_render_mode_v2';

export function getBuildingRenderMode() {
  try {
    return localStorage.getItem(BLD_MODE_STORAGE_KEY) === '2d' ? '2d' : '3d';
  } catch {
    return '3d';
  }
}

export function setBuildingRenderMode(mode) {
  const next = mode === '3d' ? '3d' : '2d';
  try {
    localStorage.setItem(BLD_MODE_STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
  return next;
}

// v3.7.5 建築名牌顯示模式（預設 'compact' 極簡角標，選取/懸停時顯示完整名牌）
const BLD_LABEL_STORAGE_KEY = 'inksteel_bld_label_mode';

export function getBuildingLabelMode() {
  try {
    return localStorage.getItem(BLD_LABEL_STORAGE_KEY) === 'full' ? 'full' : 'compact';
  } catch {
    return 'compact';
  }
}

export function setBuildingLabelMode(mode) {
  const next = mode === 'full' ? 'full' : 'compact';
  try {
    localStorage.setItem(BLD_LABEL_STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
  return next;
}

// v3.8.0 全建築 12/12 預渲染 3D 等角三通道貼圖（Albedo + View-Space Normal + Emissive）
const BLD_3D_IDS = [
  'main_hall_1', 'forge', 'house', 'beacon',
  'barracks', 'farm', 'waterwheel', 'market', 'granary',
  'wonder_xuchang', 'wonder_economy', 'wonder_strategy',
];
const BLD_3D_PATHS = {};
for (const id of BLD_3D_IDS) {
  BLD_3D_PATHS[id] = {
    albedo: `./assets/buildings_3d/${id}_albedo.webp`,
    normal: `./assets/buildings_3d/${id}_normal.webp`,
    emissive: `./assets/buildings_3d/${id}_emissive.webp`,
  };
}

const BLD_3D_REGULAR_SET = new Set(['forge', 'house', 'beacon', 'barracks', 'farm', 'waterwheel', 'market', 'granary']);

function get3dKeyForCell(city, cell) {
  if (!cell || !city) return null;
  if (cell.type === 'hall') return 'main_hall_1';
  if (BLD_3D_REGULAR_SET.has(cell.type)) return cell.type;
  if (cell.type === 'special') {
    const spec = SPECIAL_BUILDINGS[city.id];
    if (spec?.spriteKey === 'wonder_economy') return 'wonder_economy';
    if (spec?.spriteKey === 'wonder_strategy') return 'wonder_strategy';
    return 'wonder_xuchang';
  }
  return null;
}

function get3dScaleMult(city, cell, isHall, isSpecial) {
  // v3.9.0-A: 全體建築足跡微縮 -9%，露出 4×4 屋簷間的淡色青石巷道
  const alleyScale = 0.91;
  const lvBonus = ((cell?.level || 1) - 1) * 0.036;
  if (isHall) {
    const lv = city?.level || 1;
    return (lv >= 3 ? 1.15 : (lv === 2 ? 1.09 : 1.03)) * alleyScale;
  }
  if (isSpecial) return 1.10 * alleyScale;
  if (cell?.type === 'forge') return (1.03 + lvBonus) * alleyScale;
  if (cell?.type === 'granary' || cell?.type === 'barracks' || cell?.type === 'market') return (0.98 + lvBonus) * alleyScale;
  if (cell?.type === 'waterwheel' || cell?.type === 'beacon') return (0.95 + lvBonus) * alleyScale;
  return (0.93 + lvBonus) * alleyScale;
}

const TERRAIN_SPRITE_PATHS = {
  fertile_canal: './assets/terrain/fertile_canal.webp',
  river_port: './assets/terrain/river_port.webp',
  mountain_pass: './assets/terrain/mountain_pass.webp',
  water_camp: './assets/terrain/water_camp.webp',
  iron_mine: './assets/terrain/iron_mine.webp',
  dragon_vein: './assets/terrain/dragon_vein.webp',
  trade_harbor: './assets/terrain/trade_harbor.webp',
  drill_terrace: './assets/terrain/drill_terrace.webp',
};

function getSynergyFloatLabel(tA, tB) {
  const pair = (a, b) => (tA === a && tB === b) || (tA === b && tB === a);
  if (pair('farm', 'waterwheel')) return '+25%';
  if (pair('market', 'house')) return '+25%';
  if (pair('barracks', 'forge') || pair('barracks', 'house')) return '+20%';
  if (pair('granary', 'farm')) return tPair('+40糧', '+40F');
  if (pair('beacon', 'barracks')) return tPair('+8%防', '+8%D');
  return '+20%';
}

const SEASON_BG_PATHS = [
  { key: 'city-spring', src: './assets/city-spring.webp', tint: 'rgba(255, 224, 232, 0.05)', name: 'spring' },
  { key: 'city-summer', src: './assets/city-summer.webp', tint: 'rgba(246, 236, 178, 0.05)', name: 'summer' },
  { key: 'city-autumn', src: './assets/city-autumn.webp', tint: 'rgba(232, 146, 68, 0.08)', name: 'autumn' },
  { key: 'city-winter', src: './assets/city-winter.webp', tint: 'rgba(186, 220, 240, 0.09)', name: 'winter' },
];

export function createIsoCityRenderer(canvas) {
  let layout = { originX: 0, originY: 0, tw: 92, th: 50, rows: 3, cols: 3, W: 960, H: 540 };
  let lastCity = null;
  let lastSeason = 1;
  let lastSelected = null;
  let lastHovered = null;
  let lastPreBuildType = null;
  let rafId = null;
  let lastTs = 0;
  let elapsed = 0;

  // v3.9.0-A: 城內鏡頭預設 1.18x（裁除四角邊草、完整保留城牆護城河），支援雙指縮放 1.0x~2.2x 與拖曳平移
  const cam = { zoom: 1.18, panX: 0, panY: 0, minZoom: 1.0, maxZoom: 2.2 };
  function clampCam(W = layout.W || 960, H = layout.H || 540) {
    cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.zoom));
    const maxPx = Math.max(0, (W * (cam.zoom - 1)) * 0.52 + (cam.zoom > 1.01 ? 14 : 0));
    const maxPy = Math.max(0, (H * (cam.zoom - 1)) * 0.52 + (cam.zoom > 1.01 ? 10 : 0));
    cam.panX = Math.max(-maxPx, Math.min(maxPx, cam.panX));
    cam.panY = Math.max(-maxPy, Math.min(maxPy, cam.panY));
  }
  function setCamera(next = {}) {
    if (typeof next.zoom === 'number' && Number.isFinite(next.zoom)) cam.zoom = next.zoom;
    if (typeof next.panX === 'number' && Number.isFinite(next.panX)) cam.panX = next.panX;
    if (typeof next.panY === 'number' && Number.isFinite(next.panY)) cam.panY = next.panY;
    clampCam();
    if (lastCity) renderFrame(lastCity, lastSeason, lastSelected, 0);
  }
  function getCamera() {
    return { zoom: cam.zoom, panX: cam.panX, panY: cam.panY };
  }
  function resetCamera() {
    cam.zoom = 1.18;
    cam.panX = 0;
    cam.panY = 0;
    if (lastCity) renderFrame(lastCity, lastSeason, lastSelected, 0);
  }
  function zoomAt(nextZoom, anchorX, anchorY) {
    const W = layout.W || canvas.clientWidth || 960;
    const H = layout.H || canvas.clientHeight || 540;
    const oldZ = cam.zoom;
    const clampedZ = Math.max(cam.minZoom, Math.min(cam.maxZoom, nextZoom));
    if (Math.abs(clampedZ - oldZ) < 0.0005) return;
    const ax = (typeof anchorX === 'number' ? anchorX : W / 2) - W / 2;
    const ay = (typeof anchorY === 'number' ? anchorY : H / 2) - H / 2;
    const ratio = clampedZ / oldZ;
    cam.panX = ax - (ax - cam.panX) * ratio;
    cam.panY = ay - (ay - cam.panY) * ratio;
    cam.zoom = clampedZ;
    clampCam(W, H);
    if (lastCity) renderFrame(lastCity, lastSeason, lastSelected, 0);
  }

  // 建造落地煙塵、漂浮文字與活城微光（鍛造火星＋煙囪嫋煙）
  const buildDusts = [];
  const floatLabels = [];
  const forgeSparks = Array.from({ length: 18 }, (_, i) => ({
    seed: i * 1.37,
    phase: (i * 0.19) % 1,
    speed: 0.42 + (i % 4) * 0.14,
  }));
  const chimneyWisps = Array.from({ length: 14 }, (_, i) => ({
    seed: i * 2.13,
    phase: (i * 0.23) % 1,
    speed: 0.18 + (i % 3) * 0.05,
  }));

  // 四季環境飄落粒子池（28 顆）
  const particles = Array.from({ length: 28 }, (_, i) => ({
    x: (i * 0.137) % 1,
    y: (i * 0.291) % 1,
    size: 2.5 + (i % 4) * 1.1,
    vx: 0.015 + (i % 5) * 0.006,
    vy: 0.032 + (i % 4) * 0.012,
    phase: i * 0.9,
    rot: i * 0.6,
  }));

  const imgCache = new Map();
  function loadAsset(key, src) {
    if (typeof Image === 'undefined') return null;
    if (!imgCache.has(key)) {
      const im = new Image();
      im.onload = () => {
        if (lastCity) renderFrame(lastCity, lastSeason, lastSelected, 0);
      };
      im.src = src;
      imgCache.set(key, im);
    }
    const im = imgCache.get(key);
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  for (const s of SEASON_BG_PATHS) loadAsset(s.key, s.src);
  loadAsset('city_walls_emissive', './assets/city_walls_emissive.webp');
  for (const [k, p] of Object.entries(BLD_SPRITE_PATHS)) loadAsset(k, p);
  for (const [k, p] of Object.entries(TERRAIN_SPRITE_PATHS)) loadAsset(`terrain_${k}`, p);
  for (const [id, paths] of Object.entries(BLD_3D_PATHS)) {
    loadAsset(`3d_${id}_albedo`, paths.albedo);
    loadAsset(`3d_${id}_normal`, paths.normal);
    loadAsset(`3d_${id}_emissive`, paths.emissive);
  }

  function isoToScreen(r, c) {
    return {
      x: layout.originX + (c - r) * (layout.tw / 2),
      y: layout.originY + (c + r) * (layout.th / 2),
    };
  }

  function screenToGrid(px, py) {
    const W = layout.W || canvas.clientWidth || 960;
    const H = layout.H || canvas.clientHeight || 540;
    const wx = (px - W / 2 - cam.panX) / cam.zoom + W / 2;
    const wy = (py - H / 2 - cam.panY) / cam.zoom + H / 2;
    const dx = wx - layout.originX;
    const dy = wy - layout.originY;
    const c = Math.floor((dx / (layout.tw / 2) + dy / (layout.th / 2)) / 2 + 0.5);
    const r = Math.floor((dy / (layout.th / 2) - dx / (layout.tw / 2)) / 2 + 0.5);
    if (r >= 0 && r < layout.rows && c >= 0 && c < layout.cols) {
      return { r, c };
    }
    return null;
  }

  function triggerBuildFx(r, c, label = '') {
    const pt = isoToScreen(r, c);
    for (let i = 0; i < 12; i++) {
      const ang = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.3;
      const spd = 28 + Math.random() * 44;
      buildDusts.push({
        x: pt.x + (Math.random() - 0.5) * 14,
        y: pt.y + (Math.random() - 0.5) * 8,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.55 - 12,
        r: 4 + Math.random() * 5,
        t: 0,
        dur: 0.55,
      });
    }
    if (label) {
      floatLabels.push({
        x: pt.x,
        y: pt.y - layout.th * 0.65,
        text: label,
        t: 0,
        dur: 1.15,
      });
    }
  }

  function drawDiamond(ctx, cx, cy, tw, th, fill, stroke, lineW = 1.4) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - th / 2);
    ctx.lineTo(cx + tw / 2, cy);
    ctx.lineTo(cx, cy + th / 2);
    ctx.lineTo(cx - tw / 2, cy);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineW; ctx.stroke(); }
  }

  function drawLevelBadge(ctx, cx, cy, text, accentColor = '#c8a055') {
    ctx.save();
    ctx.font = '700 10.5px "Noto Serif TC", "Songti TC", "Noto Sans TC", serif';
    const w = Math.max(40, ctx.measureText(text).width + 16);
    const h = 19;
    const x = cx - w / 2;
    const y = cy - h / 2;
    // 深墨宣紙卷軸牌匾（去 HTML 膠囊感）
    ctx.fillStyle = 'rgba(26, 22, 18, 0.90)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.0;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // 左右鎏金卷軸端柱
    ctx.fillStyle = accentColor;
    ctx.fillRect(x - 1.5, y - 1, 2.5, h + 2);
    ctx.fillRect(x + w - 1.0, y - 1, 2.5, h + 2);

    ctx.fillStyle = '#efe5cf';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  // v3.9.0-A: 極小朱砂／鎏金方印角標（貼於基座右下角，零遮擋屋瓦）
  function drawSealCornerBadge(ctx, cx, cy, glyph, styleType = 'vermilion') {
    ctx.save();
    const s = 14;
    const x = cx - s / 2;
    const y = cy - s / 2;
    const isGold = styleType === 'gold';
    const isRoyal = styleType === 'royal';
    ctx.fillStyle = isGold
      ? 'rgba(164, 122, 42, 0.92)'
      : isRoyal
        ? 'rgba(34, 52, 74, 0.92)'
        : 'rgba(148, 38, 32, 0.90)';
    ctx.fillRect(x, y, s, s);
    ctx.strokeStyle = isGold ? 'rgba(245, 225, 164, 0.85)' : 'rgba(240, 226, 200, 0.65)';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);

    ctx.font = '800 9px "Noto Serif TC", "Songti TC", serif';
    ctx.fillStyle = '#f4ece0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, cx, cy + 0.5);
    ctx.restore();
  }

  function computeCourtyardLayout(W, H, dims, bgImg) {
    const ir = (bgImg && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0)
      ? (bgImg.naturalWidth / bgImg.naturalHeight)
      : (4 / 3);
    const cr = W / H;
    let dw = W, dh = H, dx = 0, dy = 0;
    if (cr > ir) {
      dh = W / ir;
      dy = (H - dh) / 2;
    } else {
      dw = H * ir;
      dx = (W - dw) / 2;
    }
    const maxDim = Math.max(dims.rows, dims.cols);
    const span = dims.rows + dims.cols;
    const maxTwByBgW = (dw * 0.585) / maxDim;
    const maxTwByBgH = (dh * 0.435) / (maxDim * 0.54);
    const maxTwByCanvasW = (W * 0.86) / (span / 2);
    const maxTwByCanvasH = (H * 0.72) / ((span / 2) * 0.54);
    const tw = Math.max(46, Math.min(124, Math.floor(Math.min(maxTwByBgW, maxTwByBgH, maxTwByCanvasW, maxTwByCanvasH))));
    const th = Math.round(tw * 0.54);
    const plazaCx = dx + dw * 0.50;
    const plazaCy = dy + dh * 0.530;
    return {
      dx, dy, dw, dh,
      originX: plazaCx + (dims.rows - dims.cols) * (tw / 4),
      originY: plazaCy - ((dims.rows + dims.cols - 2) * th) / 4,
      tw,
      th,
      rows: dims.rows,
      cols: dims.cols,
    };
  }

  function drawSeasonParticles(ctx, W, H, seasonIdx, dt) {
    ctx.save();
    for (const p of particles) {
      if (dt > 0) {
        p.phase += dt * 2.1;
        p.rot += dt * 1.4;
        if (seasonIdx === 1) {
          p.y -= p.vy * 0.45 * dt;
          p.x += Math.sin(p.phase) * 0.012 * dt;
          if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
        } else {
          const speedMult = seasonIdx === 3 ? 0.85 : 1.0;
          p.y += p.vy * speedMult * dt;
          p.x += (p.vx + Math.sin(p.phase) * 0.02) * dt;
          if (p.y > 1.05) { p.y = -0.04; p.x = Math.random(); }
          if (p.x > 1.05) p.x = -0.04;
          if (p.x < -0.05) p.x = 1.04;
        }
      }

      const px = p.x * W;
      const py = p.y * H;

      if (seasonIdx === 0) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.fillStyle = 'rgba(252, 185, 204, 0.82)';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.2, p.size * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (seasonIdx === 1) {
        const alpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(p.phase * 1.8));
        ctx.fillStyle = `rgba(253, 230, 138, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else if (seasonIdx === 2) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.size > 4.2 ? 'rgba(220, 76, 46, 0.85)' : 'rgba(234, 148, 42, 0.85)';
        ctx.beginPath();
        ctx.moveTo(0, -p.size * 1.3);
        ctx.lineTo(p.size * 0.9, 0);
        ctx.lineTo(0, p.size * 1.1);
        ctx.lineTo(-p.size * 0.9, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(244, 250, 255, 0.86)';
        ctx.beginPath();
        ctx.arc(px, py, p.size * 0.58, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function renderFrame(city, season, selectedTile, dt) {
    if (!city) return;
    elapsed += dt;
    const seasonIdx = ((season || 1) - 1) % 4;
    const seasonInfo = SEASON_BG_PATHS[seasonIdx] || SEASON_BG_PATHS[0];

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(360, Math.round(rect.width));
    const H = Math.max(240, Math.round(rect.height));
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // v3.7.5 鎖定底圖內城石磚庭院四角（3x3 / 4x3 / 4x4 零超出城牆）
    const dims = getCityGridDims(city.level);
    const bgImg = loadAsset(seasonInfo.key, seasonInfo.src);
    const cl = computeCourtyardLayout(W, H, dims, bgImg);
    const { tw, th, dx, dy, dw, dh } = cl;

    layout = {
      originX: cl.originX,
      originY: cl.originY,
      tw,
      th,
      rows: dims.rows,
      cols: dims.cols,
      W,
      H,
    };
    clampCam(W, H);

    // 套用鏡頭縮放與平移變換（世界空間）
    ctx.save();
    ctx.translate(W / 2 + cam.panX, H / 2 + cam.panY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-W / 2, -H / 2);

    // 1. 繪製當前季節 4:3 橫向水墨全景底圖（cover 模式）
    if (bgImg) {
      ctx.drawImage(bgImg, dx, dy, dw, dh);
      ctx.fillStyle = seasonInfo.tint;
      ctx.fillRect(0, 0, W, H);
      const vig = ctx.createRadialGradient(W / 2, H * 0.55, W * 0.22, W / 2, H * 0.55, Math.max(W, H) * 0.72);
      vig.addColorStop(0, 'rgba(20, 14, 9, 0.02)');
      vig.addColorStop(1, 'rgba(14, 9, 6, 0.40)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#3a4230');
      grad.addColorStop(1, '#22281c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. 城內可建區青石邊框
    const pTop = isoToScreen(-0.52, -0.52);
    const pRight = isoToScreen(-0.52, dims.cols - 0.48);
    const pBot = isoToScreen(dims.rows - 0.48, dims.cols - 0.48);
    const pLeft = isoToScreen(dims.rows - 0.48, -0.52);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pTop.x, pTop.y);
    ctx.lineTo(pRight.x, pRight.y);
    ctx.lineTo(pBot.x, pBot.y);
    ctx.lineTo(pLeft.x, pLeft.y);
    ctx.closePath();
    ctx.fillStyle = seasonIdx === 3 ? 'rgba(28, 36, 44, 0.34)' : 'rgba(38, 30, 20, 0.34)';
    ctx.fill();
    ctx.strokeStyle = seasonIdx === 3 ? 'rgba(203, 224, 240, 0.72)' : 'rgba(212, 168, 83, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    // 3. 繪製菱形地塊與選取高亮
    const terrainBadgesToDraw = [];
    for (let r = 0; r < dims.rows; r++) {
      for (let c = 0; c < dims.cols; c++) {
        const pt = isoToScreen(r, c);
        const cell = city.grid[r]?.[c];
        const isSel = selectedTile && selectedTile.r === r && selectedTile.c === c;
        const fill = isSel
          ? 'rgba(246, 213, 122, 0.28)'
          : cell
            ? 'rgba(54, 43, 31, 0.44)'
            : 'rgba(244, 231, 203, 0.16)';
        const stroke = isSel
          ? '#fde047'
          : cell
            ? 'rgba(212, 168, 83, 0.45)'
            : 'rgba(244, 231, 203, 0.46)';
        drawDiamond(ctx, pt.x, pt.y, tw - 10, th - 6, fill, stroke, isSel ? 2.4 : 1.3);

        // v3.6：特殊地塊水墨圖層＋微光粒子
        const tTile = getTerrainTileAt(city, r, c);
        if (tTile) {
          const tSpr = loadAsset(`terrain_${tTile.sprite}`, TERRAIN_SPRITE_PATHS[tTile.sprite]);
          if (tSpr) {
            ctx.save();
            const drawW = tw * 1.06;
            const drawH = drawW * 0.75;
            ctx.globalAlpha = cell ? 0.82 : 0.96;
            ctx.drawImage(tSpr, pt.x - drawW * 0.5, pt.y - drawH * 0.56, drawW, drawH);
            ctx.restore();
          }
          // 地塊微光浮動粒子（3 顆）
          ctx.save();
          const tPulse = 0.5 + 0.5 * Math.sin(elapsed * 2.6 + r * 1.7 + c * 2.3);
          for (let pi = 0; pi < 3; pi++) {
            const prog = (elapsed * 0.42 + pi * 0.33 + (r + c) * 0.17) % 1;
            const px = pt.x + Math.sin(elapsed * 1.8 + pi * 2.1) * (tw * 0.18);
            const py = pt.y + th * 0.12 - prog * (th * 0.62);
            const alpha = Math.sin(prog * Math.PI) * (0.45 + 0.35 * tPulse);
            ctx.fillStyle = tTile.sprite === 'dragon_vein'
              ? `rgba(216, 180, 254, ${alpha.toFixed(2)})`
              : `rgba(253, 224, 71, ${alpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(px, py, 2.0, 0, Math.PI * 2);
            ctx.fill();
          }
          if (!cell) {
            terrainBadgesToDraw.push({
              x: pt.x,
              y: pt.y + th * 0.16,
              text: `${getLang() === 'en' ? tTile.nameEn : tTile.name} +${Math.round(tTile.bonus * 100)}%`,
            });
          }
          ctx.restore();
        }

        if (!cell) {
          ctx.save();
          ctx.strokeStyle = isSel ? '#fde047' : 'rgba(246, 213, 122, 0.75)';
          ctx.lineWidth = isSel ? 2.1 : 1.5;
          ctx.beginPath();
          ctx.moveTo(pt.x - 5, pt.y);
          ctx.lineTo(pt.x + 5, pt.y);
          ctx.moveTo(pt.x, pt.y - 5);
          ctx.lineTo(pt.x, pt.y + 5);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 3.5. v3.4：繪製已啟動的 3×3 相鄰建築金光連動線
    const adjPairs = getCityAdjacencyPairs(city);
    if (adjPairs.length > 0) {
      const pulse = 0.65 + 0.35 * Math.sin(performance.now() * 0.0045);
      ctx.save();
      for (const pair of adjPairs) {
        const p1 = isoToScreen(pair.r1, pair.c1);
        const p2 = isoToScreen(pair.r2, pair.c2);
        // 外層金光暈
        ctx.strokeStyle = `rgba(250, 204, 21, ${(0.28 * pulse).toFixed(3)})`;
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        // 內層金線
        ctx.strokeStyle = `rgba(254, 240, 138, ${(0.85 * pulse).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);
        // 中點菱形金芒
        const mx = (p1.x + p2.x) * 0.5;
        const my = (p1.y + p2.y) * 0.5;
        ctx.fillStyle = `rgba(254, 240, 138, ${(0.95 * pulse).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(mx, my - 4.5);
        ctx.lineTo(mx + 4.5, my);
        ctx.lineTo(mx, my + 4.5);
        ctx.lineTo(mx - 4.5, my);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 3.6. v3.6：Hover / 選取 / 預覽建造時，高亮該格正交連動金光線與浮動加成標籤
    const focusTile = lastHovered || selectedTile;
    if (focusTile && focusTile.r >= 0 && focusTile.r < dims.rows && focusTile.c >= 0 && focusTile.c < dims.cols) {
      const fCell = city.grid[focusTile.r]?.[focusTile.c];
      const activeType = fCell ? fCell.type : lastPreBuildType;
      if (activeType && activeType !== 'hall' && activeType !== 'special') {
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        const fPt = isoToScreen(focusTile.r, focusTile.c);
        const pulse = 0.72 + 0.28 * Math.sin(elapsed * 6.0);
        ctx.save();
        for (const [dr, dc] of dirs) {
          const nr = focusTile.r + dr;
          const nc = focusTile.c + dc;
          const nb = city.grid[nr]?.[nc];
          if (!nb || !isSynergyPair(activeType, nb.type)) continue;
          const nPt = isoToScreen(nr, nc);
          // 亮金光暈線
          ctx.strokeStyle = `rgba(250, 204, 21, ${(0.52 * pulse).toFixed(3)})`;
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(fPt.x, fPt.y);
          ctx.lineTo(nPt.x, nPt.y);
          ctx.stroke();
          ctx.strokeStyle = `rgba(254, 249, 195, ${(0.95 * pulse).toFixed(3)})`;
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(fPt.x, fPt.y);
          ctx.lineTo(nPt.x, nPt.y);
          ctx.stroke();
          // 中點浮動標籤 (+25% / +20%)
          const mx = (fPt.x + nPt.x) * 0.5;
          const my = (fPt.y + nPt.y) * 0.5 - 10;
          const tag = getSynergyFloatLabel(activeType, nb.type);
          ctx.font = '800 10px "Noto Sans TC", sans-serif';
          const twTag = ctx.measureText(tag).width + 10;
          ctx.fillStyle = 'rgba(26, 18, 9, 0.90)';
          ctx.beginPath();
          ctx.roundRect(mx - twTag / 2, my - 8, twTag, 16, 5);
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, mx, my + 0.5);
        }
        ctx.restore();
      }
    }

    // 4. 由後往前繪製 2.5D 古建築素材
    const facColor = FACTIONS[city.owner]?.color || '#d4a853';
    const badgesToDraw = [];

    for (let sum = 0; sum <= dims.rows + dims.cols - 2; sum++) {
      for (let r = 0; r < dims.rows; r++) {
        const c = sum - r;
        if (c < 0 || c >= dims.cols) continue;
        const cell = city.grid[r]?.[c];
        if (!cell) continue;
        const pt = isoToScreen(r, c);

        // 貼地接觸陰影
        ctx.save();
        ctx.fillStyle = 'rgba(12, 8, 5, 0.42)';
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y + th * 0.08, tw * 0.34, th * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const isHall = cell.type === 'hall';
        const isSpecial = cell.type === 'special';
        const specMeta = isSpecial ? SPECIAL_BUILDINGS[city.id] : null;
        const use3d = getBuildingRenderMode() === '3d';
        const key3d = use3d ? get3dKeyForCell(city, cell) : null;
        const spr3d = key3d ? loadAsset(`3d_${key3d}_albedo`, BLD_3D_PATHS[key3d].albedo) : null;
        const sprKey = isHall ? 'hall' : (isSpecial ? (specMeta?.spriteKey || 'wonder_military') : cell.type);
        const spr = spr3d || loadAsset(sprKey, BLD_SPRITE_PATHS[sprKey]);

        // 名城奇觀專屬流金光環底座
        if (isSpecial) {
          const pulse = 0.55 + 0.35 * Math.sin(elapsed * 3.2);
          ctx.save();
          ctx.strokeStyle = `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.ellipse(pt.x, pt.y + th * 0.06, tw * 0.44, th * 0.36, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = `rgba(250, 204, 21, ${(pulse * 0.22).toFixed(2)})`;
          ctx.fill();
          ctx.restore();
        }

        const scaleMult = spr3d
          ? get3dScaleMult(city, cell, isHall, isSpecial)
          : (isHall ? 0.96 : (isSpecial ? 1.06 : (0.76 + (cell.level - 1) * 0.04)));
        const drawSize = tw * scaleMult;

        if (spr) {
          const sx = pt.x - drawSize * 0.50;
          const sy = spr3d
            ? (pt.y + th * 0.14 - drawSize * 0.72)
            : (pt.y + th * 0.40 - drawSize);
          ctx.drawImage(spr, sx, sy, drawSize, drawSize);
        } else {
          drawDiamond(ctx, pt.x, pt.y - 6, tw * 0.6, th * 0.6, isHall ? facColor : (isSpecial ? '#ca8a04' : '#8c6b2d'), '#f6d57a', 1.6);
        }

        // v3.9.0-A: 活城微光（鍛造坊飛濺火星＋炊煙嫋嫋）
        if (cell.type === 'forge') {
          ctx.save();
          for (let si = 0; si < 5; si++) {
            const sp = forgeSparks[(r * 4 + c * 3 + si) % forgeSparks.length];
            const prog = (elapsed * sp.speed + sp.phase) % 1;
            const fx = pt.x + Math.sin(elapsed * 3.1 + sp.seed) * (tw * 0.10) + tw * 0.04;
            const fy = pt.y - drawSize * 0.42 - prog * (drawSize * 0.36);
            const alpha = Math.sin(prog * Math.PI) * 0.88;
            ctx.fillStyle = si % 2 === 0
              ? `rgba(255, 184, 77, ${alpha.toFixed(2)})`
              : `rgba(232, 92, 42, ${alpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(fx, fy, 1.3 + (1 - prog) * 1.1, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (cell.type === 'forge' || cell.type === 'house' || cell.type === 'barracks') {
          ctx.save();
          const count = cell.type === 'forge' ? 3 : 2;
          for (let wi = 0; wi < count; wi++) {
            const wp = chimneyWisps[(r * 3 + c * 5 + wi) % chimneyWisps.length];
            const prog = (elapsed * wp.speed + wp.phase) % 1;
            const wx = pt.x + tw * 0.06 + Math.sin(elapsed * 1.1 + wp.seed) * (tw * 0.08) + prog * 8;
            const wy = pt.y - drawSize * 0.46 - prog * (drawSize * 0.42);
            const alpha = Math.sin(prog * Math.PI) * (cell.type === 'forge' ? 0.24 : 0.16);
            ctx.fillStyle = `rgba(222, 214, 198, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(wx, wy, 2.8 + prog * 6.5, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        const isFocused = (selectedTile && selectedTile.r === r && selectedTile.c === c)
          || (lastHovered && lastHovered.r === r && lastHovered.c === c);
        const cnLv = ['壹', '貳', '參'][Math.max(0, Math.min(2, (cell.level || 1) - 1))];
        if (isHall) {
          const hLv = ['壹', '貳', '參'][Math.max(0, Math.min(2, (city.level || 1) - 1))];
          badgesToDraw.push({
            x: pt.x,
            y: pt.y + th * 0.36,
            sealX: pt.x + tw * 0.22,
            sealY: pt.y + th * 0.24,
            text: `${t('mainHallShort')} Lv.${city.level}`,
            glyph: hLv,
            sealStyle: 'royal',
            accent: facColor,
            focused: isFocused,
          });
        } else if (isSpecial) {
          const sName = tData('specials', city.id, 'name', specMeta?.name || '');
          badgesToDraw.push({
            x: pt.x,
            y: pt.y + th * 0.36,
            sealX: pt.x + tw * 0.22,
            sealY: pt.y + th * 0.24,
            text: sName,
            glyph: '奇',
            sealStyle: 'gold',
            accent: '#d8b464',
            focused: isFocused,
          });
        } else {
          const b = BUILDINGS[cell.type];
          const bName = b ? tData('buildings', cell.type, 'name', b.name) : '';
          badgesToDraw.push({
            x: pt.x,
            y: pt.y + th * 0.36,
            sealX: pt.x + tw * 0.22,
            sealY: pt.y + th * 0.24,
            text: `${bName} Lv.${cell.level}`,
            glyph: cnLv,
            sealStyle: cell.level >= 3 ? 'gold' : 'vermilion',
            accent: cell.level >= 3 ? '#d8b464' : '#b85042',
            focused: isFocused,
          });
        }
      }
    }

    // 4.5. 特殊地塊銘牌（演武重鎮 +35% 等）置於所有建築之後繪製，徹底解決被鄰近基座遮擋問題
    for (const tb of terrainBadgesToDraw) {
      drawLevelBadge(ctx, tb.x, tb.y, tb.text, '#d8b464');
    }

    // 5. 頂層銘牌（v3.9.0-A 預設極小朱砂/鎏金方印角標，選取/懸停或全顯時展開宣紙卷軸牌匾）
    const showFullLabels = getBuildingLabelMode() === 'full';
    for (const bd of badgesToDraw) {
      if (showFullLabels || bd.focused) {
        drawLevelBadge(ctx, bd.x, bd.y, bd.text, bd.accent);
      } else {
        drawSealCornerBadge(ctx, bd.sealX, bd.sealY, bd.glyph, bd.sealStyle);
      }
    }

    // 6. 建造落地煙塵與綠色漂浮字
    for (let i = buildDusts.length - 1; i >= 0; i--) {
      const d = buildDusts[i];
      d.t += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.t >= d.dur) {
        buildDusts.splice(i, 1);
        continue;
      }
      const p = d.t / d.dur;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.65;
      ctx.fillStyle = '#e7d6b4';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * (0.6 + p * 0.9), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = floatLabels.length - 1; i >= 0; i--) {
      const fl = floatLabels[i];
      fl.t += dt;
      fl.y -= 26 * dt;
      if (fl.t >= fl.dur) {
        floatLabels.splice(i, 1);
        continue;
      }
      const p = fl.t / fl.dur;
      ctx.save();
      ctx.globalAlpha = p < 0.7 ? 1 : Math.max(0, (1 - p) / 0.3);
      ctx.font = '900 14px -apple-system, "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(15, 10, 6, 0.92)';
      ctx.lineWidth = 3.2;
      ctx.strokeText(fl.text, fl.x, fl.y);
      ctx.fillStyle = '#86efac';
      ctx.fillText(fl.text, fl.x, fl.y);
      ctx.restore();
    }

    ctx.restore(); // 結束世界空間鏡頭縮放與平移

    // 6.5. 奇觀提示橫幅（螢幕空間底部置中，不受鏡頭縮放裁切）
    if (city.level >= 3 && SPECIAL_BUILDINGS[city.id]) {
      const specName = tData('specials', city.id, 'name', SPECIAL_BUILDINGS[city.id].name);
      const built = hasSpecialBuildingBuilt(city);
      const label = built
        ? tPair(`奇觀已落成：${specName}`, `Wonder Active: ${specName}`)
        : tPair(`Lv.3 奇觀待建：${specName}（請點選空地建造）`, `Lv.3 Wonder Ready: ${specName} (Build on empty tile)`);
      drawLevelBadge(ctx, W / 2, H - 18, label, built ? '#d8b464' : '#c97236');
    }

    // 7. 四季飄落環境粒子（螢幕空間）
    drawSeasonParticles(ctx, W, H, seasonIdx, dt);
  }

  function startLoop() {
    if (rafId || typeof requestAnimationFrame === 'undefined') return;
    lastTs = 0;
    const tick = (ts) => {
      if (!lastCity || !canvas.isConnected) {
        stop();
        return;
      }
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      renderFrame(lastCity, lastSeason, lastSelected, dt);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (rafId && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function setHover(tile) {
    lastHovered = tile || null;
  }

  function setPreBuildType(bType) {
    lastPreBuildType = bType || null;
  }

  function render(city, season = 1, selectedTile = null, opts = null) {
    lastCity = city;
    lastSeason = season;
    lastSelected = selectedTile;
    if (opts && 'hoverTile' in opts) lastHovered = opts.hoverTile;
    if (opts && 'preBuildType' in opts) lastPreBuildType = opts.preBuildType;
    renderFrame(city, season, selectedTile, 0);
    startLoop();
  }

  // v3.7 產出對齊的四季過場 3-Buffer 離屏畫布（AlbedoOld / AlbedoNew / Normal / Emissive）
  function renderTransitionBuffers(city, oldSeason, newSeason) {
    if (!city || typeof document === 'undefined') return null;
    const cssW = Math.max(1, canvas.clientWidth || 960);
    const cssH = Math.max(1, canvas.clientHeight || 540);
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const bw = Math.round(cssW * dpr);
    const bh = Math.round(cssH * dpr);

    const makeCanvas = () => {
      const c = document.createElement('canvas');
      c.width = bw;
      c.height = bh;
      return c;
    };

    const cOld = makeCanvas();
    const cNew = makeCanvas();
    const cNrm = makeCanvas();
    const cEmi = makeCanvas();
    const cMask = makeCanvas();

    const applyCamTransform = (ctx) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(cssW / 2 + cam.panX, cssH / 2 + cam.panY);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cssW / 2, -cssH / 2);
    };

    const drawAlbedoBuffer = (target, seasonNum) => {
      const ctx = target.getContext('2d');
      applyCamTransform(ctx);
      const sIdx = Math.max(0, Math.min(3, (seasonNum - 1) % 4));
      const seasonInfo = SEASON_BG_PATHS[sIdx] || SEASON_BG_PATHS[0];
      const bgImg = loadAsset(seasonInfo.key, seasonInfo.src);
      if (bgImg) {
        const ir = bgImg.naturalWidth / bgImg.naturalHeight;
        const cr = cssW / cssH;
        let dw = cssW, dh = cssH, dx = 0, dy = 0;
        if (cr > ir) { dh = cssW / ir; dy = (cssH - dh) / 2; }
        else { dw = cssH * ir; dx = (cssW - dw) / 2; }
        ctx.drawImage(bgImg, dx, dy, dw, dh);
        ctx.fillStyle = seasonInfo.tint;
        ctx.fillRect(0, 0, cssW, cssH);
      } else {
        ctx.fillStyle = '#2d3328';
        ctx.fillRect(0, 0, cssW, cssH);
      }

      const dims = getCityGridDims(city.level);
      const cl = computeCourtyardLayout(cssW, cssH, dims, bgImg);
      const { tw, th, originX: ox, originY: oy } = cl;
      const toPt = (r, c) => ({ x: ox + (c - r) * (tw / 2), y: oy + (c + r) * (th / 2) });

      for (let sum = 0; sum <= dims.rows + dims.cols - 2; sum++) {
        for (let r = 0; r < dims.rows; r++) {
          const c = sum - r;
          if (c < 0 || c >= dims.cols) continue;
          const cell = city.grid[r]?.[c];
          if (!cell) continue;
          const pt = toPt(r, c);
          const isHall = cell.type === 'hall';
          const isSpecial = cell.type === 'special';
          const specMeta = isSpecial ? SPECIAL_BUILDINGS[city.id] : null;
          const use3d = getBuildingRenderMode() === '3d';
          const key3d = use3d ? get3dKeyForCell(city, cell) : null;
          const spr3d = key3d ? loadAsset(`3d_${key3d}_albedo`, BLD_3D_PATHS[key3d].albedo) : null;
          const sprKey = isHall ? 'hall' : (isSpecial ? (specMeta?.spriteKey || 'wonder_military') : cell.type);
          const spr = spr3d || loadAsset(sprKey, BLD_SPRITE_PATHS[sprKey]);
          const scaleMult = spr3d
            ? get3dScaleMult(city, cell, isHall, isSpecial)
            : (isHall ? 0.96 : (isSpecial ? 1.06 : (0.76 + (cell.level - 1) * 0.04)));
          const drawSize = tw * scaleMult;
          if (spr) {
            const sx = pt.x - drawSize * 0.50;
            const sy = spr3d ? (pt.y + th * 0.14 - drawSize * 0.72) : (pt.y + th * 0.40 - drawSize);
            ctx.drawImage(spr, sx, sy, drawSize, drawSize);
          }
        }
      }
    };

    drawAlbedoBuffer(cOld, oldSeason);
    drawAlbedoBuffer(cNew, newSeason);

    // Normal 畫布預設填充正面中性法線 #8080FF（地面與非 3D 建築）
    const nCtx = cNrm.getContext('2d');
    nCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    nCtx.fillStyle = '#8080FF';
    nCtx.fillRect(0, 0, cssW, cssH);
    applyCamTransform(nCtx);

    // Emissive 畫布預設填充零光底色，並先疊入 2D 城牆角樓與城門火盆夜燈貼圖
    const eCtx = cEmi.getContext('2d');
    eCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    eCtx.fillStyle = 'rgb(0, 0, 0)';
    eCtx.fillRect(0, 0, cssW, cssH);
    applyCamTransform(eCtx);

    const dims = getCityGridDims(city.level);
    const refBg = loadAsset(SEASON_BG_PATHS[0].key, SEASON_BG_PATHS[0].src);
    const cl = computeCourtyardLayout(cssW, cssH, dims, refBg);
    const { tw, th, originX: ox, originY: oy, dx: bgDx, dy: bgDy, dw: bgDw, dh: bgDh } = cl;
    const toPt = (r, c) => ({ x: ox + (c - r) * (tw / 2), y: oy + (c + r) * (th / 2) });

    const wallEmi = loadAsset('city_walls_emissive', './assets/city_walls_emissive.webp');
    if (wallEmi) {
      eCtx.save();
      eCtx.globalCompositeOperation = 'lighter';
      eCtx.drawImage(wallEmi, bgDx, bgDy, bgDw, bgDh);
      eCtx.restore();
    }

    // 第 5 張離屏緩衝：所有建築（含 2D 與 3D）的 Alpha 剪影遮罩，供動態長影與防建築自遮使用
    const mCtx = cMask.getContext('2d');
    applyCamTransform(mCtx);

    for (let sum = 0; sum <= dims.rows + dims.cols - 2; sum++) {
      for (let r = 0; r < dims.rows; r++) {
        const c = sum - r;
        if (c < 0 || c >= dims.cols) continue;
        const cell = city.grid[r]?.[c];
        if (!cell) continue;
        const pt = toPt(r, c);
        const isHall = cell.type === 'hall';
        const isSpecial = cell.type === 'special';
        const specMeta = isSpecial ? SPECIAL_BUILDINGS[city.id] : null;
        const use3d = getBuildingRenderMode() === '3d';
        const key3d = use3d ? get3dKeyForCell(city, cell) : null;
        const spr3d = key3d ? loadAsset(`3d_${key3d}_albedo`, BLD_3D_PATHS[key3d].albedo) : null;
        const sprKey = isHall ? 'hall' : (isSpecial ? (specMeta?.spriteKey || 'wonder_military') : cell.type);
        const sprAny = spr3d || loadAsset(sprKey, BLD_SPRITE_PATHS[sprKey]);
        const scaleMult = spr3d
          ? get3dScaleMult(city, cell, isHall, isSpecial)
          : (isHall ? 0.96 : (isSpecial ? 1.06 : (0.76 + (cell.level - 1) * 0.04)));
        const drawSize = tw * scaleMult;
        const sx = pt.x - drawSize * 0.50;
        const sy = spr3d ? (pt.y + th * 0.14 - drawSize * 0.72) : (pt.y + th * 0.40 - drawSize);

        if (sprAny) mCtx.drawImage(sprAny, sx, sy, drawSize, drawSize);

        if (key3d) {
          const nImg = loadAsset(`3d_${key3d}_normal`, BLD_3D_PATHS[key3d].normal);
          const eImg = loadAsset(`3d_${key3d}_emissive`, BLD_3D_PATHS[key3d].emissive);
          if (nImg) nCtx.drawImage(nImg, sx, sy, drawSize, drawSize);
          if (eImg) {
            eCtx.save();
            eCtx.globalCompositeOperation = 'lighter';
            eCtx.drawImage(eImg, sx, sy, drawSize, drawSize);
            eCtx.restore();
          }
        } else {
          // 2D 手繪建築於墨夜階段繪製程序化暖燈光暈，確保 2D 模式同樣享有完整點燈演出
          let glowScale = 0.95;
          let midRgb = '255, 122, 26';
          if (isHall || isSpecial) {
            glowScale = 1.25;
          } else if (cell.type === 'forge' || cell.type === 'beacon') {
            glowScale = 1.15;
            midRgb = '255, 94, 26';
          } else if (cell.type === 'farm' || cell.type === 'waterwheel') {
            glowScale = 0.50;
          }
          const cx = pt.x;
          const cy = pt.y - drawSize * 0.18;
          const rad = Math.max(8, drawSize * 0.28 * glowScale);
          const gGrad = eCtx.createRadialGradient(cx, cy, rad * 0.06, cx, cy, rad);
          gGrad.addColorStop(0.0, 'rgba(255, 243, 176, 0.90)');
          gGrad.addColorStop(0.48, `rgba(${midRgb}, 0.45)`);
          gGrad.addColorStop(1.0, `rgba(${midRgb}, 0.0)`);
          eCtx.save();
          eCtx.globalCompositeOperation = 'lighter';
          eCtx.fillStyle = gGrad;
          eCtx.beginPath();
          eCtx.arc(cx, cy, rad, 0, Math.PI * 2);
          eCtx.fill();
          eCtx.restore();
        }
      }
    }

    return { albedoOld: cOld, albedoNew: cNew, normal: cNrm, emissive: cEmi, buildingMask: cMask, cssW, cssH };
  }

  return { render, setHover, setPreBuildType, screenToGrid, triggerBuildFx, renderTransitionBuffers, setCamera, getCamera, resetCamera, zoomAt, stop };
}

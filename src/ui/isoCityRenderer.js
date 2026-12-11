/**
 * 2.5D 斜俯視角（Isometric）城鎮全景 Canvas 渲染器（v1.1 完整美術版）
 * 結合水墨城郊全景底圖 + 9 座去背 2.5D 等距古建築素材 + 頂層獨立銘牌繪製（零 Emoji、零遮字）
 */
import { BUILDINGS, FACTIONS, SPECIAL_BUILDINGS } from '../config/data.js';
import { getCityGridDims } from '../engine/gameState.js';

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
};

export function createIsoCityRenderer(canvas) {
  let layout = { originX: 0, originY: 0, tw: 74, th: 38, rows: 3, cols: 3 };
  let lastCity = null;

  // 預載城郊全景底圖與 9 座 2.5D 古建築透明素材
  const imgCache = new Map();
  function loadAsset(key, src) {
    if (typeof Image === 'undefined') return null;
    if (!imgCache.has(key)) {
      const im = new Image();
      im.onload = () => {
        if (lastCity) render(lastCity);
      };
      im.src = src;
      imgCache.set(key, im);
    }
    const im = imgCache.get(key);
    return im && im.complete && im.naturalWidth > 0 ? im : null;
  }

  // 主動觸發預載
  loadAsset('city-bg', './assets/city-bg.webp');
  for (const [k, p] of Object.entries(BLD_SPRITE_PATHS)) {
    loadAsset(k, p);
  }

  function isoToScreen(r, c) {
    return {
      x: layout.originX + (c - r) * (layout.tw / 2),
      y: layout.originY + (c + r) * (layout.th / 2),
    };
  }

  function screenToGrid(px, py) {
    const dx = px - layout.originX;
    const dy = py - layout.originY;
    const c = Math.floor((dx / (layout.tw / 2) + dy / (layout.th / 2)) / 2 + 0.5);
    const r = Math.floor((dy / (layout.th / 2) - dx / (layout.tw / 2)) / 2 + 0.5);
    if (r >= 0 && r < layout.rows && c >= 0 && c < layout.cols) {
      return { r, c };
    }
    return null;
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

  function drawLevelBadge(ctx, cx, cy, text, accentColor = '#d4a853') {
    ctx.save();
    ctx.font = 'bold 10px -apple-system, "Noto Sans TC", sans-serif';
    const w = Math.max(30, ctx.measureText(text).width + 10);
    const h = 16;
    const x = cx - w / 2;
    const y = cy - h / 2;
    ctx.fillStyle = 'rgba(22, 14, 9, 0.88)';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  function render(city) {
    if (!city) return;
    lastCity = city;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(300, Math.round(rect.width));
    const H = Math.max(260, Math.round(rect.height));
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dims = getCityGridDims(city.level);
    const span = Math.max(dims.rows, dims.cols);
    const tw = Math.min(94, Math.floor((W * 0.82) / span));
    const th = Math.round(tw * 0.52);

    layout = {
      originX: W / 2 + (dims.rows - dims.cols) * (tw / 4),
      originY: H * 0.53 - ((dims.rows + dims.cols - 2) * th) / 4,
      tw,
      th,
      rows: dims.rows,
      cols: dims.cols,
    };

    // 1. 繪製城郊 2.5D 水墨全景底圖（cover 模式）
    const bgImg = loadAsset('city-bg', './assets/city-bg.webp');
    if (bgImg) {
      const ir = bgImg.naturalWidth / bgImg.naturalHeight;
      const cr = W / H;
      let dw = W, dh = H, dx = 0, dy = 0;
      if (cr > ir) {
        dh = W / ir;
        dy = (H - dh) / 2;
      } else {
        dw = H * ir;
        dx = (W - dw) / 2;
      }
      ctx.drawImage(bgImg, dx, dy, dw, dh);
      // 柔和暗角讓中央城區聚焦
      const vig = ctx.createRadialGradient(W / 2, H * 0.54, W * 0.18, W / 2, H * 0.54, Math.max(W, H) * 0.68);
      vig.addColorStop(0, 'rgba(20, 14, 9, 0.04)');
      vig.addColorStop(1, 'rgba(16, 11, 7, 0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#3a4230');
      grad.addColorStop(1, '#22281c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. 繪製城牆青石底座框線（不遮擋建築與文字）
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
    ctx.fillStyle = 'rgba(42, 34, 24, 0.46)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 168, 83, 0.72)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // 3. 繪製每一格菱形地塊（空格呈現柔和可建青石格＋細緻十字標記）
    for (let r = 0; r < dims.rows; r++) {
      for (let c = 0; c < dims.cols; c++) {
        const pt = isoToScreen(r, c);
        const cell = city.grid[`${r},${c}`];
        const fill = cell
          ? 'rgba(54, 43, 31, 0.55)'
          : 'rgba(244, 231, 203, 0.14)';
        const stroke = cell
          ? 'rgba(212, 168, 83, 0.48)'
          : 'rgba(244, 231, 203, 0.42)';
        drawDiamond(ctx, pt.x, pt.y, tw - 3, th - 2, fill, stroke, 1.2);

        if (!cell) {
          // 空地優雅鎏金「＋」建地標記
          ctx.save();
          ctx.strokeStyle = 'rgba(246, 213, 122, 0.65)';
          ctx.lineWidth = 1.6;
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

    // 4. 由後往前（等距深度排序）繪製 2.5D 古建築精細素材
    const facColor = FACTIONS[city.owner]?.color || '#d4a853';
    const badgesToDraw = [];

    for (let sum = 0; sum <= dims.rows + dims.cols - 2; sum++) {
      for (let r = 0; r < dims.rows; r++) {
        const c = sum - r;
        if (c < 0 || c >= dims.cols) continue;
        const cell = city.grid[`${r},${c}`];
        if (!cell) continue;
        const pt = isoToScreen(r, c);

        // 地面柔和投影
        ctx.save();
        ctx.fillStyle = 'rgba(15, 10, 6, 0.36)';
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y + th * 0.1, tw * 0.34, th * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const isHall = cell.type === 'hall';
        const sprKey = isHall ? 'hall' : cell.type;
        const spr = loadAsset(sprKey, BLD_SPRITE_PATHS[sprKey]);

        const scaleMult = isHall ? 1.18 : (0.94 + (cell.level - 1) * 0.06);
        const drawSize = tw * scaleMult;

        if (spr) {
          const sx = pt.x - drawSize / 2;
          const sy = pt.y + th * 0.42 - drawSize;
          ctx.drawImage(spr, sx, sy, drawSize, drawSize);
        } else {
          // 圖片載入瞬間的極簡幾何佔位（無 Emoji）
          drawDiamond(ctx, pt.x, pt.y - 6, tw * 0.6, th * 0.6, isHall ? facColor : '#8c6b2d', '#f6d57a', 1.4);
        }

        if (isHall) {
          badgesToDraw.push({
            x: pt.x,
            y: pt.y + th * 0.34,
            text: `主府 Lv.${city.level}`,
            accent: facColor,
          });
        } else {
          const b = BUILDINGS[cell.type];
          badgesToDraw.push({
            x: pt.x,
            y: pt.y + th * 0.34,
            text: `${b ? b.name : ''} Lv.${cell.level}`,
            accent: cell.level >= 3 ? '#fde047' : '#d4a853',
          });
        }
      }
    }

    // 5. 頂層獨立繪製所有銘牌標籤（永遠位於建築最上層，絕不被遮字！）
    for (const bd of badgesToDraw) {
      drawLevelBadge(ctx, bd.x, bd.y, bd.text, bd.accent);
    }

    // 若城池已達 Lv.3，於底部中央顯示專屬名城建築橫幅
    if (city.level >= 3 && SPECIAL_BUILDINGS[city.id]) {
      const spec = SPECIAL_BUILDINGS[city.id];
      drawLevelBadge(ctx, W / 2, H - 18, `名城專屬：${spec.name}`, '#fde047');
    }
  }

  return { render, screenToGrid };
}

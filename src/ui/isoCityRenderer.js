/**
 * 2.5D 斜俯視角（Isometric）城鎮全景 Canvas 渲染器（Thronefall 偽立體幾何風格）
 * 支援 3×3 / 4×3 / 4×4 菱形地塊、外環中式城牆護城河、8 種通用建築與點擊命中反算
 */
import { BUILDINGS, FACTIONS, SPECIAL_BUILDINGS } from '../config/data.js';
import { getCityGridDims } from '../engine/gameState.js';

export function createIsoCityRenderer(canvas) {
  let layout = { originX: 0, originY: 0, tw: 68, th: 36, rows: 3, cols: 3 };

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

  function drawDiamond(ctx, cx, cy, tw, th, fill, stroke, lineW = 1.5) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - th / 2);
    ctx.lineTo(cx + tw / 2, cy);
    ctx.lineTo(cx, cy + th / 2);
    ctx.lineTo(cx - tw / 2, cy);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineW; ctx.stroke(); }
  }

  function drawIsoBox(ctx, cx, cy, w, d, h, topCol, leftCol, rightCol) {
    const hw = w / 2;
    const hd = d / 2;
    // Left face
    ctx.beginPath();
    ctx.moveTo(cx - hw, cy - h);
    ctx.lineTo(cx, cy + hd - h);
    ctx.lineTo(cx, cy + hd);
    ctx.lineTo(cx - hw, cy);
    ctx.closePath();
    ctx.fillStyle = leftCol;
    ctx.fill();
    // Right face
    ctx.beginPath();
    ctx.moveTo(cx + hw, cy - h);
    ctx.lineTo(cx, cy + hd - h);
    ctx.lineTo(cx, cy + hd);
    ctx.lineTo(cx + hw, cy);
    ctx.closePath();
    ctx.fillStyle = rightCol;
    ctx.fill();
    // Top face
    ctx.beginPath();
    ctx.moveTo(cx, cy - hd - h);
    ctx.lineTo(cx + hw, cy - h);
    ctx.lineTo(cx, cy + hd - h);
    ctx.lineTo(cx - hw, cy - h);
    ctx.closePath();
    ctx.fillStyle = topCol;
    ctx.fill();
  }

  function drawPagodaRoof(ctx, cx, cy, w, d, baseH, peakH, color) {
    const hw = w / 2;
    const hd = d / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - baseH - peakH);
    ctx.lineTo(cx + hw * 1.15, cy - baseH);
    ctx.lineTo(cx, cy + hd * 1.15 - baseH);
    ctx.lineTo(cx - hw * 1.15, cy - baseH);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,235,175,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function render(city, selectedSlot = null) {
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

    const dims = getCityGridDims(city.level);
    const gridSpan = dims.rows + dims.cols;
    const tw = Math.min(W * 0.78 / (gridSpan / 2), H * 0.78 / (gridSpan / 2) * 1.85);
    const th = tw * 0.52;
    const totalH = (dims.rows + dims.cols) * (th / 2);
    const originX = W / 2 + (dims.rows - dims.cols) * (tw / 4);
    const originY = (H - totalH) / 2 + th * 0.78;
    layout = { originX, originY, tw, th, rows: dims.rows, cols: dims.cols };

    // 背景：古風青綠草地＋水墨暈染
    const bgGrad = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, Math.max(W, H) * 0.75);
    bgGrad.addColorStop(0, '#364935');
    bgGrad.addColorStop(1, '#1d271e');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 外環護城河（菱形大框）
    const pTop = isoToScreen(-0.7, -0.7);
    const pRight = isoToScreen(-0.7, dims.cols - 0.3);
    const pBot = isoToScreen(dims.rows - 0.3, dims.cols - 0.3);
    const pLeft = isoToScreen(dims.rows - 0.3, -0.7);

    // 護城河水帶
    ctx.beginPath();
    ctx.moveTo(pTop.x, pTop.y - 10);
    ctx.lineTo(pRight.x + 16, pRight.y);
    ctx.lineTo(pBot.x, pBot.y + 12);
    ctx.lineTo(pLeft.x - 16, pLeft.y);
    ctx.closePath();
    ctx.fillStyle = '#244b5a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(125,211,252,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 城牆基座
    ctx.beginPath();
    ctx.moveTo(pTop.x, pTop.y + 2);
    ctx.lineTo(pRight.x + 4, pRight.y);
    ctx.lineTo(pBot.x, pBot.y - 2);
    ctx.lineTo(pLeft.x - 4, pLeft.y);
    ctx.closePath();
    ctx.fillStyle = '#4a3d31';
    ctx.fill();
    ctx.strokeStyle = '#a89070';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 依 Y 軸深度排序繪製地塊與建築
    const facColor = (FACTIONS[city.owner] || FACTIONS.neutral).color;
    for (let r = 0; r < dims.rows; r++) {
      for (let c = 0; c < dims.cols; c++) {
        const pt = isoToScreen(r, c);
        const key = `${r},${c}`;
        const cell = city.grid[key];
        const isSel = selectedSlot && selectedSlot.r === r && selectedSlot.c === c;
        const isAdjToSel = selectedSlot && (Math.abs(selectedSlot.r - r) + Math.abs(selectedSlot.c - c) === 1);

        // 地塊底面
        const baseFill = cell
          ? (cell.type === 'hall' ? '#5c4732' : '#4a5a3a')
          : '#3d4f32';
        drawDiamond(ctx, pt.x, pt.y, tw - 3, th - 2, baseFill, isSel ? '#fde047' : (isAdjToSel ? 'rgba(253,224,71,0.55)' : 'rgba(212,168,83,0.28)'), isSel ? 2.5 : 1.2);

        if (!cell) {
          // 空地＋淡雅加號提示
          ctx.fillStyle = isSel ? '#fde047' : 'rgba(244,231,203,0.35)';
          ctx.font = `bold ${Math.round(tw * 0.22)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('+', pt.x, pt.y);
          continue;
        }

        // 落地橢圓陰影
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y + 2, tw * 0.28, th * 0.24, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fill();

        if (cell.type === 'hall') {
          // 主府（隨城池等級長高，Lv.3 綻放金光與專屬建築旗幟）
          const h = 14 + city.level * 6;
          drawIsoBox(ctx, pt.x, pt.y + 2, tw * 0.56, th * 0.56, h, '#d4a853', '#6b4c35', '#4c3424');
          drawPagodaRoof(ctx, pt.x, pt.y + 2, tw * 0.58, th * 0.58, h, 14 + city.level * 2, facColor);
          ctx.fillStyle = '#fef3c7';
          ctx.font = `bold ${Math.max(10, Math.round(tw * 0.16))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(`主府 Lv.${city.level}`, pt.x, pt.y - h - 16);
          if (city.level >= 3 && SPECIAL_BUILDINGS[city.id]) {
            ctx.fillStyle = '#fde047';
            ctx.font = `bold ${Math.max(9, Math.round(tw * 0.13))}px sans-serif`;
            ctx.fillText(`★${SPECIAL_BUILDINGS[city.id].name}`, pt.x, pt.y - h - 28);
          }
        } else {
          const b = BUILDINGS[cell.type];
          const bh = 8 + cell.level * 5;
          if (cell.type === 'farm') {
            // 良田：金黃麥浪紋理
            drawDiamond(ctx, pt.x, pt.y - 2, tw * 0.72, th * 0.68, '#a16207', '#eab308', 1.2);
            drawDiamond(ctx, pt.x, pt.y - 4, tw * 0.52, th * 0.48, '#ca8a04', '#fde047', 1);
          } else {
            drawIsoBox(ctx, pt.x, pt.y + 2, tw * 0.46, th * 0.46, bh, b.color, '#5c4033', '#3e2920');
            drawPagodaRoof(ctx, pt.x, pt.y + 2, tw * 0.48, th * 0.48, bh, 10, b.roof);
          }
          // 圖示與星標
          ctx.font = `${Math.max(12, Math.round(tw * 0.22))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(b.icon, pt.x, pt.y - bh - 5);

          ctx.fillStyle = '#fde047';
          ctx.font = `bold ${Math.max(9, Math.round(tw * 0.13))}px sans-serif`;
          ctx.fillText('★'.repeat(cell.level), pt.x, pt.y + th * 0.24);
        }
      }
    }

    // 四角瞭望塔
    const corners = [pTop, pRight, pBot, pLeft];
    for (const cp of corners) {
      drawIsoBox(ctx, cp.x, cp.y, 16, 10, 14, '#a89070', '#6b5b49', '#4a3d31');
      drawPagodaRoof(ctx, cp.x, cp.y, 18, 12, 14, 7, facColor);
    }
  }

  return { render, screenToGrid };
}

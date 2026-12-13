/**
 * 統一古風鎏金單色 SVG 圖示庫（全遊戲零 Emoji）
 */

const SVG_BASE = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

const PATHS = {
  gold: '<circle cx="12" cy="12" r="9"/><rect x="9.5" y="9.5" width="5" height="5" rx="0.5"/>',
  food: '<path d="M12 21V9"/><path d="M12 13c-3 0-5-2-5-5 3 0 5 2 5 5Z"/><path d="M12 11c3 0 5-2 5-5-3 0-5 2-5 5Z"/><path d="M12 17c-2.5 0-4.2-1.5-4.2-4 2.5 0 4.2 1.5 4.2 4Z"/><path d="M12 15c2.5 0 4.2-1.5 4.2-4-2.5 0-4.2 1.5-4.2 4Z"/>',
  ap: '<path d="M13 2L4.5 13h6.5l-1 9 9.5-11h-6.5l0-9Z"/>',
  city: '<path d="M3 10l9-6 9 6"/><path d="M5 10v9h14v-9"/><path d="M9 19v-5h6v5"/><path d="M2 19h20"/>',
  roster: '<circle cx="9" cy="8" r="3.5"/><path d="M3 19c0-3.2 2.7-5.5 6-5.5s6 2.3 6 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5c2.4.4 4.5 2 4.5 4.5"/>',
  scroll: '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8 9h7"/><path d="M8 13h7"/><path d="M8 17h4"/>',
  soundOn: '<path d="M11 5L6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
  soundOff: '<path d="M11 5L6 9H3v6h3l5 4V5Z"/><path d="M21 9l-6 6"/><path d="M15 9l6 6"/>',
  sword: '<path d="M19 4l-9 9"/><path d="M15 4h4v4"/><path d="M7 11l6 6"/><path d="M5 19l4-4"/><path d="M4 17l3 3"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3Z"/>',
  agro: '<path d="M4 18h16"/><path d="M12 18V8"/><path d="M12 12c-3 0-5-2-5-5 3 0 5 2 5 5Z"/><path d="M12 10c3 0 5-2 5-5-3 0-5 2-5 5Z"/>',
  mil: '<path d="M6 20L18 4"/><path d="M18 20L6 4"/><path d="M14 4h4v4"/><path d="M10 4H6v4"/>',
  upgrade: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/><path d="M5 20h14"/>',
  troops: '<path d="M4 20V5"/><path d="M4 6h12l-2.5 3.5L16 13H4"/>',
  next: '<path d="M5 5l8 7-8 7V5Z"/><path d="M15 5l6 7-6 7V5Z"/>',
  back: '<path d="M15 18l-6-6 6-6"/><path d="M9 12h11"/>',
  close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  flag: '<path d="M5 21V4"/><path d="M5 5h13l-3 4 3 4H5"/>',
  crown: '<path d="M3 18h18l-1.5-9-4.5 4-3-6-3 6-4.5-4L3 18Z"/>',
  expand: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4"/>',
  flame: '<path d="M12 2c2 3 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4.5 2.5-6 0 2 1 3 2 3.5C11 7 11 4 12 2Z"/>',
  home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/>',
  volume2: '<path d="M11 5L6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
  volumeX: '<path d="M11 5L6 9H3v6h3l5 4V5Z"/><path d="M21 9l-6 6"/><path d="M15 9l6 6"/>',
  swords: '<path d="M6 20L18 4"/><path d="M18 20L6 4"/><path d="M14 4h4v4"/><path d="M10 4H6v4"/>',
  castle: '<path d="M3 10l9-6 9 6"/><path d="M5 10v9h14v-9"/><path d="M9 19v-5h6v5"/><path d="M2 19h20"/>',
  coins: '<circle cx="12" cy="12" r="9"/><rect x="9.5" y="9.5" width="5" height="5" rx="0.5"/>',
  wheat: '<path d="M12 21V9"/><path d="M12 13c-3 0-5-2-5-5 3 0 5 2 5 5Z"/><path d="M12 11c3 0 5-2 5-5-3 0-5 2-5 5Z"/>',
  zap: '<path d="M13 2L4.5 13h6.5l-1 9 9.5-11h-6.5l0-9Z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 19c0-3.2 2.7-5.5 6-5.5s6 2.3 6 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5c2.4.4 4.5 2 4.5 4.5"/>',
  repeat: '<path d="M4 9h14l-3.5-3.5"/><path d="M20 15H6l3.5 3.5"/>',
  fastForward: '<path d="M5 5l8 7-8 7V5Z"/><path d="M15 5l6 7-6 7V5Z"/>',
  arrowLeft: '<path d="M15 18l-6-6 6-6"/><path d="M9 12h11"/>',
  transfer: '<path d="M4 9h14l-3.5-3.5"/><path d="M20 15H6l3.5 3.5"/>',
};

export function icon(name, size = 15) {
  const p = PATHS[name] || '';
  return `<svg class="ui-ico" width="${size}" height="${size}" ${SVG_BASE}>${p}</svg>`;
}

/**
 * 大地圖專用：極簡古風城樓圖騰 SVG（依勢力著色，無白框、無文字雜訊）
 */
export function cityPinSvg(fillColor, isCapital = false, isBoss = false) {
  const rim = isBoss ? '#fde047' : isCapital ? '#f6d57a' : '#e7d3a8';
  const size = isBoss ? 34 : isCapital ? 30 : 26;
  return `
    <svg class="city-pin-svg" width="${size}" height="${size}" viewBox="0 0 36 36" aria-hidden="true">
      <defs>
        <filter id="pinShadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-color="#000" flood-opacity="0.65"/>
        </filter>
      </defs>
      <g filter="url(#pinShadow)">
        <circle cx="18" cy="18" r="14" fill="${fillColor}" stroke="${rim}" stroke-width="${isBoss || isCapital ? 2.4 : 1.8}"/>
        <path d="M9 16.5L18 10.5L27 16.5H24.5V24.5H11.5V16.5H9Z" fill="#1c130d" fill-opacity="0.88" stroke="${rim}" stroke-width="1.3" stroke-linejoin="round"/>
        <rect x="15.5" y="19" width="5" height="5.5" fill="${rim}"/>
        ${isBoss ? '<circle cx="18" cy="7.5" r="2.2" fill="#fde047"/>' : ''}
      </g>
    </svg>
  `;
}

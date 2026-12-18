// ================= 動態四季光影過場渲染器（Transient WebGL2 Shader） =================
// 平時內城維持純 2D Canvas（零閒置 WebGL 開銷）；僅在換季 1.2s（或精簡 0.45s）啟用單一復用畫布。
// 支援 WebGL2 -> WebGL1 -> 2D Canvas 自動降級，結束立即釋放暫存紋理防 iOS Safari VRAM 洩漏。

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 vUv;

uniform sampler2D uAlbedoOld;
uniform sampler2D uAlbedoNew;
uniform sampler2D uNormal;
uniform sampler2D uEmissive;

uniform vec2 uTexelSize;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uAmbientGain;
uniform float uEmissiveGain;
uniform float uSeasonMix;
uniform float uRimStrength;

void main() {
  vec4 albOld = texture2D(uAlbedoOld, vUv);
  vec4 albNew = texture2D(uAlbedoNew, vUv);
  vec3 albedo = mix(albOld.rgb, albNew.rgb, uSeasonMix);
  float alpha = mix(albOld.a, albNew.a, uSeasonMix);

  // View-Space Normal: #8080FF -> (0, 0, +1) 正面朝鏡頭
  vec3 nSample = texture2D(uNormal, vUv).rgb;
  vec3 N = normalize(nSample * 2.0 - 1.0);
  vec3 L = normalize(uSunDir);

  float ndotl = max(dot(N, L), 0.0);
  // 建築垂直立面判斷：地面法線接近 (0,0,1)，立體建築側面 z 較小
  float isGeo = clamp((0.97 - N.z) * 12.0, 0.0, 1.0);

  // 柔和 Lambertian + 低角度暖金輪廓邊光
  float wrap = max((dot(N, L) + 0.25) / 1.25, 0.0);
  float diff = mix(ndotl, wrap, 0.32);

  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  float rim = pow(clamp(1.0 - max(dot(N, viewDir), 0.0), 0.0, 1.0), 2.4) * isGeo;
  float rimMask = clamp(0.45 + 0.55 * max(L.x * -N.x + L.y * -N.y, 0.0), 0.0, 1.0);
  vec3 rimLight = uSunColor * rim * rimMask * uRimStrength;

  // 5-tap 柔和夜燈暈光（不超出暗場對比）
  vec3 emC = texture2D(uEmissive, vUv).rgb;
  vec3 emL = texture2D(uEmissive, vUv + vec2(-uTexelSize.x * 2.5, 0.0)).rgb;
  vec3 emR = texture2D(uEmissive, vUv + vec2( uTexelSize.x * 2.5, 0.0)).rgb;
  vec3 emU = texture2D(uEmissive, vUv + vec2(0.0, -uTexelSize.y * 2.5)).rgb;
  vec3 emD = texture2D(uEmissive, vUv + vec2(0.0,  uTexelSize.y * 2.5)).rgb;
  vec3 emissive = emC * 0.72 + (emL + emR + emU + emD) * 0.16;

  vec3 ambient = uAmbientColor * uAmbientGain;
  vec3 direct = uSunColor * diff * 0.88;
  // 基礎光量維持平衡：正午接近原圖亮度，日落偏橙紫，墨夜低調深藍
  vec3 lit = albedo * (ambient + direct) + rimLight * 0.35 + emissive * uEmissiveGain;

  gl_FragColor = vec4(clamp(lit, 0.0, 1.0), alpha);
}
`;

const STORAGE_REDUCED_KEY = 'inksteel_reduced_season_fx';

export function isReducedSeasonFx() {
  try {
    return localStorage.getItem(STORAGE_REDUCED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setReducedSeasonFx(val) {
  try {
    localStorage.setItem(STORAGE_REDUCED_KEY, val ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpVec3(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hexToNormRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16) / 255,
    parseInt(h.slice(2, 4), 16) / 255,
    parseInt(h.slice(4, 6), 16) / 255,
  ];
}

// 計算 2.60s（正規化 progress 0..1）的光影關鍵影格
function sampleLightingState(p) {
  const SUN_DAY = hexToNormRgb('#FFF2DC');
  const SUN_SUNSET = hexToNormRgb('#FF7E36');
  const SUN_NIGHT = hexToNormRgb('#1E2D4A').map((v) => v * 0.18);
  const SUN_DAWN = hexToNormRgb('#FFCA6B');

  const AMB_DAY = hexToNormRgb('#9AA8B8');
  const AMB_SUNSET = hexToNormRgb('#4A3548');
  const AMB_NIGHT = hexToNormRgb('#162238');

  const DIR_DAY = [-0.60, 0.70, 0.55];
  const DIR_SUNSET = [0.85, 0.25, 0.18];
  const DIR_NIGHT = [0.00, 0.10, 0.05];
  const DIR_DAWN = [-0.85, 0.30, 0.15];

  // Phase 1: Sunset   0.00–0.75s -> p = 0.000..0.288
  // Phase 2: InkNight 0.75–1.35s -> p = 0.288..0.519 (BG swap 0.95–1.25s -> 0.365..0.481)
  // Phase 3: Sunrise  1.35–2.05s -> p = 0.519..0.788
  // Phase 4: DayHold  2.05–2.60s -> p = 0.788..1.000 (維持全亮白天，等待書法標題暫留後漸淡)
  const seasonMix = smoothstep(0.365, 0.481, p);
  let sunDir, sunColor, ambColor, ambGain, emissiveGain, rimStrength;

  if (p < 0.288) {
    const k = smoothstep(0.0, 0.288, p);
    sunDir = lerpVec3(DIR_DAY, DIR_SUNSET, k);
    sunColor = lerpVec3(SUN_DAY, SUN_SUNSET, k);
    ambColor = lerpVec3(AMB_DAY, AMB_SUNSET, k);
    ambGain = lerp(0.65, 0.36, k);
    emissiveGain = lerp(0.0, 0.40, k);
    rimStrength = lerp(0.0, 0.55, Math.sin(k * Math.PI));
  } else if (p < 0.519) {
    const k = (p - 0.288) / (0.519 - 0.288);
    if (k < 0.5) {
      const m = smoothstep(0.0, 0.5, k);
      sunDir = lerpVec3(DIR_SUNSET, DIR_NIGHT, m);
      sunColor = lerpVec3(SUN_SUNSET, SUN_NIGHT, m);
      ambColor = lerpVec3(AMB_SUNSET, AMB_NIGHT, m);
      ambGain = lerp(0.36, 0.23, m);
      emissiveGain = lerp(0.40, 1.42, m);
      rimStrength = lerp(0.28, 0.08, m);
    } else {
      const m = smoothstep(0.5, 1.0, k);
      sunDir = lerpVec3(DIR_NIGHT, DIR_DAWN, m);
      sunColor = lerpVec3(SUN_NIGHT, SUN_DAWN, m);
      ambColor = lerpVec3(AMB_NIGHT, AMB_SUNSET, m * 0.4);
      ambGain = lerp(0.23, 0.42, m);
      emissiveGain = lerp(1.42, 0.85, m);
      rimStrength = lerp(0.08, 0.50, m);
    }
  } else if (p < 0.788) {
    const k = smoothstep(0.519, 0.788, p);
    sunDir = lerpVec3(DIR_DAWN, DIR_DAY, k);
    sunColor = lerpVec3(SUN_DAWN, SUN_DAY, k);
    ambColor = lerpVec3(lerpVec3(AMB_NIGHT, AMB_SUNSET, 0.4), AMB_DAY, k);
    ambGain = lerp(0.42, 0.65, k);
    emissiveGain = lerp(0.85, 0.0, k);
    rimStrength = lerp(0.50, 0.0, k);
  } else {
    sunDir = DIR_DAY;
    sunColor = SUN_DAY;
    ambColor = AMB_DAY;
    ambGain = 0.65;
    emissiveGain = 0.0;
    rimStrength = 0.0;
  }

  return { sunDir, sunColor, ambColor, ambGain, emissiveGain, seasonMix, rimStrength };
}

// 單例復用池（最多 1 個暫時性 WebGL 上下文，平時隱藏）
const pool = {
  glCanvas: null,
  gl: null,
  program: null,
  posBuffer: null,
  uniforms: null,
  webglFailed: false,
  activeRaf: 0,
  activeCleanup: null,
};

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function ensureGlPipeline() {
  if (pool.webglFailed) return null;
  if (pool.gl && pool.program && !pool.gl.isContextLost()) {
    return pool;
  }
  const canvas = pool.glCanvas || document.createElement('canvas');
  canvas.className = 'season-webgl-overlay';
  const glOpts = { alpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'default' };
  const gl = canvas.getContext('webgl2', glOpts) || canvas.getContext('webgl', glOpts);
  if (!gl) {
    pool.webglFailed = true;
    return null;
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    pool.webglFailed = true;
    return null;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    pool.webglFailed = true;
    return null;
  }

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  pool.glCanvas = canvas;
  pool.gl = gl;
  pool.program = prog;
  pool.posBuffer = buf;
  pool.uniforms = {
    uAlbedoOld: gl.getUniformLocation(prog, 'uAlbedoOld'),
    uAlbedoNew: gl.getUniformLocation(prog, 'uAlbedoNew'),
    uNormal: gl.getUniformLocation(prog, 'uNormal'),
    uEmissive: gl.getUniformLocation(prog, 'uEmissive'),
    uTexelSize: gl.getUniformLocation(prog, 'uTexelSize'),
    uSunDir: gl.getUniformLocation(prog, 'uSunDir'),
    uSunColor: gl.getUniformLocation(prog, 'uSunColor'),
    uAmbientColor: gl.getUniformLocation(prog, 'uAmbientColor'),
    uAmbientGain: gl.getUniformLocation(prog, 'uAmbientGain'),
    uEmissiveGain: gl.getUniformLocation(prog, 'uEmissiveGain'),
    uSeasonMix: gl.getUniformLocation(prog, 'uSeasonMix'),
    uRimStrength: gl.getUniformLocation(prog, 'uRimStrength'),
  };
  return pool;
}

function createTextureFromSource(gl, source) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  return tex;
}

export function cancelActiveSeasonTransition() {
  if (pool.activeRaf) {
    cancelAnimationFrame(pool.activeRaf);
    pool.activeRaf = 0;
  }
  if (typeof pool.activeCleanup === 'function') {
    const fn = pool.activeCleanup;
    pool.activeCleanup = null;
    fn(true);
  }
}

/**
 * 播放 1.2s（或精簡 0.45s）動態四季光影過場。
 * 內含：日落掃影 -> 墨夜點燈與背景無縫切換 + 書法標題朱印 -> 日出破曉。
 */
export function playSeasonTransition({
  container,
  buffers,
  seasonTitle,
  seasonSeal,
  seasonSub,
  reduced = isReducedSeasonFx(),
  onSwap,
  onDone,
}) {
  cancelActiveSeasonTransition();
  if (!container || !buffers || !buffers.albedoOld || !buffers.albedoNew) {
    if (typeof onSwap === 'function') onSwap();
    if (typeof onDone === 'function') onDone();
    return;
  }

  const durationMs = reduced ? 900 : 2600;
  const cssW = Math.max(1, container.clientWidth || buffers.cssW || 960);
  const cssH = Math.max(1, container.clientHeight || buffers.cssH || 540);
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  const outW = Math.round(cssW * dpr);
  const outH = Math.round(cssH * dpr);

  // 建立文字覆蓋層（書法季名 + 朱砂篆印）
  const overlay = document.createElement('div');
  overlay.className = 'season-shader-overlay';
  overlay.innerHTML = `
    <div class="season-shader-caption">
      <span class="season-transition-seal">${seasonSeal || '季'}</span>
      <div class="season-transition-text">
        <div class="season-transition-title">${seasonTitle || ''}</div>
        ${seasonSub ? `<div class="season-transition-sub">${seasonSub}</div>` : ''}
      </div>
    </div>
  `;
  const captionEl = overlay.querySelector('.season-shader-caption');
  container.appendChild(overlay);

  const glPool = ensureGlPipeline();
  let textures = [];
  let fallbackCanvas = null;
  let fallbackCtx = null;

  if (glPool) {
    const { gl, glCanvas, program } = glPool;
    glCanvas.width = outW;
    glCanvas.height = outH;
    glCanvas.style.width = `${cssW}px`;
    glCanvas.style.height = `${cssH}px`;
    glCanvas.style.display = 'block';
    overlay.insertBefore(glCanvas, overlay.firstChild);

    gl.viewport(0, 0, outW, outH);
    gl.useProgram(program);

    const texOld = createTextureFromSource(gl, buffers.albedoOld);
    const texNew = createTextureFromSource(gl, buffers.albedoNew);
    const texNrm = createTextureFromSource(gl, buffers.normal);
    const texEmi = createTextureFromSource(gl, buffers.emissive);
    textures = [texOld, texNew, texNrm, texEmi];

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texOld); gl.uniform1i(glPool.uniforms.uAlbedoOld, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texNew); gl.uniform1i(glPool.uniforms.uAlbedoNew, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texNrm); gl.uniform1i(glPool.uniforms.uNormal, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texEmi); gl.uniform1i(glPool.uniforms.uEmissive, 3);
    gl.uniform2f(glPool.uniforms.uTexelSize, 1.0 / Math.max(1, buffers.albedoOld.width), 1.0 / Math.max(1, buffers.albedoOld.height));
  } else {
    // 2D Canvas 自動降級路徑
    fallbackCanvas = document.createElement('canvas');
    fallbackCanvas.className = 'season-webgl-overlay';
    fallbackCanvas.width = outW;
    fallbackCanvas.height = outH;
    fallbackCanvas.style.width = `${cssW}px`;
    fallbackCanvas.style.height = `${cssH}px`;
    fallbackCtx = fallbackCanvas.getContext('2d');
    overlay.insertBefore(fallbackCanvas, overlay.firstChild);
  }

  let swapped = false;
  let finished = false;
  const startTime = performance.now();

  const cleanup = (skipped = false) => {
    if (finished) return;
    finished = true;
    pool.activeCleanup = null;
    if (pool.activeRaf) {
      cancelAnimationFrame(pool.activeRaf);
      pool.activeRaf = 0;
    }
    overlay.removeEventListener('pointerdown', onSkip);
    if (!swapped && typeof onSwap === 'function') {
      swapped = true;
      onSwap();
    }
    if (glPool && textures.length) {
      const { gl, glCanvas } = glPool;
      textures.forEach((tex) => {
        try { gl.deleteTexture(tex); } catch {}
      });
      textures = [];
      glCanvas.style.display = 'none';
      if (glCanvas.parentNode === overlay) {
        overlay.removeChild(glCanvas);
      }
    }
    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    if (typeof onDone === 'function') onDone(skipped);
  };

  const onSkip = (e) => {
    e.stopPropagation();
    cleanup(true);
  };
  overlay.addEventListener('pointerdown', onSkip);
  pool.activeCleanup = cleanup;

  const drawFrame = (p) => {
    const st = sampleLightingState(p);

    // 於墨夜中段 (t≈1.10s, p=0.425) 無縫切換底層 2D Canvas 至新季節，避免結束瞬間閃跳
    if (!swapped && p >= 0.425) {
      swapped = true;
      if (typeof onSwap === 'function') onSwap();
    }

    // 無框書法季名與朱印時序：
    // 0.00–0.85s (p<0.327) 隱藏專心看日落掃影
    // 0.85–1.15s (p=0.327..0.442) 接近全暗緩緩浮現
    // 1.15–2.30s (p=0.442..0.885) 貫穿夜色、破曉並於全亮後暫留 0.25s
    // 2.30–2.60s (p=0.885..1.000) 漸淡消失
    if (captionEl) {
      let capOp = 0;
      if (p < 0.327) capOp = 0;
      else if (p < 0.442) capOp = smoothstep(0.327, 0.442, p);
      else if (p <= 0.885) capOp = 1.0;
      else capOp = 1.0 - smoothstep(0.885, 1.0, p);
      captionEl.style.opacity = capOp.toFixed(3);
      const rise = p < 0.442 ? (1 - capOp) * 7 : 0;
      const scale = 0.97 + 0.03 * smoothstep(0.327, 0.46, p);
      captionEl.style.transform = `translateY(${rise.toFixed(1)}px) scale(${scale.toFixed(3)})`;
    }

    if (glPool) {
      const { gl, uniforms } = glPool;
      gl.uniform3f(uniforms.uSunDir, st.sunDir[0], st.sunDir[1], st.sunDir[2]);
      gl.uniform3f(uniforms.uSunColor, st.sunColor[0], st.sunColor[1], st.sunColor[2]);
      gl.uniform3f(uniforms.uAmbientColor, st.ambColor[0], st.ambColor[1], st.ambColor[2]);
      gl.uniform1f(uniforms.uAmbientGain, st.ambGain);
      gl.uniform1f(uniforms.uEmissiveGain, st.emissiveGain);
      gl.uniform1f(uniforms.uSeasonMix, st.seasonMix);
      gl.uniform1f(uniforms.uRimStrength, st.rimStrength);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else if (fallbackCtx) {
      fallbackCtx.clearRect(0, 0, outW, outH);
      fallbackCtx.globalAlpha = 1 - st.seasonMix;
      fallbackCtx.drawImage(buffers.albedoOld, 0, 0, outW, outH);
      fallbackCtx.globalAlpha = st.seasonMix;
      fallbackCtx.drawImage(buffers.albedoNew, 0, 0, outW, outH);
      fallbackCtx.globalAlpha = 1.0;
      // 暗夜罩色
      const nightAmt = clamp01((0.65 - st.ambGain) / 0.42);
      if (nightAmt > 0.01) {
        fallbackCtx.fillStyle = `rgba(22, 34, 56, ${(nightAmt * 0.68).toFixed(3)})`;
        fallbackCtx.fillRect(0, 0, outW, outH);
      }
      // 暖光 Emissive 加色
      if (st.emissiveGain > 0.02) {
        fallbackCtx.save();
        fallbackCtx.globalCompositeOperation = 'lighter';
        fallbackCtx.globalAlpha = clamp01(st.emissiveGain * 0.85);
        fallbackCtx.drawImage(buffers.emissive, 0, 0, outW, outH);
        fallbackCtx.restore();
      }
    }
  };

  const tick = (now) => {
    if (finished) return;
    const p = clamp01((now - startTime) / durationMs);
    drawFrame(p);
    if (p >= 1.0) {
      cleanup(false);
    } else {
      pool.activeRaf = requestAnimationFrame(tick);
    }
  };

  drawFrame(0.0);
  pool.activeRaf = requestAnimationFrame(tick);
}

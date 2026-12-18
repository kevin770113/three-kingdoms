// ================= 動態四季光影過場渲染器（Transient WebGL2 Shader · v3.7.2） =================
// 平時內城維持純 2D Canvas（零閒置 WebGL 開銷）；僅在換季 2.6s（或精簡 0.9s）啟用單一復用畫布。
// 支援 WebGL2 -> WebGL1 -> 2D Canvas 自動降級，含 4-tap 漸進動態長影、日出斜向暖金光束、9-tap 夜燈大暈光與 0.4s 防誤觸鎖定。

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
uniform sampler2D uBuildingMask;

uniform vec2 uTexelSize;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uAmbientGain;
uniform float uEmissiveGain;
uniform float uSeasonMix;
uniform float uRimStrength;
uniform float uShadowLen;
uniform float uShadowAlpha;
uniform float uBeamPos;
uniform float uBeamStrength;

void main() {
  vec4 albOld = texture2D(uAlbedoOld, vUv);
  vec4 albNew = texture2D(uAlbedoNew, vUv);
  vec3 albedo = mix(albOld.rgb, albNew.rgb, uSeasonMix);
  float alpha = mix(albOld.a, albNew.a, uSeasonMix);

  // View-Space Normal: #8080FF -> (0, 0, +1) 正面朝鏡頭
  vec3 nSample = texture2D(uNormal, vUv).rgb;
  vec3 N = normalize(nSample * 2.0 - 1.0);
  vec3 L = normalize(uSunDir);

  float rawNdotL = clamp(dot(N, L), 0.0, 1.0);
  float diff = pow(rawNdotL, 0.85);
  // 建築立體幾何遮罩：平面底圖法線接近 (0,0,1)，3D 建築屋頂與牆面 z 較小
  float isGeo = clamp((0.97 - N.z) * 12.0, 0.0, 1.0);

  // 3D 建築拉強法線受光對比與背光冷暗調，外圍 2D 平面維持均勻柔和不過曝
  vec3 ambient = uAmbientColor * uAmbientGain;
  vec3 direct = uSunColor * diff * mix(0.75, 1.55, isGeo);
  vec3 backShade = mix(vec3(1.0), vec3(0.45, 0.52, 0.72), isGeo * (1.0 - diff) * 0.65);

  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  float rim = pow(clamp(1.0 - max(dot(N, viewDir), 0.0), 0.0, 1.0), 2.3) * isGeo;
  float rimMask = clamp(0.45 + 0.55 * max(L.x * -N.x + L.y * -N.y, 0.0), 0.0, 1.0);
  vec3 rimLight = uSunColor * rim * rimMask * uRimStrength;

  vec3 lit = albedo * (ambient + direct) * backShade + rimLight * 0.40;

  // 4-tap 漸進拉長動態投影（沿光線反方向從底座滑出；以 1.0 - selfMask 嚴格保護 2D/3D 建築本體不被塗黑）
  if (uShadowAlpha > 0.01 && uShadowLen > 0.5) {
    float selfMask = smoothstep(0.18, 0.55, texture2D(uBuildingMask, vUv).a);
    vec2 shDir = vec2(-L.x, abs(L.y) * 0.36 + 0.14) * uTexelSize * uShadowLen;
    float s1 = texture2D(uBuildingMask, vUv - shDir * 0.25).a * 0.95;
    float s2 = texture2D(uBuildingMask, vUv - shDir * 0.52).a * 0.80;
    float s3 = texture2D(uBuildingMask, vUv - shDir * 0.78).a * 0.58;
    float s4 = texture2D(uBuildingMask, vUv - shDir * 1.00).a * 0.36;
    float castSh = clamp(max(max(s1, s2), max(s3, s4)), 0.0, 1.0) * (1.0 - selfMask) * uShadowAlpha;
    lit *= mix(1.0, 0.42, castSh);
  }

  // Phase 3 日出斜向暖金晨光光束掃過全城（含外圍 2D 城牆與護城河）
  if (uBeamStrength > 0.005) {
    float diag = vUv.x * 0.80 + vUv.y * 0.40;
    float beam = exp(-pow((diag - uBeamPos) * 4.5, 2.0)) * uBeamStrength;
    lit += vec3(1.0, 0.86, 0.54) * beam * 0.34;
  }

  // 9-tap 寬半徑夜燈暈光（內圈 3.5px + 外圈 7.0px）
  vec3 emC = texture2D(uEmissive, vUv).rgb;
  vec2 tIn = uTexelSize * 3.5;
  vec2 tOut = uTexelSize * 7.0;
  vec3 emIn = (
    texture2D(uEmissive, vUv + vec2(-tIn.x, 0.0)).rgb +
    texture2D(uEmissive, vUv + vec2( tIn.x, 0.0)).rgb +
    texture2D(uEmissive, vUv + vec2(0.0, -tIn.y)).rgb +
    texture2D(uEmissive, vUv + vec2(0.0,  tIn.y)).rgb
  ) * 0.25;
  vec3 emOut = (
    texture2D(uEmissive, vUv + vec2(-tOut.x, -tOut.y)).rgb +
    texture2D(uEmissive, vUv + vec2( tOut.x, -tOut.y)).rgb +
    texture2D(uEmissive, vUv + vec2(-tOut.x,  tOut.y)).rgb +
    texture2D(uEmissive, vUv + vec2( tOut.x,  tOut.y)).rgb
  ) * 0.25;
  vec3 emissive = emC * 0.68 + emIn * 0.42 + emOut * 0.22;
  lit += emissive * uEmissiveGain;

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

// 計算 2.60s（正規化 progress 0..1）的光影、長影與光束關鍵影格
function sampleLightingState(p) {
  const SUN_DAY = hexToNormRgb('#FFF2DC');
  const SUN_SUNSET = hexToNormRgb('#FF7A2E');
  const SUN_NIGHT = hexToNormRgb('#1E2D4A').map((v) => v * 0.16);
  const SUN_DAWN = hexToNormRgb('#FFCA6B');

  const AMB_DAY = hexToNormRgb('#9AA8B8');
  const AMB_SUNSET = hexToNormRgb('#4A3548');
  const AMB_NIGHT = hexToNormRgb('#142036');

  const DIR_DAY = [-0.60, 0.70, 0.55];
  const DIR_SUNSET = [0.88, 0.24, 0.16];
  const DIR_NIGHT = [0.00, 0.10, 0.05];
  const DIR_DAWN = [-0.88, 0.28, 0.15];

  // Phase 1: Sunset   0.00–0.75s -> p = 0.000..0.288
  // Phase 2: InkNight 0.75–1.35s -> p = 0.288..0.519 (BG swap 0.95–1.25s -> 0.365..0.481)
  // Phase 3: Sunrise  1.35–2.05s -> p = 0.519..0.788
  // Phase 4: DayHold  2.05–2.60s -> p = 0.788..1.000
  const seasonMix = smoothstep(0.365, 0.481, p);
  let sunDir, sunColor, ambColor, ambGain, emissiveGain, rimStrength;
  let shadowLen = 0;
  let shadowAlpha = 0;

  if (p < 0.288) {
    const k = smoothstep(0.0, 0.288, p);
    sunDir = lerpVec3(DIR_DAY, DIR_SUNSET, k);
    sunColor = lerpVec3(SUN_DAY, SUN_SUNSET, k);
    ambColor = lerpVec3(AMB_DAY, AMB_SUNSET, k);
    ambGain = lerp(0.65, 0.34, k);
    emissiveGain = lerp(0.0, 0.55, k);
    rimStrength = lerp(0.0, 0.65, Math.sin(k * Math.PI));
    shadowLen = lerp(4, 48, k);
    shadowAlpha = lerp(0.15, 0.92, Math.sin(k * Math.PI * 0.85));
  } else if (p < 0.519) {
    const k = (p - 0.288) / (0.519 - 0.288);
    if (k < 0.5) {
      const m = smoothstep(0.0, 0.5, k);
      sunDir = lerpVec3(DIR_SUNSET, DIR_NIGHT, m);
      sunColor = lerpVec3(SUN_SUNSET, SUN_NIGHT, m);
      ambColor = lerpVec3(AMB_SUNSET, AMB_NIGHT, m);
      // 墨夜最深處壓低環境光至 0.18，讓全城燈火瞬間跳出來
      ambGain = lerp(0.34, 0.18, m);
      emissiveGain = lerp(0.55, 2.60, m);
      rimStrength = lerp(0.30, 0.08, m);
      shadowLen = lerp(48, 22, m);
      shadowAlpha = lerp(0.75, 0.0, m);
    } else {
      const m = smoothstep(0.5, 1.0, k);
      sunDir = lerpVec3(DIR_NIGHT, DIR_DAWN, m);
      sunColor = lerpVec3(SUN_NIGHT, SUN_DAWN, m);
      ambColor = lerpVec3(AMB_NIGHT, AMB_SUNSET, m * 0.42);
      ambGain = lerp(0.18, 0.40, m);
      emissiveGain = lerp(2.60, 1.25, m);
      rimStrength = lerp(0.08, 0.58, m);
      shadowLen = lerp(24, 48, m);
      shadowAlpha = lerp(0.0, 0.72, m);
    }
  } else if (p < 0.788) {
    const k = smoothstep(0.519, 0.788, p);
    sunDir = lerpVec3(DIR_DAWN, DIR_DAY, k);
    sunColor = lerpVec3(SUN_DAWN, SUN_DAY, k);
    ambColor = lerpVec3(lerpVec3(AMB_NIGHT, AMB_SUNSET, 0.42), AMB_DAY, k);
    ambGain = lerp(0.40, 0.65, k);
    emissiveGain = lerp(1.25, 0.0, k);
    rimStrength = lerp(0.58, 0.0, k);
    shadowLen = lerp(48, 0, k);
    shadowAlpha = lerp(0.85, 0.0, k);
  } else {
    sunDir = DIR_DAY;
    sunColor = SUN_DAY;
    ambColor = AMB_DAY;
    ambGain = 0.65;
    emissiveGain = 0.0;
    rimStrength = 0.0;
    shadowLen = 0;
    shadowAlpha = 0;
  }

  // Phase 3 日出暖金斜向光束（p = 0.52..0.82）
  const beamT = smoothstep(0.52, 0.82, p);
  const beamPos = lerp(-0.32, 1.32, beamT);
  const beamStrength = (p >= 0.51 && p <= 0.83) ? Math.sin(beamT * Math.PI) : 0.0;

  return {
    sunDir, sunColor, ambColor, ambGain, emissiveGain, seasonMix, rimStrength,
    shadowLen, shadowAlpha, beamPos, beamStrength,
  };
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
    uBuildingMask: gl.getUniformLocation(prog, 'uBuildingMask'),
    uTexelSize: gl.getUniformLocation(prog, 'uTexelSize'),
    uSunDir: gl.getUniformLocation(prog, 'uSunDir'),
    uSunColor: gl.getUniformLocation(prog, 'uSunColor'),
    uAmbientColor: gl.getUniformLocation(prog, 'uAmbientColor'),
    uAmbientGain: gl.getUniformLocation(prog, 'uAmbientGain'),
    uEmissiveGain: gl.getUniformLocation(prog, 'uEmissiveGain'),
    uSeasonMix: gl.getUniformLocation(prog, 'uSeasonMix'),
    uRimStrength: gl.getUniformLocation(prog, 'uRimStrength'),
    uShadowLen: gl.getUniformLocation(prog, 'uShadowLen'),
    uShadowAlpha: gl.getUniformLocation(prog, 'uShadowAlpha'),
    uBeamPos: gl.getUniformLocation(prog, 'uBeamPos'),
    uBeamStrength: gl.getUniformLocation(prog, 'uBeamStrength'),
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
 * 播放 2.6s（或精簡 0.9s）動態四季光影過場。
 * 內含：日落拉長影 -> 墨夜全城點燈與背景無縫切換 + 上方無框書法標題朱印 -> 日出暖金光束掃城。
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

    const maskSrc = buffers.buildingMask || buffers.emissive;
    const texOld = createTextureFromSource(gl, buffers.albedoOld);
    const texNew = createTextureFromSource(gl, buffers.albedoNew);
    const texNrm = createTextureFromSource(gl, buffers.normal);
    const texEmi = createTextureFromSource(gl, buffers.emissive);
    const texMask = createTextureFromSource(gl, maskSrc);
    textures = [texOld, texNew, texNrm, texEmi, texMask];

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texOld); gl.uniform1i(glPool.uniforms.uAlbedoOld, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texNew); gl.uniform1i(glPool.uniforms.uAlbedoNew, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texNrm); gl.uniform1i(glPool.uniforms.uNormal, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texEmi); gl.uniform1i(glPool.uniforms.uEmissive, 3);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texMask); gl.uniform1i(glPool.uniforms.uBuildingMask, 4);
    gl.uniform2f(glPool.uniforms.uTexelSize, 1.0 / Math.max(1, buffers.albedoOld.width), 1.0 / Math.max(1, buffers.albedoOld.height));
  } else {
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
  let startTime = null;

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

  // 前 400ms 鎖定跳過（以首幀 rAF startTime 起算，避免紋理上傳卡頓吃掉日落或誤觸跳過）
  const onSkip = (e) => {
    e.stopPropagation();
    if (startTime === null || (performance.now() - startTime) < 400) return;
    cleanup(true);
  };
  overlay.addEventListener('pointerdown', onSkip);
  pool.activeCleanup = cleanup;

  const drawFrame = (p) => {
    const st = sampleLightingState(p);

    if (!swapped && p >= 0.425) {
      swapped = true;
      if (typeof onSwap === 'function') onSwap();
    }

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
      gl.uniform1f(uniforms.uShadowLen, st.shadowLen);
      gl.uniform1f(uniforms.uShadowAlpha, st.shadowAlpha);
      gl.uniform1f(uniforms.uBeamPos, st.beamPos);
      gl.uniform1f(uniforms.uBeamStrength, st.beamStrength);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else if (fallbackCtx) {
      fallbackCtx.clearRect(0, 0, outW, outH);
      fallbackCtx.globalAlpha = 1 - st.seasonMix;
      fallbackCtx.drawImage(buffers.albedoOld, 0, 0, outW, outH);
      fallbackCtx.globalAlpha = st.seasonMix;
      fallbackCtx.drawImage(buffers.albedoNew, 0, 0, outW, outH);
      fallbackCtx.globalAlpha = 1.0;
      const nightAmt = clamp01((0.65 - st.ambGain) / 0.47);
      if (nightAmt > 0.01) {
        fallbackCtx.fillStyle = `rgba(20, 32, 54, ${(nightAmt * 0.72).toFixed(3)})`;
        fallbackCtx.fillRect(0, 0, outW, outH);
      }
      if (st.emissiveGain > 0.02) {
        fallbackCtx.save();
        fallbackCtx.globalCompositeOperation = 'lighter';
        fallbackCtx.globalAlpha = clamp01(st.emissiveGain * 0.55);
        fallbackCtx.drawImage(buffers.emissive, 0, 0, outW, outH);
        fallbackCtx.restore();
      }
    }
  };

  const tick = (now) => {
    if (finished) return;
    if (startTime === null) startTime = now;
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

// 촬영 보정 (12/06 하진): 얼굴 보정 6가지 + 배경 바꾸기(단색·흐림). 프롬프리에딧과 소머스튜디오 앱이 같이 씀. 누구나 무료.
// 얼굴 점·사람 분리는 MediaPipe Tasks Vision 1.2.3(Apache-2.0, vendor/mediapipe)이 이 기기 안에서 함. 영상·사진은 밖으로 안 나감.
// 얼굴을 늘이고 줄이는 건 WebGL2 셰이더로 직접(점 둘레를 부드럽게 당기고 미는 방식). 라이브러리는 보정을 처음 켤 때만 받음(약 18MB).
//
// 쓰는 법: const fx = createFX(video); await fx.set({ eye, nw, nb, ph, fw, slim, bg, bgc }); fx.start(); → fx.canvas 를 화면·녹화에 씀.
// 값은 0 ~ 100 (0이 원래 얼굴, 올리면 더 보정). 12/06 하진 "얼굴 너비 올리면 넓어짐, 냅다 줄여서 이상함" → 모든 항목 한 방향, 낮은 값은 아주 살짝(곡선), 부드러운 경계, 얼굴 점 떨림 줄이기.
// bg: 'off' | 'color' | 'blur', bgc: '#00b140'.

const BASE = new URL('./vendor/mediapipe/', import.meta.url).href;
export const FX0 = { eye: 0, nw: 0, nb: 0, ph: 0, fw: 0, slim: 0, bg: 'off', bgc: '#00b140' };
export const faceOn = c => !!c && ['eye', 'nw', 'nb', 'ph', 'fw', 'slim'].some(k => +c[k]);
export const anyOn = c => faceOn(c) || (!!c && c.bg && c.bg !== 'off');
export const supported = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') && window.WebAssembly); } catch { return false; } };

let libP = null;
/* 엔진·모델 받기 (한 번만). onStep(0~1) */
function loadLib() {
  if (libP) return libP;
  libP = (async () => {
    const V = await import(BASE + 'vision_bundle.mjs');
    const files = await V.FilesetResolver.forVisionTasks(BASE + 'wasm');
    const mk = async (Cls, model, extra) => {
      try { return await Cls.createFromOptions(files, { baseOptions: { modelAssetPath: BASE + model, delegate: 'GPU' }, runningMode: 'VIDEO', ...extra }); }
      catch { return await Cls.createFromOptions(files, { baseOptions: { modelAssetPath: BASE + model, delegate: 'CPU' }, runningMode: 'VIDEO', ...extra }); }
    };
    const [face, seg] = await Promise.all([
      mk(V.FaceLandmarker, 'face_landmarker.task', { numFaces: 1, minFaceDetectionConfidence: .5, minTrackingConfidence: .5 }),
      mk(V.ImageSegmenter, 'selfie_segmenter.tflite', { outputCategoryMask: false, outputConfidenceMasks: true }),
    ]);
    return { face, seg };
  })();
  libP.catch(() => { libP = null; });
  return libP;
}

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uV; uniform sampler2D uM; uniform vec2 uS;
uniform int uN; uniform vec4 uA[40]; uniform vec4 uB[40];
uniform int uBg; uniform vec3 uC; uniform int uRaw; uniform int uHasM;
out vec4 o;
vec4 blurAt(vec2 uv){
  vec4 acc = vec4(0.); float r = max(uS.x, uS.y) * .018;
  for (int i = 0; i < 24; i++) { float fi = float(i); float a = fi * 2.39996; float d = sqrt((fi + .5) / 24.) * r;
    acc += texture(uV, uv + vec2(cos(a), sin(a)) * d / uS); }
  return acc / 24.;
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, uS.y - gl_FragCoord.y);
  vec2 s = p;
  if (uRaw == 0) {
    for (int i = 0; i < 40; i++) { if (i >= uN) break;
      vec4 a = uA[i]; vec4 b = uB[i]; vec2 d = p - a.xy; float dd = dot(d, d) / (a.z * a.z);
      if (dd < 1.) { float r = sqrt(dd); float w = 1. - r * r * (3. - 2. * r); if (a.w < .5) s -= b.zw * w; else s -= d * b.xy * w; }
    }
  }
  vec2 uv = clamp(s / uS, vec2(0.), vec2(1.));
  vec4 col = texture(uV, uv);
  if (uRaw == 0 && uBg > 0 && uHasM == 1) {
    float m = smoothstep(.3, .72, texture(uM, uv).r);
    vec3 bg = uBg == 1 ? uC : blurAt(uv).rgb;
    col = vec4(mix(bg, col.rgb, m), 1.);
  }
  o = col;
}`;

export function createFX(video, { onFail } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = 2; canvas.height = 2;
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
  let cfg = { ...FX0 }, lib = null, run = false, vfc = 0, raw = false, lastTs = -1, lm = null, lmAt = 0, hasMask = false, cost = 0, every = 1, n = 0;
  let frames = 0, startAt = 0, flat = 0, dead = '', amp = 0, ampAt = 0;
  if (!gl) return null;
  /* 12/06 하진 PC에서 보정을 켜면 회색만 나옴 → 그림이 안 그려지거나 한 색이면 원래 카메라로 돌려보냄 */
  const fail = why => { if (dead) return; dead = why; run = false; try { onFail && onFail(why); } catch { } };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('lost'); });
  const probe = document.createElement('canvas'); probe.width = probe.height = 8; const pg = probe.getContext('2d', { willReadFrequently: true });
  const spread = px => { let lo = 255, hi = 0; for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i + 1] + px[i + 2]) / 3; if (v < lo) lo = v; if (v > hi) hi = v; } return hi - lo; };
  function check(W, H) {   /* 30프레임마다: 보정 화면이 한 색인데 카메라는 아니면 실패로 봄 */
    try {
      const px = new Uint8Array(4 * 9); let k = 0;
      for (const fy of [.25, .5, .75]) for (const fx of [.25, .5, .75]) { gl.readPixels(Math.round(W * fx), Math.round(H * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px.subarray(k, k + 4)); k += 4; }
      pg.drawImage(video, 0, 0, 8, 8); const vp = pg.getImageData(0, 0, 8, 8).data;
      if (spread(px) < 4 && spread(vp) > 18) flat++; else flat = 0;
      if (flat >= 3) fail('flat');
    } catch { }
  }
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aL = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(aL); gl.vertexAttribPointer(aL, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n);
  const u = { V: U('uV'), M: U('uM'), S: U('uS'), N: U('uN'), A: U('uA'), B: U('uB'), Bg: U('uBg'), C: U('uC'), Raw: U('uRaw'), HasM: U('uHasM') };
  const tex = unit => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const tV = tex(0), tM = tex(1); let mBuf = null;
  gl.uniform1i(u.V, 0); gl.uniform1i(u.M, 1);

  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); const v = m ? parseInt(m[1], 16) : 0x00b140; return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
  /* 얼굴 점으로 당기고 미는 곳 만들기 (화면 픽셀 기준) */
  function ops(W, H) {
    const A = [], B = [];
    if (!lm || !faceOn(cfg)) return [A, B];
    const P = i => [lm[i].x * W, lm[i].y * H], mid = (i, j) => { const a = P(i), b = P(j); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const faceW = dist(P(234), P(454)); if (!(faceW >= 20 && faceW < Math.max(W, H))) return [A, B];   /* 이상한 점(NaN·너무 큼)은 건너뜀 */
    /* 0~100 → 0~1, 낮은 값은 아주 살짝 (t^1.6), 얼굴을 다시 잡으면 0.2초 동안 서서히.
       세기(12/06 05:06 하진 "지금의 +10이 최대 100%"): 100 = v1.93.0의 +10(예전 세기 x0.2) */
    const k = v => Math.pow(Math.max(0, Math.min(100, +v || 0)) / 100, 1.6) * amp;
    const scale = (c, r, kx, ky) => { A.push(c[0], c[1], r, 1); B.push(kx, ky, 0, 0); };
    const cap = faceW * .07, move = (c, r, mx, my) => { const L = Math.hypot(mx, my), f = L > cap ? cap / L : 1; A.push(c[0], c[1], r, 0); B.push(0, 0, mx * f, my * f); };
    const cx = (P(234)[0] + P(454)[0]) / 2;
    const e = k(cfg.eye); if (e) for (const [o, i, t, b] of [[33, 133, 159, 145], [263, 362, 386, 374]]) { const c = [(P(o)[0] + P(i)[0] + P(t)[0] + P(b)[0]) / 4, (P(o)[1] + P(i)[1] + P(t)[1] + P(b)[1]) / 4]; scale(c, dist(P(o), P(i)) * 1.25, e * .064, e * .064); }   /* 눈 크게
    const nw = k(cfg.nw); if (nw) scale(mid(98, 327), dist(P(98), P(327)) * 1.2, -nw * .08, 0);   /* 콧볼 줄이기 */
    const nb = k(cfg.nb); if (nb) { const r = faceW * .09; for (const i of [6, 197, 195, 5]) scale(P(i), r, -nb * .072, 0); }   /* 콧대 얇게 */
    const ph = k(cfg.ph); if (ph) { const a = P(2), b = P(0), L = dist(a, b); const ux = (a[0] - b[0]) / (L || 1), uy = (a[1] - b[1]) / (L || 1); move(b, dist(P(2), P(152)) * 1.05, ux * L * ph * .088, uy * L * ph * .088); }   /* 인중 짧게 */
    /* 얼굴 작게·갸름하게: 윤곽선을 따라 여러 점을 겹치게 당겨서 한 줄로 매끈하게 들어가게(점 몇 개만 콕 찍으면 턱선이 꺾임, 12/06 하진 캡처).
       옆에서 가운데로만 밀고 위로는 안 올림. 세기는 광대 아래 0 → 턱 각도 최대 → 턱끝 0 */
    const band = (L, R, wts, r, g) => { for (const side of [L, R]) side.forEach((i, j) => { const p = P(i), w = wts[j] * g; if (w) move(p, r, (cx - p[0]) * w, 0); }); };
    const fw = k(cfg.fw); if (fw) band([234, 93, 132, 58], [454, 323, 361, 288], [1, 1, .75, .35], faceW * .2, .012 * fw);   /* 볼 옆 */
    const sl = k(cfg.slim); if (sl) band([132, 58, 172, 136, 150, 149, 176], [361, 288, 397, 365, 379, 378, 400], [.2, .55, .9, 1, .8, .45, .15], faceW * .17, .014 * sl);   /* 턱선 */
    if (A.some(v => !isFinite(v)) || B.some(v => !isFinite(v))) return [[], []];
    return [A.slice(0, 160), B.slice(0, 160)];
  }
  function draw() {
    const vw = video.videoWidth, vh = video.videoHeight; if (!vw || !vh) return;
    const sc = Math.min(1, 1280 / Math.max(vw, vh)), W = Math.round(vw * sc), H = Math.round(vh * sc);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    gl.viewport(0, 0, W, H);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tV); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    const [A, B] = raw ? [[], []] : ops(W, H);
    gl.uniform2f(u.S, W, H); gl.uniform1i(u.N, A.length / 4); if (A.length) { gl.uniform4fv(u.A, new Float32Array(A)); gl.uniform4fv(u.B, new Float32Array(B)); }
    gl.uniform1i(u.Bg, cfg.bg === 'color' ? 1 : cfg.bg === 'blur' ? 2 : 0); gl.uniform3fv(u.C, hex(cfg.bgc)); gl.uniform1i(u.Raw, raw ? 1 : 0); gl.uniform1i(u.HasM, hasMask ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    frames++; if (frames % 30 === 10) check(W, H);
  }
  /* 얼굴 점 떨림 줄이기: 앞 프레임과 반씩 섞음. 크게 움직이면 바로 따라감. 처음 잡으면 효과를 0.2초 동안 서서히 */
  function smooth(f) {
    if (!lm || lm.length !== f.length || Math.abs(f[1].x - lm[1].x) > .08 || Math.abs(f[1].y - lm[1].y) > .08) { lm = f.map(q => ({ x: q.x, y: q.y })); if (!amp) ampAt = performance.now(); }
    else for (let i = 0; i < f.length; i++) { lm[i].x += (f[i].x - lm[i].x) * .5; lm[i].y += (f[i].y - lm[i].y) * .5; }
    amp = Math.min(1, (performance.now() - ampAt) / 200);
  }
  function detect(ts) {
    if (!lib) return;
    const t0 = performance.now();
    if (faceOn(cfg)) { try { const r = lib.face.detectForVideo(video, ts); const f = r && r.faceLandmarks && r.faceLandmarks[0]; if (f) { smooth(f); lmAt = ts; } else if (ts - lmAt > 400) { lm = null; amp = 0; } } catch { } }
    if (cfg.bg && cfg.bg !== 'off' && (n % every === 0)) {
      try { lib.seg.segmentForVideo(video, ts, r => { const m = r && r.confidenceMasks && r.confidenceMasks[0]; if (!m) return;
        const a = m.getAsFloat32Array(), w = m.width, h = m.height; if (!mBuf || mBuf.length !== w * h) mBuf = new Uint8Array(w * h);
        for (let i = 0; i < a.length; i++) mBuf[i] = a[i] * 255;
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tM); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, mBuf); hasMask = true; }); } catch { }
    }
    /* 느린 기기: 사람 분리를 두세 프레임에 한 번으로 */
    cost = cost * .9 + (performance.now() - t0) * .1; every = cost > 28 ? 3 : cost > 18 ? 2 : 1; n++;
  }
  function loop(now) {
    if (!run) return;
    const ts = Math.max(lastTs + 1, Math.round(now || performance.now())); lastTs = ts;
    if (video.readyState >= 2) { if (!raw) detect(ts); try { draw(); } catch (e) { console.warn(e); return fail('draw'); } }
    if (!frames && video.readyState >= 2 && performance.now() - startAt > 4000) return fail('noframe');
    vfc = requestAnimationFrame(loop);   /* 숨은 video에서는 requestVideoFrameCallback이 안 올 수 있어서 화면 주기로 */
  }
  return {
    canvas,
    get on() { return run && anyOn(cfg); },
    get ready() { return !!lib; },
    get dead() { return dead; },
    get frames() { return frames; },
    /* 값 바꾸기. 처음으로 켜면 엔진을 받음 */
    async set(c) { cfg = { ...cfg, ...c }; if (cfg.bg === 'off') hasMask = false; if (anyOn(cfg) && !lib) lib = await loadLib(); return this; },
    start() { if (run || dead) return; run = true; startAt = performance.now(); loop(); },
    stop() { run = false; if (vfc) cancelAnimationFrame(vfc); vfc = 0; },
    compare(v) { raw = !!v; },
    destroy() { dead = dead || 'gone'; this.stop(); try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { } },
  };
}

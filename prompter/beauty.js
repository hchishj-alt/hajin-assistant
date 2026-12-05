// 촬영 보정 (12/06 하진): 얼굴 보정 6가지 + 배경 바꾸기(단색·흐림). 프롬프리에딧과 소머스튜디오 앱이 같이 씀. 누구나 무료.
// 얼굴 점·사람 분리는 MediaPipe Tasks Vision 1.2.3(Apache-2.0, vendor/mediapipe)이 이 기기 안에서 함. 영상·사진은 밖으로 안 나감.
// 얼굴을 늘이고 줄이는 건 WebGL2 셰이더로 직접(점 둘레를 부드럽게 당기고 미는 방식). 라이브러리는 보정을 처음 켤 때만 받음(약 18MB).
//
// 쓰는 법: const fx = createFX(video); await fx.set({ eye, nw, nb, ph, fw, slim, bg, bgc }); fx.start(); → fx.canvas 를 화면·녹화에 씀.
// 값은 -50 ~ 50 (0이 원래 얼굴). bg: 'off' | 'color' | 'blur', bgc: '#00b140'.

const BASE = new URL('./vendor/mediapipe/', import.meta.url).href;
export const FX0 = { eye: 0, nw: 0, nb: 0, ph: 0, fw: 0, slim: 0, bg: 'off', bgc: '#00b140' };
export const NATURAL = { eye: 14, nw: 12, nb: 10, ph: 8, fw: -6, slim: 14 };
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
uniform int uN; uniform vec4 uA[16]; uniform vec4 uB[16];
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
    for (int i = 0; i < 16; i++) { if (i >= uN) break;
      vec4 a = uA[i]; vec4 b = uB[i]; vec2 d = p - a.xy; float dd = dot(d, d) / (a.z * a.z);
      if (dd < 1.) { float w = 1. - dd; w *= w; if (a.w < .5) s -= b.zw * w; else s -= d * b.xy * w; }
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

export function createFX(video) {
  const canvas = document.createElement('canvas'); canvas.width = 2; canvas.height = 2;
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
  let cfg = { ...FX0 }, lib = null, run = false, vfc = 0, raw = false, lastTs = -1, lm = null, lmAt = 0, hasMask = false, cost = 0, every = 1, n = 0;
  if (!gl) return null;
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
    const faceW = dist(P(234), P(454)); if (faceW < 20) return [A, B];
    const k = v => Math.max(-50, Math.min(50, +v || 0)) / 50;   /* -1 ~ 1 */
    const scale = (c, r, kx, ky) => { A.push(c[0], c[1], r, 1); B.push(kx, ky, 0, 0); };
    const move = (c, r, mx, my) => { A.push(c[0], c[1], r, 0); B.push(0, 0, mx, my); };
    const e = k(cfg.eye); if (e) for (const [o, i, t, b] of [[33, 133, 159, 145], [263, 362, 386, 374]]) { const c = [(P(o)[0] + P(i)[0] + P(t)[0] + P(b)[0]) / 4, (P(o)[1] + P(i)[1] + P(t)[1] + P(b)[1]) / 4]; const r = dist(P(o), P(i)) * 1.15; scale(c, r, e * .32, e * .32); }
    const nw = k(cfg.nw); if (nw) { const c = mid(98, 327); scale(c, dist(P(98), P(327)) * 1.05, -nw * .4, 0); }
    const nb = k(cfg.nb); if (nb) { const r = faceW * .075; for (const i of [6, 197, 195, 5]) scale(P(i), r, -nb * .38, 0); }
    const ph = k(cfg.ph); if (ph) { const a = P(2), b = P(0), L = dist(a, b); const ux = (a[0] - b[0]) / (L || 1), uy = (a[1] - b[1]) / (L || 1); move(b, dist(P(2), P(152)) * .95, ux * L * ph * .45, uy * L * ph * .45); }
    const fw = k(cfg.fw); if (fw) { const c = mid(234, 454); scale([c[0], (c[1] + P(152)[1]) / 2], faceW * .75, fw * .12, 0); }
    const sl = k(cfg.slim); if (sl) { const cx = (P(234)[0] + P(454)[0]) / 2; for (const i of [172, 136, 150, 397, 365, 379]) { const p = P(i); move(p, faceW * .22, (cx - p[0]) * .16 * sl, -faceW * .015 * sl); } }
    return [A.slice(0, 64), B.slice(0, 64)];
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
  }
  function detect(ts) {
    if (!lib) return;
    const t0 = performance.now();
    if (faceOn(cfg)) { try { const r = lib.face.detectForVideo(video, ts); const f = r && r.faceLandmarks && r.faceLandmarks[0]; if (f) { lm = f; lmAt = ts; } else if (ts - lmAt > 400) lm = null; } catch { } }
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
    if (video.readyState >= 2) { if (!raw) detect(ts); draw(); }
    vfc = video.requestVideoFrameCallback ? video.requestVideoFrameCallback((t) => loop(t)) : requestAnimationFrame(loop);
  }
  return {
    canvas,
    get on() { return run && anyOn(cfg); },
    get ready() { return !!lib; },
    /* 값 바꾸기. 처음으로 켜면 엔진을 받음 */
    async set(c) { cfg = { ...cfg, ...c }; if (cfg.bg === 'off') hasMask = false; if (anyOn(cfg) && !lib) lib = await loadLib(); return this; },
    start() { if (run) return; run = true; loop(); },
    stop() { run = false; if (video.cancelVideoFrameCallback && vfc) try { video.cancelVideoFrameCallback(vfc); } catch { } },
    compare(v) { raw = !!v; },
    destroy() { this.stop(); try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { } },
  };
}

// 촬영 보정 (12/06 하진): 얼굴 보정 6가지 + 배경 바꾸기(단색·흐림). 프롬프리에딧과 소머스튜디오 앱이 같이 씀. 누구나 무료.
// 얼굴 점·사람 분리는 MediaPipe Tasks Vision 1.2.3(Apache-2.0, vendor/mediapipe)이 이 기기 안에서 함. 영상·사진은 밖으로 안 나감.
// 얼굴을 늘이고 줄이는 건 WebGL2 셰이더로 직접(점 둘레를 부드럽게 당기고 미는 방식). 라이브러리는 보정을 처음 켤 때만 받음(약 18MB).
//
// 쓰는 법: const fx = createFX(video); await fx.set({ eye, nw, nb, ph, fw, slim, bg, bgc }); fx.start(); → fx.canvas 를 화면·녹화에 씀.
// 값은 0 ~ 100 (0이 원래 얼굴, 올리면 더 보정). 12/06 하진 "얼굴 너비 올리면 넓어짐, 냅다 줄여서 이상함" → 모든 항목 한 방향, 낮은 값은 아주 살짝(곡선), 부드러운 경계, 얼굴 점 떨림 줄이기.
// sk: 잡티 지우기(12/06 05:29 하진: 블러로 미는 게 아니라 어둡고 붉은 여드름·흉터만 지우기). 주변 피부보다 어둡거나 붉은 작은 점만 골라 주변 피부색으로 채우고, 모공·결(가는 무늬)은 원래 것을 다시 얹음.
// bg: 'off' | 'color' | 'blur', bgc: '#00b140'.

const BASE = new URL('./vendor/mediapipe/', import.meta.url).href;
export const FX0 = { eye: 0, nw: 0, nb: 0, nl: 0, ph: 0, fw: 0, slim: 0, sk: 0, vol: 0, volP: { fh: 1, nl: 1, tz: 1, ch: 1 }, bg: 'off', bgc: '#00b140' };
/* 볼륨 부위별 세기 {fh, nl, tz, ch} 0~100. 예전 기록(vol 하나 + volP 켜고 끄기)은 켜진 부위마다 vol로 */
export const VOLK = ['fh', 'nl', 'tz', 'ch'];
export function volOf(c) { const o = {}; const vv = c && c.volV; for (const k of VOLK) o[k] = Math.max(0, Math.min(100, vv ? +vv[k] || 0 : (c && c.volP && c.volP[k] === 0 ? 0 : +(c && c.vol) || 0))); return o; }
export const faceOn = c => !!c && (['eye', 'nw', 'nb', 'nl', 'ph', 'fw', 'slim', 'sk'].some(k => +c[k]) || Object.values(volOf(c)).some(Boolean));
export const anyOn = c => faceOn(c) || (!!c && c.bg && c.bg !== 'off');
export const supported = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') && window.WebAssembly); } catch { return false; } };

let libP = null;
/* 엔진·모델 받기 (한 번만). onStep(0~1) */
/* 진단 정보(설정 › 진단 정보 복사에 같이 나감, 12/06 하진 "안드로이드에서 보정 적용 안 됨") */
export const DIAG = { delegate: {} };
function loadLib() {
  if (libP) return libP;
  libP = (async () => {
    DIAG.step = '도구 파일'; const V = await import(BASE + 'vision_bundle.mjs');
    const files = await V.FilesetResolver.forVisionTasks(BASE + 'wasm');
    const mk = async (Cls, model, extra) => {
      try { const r = await Cls.createFromOptions(files, { baseOptions: { modelAssetPath: BASE + model, delegate: 'GPU' }, runningMode: 'VIDEO', ...extra }); DIAG.delegate[model] = 'GPU'; return r; }
      catch (e) { DIAG.delegate[model] = 'CPU (GPU 안 됨: ' + String(e && e.message || e).slice(0, 80) + ')'; return await Cls.createFromOptions(files, { baseOptions: { modelAssetPath: BASE + model, delegate: 'CPU' }, runningMode: 'VIDEO', ...extra }); }
    };
    /* 12/06 하진 안드로이드 "보정 도구 다운로드 실패": 두 모델을 동시에 GPU로 만들면 일부 안드로이드에서 같이 실패함 → 하나씩, 배경 모델은 없어도 보정은 되게 */
    DIAG.step = '얼굴 모델';
    const face = await mk(V.FaceLandmarker, 'face_landmarker.task', { numFaces: 1, minFaceDetectionConfidence: .5, minTrackingConfidence: .5 });
    DIAG.step = '배경 모델';
    let seg = null; try { seg = await mk(V.ImageSegmenter, 'selfie_segmenter.tflite', { outputCategoryMask: false, outputConfidenceMasks: true }); } catch (e) { DIAG.seg = String(e && e.message || e).slice(0, 120); }
    DIAG.step = '준비 끝';
    return { face, seg };
  })();
  libP.catch(e => { DIAG.load = `${DIAG.step || '도구'}: ${String(e && e.message || e).slice(0, 160)}`; libP = null; });
  return libP;
}

const VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uV; uniform sampler2D uM; uniform vec2 uS;
uniform int uN; uniform vec4 uA[48]; uniform vec4 uB[48];
uniform int uBg; uniform vec3 uC; uniform int uRaw; uniform int uHasM;
uniform float uSk; uniform vec4 uF; uniform vec2 uFr; uniform vec4 uE[7]; uniform float uSr;
uniform float uVo; uniform vec4 uVE[10]; uniform vec2 uVK[10];
out vec4 o;
vec4 blurAt(vec2 uv){
  vec4 acc = vec4(0.); float r = max(uS.x, uS.y) * .018;
  for (int i = 0; i < 24; i++) { float fi = float(i); float a = fi * 2.39996; float d = sqrt((fi + .5) / 24.) * r;
    acc += texture(uV, uv + vec2(cos(a), sin(a)) * d / uS); }
  return acc / 24.;
}
float Y(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
float Cr(vec3 c){ return .5 * c.r - .419 * c.g - .081 * c.b; }
vec3 ring(vec2 uv, float r, int n){ vec3 acc = vec3(0.); for (int i = 0; i < 16; i++) { if (i >= n) break; float fi = float(i); float a = fi * 2.39996; float d = sqrt((fi + .5) / float(n)) * r; acc += texture(uV, uv + vec2(cos(a), sin(a)) * d / uS).rgb; } return acc / float(n); }
vec3 annulus(vec2 uv, float r){ vec3 a = vec3(0.); for (int i = 0; i < 12; i++) { float t = float(i) * .5236 + .26; a += texture(uV, uv + vec2(cos(t), sin(t)) * r / uS).rgb; } return a / 12.; }
vec2 faceQ(vec2 s){ vec2 d = s - uF.xy; return vec2(d.x * uFr.x + d.y * uFr.y, -d.x * uFr.y + d.y * uFr.x); }
/* 잡티: 피부 자리(얼굴 타원 안, 눈·눈썹·입·콧구멍 밖)에서 둘레 고리보다 어둡거나 붉은 작은 점만 그 고리 색 + 원래 결로 바꿈.
   12/06 05:52 하진 캡처 "영역이 너무 확실, 블러리하면 입체감 사라짐" → 원판 평균 대신 고리 평균과 비교: 완만한 명암(입체감)은 고리 평균과 같아서 안 걸리고 작은 점만 걸림. 가장자리는 넓게 흐리게 */
vec3 skin(vec2 s, vec2 uv, vec3 col){
  vec2 q = faceQ(s);
  float fm = 1. - smoothstep(.6, 1., length(q / uF.zw)); if (fm <= 0.) return col;
  for (int i = 0; i < 7; i++) { vec4 e = uE[i]; if (e.z <= 0.) continue; fm *= smoothstep(1., 1.6, length((q - e.xy) / e.zw)); }
  if (fm <= .01) return col;
  vec3 mid = ring(uv, uSr * .22, 6);
  vec3 a1 = annulus(uv, uSr * .6), a2 = annulus(uv, uSr); vec3 ref = Y(a1) > Y(a2) ? a1 : a2;
  float isSkin = smoothstep(.015, .04, Cr(ref)) * smoothstep(.12, .25, Y(ref));
  float dY = Y(ref) - Y(mid), dR = Cr(mid) - Cr(ref);
  float t = mix(.07, .02, uSk);
  float score = smoothstep(t * .45, t * 1.9, max(dY, 0.) + max(dR, 0.) * 2.) * (1. - smoothstep(.18, .3, dY));
  score = score * score * (3. - 2. * score);   /* 12/06 09:13 하진 "잡티 가장자리 블러해서 경계선 안 지게": 점 둘레를 넓고 부드럽게 섞음 */
  vec3 fixd = ref + (col - mid);
  return mix(col, clamp(fixd, 0., 1.), score * fm * isSkin * min(.95, uSk * 1.1));
}
/* 볼륨(필러처럼): 부위 타원마다 x=0 둥근 빛(색은 그대로, 곱해서 밝힘 = 하얗게 칠하지 않음), x=1 그늘 메우기(주변 피부색으로) */
vec3 volume(vec2 s, vec2 uv, vec3 col){
  vec2 q = faceQ(s);
  for (int i = 0; i < 10; i++) { vec4 e = uVE[i]; if (e.z <= 0.) continue; float r = length((q - e.xy) / e.zw); if (r >= 1.) continue;
    float w = 1. - r * r; w *= w; vec2 k = uVK[i];
    if (k.x < .5) col *= 1. + k.y * w;
    else { vec3 big = annulus(uv, e.z * .9); float lift = clamp((Y(big) - Y(col)) * 7., 0., 1.); col += (big - col) * lift * k.y * w; }
  }
  return clamp(col, 0., 1.);
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, uS.y - gl_FragCoord.y);
  vec2 s = p;
  if (uRaw == 0) {
    for (int i = 0; i < 48; i++) { if (i >= uN) break;
      vec4 a = uA[i]; vec4 b = uB[i]; vec2 d = p - a.xy; float dd = dot(d, d) / (a.z * a.z);
      if (dd < 1.) { float r = sqrt(dd); float w = 1. - r * r * (3. - 2. * r); if (a.w < .5) s -= b.zw * w; else s -= d * b.xy * w; }
    }
  }
  vec2 uv = clamp(s / uS, vec2(0.), vec2(1.));
  vec4 col = texture(uV, uv);
  if (uRaw == 0 && uSk > 0.) col.rgb = skin(s, uv, col.rgb);
  if (uRaw == 0 && uVo > 0.) col.rgb = volume(s, uv, col.rgb);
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
  if (!gl) { DIAG.why = 'webgl2 없음'; return null; }
  try { const ext = gl.getExtension('WEBGL_debug_renderer_info'); DIAG.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch { }
  DIAG.why = ''; DIAG.frames = 0;
  /* 12/06 하진 PC에서 보정을 켜면 회색만 나옴 → 그림이 안 그려지거나 한 색이면 원래 카메라로 돌려보냄 */
  const fail = why => { if (dead) return; dead = why; DIAG.why = why; DIAG.frames = frames; run = false; try { onFail && onFail(why); } catch { } };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('lost'); });
  const probe = document.createElement('canvas'); probe.width = probe.height = 8; const pg = probe.getContext('2d', { willReadFrequently: true });
  const spread = px => { let lo = 255, hi = 0; for (let i = 0; i < px.length; i += 4) { const v = (px[i] + px[i + 1] + px[i + 2]) / 3; if (v < lo) lo = v; if (v > hi) hi = v; } return hi - lo; };
  function check(W, H) {   /* 30프레임마다: 보정 화면이 한 색인데 카메라는 아니면 실패로 봄 */
    try {
      const px = new Uint8Array(4 * 9); let k = 0;
      for (const fy of [.25, .5, .75]) for (const fx of [.25, .5, .75]) { gl.readPixels(Math.round(W * fx), Math.round(H * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px.subarray(k, k + 4)); k += 4; }
      pg.drawImage(video, 0, 0, 8, 8); const vp = pg.getImageData(0, 0, 8, 8).data;
      DIAG.spread = [Math.round(spread(px)), Math.round(spread(vp))];
      if (spread(px) < 4 && spread(vp) > 18) flat++; else flat = 0;
      if (flat >= 3) fail('flat');
    } catch { }
  }
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { DIAG.shader = String(gl.getShaderInfoLog(s)).slice(0, 200); throw new Error(gl.getShaderInfoLog(s)); } return s; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aL = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(aL); gl.vertexAttribPointer(aL, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(pr, n);
  const u = { V: U('uV'), M: U('uM'), S: U('uS'), N: U('uN'), A: U('uA'), B: U('uB'), Bg: U('uBg'), C: U('uC'), Raw: U('uRaw'), HasM: U('uHasM'), Sk: U('uSk'), F: U('uF'), Fr: U('uFr'), E: U('uE'), Sr: U('uSr'), Vo: U('uVo'), VE: U('uVE'), VK: U('uVK') };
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
    const faceW = dist(P(234), P(454)); if (!(faceW >= 20 && faceW < Math.max(W, H))) return [A, B];
    if (!['eye', 'nw', 'nb', 'nl', 'ph', 'fw', 'slim'].some(x => +cfg[x])) return [A, B];   /* 이상한 점(NaN·너무 큼)은 건너뜀 */
    /* 0~100 → 0~1, 낮은 값은 아주 살짝 (t^1.6), 얼굴을 다시 잡으면 0.2초 동안 서서히.
       세기(12/06 05:06 하진 "지금의 +10이 최대 100%"): 100 = v1.93.0의 +10(예전 세기 x0.2).
       12/06 05:29 하진 "20% 더 늘려도 될 듯(눈 50·인중·얼굴 작게·갸름 100이 제일 자연스러움)" → x1.2
       12/06 09:12 하진 "지금이 80%, 100까지 늘릴 수 있게" → x1.5
       12/06 09:17 하진 "더 늘릴 수 있어야 함, 갸름은 다른 것보다 좀 더" → x1.8, 갸름은 거기에 x1.3 */
    const k = v => Math.pow(Math.max(0, Math.min(100, +v || 0)) / 100, 1.6) * amp * 1.8;
    const scale = (c, r, kx, ky) => { A.push(c[0], c[1], r, 1); B.push(kx, ky, 0, 0); };
    const cap = faceW * .07, move = (c, r, mx, my) => { const L = Math.hypot(mx, my), f = L > cap ? cap / L : 1; A.push(c[0], c[1], r, 0); B.push(0, 0, mx * f, my * f); return [mx * f, my * f]; };
    /* 움직이되 pins 자리(다른 부위)는 제자리에 두기: 그 점이 받는 만큼 반대로 작게 밀어 상쇄 (12/06 09:11 하진 "인중 줄일 때 코 길이도 줄어듦") */
    const wOf = (q, c, r) => { const d = dist(q, c) / r; return d < 1 ? 1 - d * d * (3 - 2 * d) : 0; };
    const moveKeep = (c, r, mx, my, pins, pr) => { const [ax, ay] = move(c, r, mx, my); for (const i of pins) { const q = P(i), w = wOf(q, c, r); if (w > .02) move(q, pr, -ax * w, -ay * w); } };
    const cx = (P(234)[0] + P(454)[0]) / 2;
    const e = k(cfg.eye); if (e) for (const [o, i, t, b] of [[33, 133, 159, 145], [263, 362, 386, 374]]) { const c = [(P(o)[0] + P(i)[0] + P(t)[0] + P(b)[0]) / 4, (P(o)[1] + P(i)[1] + P(t)[1] + P(b)[1]) / 4]; scale(c, dist(P(o), P(i)) * 1.25, e * .064, e * .064); }   /* 눈 크게
    /* 콧볼 줄이기: 콧볼 양 끝(98·327)과 날개(64·294, 48·278)를 코 가운데로 밀기 + 약하게 좁히기. 12/06 하진 "콧볼은 안 된다"(좁히기만으로는 거의 안 보였음) */
    const nw = k(cfg.nw) * .3; if (nw)   /* 12/06 07:27 하진 "콧볼 너무 심함, 지금의 30%가 최대" */
    { const nc = mid(129, 358), nwid = dist(P(129), P(358)); scale(nc, nwid * .9, -nw * .05, 0); for (const [i, w] of [[129, 1], [98, .8], [48, .55], [358, 1], [327, .8], [278, .55]]) { const p = P(i); move(p, nwid * .75, (nc[0] - p[0]) * .26 * w * nw, 0); } }
    const nb = k(cfg.nb); if (nb) { const r = faceW * .09; for (const i of [6, 197, 195, 5]) scale(P(i), r, -nb * .072, 0); }   /* 콧대 얇게 */
    /* 인중 짧게: 입 전체(입꼬리까지)를 코 쪽으로 올리고, 코(코끝·콧볼·코밑)는 제자리에 둠. 예전엔 코~턱 크기 원으로 밀어서 코까지 같이 올라가 코가 짧아졌음 */
    const ph = k(cfg.ph); if (ph) { const a = P(2), b = P(0), L = dist(a, b) || 1, ux = (a[0] - b[0]) / L, uy = (a[1] - b[1]) / L, mc = mid(0, 17), R = Math.max(dist(P(61), P(291)) * .8, L * 2.2);
      moveKeep(mc, R, ux * L * ph * .12, uy * L * ph * .12, [2, 1, 98, 327], L * .9); }
    /* 코 길이(12/06 09:11 하진 "따로, 줄이거나 늘리거나"): -100~100. 코끝·콧볼·코밑을 콧대 방향으로 올리거나(짧게) 내림(길게), 윗입술은 제자리 */
    const nlv = Math.max(-100, Math.min(100, +cfg.nl || 0)), nl = Math.sign(nlv) * k(Math.abs(nlv)); if (nl) { const t = mid(1, 2), top = P(168), Ln = dist(t, top) || 1, ux = (t[0] - top[0]) / Ln, uy = (t[1] - top[1]) / Ln, R = dist(P(98), P(327)) * 1.05;
      moveKeep(t, R, ux * Ln * nl * .07, uy * Ln * nl * .07, [0, 13], dist(P(2), P(0)) * .8); }
    /* 얼굴 작게·갸름하게: 윤곽선을 따라 여러 점을 겹치게 당겨서 한 줄로 매끈하게 들어가게(점 몇 개만 콕 찍으면 턱선이 꺾임, 12/06 하진 캡처).
       옆에서 가운데로만 밀고 위로는 안 올림. 세기는 광대 아래 0 → 턱 각도 최대 → 턱끝 0 */
    const band = (L, R, wts, r, g) => { for (const side of [L, R]) side.forEach((i, j) => { const p = P(i), w = wts[j] * g; if (w) move(p, r, (cx - p[0]) * w, 0); }); };
    const fw = k(cfg.fw); if (fw) band([234, 93, 132, 58], [454, 323, 361, 288], [1, 1, .75, .35], faceW * .2, .012 * fw);   /* 볼 옆 */
    const sl = k(cfg.slim) * 1.3; if (sl) band([132, 58, 172, 136, 150, 149, 176], [361, 288, 397, 365, 379, 378, 400], [.2, .55, .9, 1, .8, .45, .15], faceW * .17, .014 * sl);   /* 턱선 */
    /* 턱끝 볼륨이 턱 길이를 바꾸던 것은 뺌(12/06 09:15 하진 "볼륨은 꺼진 곳을 밝게 채우는 것") */
    if (A.some(v => !isFinite(v)) || B.some(v => !isFinite(v))) return [[], []];
    return [A.slice(0, 192), B.slice(0, 192)];
  }
  /* 잡티 지우기 자리: 얼굴 타원(이마 10 ~ 턱 152, 볼 234~454)을 얼굴 기울기대로, 빼는 곳은 눈 둘·눈썹 둘·입·콧구멍 (얼굴 좌표 타원) */
  const E0 = new Float32Array(28), V0 = new Float32Array(40), K0 = new Float32Array(20);
  function skinU(W, H) {
    const v = Math.max(0, Math.min(100, +cfg.sk || 0)) / 100 * amp, vo = Math.max(...Object.values(volOf(cfg))) / 100 * amp;
    gl.uniform1f(u.Sk, 0); gl.uniform1f(u.Vo, 0);
    if ((!v && !vo) || !lm || raw) return;
    const P = i => [lm[i].x * W, lm[i].y * H], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const top = P(10), chin = P(152), c = [(top[0] + chin[0]) / 2, (top[1] + chin[1]) / 2], L = dist(top, chin), fw = dist(P(234), P(454));
    if (!(fw >= 20 && L >= 20)) return;
    const ang = Math.atan2(chin[0] - top[0], chin[1] - top[1]), co = Math.cos(ang), si = Math.sin(ang);   /* 얼굴 세로축이 기울어진 만큼 */
    const toF = p => { const dx = p[0] - c[0], dy = p[1] - c[1]; return [dx * co - dy * si, dx * si + dy * co]; };
    gl.uniform4f(u.F, c[0], c[1], fw * .5, L * .5); gl.uniform2f(u.Fr, co, -si);
    if (v) {
      const ell = (ids, padX, padY, j) => { const q = ids.map(i => toF(P(i))); const xs = q.map(a => a[0]), ys = q.map(a => a[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); E0.set([(x0 + x1) / 2, (y0 + y1) / 2, Math.max(4, (x1 - x0) / 2 + padX), Math.max(4, (y1 - y0) / 2 + padY)], j * 4); };
      const g = fw * .03;
      ell([33, 133, 159, 145, 160, 144], g, g * 1.4, 0); ell([263, 362, 386, 374, 387, 373], g, g * 1.4, 1);   /* 눈(속눈썹까지) */
      ell([70, 63, 105, 66, 107, 46, 53, 52], g * .8, g, 2); ell([300, 293, 334, 296, 336, 276, 283, 282], g * .8, g, 3);   /* 눈썹 */
      ell([61, 291, 0, 17, 40, 270, 91, 321], g, g, 4);   /* 입술 */
      ell([98, 327, 2, 94, 240, 460], g * .5, g * .6, 5);   /* 콧구멍 */
      E0.set([0, 0, 0, 0], 24);
      gl.uniform1f(u.Sk, v); gl.uniform4fv(u.E, E0); gl.uniform1f(u.Sr, fw * .045);
    }
    if (vo) {
      /* 볼륨 부위(12/06 05:52 하진: 이마·팔자·T존·턱끝). 12/06 09:15 하진: 부위를 먼저 고르고 부위마다 세기, 지금이 50% → 최대 2배,
         자연스럽게, 이마는 가운데만이 아니라 이마 전체(가운데 + 양옆 겹쳐서 넓고 고르게) */
      const vv = volOf(cfg); V0.fill(0); K0.fill(0); let j = 0;
      const put = (p, rx, ry, kind, gain, part) => { const g = vv[part] / 100 * amp * 2; if (j >= 10 || !g) return; const q = toF(p); V0.set([q[0], q[1], rx, ry], j * 4); K0.set([kind, gain * g], j * 2); j++; };
      const mixP = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const fhH = dist(P(9), P(10));
      put(mixP(P(9), P(10), .5), fw * .3, fhH * .9, 0, .06, 'fh');   /* 이마 가운데 */
      for (const [s0, b0] of [[67, 105], [297, 334]]) put(mixP(P(s0), P(b0), .45), fw * .2, fhH * .75, 0, .045, 'fh');   /* 이마 양옆 */
      put(mixP(P(168), P(4), .45), fw * .07, dist(P(168), P(4)) * .7, 0, .06, 'tz');   /* T존: 콧대 따라 가늘게 빛 */
      for (const [w, m] of [[129, 61], [358, 291]]) for (const t of [.35, .7]) put(mixP(P(w), P(m), t), fw * .055, fw * .07, 1, .7, 'nl');   /* 팔자: 그늘을 주변 피부색으로 메움 */
      put(mixP(P(152), P(17), .35), fw * .12, fw * .08, 0, .06, 'ch');   /* 턱끝: 둥글게 빛만 */
      gl.uniform1f(u.Vo, vo); gl.uniform4fv(u.VE, V0); gl.uniform2fv(u.VK, K0);
    }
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
    skinU(W, H);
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
    if (faceOn(cfg)) { try { const r = lib.face.detectForVideo(video, ts); const f = r && r.faceLandmarks && r.faceLandmarks[0]; if (f) { smooth(f); lmAt = ts; DIAG.faceAt = new Date().toLocaleTimeString(); } else if (ts - lmAt > 400) { lm = null; amp = 0; } } catch { } }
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

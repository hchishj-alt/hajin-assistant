// 촬영 화면: 이터니아 전시 사이트의 "프롬프터 스튜디오"(eternia-exhibition/studio)를 엔진으로 옮겨 온 것.
// 대사는 읽는 시간(초)에 맞춰 올라가고, 녹화는 고른 비율(16:9·9:16)로 잘라 저장한다. 테두리 조명, 렌즈·화각·마이크 고르기, 격자, [[구간]] 표시.
// 여기에 더한 것: 테이크 보관(onTake), 무료/프로 잠금(limits·needPro), 목소리 따라가기(프로).
// 모양은 stage.css (#st2 아래로만 적용).

import { createFX, anyOn, faceOn, volOf, supported as fxSupported, FX0, DIAG as fxDiag } from './beauty.js';
const FXK = ['eye', 'nw', 'nb', 'nl', 'ph', 'fw', 'slim', 'sk', 'vol'];
const FXFREE = ['eye', 'slim'];   /* 무료로 쓰는 보정(12/14 하진 "눈 크기랑 얼굴 갸름하게만 무료, 나머진 프로") */
const VOLP = [['fh', '이마'], ['nl', '팔자'], ['tz', 'T존'], ['ch', '턱끝']];
// 보정 항목 이름: 칩에는 짧게, 슬라이더 위에는 길게
// 12/06 하진: 모든 항목이 0~100 한 방향(올리면 더 보정). 얼굴 너비는 '얼굴 작게'로.
const FXN = { eye: '눈', nw: '콧볼', nb: '콧대', nl: '코 길이', ph: '인중', fw: '얼굴 작게', slim: '갸름', sk: '잡티', vol: '볼륨' };
const FXL = { eye: '눈 크게', nw: '콧볼 줄이기', nb: '콧대 얇게', nl: '코 길이 (− 짧게 · + 길게)', ph: '인중 짧게', fw: '얼굴 작게', slim: '갸름하게', sk: '잡티 지우기', vol: '볼륨 (필러)' };
const sgn = v => String(Math.round(+v || 0));   /* 코 길이는 − 값도 */
// 아래 단추 줄 그림 (12/06 하진 "조명도 픽토그램, 조명 오른쪽에 여자 옆모습 픽토그램으로 보정")
const svg = d => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  cam: svg('<rect x="2.5" y="6.5" width="13" height="11" rx="3"/><path d="M15.5 10.6l5-2.8v8.4l-5-2.8z"/>'),
  light: svg('<path d="M9.2 17.2h5.6M10 20.4h4"/><path d="M12 3.2a6 6 0 0 0-3.6 10.8c.5.4.8 1 .8 1.6v1.6h5.6v-1.6c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3.2z"/>'),
  fx: svg('<path d="M10.6 3.4c2.9-.3 5.3 1.4 5.8 4.2l.2 1.1 1.7 2.7c.2.4 0 .8-.4.9l-1.3.3.2 1.3c.1.4-.1.7-.4.8l.2.7c.1.4-.1.8-.5.9l-.9.2-.2 1.3c-.1.8-.9 1.3-1.7 1.2l-1.6-.2v2.7"/><path d="M10.6 3.4C7 3.8 4.6 6.6 4.8 10.2c.2 2.7-.4 4.9-1.6 6.6 1.6.6 3.2.6 4.6 0 .3 1.4.2 2.8-.3 4.2"/><path d="M19.6 2.6v2.8M18.2 4h2.8"/>'),
};
const DEF = { mode: 'P', fsL: 44, fsP: 32, lh: 1.55, w: 80, fg: '#ffffff', bg: '#000000', dim: .35, ta: 'left', speed: 1, mk: 38, cd: 3, mirT: false, flv: false, beep: false, light: false, lv: 12, lt: '#ffffff', grid: false, dev: '', mic: '', q: 720, saveMir: true, viewMir: true, voice: false, cam: true, fov: 1, fx: { eye: 0, nw: 0, nb: 0, ph: 0, fw: 0, slim: 0, sk: 0, vol: 0, volP: { fh: 1, nl: 1, tz: 1, ch: 1 }, bg: 'off', bgc: '#00b140' }, fxV: 2 };
// 화각: 1은 카메라 그대로(전면은 대개 광각). 기기가 줌을 받으면 카메라 줌으로, 아니면 가운데를 잘라 키운다(미리 보기·저장 둘 다).
const FOVS = [1, 1.3, 1.6, 2];
const fovName = v => v + '×';   /* 12/06 하진 "가까운데 광각이래": 렌즈가 광각인지는 알 수 없어서 배율만 */
const KEY = 'prompter:stage';
const small = () => Math.min(innerWidth, innerHeight) < 700;
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function loadS() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
  if (!s) { try { s = JSON.parse(localStorage.getItem('pst_S') || 'null'); } catch {} } // 예전 스튜디오 설정 이어받기
  const pc = !small() && !matchMedia('(pointer:coarse)').matches; // PC 웹캠은 처음에 가로로
  const base = { ...DEF, mode: pc ? 'L' : 'P', fsL: small() ? 26 : 44, fsP: small() ? 24 : 32 };
  const o = { ...base, ...(s || {}) }; o.fx = { ...DEF.fx, ...((s && s.fx) || {}) };
  if (!s || s.fxV !== 2) { for (const k of FXK) o.fx[k] = 0; o.fxV = 2; }   /* 예전(-50~50, 얼굴 너비 반대 방향) 값은 한 번 0으로 */
  return o;
}
const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const autoSec = text => Math.max(5, Math.round(String(text || '').replace(/\[\[.+?\]\]|\s/g, '').length / 5.2));

const HTML = `
<div id="app">
  <header id="top">
    <button class="s-pill" id="backB" aria-label="나가기">‹ 나가기</button>
    <span id="ttl"></span>
    <div class="s-seg" role="group" aria-label="화면 비율"><button id="mL" aria-pressed="false"><span class="s-long">가로 </span>16:9</button><button id="mP" aria-pressed="true"><span class="s-long">세로 </span>9:16</button></div>
    <button class="s-pill" id="setBtn" aria-haspopup="dialog">설정</button>
  </header>
  <main id="stage">
    <div id="frame">
      <video id="cam" hidden autoplay muted playsinline></video><canvas id="fxc" hidden></canvas>
      <button type="button" id="fxCmp" hidden aria-label="누르는 동안 보정 전 보기">보정 전</button>
      <button type="button" id="fovB" hidden aria-label="확대 바꾸기">1×</button>
      <div id="tint"></div><div id="grid" hidden></div><div id="mark"></div>
      <div id="flip"><div id="script"></div></div>
      <div id="bar"></div><div id="rec" hidden>0:00</div><button type="button" id="wmB" class="noi18n" hidden aria-label="워터마크 지우기"><img src="icon.svg" alt="">PROMPRI EDIT<i aria-hidden="true">×</i></button><div id="msg" hidden></div><div id="mic" hidden>목소리 따라가는 중</div>
      <div id="count" hidden></div><div id="slate" hidden></div>
    </div>
    <div id="turn" hidden>폰을 가로로 돌리면 더 크게 보여요</div>
  </main>
  <footer id="dock">
    <div class="s-side">
      <div class="s-clock" id="clock"><b>0:00</b> / 0:00</div>
      <button class="s-icon" id="resetB" aria-label="처음으로">처음</button>
    </div>
    <button id="go" class="s-nocam" aria-label="시작"><i></i></button>
    <div class="s-side s-r">
      <div class="s-spd" role="group" aria-label="속도"><button id="sm" aria-label="느리게">−</button><output id="so">100%</output><button id="sp" aria-label="빠르게">+</button></div>
      <button class="s-icon s-pic" id="camB" aria-pressed="false" aria-label="카메라" title="카메라">${IC.cam}</button>
      <button class="s-icon s-pic" id="lightB" aria-pressed="false" aria-label="조명" title="조명">${IC.light}</button>
      <button class="s-icon s-pic" id="fxB" aria-pressed="false" aria-haspopup="dialog" aria-label="보정" title="보정">${IC.fx}<i class="s-new" id="fxNew" hidden>NEW</i></button>
    </div>
  </footer>
</div>
<aside class="s-fxp" id="pFx" hidden aria-label="보정">
  <div class="s-fxh" id="fxGrab"><i class="s-grab" aria-hidden="true"></i><b>보정 <em class="s-trial" id="fxTrial" hidden></em></b><button type="button" class="s-pill" id="fxCmpP" hidden>보정 전</button><button type="button" class="s-pill" id="fxReset">초기화</button><button type="button" class="s-pill" data-close>닫기</button></div>
  <p class="s-tip" id="fxMsg" hidden></p>
  <div class="s-chips" id="fxChips" role="tablist" aria-label="보정 항목">${FXK.map(k => `<button type="button" role="tab" data-k="${k}" aria-selected="false"><span>${FXN[k]}</span><b id="fx_${k}O">0</b></button>`).join('')}</div>
  <div class="s-pre" id="fxPre" aria-label="보정 템플릿"></div>
  <div class="s-fxs"><span id="fxRL">눈 크게</span><input type="range" id="fxR" min="0" max="100" step="1" aria-label="눈 크게"><output id="fxRO">0</output></div>
  <div class="s-tog s-volp" id="fxVolP" hidden role="radiogroup" aria-label="볼륨 넣을 곳 (먼저 고르고 아래 막대로 세기)">${VOLP.map(([k, n]) => `<button type="button" class="s-pill" role="radio" data-v="${k}" aria-checked="false">${n} <b id="fxV_${k}">0</b></button>`).join('')}</div>
  <p class="s-tip s-fxnote">이 기기 안에서만 처리돼요. 0이 원래 얼굴, 올릴수록 더 보정돼요. 맞춘 값은 다음에도 그대로 써요.</p>
</aside>
<aside class="s-sheet" id="pSet" hidden aria-label="설정">
  <div class="s-head" id="setGrab"><i class="s-grab" aria-hidden="true"></i><b>설정</b><button class="s-pill" data-close>닫기</button></div>
  <h2>글자</h2>
  <div class="s-row"><label for="fs">크기</label><input type="range" id="fs" min="16" max="120" step="2"><output id="fsO"></output></div>
  <div class="s-row"><label for="lh">줄 간격</label><input type="range" id="lh" min="1.1" max="2.2" step="0.05"><output id="lhO"></output></div>
  <div class="s-row"><label for="w">글 폭</label><input type="range" id="w" min="40" max="96" step="2"><output id="wO"></output></div>
  <div class="s-row"><span>글자 색</span><div class="s-sw" id="fgS"></div></div>
  <div class="s-row"><span>배경 색</span><div class="s-sw" id="bgS"></div></div>
  <div class="s-row"><label for="dim">배경 진하기</label><input type="range" id="dim" min="0" max="1" step="0.05"><output id="dimO"></output></div>
  <div class="s-row"><label for="ta">정렬</label><select id="ta"><option value="left">왼쪽</option><option value="center">가운데</option></select></div>
  <h2>스크롤</h2>
  <div class="s-row"><label for="spd">속도</label><input type="range" id="spd" min="0.5" max="2" step="0.05"><output id="spdO"></output></div>
  <div class="s-row"><label for="mk">읽는 줄 위치</label><input type="range" id="mk" min="10" max="70" step="2"><output id="mkO"></output></div>
  <div class="s-row"><label for="cd">카운트다운</label><select id="cd"><option value="0">없음</option><option value="3">3초</option><option value="5">5초</option><option value="10">10초</option></select></div>
  <div class="s-tog">
    <button class="s-pill" id="voiceB" aria-pressed="false">목소리 따라가기 <em class="s-pro" id="voicePro">프로</em></button>
    <button class="s-pill" id="mirT" aria-pressed="false">글자 좌우 반전</button>
    <button class="s-pill" id="flv" aria-pressed="false">글자 상하 반전</button>
    <button class="s-pill" id="beep" aria-pressed="false">시작 신호음·플래시</button>
  </div>
  <p class="s-tip">목소리 따라가기를 켜면 버튼을 누르지 않아도 읽는 만큼 대사가 따라 올라와요(실험 기능, 크롬·사파리).</p>
  <h2>카메라</h2>
  <div class="s-row"><label for="dev">카메라·렌즈</label><select id="dev"><option value="">기본 (전면)</option></select></div>
  <div class="s-row"><span>확대</span><div class="s-seg s-fov" id="fovS" role="group" aria-label="확대">${FOVS.map(v => `<button type="button" data-f="${v}" aria-pressed="false"${v == 1 ? '' : ' class="noi18n"'}>${fovName(v)}</button>`).join('')}</div></div>
  <p class="s-tip">1×가 카메라 그대로예요. 너무 넓게 나오면 1.3×·1.6×·2×로 확대해 보세요. 화면 오른쪽 아래 단추로도 바꿀 수 있고, 고른 배율 그대로 저장돼요. 폰을 세로로 들 때 가로 16:9를 고르면 가운데 띠만 써서 많이 확대돼 보여요.</p>
  <p class="s-tip" id="camRes"></p>
  <button class="s-pill" id="diag" type="button">진단 정보 복사</button>
  <div class="s-row"><label for="micS">마이크</label><select id="micS"><option value="">기본 마이크</option></select></div>
  <div class="s-row"><label for="q">저장 화질</label><select id="q"><option value="1080">1080p (프로)</option><option value="720">720p</option></select></div>
  <div class="s-tog">
    <button class="s-pill" id="saveMir" aria-pressed="true">좌우 반전해서 저장</button>
    <button class="s-pill" id="viewMir" aria-pressed="true">거울처럼 보기</button>
    <button class="s-pill" id="gridB" aria-pressed="false">3분할 격자</button>
  </div>
  <p class="s-tip">카메라를 켜고 가운데 버튼을 누르면 녹화가 시작되고, 다시 누르면 영상이 저장돼요. 영상은 고른 비율(16:9 또는 9:16)로 잘려 저장되고 대사와 격자는 들어가지 않아요. 찍은 영상은 대본 화면의 "찍은 테이크"에 모여요.</p>
  <h2>카메라 배경</h2>
  <div class="s-row"><span>배경</span><div class="s-seg" id="fxBg" role="group" aria-label="카메라 배경"><button type="button" data-b="off">그대로</button><button type="button" data-b="color">단색</button><button type="button" data-b="blur">흐림</button></div></div>
  <div class="s-row" id="fxCRow"><span>바꿀 색</span><div class="s-sw" id="fxC"></div></div>
  <p class="s-tip">카메라 뒤 배경을 단색이나 흐림으로 바꿔요. 이 기기 안에서만 처리되고 저장되는 영상에도 들어가요.</p>
  <h2>조명</h2>
  <div class="s-row"><label for="lv">밝기(테두리)</label><input type="range" id="lv" min="4" max="45" step="1"><output id="lvO"></output></div>
  <div class="s-row"><span>조명 색</span><div class="s-sw" id="ltS"></div></div>
  <div class="s-tog"><button class="s-pill" id="lightAll">전체 화면 조명</button><button class="s-pill" id="fullB">전체 화면</button></div>
  <p class="s-tip">조명은 화면 테두리를 밝게 켜 얼굴을 비춰요. 화면 밝기를 최대로 올리면 더 밝아요. 전체 화면 조명은 화면을 누르면 꺼져요.</p>
  <h2>단축키 (PC·블루투스 리모컨)</h2>
  <p class="s-tip">Space 시작·멈춤 · ↑↓ 속도 · PageUp/PageDown 대사 위치 · 마우스 휠이나 드래그로 대사 위치 이동</p>
  <button class="s-pill" id="defaults">설정 초기화</button>
</aside>
<div id="flood" hidden></div>`;

/**
 * mountStage({ script:{id,title,body,sec}, limits:()=>({recSec,voice,hq}), needPro(kind), onTake({blob,mime,dur,name}), onSec(sec), onExit() })
 * 돌려주는 함수를 부르면 카메라·타이머·이벤트를 모두 정리한다.
 */
export function mountStage({ script: T, limits, needPro, onTake, onSec, onExit, parts: scenes = null, part = 0, onPart }) {
  const root = document.createElement('div'); root.id = 'st2'; root.innerHTML = HTML; document.body.append(root);
  const $ = id => root.querySelector('#' + id);
  let S = loadS();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  if (!T.sec) T.sec = autoSec(T.body);
  let dz = 1, hwBase = 0, playing = false, elapsed = 0, last = 0, raf = 0, counting = 0, actx = null, stream = null, recd = null, chunks = [], recT0 = 0, recTimer = 0, cv = null, recW = 0, recH = 0, alive = true;
  const scriptEl = $('script'), stage = $('stage'), frame = $('frame'), cam = $('cam');
  let fxc = $('fxc'), fx = null, fxBusy = false;
  const dur = () => Math.max(5, T.sec) / S.speed;
  const fsNow = () => S.mode == 'L' ? S.fsL : S.fsP;
  const L = () => limits();
  if (S.q == 1080 && !L().hq) S.q = 720;
  if (S.voice && !L().voice) S.voice = false;

  // 대사: 낱말마다 span (목소리 따라가기용), [[구간]]은 작은 표시
  const words = []; let normAll = '';
  function renderScript() {
    words.length = 0; normAll = '';
    const parts = String(T.body || ' ').split(/(\[\[.+?\]\]\n?)/);
    scriptEl.innerHTML = parts.map(p => {
      const m = p.match(/^\[\[(.+?)\]\]\n?$/);
      if (m) return `<span class="s-cue">${esc(m[1])}</span>`;
      return p.split(/(\s+)/).map(tok => {
        if (!tok || /^\s+$/.test(tok)) return esc(tok);
        const n = norm(tok); const i = words.length;
        words.push({ n0: normAll.length, n1: normAll.length + n.length }); normAll += n;
        return `<span class="w" data-i="${i}">${esc(tok)}</span>`;
      }).join('');
    }).join('');
    const ttl = $('ttl'), name = T.title || (T.body || '').trim().split('\n')[0] || '대본';
    if (scenes && scenes.length > 1) {
      // 씬 고르기: 제목 자리를 누르면 폰 기본 고르기 창이 뜬다
      ttl.innerHTML = `<span class="s-pn">${esc(scenes[part])}</span><span class="s-pt">${esc(name)}</span><select aria-label="찍을 씬">${scenes.map((n, i) => `<option value="${i}"${i == part ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
      const sel = ttl.querySelector('select');
      sel.onchange = () => { if (recd) { sel.value = part; say('녹화가 끝난 뒤에 씬을 바꿀 수 있어요'); return; } onPart?.(+sel.value); };
    } else ttl.textContent = name;
  }
  const spans = () => scriptEl.querySelectorAll('.w');

  const standalone = () => { try { return matchMedia('(display-mode: standalone)').matches || !!navigator.standalone; } catch { return false; } };
  let lvhEl = null; const lvh = () => { if (!lvhEl) { lvhEl = document.createElement('div'); lvhEl.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:100vh;height:100lvh;visibility:hidden;pointer-events:none'; root.append(lvhEl); } return lvhEl.getBoundingClientRect().height; };
  function fit() {
    /* 아이폰: 화면 높이를 실제 보이는 높이로 맞춤(아래 단추 줄이 잘리지 않게) */
    /* 12/06 09:09 하진 진단 숫자(아이폰 홈 화면 앱): 화면 912, innerHeight·visualViewport 844(= 912 - 위 상태 표시줄 68), 100vh·100lvh 912.
       홈 화면 앱은 화면 맨 위(상태 표시줄 밑)부터 그리는데 innerHeight가 상태 표시줄만큼 작게 나옴 → 촬영 화면을 844에서 잘라 아래 68이 비고 단추 줄이 반만 보였음.
       → 홈 화면 앱이고 키보드가 없으면 100lvh(실제 화면 높이)로. 사파리 브라우저는 주소창 때문에 lvh가 더 크니 예전처럼 visualViewport 높이 */
    let vh = (window.visualViewport && visualViewport.height) || innerHeight;
    if (standalone() && vh >= innerHeight - 1) { const L = lvh(); if (L > vh && L - vh <= 120) vh = L; }
    root.style.height = Math.round(vh) + 'px'; root.style.bottom = 'auto';
    /* 보정 판이 열려 있으면 화면(진행 막대·'보정 전' 단추 포함)이 판 위에서 끝나게 줄임(12/06 하진: 판이 아래 막대를 가림) */
    const fxp = $('pFx'); stage.style.paddingBottom = '';
    let under = 0; if (fxp && !fxp.hidden) { const ftop = root.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(fxp).bottom) || 0) - fxp.offsetHeight;   /* 올라오는 움직임과 상관없이 다 올라왔을 때 자리 */
      under = Math.max(0, Math.round(stage.getBoundingClientRect().bottom - ftop) + 6); if (under > stage.clientHeight * .6) under = 0; stage.style.paddingBottom = under ? under + 'px' : ''; }
    const r = S.mode == 'L' ? 16 / 9 : 9 / 16, pad = S.light ? Math.min(stage.clientWidth, stage.clientHeight - under) * S.lv / 100 : 0, pw = stage.clientWidth - pad * 2, ph = stage.clientHeight - under - pad * 2;
    let w = pw, h = w / r; if (h > ph) { h = ph; w = h * r; }
    frame.style.width = Math.floor(w) + 'px'; frame.style.height = Math.floor(h) + 'px';
    $('turn').hidden = !(S.mode == 'L' && innerHeight > innerWidth && small() && !S.light);
  }
  function apply() {
    $('wmB').hidden = !L().wm;
    $('mL').setAttribute('aria-pressed', S.mode == 'L'); $('mP').setAttribute('aria-pressed', S.mode == 'P');
    frame.style.setProperty('--sbg', S.bg); scriptEl.style.setProperty('--sfg', S.fg); scriptEl.style.setProperty('--fs', fsNow() + 'px');
    scriptEl.style.setProperty('--lh', S.lh); scriptEl.style.setProperty('--w', S.w + '%'); scriptEl.style.setProperty('--ta', S.ta);
    $('mark').style.top = S.mk + '%'; $('flip').style.transform = `scale(${S.mirT ? -1 : 1},${S.flv ? -1 : 1})`;
    $('tint').style.opacity = stream ? S.dim : 1; cam.style.transform = fxc.style.transform = `scale(${S.viewMir ? -dz : dz},${dz})`; fxUi(); $('fovB').hidden = !stream; $('fovB').textContent = fovName(S.fov); $('fovS').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.f == S.fov)); $('grid').hidden = !S.grid;
    stage.style.background = S.light ? S.lt : '';
    const press = { lightB: S.light, camB: !!stream, mirT: S.mirT, flv: S.flv, beep: S.beep, saveMir: S.saveMir, viewMir: S.viewMir, gridB: S.grid, voiceB: S.voice };
    for (const k in press) $(k).setAttribute('aria-pressed', !!press[k]);
    $('voicePro').hidden = L().voice;
    $('go').classList.toggle('s-nocam', !stream);
    const val = { fs: fsNow(), lh: S.lh, w: S.w, dim: S.dim, spd: S.speed, mk: S.mk, lv: S.lv, cd: S.cd, ta: S.ta, q: S.q }; for (const k in val) $(k).value = val[k];
    $('fsO').textContent = fsNow(); $('lhO').textContent = (+S.lh).toFixed(2); $('wO').textContent = S.w + '%'; $('dimO').textContent = Math.round(S.dim * 100) + '%';
    $('spdO').textContent = Math.round(S.speed * 100) + '%'; $('mkO').textContent = S.mk + '%'; $('lvO').textContent = S.lv;
    for (const [id, k] of [['fgS', 'fg'], ['bgS', 'bg'], ['ltS', 'lt']]) [...$(id).children].forEach(b => { if (b.tagName == 'BUTTON') b.setAttribute('aria-pressed', b.dataset.c == S[k]); else b.value = S[k]; });
    fit(); draw();
  }
  let lastRead = -2;
  function draw() {
    const top = frame.clientHeight * S.mk / 100, h = scriptEl.scrollHeight, p = Math.min(elapsed / dur(), 1.1);
    scriptEl.style.transform = `translateY(${top - p * h}px)`; $('bar').style.width = Math.min(p, 1) * 100 + '%';
    const c = $('clock'); c.innerHTML = `<b>${fmt(elapsed)}</b> / ${fmt(T.sec)}`; c.classList.toggle('s-over', elapsed > T.sec + 2);
    $('so').textContent = Math.round(S.speed * 100) + '%';
    const on = playing || !!counting; $('go').classList.toggle('s-on', on); $('go').setAttribute('aria-label', on ? '멈춤' : '시작');
    if (root.classList.contains('playing') != on) { root.classList.toggle('playing', on); fit(); draw(); }
    // 노란 선을 지난 낱말은 흐리게
    const y = p * h - fsNow() * 0.6; const sp = spans(); let k = -1;
    for (let i = 0; i < sp.length; i++) { if (sp[i].offsetTop < y) k = i; else break; }
    if (k !== lastRead) { lastRead = k; sp.forEach((s, i) => s.classList.toggle('read', i <= k)); }
  }
  function tick(now) {
    if (!playing) return; elapsed += (now - last) / 1000; last = now; draw();
    if (elapsed > dur() * 1.1 + (recd ? 2 : 0)) { stop(); draw(); return; }
    raf = requestAnimationFrame(tick);
  }
  function stop() { recStop(); playing = false; cancelAnimationFrame(raf); clearTimeout(counting); counting = 0; $('count').hidden = true; }
  function signal() {
    $('slate').hidden = false; setTimeout(() => $('slate').hidden = true, 90);
    try { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 1000; g.gain.value = .25; o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + .12); } catch {}
  }
  function start() {
    closeSheets(); if (elapsed >= dur()) elapsed = 0; let n = elapsed > 0 ? 0 : +S.cd;
    if (S.beep) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch {} }
    const step = () => {
      if (!alive) return;
      if (n > 0) { $('count').hidden = false; $('count').textContent = n; n--; counting = setTimeout(step, 1000); draw(); }
      else {
        counting = 0; $('count').hidden = true; if (S.beep && elapsed == 0) signal(); recStart();
        if (!S.voice) { playing = true; last = performance.now(); raf = requestAnimationFrame(tick); }
        draw();
      }
    };
    step();
  }
  function toggle() { if (playing || counting || recd) { stop(); draw(); } else start(); }
  function say(t) { const m = $('msg'); m.textContent = t; m.hidden = !t; if (t) setTimeout(() => { if (m.textContent == t) m.hidden = true; }, 9000); }

  /* 카메라 */
  // 카메라를 못 열었을 때: 왜인지, 어떻게 푸는지, 다시 하기 단추. 대사는 그대로 흘려 볼 수 있다.
  function camErr(name) {
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const how = name == 'NotAllowedError'
      ? (ios ? '설정 앱 › 사파리 › 카메라·마이크를 "허용"으로 바꾸거나, 주소창의 「가가」 › 웹 사이트 설정에서 허용해 주세요.' : '주소창 왼쪽 자물쇠(또는 카메라) 아이콘을 눌러 카메라와 마이크를 허용해 주세요.')
      : name == 'NotReadableError' ? '다른 앱(줌·카메라 앱 등)이 카메라를 쓰고 있어요. 그 앱을 닫아 주세요.'
      : name == 'NotFoundError' ? '이 기기에서 카메라를 찾지 못했어요.' : '카메라를 열지 못했어요.';
    const m = $('msg'); m.hidden = false; m.classList.add('err');
    m.innerHTML = `<b>${name == 'NotAllowedError' ? '카메라 권한이 막혀 있어요' : '카메라를 열 수 없어요'}</b><span>${how}</span><span class="dim">대사는 카메라 없이도 흘려 볼 수 있어요.</span><button type="button" id="camRetry">다시 해 보기</button>`;
    m.onpointerdown = m.onpointerup = e => e.stopPropagation();
    $('camRetry').onclick = e => { e.stopPropagation(); m.classList.remove('err'); m.hidden = true; camOn(); };
  }
  async function camOn() {
    camOff(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say('이 화면에서는 카메라를 쓸 수 없어요. 크롬이나 사파리에서 주소를 직접 열어 주세요.'); apply(); return; }
    const tall = innerHeight > innerWidth && small();
    /* 아이폰은 가로 숫자로 달라고 해야 세로로 돌려서 줌. 세로 숫자로 달라면 가운데를 잘라 줘서 2~3배 확대돼 보였음(12/06 하진 캡처).
       4:3(1920×1440)이 센서 전체라 가장 넓게 나옴 */
    const video = Object.assign(IOS ? { width: { ideal: 1920 }, height: { ideal: 1440 }, frameRate: { ideal: 30 } } : { width: { ideal: tall ? 1080 : 1920 }, height: { ideal: tall ? 1920 : 1080 }, frameRate: { ideal: 30 } }, S.dev ? { deviceId: { exact: S.dev } } : { facingMode: 'user' });
    let st;
    // 카메라가 켜지는 동안(권한 창 포함) 움직이는 대기 표시
    const m = $('msg'); m.classList.remove('err'); m.classList.add('busy'); m.hidden = false;
    m.innerHTML = '<span class="sload" aria-hidden="true"><i></i><i></i><i></i></span><span>카메라를 켜는 중이에요</span>';
    const unbusy = () => m.classList.remove('busy');
    try { st = await navigator.mediaDevices.getUserMedia({ video, audio: S.mic ? { deviceId: { exact: S.mic } } : true }); }
    catch (e) {
      unbusy();
      if (S.dev || S.mic) { S.dev = ''; S.mic = ''; save(); return camOn(); }
      stream = null; camErr(e.name); apply(); return;
    }
    unbusy();
    if (!alive) { st.getTracks().forEach(t => t.stop()); return; }
    stream = st; cam.srcObject = stream; cam.hidden = false; $('msg').classList.remove('err'); say('');
    try {
      const ds = await navigator.mediaDevices.enumerateDevices();
      for (const [id, kind, k, first] of [['dev', 'videoinput', 'dev', '기본 (전면)'], ['micS', 'audioinput', 'mic', '기본 마이크']]) {
        const sel = $(id); sel.length = 0; sel.add(new Option(first, ''));
        ds.filter(d => d.kind == kind && d.deviceId && d.deviceId != 'default').forEach((d, i) => sel.add(new Option(d.label || (kind == 'videoinput' ? '카메라 ' : '마이크 ') + (i + 1), d.deviceId))); sel.value = S[k];
      }
    } catch {}
    try { const st0 = stream.getVideoTracks()[0].getSettings(); $('camRes').textContent = `지금 카메라 ${st0.width || cam.videoWidth}×${st0.height || cam.videoHeight}`; } catch {}
    hwBase = 0; try { const tr = stream.getVideoTracks()[0], z = tr.getCapabilities && tr.getCapabilities().zoom; if (z && z.max > z.min) hwBase = Math.min(z.max, Math.max(z.min, 1));   /* 12/06 하진 "누를 때마다 계속 커짐": 아이폰은 카메라를 다시 켜도 앞서 건 줌이 남아 있어서, 지금 줌을 기준으로 잡으면 배율이 쌓였음 → 항상 1(기본) 기준 */ } catch {}
    await setFov(S.fov);
    apply(); fxApply();
  }
  // 기기 카메라 줌이 되면 그걸로(화질이 낫다), 모자라거나 안 되면 남는 만큼 가운데를 잘라 키운다.
  async function setFov(v) {
    S.fov = FOVS.includes(+v) ? +v : 1; let got = 1;
    const tr = stream && stream.getVideoTracks()[0];
    if (tr && hwBase) {
      const z = tr.getCapabilities().zoom, want = Math.min(z.max, hwBase * S.fov);
      try { await tr.applyConstraints({ advanced: [{ zoom: want }] }); got = (tr.getSettings().zoom || hwBase) / hwBase; } catch { got = 1; }
    }
    dz = Math.max(1, S.fov / Math.max(got, 1)); apply();
  }
  function camOff(keep) { recStop(); if (fx) fx.stop(); fxc.hidden = true; if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } cam.hidden = true; cam.srcObject = null; if (!keep) apply(); }
  // 무료 녹화 워터마크(12/14 하진): 오른쪽 아래 로고 + PROMPRI EDIT. 프로·체험 없는 무료만(limits().wm)
  const wmIcon = new Image(); wmIcon.src = new URL('icon.svg', import.meta.url).href;
  function drawWm(g) {
    const u = Math.round(Math.min(recW, recH) * 0.05), pad = Math.round(u * 0.8), txt = 'PROMPRI EDIT';
    g.setTransform(1, 0, 0, 1, 0, 0); g.save(); g.globalAlpha = 0.85;
    g.font = `800 ${Math.round(u * 0.62)}px -apple-system, system-ui, sans-serif`; g.textBaseline = 'middle';
    const tw = g.measureText(txt).width, x = recW - pad - tw, y = recH - pad - u / 2;
    if (wmIcon.complete && wmIcon.naturalWidth) g.drawImage(wmIcon, x - u - u * 0.3, y - u / 2, u, u);
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = u * 0.25; g.fillStyle = '#fff'; g.fillText(txt, x, y);
    g.restore();
  }
  function paint() {
    if (!recd || !cv) return; const g = cv.getContext('2d'), useFx = fx && fx.on && !fxc.hidden, srcEl = useFx ? fxc : cam, vw = useFx ? fxc.width : cam.videoWidth, vh = useFx ? fxc.height : cam.videoHeight;
    if (vw && vh) { const s = Math.max(recW / vw, recH / vh) * dz, dw = vw * s, dh = vh * s; g.setTransform(S.saveMir ? -1 : 1, 0, 0, 1, S.saveMir ? recW : 0, 0); g.drawImage(srcEl, (recW - dw) / 2, (recH - dh) / 2, dw, dh); }
    if (L().wm) drawWm(g);
    if (cam.requestVideoFrameCallback) cam.requestVideoFrameCallback(paint); else requestAnimationFrame(paint);
  }
  function recStart() {
    if (!stream || recd || !window.MediaRecorder) return;
    const mt = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    const q = (+S.q >= 1080 && L().hq) ? 1080 : 720, long = Math.round(q * 16 / 9);
    recW = S.mode == 'L' ? long : q; recH = S.mode == 'L' ? q : long; let src = stream;
    try { cv = cv || document.createElement('canvas'); cv.width = recW; cv.height = recH; const cs = cv.captureStream(30); stream.getAudioTracks().forEach(t => cs.addTrack(t)); src = cs; } catch { cv = null; src = stream; }
    chunks = [];
    try { recd = new MediaRecorder(src, { mimeType: mt || undefined, videoBitsPerSecond: q >= 1080 ? 8e6 : 4e6, audioBitsPerSecond: 160e3 }); } catch (e) { say('녹화를 시작하지 못했어요 (' + e.name + ')'); return; }
    const r = recd;
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      const d = (performance.now() - recT0) / 1000;
      const blob = new Blob(chunks, { type: mt || 'video/webm' }); chunks = [];
      if (blob.size && alive) onTake({ blob, mime: blob.type, dur: d });
    };
    // 저장 공간이 모자라면 미리 알림(1분 ≈ 720p 30MB · 1080p 60MB)
    try { navigator.storage?.estimate?.().then(e => { const free = (e.quota || 0) - (e.usage || 0); if (e.quota && free < 400e6) say(`저장 공간이 ${Math.max(0, Math.round(free / 1e6))}MB 남았어요. 지난 테이크를 사진첩에 저장하고 지우면 더 길게 찍을 수 있어요.`); }); } catch {}
    r.start(1000); recT0 = performance.now(); $('rec').hidden = false; if (cv) paint();
    recTimer = setInterval(() => {
      const t = (performance.now() - recT0) / 1000, cap = L().recSec;
      $('rec').textContent = cap < Infinity ? `${fmt(t)} / ${fmt(cap)}` : fmt(t);
      if (t >= cap) { stop(); draw(); setTimeout(() => needPro('rec'), 700); }
    }, 250);
  }
  function recStop() {
    if (!recd) return; clearInterval(recTimer); $('rec').hidden = true; $('rec').textContent = '0:00';
    const r = recd; recd = null; try { r.stop(); } catch {}
  }

  /* 보정 (beauty.js): 얼굴 6가지 + 배경. 값이 하나라도 있으면 카메라 화면 대신 보정한 화면(fxc)을 보여 주고 그걸 녹화 */
  const fxOk = k => L().fxAll || FXFREE.includes(k);
  /* 프로가 아니면 잠긴 항목은 0으로 보고 그림(맞춰 둔 값은 남겨 둬서 프로가 되면 그대로 살아남) */
  const fxEff = () => { if (L().fxAll) return S.fx; const o = { ...S.fx, vol: 0, volV: { fh: 0, nl: 0, tz: 0, ch: 0 } }; for (const k of FXK) if (!FXFREE.includes(k)) o[k] = 0; return o; };
  const fxCur = () => FXK.includes(S.fxK) && fxOk(S.fxK) ? S.fxK : 'eye';
  const volPart = () => VOLP.some(x => x[0] == S.fxVP) ? S.fxVP : 'fh';
  function fxUi() {
    const c = fxEff(), k0 = fxCur();
    for (const k of FXK) { const v = +c[k] || 0, b = $('fxChips').querySelector(`[data-k="${k}"]`), lk = !fxOk(k); $('fx_' + k + 'O').textContent = lk ? '프로' : sgn(v); b.setAttribute('aria-selected', k == k0); b.classList.toggle('s-set', !!v); b.classList.toggle('s-lock', lk); }
    const r = $('fxR'); r.min = k0 == 'nl' ? -100 : 0; r.value = +c[k0] || 0; r.setAttribute('aria-label', FXL[k0]); $('fxRL').textContent = FXL[k0]; $('fxRO').textContent = sgn(c[k0]);
    /* 볼륨(12/06 09:15 하진): 부위를 먼저 고르고 막대로 그 부위 세기. 칩 숫자는 가장 센 부위 */
    const vv = volOf(c), vp = volPart(); $('fxVolP').hidden = k0 != 'vol';
    $('fxVolP').querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.v == vp)); b.classList.toggle('s-on', b.dataset.v == vp); $('fxV_' + b.dataset.v).textContent = vv[b.dataset.v]; });
    $('fx_volO').textContent = fxOk('vol') ? Math.max(...Object.values(vv)) : '프로'; $('fxChips').querySelector('[data-k="vol"]').classList.toggle('s-set', Object.values(vv).some(Boolean));
    if (k0 == 'vol') { const nm = (VOLP.find(x => x[0] == vp) || [, ''])[1]; r.value = vv[vp]; $('fxRL').textContent = '볼륨 · ' + nm; r.setAttribute('aria-label', '볼륨 ' + nm); $('fxRO').textContent = vv[vp]; }
    { const te = L().fxTrialEnd, t = $('fxTrial'), d = te ? Math.ceil((te - Date.now()) / 864e5) : 0; t.hidden = !(d > 0); if (d > 0) t.textContent = `무료 체험 ${d}일 남음`; }
    preUi();
    $('fxBg').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.b == (c.bg || 'off')));
    $('fxCRow').hidden = c.bg != 'color';
    [...$('fxC').children].forEach(b => { if (b.tagName == 'BUTTON') b.setAttribute('aria-pressed', b.dataset.c == c.bgc); else b.value = c.bgc; });
    $('fxB').setAttribute('aria-pressed', faceOn(c)); let seen = false; try { seen = !!localStorage.getItem('prompter:fxSeen'); } catch {} $('fxNew').hidden = seen;
    $('fxCmp').hidden = $('fxCmpP').hidden = !anyOn(c) || !stream || fxc.hidden;
  }
  // 12/06 하진 PC에서 보정을 켜면 회색만 나옴 → 보정 화면이 안 그려지면 원래 카메라로 돌아가 찍게 함(값은 그대로 둠)
  let fxDead = false;
  function fxFail(why) {
    console.warn('보정 실패', why); if (!alive) return;
    fxDead = true; try { fx && fx.destroy(); } catch {} fx = null; fxc.hidden = true; fxUi(); apply();
    fxMsg('보정을 불러오지 못했어요. 원래 카메라로 찍어요.');
  }
  async function fxApply() {
    const c = fxEff(), on = anyOn(c) && !!stream;
    if (!on) { if (fx) fx.stop(); fxc.hidden = true; fxUi(); return; }
    if (fxDead) { fxc.hidden = true; fxUi(); return; }
    if (!fxSupported()) { fxMsg('이 브라우저에서는 보정을 쓸 수 없어요. 최신 크롬이나 사파리에서 열어 주세요.'); return; }
    if (!fx) { fx = createFX(cam, { onFail: fxFail }); if (!fx) { fxMsg('이 기기에서는 보정을 쓸 수 없어요.'); return; } fx.canvas.id = 'fxc'; fx.canvas.hidden = true; fx.canvas.style.transform = fxc.style.transform; fxc.replaceWith(fx.canvas); fxc = fx.canvas; }
    const me = fx, first = !fx.ready; if (first && !fxBusy) { fxBusy = true; fxMsg('보정 준비 중이에요. 처음 한 번만 받아요(약 18MB).'); }
    try { await me.set(c); } catch (e) { console.warn(e); fxBusy = false; fxDiag.load = fxDiag.load || String(e && e.message || e).slice(0, 160); fxMsg(`보정 도구를 받지 못했어요(${fxDiag.step || '도구'}). 다시 켜 보고, 그래도 안 되면 설정 › 진단 정보 복사를 보내 주세요.`); return; }
    fxBusy = false; if (first) fxMsg('');
    if (!alive || !stream || fx !== me || me.dead) return;
    me.start(); fxc.hidden = false; fxUi(); apply();
  }
  function fxMsg(t) { const m = $('fxMsg'); m.textContent = t; m.hidden = !t; if (t && $('pFx').hidden) say(t); }
  function fxSet(patch) { S.fx = { ...S.fx, ...patch }; save(); fxUi(); fxApply(); }
  /* 보정 템플릿(12/14 하진 "템플릿으로 저장해서 꺼내 쓰게"): S.fxPre = [{id, name, fx}] 이 기기에만, 8개까지 */
  function fxSnap() { const o = {}; for (const k of FXK) o[k] = +S.fx[k] || 0; o.volV = { ...volOf(S.fx) }; return o; }
  function sameFx(a, b) { return FXK.every(k => (+a[k] || 0) === (+b[k] || 0)) && ['fh', 'nl', 'tz', 'ch'].every(k => (+(a.volV || {})[k] || 0) === (+(b.volV || {})[k] || 0)); }
  var preEdit = false;
  function preUi() {
    const box = $('fxPre'), L0 = S.fxPre || [], cur = L0.find(p => sameFx(p.fx, S.fx));
    if (preEdit) {
      if ($('fxPreN')) return;
      box.innerHTML = `<input class="s-prein noi18n" id="fxPreN" maxlength="16" aria-label="템플릿 이름" value="${esc('보정 ' + (L0.length + 1))}"><button type="button" class="s-pill s-on" id="fxPreOk">저장</button><button type="button" class="s-pill" id="fxPreNo">취소</button>`;
      const inp = $('fxPreN'); setTimeout(() => { inp.focus(); inp.select(); }, 30);
      inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') $('fxPreOk').click(); if (e.key === 'Escape') $('fxPreNo').click(); };
      $('fxPreOk').onclick = () => { const n = inp.value.trim() || '보정 ' + (L0.length + 1); S.fxPre = [...L0, { id: Date.now().toString(36), name: n.slice(0, 16), fx: fxSnap() }].slice(-8); preEdit = false; save(); preUi(); say('템플릿으로 저장했어요'); };
      $('fxPreNo').onclick = () => { preEdit = false; preUi(); };
      return;
    }
    box.innerHTML = L0.map(p => `<button type="button" class="s-pill s-prep noi18n${cur === p ? ' s-on' : ''}" data-id="${p.id}" aria-pressed="${cur === p}">${esc(p.name)}</button>`).join('')
      + (cur ? `<button type="button" class="s-pill s-pred" data-del="${cur.id}">삭제</button>` : '')
      + (!cur && faceOn(S.fx) && L0.length < 8 ? `<button type="button" class="s-pill s-pres" id="fxPreAdd">+ 템플릿 저장</button>` : '')
      + (!L0.length && !faceOn(S.fx) ? '<span class="s-pret">값을 맞추고 템플릿으로 저장해 두면 다음에 바로 꺼내 써요</span>' : '');
  }
  function fxBind() {
    const r = $('fxR'), p = $('pFx');
    r.oninput = () => { let v = +r.value; if (Math.abs(v) <= 2) v = 0;
      if (fxCur() == 'vol') { const vv = { ...volOf(fxEff()), [volPart()]: v }; return fxSet({ volV: vv, vol: Math.max(...Object.values(vv)) }); }
      fxSet({ [fxCur()]: v }); };   /* 0 근처는 0으로 붙음 */
    const lift = () => p.classList.remove('s-drag');
    r.addEventListener('pointerdown', () => p.classList.add('s-drag')); r.addEventListener('change', lift); r.addEventListener('pointerup', lift); r.addEventListener('pointercancel', lift); r.addEventListener('blur', lift);
    $('fxChips').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (!fxOk(b.dataset.k)) { closeSheets(); needPro('fx'); return; } S.fxK = b.dataset.k; save(); fxUi(); };
    $('fxVolP').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.fxVP = b.dataset.v; save(); fxUi(); };   /* 부위 고르기 */   /* 부위마다 켜고 끄기(12/06 하진) */
    $('fxReset').onclick = () => fxSet({ volV: { fh: 0, nl: 0, tz: 0, ch: 0 }, eye: 0, nw: 0, nb: 0, nl: 0, ph: 0, fw: 0, slim: 0, sk: 0, vol: 0 });
    $('fxPre').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'fxPreAdd') { preEdit = true; return preUi(); }
      if (b.dataset.del) { S.fxPre = (S.fxPre || []).filter(p => p.id !== b.dataset.del); save(); preUi(); return; }
      const p = (S.fxPre || []).find(x => x.id === b.dataset.id); if (!p) return;
      const v = p.fx.volV || {}; fxSet({ ...p.fx, volV: { fh: 0, nl: 0, tz: 0, ch: 0, ...v }, vol: Math.max(0, ...Object.values(v).map(Number)) });
      if (!L().fxAll && FXK.some(k => !FXFREE.includes(k) && (+p.fx[k] || 0))) say('무료는 눈 크게·갸름하게만 적용돼요');
    };
    $('fxBg').onclick = e => { const b = e.target.closest('button'); if (b) { if (b.dataset.b != 'off') fxDead = false; fxSet({ bg: b.dataset.b }); } };
    const box = $('fxC'); ['#00b140', '#0047bb', '#ffffff', '#111317', '#ffd6e6', '#cfe3ff'].forEach(c => { const b = document.createElement('button'); b.dataset.c = c; b.style.background = c; b.setAttribute('aria-label', c == '#00b140' ? '크로마 그린' : c == '#0047bb' ? '크로마 블루' : c); b.onclick = () => fxSet({ bgc: c }); box.appendChild(b); });
    const ci = document.createElement('input'); ci.type = 'color'; ci.setAttribute('aria-label', '직접 고르기'); ci.oninput = () => fxSet({ bgc: ci.value }); box.appendChild(ci);
    for (const cmp of [$('fxCmp'), $('fxCmpP')]) {
      const hold = v => e => { e.stopPropagation(); e.preventDefault?.(); if (fx) fx.compare(v); $('fxCmp').classList.toggle('on', v); $('fxCmpP').classList.toggle('on', v); };
      cmp.onpointerdown = hold(true); cmp.onpointerup = cmp.onpointerleave = cmp.onpointercancel = hold(false); cmp.onclick = e => e.stopPropagation();
    }
    /* 설정 판(12/06 09:11 하진): 위 짧은 선(머리)을 잡고 내리면 바로 닫히고, 판 바깥을 누르면 닫힘 */
    { const sp = $('pSet'), sg = $('setGrab'); let sy = null;
      sg.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; sy = e.clientY; sg.setPointerCapture(e.pointerId); sp.style.transition = 'none'; });
      sg.addEventListener('pointermove', e => { if (sy == null) return; const dy = Math.max(0, e.clientY - sy); sp.style.transform = dy ? `translateY(${dy}px)` : ''; });
      const sEnd = e => { if (sy == null) return; const dy = e.clientY - sy; sy = null; sp.style.transition = ''; sp.style.transform = ''; if (dy > 40) closeSheets(); };
      sg.addEventListener('pointerup', sEnd); sg.addEventListener('pointercancel', sEnd);
      root.addEventListener('pointerdown', e => { if (sp.hidden || sp.contains(e.target) || e.target.closest('#setBtn')) return; e.stopPropagation(); e.preventDefault(); closeSheets(); }, true); }
    // 폰: 보정 판 머리를 아래로 끌면 닫힘
    const g = $('fxGrab'); let y0 = null;
    g.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; y0 = e.clientY; g.setPointerCapture(e.pointerId); });
    g.addEventListener('pointermove', e => { if (y0 == null) return; const dy = Math.max(0, e.clientY - y0); p.style.transform = dy ? `translateY(${dy}px)` : ''; });
    const end = e => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; p.style.transform = ''; if (dy > 50) closeSheets(); };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  }

  /* 목소리 따라가기 (프로) */
  let recog = null, vpos = 0, vTarget = null, vraf = 0;
  function voiceOn() {
    voiceOff();
    if (!S.voice) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { say('이 브라우저는 목소리 따라가기를 못 해요. 크롬이나 사파리에서 열어 주세요.'); S.voice = false; save(); apply(); return; }
    const r = new SR(); recog = r; r.lang = 'ko-KR'; r.continuous = true; r.interimResults = true;
    r.onresult = e => { let t = ''; for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript; follow(norm(t)); };
    r.onerror = e => { if (e.error == 'not-allowed') { say('마이크 권한이 없어 목소리 따라가기를 껐어요.'); S.voice = false; save(); voiceOff(); apply(); } };
    r.onend = () => { if (recog === r && alive && S.voice) setTimeout(() => { try { r.start(); } catch {} }, 150); };
    try { r.start(); $('mic').hidden = false; } catch {}
    const loop = () => { vraf = requestAnimationFrame(loop); if (vTarget == null || playing) return; const d = vTarget - elapsed; if (Math.abs(d) > .01) { elapsed += d * .12; draw(); } };
    vraf = requestAnimationFrame(loop);
  }
  function voiceOff() { const r = recog; recog = null; try { r?.abort(); } catch {} cancelAnimationFrame(vraf); $('mic').hidden = true; vTarget = null; }
  function follow(heard) {
    if (heard.length < 2) return;
    for (const n of [8, 6, 4, 3]) {
      if (heard.length < n) continue;
      const tail = heard.slice(-n), from = Math.max(0, vpos - 12), at = normAll.slice(from, vpos + 260).indexOf(tail);
      if (at >= 0) { vpos = from + at + n; break; }
    }
    let k = words.findIndex(w => w.n1 >= vpos); if (k < 0) k = words.length - 1;
    const sp = spans()[k]; if (!sp) return;
    vTarget = Math.min(dur(), (sp.offsetTop + sp.offsetHeight / 2) / scriptEl.scrollHeight * dur());
  }

  /* 조작 */
  function setSpeed(v) { const p = elapsed / dur(); S.speed = Math.min(2, Math.max(.5, Math.round(v * 20) / 20)); elapsed = p * dur(); save(); apply(); }
  function swatches(id, k, list) {
    const box = $(id); list.forEach(c => { const b = document.createElement('button'); b.dataset.c = c; b.style.background = c; b.setAttribute('aria-label', c); b.onclick = () => { S[k] = c; save(); apply(); }; box.appendChild(b); });
    const i = document.createElement('input'); i.type = 'color'; i.setAttribute('aria-label', '직접 고르기'); i.oninput = () => { S[k] = i.value; save(); apply(); }; box.appendChild(i);
  }
  swatches('fgS', 'fg', ['#ffffff', '#fff36b', '#b4f53e', '#7fe3ff', '#ffb3c7', '#111317']);
  swatches('bgS', 'bg', ['#000000', '#14161b', '#0d2a1a', '#1a1440', '#ffffff']);
  swatches('ltS', 'lt', ['#ffffff', '#ffe9c9', '#ffd29a', '#dff0ff', '#ffd6e6']);
  const bind = (id, k, num = true) => $(id).oninput = e => { S[k] = num ? +e.target.value : e.target.value; save(); apply(); };
  $('fs').oninput = e => { S[S.mode == 'L' ? 'fsL' : 'fsP'] = +e.target.value; save(); apply(); };
  bind('lh', 'lh'); bind('w', 'w'); bind('mk', 'mk'); bind('lv', 'lv'); bind('cd', 'cd'); bind('dim', 'dim'); bind('ta', 'ta', false);
  $('wmB').onclick = () => { closeSheets(); needPro('wm'); };
  $('q').onchange = e => { if (+e.target.value >= 1080 && !L().hq) { e.target.value = 720; needPro('hq'); return; } S.q = +e.target.value; save(); apply(); };
  $('spd').oninput = e => setSpeed(+e.target.value);
  const flipBtn = (id, k) => $(id).onclick = () => { S[k] = !S[k]; save(); apply(); };
  flipBtn('mirT', 'mirT'); flipBtn('flv', 'flv'); flipBtn('beep', 'beep'); flipBtn('lightB', 'light'); flipBtn('saveMir', 'saveMir'); flipBtn('viewMir', 'viewMir'); flipBtn('gridB', 'grid');
  $('voiceB').onclick = () => { if (!S.voice && !L().voice) { closeSheets(); needPro('voice'); return; } S.voice = !S.voice; save(); apply(); if (S.voice) { stop(); vpos = 0; voiceOn(); } else voiceOff(); };
  $('mL').onclick = () => { S.mode = 'L'; save(); apply(); }; $('mP').onclick = () => { S.mode = 'P'; save(); apply(); };
  $('go').onclick = () => { if (!stream && !playing && !counting) { /* 카메라 없이도 대사만 흐르게 */ } toggle(); };
  $('resetB').onclick = () => { stop(); elapsed = 0; vpos = 0; if (S.voice) vTarget = 0; draw(); };
  $('sm').onclick = () => setSpeed(S.speed - .05); $('sp').onclick = () => setSpeed(S.speed + .05);
  $('camB').onclick = () => { if (stream) { camOff(); S.cam = false; } else { camOn(); S.cam = true; } save(); };
  $('dev').onchange = e => { S.dev = e.target.value; save(); camOn(); }; $('micS').onchange = e => { S.mic = e.target.value; save(); camOn(); };
  const fovGo = v => { save(); setFov(v).then(save); };
  $('fovS').onclick = e => { const b = e.target.closest('button'); if (b) { S.fov = +b.dataset.f; fovGo(S.fov); } };
  $('fovB').onpointerdown = $('fovB').onpointerup = e => e.stopPropagation();
  $('fovB').onclick = e => { e.stopPropagation(); fovGo(FOVS[(FOVS.indexOf(S.fov) + 1) % FOVS.length]); };
  /* 12/06: 폰마다 카메라가 주는 크기가 달라서, 하진이 복사해 보내 주면 원인을 바로 볼 수 있게(개인 정보 없음, 기기·카메라 숫자만) */
  $('diag').onclick = async () => {
    const tr = stream && stream.getVideoTracks()[0], o = { 화면: `${innerWidth}×${innerHeight}@${devicePixelRatio}`, 영상: `${cam.videoWidth}×${cam.videoHeight}`, 배율: S.fov, 디지털확대: dz, 보정: fx && fx.on ? `${fxc.width}×${fxc.height}` : '끔', 기기: navigator.userAgent };
    o.보정상태 = { 켠값: S.fx, 지원: fxSupported(), 멈춤: fxDead, ...fxDiag };
    /* 12/06 08:54 화면 아래가 비는 원인 찾기: 브라우저가 알려 주는 높이들과 실제 그려진 자리 */
    try { const pr = u => { const d = document.createElement('div'); d.style.cssText = `position:fixed;top:0;left:0;width:1px;height:${u};visibility:hidden;pointer-events:none`; document.body.append(d); const v = Math.round(d.getBoundingClientRect().height); d.remove(); return v; };
      const sa = document.createElement('div'); sa.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)'; document.body.append(sa); const sp = getComputedStyle(sa), safe = `${sp.paddingTop}/${sp.paddingBottom}`; sa.remove();
      const vv = window.visualViewport, rr = root.getBoundingClientRect(), dk = $('dock').getBoundingClientRect();
      o.높이 = { inner: `${innerWidth}×${innerHeight}`, client: document.documentElement.clientHeight, vv: vv ? `${Math.round(vv.height)}+${Math.round(vv.offsetTop)}` : '-', screen: `${screen.width}×${screen.height}`, avail: screen.availHeight,
        vh: pr('100vh'), lvh: pr('100lvh'), svh: pr('100svh'), dvh: pr('100dvh'), pct: pr('100%'), safe, 앱: matchMedia('(display-mode: standalone)').matches || !!navigator.standalone,
        root: `${Math.round(rr.top)}~${Math.round(rr.bottom)}`, dock: `${Math.round(dk.top)}~${Math.round(dk.bottom)}`, body: document.body.scrollHeight, scrollY: Math.round(scrollY) }; } catch (e) { o.높이 = String(e); }
    try { o.설정 = tr && tr.getSettings(); o.가능 = tr && tr.getCapabilities && tr.getCapabilities(); } catch {}
    const t = JSON.stringify(o, null, 1);
    try { await navigator.clipboard.writeText(t); say('진단 정보를 복사했어요. 채팅에 붙여 넣어 보내 주세요.'); } catch { say('복사가 안 돼요. ' + t.slice(0, 160)); }
  };
  function closeSheets() { $('pSet').hidden = true; $('pFx').hidden = true; fit(); draw(); }
  $('setBtn').onclick = () => { $('pFx').hidden = true; $('pSet').hidden = !$('pSet').hidden; fit(); draw(); };
  $('fxB').onclick = () => { $('pSet').hidden = true; $('pFx').hidden = !$('pFx').hidden; try { localStorage.setItem('prompter:fxSeen', '1'); } catch {} if (!$('pFx').hidden && fxDead) fxMsg('보정을 불러오지 못했어요. 원래 카메라로 찍어요.'); fxUi(); fit(); draw(); requestAnimationFrame(() => { fit(); draw(); }); };
  fxBind();
  root.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheets);
  $('fullB').onclick = () => { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); p && p.catch && p.catch(() => {}); };
  $('lightAll').onclick = () => { $('flood').style.background = S.lt; $('flood').hidden = false; closeSheets(); };
  $('flood').onclick = () => $('flood').hidden = true;
  $('defaults').onclick = () => { S = { ...DEF, fsL: small() ? 26 : 44, fsP: small() ? 24 : 32, fx: S.fx, fxK: S.fxK, fxPre: S.fxPre }; save(); apply(); };   /* 보정값은 그대로(12/06 하진 "마지막 보정값 고정") */
  $('backB').onclick = () => { if (recd) { say('녹화를 먼저 멈춰 주세요.'); return; } onExit(); };

  /* 화면 손짓: 누르면 멈춤, 끌거나 휠로 위치 이동 */
  let drag = null;
  frame.addEventListener('pointerdown', e => { drag = { y: e.clientY, el: elapsed, moved: false }; frame.setPointerCapture(e.pointerId); });
  frame.addEventListener('pointermove', e => {
    if (!drag || playing || counting) return; const dy = e.clientY - drag.y; if (Math.abs(dy) > 6) drag.moved = true;
    if (drag.moved) { elapsed = Math.min(dur(), Math.max(0, drag.el - dy / scriptEl.scrollHeight * dur())); syncVoice(); draw(); }
  });
  frame.addEventListener('pointerup', () => { if (drag && !drag.moved) { if (playing || counting) { stop(); draw(); } else if (!stream) start(); } drag = null; });
  frame.addEventListener('wheel', e => { e.preventDefault(); if (playing) return; elapsed = Math.min(dur(), Math.max(0, elapsed + e.deltaY / scriptEl.scrollHeight * dur())); syncVoice(); draw(); }, { passive: false });
  function syncVoice() { if (!S.voice) return; vTarget = elapsed; const y = elapsed / dur() * scriptEl.scrollHeight; const sp = [...spans()]; const k = sp.findIndex(s => s.offsetTop >= y); vpos = words[Math.max(0, k)]?.n0 || 0; }
  const onKey = e => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || document.querySelector('.sheet.in')) return;
    const step = dur() * fsNow() * S.lh / Math.max(1, scriptEl.scrollHeight);
    if (e.code == 'Space' || e.key == 'Enter') { e.preventDefault(); toggle(); }
    else if (e.key == 'ArrowUp') { e.preventDefault(); setSpeed(S.speed + .05); } else if (e.key == 'ArrowDown') { e.preventDefault(); setSpeed(S.speed - .05); }
    else if (e.key == 'PageDown' || e.key == 'ArrowRight') { e.preventDefault(); elapsed = Math.min(dur(), elapsed + step * 2); syncVoice(); draw(); }
    else if (e.key == 'PageUp' || e.key == 'ArrowLeft') { e.preventDefault(); elapsed = Math.max(0, elapsed - step * 2); syncVoice(); draw(); }
    else if (e.key == 'Escape') { closeSheets(); $('flood').hidden = true; }
  };
  addEventListener('keydown', onKey);
  let ori = innerHeight > innerWidth;
  const onResize = () => { fit(); draw(); const o = innerHeight > innerWidth; if (o != ori) { ori = o; if (stream && !recd) camOn(); } };
  addEventListener('resize', onResize); window.visualViewport?.addEventListener('resize', onResize);
  let wl = null; const wake = () => { try { navigator.wakeLock && navigator.wakeLock.request('screen').then(w => wl = w).catch(() => {}); } catch {} };
  // 전화가 오거나 다른 앱으로 나가면 녹화를 끊고 거기까지 테이크로 남김(멈춘 화면이 녹화되지 않게)
  const onVis = () => { if (!document.hidden) return wake(); if (recd || playing || counting) { const was = !!recd; stop(); draw(); if (was) setTimeout(() => say('다른 앱으로 나가서 녹화를 멈췄어요. 거기까지 테이크로 남겼어요.'), 300); } };
  wake(); document.addEventListener('visibilitychange', onVis);
  document.fonts && document.fonts.ready.then(() => { if (alive) { fit(); draw(); } });
  for (const t of [300, 1000]) setTimeout(() => { if (alive) { fit(); draw(); } }, t);   /* 아이폰이 높이를 늦게 알려 줄 때 */
  let fxH = 0; const fxRO = window.ResizeObserver && new ResizeObserver(() => { const h = $('pFx').offsetHeight; if (alive && h && Math.abs(h - fxH) > 2) { fxH = h; fit(); draw(); } }); fxRO && fxRO.observe($('pFx'));   /* 보정 판 높이가 바뀌면 화면도 맞춤 */

  renderScript(); apply();
  if (S.cam !== false) camOn();
  if (S.voice) voiceOn();

  return {
    setSec(sec) { T.sec = sec; draw(); },
    // 씬 바꾸기: 카메라는 그대로 두고 대사만 갈아 끼운다
    setScript(t, i) { stop(); Object.assign(T, t); if (!T.sec) T.sec = autoSec(T.body); part = i; renderScript(); elapsed = 0; vpos = 0; if (S.voice) vTarget = 0; fit(); apply(); draw(); },
    destroy() {
      alive = false; stop(); voiceOff(); camOff(true); if (fx) fx.destroy();
      try { wl?.release(); } catch {}
      removeEventListener('keydown', onKey); removeEventListener('resize', onResize); window.visualViewport?.removeEventListener('resize', onResize); fxRO && fxRO.disconnect(); document.removeEventListener('visibilitychange', onVis);
      root.remove();
    },
  };
}

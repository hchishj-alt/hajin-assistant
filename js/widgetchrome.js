/* PC '소머 위젯' 창 꾸미기
   12/06 07:55 하진: 스크롤바 없이, 사방 둥글게, 점 잡고 옮기기, 창 크기 조절
   12/06 07:57 하진: "전용 상단바 이쁘게. 글씨 없음, 잡고 끌면 이동, 최소화랑 닫기. 최소화 = 플리 막대만 위젯으로 남기, 닫기 = 창 최소화
                     (아예 종료는 작업 표시줄 우클릭), 투명도 되어야 함"
   - 창 모드(full): 맨 위 상단바(#wg-top, 끌어서 이동) + 왼쪽 투명도 + 오른쪽 [–] 막대만 · [×] 최소화
   - 막대 모드(bar): 플리 막대만. 막대 왼쪽 점 손잡이로 이동, [⤢]로 다시 창 모드
   - 크기 모서리: 위젯 프로그램이 resizeTo로 직접 그리면 앱 쪽은 안 그림 */
import { h, ic } from './ui.js';

const W = () => window.somerWidget || {};
const K = 'widget:mode', OPK = 'widget:op';
/* 12/06 08:06 하진: "이건 플리 위젯이 아니라 소머스튜디오 위젯을 최소화해 둔 것. ⌄ = 노래 목록 수정, ⌄⌄ = 스튜디오 화면이 떠야지" → 새 창 없이 같은 위젯이 커짐. 처음은 막대 */
export const mode = () => { try { return localStorage.getItem(K) === 'full' ? 'full' : 'bar'; } catch { return 'bar'; } };
/* 12/06 08:00 하진: 막대에서 소머스튜디오 화면 열기, 크기는 화면 반보다 조금 작게("보통 어떻게 하는지 반영"):
   처음엔 화면 너비 42%·높이 86%, 그다음부터는 사람이 맞춘 크기·자리를 위젯 프로그램이 기억(mode(m)을 주면 거기서 정함) */
export function setMode(m) {
  try { localStorage.setItem(K, m); } catch { }
  const w = W();
  if (w.full) w.full(m === 'full');   /* 위젯 프로그램: 크게 = 작업 영역 너비 45%·높이 80%, 막대 쪽 끝에 맞춤. 작게 = 원래 막대 자리·크기 */
  else if (w.mode) w.mode(m);
  else if (m === 'full' && w.resizeTo) w.resizeTo(Math.round(screen.availWidth * .42), Math.round(screen.availHeight * .86));
  applyTop();
  document.dispatchEvent(new CustomEvent('widget:mode', { detail: m }));
}
/* 12/07 01:57 하진: "위젯 계속 맨 위에 있네, 사용자 편의적으로, 설정에서 바꿀 수 있게(PC만)"
   always = 늘 맨 위 · bar = 플리 막대일 때만 맨 위(큰 창은 보통 창처럼 다른 창 뒤로 감, 기본) · never = 안 함
   위젯 프로그램의 somerWidget.top(bool)로 정함. 프로그램이 예전 판이라 top이 없으면 설정 화면에 안내 */
const TK = 'widget:top';
export const TOPS = [['never', '안 함 (보통 창)'], ['bar', '막대일 때만'], ['always', '늘 맨 위']];
/* 12/07 02:01 하진: "맨 위는 내가 Ctrl+Win+T로 알아서 할게, 그냥 일반 창처럼 다른 게 위로 올 수 있고, 알아서 위젯으로 최소화" → 기본 = 안 함 */
/* 12/14 14:58 하진 "다른 창이 올라와도 항상 위로, 대신 다른 창 클릭하면 막대+메뉴로 최소화, 전에도 말했는데" → 기본 = 늘 맨 위 + 막대로 줄이기 켬(한 번만 바꿈, 이후 설정에서 바꾼 건 그대로) */
try { if (!localStorage.getItem('widget:top:v2')) { localStorage.setItem(TK, 'always'); localStorage.setItem('widget:autobar', '1'); localStorage.setItem('widget:top:v2', '1'); } } catch { }
export const topPref = () => { try { const v = localStorage.getItem(TK); return TOPS.some(t => t[0] === v) ? v : 'always'; } catch { return 'always'; } };
export const canTop = () => typeof W().top === 'function';
/* 안 함이면 처음·설정 바꿀 때만 끔(모드 바꿀 때마다 끄면 하진이 Ctrl+Win+T로 고정한 걸 풀어 버림) */
export function applyTop(force) { const p = topPref(); if (p === 'never' && !force) return; try { W().top?.(p === 'always' || (p === 'bar' && mode() === 'bar')); } catch { } }
/* 다른 창을 누르면(창이 포커스를 잃으면) 큰 창 → 막대로. 파일 고르는 창·위젯 안 영상(iframe)으로 간 포커스는 빼고 */
const AK = 'widget:autobar';
export const autoBar = () => { try { return localStorage.getItem(AK) !== '0'; } catch { return true; } };
export function setAutoBar(on) { try { localStorage.setItem(AK, on ? '1' : '0'); } catch { } }
let picking = false, blurT = 0;
function watchBlur() {
  addEventListener('click', e => { if (e.target?.matches?.('input[type=file]')) picking = true; }, true);
  addEventListener('focus', () => { picking = false; clearTimeout(blurT); });
  addEventListener('blur', () => { clearTimeout(blurT); blurT = setTimeout(() => {
    if (picking || document.hasFocus() || !autoBar() || mode() !== 'full' || !document.documentElement.classList.contains('widget-full')) return;
    if (document.querySelector('#modal-root .modal')) return;   /* 창(모달)에서 뭔가 하던 중이면 그대로 */
    const go = () => { if (!document.hasFocus() && mode() === 'full') setMode('bar'); };
    /* 상단바를 잡고 끌 때도 창이 포커스를 잃음 → 위젯 프로그램에 "정말 다른 창을 눌렀는지"(포커스 없음 + 마우스가 창 밖) 물어봄 */
    const ask = W().shouldShrink;
    if (typeof ask === 'function') Promise.resolve(ask()).then(ok => { if (ok) go(); }).catch(() => { }); else go();
  }, 350); });
}
export function setTop(v) { try { localStorage.setItem(TK, v); } catch { } applyTop(true); }
const op = () => { try { return Math.max(30, Math.min(100, +(localStorage.getItem(OPK) || 100))); } catch { return 100; } };
export function setOp(v) { v = Math.max(30, Math.min(100, Math.round(v))); try { localStorage.setItem(OPK, String(v)); } catch { } W().opacity?.(v / 100); document.querySelectorAll('.wg-op-in').forEach(i => { if (+i.value !== v) i.value = v; }); }
const svg = d => { const s = document.createElement('span'); s.className = 'ic'; s.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`; return s; };
export const icX = () => svg('<path d="M6 6l12 12M18 6L6 18"/>');
export const icMin = () => svg('<path d="M5 12h14"/>');
export const icDrop = () => svg('<path d="M12 3.5c3.2 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.3-6 5.5-10z"/><path d="M12 19a5.5 5.5 0 0 0 5.5-5.5H6.5"/>');
export const icFull = () => svg('<rect x="4" y="5" width="16" height="14" rx="3"/><path d="M4 9h16"/>');

/* 12/07 10:29 하진: "로그인 전에 플리 막대 바로 밑에 소머AI·설정 같은 작은 바가 붙어 있던 게 좋았어. 누르면 큰 창으로 바로 가게"
   → 막대 모드에서 막대 밑에 아래 탭(#tabbar)과 같은 바로가기 줄. 누르면 큰 창 + 그 화면. 목록(⌄)을 펼치면 숨김 */
/* 12/08 하진 "밑에 메뉴 좀 더 작게, 위 박스에 붙여서 얇게. 뭐가 나을지 몰라서 되돌리기 있게" → 기본 얇게(html.wg-slim), 설정 › PC 위젯에서 예전 모양으로 */
export const tabsSlim = () => { try { return localStorage.getItem('widget:tabs') === 'slim'; } catch { return false; }   /* 12/08 10:12 하진 "이전게 낫네" → 기본은 예전 모양 */ };
function slim(on) { document.documentElement.classList.toggle('wg-slim', !!on); document.dispatchEvent(new Event('wg:tabs')); }
export function setTabsSlim(on) { try { localStorage.setItem('widget:tabs', on ? 'slim' : 'old'); } catch { } slim(on); }
function tabsRow() {
  const row = h('nav#wg-tabs', { 'aria-label': '바로가기' });
  const paint = () => {
    const links = [...document.querySelectorAll('#tabbar a[href^="#/"]')]; if (!links.length) return;
    /* 12/08 하진 "대기함 앞에 0 넣지 마": 이름은 글자만, 숫자는 1 이상일 때만 작은 점 숫자로 */
    row.replaceChildren(...links.map(a => { const href = a.getAttribute('href'), label = [...a.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() || a.textContent.replace(/\d+/g, '').trim(), icon = a.querySelector('.tabic .ic');
      const b = a.querySelector('.badge:not(.hide)'), n = b ? parseInt(b.textContent, 10) || 0 : 0;
      return h('a', { href, title: label, onclick: e => { e.preventDefault(); setMode('full'); location.hash = href; } }, icon ? icon.cloneNode(true) : null, h('span.wg-tl', label), n > 0 ? h('b.wg-n', n > 99 ? '99+' : String(n)) : null); }));
    document.dispatchEvent(new Event('wg:tabs'));
  };
  document.body.append(row); paint();
  const tb = document.getElementById('tabbar'); if (tb) new MutationObserver(paint).observe(tb, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });   /* 숫자 바뀔 때도 */
  slim(tabsSlim());
}
export function init() {
  const w = W();
  W().opacity?.(op() / 100);
  applyTop(true); watchBlur();
  if (w.resizeTo) document.documentElement.classList.add('wg-native');
  if (w.full && mode() === 'full') w.full(true);   /* 크게 보던 채로 껐다 켜도 그대로 */   /* 위젯 프로그램이 창 크기를 기억함 → 펼친 목록이 창을 채움 */
  /* 상단바 */
  let pop = null;
  const closePop = () => { pop?.remove(); pop = null; };
  const opBtn = h('button.wg-b', { type: 'button', 'aria-label': '창 투명도', title: '창 투명도', 'aria-haspopup': 'dialog', onclick: e => {
    e.stopPropagation(); if (pop) return closePop();
    pop = h('div#wg-op', { role: 'dialog', 'aria-label': '창 투명도' }, h('input.wg-op-in', { type: 'range', min: 30, max: 100, value: op(), 'aria-label': '창 투명도', oninput: ev => setOp(+ev.target.value) }), h('output', op() + '%'));
    pop.querySelector('input').addEventListener('input', ev => { pop.querySelector('output').textContent = ev.target.value + '%'; });
    document.body.append(pop); setTimeout(() => addEventListener('pointerdown', function off(ev) { if (pop && !pop.contains(ev.target) && ev.target !== opBtn) { closePop(); removeEventListener('pointerdown', off, true); } }, true));
  } }, icDrop());
  const top = h('div#wg-top', h('div.wg-l', opBtn), h('div.wg-dots', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('div.wg-r',
      /* 12/08 하진(확정) "X 표시 자체를 없애고 그 자리에 최소화 버튼": × 없앰. [–] = 플리 막대로 접기. 끄기는 작업 표시줄·트레이 우클릭 › 종료 */
      h('button.wg-b', { type: 'button', 'aria-label': '최소화 (플리 막대로)', title: '최소화 (플리 막대로)', onclick: () => { closePop(); setMode('bar'); } }, icMin())));
  /* 막대 모드 손잡이 */
  const grip = h('div#wg-grip', { title: '잡고 끌어서 옮기기', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  document.body.append(top, grip);
  tabsRow();
  if (w.resizeTo || !w.resize) return;
  /* 크기 모서리(위젯 프로그램이 안 그릴 때만) */
  const rs = h('div#wg-rs', { title: '끌어서 창 크기 바꾸기', 'aria-hidden': 'true' }); document.body.append(rs);
  let d = null;
  rs.addEventListener('pointerdown', e => {
    if (e.button > 0) return; e.preventDefault(); rs.setPointerCapture(e.pointerId);
    const panel = document.querySelector('.mu-panel:not([hidden])');
    d = { x: e.screenX, y: e.screenY, w: window.outerWidth, h: window.outerHeight, panel, ph: panel ? panel.getBoundingClientRect().height : 0 };
    document.documentElement.classList.add('wg-resizing');
  });
  rs.addEventListener('pointermove', e => {
    if (!d) return;
    const nw = Math.max(320, Math.round(d.w + e.screenX - d.x)), dy = e.screenY - d.y;
    if (document.documentElement.classList.contains('widget-on')) {
      if (d.panel) { const ph = Math.max(160, Math.round(d.ph + dy)); d.panel.style.maxHeight = ph + 'px'; try { localStorage.setItem('widget:ph', String(ph)); } catch { } }
      w.resize(nw, 0);
    } else w.resize(nw, Math.max(240, Math.round(d.h + dy)));
  });
  const end = () => { d = null; document.documentElement.classList.remove('wg-resizing'); };
  rs.addEventListener('pointerup', end); rs.addEventListener('pointercancel', end);
}

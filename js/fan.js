// 폰 아래 가운데 "소머AI" 탭을 꾹 누르면(0.38초) 위로 두 갈래로 갈라지며 "소머AI"·"메신저" 동그라미가 쫀득하게 펼쳐짐 (12/05 하진)
// 누른 채로 끌어다 놓으면 바로 그쪽으로, 그냥 떼면 펼친 채로 두고 바깥을 누르면 닫힘. 짧게 누르면 예전처럼 소머AI 창
import { h, ic } from './ui.js';

const SEL = '#tabbar a[data-nav="assistant"]';
const HOLD = 380;
let fan = null, timer = 0, held = false, sx = 0, sy = 0, eat = false, hot = null, upAt = 0;
const cur = () => (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'today';

export function start() {
  document.addEventListener('pointerdown', e => {
    const a = e.target.closest && e.target.closest(SEL); if (!a || (e.button || 0) > 0 || fan) return;
    sx = e.clientX; sy = e.clientY; held = true; eat = false; a.classList.add('fan-press');
    clearTimeout(timer); timer = setTimeout(() => { if (held) { eat = true; open(a); } }, HOLD);
  }, true);
  document.addEventListener('pointermove', e => {
    if (!held) return;
    if (!fan) { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 14) { clearTimeout(timer); held = false; unpress(); } return; }
    if (e.cancelable) e.preventDefault();
    light(under(e.clientX, e.clientY));
  }, { capture: true, passive: false });
  document.addEventListener('pointerup', e => {
    clearTimeout(timer); const was = held; held = false; unpress(); if (fan && was) upAt = Date.now();
    if (fan && was) { const b = under(e.clientX, e.clientY); light(null); if (b) b.click(); }
  }, true);
  document.addEventListener('pointercancel', () => { clearTimeout(timer); if (!fan) { held = false; unpress(); } }, true);
  /* 꾹 누른 뒤 따라오는 "누름"은 먹음: 소머AI 창이 같이 뜨지 않게 */
  document.addEventListener('click', e => { if (eat && e.target.closest && e.target.closest(SEL)) { e.preventDefault(); e.stopPropagation(); eat = false; } }, true);
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest(SEL)) e.preventDefault(); }, true);
  addEventListener('hashchange', () => close());
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && fan) { e.stopPropagation(); close(); } }, true);
}

function unpress() { document.querySelector(SEL)?.classList.remove('fan-press'); }
function under(x, y) { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('.fan-b') : null; }
function light(b) { if (b === hot) return; hot?.classList.remove('hot'); hot = b; if (b) { b.classList.add('hot'); try { navigator.vibrate && navigator.vibrate(6); } catch { } } }

function open(a) {
  try { navigator.vibrate && navigator.vibrate(10); } catch { }
  const r = (a.querySelector('.tabic') || a).getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const unread = (() => { const b = document.getElementById('talk-badge'); return b && !b.classList.contains('hide') ? b.textContent : ''; })();
  const go = async fn => { const f = await fn; f(); close(); };
  const btn = (cls, icon, label, tx, ty, d, fn, badge) => h('button.fan-b' + cls, { type: 'button', role: 'menuitem', 'aria-label': label + (badge ? ` (안 읽은 메시지 ${badge}개)` : ''), style: { left: cx + 'px', top: cy + 'px', '--tx': tx + 'px', '--ty': ty + 'px', '--d': d + 'ms' }, onclick: () => go(fn) },
    h('span.fan-ic', ic(icon, 24), badge ? h('span.badge', badge) : null), h('span.fan-l', label));
  fan = h('div.fan', { role: 'menu', 'aria-label': '소머AI · 메신저 빠르게 열기' },
    h('div.fan-bg', { onclick: () => { if (Date.now() - upAt > 350) close(); } })   /* 손을 뗀 바로 그 "누름"으로는 닫지 않음 */,
    btn('.ai', 'sparkles', '소머AI', -64, -96, 0, import('./helper.js').then(H => () => (cur() === 'assistant' ? null : H.openSheet(cur())))),
    btn('.msg', 'msg', '메신저', 64, -96, 40, Promise.all([import('./app.js'), import('./motion.js')]).then(([A, M]) => () => M.burst(document.querySelector('.fan-b.msg .fan-ic') || document.querySelector(SEL), () => A.go('talk'))), unread));
  document.body.append(fan); a.classList.add('fan-src');
  requestAnimationFrame(() => requestAnimationFrame(() => fan && fan.classList.add('on')));
  setTimeout(() => fan?.querySelector('.fan-b')?.focus({ preventScroll: true }), 60);
}

export function close() {
  if (!fan) return; const f = fan; fan = null; hot = null; held = false;
  f.classList.remove('on'); f.classList.add('off'); document.querySelector(SEL)?.classList.remove('fan-src', 'fan-press');
  setTimeout(() => f.remove(), 260);
}
export const isOpen = () => !!fan;

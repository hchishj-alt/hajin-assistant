// 넓은 화면(PC) 오른쪽 아래: 소머AI 단추 위에 메신저 단추(안 읽은 수). 누르면 오른쪽 아래 작은 창(카톡 PC처럼)으로 뜨고,
// 다른 화면으로 옮겨 다녀도 그대로 떠 있음. "크게 보기"는 메신저 화면으로. 창 전체 투명도는 머리의 막대로 조절(이 기기에 기억, kv dock:op).
// 폰(900px 이하)은 예전 그대로(오늘 화면 동그라미 → 메신저 화면). (12/05 하진)
import { h, ic, clear } from './ui.js';
import * as db from './db.js';

const narrow = () => matchMedia('(max-width:900px)').matches;
const route = () => (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'today';
const clamp = v => Math.min(1, Math.max(.3, Number(v) || 1));
let fab = null, win = null, body = null, cleanup = null, cur = '', seq = 0, op = 1, range = null;

export async function start() {
  if (fab) return;
  op = clamp(await db.kvGet('dock:op', 1));
  fab = h('button#msg-fab', { type: 'button', 'aria-label': '메신저 작은 창', title: '메신저', 'aria-expanded': 'false', onclick: () => (win ? close() : open()) }, ic('msg', 22), h('span.badge#talk-badge-fab.hide'));
  document.body.append(fab);
  const sync = () => { const on = route() === 'talk'; fab.classList.toggle('hide', on); if (on && win) close(); };   /* 메신저 화면에서는 같은 것이 두 개 뜨지 않게 */
  addEventListener('hashchange', sync); sync();
  matchMedia('(max-width:900px)').addEventListener('change', e => { if (e.matches && win) close(); });
  import('./app.js').then(A => A.updateBadge()).catch(() => { });
}

export async function open(id = '') {
  if (narrow()) { location.hash = '#/talk' + (id ? '/' + encodeURIComponent(id) : ''); return; }
  if (!win) build();
  await show(id);
}

export const isOpen = () => !!win;

function setOp(v) { op = clamp(v); if (win) win.style.opacity = String(op); if (range) range.title = `창 진하기 ${Math.round(op * 100)}%`; }

function build() {
  range = h('input.dock-op', { type: 'range', min: '30', max: '100', step: '5', value: String(Math.round(op * 100)), 'aria-label': '창 투명도 (왼쪽일수록 투명)',
    oninput: e => setOp(e.target.value / 100), onchange: () => db.kvSet('dock:op', op) });
  body = h('div.dock-body');
  win = h('section.dock-win', { role: 'dialog', 'aria-label': '메신저 작은 창' },
    h('div.dock-h', h('span.dock-t', ic('msg', 16), h('b', '메신저')),
      h('label.dock-opw', { title: '창 투명도' }, ic('eye', 15), range),
      h('button.btn.sm.ghost.dock-big', { type: 'button', onclick: () => big() }, '크게 보기'),
      h('button.btn.icon.ghost', { type: 'button', 'aria-label': '작은 창 닫기', title: '닫기', onclick: () => close() }, ic('x', 18))),
    body);
  win.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('.modal-bg') && !e.defaultPrevented) { e.stopPropagation(); close(); } });
  document.body.append(win); setOp(op);
  fab.setAttribute('aria-expanded', 'true'); fab.classList.add('on');
}

async function show(id) {
  const my = ++seq;
  try { cleanup && cleanup(); } catch { }
  cleanup = null; cur = id;
  const page = h('div.dock-page'); clear(body); body.append(page);
  try {
    const mod = (await import('../modules/talk.js')).default;
    const c = await mod.render(page, id ? [id] : [], { dock: { go: x => show(x) } });
    if (my === seq && win) cleanup = c || null; else { try { c && c(); } catch { } }
  } catch (e) { console.error(e); page.append(h('p.small.muted', { style: { padding: '16px' } }, '메신저를 열지 못했어요. "크게 보기"로 열어 주세요.')); }
  if (my === seq) setTimeout(() => body?.querySelector('.talk.open textarea')?.focus({ preventScroll: true }), 30);
}

function big() { const id = cur; close(); location.hash = '#/talk' + (id ? '/' + encodeURIComponent(id) : ''); }

export function close() {
  seq++;
  try { cleanup && cleanup(); } catch { }
  cleanup = null; cur = '';
  if (win) { const w = win; win = null; body = null; range = null; w.classList.add('out'); setTimeout(() => w.remove(), 200); }   /* 단추 쪽으로 쏙 들어가며 닫힘 */
  if (fab) { fab.setAttribute('aria-expanded', 'false'); fab.classList.remove('on'); }
  import('./app.js').then(A => A.updateBadge()).catch(() => { });
}

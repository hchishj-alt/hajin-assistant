import { icon } from './icons.js';

// 작은 DOM 헬퍼: h('div.card#id', {onclick}, children...)
// 화면에 null·false를 그대로 붙이면 "null" 글자가 보이므로, 붙이는 순간에 걸러 냄
if (typeof Element !== 'undefined' && !Element.prototype.__hajinAppend) { for (const P of [Element.prototype, DocumentFragment.prototype]) for (const fn of ['append', 'prepend']) { const o = P[fn]; P[fn] = function (...xs) { return o.apply(this, xs.filter(x => x != null && x !== false)); }; } Element.prototype.__hajinAppend = true; }
/* 기다리는 일을 하는 누름(저장·올리기)이 끝나기 전에 또 눌리면 버림: 기록이 두 개 생기지 않게 */
function oneAtATime(fn) { let run = false; return function (e) { if (run) return undefined; const r = fn.call(this, e); if (r && typeof r.then === 'function') { run = true; const done = () => { run = false; }; r.then(done, done); } return r; }; }
export function h(sel, attrs, ...kids) {
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) { kids.unshift(attrs); attrs = {}; }
  const m = sel.match(/^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) for (const p of m[2].match(/[.#][\w-]+/g) || []) p[0] === '.' ? el.classList.add(p.slice(1)) : (el.id = p.slice(1));
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if ((k === 'href' || k === 'src') && typeof v === 'string' && /^\s*(javascript|vbscript|data:text)/i.test(v)) continue; // 저장된 주소에 스크립트가 들어 있어도 실행되지 않게
    if (k === 'onclick' && el.tagName === 'BUTTON' && el.classList.contains('pri') && typeof v === 'function') el.addEventListener('click', oneAtATime(v));   /* 저장·추가 같은 주 단추는 앞의 누름이 끝날 때까지 다시 눌려도 한 번만 */
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? el.style.setProperty(sk, sv) : (el.style[sk] = sv); }
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && !['list', 'type', 'form'].includes(k)) { try { el[k] = v; } catch { el.setAttribute(k, v); } }
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export const ic = (name, size) => { const s = document.createElement('span'); s.className = 'ic'; s.innerHTML = icon(name, size); return s; };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clear = el => { while (el.firstChild) el.firstChild.remove(); return el; };

/* 쌓이는 알림 (v1.92.0, Sonner처럼 직접 만듦): 새 알림이 와도 앞의 것을 지우지 않고 위로 쌓아요(최대 3장).
   알림마다 따로 시간이 흐르고, "되돌리기" 같은 단추는 위로 밀린 알림에서도 눌러져요. 맨 앞 알림은 그대로 #toast. */
const TQ = [], TQG = new Set(); let tqI = 0, tqLast = 0;   /* TQG: 지금 위에 떠 있는 알림 */
const TQ_MAX = 3;
function tqStack() { let s = document.getElementById('toast-stack'); if (!s) { s = h('div', { id: 'toast-stack', 'aria-hidden': 'true' }); document.body.append(s); } return s; }
function tqRender() {
  const t = document.getElementById('toast'); if (!t) return;
  const [front, ...rest] = TQ;
  if (front) { if (t.firstChild !== front.body || t.childNodes.length !== 1) clear(t).append(front.body); t.classList.add('on'); } else t.classList.remove('on');
  const st = tqStack(); const keep = new Set(rest.slice(0, TQ_MAX - 1));
  for (const it of [...TQG]) if (!keep.has(it)) { TQG.delete(it); const g = it.g; it.g = null; if (g) { g.classList.remove('on'); setTimeout(() => g.remove(), 260); } }
  if (!keep.size) return;
  const cs = getComputedStyle(t); const base = parseFloat(cs.bottom) || 28; let y = (front ? t.offsetHeight : 0) + 8;
  [...keep].forEach((it, i) => {
    if (!it.g) { it.g = h('div.tq-ghost'); st.prepend(it.g); TQG.add(it); requestAnimationFrame(() => it.g && it.g.classList.add('on')); }
    if (it.g.firstChild !== it.body) it.g.replaceChildren(it.body);
    it.g.style.bottom = base + 'px'; it.g.style.zIndex = String(59 - i);
    it.g.style.setProperty('--ty', `${-y}px`); it.g.style.setProperty('--sc', String(1 - (i + 1) * .035)); it.g.style.opacity = String(i ? .72 : .88);
    y += it.g.offsetHeight * (1 - (i + 1) * .035) + 6;
  });
}
function tqTick() {
  if (tqI) return; tqLast = Date.now();
  tqI = setInterval(() => {
    const now = Date.now(), dt = now - tqLast; tqLast = now; if (document.hidden) return;
    let ch = false; for (let i = TQ.length - 1; i >= 0; i--) { TQ[i].left -= dt; if (TQ[i].left <= 0) { TQ.splice(i, 1); ch = true; } }
    if (ch) tqRender(); if (!TQ.length) { clearInterval(tqI); tqI = 0; }
  }, 150);
}
export function toast(msg, action) {
  const text = typeof msg === 'string' ? msg : (msg && msg.textContent) || '';
  if (!action && TQ[0] && !TQ[0].action && TQ[0].text === text) { TQ[0].left = 2600; return; }   /* 같은 말이 잇따르면 한 장만 */
  const it = { text, action, left: action ? 6000 : 2600 };
  it.body = h('span.tq-b', msg, action ? h('button', { onclick: () => { action.fn(); const k = TQ.indexOf(it); if (k >= 0) { TQ.splice(k, 1); tqRender(); } } }, action.label) : null);
  TQ.unshift(it); while (TQ.length > TQ_MAX + 2) TQ.pop();
  tqRender(); tqTick();
}

// 모달. content: Node | (close)=>Node. 반환: close 함수
// 맨 위 창만 Esc·뒤로 가기에 반응하고, 적던 내용이 있으면 바깥을 눌러도 바로 닫지 않음
const stack = [];
let mseq = 0, noteState = () => { };
const hstate = () => { try { return history.state || {}; } catch { return {}; } };
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
if (typeof window !== 'undefined') {
  let cur = hstate(), curHash = location.hash;
  noteState = () => { cur = hstate(); curHash = location.hash; };
  window.addEventListener('popstate', () => {
    const st = hstate(), was = cur, wasHash = curHash; let closed = 0;
    while (stack.length && stack[stack.length - 1].id !== st.modal) { stack[stack.length - 1].close(true); closed++; }
    cur = st; curHash = location.hash;
    /* 이미 닫힌 창이 남긴 빈 칸에서 뒤로 가면 같은 화면이 한 번 더 나오므로 건너뜀 */
    if (!closed && !stack.length && (was.modalDone || was.modal) && wasHash === location.hash) history.back();
  });
  window.addEventListener('hashchange', () => { for (const m of [...stack].reverse()) if (m.hash !== location.hash) m.close(true); noteState(); });
  document.addEventListener('keydown', e => {
    const top = stack[stack.length - 1]; if (!top) return;
    if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); top.tryClose(); return; }
    if (e.key !== 'Tab') return;
    const els = [...top.el.querySelectorAll(FOCUSABLE)].filter(x => x.offsetParent !== null);
    if (!els.length) { e.preventDefault(); return; }
    const first = els[0], last = els[els.length - 1], cur = document.activeElement;
    if (!top.el.contains(cur)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  }, true);
}
export function modal(title, content, { wide = false, onClose, nofocus = false } = {}) {
  /* 같은 창은 하나만: 단추를 빠르게 두 번 누르거나, 창을 띄우려고 뭔가 불러오는 사이에 또 눌러도 같은 창이 겹쳐 뜨지 않게 */
  { const top = stack[stack.length - 1]; if (top && top.title === title && Date.now() - top.at < 700) return top.close; }
  const root = document.getElementById('modal-root');
  const id = Date.now() * 100 + (mseq++ % 100);
  const prev = document.activeElement;
  let dirty = false, sure = 0, gone = false;
  const me = { id, hash: location.hash, el: null, close: null, tryClose: null, title, at: Date.now() };
  const close = fromPop => {
    if (gone) return; gone = true;
    bg.remove();
    const i = stack.indexOf(me); if (i >= 0) stack.splice(i, 1);
    try { if (fromPop !== true && hstate().modal === id) history.replaceState({ modalDone: true }, ''); noteState(); } catch { }
    const app = document.getElementById('app'); if (app && !stack.length) app.inert = false;
    if (prev && document.contains(prev) && !/^(INPUT|TEXTAREA|SELECT|BODY)$/.test(prev.tagName)) { try { prev.focus({ preventScroll: true }); } catch { } }
    onClose && onClose();
  };
  const tryClose = () => {
    if (dirty && dlg.classList.contains('ai-modal') && ![...dlg.querySelectorAll('textarea,input:not([type=hidden])')].some(x => (x.value || '').trim())) dirty = false;   /* 소머AI 창은 다 보내고 나면 적던 것이 없는 것 */
    if (dirty && bg.querySelector('form,textarea') && Date.now() - sure > 4000) { sure = Date.now(); toast('적던 내용이 있어요. 닫으려면 한 번 더 눌러 주세요'); return; }
    close();
  };
  const body = typeof content === 'function' ? content(close) : content;
  const dlg = h('div.modal' + (wide ? '.wide' : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
    h('div.modal-h', h('h2', title), h('button.btn.ghost.icon', { type: 'button', onclick: () => close(), 'aria-label': '닫기' }, ic('x'))),
    body);
  const bg = h('div.modal-bg', { onclick: e => e.target === bg && tryClose() }, dlg);
  bg.addEventListener('input', () => { dirty = true; });
  me.el = dlg; me.close = close; me.tryClose = tryClose;
  if (matchMedia('(max-width:900px)').matches) sheetDrag(dlg, tryClose);
  root.append(bg); stack.push(me);
  try { const st = hstate(); if (st.modalDone || (st.modal && stack.length === 1)) history.replaceState({ modal: id }, ''); else history.pushState({ modal: id }, ''); noteState(); } catch { }
  const app = document.getElementById('app'); if (app) app.inert = true;
  setTimeout(() => { if (gone) return; const f = nofocus ? null : dlg.querySelector('input:not([type=hidden]):not([type=checkbox]),textarea,select'); try { (f || dlg).focus({ preventScroll: !f }); } catch { } }, 30);
  return close;
}
// 폰: 아래에서 올라온 창은 머리를 잡고(또는 맨 위까지 올린 상태에서) 아래로 쓸어내리면 닫힘
function sheetDrag(dlg, tryClose) {
  let s = null;
  dlg.addEventListener('touchstart', e => {
    s = null; if (e.touches.length !== 1) return;
    const t = e.touches[0], inHead = !!e.target.closest('.modal-h,.aisheet-top');
    if (!inHead && (dlg.scrollTop > 0 || e.target.closest('textarea,input,select,canvas,[data-noswipe]'))) return;
    for (let el = e.target; el && el !== dlg; el = el.parentElement) if (el.scrollTop > 0) return;   /* 안쪽에 따로 스크롤되는 칸이 내려가 있으면 그 칸을 먼저 */
    s = { y: t.clientY, x: t.clientX, on: false, dy: 0, ly: t.clientY, lt: Date.now(), v: 0 };
  }, { passive: true });
  dlg.addEventListener('touchmove', e => {
    if (!s) return;
    const t = e.touches[0], dy = t.clientY - s.y, dx = t.clientX - s.x;
    if (!s.on) { if (dy < -6 || Math.abs(dx) > Math.abs(dy) + 4) { s = null; return; } if (dy < 10) return; s.on = true; dlg.style.transition = 'none'; dlg.style.animation = 'none'; }
    if (e.cancelable) e.preventDefault();
    const now = Date.now(); s.v = (t.clientY - s.ly) / Math.max(1, now - s.lt); s.ly = t.clientY; s.lt = now;
    s.dy = Math.max(0, dy); dlg.style.transform = `translateY(${Math.round(s.dy)}px)`;
  }, { passive: false });
  const end = () => {
    const z = s; s = null; if (!z || !z.on) return;
    dlg.style.transition = 'transform .2s cubic-bezier(.32,.72,0,1)';
    if (z.dy > Math.min(140, dlg.offsetHeight * .3) || (z.v > .6 && z.dy > 30)) { dlg.style.transform = 'translateY(100%)'; setTimeout(() => { tryClose(); if (document.contains(dlg)) dlg.style.transform = ''; }, 180); }
    else dlg.style.transform = '';
  };
  dlg.addEventListener('touchend', end); dlg.addEventListener('touchcancel', end);
}
export function confirmBox(msg, okLabel = '확인') {
  return new Promise(res => {
    const close = modal('확인', c => h('div', h('p', msg), h('div.modal-f',
      h('button.btn', { onclick: () => { res(false); c(); } }, '취소'),
      h('button.btn.pri', { onclick: () => { res(true); c(); } }, okLabel))), { onClose: () => res(false) });
  });
}

// 폼 빌더: fields = [{k, label, type, options, placeholder, full}]
import { all as labelList, of as labelOf, GENERAL as LGEN } from './labels.js';
// 사람 여러 명 고르기 (12/05 하진: 일정에 인맥·팀원을 찾아 여러 명 붙이기). 값은 "이름, 이름" 글자 그대로 저장해 예전 기록·말 읽기와 같은 꼴
function peoplePick(inp, fd) {
  const chips = h('div.pp-chips'), sug = h('div.pp-sug.hide', { role: 'listbox', 'aria-label': '찾은 사람' });
  const q = h('input.in.pp-q', { type: 'search', placeholder: fd.placeholder || '이름으로 찾기 (인맥·팀원)', 'aria-label': (fd.label || '사람') + ' 찾기', autocomplete: 'off', enterkeyhint: 'done' });
  let pool = null, hideT = 0;
  const names = () => String(inp.value || '').split(/\s*[,，、]\s*/).map(x => x.trim()).filter(Boolean);
  const set = arr => { if (fd.single) arr = arr.slice(-1); inp.value = [...new Set(arr)].join(', '); paint();   /* 담당처럼 한 사람만이면 새로 고른 사람으로 바꿈 */ inp.dispatchEvent(new Event('input', { bubbles: true })); };
  let me = '';
  const known = n => !pool || n === me || n === '나' || pool.some(o => o.n === n);   /* 팀원·인맥·연락처에 없는 이름은 ? 표시 → 저장하면 인맥에 추가할지 물어봄 (12/06) */
  const paint = () => { clear(chips); for (const n of names()) chips.append(h('span.chip.pp-c' + (known(n) ? '' : '.pp-new'), { title: known(n) ? null : '처음 보는 이름이에요. 저장하면 인맥에 추가할지 물어봐요.' }, n, known(n) ? null : h('i.pp-q', { 'aria-label': '처음 보는 이름' }, '?'), h('button', { type: 'button', 'aria-label': n + ' 빼기', title: '빼기', onclick: () => set(names().filter(x => x !== n)) }, ic('x', 12)))); };
  /* 적은 이름을 정식 이름으로: "하진 민서" → 김하진, 최민서 */
  const add = async t => { await load(); const B = await import('./brain.js'); set([...names(), ...B.namesIn(t, pool.map(o => o.n), me)]); };
  const load = async () => {
    if (pool) return pool; const db = await import('./db.js'); const out = []; { const m = await db.kvGet('me:member', null); me = m?.name || await db.kvGet('name', ''); }
    for (const r of await db.kvGet('sync:roster', [])) if (r && r.name && !r.room && !out.some(o => o.n === r.name)) out.push({ n: r.name, s: '우리 팀' + (r.role ? ' · ' + r.role : '') });
    for (const c of await db.list('contacts')) if (c && c.name && !c.deleted && !out.some(o => o.n === c.name)) out.push({ n: c.name, s: [c.org, c.role].filter(Boolean).join(' · ') || (c.team ? '인맥' : '내 연락처') });
    pool = out; paint(); return pool;
  };
  let first = null;
  const show = async () => {
    const t = q.value.trim(), have = names(); clear(sug);
    const list = (await load()).filter(o => !have.includes(o.n) && (!t || o.n.includes(t) || o.s.includes(t))).slice(0, 6);
    first = list[0] ? list[0].n : t || null;
    for (const o of list) sug.append(h('button.pp-o', { type: 'button', role: 'option', onmousedown: e => e.preventDefault(), onclick: () => { set([...names(), o.n]); q.value = ''; show(); q.focus(); } }, h('b', o.n), h('small.faint', o.s)));
    if (t && !list.some(o => o.n === t) && !have.includes(t)) sug.append(h('button.pp-o', { type: 'button', role: 'option', onmousedown: e => e.preventDefault(), onclick: async () => { q.value = ''; await add(t); show(); q.focus(); } }, h('b', `“${t}” 그대로 넣기`), h('small.faint', '인맥에 없는 사람')));
    sug.classList.toggle('hide', !sug.children.length || document.activeElement !== q);
  };
  q.addEventListener('focus', () => { clearTimeout(hideT); show(); });
  q.addEventListener('blur', () => { hideT = setTimeout(() => sug.classList.add('hide'), 150); });
  q.addEventListener('input', () => show());
  q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (first) { const f0 = first; q.value = ''; add(f0).then(show); } } else if (e.key === 'Backspace' && !q.value && names().length) set(names().slice(0, -1)); });
  paint();
  const el = h('div.pp', chips, h('div.pp-in', q, sug));
  load().catch(() => {});
  el.unknown = async () => { await load(); return names().filter(n => !known(n) && /^[가-힣A-Za-z]{2,10}$/.test(n)); };
  el.fill = arr => { inp.value = [...new Set(arr.filter(Boolean))].join(', '); paint(); };   /* 자동으로 채울 때는 input 이벤트를 안 냄 (사람이 고친 것과 구분) */
  return el;
}
/* 처음 보는 이름 → "○○ 님을 인맥·연락처에 추가할까요?" 하나씩. '나중에'면 이름만 적힌 채로 넘어감 (12/06 하진) */
const offered = new Set();   /* 한 번 물어본 이름은 다시 안 물음 (확정·고치기가 겹쳐도 한 번) */
export async function offerContacts(list, { team = false } = {}) {
  list = list.filter(n => !offered.has(n)); list.forEach(n => offered.add(n)); if (!list.length) return;
  const F = (await import('./fields.js')).FIELDS, db = await import('./db.js'); const hasTeam = !!(await db.get('team-main'));
  const next = i => { const n = list[i]; if (!n) return;
    modal(`${n} 님을 인맥·연락처에 추가할까요?`, close => h('div.stack', h('p.faint.tiny', '처음 보는 이름이에요. 추가해 두면 다음부터 이름을 바로 찾고, 연락처도 같이 볼 수 있어요.'),
      form(F.contact, { name: n, team: team && hasTeam ? 'team-main' : '' }, async v => { await db.put('contacts', { ...v, name: v.name || n }); close(); toast(`${v.name || n} 님을 추가했어요`); setTimeout(() => next(i + 1), 250); }, { submitLabel: '추가하기' }),
      h('button.btn.ghost.wide', { type: 'button', style: { minHeight: '44px' }, onclick: () => { close(); setTimeout(() => next(i + 1), 250); } }, '나중에')));
  };
  next(0);
}
export function form(fields, values = {}, onSubmit, { submitLabel = '저장', extra } = {}) {
  const inputs = {}, ppNodes = [];
  let busy = false;
  const need = (fd, i) => fd.req ?? (i === 0 && (fd.k === 'title' || fd.k === 'name') && (!fd.type || fd.type === 'text'));
  const f = h('form.stack', { novalidate: '', onsubmit: async e => {
    e.preventDefault(); if (busy) return;
    const v = read();
    const miss = fields.find((fd, i) => need(fd, i) && !String(v[fd.k] ?? '').trim());
    if (miss) { toast(`‘${miss.label}’ 칸을 적어 주세요`); try { inputs[miss.k].focus(); } catch { } return; }
    const btn = f.querySelector('.modal-f button[type=submit]');
    busy = true; if (btn) btn.disabled = true;
    let unk = []; for (const pp of ppNodes) unk.push(...await pp.unknown().catch(() => []));
    try { await onSubmit(v); } finally { busy = false; if (btn) btn.disabled = false; }
    if (unk.length) offerContacts([...new Set(unk)], { team: v.scope === 'work' });
  } });
  // 새로 적을 때는 꼭 필요한 칸만 먼저. 덜 쓰는 칸(more)은 "더 적기"를 눌러야 나와요. 고칠 때(id 있음)와 값이 든 칸은 처음부터 보여요.
  const grid = h('div.grid.g2'), grid2 = h('div.grid.g2.more-g.hide'), tuckedNames = [];
  const blank = (fd, x) => x === '' || x == null || x === false || (fd.default != null && String(x) === String(fd.default));
  for (const fd of fields) {
    let inp;
    const v = fd.type === 'seg' ? (fd.init ? fd.init(values) : (values[fd.k] || fd.default || fd.options[0][0])) : values[fd.k] ?? fd.default ?? '';
    if (fd.type === 'textarea') inp = h('textarea.in', { name: fd.k, placeholder: fd.placeholder || '', rows: fd.rows || 4 }, v);
    else if (fd.type === 'select') { const opts = fd.options.map(o => (Array.isArray(o) ? o : [o, o])); if (v != null && v !== '' && !opts.some(([val]) => String(val) === String(v))) opts.push([v, fd.k === 'team' ? '다른 팀' : String(v)]); inp = h('select.in', { name: fd.k }, opts.map(([val, lab]) => h('option', { value: val, selected: String(val) === String(v) }, lab))); }
    else if (fd.type === 'label' || fd.type === 'seg' || fd.type === 'people') { inp = h('input', { type: 'hidden', name: fd.k, value: v }); }
    else if (fd.type === 'checkbox') inp = h('input', { type: 'checkbox', name: fd.k, checked: !!v });
    else inp = h('input.in', { name: fd.k, type: fd.type || 'text', value: v, placeholder: fd.placeholder || '', step: fd.step, inputmode: fd.inputmode, list: fd.datalist ? fd.k + '-dl' : null });
    inputs[fd.k] = inp;
    /* 단추가 든 칸(seg·label·people)은 <label> 대신 <div>: 아이폰 사파리는 label 안의 단추를 누르면 그 label의 첫 단추도 같이 눌러
       "개인 할 일"을 눌러도 바로 "팀 할 일"로 돌아갔음 (12/05 하진 "애초에 안 눌려") */
    const clr = fd.clearable ? h('button.btn.sm.ghost', { type: 'button', 'aria-label': `${fd.label} 지우기`, onclick: () => { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); } }, fd.clearable === true ? '없음' : fd.clearable) : null;   /* 12/08 하진: 잘못 넣은 마감을 바로 지우게 */
    const wrap = fd.type === 'checkbox' ? h('label.chk', inp, fd.label) : clr ? h('div.f', fd.label, h('div.f-clr', inp, clr)) : h(['seg', 'label', 'people', 'select'].includes(fd.type) ? 'div.f' : 'label.f', fd.label, inp);
    if (fd.type === 'select') wrap.append(selBtn(inp, fd.label));   /* 12/06 하진: 기본 선택 목록이 윈도우 모양으로 떠서 → 앱 메뉴로 고름(값은 숨은 select에 그대로) */
    if (fd.type === 'label') { const row = h('div.labels'); /* 일정 종류 (12/06): 안 고르면 제목을 보고 짐작한 종류에 불이 들어옴. 누르면 그걸로 정함 */
      const cur = () => inp.value ? labelOf({ label: inp.value }) : labelOf(read());
      const paint = () => { clear(row); const c = cur(); for (const l of [LGEN, ...labelList()]) row.append(h('button.lab' + (c === l.id ? '.on' : ''), { type: 'button', 'aria-pressed': String(c === l.id), style: { '--lc': l.color }, onclick: () => { inp.value = l.id; paint(); } }, h('i'), l.name)); };
      queueMicrotask(paint); wrap.append(row); f.addEventListener('input', () => { if (!inp.value) paint(); }); }
    /* 버튼 몇 개 중 하나 고르기 (일정을 누가 볼지처럼 자주 바꾸는 것): 한 번 눌러 고름. live 가 있으면 새로 적는 동안 글을 보고 미리 골라 두되, 사람이 누른 뒤로는 안 건드림 */
    if (fd.type === 'seg') { const row = h('div.seg.seg-f', { role: 'group', 'aria-label': fd.label }); let touched = !!values.id || !!values[fd.k];
      const paint = () => { clear(row); for (const [val, lab] of fd.options) row.append(h('button' + (inp.value === val ? '.on' : ''), { type: 'button', 'aria-pressed': inp.value === val ? 'true' : 'false', onclick: () => { touched = true; inp.value = val; paint(); f.dispatchEvent(new CustomEvent('seg', { detail: fd.k })); } }, lab)); };
      paint(); wrap.append(row); if (fd.hint) wrap.append(h('small.faint.seg-hint', fd.hint));
      if (fd.live) f.addEventListener('input', () => { if (touched) return; const g = fd.live(read()); if (g && g !== inp.value) { inp.value = g; paint(); f.dispatchEvent(new CustomEvent('seg', { detail: fd.k })); } }); }
    if (fd.type === 'people') { const pp = peoplePick(inp, fd); ppNodes.push(pp); wrap.append(pp); wrap.style.gridColumn = '1/-1';
      /* 새로 적을 때 '누구랑' 미리 채우기 (12/06 하진): 팀 일정이면 팀원 전원, 개인·나만 보기면 나. 칩은 그대로 빼고 더할 수 있고, 사람이 한 번 고치면 그 뒤로는 안 건드림 */
      if (fd.auto && !values.id && !values[fd.k]) { let mine = false, n = 0; inp.addEventListener('input', () => { mine = true; });
        const run = async () => { const my = ++n, arr = await fd.auto(read()).catch(() => null); if (!mine && arr && my === n) pp.fill(arr); };
        f.addEventListener('seg', run); queueMicrotask(run); } }
    if (fd.datalist) wrap.append(h('datalist#' + fd.k + '-dl', fd.datalist.map(o => h('option', { value: o }))));
    if (fd.full || fd.type === 'textarea' || fd.type === 'seg') wrap.style.gridColumn = '1/-1';
    if (fd.more && !values.id && blank(fd, v)) { grid2.append(wrap); tuckedNames.push(fd.label.replace(/\s*\(.*\)/, '')); } else grid.append(wrap);
  }
  function read() {
    const o = {};
    for (const fd of fields) {
      const i = inputs[fd.k];
      o[fd.k] = fd.type === 'checkbox' ? i.checked : fd.type === 'number' ? (i.value === '' ? null : Number(i.value)) : i.value.trim();
    }
    return o;
  }
  f.append(grid);
  if (tuckedNames.length) { const mb = h('button.more-f', { type: 'button', 'aria-expanded': 'false', onclick: () => { grid2.classList.remove('hide'); mb.remove(); try { grid2.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch { } } }, h('b', '더 적기'), h('small', tuckedNames.join(' · ')), ic('down', 16)); f.append(mb, grid2); }
  if (extra) f.append(extra);
  f.append(h('div.modal-f', h('button.btn.pri', { type: 'submit' }, submitLabel)));
  f.read = read; f.inputs = inputs;
  return f;
}

// 날짜
export const pad = n => String(n).padStart(2, '0');
export const ymd = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const hm = d => { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const todayStr = () => ymd(new Date());
/* 저장된 시각을 이 기기 시간으로 (규칙은 db.js의 clockOf·whenShort) */
export { clockOf as clock, whenShort } from './db.js';
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const startOfWeek = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const wd = d => WD[new Date(d).getDay()];
export function fmtDate(d, { time = false, year = false } = {}) {
  if (!d) return '';
  const x = new Date(d);
  let s = `${year ? x.getFullYear() + '. ' : ''}${x.getMonth() + 1}월 ${x.getDate()}일 (${wd(x)})`;
  if (time) s += ' ' + hm(x);
  return s;
}
export function rel(d) {
  if (!d) return '';
  const days = Math.round((new Date(ymd(d)) - new Date(todayStr())) / 864e5);
  if (days === 0) return '오늘'; if (days === 1) return '내일'; if (days === -1) return '어제';
  if (days > 0) return `${days}일 후`; return `${-days}일 전`;
}
export const won = n => (Number(n) || 0).toLocaleString('ko-KR') + '원';

// 가벼운 마크다운 → HTML (AI 응답 표시용)
export function md(src) {
  const lines = esc(src || '').split('\n');
  let out = '', inList = false;
  for (let l of lines) {
    l = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(/\[(.+?)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    const li = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    if (li) { if (!inList) { out += '<ul>'; inList = true; } out += `<li>${li[1]}</li>`; continue; }
    if (inList) { out += '</ul>'; inList = false; }
    const hd = l.match(/^(#{1,4})\s+(.*)/);
    if (hd) out += `<h${Math.min(hd[1].length + 1, 4)}>${hd[2]}</h${Math.min(hd[1].length + 1, 4)}>`;
    else if (l.trim()) out += `<p>${l}</p>`;
  }
  if (inList) out += '</ul>';
  return out;
}

export function download(name, data, type = 'application/octet-stream') {
  const b = data instanceof Blob ? data : new Blob([data], { type });
  const a = h('a', { href: URL.createObjectURL(b), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export function pickFile(accept, multiple = false) {
  return new Promise(res => {
    const i = h('input', { type: 'file', accept, multiple });
    i.onchange = () => res(multiple ? [...i.files] : i.files[0]);
    i.click();
  });
}
export const COLORS = ['#2f6fdd', '#ef6b45', '#1a9d78', '#d49400', '#8d6e55', '#1397b5', '#d6457f', '#6b7280'];
// 멤버가 직접 정한 색·사진 (이름 → { color, avatar }). 명단을 받을 때마다 setFaces로 다시 채움. 성을 뗀 이름으로도 찾음
const FACES = new Map();
export function setFaces(list = []) { FACES.clear(); for (const m of list) { if (!m || !m.name || (!m.color && !m.avatar)) continue; const f = { color: m.color || '', avatar: m.avatar || '' }; FACES.set(m.name, f); const s = m.name.length === 3 ? m.name.slice(1) : m.name; if (!FACES.has(s)) FACES.set(s, f); } }
export const faceOf = name => FACES.get(String(name || '')) || null;
// 동그란 이름표에 그 사람이 올린 사진이 있으면 글자 대신 사진을 넣음
export const facePic = (name, el) => { const f = FACES.get(String(name || '')); if (f && f.avatar) el.replaceChildren(h('img', { src: f.avatar, alt: '' })); return el; };
export const colorFor = s => { const f = FACES.get(String(s)); if (f && f.color) return f.color; let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d) >>> 0; x ^= x >>> 12; return COLORS[(x >>> 0) % COLORS.length]; };
export const debounce = (fn, ms = 400) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export function busy(btn, on, label) {
  if (on) { btn._l = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spin"></span> ${esc(label || '처리 중')}`; }
  else { btn.disabled = false; if (btn._l) btn.innerHTML = btn._l; }
}
// 화면 머리. 단추에 .fold 를 붙이면 폰에서는 "더보기" 안으로 접힘 (가끔 쓰는 것들: 내보내기, 가져오기 등)
export function head(title, sub, ...actions) {
  if (typeof sub === 'string' && /([요다죠]|[.!])\s*$/.test(sub.trim())) sub = null;   /* 12/05 하진: 제목 아래 설명 문장은 빼기 (버전 같은 짧은 정보만 둠) */
  const row = h('div.row', actions);
  if (row.querySelector(':scope > .fold')) { const more = h('button.btn.sm.ghost.fold-more', { type: 'button', 'aria-expanded': 'false', onclick: () => { const on = row.classList.toggle('unfold'); more.setAttribute('aria-expanded', String(on)); more.lastChild.textContent = on ? '접기' : '더보기'; } }, ic('more', 14), '더보기'); row.append(more); }
  const backBtn = h('button.btn.icon.ghost.nav-back', { type: 'button', 'aria-label': '뒤로', onclick: () => import('./nav.js').then(N => N.back()) }, ic('left', 18));   /* 폰에서 아래 탭이 아닌 화면일 때만 보임 (css: body.can-back) */
  return h('div.page-head', h('div', backBtn, h('h1', title), sub ? h('p.sub', sub) : null), row);
}
export function card(title, iconName, body, ...actions) {
  return h('div.card', h('div.card-h', h('h3', iconName ? ic(iconName) : null, title), h('div.row', actions)), body);
}
export function seg(options, value, onPick) {
  const s = h('div.seg');
  for (const [v, l] of options) s.append(h('button' + (v === value ? '.on' : ''), { type: 'button', onclick: () => onPick(v) }, l));
  return s;
}
export function dropzone(label, accept, onFiles, multiple = true) {
  const d = h('div.drop', { onclick: async () => { const f = await pickFile(accept, multiple); if (f && (!Array.isArray(f) || f.length)) onFiles([].concat(f)); } }, label);
  d.ondragover = e => { e.preventDefault(); d.classList.add('over'); };
  d.ondragleave = () => d.classList.remove('over');
  d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); onFiles([...e.dataTransfer.files]); };
  return d;
}

// 수치 타일 (픽토그램 + 숫자 + 라벨)
export function tile(iconName, n, label, tone = '', href) {
  const t = h(href ? 'a.tile' : 'div.tile', { href }, h('div.ti', ic(iconName, 16)), h('div.tn', n), h('div.tl', label));
  if (tone) t.classList.add(tone);
  return t;
}
// 진행 링
export function ring(pct, { size = 44, stroke = 5, color = 'var(--acc)', label } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct || 0));
  const el = h('div.ring', { html: `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--bg2)" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}"/></svg>` });
  el.append(h('b', label ?? Math.round(p * 100) + '%'));
  requestAnimationFrame(() => requestAnimationFrame(() => { const cc = el.querySelectorAll('circle')[1]; if (cc) cc.style.strokeDashoffset = c * (1 - p); }));
  return el;
}
// 숫자 카운트업
export function countUp(el, to, ms = 700) {
  const from = 0, t0 = performance.now(); const fmt = v => Math.round(v).toLocaleString('ko-KR');
  const step = t => { const k = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  return el;
}

// 일정과 할 일의 차이를 한 줄로. 화면마다 같은 말을 씀
export const KIND_RULE = { event: '때가 정해진 약속', task: '마감까지 끝낼 일' };
// 캘린더·할 일 화면 맨 위의 전환: 둘이 무엇이 다른지와 어디에 있는지를 같이 보여 줌
export function kindPair(on) {
  return h('nav.kindpair', { 'aria-label': '일정과 할 일 바꿔 보기' },
    h('a.ev' + (on === 'event' ? '.on' : ''), { href: '#/calendar', 'aria-current': on === 'event' ? 'page' : null }, ic('calendar', 20), h('span', h('b', '일정'), h('small', KIND_RULE.event))),
    h('a.tk' + (on === 'task' ? '.on' : ''), { href: '#/tasks', 'aria-current': on === 'task' ? 'page' : null }, ic('check2', 20), h('span', h('b', '할 일'), h('small', KIND_RULE.task))));
}


/* 앱 모양 팝 메뉴 (12/06 하진: 기본 선택 목록이 윈도우 모양으로 떠서 이상함). 눌린 단추 아래에 둥근 카드로 뜸.
   popMenu(anchor, { title, items: [{ label, icon, on, fn }], newLabel, onNew(name) }) : newLabel을 주면 맨 아래 이름 칸에서 바로 새로 만듦 */
export function popMenu(anchor, { title = '', items = [], newLabel = '', onNew } = {}) {
  document.querySelectorAll('.pop-menu').forEach(m => m.remove());
  const close = () => { m.remove(); removeEventListener('pointerdown', off, true); removeEventListener('keydown', esc, true); removeEventListener('scroll', sc, true); visualViewport?.removeEventListener('resize', fit); anchor.focus?.(); };
  /* 12/14 하진 "새폴더이름칸 누르면 튕김": 아이폰은 칸을 누르면 키보드 때문에 화면이 스크롤돼 메뉴가 닫혔음 → 글 칸에 있는 동안은 스크롤로 안 닫고, 키보드 위로 올림 */
  const sc = () => { if (nin && document.activeElement === nin) return; close(); };
  const fit = () => { const v = visualViewport; if (!v || !m.isConnected || document.activeElement !== nin) return; const b = m.getBoundingClientRect(); if (b.bottom > v.offsetTop + v.height - 8) m.style.top = Math.max(v.offsetTop + 8, v.offsetTop + v.height - m.offsetHeight - 8) + 'px'; };
  const off = e => { if (!m.contains(e.target) && !anchor.contains(e.target)) close(); };
  const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const nin = newLabel ? h('input.in', { placeholder: newLabel, 'aria-label': newLabel, maxlength: 30, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { e.preventDefault(); const v = e.target.value.trim(); close(); onNew && onNew(v); } } }) : null;
  const m = h('div.pop-menu', { role: 'menu' }, title ? h('small.faint', title) : null,
    ...items.map(it => h('button' + (it.on ? '.on' : ''), { type: 'button', role: 'menuitemradio', 'aria-checked': String(!!it.on), onclick: () => { close(); it.fn && it.fn(); } }, it.icon ? ic(it.icon, 14) : null, h('span.grow', it.label), it.on ? ic('check', 14) : null)),
    nin ? h('div.pop-new', nin, h('button.btn.sm', { type: 'button', onclick: () => { const v = nin.value.trim(); if (!v) { nin.focus(); return; } close(); onNew && onNew(v); } }, '만들기')) : null);
  document.body.append(m);
  const r = anchor.getBoundingClientRect(), W = Math.min(260, innerWidth - 24), H = m.offsetHeight;
  m.style.width = W + 'px'; m.style.left = Math.max(12, Math.min(r.right - W, innerWidth - W - 12)) + 'px';
  m.style.top = (r.bottom + 6 + H > innerHeight - 8 && r.top - 6 - H > 8 ? r.top - 6 - H : Math.min(r.bottom + 6, innerHeight - H - 8)) + 'px';
  setTimeout(() => { addEventListener('pointerdown', off, true); addEventListener('keydown', esc, true); addEventListener('scroll', sc, true); visualViewport?.addEventListener('resize', fit); nin?.addEventListener('focus', () => setTimeout(fit, 350)); (m.querySelector('button.on') || m.querySelector('button'))?.focus(); }, 0);
  return m;
}

/* 숨은 <select>를 앱 메뉴로 고르게 하는 단추. 고르면 select 값을 바꾸고 change를 냄(기존 onchange·폼 읽기 그대로) */
export function selBtn(sel, label = '') {
  sel.classList.add('sel-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
  const b = h('button.in.sel-btn', { type: 'button', 'aria-haspopup': 'menu' });
  const paint = () => { const o = sel.options[sel.selectedIndex]; clear(b).append(h('span', o ? o.textContent : ''), ic('down', 14)); b.setAttribute('aria-label', `${label ? label + ': ' : ''}${o ? o.textContent : ''}. 눌러서 바꾸기`); };
  b.onclick = () => popMenu(b, { title: label, items: [...sel.options].filter(o => !o.disabled).map(o => ({ label: o.textContent, on: o.selected, fn: () => { sel.value = o.value; paint(); sel.dispatchEvent(new Event('change', { bubbles: true })); sel.dispatchEvent(new Event('input', { bubbles: true })); } })) });
  sel.addEventListener('change', paint); b.addEventListener('pointerenter', paint);
  queueMicrotask(() => { paint(); sel.form?.addEventListener('input', paint); sel.form?.addEventListener('change', paint); });   /* 다른 코드가 값을 바꿔도 글자를 맞춤 */
  b.repaint = paint; return b;
}

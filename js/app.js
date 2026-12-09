import { h, ic, clear, toast, modal, setFaces } from './ui.js';
import * as N from './nav.js';
import * as db from './db.js';
import * as store from './store.js';
import { VERSION } from './version.js';
import { WORDMARK, siteUrl } from './logo.js';
import './install.js';

// 메뉴 구성 (모듈은 필요할 때 불러옴)
/* 메뉴 묶음(12/05 하진): main 주기능 · manage 관리(PM만) · beta 베타. gone = 앱에서 뺌(기록은 그대로 둠, 주소로도 안 열림).
   휴지통(회의록·구매 목록·스타트업 PM)은 12/05 21:46 하진 지시로 비움: 구매·스타트업은 gone, 회의록은 무료 AI 회의 서비스 연결로 바꿔 주기능에 둠 */
/* 12/06 01:33 하진: 주기능을 메인(이름 없이 맨 위: 홈·메신저) · 일정 · 기획 · 활동으로 나누고 설정은 맨 아래 혼자. "오늘" → "홈".
   이름이 빈 묶음은 머리 없이 늘 펼쳐 보임. 묶음 안 순서는 하진이 적은 차례(아래 목록 순서) */
export const SECS = [['home', ''], ['sched', '일정'], ['plan', '기획'], ['act', '활동'], ['manage', '관리'], ['beta', '베타'], ['setting', '']];
export const ORDER_KEY = 'menu:order:v2';   /* 묶음이 바뀌어 예전 순서(menu:order)는 안 씀 */
export const MODULES = [
  { id: 'today', title: '홈', icon: 'home', sec: 'home', tab: 1 },
  { id: 'talk', title: '메신저', icon: 'msg', sec: 'home' },
  { id: 'assistant', title: '소머AI', icon: 'sparkles', sec: 'sched', tab: 3 },
  { id: 'inbox', title: '확인 대기함', icon: 'inbox', sec: 'sched', tab: 4, short: '대기함' },
  { id: 'calendar', title: '캘린더', icon: 'calendar', sec: 'sched', tab: 2, short: '캘린더' },   /* 12/06 하진: 아래 바는 '캘린더'만 */
  { id: 'tasks', title: '할 일', icon: 'check2', sec: 'sched', short: '할 일' },
  { id: 'meetings', title: '회의록', icon: 'mic', sec: 'plan' },
  { id: 'drive', title: '문서', icon: 'folder', sec: 'plan', short: '문서' },
  { id: 'plan', title: '아이디어 보드', icon: 'bulb', sec: 'plan', short: '아이디어' },
  { id: 'archive', title: '레퍼런스', icon: 'image', sec: 'plan', short: '레퍼런스' },
  { id: 'prompter', title: '프롬프리에딧', icon: 'camera', sec: 'plan', short: '프롬프리에딧', perk: 'PRO' },   /* 12/06 하진: 프롬프리에딧(밖에서는 유료 판매)을 팀원 특별 혜택으로 무료. 제품 이름 그대로 + PRO 배지 */
  { id: 'radar', title: '지원사업', icon: 'trend', sec: 'act', short: '지원사업' },
  { id: 'acts', title: '대외활동 · 공모전', icon: 'award', sec: 'act', short: '대외활동' },
  { id: 'people', title: '인맥 · 연락처', icon: 'users', sec: 'act', short: '인맥' },
  { id: 'settings', title: '설정', icon: 'sliders', sec: 'setting' },
  { id: 'team', title: '팀 · 일정 조율', icon: 'grid', sec: 'manage', adminOnly: true, short: '팀 일정 조율' },
  { id: 'dev', title: '앱 관리', icon: 'zap', sec: 'manage', adminOnly: true, short: '앱 관리' },   /* 주간 업데이트 + 앱 개선 요청. 멤버는 주소(#/dev)로 자기 접수만 봄 */
  { id: 'health', title: '자가 점검', icon: 'shield', sec: 'manage', adminOnly: true },
  { id: 'insight', title: '인사이트', icon: 'trend', sec: 'manage', adminOnly: true, short: '인사이트' },   /* 12/06 하진: somer-studio.com 방문 통계 그래프 */
  { id: 'site', title: '웹사이트', icon: 'globe', sec: 'beta', short: '웹사이트', out: true },   /* out: 바깥 주소(우리 사이트)로 바로 나감. 주소는 logo.js siteUrl() */
  { id: 'money', title: '비용 처리', icon: 'wallet', sec: 'beta', short: '비용' },
  { id: 'vendors', title: '협력 · 업체', icon: 'briefcase', sec: 'beta', short: '협력·업체' },
  { id: 'studio', title: 'SNS 스튜디오', icon: 'film', sec: 'beta', short: 'SNS' },   /* 12/09 하진: 베타 묶음에 다시 넣고 개발. 기획실(modules/snsplan.js)이 첫 탭 */
  { id: 'weekly', title: '주간 업데이트', icon: 'trend', sec: 'manage', adminOnly: true, hidden: true },   /* 앱 관리 안의 탭으로 들어감 */
  { id: 'look', title: '꾸미기', icon: 'palette', sec: 'main', hidden: true },   /* 설정 안에서 들어감 */
  { id: 'admin', title: '멤버·기록 관리', icon: 'shield', sec: 'manage', adminOnly: true, hidden: true },   /* 12/05 메뉴에서 뺌. 앱 관리에서 들어감(멤버 코드는 회원가입으로 바뀔 때까지 필요) */
  { id: 'prompts', title: '프롬프트 스튜디오', icon: 'type', hidden: true, gone: true },   /* 12/06 하진: 프롬프트 스튜디오 없앰(기록은 그대로). 대신 프롬프터 */
  { id: 'board', title: '마인드맵 회의', icon: 'share', hidden: true, gone: true },
  { id: 'figma', title: '피그마 정리', icon: 'layers', hidden: true, gone: true },
  { id: 'shop', title: '구매 목록', icon: 'cart', hidden: true, gone: true },
  { id: 'startup', title: '스타트업 PM', icon: 'rocket', hidden: true, gone: true },
  { id: 'menu', title: '메뉴', icon: 'menu', hidden: true, tab: 5 },
];
// 단기 작업자에게 보이는 화면: 맡은 프로젝트 일을 하는 데 필요한 것만. 돈·업체·연락처·팀 관리 쪽은 메뉴에서 빼고 주소로 가도 오늘 화면으로 돌림
export const GUEST_OK = new Set(['today', 'assistant', 'inbox', 'calendar', 'tasks', 'meetings', 'plan', 'studio', 'archive', 'talk', 'site', 'look', 'settings', 'health', 'menu']);
let guestOn = false;
export const isGuest = () => guestOn;
export const canOpen = (m, adm = true) => !!m && !m.gone && (!m.adminOnly || adm) && (!guestOn || GUEST_OK.has(m.id));
const cache = {};
async function load(id) {
  if (!cache[id]) { await mixGuard(); cache[id] = (await import(`../modules/${id}.js`)).default; }
  return cache[id];
}
/* 켜 둔 화면(옛 판)과 새로 받아 오는 코드(새 판)가 섞이면 "… is not a function"으로 화면이 깨져요 (SC.isOwn 오류).
   새 화면 코드를 처음 불러오기 전에 받아 둔 판 번호를 견줘서, 다르면 한가할 때 한 번 새로 열어요. 같은 판으로 두 번 새로 열지는 않아요 */
let mixSeen = '';
export async function mixedWith() { if (!navigator.serviceWorker?.controller) return ''; try { const m = (await (await fetch('js/version.js')).text()).match(/VERSION = '([^']+)'/); return m && m[1] !== VERSION ? m[1] : ''; } catch { return ''; } }
async function mixGuard() {
  const v = await mixedWith(); if (!v || v === mixSeen) return; mixSeen = v;
  let done = ''; try { done = sessionStorage.getItem('mix:reload') || ''; } catch { }
  if (done === v) return; try { sessionStorage.setItem('mix:reload', v); } catch { }
  const idle = () => !window.__busy && !document.querySelector('.modal-bg') && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
  const go = () => { if (idle()) location.reload(); else setTimeout(go, 2000); }; go();
  await new Promise(r => setTimeout(r, 1500));   /* 곧 새로 열리니 섞인 코드를 그리지 않고 잠깐 기다림 */
}

let current = null, cleanup = null, lastHash = '';
export function go(route) { const h = '#/' + route; if (location.hash === h) render(); else location.hash = h; }
function parse() {
  const [id, ...rest] = (location.hash.replace(/^#\/?/, '') || 'today').split('/');
  return { id: MODULES.some(m => m.id === id && !m.gone) && (!guestOn || GUEST_OK.has(id)) ? id : 'today', params: rest.map(s => { try { return decodeURIComponent(s); } catch { return s; } }) };
}

let seq = 0;
const menuHash = new Set([location.hash || '#/today']);   /* 왼쪽 메뉴·아래 탭으로 연 주소 (처음 연 주소 포함) */
async function render() {
  const my = ++seq;
  const { id, params } = parse();
  const view = document.getElementById('view');
  markNav(id);
  const sameView = current === id && location.hash === lastHash;
  if (!sameView) N.before(view);   /* 떠나는 화면이 아직 그대로일 때 찍어 둠 (정리하기 전에) */
  const slow = setTimeout(() => N.done(view), 350);   /* 그리는 데 오래 걸리면 기다리지 않고 움직임 시작 */
  document.body.classList.toggle('can-back', N.canBack());
  document.body.classList.toggle('deep', N.canBack() && (params.length > 0 || !menuHash.has(location.hash || '#/today')));   /* 넓은 화면: 메뉴에서 바로 연 화면 말고 타고 들어간 화면에만 ← (12/05 하진: 설정에 뒤로 가기 없음) */
  try { cleanup && cleanup(); } catch { }
  cleanup = null;
  const mod = await load(id).catch(e => { store.logError(e, 'load:' + id); return null; });
  if (my !== seq) return; // 더 새 화면 요청이 왔으면 이건 버림
  const keepY = sameView ? window.scrollY : N.takeY();   /* 뒤로 온 화면은 보던 자리로 */
  lastHash = location.hash;
  clear(view);
  // 화면마다 새 상자: 늦게 끝난 이전 화면이 새 화면에 섞이지 않게
  const page = h('div.page');
  view.append(page);
  view.classList.remove('enter'); if (!sameView && !view.classList.contains('nav-wait') && !N.moving()) { void view.offsetWidth; view.classList.add('enter'); }   /* 폰에서 밀려 들어오는 중에는 아래에서 올라오는 움직임을 겹치지 않음 */
  if (!mod) { page.append(h('div.empty', '화면을 불러오지 못했어요. 새로고침해 주세요.')); return; }
  current = id;
  import('./uselog.js').then(U => U.bump('s:' + id)).catch(() => { });
  import('./helper.js').then(H => H.visit(id)).then(up => { if (up) buildNav(); }).catch(() => { });   /* 자주 여는 화면은 메뉴 앞쪽으로 */
  try { const c = (await mod.render(page, params)) || null; if (my === seq) cleanup = c; else { try { c && c(); } catch { } } }
  catch (e) { console.error(e); store.logError(e, 'render:' + id); page.append(h('div.card', h('h3', '이 화면에서 문제가 생겼어요'), h('p.muted.small', String(e.message)), h('p.faint.tiny', '자가 점검 메뉴에 기록해 뒀어요.'))); }
  if (my !== seq) return;
  if (N.canBack() && !page.querySelector('.nav-back,[data-back]')) { const btn = h('button.btn.icon.ghost.nav-back', { type: 'button', 'aria-label': '뒤로', onclick: () => N.back() }, ic('left', 18)); const hd = page.querySelector('.page-head'); if (hd && hd.firstElementChild) hd.firstElementChild.prepend(btn); else page.prepend(h('div.nav-bar', btn)); }   /* 머리를 직접 만든 화면에도 뒤로 단추 */
  view.focus({ preventScroll: true });
  window.scrollTo(0, keepY);
  clearTimeout(slow); N.done(view);
}
export const back = () => N.back();
export function refresh() { render(); }

function markNav(id) {
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === id || (id !== 'today' && a.dataset.nav === 'menu' && !MODULES.find(m => m.id === id)?.tab)));
  { const box = document.querySelector(`#nav .navlink[data-nav="${id}"]`)?.closest('.navg'); if (box && !box.classList.contains('open') && navFold[box.dataset.g] !== true) { /* 직접 접어 둔 묶음은 다시 열지 않음 */ box.classList.add('open'); box.previousElementSibling?.setAttribute('aria-expanded', 'true'); } }
}

let navFold = {};
export async function buildNav() {
  const meW = await (await import('./admin.js')).who(), adm = meW.admin; guestOn = !!meW.guest; document.body.classList.toggle('is-guest', guestOn);
  const nav = document.getElementById('nav');
  clear(nav);
  nav.append(h('a.brand', { href: '#/today', 'aria-label': '소머스튜디오 메인 화면', title: '메인 화면', html: WORDMARK }));   /* 12/05 하진: 로고를 누르면 메인 화면 */
  nav.append(h('button.searchbtn', { onclick: openPalette }, ic('search', 16), h('span.lbl', '검색·명령'), h('kbd', navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K')));
  let g = '', box = null;
  const hid = (await db.kvGet('look', null))?.hidden || [];
  // 카테고리별로 접기: 하루는 늘 펼침, 나머지는 접어 두고 지금 보는 화면의 묶음만 열림 (누르면 기억)
  const fold = await db.kvGet('nav:fold', {}); navFold = fold; const cur = (location.hash.replace(/^#\//, '').split('/')[0]) || 'today';
  let curGroup = ''; const site = await siteUrl();
  // 12/06 하진: 메인 · 일정 · 기획 · 활동 · (관리 · 베타) · 설정. 묶음 안 순서는 설정의 메뉴 순서(kv ORDER_KEY)를 따름
  const order = await db.kvGet(ORDER_KEY, []); const pos = id => { const i = order.indexOf(id); return i < 0 ? 999 : i; };
  const SN = Object.fromEntries(SECS), SK = SECS.map(x => x[0]);
  const shown = MODULES.filter(m => !m.hidden && !hid.includes(m.id) && canOpen(m, adm)).map((m, i) => ({ ...m, gk: SN[m.sec] === undefined ? 'home' : m.sec, _i: i }));
  shown.sort((x, y) => SK.indexOf(x.gk) - SK.indexOf(y.gk) || pos(x.id) - pos(y.id) || x._i - y._i); curGroup = shown.find(m => m.id === cur)?.gk;
  for (const m of shown) {
    if (m.gk !== g) {
      g = m.gk; const name = SN[g];
      if (!name) { box = h('div.navg-in'); nav.append(h('div.navg.open.navg-plain', { 'data-g': g }, box)); }   /* 이름 없는 묶음(메인·설정): 머리 없이 늘 펼침 */
      else {
      const open = fold[name] === false || (fold[name] !== true && (g !== 'beta' || g === curGroup)); /* 직접 접거나 편 건 그대로 기억. 베타만 처음에 접힘 */
      const outer = h('div.navg' + (open ? '.open' : ''), { 'data-g': name }); box = h('div.navg-in'); outer.append(box); /* 안쪽 한 겹이 있어야 접었을 때 높이가 0이 됨 */
      const head = h('button.grp', { 'aria-expanded': String(open), onclick: async () => { const b2 = head.nextElementSibling; const now = !b2.classList.contains('open'); b2.classList.toggle('open', now); head.setAttribute('aria-expanded', String(now)); const f = await db.kvGet('nav:fold', {}); f[name] = !now; navFold = f; await db.kvSet('nav:fold', f); } }, h('span', name), ic('down', 12));
      nav.append(head, outer);
      }
    }
    const a = h('a.navlink', m.out ? { href: site, target: '_blank', rel: 'noopener', 'data-nav': m.id } : { href: '#/' + m.id, 'data-nav': m.id }, ic(m.icon), h('span.grow', m.title), m.sec === 'beta' ? h('span.beta', '베타') : m.perk ? h('span.perk', { title: '팀원 특별 혜택 · 무료' }, m.perk) : '');   /* href가 있는 것은 바깥 주소: 새 창으로 바로 */
    if (m.id === 'inbox') a.append(h('span.badge#inbox-badge.hide'));
    if (m.id === 'talk') a.append(h('span.badge#talk-badge.hide'));
    box.append(a);
  }
  const tb = document.getElementById('tabbar');
  clear(tb);
  for (const m of MODULES.filter(m => m.tab).sort((a, b) => a.tab - b.tab)) {
    const a = h('a', { href: '#/' + m.id, 'data-nav': m.id }, h('span.tabic', ic(m.icon, 22), m.id === 'inbox' ? h('span.badge#inbox-badge-m.hide') : null), m.short || m.title);
    if (m.id === 'assistant') a.classList.add('center');
    tb.append(a);
  }
  updateBadge();
}

export async function updateBadge() {
  const n = (await store.drafts()).length;
  { let u = (await db.list('dms')).filter(d => !d.mine && !d.readAt && !d.hidden).length; try { const sy = await import('./sync.js'), mm = sy.user() ? await db.kvGet('me:member', null) : null; if (mm && mm.kind !== 'guest') u += await (await import('./room.js')).unread(mm.id); } catch { } for (const bid of ['talk-badge', 'talk-badge-home', 'talk-badge-fab']) { const tb = document.getElementById(bid); if (tb) { tb.textContent = u > 99 ? '99+' : u; tb.classList.toggle('hide', !u); } } }
  for (const id of ['inbox-badge', 'inbox-badge-m']) {
    const b = document.getElementById(id);
    if (!b) continue;
    b.textContent = n > 99 ? '99+' : n;
    b.classList.toggle('hide', !n);
    if (n) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  }
}

// ── 명령 팔레트 (Raycast·Linear 방식): 어디서든 ⌘K → 검색/이동/빠른 입력 ──
let paletteOpen = false;
export async function openPalette() {
  if (paletteOpen) return;
  paletteOpen = true;
  const brain = await import('./brain.js');
  const docs = await store.corpus();
  const inp = h('input.in.pal-in', { placeholder: '찾기, 메뉴 이동, 또는 "내일 3시 회의"처럼 바로 입력', autocomplete: 'off' });
  const res = h('div.pal-res');
  let sel = 0, items = [];
  const close = modal('검색·명령', h('div', inp, res), { onClose: () => (paletteOpen = false) });
  const draw = () => {
    const q = inp.value.trim();
    items = []; let made = null;
    if (q) {
      const parsed = brain.interpretCapture(q).filter(x => !['query', 'nav'].includes(x.kind));
      if (parsed.length) made = { icon: 'zap', title: `적어 두기: ${parsed.map(p => p.label).join(', ')}`, sub: parsed.map(p => p.data.title || p.data.name).join(' / '), run: async () => { for (const p of parsed) await store.draft(p.kind, p.data, { source: p.src || q, confidence: p.confidence, origin: 'palette', alts: p.alts }); updateBadge(); toast('확인 대기함에 넣었어요', { label: '보기', fn: () => go('inbox') }); } };
    }
    const ql = q.toLowerCase();
    for (const m of MODULES.filter(m => !m.hidden && canOpen(m, !document.body.classList.contains('not-admin')) && (!q || m.title.includes(q) || m.title.replace(/\s/g, '').includes(q.replace(/\s/g, '')) || m.id.includes(ql)))) items.push({ icon: m.icon, title: m.title, sub: m.out ? '주소·QR 보기' : '메뉴로 이동', run: () => go(m.id) });
    if (made) { if (items.length && q.length <= 6) items.push(made); else items.unshift(made); } /* 메뉴 이름을 친 거면 이동이 먼저 */
    if (q) for (const d of brain.similar(q, docs, 8)) items.push({ icon: store.KINDS[Object.keys(store.KINDS).find(k => store.KINDS[k].col === d.col)]?.icon || 'file', title: d.title || '(제목 없음)', sub: d.text.slice(0, 70), run: () => go(d.route + '/' + d.id) });
    sel = Math.min(sel, Math.max(0, items.length - 1));
    clear(res);
    items.slice(0, 14).forEach((it, i) => res.append(h('div.li.click' + (i === sel ? '.sel' : ''), { onclick: () => { close(); it.run(); } }, ic(it.icon), h('div.grow', h('div.t', it.title), h('div.faint.tiny', it.sub)))));
    if (!items.length) res.append(h('div.empty', '결과가 없어요'));
  };
  let palT; inp.addEventListener('input', () => { sel = 0; clearTimeout(palT); palT = setTimeout(draw, 140); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
    if (e.key === 'Enter' && !e.isComposing && items[sel]) { e.preventDefault(); clearTimeout(palT); draw(); if (items[sel]) { close(); items[sel].run(); } }
  });
  draw();
}

// ── 테마 ──
export { applyTheme } from './theme.js';
import { applyTheme } from './theme.js';

// ── 자동 업데이트 ──
async function setupSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    // 앱을 막 열어서 아직 아무것도 안 눌렀으면 묻지 않고 새 버전으로 바꿈(고친 것이 바로 닿게). 쓰는 중이면 알림만 띄움
    let touched = false; for (const ev of ['pointerdown', 'keydown', 'input']) addEventListener(ev, () => { touched = true; }, { once: true, capture: true });
    /* 올리기처럼 아직 끝나지 않은 일(window.__busy)이 있으면 새 버전으로 바꾸지 않음: 새로고침이 올리던 것을 끊어 버림 */
    const whenIdle = w => { if (!window.__busy) { w.postMessage('skip'); return; } const t = setInterval(() => { if (!window.__busy) { clearInterval(t); w.postMessage('skip'); } }, 2000); };
    const prompt = w => { if (!touched && navigator.serviceWorker.controller && !window.__busy) w.postMessage('skip'); else toast('새 버전이 준비됐어요. 올리기가 끝나면 적용돼요', { label: '업데이트', fn: () => { whenIdle(w); } }); };
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) prompt(w); });
    });
    let reloaded = false; const hadController = !!navigator.serviceWorker.controller; // 처음 설치될 때는 새로고침할 필요가 없다
    navigator.serviceWorker.addEventListener('controllerchange', async () => { if (reloaded) return; if (!hadController && !(await mixedWith())) return;   /* 처음 설치여도 이 화면이 다른 판으로 떠 있었으면 새로 엶 */
      reloaded = true; const go = () => { if (window.__busy) setTimeout(go, 2000); else location.reload(); }; go(); });
    if (reg.waiting) prompt(reg.waiting);
    addEventListener('hashchange', () => { if (reg.waiting && navigator.serviceWorker.controller && !window.__busy) reg.waiting.postMessage('skip'); });
    /* 올리는 중에 탭을 닫거나 새로고침하면 올리던 것이 끊기니 한 번 물어봄 */
    addEventListener('beforeunload', e => { if (window.__busy) { e.preventDefault(); e.returnValue = ''; } }); // 알림을 놓쳤어도 화면을 옮길 때 새 버전으로 (적던 것이 없는 순간)
    setInterval(() => reg.update().catch(() => { }), 30 * 60 * 1000);
    /* PC 위젯은 사람이 새로고침을 안 해서 옛 판에 계속 머묾(12/08 하진 위젯이 1.106.7에 멈춰 있었음) → 10분마다 확인하고, 노래가 안 나오고 적는 중이 아닐 때 새 판으로 바꿈 */
    if (new URLSearchParams(location.search).has('widget')) setInterval(() => {
      reg.update().catch(() => { });
      const a = document.activeElement, typing = a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
      if (reg.waiting && navigator.serviceWorker.controller && !window.__busy && !window.__muPlaying && !typing && !document.getElementById('modal-root')?.children.length) reg.waiting.postMessage('skip');
    }, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => { }));
  } catch (e) { store.logError(e, 'sw'); }
}

// 글꼴은 화면을 막지 않게 나중에 붙임 (CDN이 느려도 첫 화면이 바로 뜸)
function lateFont() { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css'; document.head.append(l); }
// 눌러서 여는 줄·칸은 키보드로도 닿게 (Tab으로 가서 Enter)
function kbAccess() {
  const NATIVE = /^(A|BUTTON|INPUT|SELECT|TEXTAREA|LABEL)$/;
  const mark = () => document.querySelectorAll('.click:not([tabindex]),[data-kb]:not([tabindex]),.cal .d:not([tabindex])').forEach(el => { if (NATIVE.test(el.tagName)) return; el.tabIndex = 0; el.setAttribute('role', 'button'); });
  let t; new MutationObserver(() => { clearTimeout(t); t = setTimeout(mark, 150); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('keydown', e => { const el = e.target; if ((e.key === 'Enter' || e.key === ' ') && !e.isComposing && el?.matches?.('[role=button][tabindex]') && !NATIVE.test(el.tagName)) { e.preventDefault(); el.click(); } });
}

export const WIDGET = new URLSearchParams(location.search).has('widget');
if (WIDGET) document.documentElement.classList.add('widget');
async function boot() {
  lateFont(); kbAccess();
  window.addEventListener('error', e => store.logError(e.error || e.message, 'window'));
  window.addEventListener('unhandledrejection', e => { if (/관리자만|올린 사람과 관리자/.test(e.reason?.message || '')) { toast(e.reason.message); e.preventDefault(); return; } store.logError(e.reason, 'promise'); if (/QuotaExceeded|InvalidState|저장소/.test(String(e.reason?.name || '') + String(e.reason?.message || ''))) toast('저장하지 못했어요. 기기 저장 공간이나 브라우저 설정을 확인해 주세요.'); });
  (await import('./admin.js')).install();
  await (await import('./labels.js')).load();
  await applyTheme();
  if (!(await db.kvGet('onboarded', false)) && (await db.kvGet('name', null)) == null) await db.kvSet('askName', true); /* 새 기기에서는 이름부터 물어봄 */
  if (!location.hash || location.hash === '#/') { const st = (await db.kvGet('look', null))?.start; if (st && st !== 'today' && MODULES.some(m => m.id === st)) history.replaceState(null, '', '#/' + st); }
  if (/^#k=/.test(location.hash) || sessionStorage.getItem('hajin:pk')) await (await import('./keyshare.js')).takeFromHash();
  await store.loadLearned();
  await loadFaces(); await loadParts();
  await buildNav();
  N.init({ isTab: id => !!MODULES.find(m => m.id === id)?.tab });
  document.addEventListener('click', e => { const a = e.target.closest('#nav a[href^="#/"], #tabbar a[href^="#/"]'); if (a) menuHash.add(a.getAttribute('href')); }, true);
  window.addEventListener('hashchange', async () => { N.track(); if (/^#k=/.test(location.hash)) await (await import('./keyshare.js')).takeFromHash(); render(); });
  document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); } });
  db.onChange(col => { if (col === 'drafts') updateBadge(); });
  import('./gcal.js').then(g => g.watch());
  import('./gsync.js').then(g => { if (g.ready()) g.watch(); }).catch(() => { });
  /* 첫 화면을 그리기 전에 로그인 여부부터 알아 둠(길어도 1.2초). 안 그러면 메신저·멤버·정산 화면을 바로 열었을 때 로그인 안 한 것처럼 그려짐 */
  let knewLogin = false; try { const s = await import('./sync.js'); await s.ready(1200); knewLogin = s.getState().status !== 'off' && (!!s.user() || s.getState().status === 'signedout'); } catch (e) { store.logError(e, 'sync'); }
  await render();
  updateBadge();
  db.persist();
  setupSW();
  store.repairTitles().catch(() => { }); // 예전 버전이 잘못 만든 제목(“만들어기”)을 한 번 고침
  /* PC '소머 위젯' 프로그램(?widget=1, 12/06 하진 "진짜 위젯처럼"): 로그인돼 있으면 플레이리스트 막대만. 알림·떠 있는 단추는 크롬 쪽에서만 */
  if (WIDGET) import('./widgetchrome.js').then(W => W.init()).catch(() => { });
  /* 12/06 하진 캡처 "더 이상 스크롤 안 내려가고 흰 바": 위젯 큰 창은 둥근 모서리(clip-path) 때문에 body가 스크롤 상자여야 함.
     전에는 html이 overflow visible이라 body의 overflow가 창으로 넘어가 창이 스크롤되고, 100vh 아래는 clip-path에 잘려 하얗게 보였음.
     이제 html은 overflow hidden(css), body가 스크롤 → 앱 곳곳의 window.scrollY·scrollTo·scroll 이벤트를 body로 이어 줌 */
  if (WIDGET) {
    const bodySc = () => document.documentElement.classList.contains('widget-full') ? document.body : null;
    for (const k of ['scrollY', 'pageYOffset']) { const d = Object.getOwnPropertyDescriptor(window, k) || Object.getOwnPropertyDescriptor(Window.prototype, k); if (d?.get) try { Object.defineProperty(window, k, { configurable: true, get() { const b = bodySc(); return b ? b.scrollTop : d.get.call(window); } }); } catch { } }
    for (const k of ['scrollTo', 'scroll', 'scrollBy']) { const f = window[k]; window[k] = function (...a) { const b = bodySc(); return b ? b[k](...a) : f.apply(window, a); }; }
    const fwd = () => { if (bodySc()) window.dispatchEvent(new Event('scroll')); };
    (document.body ? Promise.resolve() : new Promise(r => addEventListener('DOMContentLoaded', r, { once: true }))).then(() => document.body.addEventListener('scroll', fwd, { passive: true }));
  }
  if (WIDGET) { const paintW = async () => { (await import('./admin.js')).clearCache(); const li = (await (await import('./admin.js')).who()).loggedIn, on = li && (await import('./widgetchrome.js')).mode() === 'bar'; document.documentElement.classList.toggle('widget-on', on); document.documentElement.classList.toggle('widget-full', !on); if (!on) { if (!window.somerWidget?.mode && !window.somerWidget?.full) window.somerWidget?.size?.(Math.round(screen.availHeight * .86)); if (!li && !/^#\/settings/.test(location.hash)) location.hash = '#/settings/sync'; } }; document.addEventListener('widget:mode', () => paintW());   /* 로그인 전엔 바로 로그인 칸(12/06: 위젯에 홈 화면만 떠서 어디서 로그인할지 몰랐음) */ paintW(); import('./sync.js').then(s => s.onState(() => paintW())).catch(() => { }); }
  if (!WIDGET) {
  import('./helper.js').then(H => H.start()).catch(e => store.logError(e, 'helper'));
  import('./fan.js').then(F => F.start()).catch(e => store.logError(e, 'fan'));   /* 폰: 가운데 소머AI 꾹 누르면 소머AI·메신저 */
  import('./dock.js').then(D => D.start()).catch(e => store.logError(e, 'dock'));
  }
  import('./musicm.js').then(M => M.start()).catch(e => store.logError(e, 'musicm'));   /* 폰 플리 시험판(12/07). 지우려면 이 줄과 js/musicm.js만 */
  import('./music.js').then(M => M.start()).catch(e => store.logError(e, 'music'));   /* PC 오른쪽 위 팀 플레이리스트(12/06 하진) */   /* PC: 메신저 단추·작은 창 */   /* 어느 화면에서든 비서 부르기 */
  import('./acts.js').then(async AC => { await AC.refreshNew(await AC.loadFeed()); }).catch(() => { });   /* 새로 찾은 대외활동 중 잘 맞는 것이 있으면 알림 목록에 올림 */
  if (!WIDGET) { import('./alarm.js').then(A => A.start()); import('./push.js').then(P => P.start()); }   /* 알림: 일정 전, 마감, 아침 브리핑, 닫힌 앱 푸시 */
  // 동기화 (설정에서 로그인했을 때만). 다른 기기·팀원이 바꾼 게 오면 입력 중이 아닐 때 화면 새로 그림
  import('./sync.js').then(s => { let was = '', told = ''; s.onState(async st => { const tr = s.trouble(st); if (tr && tr !== told) { told = tr; toast('다른 기기와 맞추지 못하고 있어요. ' + tr, { label: '다시 맞추기', fn: () => s.syncNow() }); } else if (st.status === 'idle' && told) { told = ''; if (document.querySelector('#view .sync-strip')) render(); }   /* 문제는 한 번만 알리고, 풀리면 오늘 화면의 안내도 거둠 */
    if (st.status === was) return; was = st.status; (await import('./admin.js')).clearCache(); await buildNav(); document.body.classList.toggle('not-admin', !(await (await import('./admin.js')).isAdmin())); }); return s.start().then(() => { const a = document.activeElement; if (!knewLogin && s.user() && !document.querySelector('.modal-bg') && !(a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) && !document.querySelector('[data-live]')) render(); }); })   /* 로그인 확인이 늦게 끝났으면 그때 한 번 다시 그림 */.catch(e => store.logError(e, 'sync'));
  // 피그마 실시간 감시 (토큰 있을 때만, 바뀐 파일만 다시 읽음)
  import('./figma-api.js').then(async F => { if (await F.getToken()) F.watch(f => { toast(`피그마 "${f.name}"이 바뀌어서 다시 정리했어요`, { label: '보기', fn: () => go('figma/' + f.id) }); updateBadge(); }); }).catch(e => store.logError(e, 'figma'));
  const talkNote = n => navigator.serviceWorker?.ready.then(r => r.active?.postMessage({ talkNote: n })).catch(() => { });
  window.addEventListener('hajin:dm', async e => {
    const d = e.detail.item; updateBadge();
    if (!e.detail.live && Date.now() - new Date(d.createdAt) > 10 * 60 * 1000) return; // 오래된 건 조용히
    const here = location.hash === '#/talk/' + d.other && document.visibilityState === 'visible';   /* 그 사람과의 대화를 보고 있으면 따로 알리지 않음 */
    if (!here) (await import('./msgpop.js')).msgPop({ key: '#/talk/' + d.other, who: d.otherName, body: d.body.slice(0, 120), go: () => go('talk/' + d.other) });
    try { if (document.visibilityState !== 'visible' && Notification?.permission === 'granted') talkNote({ id: 'dm|' + d.id, url: '#/talk/' + d.other, title: d.otherName, body: d.body.slice(0, 120) }); } catch { }
  });
  /* 팀 전체 방에 새 말이 오면: 숫자 올리고, 그 방을 보고 있지 않으면 알림 */
  { let rt = 0; db.onChange(col => { if (col !== 'rmsgs') return; clearTimeout(rt); rt = setTimeout(async () => { try { updateBadge(); const sy = await import('./sync.js'), mm = sy.user() ? await db.kvGet('me:member', null) : null; if (!mm || mm.kind === 'guest') return;
    const RM = await import('./room.js'), names = Object.fromEntries((await db.kvGet('sync:roster', [])).map(r => [r.id, r.name])), d = await RM.fresh(mm.id, names); if (!d) return;
    const here = location.hash === '#/talk/' + RM.ROOM.id && document.visibilityState === 'visible';
    if (!here) (await import('./msgpop.js')).msgPop({ key: '#/talk/' + RM.ROOM.id, who: d.who, room: RM.ROOM.name, body: d.body.slice(0, 120), go: () => go('talk/' + RM.ROOM.id) });
    if (document.visibilityState !== 'visible' && Notification?.permission === 'granted') talkNote({ id: 'rm|' + d.id, url: '#/talk/' + RM.ROOM.id, title: `${RM.ROOM.name} · ${d.who}`, body: d.body.slice(0, 120) }); } catch { } }, 400); }); }
  /* 아이디어 보드 댓글: 내 글에 달리거나 @내 이름으로 부르면 알림 (12/06 하진) */
  { let ct = 0; db.onChange(col => { if (col !== 'pcomments') return; clearTimeout(ct); ct = setTimeout(async () => { try { const d = await (await import('../modules/plan.js')).freshComment(); if (!d) return;
    if (location.hash === '#/plan/' + d.ref && document.visibilityState === 'visible') return;
    (await import('./msgpop.js')).msgPop({ key: '#/plan/' + d.ref, who: d.by, room: d.mention ? '아이디어 보드 · 나를 불렀어요' : '아이디어 보드 · ' + d.title, body: d.body.slice(0, 120), go: () => go('plan/' + d.ref) });
    if (document.visibilityState !== 'visible' && Notification?.permission === 'granted') talkNote({ id: 'pc|' + d.ref, url: '#/plan/' + d.ref, title: `${d.by} · 아이디어 댓글`, body: d.body.slice(0, 120) }); } catch { } }, 400); }); }
  /* 메신저 알림은 방마다 한 장(서비스 워커가 쌓음). 그 방을 보면 그 장을 닫고 숫자는 0부터 */
  const talkSeen = () => { if (/^#\/talk\/./.test(location.hash) && document.visibilityState === 'visible') navigator.serviceWorker?.ready.then(r => r.active?.postMessage({ talkSeen: location.hash.split('?')[0] })).catch(() => { }); };
  addEventListener('hashchange', talkSeen); document.addEventListener('visibilitychange', talkSeen); talkSeen();
  window.addEventListener('hajin:newpeople', e => { const d = e.detail || {}; if (d.names?.length) import('./ui.js').then(U => U.offerContacts(d.names, { team: d.team })); });
  window.addEventListener('hajin:remote', async () => {
    updateBadge(); applyTheme(); await loadFaces(); await loadParts();
    const a = document.activeElement;
    if (document.querySelector('.modal-bg') || (a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) || document.querySelector('.avail.painting') || document.querySelector('[data-live]') || document.getElementById('st2')) return; // 녹음·작성 중인 화면, 프롬프리에딧 촬영 중(#st2)은 건드리지 않음 (12/06 하진: 3,2,1 뒤 녹화 끊김·화면 깨짐)
    render();
  });
  if (!(await db.kvGet('onboarded', false))) { await db.kvSet('onboarded', true); (await import('./seed.js')).welcome(); }
}
boot().catch(e => { console.error(e); const v = document.getElementById('view') || document.body; const box = document.createElement('div'); box.style.cssText = 'padding:24px;line-height:1.7'; box.textContent = '앱을 열지 못했어요. 사생활 보호(시크릿) 창이거나 브라우저가 기기 저장소를 막아 둔 것 같아요. 일반 창에서 다시 열어 주세요. (' + (e && e.message || e) + ')'; v.append(box); });

// 관리자가 만든 새 파트(역할)를 읽어 둠. 팀 기록(team-main.parts)에 있어 모든 기기가 같이 받음. 팀이 없는 기기는 이 기기에 적은 것(team:parts)
export async function loadParts() {
  try { const t = await db.get('team-main'); (await import('./prompts.js')).setParts((t && t.parts) || await db.kvGet('team:parts', [])); } catch (e) { console.error(e); }
}
// 멤버가 정한 색·사진을 이름표에 쓰도록 읽어 둠. 로그인하지 않은 기기는 이 기기에서 고른 것(me:face)만
export async function loadFaces() {
  try { const list = [...(await db.kvGet('sync:roster', []))]; const mine = await db.kvGet('me:face', null), nm = await db.kvGet('name', ''), meM = await db.kvGet('me:member', null);
    if (!meM && mine && nm && (mine.color || mine.avatar)) list.push({ name: nm, color: mine.color || '', avatar: mine.avatar || '' });
    setFaces(list); } catch (e) { console.error(e); }
}

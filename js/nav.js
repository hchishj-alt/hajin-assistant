// 화면 옮기기 (폰·좁은 화면): 지나온 길 기억, 들어갈 때는 오른쪽에서 밀려 들어오고 나올 때는 오른쪽으로 빠짐, 아래 탭끼리는 살짝 바뀜,
// 왼쪽 끝에서 오른쪽으로 밀면 뒤로 가기(밀면 이전 화면이 밑에 보임), 뒤로 오면 보던 자리 그대로. (11/29 하진: "왼쪽에서 오른쪽으로 밀면 뒤로 가는거")
// 이전 화면은 떠날 때 찍어 둔 그림(복제)이라 눌러지지 않음. 실제 화면은 뒤로 간 뒤에 다시 그림.
const trail = [];   /* [{ hash, y, snap }] 맨 끝이 지금 화면 */
let isTab = () => false, kind = '', restoreY = 0, replacing = false, swiped = null, busy = false, timer = 0, pending = null, mine = false;
// 겹쳐 놓는 그림은 #app 안에 둠: 배경 그림을 쓰는 기기에서는 #app이 따로 쌓이는 층이라, 밖(body)에 두면 그림이 아래 메뉴와 새 화면을 다 덮어 버림 (11/29 하진 폰에서 생긴 일)
const host = () => document.getElementById('app') || document.body;
// 배경 그림을 쓰는 기기: 화면 바탕이 비쳐야 해서 불투명한 바탕으로 덮지 않고, 겹치는 쪽을 잘라 내며 넘김
const wall = () => document.body.classList.contains('has-bg');
const DUR = 280;
const narrow = () => matchMedia('(max-width:900px)').matches;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const cur = () => location.hash || '#/today';
const parts = hash => hash.replace(/^#\/?/, '').split('/').filter(Boolean);
export const isRoot = (hash = cur()) => { const p = parts(hash); return p.length <= 1 && isTab(p[0] || 'today'); };
export const canBack = () => !isRoot();
export const depth = () => trail.length - 1;
export const moving = () => !!pending;

export function init(opts) {
  isTab = opts.isTab; trail.push({ hash: cur(), y: 0, snap: null });
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  swipe();
  const tidy = () => { const v = document.getElementById('view'); if (v && !pending && !swiped && document.querySelector('.nav-layer:not(.peek)')) clearLayers(v); };   /* 앱을 나갔다 오면 움직임이 멈춰 있을 수 있어 남은 그림을 치움 */
  addEventListener('pageshow', tidy); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(tidy, 400); });
}
// 주소가 바뀐 직후(다시 그리기 전)에 부름: 들어감·나옴·탭 바꿈을 가리고, 떠나는 화면의 자리를 적어 둠
export function track() {
  const hash = cur(), top = trail[trail.length - 1], prev = trail[trail.length - 2];
  if (top && top.hash === hash) { kind = ''; return; }
  if (top) top.y = window.scrollY;
  let dir;
  if (replacing) { replacing = false; trail[trail.length - 1] = { hash, y: 0, snap: null }; dir = 'pop'; }
  else if (prev && prev.hash === hash) { trail.pop(); dir = 'pop'; }
  else { trail.push({ hash, y: 0, snap: null }); if (trail.length > 40) trail.shift(); dir = isRoot(hash) ? 'fade' : 'push'; }
  restoreY = dir === 'pop' ? (trail[trail.length - 1].y || 0) : 0;
  const own = mine; mine = false;
  kind = narrow() && !calm() && (dir !== 'pop' || own) ? dir : '';   /* 기기가 스스로 한 뒤로 가기(아이폰이 직접 밀어 넘긴 것, 안드로이드 뒤로 단추)는 기기가 이미 움직임을 보여 줬으니 또 움직이지 않음 */
  for (const t of trail.slice(0, -3)) t.snap = null;   /* 그림은 가까운 것만 들고 있음 */
}
export const takeY = () => { const y = restoreY; restoreY = 0; return y; };
// 뒤로: 지나온 길이 있으면 그 화면으로, 바로 열린 화면이면 위 화면(없으면 메뉴)으로
export function back() {
  if (isRoot()) return;
  mine = true;
  if (trail.length > 1) { history.back(); return; }
  const p = parts(cur()); replacing = true; location.replace('#/' + (p.length > 1 ? p[0] : 'menu'));
}
// 정해진 화면으로 뒤로: 바로 앞이 그 화면이면 그리로 돌아가고, 아니면(알림으로 바로 들어온 대화 등) 지금 화면을 그 화면으로 바꿈
export function backTo(hash) {
  const prev = trail[trail.length - 2];
  if (cur() === hash) return;
  mine = true;
  if (prev && prev.hash === hash) { history.back(); return; }
  replacing = true; location.replace(hash);
}
// 주소만 조용히 바꿈(다시 그리지 않음): 링크로 연 파일을 한 번 보여 준 뒤, 화면을 다시 그릴 때마다 또 열리지 않게
export function swap(hash) { if (cur() === hash) return; history.replaceState(history.state, '', hash); const top = trail[trail.length - 1]; if (top) top.hash = hash; }

function snapshot(view, y) {
  const box = document.createElement('div'); box.className = 'nav-layer'; box.setAttribute('aria-hidden', 'true'); box.inert = true;
  const c = view.cloneNode(true); c.querySelectorAll('[id]').forEach(x => x.removeAttribute('id')); c.removeAttribute('tabindex');
  c.className = view.className.replace(/\b(enter|nav-\S+)\b/g, '').trim(); c.style.cssText = ''; c.style.transform = `translateY(${-Math.round(y)}px)`;
  box.append(c); return box;
}
function clearLayers(view) {
  clearTimeout(timer); document.querySelectorAll('.nav-layer').forEach(x => x.remove());
  view.classList.remove('nav-wait', 'nav-in', 'nav-back-in', 'nav-fade', 'nav-drag'); view.style.transform = ''; view.style.transition = '';
  document.documentElement.classList.remove('nav-anim', 'nav-clip'); busy = false;
}
// 다시 그리기 직전: 떠나는 화면을 찍어 두고(밀어 뒤로 갈 때 밑에 보이는 그림), 움직임을 준비. 돌려준 것을 다 그린 뒤 play에 넘김
export function before(view) {
  const k = kind; kind = '';
  if (swiped) { const s = swiped; swiped = null; clearTimeout(timer); view.classList.remove('nav-drag'); view.style.transition = ''; view.style.transform = ''; view.classList.add('nav-wait'); pending = { k: 'swiped', layer: s.layer }; return; }   /* 손으로 밀어 나온 경우: 밑에 깔린 그림이 그대로 덮고 있다가 진짜 화면으로 바뀜 */
  clearLayers(view); pending = null;
  if (!k) return;
  if (k === 'fade') { pending = { k }; return; }
  const layer = snapshot(view, window.scrollY);
  if (k === 'push') { const from = trail[trail.length - 2]; if (from) from.snap = layer.cloneNode(true); }
  layer.classList.add(k === 'pop' ? 'over' : 'under'); host().append(layer);
  document.documentElement.classList.add('nav-anim'); document.documentElement.classList.toggle('nav-clip', wall()); view.classList.add('nav-wait'); busy = true;
  pending = { k, layer };
}
// 새 화면을 다 그린 뒤(또는 너무 오래 걸리면 그 전에) 부름
export function done(view) {
  const t = pending; pending = null; if (!t) return;
  view.classList.remove('nav-wait');
  if (t.k === 'fade') { view.classList.add('nav-fade'); timer = setTimeout(() => view.classList.remove('nav-fade'), 220); return; }
  if (t.k === 'swiped') { t.layer && t.layer.remove(); document.documentElement.classList.remove('nav-anim', 'nav-clip'); busy = false; return; }
  view.classList.add(t.k === 'push' ? 'nav-in' : 'nav-back-in'); t.layer.classList.add(t.k === 'push' ? 'go-left' : 'go-right');
  timer = setTimeout(() => clearLayers(view), DUR + 40);
}

// 왼쪽 끝(24px 안)에서 시작해 오른쪽으로 미는 손짓
// 화면 가운데서 시작한 밀기를 막을 곳: 글 고르기·입력, 끌어 옮기는 칸(touch-action: none), 아직 왼쪽으로 더 넘길 수 있는 가로 줄
function blocked(el) {
  if (!el || !el.closest) return true;
  if (el.closest('input,textarea,select,canvas,[contenteditable="true"],.grip,.he-list,.mm-stage,.fd-cropbox,.avail,.dock-win')) return true;
  if (String(getSelection && getSelection()) !== '') return true;
  for (let n = el, i = 0; n && n !== document.body && i < 12; n = n.parentElement, i++) {
    const cs = getComputedStyle(n);
    if (cs.touchAction === 'none') return true;
    if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 2 && n.scrollLeft > 2) return true;
  }
  return false;
}
function swipe() {
  let st = null;
  const view = () => document.getElementById('view');
  addEventListener('touchstart', e => {
    st = null;
    if (e.touches.length !== 1 || busy || !narrow() || !canBack() || document.querySelector('.modal-bg')) return;
    const t = e.touches[0], edge = t.clientX <= 24;
    if (e.target.closest && e.target.closest('[data-noswipe],input[type=range]')) return;
    if (!edge && blocked(e.target)) return;   /* 12/05 하진: 끝이 아니라 화면 어디서든 오른쪽으로 밀면 뒤로. 옆으로 넘기는 줄·끄는 칸·입력 칸은 빼고 */
    st = { x: t.clientX, y: t.clientY, on: false, dx: 0, lx: t.clientX, lt: Date.now(), v: 0, layer: null, edge };
  }, { passive: true });
  addEventListener('touchmove', e => {
    if (!st) return;
    const t = e.touches[0], dx = t.clientX - st.x, dy = t.clientY - st.y;
    if (!st.on) {
      if (Math.abs(dy) > (st.edge ? 12 : 8) && Math.abs(dy) > Math.abs(dx) * (st.edge ? 1 : .6)) { st = null; return; }
      if (dx < (st.edge ? 10 : 16)) { if (dx < -10) st = null; return; }
      if (!st.edge && dx < Math.abs(dy) * 1.6) return;
      st.on = true; begin(st);
    }
    if (e.cancelable) e.preventDefault();
    const now = Date.now(); st.v = (t.clientX - st.lx) / Math.max(1, now - st.lt); st.lx = t.clientX; st.lt = now;
    st.dx = Math.max(0, dx); move(st);
  }, { passive: false });
  const end = ok => { const s = st; st = null; if (s && s.on) finish(s, ok && (s.dx > innerWidth * .35 || (s.v > .5 && s.dx > 30))); };
  addEventListener('touchend', () => end(true)); addEventListener('touchcancel', () => end(false));

  function begin(s) {
    const v = view(), from = trail[trail.length - 2];
    clearLayers(v); busy = true;
    s.layer = from && from.snap ? from.snap.cloneNode(true) : Object.assign(document.createElement('div'), { className: 'nav-layer' });
    s.layer.classList.remove('over', 'go-left', 'go-right'); s.layer.classList.add('under', 'peek'); host().append(s.layer);
    s.clip = wall(); document.documentElement.classList.add('nav-anim'); document.documentElement.classList.toggle('nav-clip', s.clip); v.classList.add('nav-drag'); v.style.transition = 'none';
  }
  function move(s) {
    const p = Math.min(1, s.dx / innerWidth);
    view().style.transform = `translateX(${Math.round(s.dx)}px)`;
    if (s.clip) { s.layer.style.clipPath = `inset(0 ${Math.max(0, innerWidth - Math.round(s.dx))}px 0 0)`; return; }   /* 배경 그림을 쓰면: 밑 그림은 제자리에 두고, 밀려난 만큼만 보이게 잘라 냄 */
    s.layer.style.transform = `translateX(${(-25 * (1 - p)).toFixed(2)}%)`; s.layer.style.setProperty('--dim', (0.12 * (1 - p)).toFixed(3));
  }
  function finish(s, go) {
    const v = view();
    v.style.transition = 'transform .2s cubic-bezier(.32,.72,0,1)'; s.layer.style.transition = (s.clip ? 'clip-path' : 'transform') + ' .2s cubic-bezier(.32,.72,0,1)';
    if (!go) { v.style.transform = 'translateX(0)'; if (s.clip) s.layer.style.clipPath = 'inset(0 100% 0 0)'; else s.layer.style.transform = 'translateX(-25%)'; timer = setTimeout(() => clearLayers(v), 220); return; }
    v.style.transform = 'translateX(100%)'; if (s.clip) s.layer.style.clipPath = 'inset(0 0 0 0)'; else s.layer.style.transform = 'translateX(0)'; s.layer.style.setProperty('--dim', '0');
    setTimeout(() => {
      swiped = { layer: s.layer }; s.layer.classList.remove('under', 'peek'); s.layer.classList.add('over'); s.layer.style.transition = '';
      const was = cur(); back();
      timer = setTimeout(() => { if (cur() === was || swiped) { swiped = null; mine = false; clearLayers(v); } }, 900);   /* 뒤로 가지 못했으면 원래대로 */
    }, 200);
  }
}

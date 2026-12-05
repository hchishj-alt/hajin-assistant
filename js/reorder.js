// 끌어서 순서 바꾸기 (줄·격자 모두). 아이폰·안드로이드·PC 같은 방식, 키보드는 ←↑ / →↓
// sortable(box, sel, onDone) : box 안의 sel 항목을 끌면 그 자리에서 바로 자리를 바꾸고, 놓으면 onDone(새 순서의 data-id 목록)
// 12/06 하진 "안드로이드에서 순서 안 바뀜, 끄는 게 너무 많아 복잡": 손잡이·편집 모드 없이 항목 자체를 끔.
//  · 손가락: 살짝 길게(0.25초) 누르고 끌기. 그 전에 움직이면 화면 스크롤로 둠(안드로이드는 스크롤이 끌기를 가로채서 취소됐었음)
//  · 마우스: 누르고 조금만 움직이면 끌기. 안 움직이고 떼면 그냥 누르기(onclick)로
//  · 끄는 항목은 DOM에서 떼지 않고 옆 항목을 옮김(떼면 안드로이드 크롬이 손가락 추적을 놓침)
const HOLD = 250, SLOP = 8;
export function sortable(box, sel, onDone, { handle = '' } = {}) {
  let drag = null, wait = null, eat = false;
  const items = () => [...box.querySelectorAll(':scope > ' + sel)];
  const ids = () => items().map(x => x.dataset.id);
  const place = (el, x, y) => { el.style.transform = ''; const r = el.getBoundingClientRect(); el.style.transform = `translate(${x - drag.ox - r.left}px,${y - drag.oy - r.top}px)`; };
  const begin = (el, e) => {
    const r = el.getBoundingClientRect();
    drag = { el, id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, before: ids().join('|') };
    try { el.setPointerCapture(e.pointerId); } catch { }
    el.classList.add('so-drag'); box.classList.add('so-on');
    try { navigator.vibrate && navigator.vibrate(8); } catch { }
  };
  const down = e => {
    if ((e.button || 0) > 0 || drag) return;
    const grip = handle ? e.target.closest(handle) : e.target; if (!grip || !box.contains(grip)) return;
    const el = grip.closest(sel); if (!el || el.parentElement !== box || e.target.closest('.emo-x,a,input,select,textarea,[data-nodrag]')) return;
    clearTimeout(wait && wait.t);
    wait = { el, id: e.pointerId, x: e.clientX, y: e.clientY, last: e, touch: e.pointerType !== 'mouse' };
    if (wait.touch) wait.t = setTimeout(() => { if (wait && wait.el === el) { const w = wait; wait = null; begin(el, w.last); } }, HOLD);
    else e.preventDefault();   /* 마우스: 글자 선택 막기 */
  };
  const move = e => {
    if (wait && e.pointerId === wait.id) {
      wait.last = e; const far = Math.hypot(e.clientX - wait.x, e.clientY - wait.y) > SLOP;
      if (wait.touch) { if (far) { clearTimeout(wait.t); wait = null; } return; }   /* 손가락이 먼저 움직이면 스크롤 */
      if (far) { const el = wait.el; wait = null; begin(el, e); } else return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    const { el } = drag;
    el.style.visibility = 'hidden'; const under = document.elementFromPoint(e.clientX, e.clientY); el.style.visibility = '';
    const t = under && under.closest(sel);
    if (t && t !== el && t.parentElement === box) { const all = items(); box.insertBefore(t, all.indexOf(el) < all.indexOf(t) ? el : el.nextSibling); }
    place(el, e.clientX, e.clientY);
  };
  const up = e => {
    if (wait && e.pointerId === wait.id) { clearTimeout(wait.t); wait = null; return; }
    if (!drag || e.pointerId !== drag.id) return;
    const { el, before } = drag; drag = null; eat = true; setTimeout(() => { eat = false; }, 350);
    el.classList.remove('so-drag'); box.classList.remove('so-on');
    el.style.transition = 'transform .18s cubic-bezier(.34,1.56,.64,1)'; el.style.transform = '';
    setTimeout(() => { el.style.transition = ''; }, 200);
    const now = ids(); if (now.join('|') !== before) onDone(now);
  };
  /* 끌기가 시작된 뒤엔 손가락 움직임이 스크롤로 가지 않게 (touchmove는 passive:false 여야 막힘) */
  const tmove = e => { if (drag) e.preventDefault(); };
  const menu = e => { if (wait || drag) e.preventDefault(); };   /* 길게 누를 때 뜨는 메뉴·이미지 저장 막기 */
  const click = e => { if (eat) { e.preventDefault(); e.stopPropagation(); eat = false; } };   /* 끌고 놓은 손가락이 '누르기'가 되지 않게 */
  const key = e => {
    const el = e.target.closest(sel); if (!el || el.parentElement !== box || (handle && !e.target.closest(handle))) return;
    const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp', fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown'; if (!back && !fwd) return;
    e.preventDefault();
    const all = items(), i = all.indexOf(el), j = back ? i - 1 : i + 1; if (j < 0 || j >= all.length) return;
    box.insertBefore(el, back ? all[j] : all[j].nextSibling); e.target.focus(); onDone(ids());
  };
  const L = [['pointerdown', down], ['pointermove', move, { passive: false }], ['pointerup', up], ['pointercancel', up], ['touchmove', tmove, { passive: false }], ['contextmenu', menu], ['click', click, true], ['keydown', key]];
  for (const [n, f, o] of L) box.addEventListener(n, f, o);
  return () => { clearTimeout(wait && wait.t); for (const [n, f, o] of L) box.removeEventListener(n, f, o); };
}

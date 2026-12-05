// 끌어서 순서 바꾸기 (줄·격자 모두). 손가락·마우스 둘 다, 키보드는 ←↑ / →↓ (12/05 하진: 이모티콘 순서)
// sortable(box, sel, onDone, { handle }) : box 안의 sel 항목을 끌면 그 자리에서 바로 자리를 바꾸고, 놓으면 onDone(새 순서의 data-id 목록)
// handle을 주면 그 부분을 잡아야 끌림. 끄는 곳은 touch-action:none 이라 화면 밀어 뒤로 가기와 겹치지 않음
export function sortable(box, sel, onDone, { handle = '' } = {}) {
  let drag = null;
  const items = () => [...box.querySelectorAll(':scope > ' + sel)];
  const ids = () => items().map(x => x.dataset.id);
  const place = (el, x, y) => { el.style.transform = ''; const r = el.getBoundingClientRect(); el.style.transform = `translate(${x - drag.ox - r.left}px,${y - drag.oy - r.top}px)`; };
  const down = e => {
    if ((e.button || 0) > 0) return;
    const grip = handle ? e.target.closest(handle) : e.target; if (!grip || !box.contains(grip)) return;
    const el = grip.closest(sel); if (!el || el.parentElement !== box || e.target.closest('.emo-x,a,input')) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    drag = { el, id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, before: ids().join('|') };
    try { el.setPointerCapture(e.pointerId); } catch { }
    el.classList.add('so-drag'); box.classList.add('so-on');
    try { navigator.vibrate && navigator.vibrate(6); } catch { }
  };
  const move = e => {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    const { el } = drag;
    el.style.visibility = 'hidden'; const under = document.elementFromPoint(e.clientX, e.clientY); el.style.visibility = '';
    const t = under && under.closest(sel);
    if (t && t !== el && t.parentElement === box) {
      const all = items(); const a = all.indexOf(el), b = all.indexOf(t);
      box.insertBefore(el, a < b ? t.nextSibling : t);
    }
    place(el, e.clientX, e.clientY);
  };
  const up = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { el, before } = drag; drag = null;
    el.classList.remove('so-drag'); box.classList.remove('so-on');
    el.style.transition = 'transform .18s cubic-bezier(.34,1.56,.64,1)'; el.style.transform = '';
    setTimeout(() => { el.style.transition = ''; }, 200);
    const now = ids(); if (now.join('|') !== before) onDone(now);
  };
  const key = e => {
    const el = e.target.closest(sel); if (!el || el.parentElement !== box || (handle && !e.target.closest(handle))) return;
    const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp', fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown'; if (!back && !fwd) return;
    e.preventDefault();
    const all = items(), i = all.indexOf(el), j = back ? i - 1 : i + 1; if (j < 0 || j >= all.length) return;
    box.insertBefore(el, back ? all[j] : all[j].nextSibling); e.target.focus(); onDone(ids());
  };
  box.addEventListener('pointerdown', down);
  box.addEventListener('pointermove', move, { passive: false });
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('keydown', key);
  return () => { box.removeEventListener('pointerdown', down); box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); box.removeEventListener('keydown', key); };
}

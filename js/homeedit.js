/* 메인 화면 편집 (12/05 하진): 위젯을 끌어서 순서 바꾸기, 빼기(−), 넣기(+). 오늘 화면 "편집"과 설정 › 메인 화면이 같은 것을 씀.
   순서는 look.home, 뺀 것은 look.homeOff (kv 'look'이라 내 다른 기기와 맞춰짐). 손가락은 줄 어디를 잡아도 끌려요(줄만 touch-action:none, 줄 밖은 그대로 스크롤). */
import { h, ic } from './ui.js';

/* labels: {id: 이름}, order: 지금 순서(전체 id), off: 뺀 id, skip: 이 사람에게 없는 위젯(단기 작업자의 인맥 등). onChange({ home, homeOff })는 바뀔 때마다 */
export function editor({ labels, order, off = [], skip = [], onChange }) {
  let drag = null;
  const offS = new Set(off);
  const ids = order.filter(id => labels[id] && !skip.includes(id));
  const list = h('div.he-list', { role: 'list', 'aria-label': '메인 화면 위젯 순서' });
  const addBox = h('div.he-add');
  const wrap = h('div.he', list, addBox);
  const emit = () => onChange?.({ home: [...[...list.children].map(r => r.dataset.hid), ...ids.filter(id => offS.has(id))], homeOff: [...offS] });

  const row = id => {
    const r = h('div.he-row', { role: 'listitem', 'data-hid': id },
      h('button.he-grip', { type: 'button', 'aria-label': `${labels[id]} 옮기기 (위아래 화살표)`, onkeydown: e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(r, e.key === 'ArrowUp' ? -1 : 1); e.currentTarget.focus(); } } }, ic('menu', 18)),
      h('span.he-name', labels[id]),
      h('button.he-del', { type: 'button', 'aria-label': `${labels[id]} 빼기`, onclick: () => { offS.add(id); flip(() => r.remove()); drawAdd(); emit(); } }, ic('minus', 16)));
    r.addEventListener('pointerdown', e => grab(e, r));
    return r;
  };
  for (const id of ids) if (!offS.has(id)) list.append(row(id));
  function drawAdd() {
    const outs = ids.filter(id => offS.has(id));
    addBox.replaceChildren(h('div.he-addh', ic('plus', 14), '위젯 추가'), outs.length ? h('div.he-addl', outs.map(id => h('button.he-addb', { type: 'button', 'aria-label': `${labels[id]} 넣기`, onclick: () => { offS.delete(id); const r = row(id); flip(() => list.append(r)); r.classList.add('he-new'); setTimeout(() => r.classList.remove('he-new'), 500); drawAdd(); emit(); } }, ic('plus', 14), labels[id]))) : h('p.faint.small.he-none', '뺀 위젯이 없어요. 줄 오른쪽 − 를 누르면 여기로 와요.'));
  }

  drawAdd();

  /* FLIP: 옮기기 전 자리를 재고, 옮긴 뒤 원래 자리에서 새 자리로 스프링처럼 */
  function flip(change) {
    const rows = [...list.children]; const before = new Map(rows.map(r => [r, r.getBoundingClientRect().top]));
    change();
    for (const r of list.children) { if (r.classList.contains('he-lift')) continue; const b = before.get(r); if (b == null) continue; const d = b - r.getBoundingClientRect().top; if (!d) continue;
      r.style.transition = 'none'; r.style.transform = `translateY(${d}px)`; requestAnimationFrame(() => { r.style.transition = ''; r.style.transform = ''; }); }
  }
  function step(r, d) { const sib = d < 0 ? r.previousElementSibling : r.nextElementSibling; if (!sib) return; flip(() => d < 0 ? list.insertBefore(r, sib) : list.insertBefore(sib, r)); emit(); }

  function grab(e, r) {
    if (e.button > 0 || e.target.closest('.he-del')) return;
    e.preventDefault();
    const box = r.getBoundingClientRect();
    drag = { r, id: e.pointerId, dy: e.clientY - box.top, y: e.clientY, moved: false };
    try { r.setPointerCapture(e.pointerId); } catch { }
    r.classList.add('he-lift');
    r.addEventListener('pointermove', move); r.addEventListener('pointerup', drop); r.addEventListener('pointercancel', drop);
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag.y = e.clientY; drag.moved = true;
    const { r } = drag;
    /* 손가락 아래 줄과 자리 바꾸기 */
    const others = [...list.children].filter(x => x !== r);
    for (const o of others) { const b = o.getBoundingClientRect(); if (e.clientY > b.top && e.clientY < b.bottom) { const after = e.clientY > b.top + b.height / 2; const ref = after ? o.nextElementSibling : o; if (ref !== r && r.nextElementSibling !== ref) flip(() => list.insertBefore(r, ref)); break; } }
    if (e.clientY < (others[0]?.getBoundingClientRect().top ?? 0) && list.firstElementChild !== r) flip(() => list.insertBefore(r, list.firstElementChild));
    const last = others[others.length - 1]; if (last && e.clientY > last.getBoundingClientRect().bottom && list.lastElementChild !== r) flip(() => list.append(r));
    r.style.transform = ''; const top = r.getBoundingClientRect().top;
    r.style.transform = `translateY(${e.clientY - drag.dy - top}px)`;
    /* 화면 끝에 가까우면 조금씩 내려 줌 */
    const vh = window.innerHeight; if (e.clientY > vh - 90) window.scrollBy(0, 8); else if (e.clientY < 90) window.scrollBy(0, -8);
  }
  function drop(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { r, moved } = drag; drag = null;
    r.removeEventListener('pointermove', move); r.removeEventListener('pointerup', drop); r.removeEventListener('pointercancel', drop);
    r.classList.remove('he-lift'); r.style.transform = '';
    if (moved) emit();
  }
  return wrap;
}

/* 캘린더 위젯: 이번 달 작은 달력, 일정 있는 날 점, 날을 누르면 캘린더의 그 날로 */
export async function calCard({ go, monthOffset = 0 } = {}) {
  const store = await import('./store.js'); const db = await import('./db.js'); const { todayStr } = await import('./ui.js');
  const own = await store.ownFilter().catch(() => null);
  const evs = (await db.list('events')).filter(e => !own || own(e));
  let off = monthOffset;
  const card = h('div.card.hcal');
  const draw = () => {
    const today = todayStr(); const base = new Date(+today.slice(0, 4), +today.slice(5, 7) - 1 + off, 1);
    const y = base.getFullYear(), m = base.getMonth(); const first = (base.getDay() + 6) % 7; const days = new Date(y, m + 1, 0).getDate();
    const ds = d => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const cells = [];
    for (let i = 0; i < first; i++) cells.push(h('span.hc-d.hc-pad'));
    for (let d = 1; d <= days; d++) { const k = ds(d); const n = evs.filter(e => store.occursOn(e, k)).length;
      cells.push(h('button.hc-d' + (k === today ? '.today' : '') + (n ? '.has' : ''), { type: 'button', 'aria-label': `${m + 1}월 ${d}일${n ? ` 일정 ${n}개` : ''}`, onclick: () => go('calendar/' + k) }, h('span', d), n ? h('i.hc-dot') : null)); }
    card.replaceChildren(
      h('div.card-h', h('h3', ic('calendar'), `${y !== +today.slice(0, 4) ? y + '년 ' : ''}${m + 1}월`),
        h('div.row', h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': '지난달', onclick: () => { off--; draw(); } }, ic('left', 14)), h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': '다음 달', onclick: () => { off++; draw(); } }, h('span', { style: { display: 'inline-flex', transform: 'scaleX(-1)' } }, ic('left', 14))), h('a.btn.sm.ghost', { href: '#/calendar' }, '캘린더'))),
      h('div.hc-wk', ['월', '화', '수', '목', '금', '토', '일'].map(w => h('span', w))),
      h('div.hc-grid', cells));
  };
  draw();
  return card;
}

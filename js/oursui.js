// "우리가 할 것" 화면 조각: 지원사업 + 공모전 + 서포터즈를 한 목록으로 (계산은 js/ours.js)
import { h, ic, clear, toast, modal, form, confirmBox } from './ui.js';
import * as db from './db.js';
import * as O from './ours.js';
import * as A from './acts.js';
import { FIELDS } from './fields.js';
import { canEdit } from './admin.js';
import { go } from './app.js';
import * as SH from './share.js';

let showDone = false;
export async function load() { const [grants, acts] = await Promise.all([db.list('grants'), db.list('acts')]); return O.collect(grants, acts, db.dayOf(new Date())); }

/* box 안에 목록을 그림. onAdd: "링크로 추가"를 눌렀을 때 */
export async function draw(box, { onAdd } = {}) {
  const rows = await load(); const s = O.summary(rows); clear(box);
  const wrap = h('div.our'); box.append(wrap);
  const say = !rows.length ? '아직 담은 게 없어요' : s.live ? `지금 챙길 것 ${s.live}개${s.next ? `, 가장 가까운 마감은 ${s.next.dday === 0 ? '오늘' : 'D-' + s.next.dday}` : ''}` : '지금 챙길 것은 없어요';
  wrap.append(h('div.our-head', h('div', h('b.our-say', say), h('p.faint.small', '지원사업·공모전·서포터즈 중에 우리가 하기로 한 것을 한곳에서 봐요.')),
    onAdd ? h('button.btn.sm.pri', { type: 'button', onclick: onAdd }, ic('link', 14), '링크로 추가') : ''));
  if (!rows.length) { wrap.append(h('div.card', h('div.empty', '랭킹이나 대외활동에서 “할래요”를 누르거나, 공고 주소를 “링크로 추가”에 붙여 보세요.'))); return; }
  const redraw = () => draw(box, { onAdd });
  const group = async (title, list, note) => {
    if (!list.length) return; const card = h('div.card.pad0.our-card', h('div.our-gh', h('h3', title), h('span.faint.tiny', note || list.length + '개')));
    for (const r of list) card.append(await rowOf(r, redraw)); wrap.append(card);
  };
  await group('지금 챙길 것', O.live(rows), s.soon ? `7일 안 마감 ${s.soon}개` : '');
  await group('제출함', rows.filter(r => r.step === 'sent'));
  const done = rows.filter(r => r.step === 'done');
  if (done.length) { if (showDone) await group('결과 나온 것', done); wrap.append(h('button.btn.sm.our-more', { type: 'button', 'aria-expanded': String(showDone), onclick: () => { showDone = !showDone; redraw(); } }, showDone ? '결과 나온 것 접기' : `결과 나온 것 ${done.length}개 보기`)); }
}

async function rowOf(r, redraw) {
  const item = await db.get(r.id); const mine = await canEdit(item);
  const opts = r.src === 'grant' ? O.GRANT_STATUS.map(v => [v, v === '검토' ? '할래요' : v === '준비' ? '준비 중' : v]) : A.STATUS;
  const sel = h('select.in.our-st', { 'aria-label': `${r.title} 진행 상태`, disabled: !mine, title: mine ? '진행 상태' : '올린 사람과 관리자만 바꿀 수 있어요', onchange: async e => {
    const v = e.target.value;
    if (r.src === 'grant') await A.syncGrant(await db.patch(r.id, { status: v })); else { const next = await db.patch(r.id, { status: v }); await A.syncLinks(next); }
    toast(`“${r.title.slice(0, 20)}” ${(opts.find(o => o[0] === v) || [])[1] || v}(으)로 바꿨어요`); redraw();
  } }, opts.map(([v, l]) => h('option', { value: v, selected: r.state === v }, l)));
  const d = h('span.ac-d' + (r.dday == null ? '.none' : r.dday < 0 ? '.past' : r.dday <= 3 ? '.hot' : r.dday <= 7 ? '.warm' : ''), O.ddayText(r.dday));
  const open = () => { if (r.src === 'act') go('acts/' + r.id); else editGrant(item, redraw, mine); };
  return h('div.our-row' + (r.dday != null && r.dday < 0 && r.step !== 'done' ? '.gone' : ''),
    h('button.our-main', { type: 'button', onclick: open, 'aria-label': `${r.title} 자세히` }, d,
      h('span.our-t', h('b', r.title), h('small', [r.kind, r.org, r.due ? `${+r.due.slice(5, 7)}/${+r.due.slice(8, 10)} 마감` : '', r.owner ? '담당 ' + r.owner : '', r.goal ? '팀 목표' : ''].filter(Boolean).join(' · ')))),
    sel);
}

// 메신저 카드로 들어옴: 그 지원사업 창을 바로 엶 (못 찾으면 false)
export async function openGrant(id, redraw = () => { }) {
  const g = await db.get(id); if (!g || g.deleted || g.col !== 'grants') return false;
  editGrant(g, redraw, await canEdit(g)); return true;
}
function editGrant(g, redraw, mine) {
  if (!g) return;
  modal('지원사업 고치기', close => {
    if (!mine) return h('div', h('h3', { style: { lineHeight: 1.4 } }, g.title), h('p.faint.small', '올린 사람과 관리자만 고칠 수 있어요.'), h('div.modal-f', SH.btn('grant', g, { label: '공유' }), g.url ? h('a.btn', { href: g.url, target: '_blank', rel: 'noopener' }, ic('link', 14), '공고 열기') : '', h('button.btn.pri', { type: 'button', onclick: close }, '닫기')));
    const f = form(FIELDS.grant, g, async v => { await A.syncGrant(await db.put('grants', { ...g, ...v })); close(); toast('고쳤어요'); redraw(); });
    const foot = f.querySelector('.modal-f');
    if (foot) { foot.prepend(h('button.btn', { type: 'button', 'aria-label': '지우기', onclick: async () => { if (!(await confirmBox(`“${g.title}”을(를) 우리가 할 것에서 지울까요?`, '지우기'))) return; await db.remove(g.id); await A.syncGrant({ ...g, deleted: true }); close(); toast('지웠어요'); redraw(); } }, ic('trash', 14), '지우기')); if (g.url) foot.prepend(h('a.btn', { href: g.url, target: '_blank', rel: 'noopener' }, ic('link', 14), '공고 열기')); foot.prepend(SH.btn('grant', g, { label: '공유' })); }
    return f;
  });
}

// 지원사업 화면의 진행중·종료 탭 (12/05): 지원사업만. 종료 = 결과 나온 것 + 마감 지났는데 내지 않은 것
export function splitGrants(rows) {
  const over = r => r.step === 'done' || (r.dday != null && r.dday < 0 && (r.step === 'todo' || r.step === 'prep'));
  return { doing: rows.filter(r => r.src === 'grant' && !over(r)), done: rows.filter(r => r.src === 'grant' && over(r)) };
}
export async function drawGrants(box, mode, { onAdd } = {}) {
  const rows = O.collect(await db.list('grants'), [], db.dayOf(new Date())); const sp = splitGrants(rows), list = mode === 'done' ? sp.done : sp.doing;
  clear(box); const redraw = () => drawGrants(box, mode, { onAdd });
  const wrap = h('div.our'); box.append(wrap);
  if (!list.length) { wrap.append(h('div.card', h('div.empty', mode === 'done' ? '끝난 지원사업이 아직 없어요.' : '랭킹에서 “할래요”를 누르거나 공고 주소를 “링크로 추가”에 붙여 보세요.', mode === 'done' || !onAdd ? null : h('div', { style: { marginTop: '10px' } }, h('button.btn.sm.pri', { type: 'button', onclick: onAdd }, ic('link', 14), '링크로 추가'))))); return; }
  const card = h('div.card.pad0.our-card', h('div.our-gh', h('h3', mode === 'done' ? '종료' : '진행중'), h('span.faint.tiny', mode === 'done' ? list.length + '개' : (() => { const soon = list.filter(r => r.dday != null && r.dday >= 0 && r.dday <= 7).length; return soon ? `7일 안 마감 ${soon}개` : list.length + '개'; })())));
  for (const r of list) card.append(await rowOf(r, redraw));
  wrap.append(card);
}

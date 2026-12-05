// 메신저로 공유 (12/05 하진): 앱 안의 항목을 메신저 방(팀 전체·1:1)에 카드로 올림. 카드를 누르면 그 항목 화면으로 감.
// 카드에는 종류·제목·한 줄 설명·앱 안 주소만 담음(본문·메모·연락처 번호는 안 담음). 나만 보는 항목은 보내기 전에 한 번 물음.
import { h, ic, modal, toast, confirmBox } from './ui.js';
import * as db from './db.js';

export const KIND = {
  act: ['award', '공모전·대외활동'], grant: ['trend', '지원사업'], news: ['trend', '지원사업 소식'], event: ['calendar', '일정'], task: ['check2', '할 일'],
  note: ['bulb', '아이디어 보드'], ref: ['image', '레퍼런스'], file: ['folder', '문서'], folder: ['folder', '문서 폴더'], person: ['users', '인맥'], project: ['grid', '프로젝트'],
};
/* 받은 카드의 주소는 앱 안 화면 주소만 (바깥 주소·스크립트는 막음) */
export const okHref = u => typeof u === 'string' && /^(acts|radar|calendar|tasks|plan|archive|drive|people|team)(\/[^\s<>"'\\]*)?$/.test(u) && u.length <= 600;
export const cardText = c => `[${(KIND[c.k] || ['', '공유'])[1]}] ${c.t || ''}`.trim();

// 항목 → 카드. 받는 사람이 그 화면에서 같은 항목을 찾을 수 있는 주소를 만듦
export function cardOf(kind, it) {
  const mmdd = d => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '');
  const due = d => (mmdd(d) ? mmdd(d) + ' 마감' : '');
  const e = encodeURIComponent;
  switch (kind) {
    case 'act': return { k: kind, t: it.title || '공모전', s: [it.host, due(it.due)].filter(Boolean).join(' · '), u: it.col === 'acts' ? 'acts/' + it.id : 'acts/rec/' + e(it.id || '') };
    case 'grant': return { k: kind, t: it.title || '지원사업', s: [it.org, due(it.deadline)].filter(Boolean).join(' · '), u: 'radar/ours/' + it.id };
    case 'news': return { k: kind, t: (it.orig && it.orig.t && it.orig.t.length > 6 ? it.orig.t : it.title) || '글', s: [it.orig ? '원문 공고' : it.source, it.due ? due(it.due) : ''].filter(Boolean).join(' · '), u: 'radar/i/' + e(it.link || ''), ...(/^https:\/\//.test(it.img || it.aimg || '') ? { i: it.img || it.aimg } : {}) };
    case 'event': return { k: kind, t: it.title || '일정', s: [mmdd(it.date), it.start ? it.start + (it.end ? '–' + it.end : '') : '종일', it.place].filter(Boolean).join(' · '), u: 'calendar/e/' + it.id };
    case 'task': return { k: kind, t: it.title || '할 일', s: [it.who ? '담당 ' + it.who : '', due(it.due)].filter(Boolean).join(' · '), u: 'tasks/t/' + it.id };
    case 'note': return { k: kind, t: it.title || '(제목 없음)', s: [it.by, it.project].filter(Boolean).join(' · '), u: 'plan/' + it.id };
    case 'ref': return { k: kind, t: it.title || it.url || '레퍼런스', s: [it.by ? it.by + ' 올림' : '', it.project].filter(Boolean).join(' · '), u: 'archive/i/' + it.id };
    case 'file': return { k: kind, t: it.name || '파일', s: [it.project || '공용'].filter(Boolean).join(' · '), u: 'drive/f/' + it.id };
    case 'folder': return { k: kind, t: it.name || '폴더', s: it.project || '공용', u: 'drive/d/' + it.id };
    case 'person': return { k: kind, t: it.name || '연락처', s: [it.role, it.org].filter(Boolean).join(' · '), u: 'people/' + it.id };
    case 'project': return { k: kind, t: it.name || '프로젝트', s: it.client || '', u: 'plan/projects/' + it.id };
  }
  return null;
}
/* 팀이 같이 보는 항목인지: team 칸이 비었거나 "나만 보기"면 받는 사람은 열 수 없음 */
export function isPrivate(kind, it) {
  if (!it) return false;
  if (kind === 'news' || (kind === 'act' && it.col !== 'acts')) return false;   /* 모아 온 글은 누구나 봄 */
  if (it.scope === 'private' || it.priv || it.onlyMe) return true;
  if (kind === 'file' || kind === 'folder') return !!(it.vis && it.vis.k === 'me');
  return 'team' in it ? !it.team : false;
}

// 공유 단추 (작게, 창 아래 줄에 붙임)
export function btn(kind, it, { label = '메신저로 공유', cls = 'button.btn' } = {}) {
  return h(cls, { type: 'button', 'aria-label': '메신저로 공유', title: '메신저 방에 카드로 올려요', onclick: e => { e.stopPropagation(); open(kind, it); } }, ic('send', 14), label);
}

// 방 고르는 창
export async function open(kind, it) {
  const card = cardOf(kind, it); if (!card) return;
  const sync = await import('./sync.js'); const meM = await sync.me().catch(() => null);
  if (!meM) { toast('멤버 코드로 로그인해야 메신저로 보낼 수 있어요', { label: '로그인', fn: () => { location.hash = '#/settings/sync'; } }); return; }
  if (isPrivate(kind, it) && !(await confirmBox('나만 보는 항목이에요. 받는 사람은 카드 제목은 보지만 눌러도 열 수 없어요. 그래도 보낼까요?', '그래도 보내기'))) return;
  const RM = await import('./room.js');
  const roster = (await db.kvGet('sync:roster', [])).filter(r => r && r.id && r.id !== meM.id);
  const rooms = [...(meM.kind !== 'guest' ? [{ ...RM.ROOM }] : []), ...roster.filter(r => meM.kind !== 'guest' || r.kind !== 'guest')];
  const note = h('input.in', { placeholder: '같이 보낼 말 (안 써도 돼요)', 'aria-label': '같이 보낼 말', maxlength: 300 });
  modal('메신저로 공유', close => h('div.share-m',
    preview(card),
    note,
    h('div.faint.tiny.share-h', '어느 방에 올릴까요?'),
    h('div.talk-menu', rooms.length ? rooms.map(r => h('button.talk-act', { type: 'button', onclick: async e => {
      const b = e.currentTarget; if (b.disabled) return; b.disabled = true;
      const body = note.value.trim() || cardText(card), meta = { card };
      try {
        if (r.room) await RM.send(meM, body, meta); else await sync.dmSend(r.id, body, meta);
        close(); toast(`${r.room ? '팀 전체 방' : r.name + ' 님'}에게 보냈어요`, { label: '메신저 보기', fn: () => { location.hash = '#/talk/' + r.id; } });
      } catch (err) { b.disabled = false; toast(err.message || '보내지 못했어요'); }
    } }, ic(r.room ? 'users' : 'msg', 16), h('span.grow', h('b', r.name), r.room ? h('span.faint.tiny', '팀원 모두가 봐요') : r.kind === 'guest' ? h('span.faint.tiny', '단기 작업자') : null))) : h('p.faint.small', '보낼 팀원이 아직 없어요.'))), { nofocus: true });
}

// 카드 모양 (공유 창 미리 보기와 메신저 말 칸이 같이 씀)
export function preview(card, onOpen) {
  const [icon, label] = KIND[card.k] || ['link', '공유'];
  const pic = /^https:\/\/[^\s"'<>]+$/.test(card.i || '') ? h('img.share-pic', { src: card.i, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', onerror: e => e.target.remove() }) : null;   /* 지원사업 포스터 (https 주소만) */
  const inner = [pic || h('span.share-ic', ic(icon, 18)), h('span.share-b', h('small', label), h('b', card.t || ''), card.s ? h('span.faint.tiny', card.s) : null), onOpen ? h('span.share-go', '열기', ic('right', 14)) : null];
  return onOpen ? h('button.share-card', { type: 'button', 'aria-label': `${label} ${card.t || ''} 열기`, onclick: onOpen }, inner) : h('div.share-card', inner);
}
// 받은 카드 누름: 앱 안 그 화면으로
export function follow(card) {
  if (!card || !okHref(card.u)) { toast('열 수 없는 카드예요'); return; }
  location.hash = '#/' + card.u;
}
// 받은 쪽 화면이 항목을 못 찾았을 때 한 줄
export const missing = what => toast(`${what}을(를) 찾지 못했어요. 나만 보기로 바뀌었거나 지워졌을 수 있어요.`);
// 목록 화면에서 받은 항목 자리로 스크롤하고 잠깐 빛나게 (data-id 가 붙은 칸)
export function flash(root, id, what) {
  const el = id && root ? [...root.querySelectorAll('[data-id]')].find(x => x.dataset.id === id) : null;
  if (!el) { missing(what); return false; }
  el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('share-hl'); setTimeout(() => el.classList.remove('share-hl'), 2400);
  return true;
}

// 관리자 권한 + 수정 기록
// · 로그인 안 한 기기(혼자 쓰기)는 그 기기 주인이 관리자.
// · 로그인하면 관리자 코드로 들어온 사람만: 폴더·팀·멤버 관리, 통계, 남이 올린 공유 항목 고치기·지우기.
// · 팀에 공유된 항목은 누가·언제·무엇을·어떻게 바꿨는지 전부 기록 (관리자 화면에서 봄).
import * as db from './db.js';

const FREE = new Set(['tasks', 'pollvotes', 'polls', 'leadmarks', 'leadfb', 'vendors', 'events', 'audit', 'drafts', '_kv', 'buys', 'boards', 'dms', 'feedback', 'accts', 'posts', 'devreqs', 'promptlogs', 'bnodes', 'acts', 'emopacks', 'emos', 'dlinks', 'toolsubs', 'rmsgs', 'pfolders', 'tracks', 'plnow', 'tfolders', 'tplays']); // 누구나 고칠 수 있는 공유 항목 (bnodes: 마인드맵은 같이 그리는 것이라 남이 만든 노드도 고치고 옮김)
const GUEST_COLS = new Set(['tasks', 'events', 'meetings', 'notes', 'docs', 'refs']);   // 단기 작업자가 팀과 나눌 수 있는 것 (맡은 프로젝트의 것만)
const ADMIN_ONLY_COLS = new Set(['teams', 'labelsets']);                                   // 만들기부터 관리자만
const MEMBER_COLS = new Set(['projects', 'reffolders']);   // 정식 멤버면 누구나 만듦 (고치기·지우기는 만든 사람과 관리자). 단기 작업자는 못 만듦
const SKIP = new Set(['updatedAt', 'createdAt', 'dirty', 'id', 'col', 'sharedMembers', 'code', 'space']);
const BIG = new Set(['snap', 'comments', 'versions', 'history', 'transcript', 'body', 'avail', 'summary', 'summaryDraft', 'pages', 'html', 'src']);
export const LABEL = { pfolders: '아이디어 폴더', plikes: '아이디어 관심', pcomments: '아이디어 댓글', pimgs: '아이디어 사진', toolsubs: '내는 툴', dfolders: '드라이브 폴더', dfiles: '드라이브 파일', dlinks: '공유 링크', emopacks: '이모티콘 프로젝트', emos: '이모티콘', tasks: '할 일', events: '일정', meetings: '회의록', expenses: '비용', incomes: '받을 돈', vendors: '업체', buys: '구매 목록', notes: '메모', docs: '문서', grants: '지원사업', acts: '대외활동', boards: '마인드맵', bnodes: '마인드맵 노드', polls: '시간 조율', teams: '팀', labelsets: '중요도 색', feedback: '피드백', refs: '레퍼런스', contacts: '연락처', reffolders: '하위 폴더', projects: '폴더(프로젝트)', teams: '팀', polls: '시간 조율', pollvotes: '가능 시간', docs: '문서', notes: '메모', figmafiles: '피그마 파일', grants: '지원사업', leads: '랭킹 링크', leadmarks: '찜', labelsets: '중요도 색', buys: '구매 목록', boards: '마인드맵 회의', dms: '메시지', feedback: 'AI 피드백' };

let cache = null;
export async function who() {
  if (cache && Date.now() - cache.at < 3000) return cache;
  const m = await db.kvGet('me:member', null);
  const loggedIn = !!m;
  const guest = !!(m && m.kind === 'guest');
  cache = { at: Date.now(), name: await db.kvGet('name', '하진'), was: await db.kvGet('me:was', []), loggedIn, admin: !loggedIn || (!!m.is_admin && !guest), guest, projects: guest ? (m.projects || []) : [], until: (m && m.until) || '' };
  return cache;
}
export const isAdmin = async () => (await who()).admin;
export const clearCache = () => { cache = null; };
// 이 기기의 내가 이 기록을 고칠 수 있는지 (자동 저장하는 화면이 미리 읽기 전용으로 바꾸려고 씀. 규칙은 아래 guard와 같음)
export async function canEdit(it) { const me = await who(); if (!it || !me.loggedIn || me.admin) return true; const shared = !!(it.team || it.space); return !(shared && !FREE.has(it.col) && it.by && it.by !== me.name && !(me.was || []).includes(it.by)); }

const short = (v, k) => { if (k === 'team') return v ? '팀 공유' : '나만 보기';  if (v == null || v === '') return '없음'; if (typeof v === 'boolean') return v ? '예' : '아니오'; const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return s.length > 70 ? s.slice(0, 70) + '…' : s; };
export function diff(prev, item) {
  const out = [];
  for (const k of new Set([...Object.keys(prev || {}), ...Object.keys(item)])) {
    if (SKIP.has(k)) continue;
    const a = prev?.[k], b = item[k];
    if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue;
    out.push(BIG.has(k) ? { k, from: a == null ? '없음' : '(이전 내용)', to: b == null ? '없음' : `(내용 바뀜${typeof b === 'string' ? ` · ${b.length}자` : ''})` } : { k, from: short(a, k), to: short(b, k) });
  }
  return out;
}

/* 프로젝트 이름을 바꾸는 동안에는 남이 올린 것도 프로젝트 이름표만은 따라 바꿈 (안 그러면 만든 사람이 관리자가 아닐 때 이름 바꾸기가 중간에 멈춤) */
let renaming = 0;
export async function whileRenaming(fn) { renaming++; try { return await fn(); } finally { renaming--; } }
async function guard(prev, item) {
  if (item.col === 'audit' || item.col === '_kv' || item.col === 'drafts') return;
  if (prev && item.team === 'auto') item.team = prev.team || '';
  if (!item.deleted) { const A = await import('./auto.js'); if (!prev) await A.fill(item, { hasTeam: !!(await db.get('team-main')), projects: (await db.list('projects')).map(p => p.name), teamNames: (await db.kvGet('sync:roster', [])).map(r => r.name).filter(Boolean) }); else await A.learn(prev, item); }
  const me = await who();
  /* 단기 작업자: 맡은 프로젝트가 하나면 새로 적는 것에 그 프로젝트를 붙이고, 맡은 프로젝트 것만 팀에 공유. 그 밖은 나만 보는 기록 */
  if (me.guest && !item.deleted && GUEST_COLS.has(item.col)) {
    if (!prev && !item.project && me.projects.length === 1 && item.scope !== 'personal' && item.scope !== 'private' && item.team !== '') item.project = me.projects[0];   /* 개인 일로 읽힌 것(병원, 약속 …)이나 '나만 보기'로 적은 것은 팀 프로젝트에 붙이지 않음 */
    if (item.project && me.projects.includes(item.project)) { if (!prev) { if (await db.get('team-main')) item.team = 'team-main'; else if (item.scope === 'work') item.shareLater = true; } }   /* 코드가 멈춘 동안 적은 것은 다시 살아나면 팀에 올림 */ else if (!prev?.team) item.team = '';
  } else if (me.guest && !prev && item.team && item.col !== 'gripes') item.team = '';   /* 불편 접수는 단기 작업자도 관리자에게 보냄 */
  const shared = !!(item.team || prev?.team || item.space || prev?.space);
  if (shared && !item.by && !(prev && (prev.team || prev.space))) item.by = me.name;   /* 새로 만든 공유 기록, 그리고 나만 보다가 지금 팀에 올린 기록: 올린 사람을 적어 둠 (안 적히면 누구나 고칠 수 있게 돼 버림) */
  if (me.loggedIn && !me.admin) {
    if (ADMIN_ONLY_COLS.has(item.col) && (shared || !prev)) throw new Error('팀 관리는 관리자만 할 수 있어요');
    if (me.guest && MEMBER_COLS.has(item.col) && (shared || !prev)) throw new Error('프로젝트는 정식 멤버가 만들 수 있어요');
    if (shared && prev && !FREE.has(item.col) && prev.by && prev.by !== me.name && !(me.was || []).includes(prev.by) && !(renaming && diff(prev, item).every(c => c.k === 'project')) && !(item.col === 'notes' && diff(prev, item).every(c => c.k === 'folder'))) throw new Error(`${prev.by} 님이 올린 항목이에요. 고치기·지우기는 올린 사람과 관리자만 할 수 있어요`);
  }
  // 공유 → 나만 보기로 바꾸면 팀 공간에서는 빼기 (내 기록은 그대로)
  if (prev?.team && !item.team && me.loggedIn) import('./sync.js').then(s => s.unshare(prev)).catch(() => { });
  if (!shared || !me.loggedIn || item.col === 'gripes' || item.col === 'uselogs' || item.col === 'rmsgs' || item.col === 'rseen' || item.col === 'plikes' || item.col === 'pcomments' || item.col === 'pimgs' || (item.col === 'notes' && !item.team) || item.col === 'emos' || item.col === 'dlinks' || item.col === 'bnodes' || item.col === 'pollvotes' || item.col === 'leadmarks' || item.col === 'leadfb') return;
  const changes = diff(prev, item);
  if (prev && !changes.length) return;
  const action = !prev ? '만듦' : item.deleted && !prev.deleted ? '지움' : changes.length === 1 && changes[0].k === 'done' ? (item.done ? '완료' : '완료 취소') : '고침';
  queueMicrotask(() => db.put('audit', { team: 'team-main', by: me.name, action, refCol: item.col, ref: item.id, title: item.title || item.name || prev?.title || '(제목 없음)', changes: !prev ? [] : changes.slice(0, 12), device: /iPad|Macintosh.*Mobile/.test(navigator.userAgent) ? '아이패드' : /iPhone|Android.*Mobile/.test(navigator.userAgent) ? '폰' : /Android/.test(navigator.userAgent) ? '태블릿' : 'PC' }).catch(() => { }));
}
export function install() { db.setGuard(guard); }

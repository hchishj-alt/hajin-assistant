// 우리가 할 것: 지원사업(grants)과 대외활동(acts: 공모전·서포터즈)을 한 줄로 세워요. 화면·db 안 씀 (순수 함수)
// 두 모음은 그대로 두고(상태 이름도 그대로), 보여 줄 때만 네 단계로 묶어요: 할래요 → 준비 중 → 제출함 → 결과

export const STEPS = [['todo', '할래요'], ['prep', '준비 중'], ['sent', '제출함'], ['done', '결과']];
export const GRANT_STEP = { 검토: 'todo', 준비: 'prep', 제출: 'sent', '서류 합격': 'sent', 발표: 'sent', 선정: 'done', 탈락: 'done' };
export const ACT_STEP = { want: 'todo', prep: 'prep', sent: 'sent', second: 'sent', won: 'done', lost: 'done', drop: 'done' };
export const GRANT_STATUS = ['검토', '준비', '제출', '서류 합격', '발표', '선정', '탈락'];
const ACT_NAME = { want: '할래요', prep: '준비 중', sent: '제출 완료', second: '2차 진행', won: '붙음', lost: '떨어짐', drop: '안 나감' };
const GRANT_NAME = { 검토: '할래요', 준비: '준비 중' };
export const stepName = s => (STEPS.find(x => x[0] === s) || ['', ''])[1];

const okDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
export function dday(due, today) { if (!okDate(due) || !okDate(today)) return null; return Math.round((Date.parse(due + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5); }
export function ddayText(n) { return n == null ? '마감 없음' : n < 0 ? '마감 지남' : n === 0 ? '오늘 마감' : 'D-' + n; }

/* 두 모음을 같은 모양의 줄로: { id, src, kind, title, due, dday, step, state, stateName, org, owner, link, goal } */
export function collect(grants, acts, today) {
  const rows = [];
  for (const g of grants || []) {
    if (!g || g.deleted) continue; const state = g.status || '검토';
    rows.push({ id: g.id, src: 'grant', kind: '지원사업', title: g.title || '(이름 없음)', due: okDate(g.deadline) ? g.deadline : '', dday: dday(g.deadline, today), step: GRANT_STEP[state] || 'todo', state, stateName: GRANT_NAME[state] || state, org: g.org || '', owner: g.owner || '', link: g.url || '', goal: false });
  }
  for (const a of acts || []) {
    if (!a || a.deleted || a.kind === 'profile') continue; const state = a.status || 'want';
    rows.push({ id: a.id, src: 'act', kind: (a.type || 'contest') === 'supporters' ? '서포터즈' : '공모전', title: a.title || '(이름 없음)', due: okDate(a.due) ? a.due : '', dday: dday(a.due, today), step: ACT_STEP[state] || 'todo', state, stateName: ACT_NAME[state] || state, org: a.host || '', owner: a.owner || '', link: a.link || '', goal: !!a.goal });
  }
  return order(rows);
}
/* 챙길 것(할래요·준비 중)이 먼저, 그 안에서는 마감 가까운 순. 마감 지난 것과 마감 없는 것은 그 뒤 */
const STEP_N = { todo: 0, prep: 0, sent: 1, done: 2 };
const dueKey = r => (r.dday == null ? 9000 : r.dday < 0 ? 9500 - r.dday : r.dday);
export function order(rows) { return rows.slice().sort((a, b) => STEP_N[a.step] - STEP_N[b.step] || dueKey(a) - dueKey(b) || a.title.localeCompare(b.title)); }
export const live = rows => rows.filter(r => r.step === 'todo' || r.step === 'prep');
/* 머리말에 쓰는 숫자: 챙길 것 개수, 그중 마감이 안 지난 가장 가까운 것 */
export function summary(rows) {
  const l = live(rows); const next = l.filter(r => r.dday != null && r.dday >= 0)[0] || null;
  return { live: l.length, sent: rows.filter(r => r.step === 'sent').length, done: rows.filter(r => r.step === 'done').length, soon: l.filter(r => r.dday != null && r.dday >= 0 && r.dday <= 7).length, next };
}

/* 링크나 공고 글이 무엇인지: grant(지원사업) · contest(공모전) · supporters(서포터즈) · info(읽을거리) */
const ACT_SITE = /(linkareer\.com|wevity\.com|thinkcontest\.com|campuspick\.com|all-con\.co\.kr|detizen\.com|contestkorea\.com|allforyoung\.com)/i;
const GRANT_SITE = /(k-startup\.go\.kr|bizinfo\.go\.kr|kocca\.kr|sbiz24\.kr|sbiz\.or\.kr|semas\.or\.kr|youthcenter\.go\.kr|ccei\.creativekorea\.or\.kr|kised\.or\.kr|gov\.kr)/i;
const SUP = /서포터즈|기자단|홍보\s*대사|앰배서더|체험단|대외\s*활동|크루\s*모집|마케터\s*\d*\s*기|에디터\s*\d*\s*기/;
const CON = /공모전|경진\s*대회|콘테스트|공모\s*합니다|아이디어\s*공모|해커톤|챌린지\s*참가/;
const GRA = /지원\s*사업|창업\s*패키지|바우처|지원금|보조금|사업화\s*자금|입주\s*기업|입주\s*자?\s*모집|참여\s*기업|수혜\s*기업|정책\s*자금|액셀러레이팅|엑셀러레이팅|보육\s*기업|창업\s*지원/;
const CALL = /모집|공고|접수|신청|참가자|마감|까지/;
export function kindOf(text, url = '') {
  const t = String(text || ''), u = String(url || '');
  if (GRANT_SITE.test(u)) return 'grant';
  if (SUP.test(t) && !CON.test(t)) return 'supporters';
  if (ACT_SITE.test(u)) return CON.test(t) || !SUP.test(t) ? 'contest' : 'supporters';
  if (GRA.test(t) && CALL.test(t)) return 'grant';
  if (CON.test(t)) return 'contest';
  return 'info';
}
export const KINDS = [['grant', '지원사업'], ['act', '공모전·서포터즈'], ['info', '읽을거리']];
const norm = u => String(u || '').replace(/#.*$/, '').replace(/\/$/, '').replace(/^https?:\/\/(www\.)?/, '');
export const sameLink = (a, b) => !!a && !!b && norm(a) === norm(b);

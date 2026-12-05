// 도메인 레이어: 어떤 종류의 항목이 어느 컬렉션에 저장되는지, 확인 대기함(임시) 흐름
import * as db from './db.js';
import * as brain from './brain.js';
import * as SC from './scope.js';

// kind → 컬렉션
export const KINDS = {
  event: { col: 'events', label: '일정', icon: 'calendar', route: 'calendar' },
  task: { col: 'tasks', label: '할 일', icon: 'check2', route: 'tasks' },
  expense: { col: 'expenses', label: '지출', icon: 'receipt', route: 'money' },
  income: { col: 'incomes', label: '받을 돈', icon: 'wallet', route: 'money' },
  contact: { col: 'contacts', label: '연락처', icon: 'user', route: 'people' },
  note: { col: 'notes', label: '메모', icon: 'file', route: 'plan' },
  idea: { col: 'notes', label: '아이디어', icon: 'bulb', route: 'plan' },
  reference: { col: 'refs', label: '레퍼런스', icon: 'link', route: 'plan' },
  timelog: { col: 'timelogs', label: '작업 기록', icon: 'timer', route: 'tasks' },
  sns: { col: 'sns', label: 'SNS 콘텐츠', icon: 'film', route: 'studio' },
  okr: { col: 'okrs', label: '목표', icon: 'target', route: 'today' },
  grant: { col: 'grants', label: '지원사업', icon: 'flag', route: 'radar' },
  act: { col: 'acts', label: '대외활동', icon: 'award', route: 'acts' },
  vendor: { col: 'vendors', label: '업체', icon: 'briefcase', route: 'vendors' },
  buy: { col: 'buys', label: '살 것', icon: 'cart', route: 'shop' },
  meeting: { col: 'meetings', label: '회의록', icon: 'mic', route: 'meetings' },
  summary: { col: null, label: '요약', icon: 'sparkles', route: 'inbox' },
  feedback: { col: null, label: '앱 개선 요청', icon: 'flag', route: 'dev' },   /* 확정하면 불편 접수(앱 관리)로 감 (12/05 하진) */
};

/* 12/05 하진: 구매 목록·스타트업 PM 화면을 앱에서 뺌(예전 기록은 그대로). 그래서 "○○ 사야 함"은 할 일로, "이번 분기 목표 …"는 메모로 받음 */
export const RETIRED = new Set(['buy', 'okr']);
export function retire(kind, data) {
  const d = data || {};
  if (kind === 'buy') {
    const t = String(d.title || '').trim();
    return { kind: 'task', data: { title: !t ? '살 것' : /(사기|사야|구매|주문|장보기)/.test(t) ? t : t + ' 사기', due: d.need || d.due || '', priority: 'normal', project: d.project || '', memo: [d.url, Number(d.price) ? Number(d.price).toLocaleString() + '원' : '', Number(d.qty) > 1 ? d.qty + '개' : '', d.memo].filter(Boolean).join(' · ') } };
  }
  if (kind === 'okr') return { kind: 'note', data: { title: d.title ? '목표: ' + d.title : '목표', body: [d.quarter, d.owner ? '책임 ' + d.owner : ''].filter(Boolean).join(' · '), project: d.project || '' } };
  return { kind, data };
}

// ── 확인 대기함 ──
// AI(두뇌)가 만든 결과는 전부 여기 먼저. 하진이 승인해야 실제 컬렉션에 들어감.
export async function draft(kind, data, { source = '', sourceRef = '', confidence = 0.7, origin = 'chat', alts = [] } = {}) {
  ({ kind, data } = retire(kind, data));
  import('./uselog.js').then(U => U.bump('d:' + kind)).catch(() => { });
  /* 일정·할 일은 누가 볼지(팀 일정·개인 일정·나만 보기)를 지금 정해 카드에 그대로 보여 줌: "알아서"로 두지 않음 */
  if ((kind === 'event' || kind === 'task') && data && !data.scope) { try { data = { ...data, scope: await (await import('./auto.js')).scopeFor(data) }; } catch { } }
  if (data && Array.isArray(data.tags)) data = { ...data, tags: [...new Set(data.tags.flatMap(x => brain.spacing(String(x)).split(' ')).filter(x => x.length >= 2))].slice(0, 6) };   /* #추가개선 → #추가 #개선 */
  alts = [...new Set((alts || []).filter(a => a && a !== kind && !RETIRED.has(a) && KINDS[a] && (KINDS[a].col || a === 'feedback')))].slice(0, 3);   /* 다르게 읽을 수 있는 종류 (AI가 권함) */
  return db.put('drafts', { kind, data, source, sourceRef, confidence, origin, status: 'pending', ...(alts.length ? { alts } : {}) });
}
export async function drafts() {
  return (await db.list('drafts')).filter(d => d.status === 'pending').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function approve(d, edited) {
  const data = edited || d.data;
  let k = KINDS[d.kind];
  let saved = null;
  if (k && k.col) {
    let payload = Object.fromEntries(Object.entries(data).filter(([key]) => !key.startsWith('_'))); // 되묻기용 임시 표시는 저장하지 않음
    if (payload.who && (d.kind === 'task' || d.kind === 'event')) payload.who = await canonWho(payload.who);
    // 날짜를 아직 모르는 일정은 캘린더에 둘 자리가 없으니, 잊지 않게 할 일로 둠
    if (d.kind === 'event' && !payload.date) { k = KINDS.task; payload = { title: payload.title, due: '', who: payload.who || '', priority: 'normal', project: payload.project || '', scope: payload.scope || '', memo: ['날짜가 아직 안 정해진 일정', payload.place, payload.memo].filter(Boolean).join(' · '), done: false }; }
    if (data._allday) payload.allDay = true;
    if (d.kind === 'idea') payload.type = 'idea';
    if (d.kind === 'note') payload.type = payload.type || 'note';
    if (d.kind === 'task') payload.done = false;
    if (d.kind === 'act') { delete payload.posters; delete payload.read; payload.stages = payload.stages || []; payload.status = payload.status || 'want'; if (payload.team === undefined) payload.team = (await db.get('team-main')) ? 'team-main' : ''; if (!payload.by) payload.by = await db.kvGet('name', ''); }   /* 대외활동은 팀이 같이 봄 */
    if (d.sourceRef) payload.sourceRef = d.sourceRef;
    // 같은 임시 항목을 두 기기에서 각각 확정해도 기록이 둘 생기지 않게, 만든 기록의 이름표를 임시 항목에서 따옴
    if (d.id && !payload.id && d.kind !== 'vendor') { payload.id = 'ok' + d.id; payload.deleted = false; const old = await db.get(payload.id); if (old && old.deleted) await db.purge(old.id); /* 되돌렸다가 다시 확정: 예전 내용이 섞이지 않게 새로 */ }
    if (d.kind === 'vendor') saved = await saveVendor(payload);
    else saved = await db.put(k.col, await teamify(k === KINDS.task ? 'task' : d.kind, ['expense', 'income'].includes(d.kind) && payload.team === undefined ? { ...payload, team: 'auto' } : payload));
    if (saved && k === KINDS.event && saved.who) newPeople(saved.who).then(ns => { if (ns.length) globalThis.dispatchEvent?.(new CustomEvent('hajin:newpeople', { detail: { names: ns, team: saved.scope === 'work' || !!saved.team } })); }).catch(() => {});
  } else if (d.kind === 'feedback') {   /* 앱 개선 요청: 불편 접수로 */
    const G = await import('./gripe.js'); const t = String(data.title || '').trim(), b = String(data.body || '').trim();
    saved = await G.file({ text: (t && b && !b.includes(t) ? `${t} — ${b}` : b || t || d.source), kind: 'write', route: d.origin === 'quick' ? '오늘 화면 빠른 입력' : '소머AI' });
  } else if (d.kind === 'summary' && d.sourceRef) {
    // 회의·메모 요약 승인 → 원본에 확정 요약으로 붙임
    await db.patch(d.sourceRef, { summary: data, summaryConfirmed: true });
  }
  if (edited) { brain.learn(d.kind, d.source || '', edited); await saveLearned(); }
  await db.patch(d.id, { status: 'approved', approvedAt: db.now(), resultId: saved?.id || null });
  return saved;
}
// 업체는 같은 이름이 있으면 새로 만들지 않고 합침: 빈 칸만 채우고, 같은 품목은 새 가격으로 바꿈
export async function saveVendor(v) {
  const key = s => String(s || '').replace(/\s+/g, '').toLowerCase();
  const team = (await db.get('team-main')) ? 'team-main' : '';
  const ex = (await db.list('vendors')).find(x => key(x.name) && key(x.name) === key(v.name));
  if (!ex) return db.put('vendors', { ...v, name: (v.name || '이름 없는 업체').trim(), cat: v.cat || '기타', prices: v.prices || [], team });
  const prices = [...(ex.prices || [])]; for (const p of v.prices || []) { const i = prices.findIndex(q => key(q.item) === key(p.item)); if (i >= 0) prices[i] = { ...prices[i], ...p, note: p.note || prices[i].note || '', was: prices[i].price !== p.price ? prices[i].price : prices[i].was }; else prices.push(p); }
  return db.patch(ex.id, { phone: v.phone || ex.phone || '', link: v.link || ex.link || '', kakao: v.kakao || ex.kakao || '', cat: ex.cat && ex.cat !== '기타' ? ex.cat : v.cat || ex.cat || '기타', memo: [ex.memo, v.memo].filter((x, i, a) => x && a.indexOf(x) === i).join(' / ').slice(0, 200), prices });
}
export async function reject(d) { await db.patch(d.id, { status: 'rejected' });
  /* 자가 점검: 말로 만든 것을 만들자마자(3분 안) 버리면 잘못 읽었을 가능성이 커서 적어 둠 */
  try { (await import('./uselog.js')).bump('no:' + d.kind); if (d.source && /^(chat|voice)$/.test(d.origin || '') && Date.now() - new Date(d.createdAt) < 3 * 6e4) (await import('./selfcheck.js')).note({ what: '만들자마자 버려짐', text: d.source, detail: `${KINDS[d.kind]?.label || d.kind}로 읽음`, route: '소머AI' }); } catch { } }
// 확정한 것을 다시 임시로: 저장된 기록은 지우고 대기함으로 돌려보냄
export async function unapprove(d) { if (d.resultId) { const rec = await db.get(d.resultId); if (rec && !rec.deleted) await db.remove(rec.id); } return db.patch(d.id, { status: 'pending', resultId: null }); }
export async function changeKind(d, kind) {
  try { (await import('./uselog.js')).bump('kf'); if (d.source && d.kind !== kind) (await import('./selfcheck.js')).note({ what: '종류를 잘못 골랐음', text: d.source, detail: `${KINDS[d.kind]?.label || d.kind} → ${KINDS[kind]?.label || kind}`, route: '소머AI' }); } catch { }
  brain.learnKind(d.source || d.data.title || '', kind); await saveLearned();
  if (d.source && d.kind !== kind) { const fx = (await db.kvGet('brain:fixes', [])) || []; await db.kvSet('brain:fixes', [...fx.filter(f => f.t !== d.source.slice(0, 80)), { t: d.source.slice(0, 80), from: d.kind, to: kind }].slice(-20)); }   /* AI가 다음에 읽을 때 예로 씀 */
  if (kind === 'feedback') { const src = String(d.source || d.data.title || d.data.body || '').trim(); return db.patch(d.id, { kind, data: { title: src.slice(0, 60), body: src } }); }
  const re = brain.interpret(`${KINDS[kind]?.label || kind}: ${d.source || d.data.title}`)[0];
  if (re?.data?.title) re.data.title = String(re.data.title).replace(/^\s*(일정|약속|할\s*일|투두|메모|아이디어|지출|연락처)\s*[:：]\s*/, '');
  return db.patch(d.id, { kind, data: re?.data || d.data });
}
// 예전 버전이 "만들어야 해"를 "만들어기"로 읽어 저장한 제목을 한 번만 바로잡음 (원래 문장에 "…어야/아야"가 있을 때만)
export async function repairTitles() {
  if (await db.kvGet('fix:eogi', false)) return 0; let n = 0;
  for (const d of await db.list('drafts')) { const t = (d.data && d.data.title) || ''; const m = d.kind === 'task' && t.match(/^(.*[가-힣])([어아])기$/); if (!m) continue;
    if (!String(d.source || '').includes(m[1].slice(-1) + m[2] + '야')) continue; const fixed = m[1] + '기';
    await db.patch(d.id, { data: { ...d.data, title: fixed } }); n++;
    if (d.resultId) { const rec = await db.get(d.resultId); if (rec && rec.title === t) await db.patch(rec.id, { title: fixed }); } }
  await db.kvSet('fix:eogi', true); return n;
}
export async function saveLearned() { await db.kvSet('brain:learned', brain.getLearned()); }
export async function loadLearned() { brain.setLearned(await db.kvGet('brain:learned', null)); }

// 바로 저장 (하진이 직접 입력한 건 확정)
export async function commit(kind, data) {
  const k = KINDS[kind];
  const payload = { ...data };
  if (kind === 'idea') payload.type = 'idea';
  if (kind === 'task' && payload.done === undefined) payload.done = false;
  return db.put(k.col, await teamify(kind, payload));
}

// 자주 쓰는 조회
export async function projects() {
  const ps = await db.list('projects');
  return ps.map(p => p.name).filter(Boolean);
}
// 프로젝트 이름을 바꾸면 그 이름으로 묶어 둔 할 일·일정·문서·임시 항목도 같이 따라감 (안 그러면 프로젝트에서 빠진 것처럼 보임)
export async function renameProject(id, to) {
  const p = await db.get(id); to = String(to || '').trim().slice(0, 40); if (!p || p.col !== 'projects' || !to || p.name === to) return { n: 0, old: p ? p.name : '', guests: [] };
  const old = p.name; let n = 0;
  await (await import('./admin.js')).whileRenaming(async () => {
    for (const it of await db.allItems()) { if (it.deleted || it.id === id || it.col === '_kv') continue;
      if (it.col === 'drafts') { if (it.data && it.data.project === old) { await db.patch(it.id, { data: { ...it.data, project: to } }); n++; } }
      else if (it.project === old) { await db.patch(it.id, { project: to }); n++; } }
  });
  await db.patch(id, { name: to });
  const cur = await db.kvGet('chat:project', null); if (cur && cur.name === old) await db.kvSet('chat:project', { ...cur, name: to });
  let guests = []; try { guests = await (await import('./sync.js')).renameGuestProject(old, to); } catch { }
  return { n, old, guests };
}
export async function eventsOn(date, { all = false } = {}) {
  const own = all ? () => true : await ownFilter();   /* 남의 개인 일정은 내 하루에 넣지 않음 */
  const evs = (await db.list('events')).filter(own);
  return evs.filter(e => occursOn(e, date)).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
}
// 그 날에 이 일정이 있는지 (한 번만 뺀 날은 제외)
export function occursOn(e, date) { return !(e.skip || []).includes(date) && (e.date === date || repeatsOn(e, date)); }
export function repeatsOn(e, date) {
  if (e.endDate && date > e.date && date <= e.endDate) return true; // 여러 날 이어지는 일정
  if (!e.repeat || date < e.date) return false;
  if (e.until && date > e.until) return false;
  if ((e.skip || []).includes(date)) return false;
  const a = new Date(e.date + 'T00:00'), b = new Date(date + 'T00:00');
  if (e.repeat === 'biweekly') return a.getDay() === b.getDay() && Math.round((b - a) / 864e5) % 14 === 0;
  if (e.repeat === 'daily') return true;
  if (e.repeat === 'weekly') return a.getDay() === b.getDay();
  if (e.repeat === 'monthly') return a.getDate() === b.getDate();
  if (e.repeat === 'weekdays') return b.getDay() > 0 && b.getDay() < 6;
  return false;
}
export async function openTasks() { const mine = await mineFilter(); return (await db.list('tasks')).filter(t => !t.done && mine(t)); }

// ── 팀 ──
// 팀 공간에서 받은 할 일 중 내 것(담당 없음·나)만 내 목록에. 나머지는 할 일 → 팀 보기에서.
const given = n => (n || '').replace(/\s/g, '').replace(/(님|씨)$/, '');
/* 관리자가 멤버 이름을 고치면 그 이름으로 적힌 담당·올린 사람·참석자도 같이 옮김. 안 그러면 그 사람의 "내 할 일"에서 빠지고, 자기가 올린 것도 못 고치게 됨 */
export async function renameMember(old, to) {
  old = given(old); to = given(to); if (!old || !to || old === to) return 0;
  const short = n => (n.length === 3 ? n.slice(1) : n), so = short(old), sn = short(to); let n = 0;
  const swap = v => { v = String(v || '').trim(); return v === old ? to : v === so && so !== old ? sn : null; };
  for (const it of await db.allItems()) {
    if (it.deleted || ['_kv', 'audit', 'dms', 'drafts', 'rmsgs'].includes(it.col)) continue;
    const patch = {};
    for (const k of ['who', 'by']) { const v = typeof it[k] === 'string' ? swap(it[k]) : null; if (v) patch[k] = v; }
    if (typeof it.attendees === 'string' && it.attendees) { const parts = it.attendees.split(/\s*,\s*/), nx = parts.map(x => swap(x) || x); if (nx.join() !== parts.join()) patch.attendees = nx.join(', '); }
    if (Object.keys(patch).length) { try { await db.patch(it.id, patch); n++; } catch { } }
  }
  return n;
}
export const sameName = (a, b) => { a = given(a); b = given(b); if (!a || !b) return false; return a === b || (a.length === 3 && a.slice(1) === b) || (b.length === 3 && b.slice(1) === a); };
/* 담당 이름을 한 사람으로 모음: "민서"와 "최민서"는 명단의 "최민서" 한 줄로 (색·사진도 명단 것을 따라감) */
export async function nameCanon() {
  const roster = (await db.kvGet('sync:roster', [])).map(r => r.name).filter(Boolean); const m = await db.kvGet('me:member', null); if (m?.name && !roster.includes(m.name)) roster.push(m.name);
  return w => { const g = given(w); if (!g) return ''; return roster.find(n => n === g) || roster.find(n => sameName(n, g)) || String(w).trim(); };   /* 팀 밖 사람은 적은 그대로 */
}
export async function myNames() {
  const m = await db.kvGet('me:member', null);
  return [await db.kvGet('name', '하진'), m?.name, '나'].filter(Boolean);
}
export async function mineFilter() {
  const names = await myNames(); const own = await ownFilter();
  return t => own(t) && (!t.team || !t.who || names.some(n => sameName(n, t.who)));
}
// 팀원의 개인 일정·할 일도 같이 보지만(11/29), "내 것"으로 세지는 않음: 내가 만들었거나 내 이름이 적힌 것만 통과. 팀 일정은 모두 통과
export async function ownFilter() {
  const names = (await myNames()).filter(n => n && n !== '나');
  return x => { if (!SC.isOwn(SC.of(x)) || !x.team || !x.by || names.some(n => sameName(n, x.by))) return true; const ppl = [x.who, x.attendees, x.assignee].filter(Boolean).join(' '); return names.some(n => n.length >= 2 && (ppl.includes(n) || (n.length >= 3 && ppl.includes(n.slice(1))))); };
}
// 이 기기가 아는 사람 이름: 연락처, 팀원, 할 일의 담당. 동기화 전에도 "민서 할 일"을 알아듣게
export async function peopleNames() {
  const mine = await myNames(); { const m = await db.kvGet('me:member', null); brain.setMe(m?.name || mine[0] || ''); } const set = new Set(); const add = n => { n = String(n || '').trim().replace(/(님|씨)$/, ''); if (n.length >= 2 && n.length <= 10 && !mine.some(x => sameName(x, n))) set.add(n); };
  (await db.list('contacts')).filter(c => !(c.src === 'import' && c.team !== 'team-main')).forEach(c => add(c.name)); (await teammateNames()).forEach(add);   /* 폰에서 가져온 개인 연락처 이름은 말 읽기·AI 쪽으로 넘기지 않음 (인맥에 올린 사람만) */
  for (const t of await db.list('tasks')) if (t.who && /^[가-힣]{2,4}$/.test(t.who)) add(t.who);
  const all = [...set]; return all.filter(n => !(n.length === 2 && all.some(f => /^[가-힣]{3}$/.test(f) && f.slice(1) === n))); // "민서"는 "최민서"가 있으면 뺌
}
// 담당·같이 하는 사람을 저장할 때 아는 이름으로 맞춤 (민서 → 최민서). 딱 한 명과 맞을 때만
// 팀원·인맥·연락처·나 어디에도 없는 이름 (저장 뒤 "인맥에 추가할까요?"를 물어봄)
export async function newPeople(who) {
  const mine = await myNames(); const meM = await db.kvGet('me:member', null);
  const names = [...(await db.kvGet('sync:roster', [])).map(r => r && r.name), ...(await db.list('contacts')).filter(c => !c.deleted).map(c => c.name), ...mine, meM?.name].filter(Boolean);
  return String(who || '').split(/\s*,\s*/).map(x => x.trim()).filter(n => n && /^[가-힣A-Za-z]{2,10}$/.test(n) && !names.includes(n));
}
export async function canonWho(who) {
  const w = String(who || '').trim(); if (!w) return who;
  const meM = await db.kvGet('me:member', null), me = meM?.name || await db.kvGet('name', '');
  const names = [...new Set([...(await db.kvGet('sync:roster', [])).filter(r => r && !r.room).map(r => r.name), ...(await teammateNames()), ...(await db.list('contacts')).filter(c => !c.deleted).map(c => c.name)].filter(Boolean))];
  return brain.namesIn(w, names, me).join(', ');   /* "하진 민서"·"하진민서" → 김하진, 최민서 (12/06) */
}
export async function teammateNames() {
  const sp = await db.kvGet('sync:spaces', []);
  const mine = await myNames();
  const roster = (await db.kvGet('sync:roster', [])).map(m => m.name);
  return [...new Set([...sp.flatMap(s => s.members.map(m => m.name)), ...roster])].filter(n => !mine.some(x => sameName(x, n)));
}
// 팀원에게 맡긴 할 일은 자동으로 팀에 공유 (로그인해서 기본 팀이 있을 때)
async function teamify(kind, payload) {
  if (!(await db.get('team-main'))) return payload;
  if (kind === 'task' && payload.who && !payload.team && (await teammateNames()).some(n => sameName(n, payload.who))) payload.team = 'team-main';
  if (payload.team && !payload.by) payload.by = await db.kvGet('name', '하진');
  return payload;
}

// 연락 주기 지난 사람: 12/05 하진이 연락 주기를 없앰. 예전 기록에 값이 남아 있어도 알리지 않음(부르는 곳이 그대로 돌게 빈 목록)
export async function peopleToReach() {
  return [];
  const cs = await db.list('contacts');
  const today = new Date();
  return cs.filter(c => c.cadence && c.cadence > 0).map(c => {
    const last = c.lastContact ? new Date(c.lastContact) : new Date(c.createdAt);
    const days = Math.floor((today - last) / 864e5);
    return { ...c, overdue: days - c.cadence };
  }).filter(c => c.overdue >= 0).sort((a, b) => b.overdue - a.overdue);
}
export async function upcomingBirthdays(days = 14) {
  const cs = await db.list('contacts');
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return cs.filter(c => c.birthday).map(c => {
    const [, m, d] = c.birthday.split('-').map(Number);
    let n = new Date(t.getFullYear(), m - 1, d);
    if (n < t) n.setFullYear(n.getFullYear() + 1);
    return { ...c, inDays: Math.round((n - t) / 864e5) };
  }).filter(c => c.inDays <= days).sort((a, b) => a.inDays - b.inDays);
}

// 전체 검색용 문서
export async function corpus() {
  const out = [];
  const add = (col, route, f) => db.list(col).then(xs => xs.forEach(x => out.push({ id: x.id, col, route, title: f(x).title, text: f(x).text, item: x })));
  await Promise.all([
    add('notes', 'plan', x => ({ title: x.title, text: `${x.title} ${x.body || ''} ${(x.tags || []).join(' ')}` })),
    add('refs', 'plan', x => ({ title: x.title, text: `${x.title} ${x.memo || ''} ${(x.tags || []).join(' ')}` })),
    add('meetings', 'meetings', x => ({ title: x.title, text: `${x.title} ${x.transcript || ''} ${x.notes || ''}` })),
    add('tasks', 'tasks', x => ({ title: x.title, text: `${x.title} ${x.memo || ''} ${x.project || ''}` })),
    add('events', 'calendar', x => ({ title: x.title, text: `${x.title} ${x.place || ''} ${x.memo || ''}` })),
    add('contacts', 'people', x => ({ title: x.name, text: `${x.name} ${x.org || ''} ${x.role || ''} ${x.memo || ''} ${(x.tags || []).join(' ')}` })),
    add('expenses', 'money', x => ({ title: x.title, text: `${x.title} ${x.category} ${x.project || ''}` })),
    add('incomes', 'money', x => ({ title: x.title, text: `${x.title} ${x.from || ''} ${x.project || ''}` })),
    add('sns', 'studio', x => ({ title: x.title, text: `${x.title} ${x.caption || ''}` })),
  ]);
  return out;
}

// 빈 시간 찾기 (Motion·Reclaim 방식: 할 일을 빈 시간에 배치)
export async function freeSlots(date, { from = '09:00', to = '22:00', minMins = 30 } = {}) {
  const evs = (await eventsOn(date)).filter(e => e.start);
  const toM = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const busy = evs.map(e => [toM(e.start), toM(e.end || addMins(e.start, 60))]).sort((a, b) => a[0] - b[0]);
  const slots = []; let cur = toM(from);
  const nowM = new Date().getHours() * 60 + new Date().getMinutes();
  if (date === ymdLocal(new Date())) cur = Math.max(cur, Math.ceil(nowM / 15) * 15);
  for (const [s, e] of busy) { if (s - cur >= minMins) slots.push([cur, s]); cur = Math.max(cur, e); }
  if (toM(to) - cur >= minMins) slots.push([cur, toM(to)]);
  const f = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return slots.map(([a, b]) => ({ start: f(a), end: f(b), mins: b - a }));
}
export function addMins(t, n) { const [h, m] = t.split(':').map(Number); const x = Math.min(23 * 60 + 59, h * 60 + m + n); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; }
const ymdLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// 오류 기록 (자가 점검용)
export async function logError(err, where = '') {
  try {
    const list = await db.kvGet('errors', []);
    list.unshift({ at: db.now(), where, msg: String(err?.message || err), stack: String(err?.stack || '').slice(0, 800) });
    await db.kvSet('errors', list.slice(0, 100));
    (await import('./uselog.js')).bump('e:' + (where || '기타'));
  } catch { }
}

// 동시 작업: 고치는 창을 연 뒤 다른 사람(다른 기기)이 먼저 고쳤으면 알려 줌. 현업 도구들처럼 "마지막에 저장한 사람 기준 + 고친 기록 남김"
export async function changedSince(opened) {
  if (!opened?.id) return null; const cur = await db.get(opened.id);
  if (!cur || cur.updatedAt === opened.updatedAt) return null;
  const diff = Object.keys(cur).filter(k => !['updatedAt', 'dirty', 'rev', 'auto'].includes(k) && JSON.stringify(cur[k]) !== JSON.stringify(opened[k]));
  return diff.length ? { cur, diff } : null;
}
// 인수인계: 담당은 늘 한 사람. 넘길 때 한 줄 메모를 남기고, 누가 누구에게 넘겼는지 기록이 쌓임
export async function handoff(task, to, note = '') {
  const from = task.who || (await db.kvGet('name', '')) || '나';
  const log = [...(task.handoffs || []), { from, to, note, at: new Date().toISOString() }];
  const t = await db.put('tasks', { ...task, who: to, handoffs: log });
  try { const sync = await import('./sync.js'); const r = (await db.kvGet('sync:roster', [])).find(m => m.name === to); if (r?.id && await sync.me()) await sync.dmSend(r.id, `[인수인계] “${task.title}”을 넘겨받았어요.${note ? ' 메모: ' + note : ''}${task.due ? ' (마감 ' + task.due.slice(5).replace('-', '/') + ')' : ''}`); } catch { }
  return t;
}

// 프로젝트별 한눈에: 할 일 진행, 다음 마감, 다음 일정, 받은 돈·받을 돈·쓴 돈, 담당별 남은 일
export async function projectStats() {
  const pad = n => String(n).padStart(2, '0'); const d0 = new Date(); const today = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}`;
  const [ps, tasks, events, exps, incs] = await Promise.all(['projects', 'tasks', 'events', 'expenses', 'incomes'].map(c => db.list(c)));
  const sum = a => a.reduce((x, y) => x + (Number(y.amount) || 0), 0);
  return ps.filter(p => p.name).map(p => {
    const t = tasks.filter(x => x.project === p.name), left = t.filter(x => !x.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
    const ev = events.filter(x => x.project === p.name && (x.endDate || x.date || '') >= today).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const inc = incs.filter(x => x.project === p.name), ex = exps.filter(x => x.project === p.name);
    const who = {}; for (const x of left) { const k = x.who || '나'; who[k] = (who[k] || 0) + 1; }
    const got = sum(inc.filter(x => x.status === 'got')), due = sum(inc.filter(x => x.status !== 'got')), out = sum(ex);
    return { ...p, all: t.length, done: t.length - left.length, left: left.length, late: left.filter(x => x.due && x.due < today).length, next: left.find(x => x.due) || null, nextEv: ev[0] || null, got, due, out, money: inc.length + ex.length, who: Object.entries(who).sort((a, b) => b[1] - a[1]) };
  });
}

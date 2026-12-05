// 주간 업데이트: 한 주 동안 팀이 앱을 쓴 모습(횟수), 불편 접수, 소머AI가 스스로 찾은 것을 묶어 "다음에 고칠 것" 순서를 정리
// 관리자(하진)만 봄. 규칙으로만 만들어서 무료. build 는 넣어 준 자료만으로 도는 순수 함수라 자가 점검에서 시험함
import * as db from './db.js';
import { weekOf } from './uselog.js';

const addDays = (s, n) => { const d = new Date(s + 'T00:00'); d.setDate(d.getDate() + n); return db.dayOf(d); };
const inRange = (iso, from, to) => { const d = db.dayOf(iso); return d >= from && d < to; };
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
const sum = (logs, test) => logs.reduce((n, l) => n + Object.entries(l.c || {}).filter(([k]) => test(k)).reduce((a, [, v]) => a + v, 0), 0);
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

// 범위: 주간은 그 주 월요일부터 7일, 분기는 그 분기 첫날부터 석 달
export function rangeOf(kind = 'week', at = new Date()) {
  if (kind === 'quarter') { const q = Math.floor(at.getMonth() / 3); const from = db.dayOf(new Date(at.getFullYear(), q * 3, 1)), to = db.dayOf(new Date(at.getFullYear(), q * 3 + 3, 1)); return { kind, from, to, label: `${at.getFullYear()}년 ${q + 1}분기` }; }
  const from = weekOf(at), to = addDays(from, 7); const e = addDays(from, 6);
  return { kind: 'week', from, to, label: `${+from.slice(5, 7)}/${+from.slice(8)} ~ ${+e.slice(5, 7)}/${+e.slice(8)}` };
}

// 자료 → 보고서. src = { gripes, uselogs, feedback, audit, devreqs, screens: [{ id, title }] }
export function build(src, range) {
  const { from, to } = range; const titleOf = id => (src.screens.find(s => s.id === id) || {}).title || id;
  const gr = (src.gripes || []).filter(g => !g.deleted); const inWk = gr.filter(g => inRange(g.createdAt, from, to));
  const told = inWk.filter(g => g.kind !== 'self'), self = inWk.filter(g => g.kind === 'self');
  const open = gr.filter(g => g.status !== '반영됨' && g.status !== '접수 취소' && g.kind !== 'self');
  const fixed = gr.filter(g => g.status === '반영됨' && g.fixedAt && inRange(g.fixedAt, from, to));
  const logs = (src.uselogs || []).filter(l => !l.deleted && l.week >= weekOf(new Date(from + 'T00:00')) && l.week < to);
  const say = sum(logs, k => k === 'say'), miss = sum(logs, k => k === 'miss'), fix = sum(logs, k => k === 'fix'), kf = sum(logs, k => k === 'kf'), made = sum(logs, k => k.startsWith('d:')), no = sum(logs, k => k.startsWith('no:')), okN = sum(logs, k => k.startsWith('ok:')), grN = sum(logs, k => k === 'gr');
  const trouble = miss + fix + kf + grN;
  const ai = { say, made, ok: okN, no, miss, fix, kf, trouble, rate: say >= 5 ? Math.max(0, 100 - pct(trouble, say)) : null };   /* 말이 다섯 번도 안 되면 비율을 내지 않음 */
  /* 화면별 */
  const scr = {}; for (const l of logs) for (const [k, v] of Object.entries(l.c || {})) if (k.startsWith('s:')) scr[k.slice(2)] = (scr[k.slice(2)] || 0) + v;
  const top = Object.entries(scr).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => ({ id, title: titleOf(id), n }));
  /* 숨길 후보: 쓰는 모습을 3주 넘게 모았는데 그동안 아무도 안 연 화면 */
  const allLogs = (src.uselogs || []).filter(l => !l.deleted); const weeks = new Set(allLogs.map(l => l.week)); const used4 = new Set();
  const since = addDays(from, -21); for (const l of allLogs) if (l.week >= since) for (const k of Object.keys(l.c || {})) if (k.startsWith('s:')) used4.add(k.slice(2));
  const hide = weeks.size >= 3 ? src.screens.filter(s => !s.keep && !used4.has(s.id)).map(s => ({ id: s.id, title: s.title, why: '3주 넘게 아무도 열지 않았어요' })) : [];
  /* 사람별 */
  const by = {}; for (const l of logs) { const m = by[l.by] = by[l.by] || { name: l.by, say: 0, made: 0, scr: {}, dev: {}, hours: {} }; for (const [k, v] of Object.entries(l.c || {})) { if (k === 'say') m.say += v; else if (k.startsWith('d:')) m.made += v; else if (k.startsWith('s:')) m.scr[k.slice(2)] = (m.scr[k.slice(2)] || 0) + v; else if (k.startsWith('dv:')) m.dev[k.slice(3)] = (m.dev[k.slice(3)] || 0) + v; else if (k.startsWith('h:')) m.hours[k.slice(2)] = (m.hours[k.slice(2)] || 0) + v; } }
  const members = Object.values(by).map(m => ({ name: m.name, say: m.say, made: m.made, top: Object.entries(m.scr).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => titleOf(id)), dev: Object.entries(m.dev).sort((a, b) => b[1] - a[1]).map(([d]) => d), when: (() => { const hs = Object.entries(m.hours).sort((a, b) => b[1] - a[1])[0]; if (!hs) return ''; const hh = +hs[0]; return hh < 6 ? '새벽' : hh < 12 ? '오전' : hh < 18 ? '오후' : '저녁·밤'; })() })).sort((a, b) => (b.say + b.made) - (a.say + a.made));
  /* 오류 */
  const errs = {}; for (const l of logs) for (const [k, v] of Object.entries(l.c || {})) if (k.startsWith('e:')) errs[k.slice(2)] = (errs[k.slice(2)] || 0) + v;
  const fb = (src.feedback || []).filter(f => !f.deleted && inRange(f.createdAt, from, to)); const down = fb.filter(f => f.rating < 0);

  /* 고칠 것 순서: 사람이 말한 불편(화면별로 묶음) → 스스로 찾은 것(종류별로 묶음) → 오류 → 알아듣기 비율 */
  const todo = [];
  const groups = {}; for (const g of open) { const k = g.route || '기타'; (groups[k] = groups[k] || []).push(g); }
  for (const [route, xs] of Object.entries(groups)) { const people = [...new Set(xs.map(g => g.by))];
    todo.push({ key: 'g:' + route, title: `${route}: 불편 ${xs.length}건`, why: `${people.join(', ')} 님이 말했어요. “${cut(xs[0].text, 40)}”${xs.length > 1 ? ` 외 ${xs.length - 1}건` : ''}`, weight: 30 + xs.length * 10 + people.length * 5 + xs.filter(g => g.kind === 'refix').length * 5, ids: xs.map(g => g.id),
      text: `${route}에서 팀원이 불편을 접수했어요.\n` + xs.map(g => `- ${g.by}: ${g.text}${(g.more || []).length ? ' / ' + g.more.join(' / ') : ''}${g.said ? ` (그 전에 한 말: ${g.said})` : ''}${g.bot ? ` (소머AI 답: ${g.bot})` : ''}`).join('\n') }); }
  const sg = {}; for (const g of self.concat(gr.filter(g => g.kind === 'self' && g.status !== '반영됨' && !inRange(g.createdAt, from, to) && g.createdAt >= addDays(from, -14)))) { const k = g.what || g.text; (sg[k] = sg[k] || []).push(g); }
  for (const [what, xs] of Object.entries(sg)) { const n = xs.reduce((a, g) => a + (g.n || 1), 0); if (what === '답의 오타를 스스로 고침' && n < 2) continue;
    todo.push({ key: 's:' + what, title: `소머AI가 스스로 찾음: ${what} ${n}번`, why: xs.slice(0, 2).map(g => g.said ? `“${cut(g.said, 34)}”` : cut(g.text, 40)).join(', '), weight: 12 + Math.min(n, 12) * 3, ids: xs.map(g => g.id),
      text: `소머AI 자가 점검에 걸린 것: ${what} (${n}번)\n` + xs.slice(0, 12).map(g => `- 한 말: ${g.said || '(없음)'}${g.bot ? ` / 답: ${g.bot}` : ''} / ${g.text}`).join('\n') }); }
  for (const [where, n] of Object.entries(errs)) if (n >= 2) todo.push({ key: 'e:' + where, title: `오류: ${where}에서 ${n}번`, why: '앱이 처리하다 멈춘 횟수예요.', weight: 20 + n * 2, ids: [], text: `${where} 쪽에서 오류가 ${n}번 났어요. 자가 점검 화면의 오류 기록을 같이 봐 주세요.` });
  if (say >= 10 && ai.rate != null && ai.rate < 80) todo.push({ key: 'ai', title: `소머AI가 한 번에 알아들은 말 ${ai.rate}%`, why: `말 ${say}번 중 못 알아들음 ${miss}, 고쳐 말함 ${fix}, 종류 바꿈 ${kf}, 불편 ${grN}`, weight: 18 + (80 - ai.rate), ids: [], text: `이번 주 소머AI에게 한 말 ${say}번 중 한 번에 알아들은 것은 ${ai.rate}%예요. 못 알아들음 ${miss}, 고쳐 말함 ${fix}, 종류 바꿈 ${kf}. 불편 접수와 스스로 찾은 것의 예문으로 말 읽기를 보강해 주세요.` });
  if (down.length >= 2) todo.push({ key: 'fb', title: `AI 결과 아쉬워요 ${down.length}번`, why: down.slice(0, 2).map(f => f.text ? `“${cut(f.text, 30)}”` : '').filter(Boolean).join(', ') || '한마디 없이 눌렀어요.', weight: 14 + down.length * 2, ids: [], text: `AI 결과에 아쉬워요가 ${down.length}번 눌렸어요.\n` + down.map(f => `- ${f.kind}: ${f.text || '(한마디 없음)'}`).join('\n') });
  todo.sort((a, b) => b.weight - a.weight);

  const head = !logs.length && !inWk.length ? '아직 모인 것이 없어요. 팀이 쓰는 대로 여기에 쌓여요.'
    : [told.length ? `팀이 말한 불편 ${told.length}건` : '팀이 말한 불편은 없었어요', self.length ? `소머AI가 스스로 찾은 것 ${self.reduce((a, g) => a + (g.n || 1), 0)}번` : '', ai.rate != null ? `한 번에 알아들은 말 ${ai.rate}%` : '', todo.length ? `먼저 고칠 것은 “${todo[0].title}”` : '급히 고칠 것은 없어요'].filter(Boolean).join(', ') + '.';
  return { ...range, head, gripes: { told: told.length, self: self.length, open: open.length, fixed: fixed.length }, ai, top, hide, members, todo, weeksSeen: weeks.size, nLogs: logs.length };
}

export async function load(kind = 'week', at = new Date()) {
  const { MODULES } = await import('./app.js'); const KEEP = new Set(['today', 'assistant', 'inbox', 'calendar', 'tasks', 'settings', 'menu', 'admin', 'weekly', 'dev', 'health', 'look', 'site']);
  const src = { gripes: await db.list('gripes'), uselogs: await db.list('uselogs'), feedback: await db.list('feedback'), devreqs: await db.list('devreqs'), screens: MODULES.map(m => ({ id: m.id, title: m.title, keep: KEEP.has(m.id) || !!m.hidden || !!m.adminOnly })) };
  return build(src, rangeOf(kind, at));
}
export function asText(r) {
  return [`소머스튜디오 ${r.kind === 'quarter' ? '분기' : '주간'} 업데이트 (${r.label})`, r.head, '',
    '고칠 것 순서', ...(r.todo.length ? r.todo.map((t, i) => `${i + 1}. ${t.title}\n   ${t.why}\n   ${t.text.split('\n').join('\n   ')}`) : ['(없음)']), '',
    `소머AI: 말 ${r.ai.say}번, 만든 항목 ${r.ai.made}개(확정 ${r.ai.ok}, 버림 ${r.ai.no}), 못 알아들음 ${r.ai.miss}, 고쳐 말함 ${r.ai.fix}, 종류 바꿈 ${r.ai.kf}`,
    r.top.length ? '많이 쓴 화면: ' + r.top.map(t => `${t.title} ${t.n}`).join(', ') : '', r.hide.length ? '숨길 후보: ' + r.hide.map(x => x.title).join(', ') : '',
    ...r.members.map(m => `${m.name}: 말 ${m.say}번, 만든 것 ${m.made}개, 주로 ${m.top.join('·') || '없음'}${m.dev.length ? ', ' + m.dev.join('·') : ''}${m.when ? ', ' + m.when : ''}`)].filter(x => x !== '').join('\n');
}
// 토요일 아침 알림 (관리자만). 분기 첫 토요일에는 분기 정리도 같이 알림
export async function alarm(date, cfgAt = '09:00') {
  const A = await import('./admin.js'); const me = await A.who(); if (!me.admin) return null;
  const d = new Date(date + 'T00:00'); if (d.getDay() !== 6) return null;
  const r = await load('week', d); const t = new Date(`${date}T${cfgAt}:00`); const q = d.getDate() <= 7 && d.getMonth() % 3 === 0;
  return { id: `weekly|${date}`, kind: 'bell', at: t, until: new Date(+t + 12 * 36e5), title: q ? '주간 업데이트와 분기 정리가 나왔어요' : '이번 주 업데이트 방향이 정리됐어요', body: cut(r.head, 110), url: '#/dev/week' };
}

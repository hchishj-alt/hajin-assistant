// 지원사업 공고문을 AI(무료 Gemini, 이 기기의 키)로 읽어 지원 항목·자격의 근거를 뽑음 (12/08 하진 지시서 2단계)
// - '명시적 허용'·'명시적 불가'는 근거 문장이 실제 공고문에 그대로 있을 때만 남김(없으면 '확인 필요'·'조건부'로 낮춤). 지어낸 확정 금지.
// - 결과는 팀이 같이 쓰는 leadmarks 줄의 fit에 (공고 + 팀 조건) 열쇠와 함께 저장 → 같은 공고·같은 조건이면 다시 안 부름.
// - AI가 없거나 실패해도 목록은 규칙 점수로 그대로 보임.
import * as db from './db.js';
import * as G from './grantfit.js';
import { plain } from './grantinfo.js';

export const V = 1;
export const DAY_MAX = 12;   /* 한 기기가 하루에 저절로 읽는 공고 수(무료 한도 아끼기) */

export const keyOf = (it, prof) => G.hash(G.profKey(prof) + '|' + (it.orig && it.orig.u || it.link) + '|' + (it.due || (it.orig && it.orig.due) || '') + '|' + V);
export const markId = link => 'lm-' + [...String(link)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36);

export const clean = G.cleanAI;

const prompt = (it, prof, page) => {
  const p = G.norm(prof);
  return `너는 정부 지원사업 공고문을 읽고 근거를 뽑는 도우미야. 아래 [공고문]에 적힌 것만 근거로 써. 공고문에 없으면 지어내지 말고 "check"(확인 필요).
우리 팀: 분야 ${p.field || '(모름)'} / 프로젝트 ${p.project || '(모름)'} / 쓸 곳 ${p.uses || '(모름)'} / 필요한 지원 ${p.needs.join(', ') || '(모름)'}
JSON 하나로만 답해:
{"items":{"항목이름":{"st":"yes|cond|check|no","quote":"공고문에서 그대로 옮긴 근거 문장(20~120자)","where":"본문|첨부 이름|FAQ","why":"한 줄 설명"}},
 "rel":0~10 (우리 팀 분야·프로젝트에 실제로 도움 되는 정도, 낱말이 겹치는 것보다 지원 목적이 맞는지),
 "why":"우리 팀에 맞는(또는 안 맞는) 까닭 한 문장, 40자 안",
 "summary":"이 사업이 무엇을 누구에게 얼마나 주는지 2문장",
 "excluded":["지원하지 않는 비용·항목"], "duties":["자부담·교육 참여·결과 보고·정산 같은 의무"],
 "uses":["우리 팀이 이 지원을 쓸 수 있는 예(공고 범위 안에서만)"], "before":["신청 전에 꼭 확인할 것"],
 "docs":["근거가 되는 첨부파일·지침 이름(공고문에 이름이 나온 것만)"]}
항목이름은 ${G.NEEDS.join(', ')} 중 공고문에 관련 말이 있는 것만.
규칙: yes = 공고문이 그 비용을 지원한다고 분명히 씀. cond = 관련 항목은 있지만 승인·조건이 필요하거나 범위가 애매함. no = 공고문이 그 비용을 안 된다고 씀. 나머지는 check.
장비·기계·컴퓨터 구입비와 재료비(시제품 재료)는 다른 항목이야. 부품을 살 수 있다는 말만으로 재료비를 yes로 하지 마.
[공고 제목] ${(it.orig && it.orig.t) || it.title}
[공고문]
${page.slice(0, 9000)}`;
};

/* 공고 하나 읽기. force면 하루 한도와 상관없이(자세히 창에서 사람이 누른 것) */
export async function analyze(it, prof, { force = false } = {}) {
  const AI = await import('./ai.js');
  if (!(await AI.enabled())) throw new Error('AI 키가 없어요(설정 › 소머AI)');
  if (!force) { const d = await db.kvGet('grantai:day', {}), t = db.dayOf(new Date()); if (d.t === t && d.n >= DAY_MAX) throw new Error('오늘 저절로 읽는 수를 다 썼어요'); await db.kvSet('grantai:day', { t, n: d.t === t ? d.n + 1 : 1 }); }
  const url = (it.orig && it.orig.u) || it.link; let page = '';
  try { const r = await AI.readPage(url); page = `${r.title || ''}\n${r.text || ''}`; } catch { }
  if (page.replace(/\s/g, '').length < 200) page = `${(it.orig && it.orig.t) || it.title}\n${plain(it.desc)}\n${it.target ? '지원대상: ' + it.target : ''}\n${it.period ? '신청기간: ' + it.period : ''}`;
  const out = await AI.ask(prompt(it, prof, page), { json: true, ms: 30000, temp: 0.1 });
  const res = { ...clean(out, page), k: keyOf(it, prof), v: V, at: new Date().toISOString(), read: page.length > 400 ? 'page' : 'summary' };
  const id = markId(it.link); const cur = (await db.list('leadmarks')).find(m => m.link === it.link) || (await db.get(id)) || { id, link: it.link };
  await db.put('leadmarks', { ...cur, link: it.link, title: it.title, fit: res, team: cur.team || ((await db.get('team-main')) ? 'team-main' : '') });
  return res;
}

/* 목록을 열었을 때: 위쪽 추천 중 아직 안 읽은 것만 천천히(6초 간격) 몇 개. 끝나면 onDone */
let running = false;
export async function warm(rows, prof, onDone, n = 4) {
  if (running) return; const AI = await import('./ai.js'); if (!(await AI.enabled())) return;
  running = true; let did = 0;
  try {
    for (const x of rows) {
      if (did >= n) break;
      if (x.f && x.f.ai) continue; if (x.f && x.f.group > 2) continue;
      try { await analyze(x.it, prof); did++; } catch (e) { if (/다 썼|키가 없|사용량/.test(e.message || '')) break; }
      await new Promise(r => setTimeout(r, 6000));
    }
  } finally { running = false; if (did && onDone) onDone(did); }
}

// SNS 스튜디오 기획실의 계산 부분 (화면 없음, node 시험 가능: tests/snsplan.mjs)
// Claude 같은 AI가 릴스를 뜯어보고 정리해 준 "기획 묶음"(JSON 글)을 읽어서
// 스토리보드 · 프롬프터 대본 · 자막 · 효과음 · 편집 지시서로 바꿔요.
// 여기서는 AI를 부르지 않아요(부르는 곳은 modules/snsplan.js). 주소 고르기, AI에게 줄 말, 받은 답 읽기와 펼치기만 해요.
export const FORMAT = 'somer-sns-plan';
export const MAX = { cuts: 40, refs: 12, list: 12, text: 600, long: 4000 };

/* 편집실(js/video.js SFX)이 낼 수 있는 효과음 일곱 가지. 묶음에는 이 이름이나 한글 소리 말로 적음 */
export const SFX = { pop: '뿅', ding: '딩', whoosh: '휙', click: '딸깍', boom: '쿵', rise: '올라가는 소리', sparkle: '반짝' };
/* 낱말이 통째로 맞을 때만 (천둥의 '둥'을 쿵으로 읽지 않게). 모르는 소리는 비워 두고 적힌 말만 보여 줌 */
const SFX_WORD = { pop: ['뿅', '팝', '톡'], ding: ['딩', '띵', '딩동', '알림음'], whoosh: ['swish', '휙', '슉', '스윽'], click: ['딸깍', '클릭', '탁'], boom: ['쿵', '임팩트', 'impact'], rise: ['riser', '라이저', '상승음'], sparkle: ['반짝', '샤랄라', '반짝반짝'] };
export const sfxKind = s => { const ws = String(s || '').toLowerCase().split(/[\s,()·/]+/).filter(Boolean); for (const w of ws) { if (SFX[w]) return w; for (const k in SFX_WORD) if (SFX_WORD[k].includes(w)) return k; } return ''; };

const str = (v, n = MAX.text) => (v == null ? '' : String(v)).replace(/\r/g, '').trim().slice(0, n);
const num = (v, lo, hi, d = 0) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const arr = v => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
/* 링크는 https만 (보안 기준 4번). 그 밖의 주소는 버림 */
export const safeUrl = u => { const s = str(u, 500); try { const x = new URL(s); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

export function blankPlan() {
  return { format: FORMAT, v: 1, title: '새 기획안', topic: '', goal: '', hook: '', cta: '', refs: [], insights: [], limits: [], cuts: [{ sec: 3, shot: '', line: '', caption: '', sfx: '', note: '' }], caption: '', hashtags: '' };
}

/* 글에서 JSON 한 덩어리 꺼내기: ```json 울타리 안, 없으면 첫 { 부터 마지막 } 까지 */
export function extractJson(text) {
  const t = String(text || '');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : t;
  const a = body.indexOf('{'), b = body.lastIndexOf('}');
  return a >= 0 && b > a ? body.slice(a, b + 1) : '';
}

/* 붙여넣은 글 → 기획안. 틀리면 무엇이 틀렸는지 쉬운 말로 */
export function parsePlan(text) {
  const raw = extractJson(text);
  if (!raw) return { ok: false, error: '기획 묶음을 못 찾았어요. Claude가 준 답을 { 부터 } 까지 통째로 붙여넣어 주세요.' };
  let d; try { d = JSON.parse(raw); } catch { return { ok: false, error: '글이 중간에 잘렸거나 모양이 깨졌어요. Claude에게 "기획 묶음을 다시 통째로 줘"라고 해 주세요.' }; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, error: '기획 묶음 모양이 아니에요.' };
  const cuts = arr(d.cuts).slice(0, MAX.cuts).map(c => (c && typeof c === 'object' ? c : { line: c })).map(c => ({
    sec: num(c.sec ?? c.seconds ?? c.dur, 0.5, 120, 3), shot: str(c.shot ?? c.visual ?? c.screen), line: str(c.line ?? c.script ?? c.say), caption: str(c.caption ?? c.sub ?? c.text, 200), sfx: sfxKind(c.sfx), sfxNote: sfxKind(c.sfx) ? '' : str(c.sfx, 60), note: str(c.note ?? c.memo, 300),
  })).filter(c => c.shot || c.line || c.caption);
  if (!cuts.length) return { ok: false, error: '컷이 하나도 없어요. 묶음에 cuts(컷 목록)가 들어 있어야 해요.' };
  const plan = {
    format: FORMAT, v: 1,
    title: str(d.title, 80) || '이름 없는 기획안', topic: str(d.topic), goal: str(d.goal), hook: str(d.hook), cta: str(d.cta),
    refs: arr(d.refs).slice(0, MAX.refs).filter(r => r && typeof r === 'object').map(r => ({ title: str(r.title, 120), url: safeUrl(r.url), views: str(r.views, 30), pattern: str(r.pattern), why: str(r.why) })).filter(r => r.title || r.url || r.pattern || r.why),
    insights: arr(d.insights).slice(0, MAX.list).map(x => str(x, 300)).filter(Boolean),
    limits: arr(d.limits).slice(0, MAX.list).map(x => str(x, 300)).filter(Boolean),
    cuts, caption: str(d.caption, MAX.long), hashtags: str(Array.isArray(d.hashtags) ? d.hashtags.join(' ') : d.hashtags, 600),
  };
  return { ok: true, plan };
}

/* 컷마다 시작·끝 시각(초) */
export function timeline(plan) { let t = 0; return (plan.cuts || []).map((c, i) => { const start = +t.toFixed(2); t += Number(c.sec) || 0; return { ...c, n: i + 1, start, end: +t.toFixed(2) }; }); }
export const totalSec = plan => +(plan.cuts || []).reduce((s, c) => s + (Number(c.sec) || 0), 0).toFixed(2);
export const fmtSec = s => { s = Math.max(0, Number(s) || 0); const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + (Number.isInteger(r) ? r : r.toFixed(1)); };

/* 프롬프터 대본: 컷마다 [[컷 n]] 줄로 씬을 나눔 (프롬프리에딧과 같은 방식). 말이 없는 컷은 뺌 */
export function toPrompterBody(plan) {
  return timeline(plan).filter(c => c.line).map(c => `[[컷 ${c.n}${c.shot ? ' · ' + c.shot.replace(/[\[\]\n]/g, ' ').slice(0, 24) : ''}]]\n${c.line}`).join('\n\n');
}

/* 자막: 컷의 자막(없으면 대사)을 그 컷 시간 안에 글자 수만큼 나눠 놓음. 찍은 영상의 실제 말 빠르기와는 다를 수 있어 편집실에서 맞춰야 함 */
export function toSubs(plan) {
  const out = [];
  for (const c of timeline(plan)) {
    const lines = String(c.caption || c.line || '').split(/\n+|(?<=[.!?。])\s+/).map(s => s.trim()).filter(Boolean);
    const chars = lines.reduce((s, l) => s + l.length, 0); if (!chars) continue;
    let t = c.start; const span = c.end - c.start;
    for (const l of lines) { const d = span * l.length / chars; out.push({ start: +t.toFixed(2), end: +(t + d).toFixed(2), text: l }); t += d; }
  }
  return out;
}
export function toSfx(plan) { return timeline(plan).filter(c => c.sfx && SFX[c.sfx]).map(c => ({ t: c.start, kind: c.sfx, vol: .6 })); }
export function toSrt(subs) {
  const f = s => { const ms = Math.round(s * 1000); const p = (n, w = 2) => String(n).padStart(w, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms % 3600000 / 60000))}:${p(Math.floor(ms % 60000 / 1000))},${p(ms % 1000, 3)}`; };
  return subs.map((s, i) => `${i + 1}\n${f(s.start)} --> ${f(s.end)}\n${s.text}\n`).join('\n');
}

/* 편집 지시서: 캡컷 같은 편집 앱에서 보고 따라 하거나, 다른 AI에게 그대로 건네는 글 */
export function toBrief(plan) {
  const L = [`# ${plan.title} 편집 지시서`, '', `전체 길이: 약 ${fmtSec(totalSec(plan))} (${plan.cuts.length}컷)`];
  if (plan.topic) L.push(`주제: ${plan.topic}`);
  if (plan.hook) L.push(`첫 3초(훅): ${plan.hook}`);
  if (plan.cta) L.push(`마지막 행동 유도: ${plan.cta}`);
  L.push('', '## 컷 순서');
  for (const c of timeline(plan)) {
    L.push('', `### 컷 ${c.n}  ${fmtSec(c.start)} ~ ${fmtSec(c.end)} (${c.sec}초)`);
    if (c.shot) L.push(`- 화면: ${c.shot}`);
    if (c.line) L.push(`- 대사: ${c.line}`);
    if (c.caption) L.push(`- 자막: ${c.caption}`);
    if (c.sfx || c.sfxNote) L.push(`- 효과음: ${c.sfx ? SFX[c.sfx] + ' (컷 시작에)' : c.sfxNote}`);
    if (c.note) L.push(`- 메모: ${c.note}`);
  }
  if (plan.caption || plan.hashtags) L.push('', '## 올릴 때 글', plan.caption || '', plan.hashtags || '');
  if (plan.limits?.length) L.push('', '## 확인하지 못한 것', ...plan.limits.map(x => '- ' + x));
  return L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

/* ── 앱 안에서 바로 분석 (v1.109.0): 유튜브 링크는 AI가 직접 보고, 인스타·틱톡은 저장한 파일로 ── */
export const LIMIT = { links: 3, files: 3, bytes: 14 * 1024 * 1024 };   /* 파일은 합쳐서 14MB까지(글자로 바꾸면 20MB 요청 한도에 닿음) */
export function ytId(u) {
  let x; try { x = new URL(String(u || '').trim()); } catch { return ''; }
  if (x.protocol !== 'https:' && x.protocol !== 'http:') return '';
  const host = x.hostname.replace(/^(www|m|music)\./, ''); let id = '';
  if (host === 'youtu.be') id = x.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com') { const m = x.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/); id = m ? m[1] : x.pathname === '/watch' ? x.searchParams.get('v') || '' : ''; }
  return /^[\w-]{11}$/.test(id) ? id : '';
}
/* 붙여넣은 글에서 주소를 골라 종류별로 나눔. yt = AI가 바로 볼 수 있는 것, file = 파일로 넣어야 하는 것, bad = 못 쓰는 것 */
export function sortLinks(text) {
  const out = { yt: [], file: [], bad: [] }, seen = new Set();
  for (const raw of String(text || '').split(/\s+/).map(s => s.trim()).filter(Boolean)) {
    const id = ytId(raw);
    if (id) { if (!seen.has(id)) { seen.add(id); out.yt.push({ id, url: 'https://www.youtube.com/watch?v=' + id }); } continue; }
    let host = ''; try { host = new URL(raw).hostname.replace(/^www\./, ''); } catch { }
    if (/(^|\.)(instagram\.com|tiktok\.com|threads\.net|facebook\.com|fb\.watch)$/.test(host)) out.file.push(raw.slice(0, 200));
    else if (/^https?:\/\//i.test(raw)) out.bad.push(raw.slice(0, 200));
  }
  return out;
}
/* AI에게 주는 말. 영상은 이 글 뒤에 붙음 */
export function analyzeText(about = '', n = 1) {
  return `붙인 영상 ${n}개를 직접 보고(화면·말소리·자막·컷 길이), 그 구성을 참고해서 내 계정에 올릴 새 릴스 기획을 "기획 묶음" JSON 하나로만 답해 줘. 영상을 베끼지 말고 구성만 참고해.
${about ? '\n내 계정: ' + about + '\n' : '\n내 계정 설명이 없으니 참고 영상과 같은 분야로 잡아.\n'}
지킬 것
- 영상에서 직접 본 것만 근거로 써. 못 본 것, 추측, 확인 못 한 숫자는 limits 에 솔직히 적어. 영상을 열지 못했으면 그 사실을 limits 에 적어.
- 조회수·좋아요 수는 영상 화면에 보일 때만 적고, 아니면 views 를 비워.
- "이대로 하면 뜬다" 같은 보장은 쓰지 마.
- 효과음은 pop, ding, whoosh, click, boom, rise, sparkle 중에서만 골라. 어울리는 게 없으면 비워.
- 컷마다 sec(초)를 적고, 전체 길이는 참고 영상과 비슷하게. 컷은 30개 이하.
- 대사와 자막은 한국어 구어체로.
- refs 는 붙인 영상 순서대로 하나씩.

모양
{ "format": "${FORMAT}", "v": 1, "title": "", "topic": "", "goal": "", "hook": "", "cta": "",
  "refs": [{ "title": "", "views": "", "pattern": "훅 → 전개 → 끝", "why": "" }],
  "insights": [""], "limits": [""],
  "cuts": [{ "sec": 3, "shot": "화면에 보일 것", "line": "말할 대사", "caption": "화면 자막", "sfx": "pop", "note": "" }],
  "caption": "게시글 본문", "hashtags": "#태그" }`;
}
/* AI 답 → 기획안. 참고 영상 주소는 AI가 지어내지 않게 우리가 넣은 것으로 채움 */
export function fromAnalysis(text, sources = []) {
  const r = parsePlan(text); if (!r.ok) return { ok: false, error: 'AI 답을 읽지 못했어요. 한 번 더 눌러 주세요.' };
  const refs = sources.map((s, i) => ({ title: '', views: '', pattern: '', why: '', ...(r.plan.refs[i] || {}), url: safeUrl(s.url), ...(r.plan.refs[i]?.title ? {} : { title: s.name || `참고 영상 ${i + 1}` }) }));
  return { ok: true, plan: { ...r.plan, refs: refs.length ? refs : r.plan.refs.map(x => ({ ...x, url: '' })) } };
}

/* Claude에게 건넬 요청문. 답을 이 앱이 읽는 묶음 모양으로 받기 위한 것 */
export function requestText(about = '') {
  return `아래 릴스(링크나 파일)를 뜯어보고, 내 계정용 릴스 기획을 "기획 묶음" JSON 하나로만 답해 줘.
${about ? '\n내 계정: ' + about + '\n' : ''}
지킬 것
- 직접 본 것만 근거로 써. 못 본 것, 추측한 것, 확인 못 한 숫자는 limits 에 솔직히 적어.
- "이대로 하면 뜬다" 같은 보장은 하지 마.
- 효과음은 pop, ding, whoosh, click, boom, rise, sparkle 중에서만 골라. 없으면 비워.
- 컷마다 sec(초)를 적고, 전체 길이는 참고 영상과 비슷하게.
- JSON 말고 다른 글은 쓰지 마.

모양
{
  "format": "${FORMAT}", "v": 1,
  "title": "기획안 이름",
  "topic": "무슨 내용인지 한 줄",
  "goal": "이 영상으로 얻으려는 것",
  "hook": "첫 3초에 보여 줄 것·할 말",
  "cta": "마지막에 시킬 행동",
  "refs": [{ "title": "참고 영상", "url": "https://…", "views": "본 조회수(모르면 빈칸)", "pattern": "구성(훅 → 전개 → 끝)", "why": "잘된 이유로 보이는 점" }],
  "insights": ["참고 영상들에서 공통으로 본 점"],
  "limits": ["확인하지 못한 것"],
  "cuts": [{ "sec": 3, "shot": "화면에 보일 것", "line": "말할 대사", "caption": "화면 자막", "sfx": "pop", "note": "촬영·편집 메모" }],
  "caption": "게시글 본문",
  "hashtags": "#태그 #태그"
}`;
}

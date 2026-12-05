// 서버 함수 somer-api 부르기 (레퍼런스 사진 검색 · 예비 AI · 연결 상태). 키는 서버에만 있고 여기엔 없음.
import * as db from './db.js';
async function base() {
  const S = await import('./sync.js'); const c = await S.config();
  if (!c || !c.url || !c.key) return null;
  return { S, url: c.url.replace(/\/+$/, '') + '/functions/v1/somer-api', key: c.key };
}
let seen = null;
/* { on, pexels, unsplash, groq, onesignal } — 켜짐 10분·꺼짐 2분 기억. 함수를 아직 안 올렸으면 on:false */
export async function info(force = false) {
  if (!force && seen && Date.now() - seen.at < (seen.v.on ? 6e5 : 12e4)) return seen.v;
  const b = await base(); let v = { on: false, pexels: false, unsplash: false, groq: false, onesignal: false };
  if (b) {
    try { const r = await fetch(b.url, { headers: { apikey: b.key, Authorization: 'Bearer ' + b.key }, signal: AbortSignal.timeout(8000) }); if (r.ok) { const j = await r.json(); v = { on: !!j.on, pexels: !!j.pexels, unsplash: !!j.unsplash, groq: !!j.groq, onesignal: !!j.onesignal }; } }
    catch { v = { ...v, ...((await db.kvGet('api:info', null)) || {}) }; }
  }
  seen = { v, at: Date.now() }; db.kvSet('api:info', v).catch(() => { }); return v;
}
const WHY = { member: '멤버로 로그인해야 쓸 수 있어요', nokey: '아직 키가 안 들어 있어요', limit: '오늘 무료 한도를 다 썼어요', fail: '바깥 서비스가 답하지 않아요. 잠시 뒤 다시 해 주세요', off: '서버 연결이 아직 안 돼 있어요' };
async function post(body, ms = 20000) {
  const b = await base(); if (!b) throw Object.assign(new Error(WHY.off), { why: 'off' });
  const tok = await b.S.accessToken?.(); if (!tok) throw Object.assign(new Error(WHY.member), { why: 'member' });
  let r; try { r = await fetch(b.url, { method: 'POST', headers: { apikey: b.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) }); }
  catch { throw Object.assign(new Error(WHY.fail), { why: 'fail' }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const w = j.error && WHY[j.error] ? j.error : r.status === 404 ? 'off' : 'fail'; throw Object.assign(new Error(WHY[w]), { why: w }); }
  return j;
}
/* 사진·영상 찾기: { items:[{id,src,kind,thumb,full,w,h,alt,by,byUrl,page,video}], more } */
export const ref = (q, src = 'pexels', page = 1, kind = 'photo') => post({ op: 'ref', q, src, page, kind });
/* Unsplash 사진을 담을 때 알림(그 서비스 규칙) */
export const track = id => post({ op: 'track', id }).catch(() => null);
/* 예비 AI(Groq): 답 글 */
export async function ai(system, prompt, json = false) { const j = await post({ op: 'ai', system, prompt, json }, 45000); return j.text || ''; }

/* 앱 관리 › 연결 상태: 키가 필요한 바깥 서비스가 켜졌는지 한눈에 (키 값은 어디에도 안 보임) */
export async function adminCard() {
  const { h, ic } = await import('./ui.js');
  const [inf, stt, gem, feed] = await Promise.all([info(true), import('./stt.js').then(S => S.info(true)).catch(() => ({})), import('./ai.js').then(A => A.enabled()).catch(() => false),
    fetch(new URL('../data/feed.json', import.meta.url).href, { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({}))]);
  const st = (feed && feed.apiState) || {};
  const gh = s => s === 'ok' ? [true, '하루 3번 자동 수집 (6:40·12:40·18:40)'] : s === 'error' ? [false, '키는 있는데 받아 오지 못했어요 (키 확인)'] : [false, '키 넣는 곳: GitHub › Settings › Secrets › Actions'];
  const sb = k => '키 넣는 곳: Supabase › Edge Functions › Secrets › ' + k;
  const rows = [
    ['Gemini', '소머AI·요약·분류', gem, gem ? '앱 AI 키로' : '설정 › AI 연결에서 키 넣기'],
    ['Groq', 'Gemini 한도가 찼을 때 예비 AI', inf.groq, inf.groq ? 'Gemini가 막히면 알아서 넘어가요' : sb('GROQ_API_KEY')],
    ['Deepgram', '회의 받아쓰기', !!stt.dg, stt.dg ? '연결됨' : sb('DEEPGRAM_API_KEY')],
    ['Pexels', '레퍼런스 › 사진 찾기 (사진·영상)', inf.pexels, inf.pexels ? '연결됨' : '선택 · Pexels가 새 키 발급을 멈춰서 Unsplash만 써도 돼요'],
    ['Unsplash', '레퍼런스 › 사진 찾기', inf.unsplash, inf.unsplash ? '연결됨' : sb('UNSPLASH_ACCESS_KEY')],
    ['OneSignal', '알림 보내기 (준비 중)', inf.onesignal, inf.onesignal ? '키 들어 있음 · 앱 쪽 연결은 다음 버전' : sb('ONESIGNAL_REST_API_KEY')],
    ['기업마당', '지원사업 공고 자동 수집', ...gh(st.bizinfo).map((x, i) => i ? x.replace('Actions', 'Actions › BIZINFO_API_KEY') : x)],
    ['K-Startup', '창업 지원사업 공고 자동 수집', ...gh(st.kstartup).map((x, i) => i ? x.replace('Actions', 'Actions › DATA_GO_KR_KEY') : x)],
  ];
  const n = rows.filter(r => r[2]).length;
  return h('div.card.api-admin', h('div.card-h', h('h3', ic('link', 15), ' 연결 상태'), h('span.chip' + (n === rows.length ? '.ok' : ''), `${n} / ${rows.length} 켜짐`)),
    !inf.on ? h('p.faint.small', '서버 함수 somer-api를 아직 올리지 않았어요. 올리면 Pexels·Unsplash·Groq·OneSignal 상태가 여기 보여요.') : null,
    h('div.list', rows.map(r => h('div.li', h('div.grow', h('div.t.small', r[0], h('span.faint.tiny', ' · ' + r[1])), h('div.faint.tiny', r[3])), h('span.chip' + (r[2] ? '.ok' : ''), r[2] ? '켜짐' : '꺼짐')))),
    h('p.faint.tiny', { style: { marginTop: '8px' } }, '키 값은 서버 비밀에만 있고 앱·채팅에는 안 보여요. 모두 무료 한도 안에서만 써요.'));
}

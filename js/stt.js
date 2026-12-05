// 회의 녹음 받아쓰기 (v1.86.0 Deepgram, v1.87.0 이어 받기)
// 12/05 하진: 외부 기능을 API로 끌어와 앱 안에서 바로. 12/06 하진(결정 카드): "Deepgram 먼저, 끝나면 무료로"
// 순서: ① Deepgram(서버 함수 meet-stt, 말한 사람 나눔) → ② Gemini(앱의 무료 AI 키, 말한 사람 나눔, 4분씩) → ③ Cloudflare Whisper(서버 함수, 하루 무료 한도) → ④ 기기 안 Whisper
// 키는 서버 함수 비밀에만 있음(Deepgram·Cloudflare). Gemini는 원래 쓰던 팀 AI 키.
import * as db from './db.js';

const WHY = { member: '멤버로 로그인해야 받아쓰기를 쓸 수 있어요', big: '녹음 파일이 너무 커요 (2GB까지)', key: 'Deepgram 키가 맞지 않아요. 관리자에게 알려 주세요', credit: 'Deepgram 무료 크레딧을 다 썼어요. 관리자에게 알려 주세요', format: '이 파일 형식은 받아쓸 수 없어요', busy: 'Deepgram이 바빠요. 잠시 뒤 다시 해 주세요', off: '받아쓰기 서비스가 아직 연결되지 않았어요', limit: '오늘 무료 받아쓰기 한도를 다 썼어요', server: '받아쓰기 서버에 닿지 못했어요. 잠시 뒤 다시 해 주세요' };
export const NAMES = { dg: 'Deepgram', gem: 'Gemini', cf: 'Cloudflare', dev: '이 기기' };
async function base() {
  const S = await import('./sync.js'); const c = await S.config();
  if (!c || !c.url || !c.key) return null;
  return { S, url: c.url.replace(/\/+$/, '') + '/functions/v1/meet-stt', key: c.key };
}
let seen = null;
/* 서버 함수 상태 { on, dg, cf, left(Deepgram 남은 달러, 모르면 null) } (켜짐 10분·꺼짐 3분 기억) */
export async function info(force = false) {
  if (!force && seen && Date.now() - seen.at < (seen.v.on ? 6e5 : 18e4)) return seen.v;
  const b = await base(); let v = { on: false, dg: false, cf: false, left: null };
  if (b) {
    try { const tok = (await b.S.accessToken?.()) || b.key; const r = await fetch(b.url, { headers: { apikey: b.key, Authorization: 'Bearer ' + tok } }); const j = r.ok ? await r.json() : {};
      v = { on: !!j.on, dg: j.dg === undefined ? !!j.on : !!j.dg, cf: !!j.cf, left: typeof j.left === 'number' ? j.left : null }; }
    catch { v = { ...v, ...((await db.kvGet('stt:info', null)) || {}) }; }
  }
  seen = { v, at: Date.now() }; db.kvSet('stt:info', v).catch(() => { }); db.kvSet('stt:on', v.on).catch(() => { }); return v;
}
export const on = async (force = false) => (await info(force)).on;

async function post(blob, engine) {
  const b = await base(); if (!b) throw Object.assign(new Error(WHY.off), { stt: 'off' });
  const tok = await b.S.accessToken?.(); if (!tok) throw Object.assign(new Error(WHY.member), { stt: 'member' });
  let r; try { r = await fetch(b.url + (engine ? '?engine=' + engine : ''), { method: 'POST', headers: { apikey: b.key, Authorization: 'Bearer ' + tok, 'Content-Type': (blob.type || 'audio/webm').split(';')[0] }, body: blob }); }
  catch { throw Object.assign(new Error('인터넷 연결을 확인해 주세요'), { stt: 'net' }); }
  let j = null; try { j = await r.json(); } catch { }
  if (!r.ok) { const k = (j && j.error) || 'server'; throw Object.assign(new Error(WHY[k] || WHY.server), { stt: k }); }
  return j || {};
}
/* Deepgram 한 번에: { text: "사람1: …" 줄들, seconds, n: 말한 사람 수 } */
export async function transcribe(blob) {
  const j = await post(blob);
  return { text: lines(j.parts || [], j.text || ''), seconds: j.seconds || 0, n: new Set((j.parts || []).map(p => p.s)).size };
}

/* 이 기기에서 이번 달 엔진별로 받아쓴 초 */
const month = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
async function use(engine, sec) {
  const u = (await db.kvGet('stt:use', {})) || {}; const m = month();
  u[m] = u[m] || {}; u[m][engine] = (u[m][engine] || 0) + Math.max(0, Math.round(sec || 0));
  for (const k of Object.keys(u).sort().slice(0, -3)) delete u[k];
  await db.kvSet('stt:use', u);
  const d = await today(); d[engine] = (d[engine] || 0) + Math.max(0, Math.round(sec || 0)); await db.kvSet('stt:day', d);
}
export const usage = async () => ((await db.kvGet('stt:use', {})) || {})[month()] || {};
/* 오늘 쓴 양 (날이 바뀌면 0부터) */
const dayKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export async function today() { const d = (await db.kvGet('stt:day', null)) || {}; return d.date === dayKey() ? d : { date: dayKey() }; }
/* 12/06 하진 "무료만": Cloudflare는 유료 요금제 계정이면 무료 한도를 넘긴 만큼 돈이 나갈 수 있어, 한 기기에서 하루 60분까지만 보냄 */
export const CF_DAY = 3600;

/* AI가 쓴 줄 다듬기: "**사람 1:**" → "사람1:" */
export const tidy = t => String(t || '').replace(/^```\w*\s*|\s*```$/g, '').split('\n').map(l => l.trim().replace(/^\*{0,2}\s*사람\s*(\d+)\s*\*{0,2}\s*[:：]\s*\*{0,2}\s*/, '사람$1: ')).filter(Boolean).join('\n');
const DEAD = 6 * 3600e3;   /* Deepgram 크레딧·키 문제면 6시간 동안 건너뜀 (큰 파일을 헛되이 올리지 않게) */
const STEP_S = 240;        /* 무료 길은 4분씩 (Gemini 한 번에 보낼 수 있는 크기) */

/* 있는 길을 차례로: { text, engines: ['dg'|'gem'|'cf'|'dev'], fell: Deepgram을 못 쓴 까닭, cut: 받아쓴 초(한도로 멈췄을 때), seconds } */
export async function run(blob, { onProgress } = {}) {
  if (!blob || blob.size < 600) return { text: '', engines: [] };
  const inf = await info(); let fell = '';
  if (inf.dg && Date.now() - ((await db.kvGet('stt:dgdead', 0)) || 0) > DEAD) {
    try { const r = await transcribe(blob); await use('dg', r.seconds); await db.kvSet('stt:dgdead', 0); return { ...r, engines: ['dg'] }; }
    catch (e) { if (e.stt === 'member' || e.stt === 'net') throw e; if (e.stt === 'credit' || e.stt === 'key') await db.kvSet('stt:dgdead', Date.now()); fell = e.stt || 'server'; }
  } else if (inf.dg) fell = 'credit';
  const AI = await import('./ai.js'), ext = await import('./ext.js'), V = await import('./voice.js');
  let gem = await AI.enabled(), cf = !!inf.cf, dev = await ext.isReady('stt');
  if (!gem && !cf && !dev) { const e = new Error(fell && WHY[fell] ? WHY[fell] : '말을 글로 바꿀 방법이 이 기기에 아직 없어요'); e.code = 'no-engine'; e.stt = fell; throw e; }
  let pcm = null; try { pcm = await ext.decode(blob); } catch { }
  const n = pcm ? Math.max(1, Math.ceil(pcm.length / (16000 * STEP_S))) : 1;
  const out = [], used = new Set(); let prev = '', done = 0;
  for (let i = 0; i < n; i++) {
    onProgress && onProgress(i / n);
    const seg = pcm ? pcm.subarray(i * 16000 * STEP_S, (i + 1) * 16000 * STEP_S) : null;
    const secs = seg ? seg.length / 16000 : 0;
    let t = null;
    if (gem) {
      try { const data = seg ? V.wavB64(seg) : await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = no; fr.readAsDataURL(blob); });
        t = tidy(await AI.hear(data, seg ? 'audio/wav' : (blob.type || 'audio/webm').split(';')[0], { ms: 90000, prompt: AI.hearWhoPrompt(prev) })); used.add('gem'); await use('gem', secs); }
      catch { gem = false; }
    }
    if (t === null && cf && ((await today()).cf || 0) + secs > CF_DAY) cf = false;
    if (t === null && cf) {
      try { const j = await post(seg ? new Blob([V.wavBytes(seg)], { type: 'audio/wav' }) : blob, 'cf'); t = String(j.text || '').trim(); used.add('cf'); await use('cf', secs || j.seconds); }
      catch (e) { if (e.stt === 'member') throw e; cf = false; }
    }
    if (t === null && dev) {
      try { t = ((await ext.transcribe(blob, null, seg ? { start: i * STEP_S, end: (i + 1) * STEP_S } : undefined)).text || '').trim(); used.add('dev'); await use('dev', secs); }
      catch { dev = false; }
    }
    if (t === null) {   /* 모든 길이 막힘: 받은 데까지 돌려줌 */
      if (!out.length) { const e = new Error(WHY.limit + '. 내일 다시 해 주세요'); e.stt = 'limit'; throw e; }
      onProgress && onProgress(1); return { text: out.join('\n'), engines: [...used], fell, cut: done, seconds: pcm ? Math.round(pcm.length / 16000) : 0 };
    }
    done += secs;
    if (t) { out.push(t); prev = t.split('\n').slice(-3).join('\n'); }
  }
  onProgress && onProgress(1);
  return { text: out.join('\n'), engines: [...used], fell, seconds: pcm ? Math.round(pcm.length / 16000) : 0 };
}
/* 받아쓴 뒤 한 줄 알림 (못 쓴 길이 있을 때만) */
export function note(r) {
  if (!r) return '';
  if (r.cut) return `앞 ${Math.max(1, Math.round(r.cut / 60))}분만 받아썼어요. 오늘 무료 한도가 차서 나머지는 내일 다시 받아쓰기를 눌러 주세요`;
  if (r.fell && r.engines.length) return (r.fell === 'credit' ? 'Deepgram 크레딧이 끝나서 ' : 'Deepgram이 안 돼서 ') + r.engines.map(e => NAMES[e]).join('·') + '(으)로 받아썼어요';
  return '';
}

/* 앱 관리 카드: 받아쓰기 순서와 각 길의 상태, Deepgram 남은 크레딧, 이 기기에서 이번 달 쓴 양 */
export async function adminCard() {
  const { h, ic } = await import('./ui.js');
  const inf = await info(true), AI = await import('./ai.js'), ext = await import('./ext.js');
  const skip = Date.now() - ((await db.kvGet('stt:dgdead', 0)) || 0) < DEAD;
  const gem = await AI.enabled(), dev = await ext.isReady('stt'), u = await usage(), td = await today();
  const low = inf.left !== null && inf.left < 10;
  const dgSub = !inf.dg ? '연결 전 · Supabase 비밀에 DEEPGRAM_API_KEY' : skip ? '크레딧·키 문제로 잠깐 건너뛰는 중' : inf.left !== null ? `남은 크레딧 $${inf.left.toFixed(2)} · 약 ${Math.floor(inf.left / 0.0043 / 60)}시간 분량` : '연결됨';
  const rows = [
    ['Deepgram', dgSub, inf.dg && !skip, '말한 사람 나눔'],
    ['Gemini', gem ? '앱 AI 키로 · 4분씩 나눠 보냄' : 'AI 키 없음 (설정 › AI 연결)', gem, '말한 사람 나눔'],
    ['Cloudflare Whisper', inf.cf ? `하루 무료 한도 · 이 기기 하루 ${CF_DAY / 60}분까지` : '선택 · Supabase 비밀에 CF_ACCOUNT_ID, CF_AI_TOKEN', inf.cf && (td.cf || 0) < CF_DAY, ''],
    ['이 기기', dev ? '기기 안 Whisper 받아 둠' : '설정 › 확장 두뇌에서 받을 수 있어요', dev, ''],
  ];
  const now = rows.find(r => r[2]);
  const mins = o => Object.entries(NAMES).filter(([k]) => o[k]).map(([k, n]) => `${n} ${Math.max(1, Math.round(o[k] / 60))}분`).join(' · ');
  return h('div.card.stt-admin', h('div.card-h', h('h3', ic('mic', 15), ' 회의 받아쓰기'), h('span.chip' + (low ? '.warn' : now ? '.ok' : ''), low ? '크레딧이 얼마 안 남았어요' : now ? '지금 ' + now[0] : '연결된 길 없음')),
    h('p.faint.small', '위에서부터 차례로 써요. 막히거나 크레딧이 끝나면 다음 길로 알아서 넘어가요.'),
    h('div.list', rows.map((r, i) => h('div.li', h('span.gr-n', String(i + 1)), h('div.grow', h('div.t.small', r[0], r[3] ? h('span.faint.tiny', ' · ' + r[3]) : null), h('div.faint.tiny', r[1])), h('span.chip' + (r[2] ? '.ok' : ''), r[2] ? '쓸 수 있음' : '꺼짐')))),
    h('p.faint.tiny', { style: { marginTop: '8px' } }, '이 기기에서 받아쓴 양 · 오늘 ' + (mins(td) || '없음') + ' · 이번 달 ' + (mins(u) || '없음')),
    h('p.faint.tiny', '무료로만 써요. 크레딧이나 무료 한도가 끝나면 돈을 내지 않고 다음 길로 넘어가요.'));
}

/* 같은 사람이 이어 말한 것은 한 줄로 */
export function lines(parts, fallback = '') {
  if (!parts.length) return fallback;
  const out = []; let cur = null;
  for (const p of parts) { if (cur && cur.s === p.s) cur.t += ' ' + p.t; else { cur = { s: p.s, t: p.t }; out.push(cur); } }
  return out.map(x => `사람${x.s}: ${x.t}`).join('\n');
}
/* 받아쓴 글 속 "사람1", "사람2" 목록 */
export const speakers = text => [...new Set([...String(text || '').matchAll(/^(사람\d+):/gm)].map(m => m[1]))];
/* "사람1" → 이름 (줄 맨 앞만 바꿈) */
export const rename = (text, from, to) => String(text || '').replace(new RegExp(`^${from}:`, 'gm'), `${to}:`);

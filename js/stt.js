// 회의 녹음 받아쓰기: 서버 함수 meet-stt가 Deepgram에 넘겨 말한 사람별로 나눠 받아 옴 (v1.86.0, 12/05 하진 "외부 기능을 API로 끌어와 앱 안에서 바로")
// 키는 서버 함수 비밀에만 있음. 함수가 없거나 키가 없으면 꺼진 것으로 보고 예전처럼 기기·AI 받아쓰기(voice.js toText)를 씀
import * as db from './db.js';

const WHY = { member: '멤버로 로그인해야 받아쓰기를 쓸 수 있어요', big: '녹음 파일이 너무 커요 (2GB까지)', key: 'Deepgram 키가 맞지 않아요. 관리자에게 알려 주세요', credit: 'Deepgram 무료 크레딧을 다 썼어요. 관리자에게 알려 주세요', format: '이 파일 형식은 받아쓸 수 없어요', busy: 'Deepgram이 바빠요. 잠시 뒤 다시 해 주세요', off: '받아쓰기 서비스가 아직 연결되지 않았어요', server: '받아쓰기 서버에 닿지 못했어요. 잠시 뒤 다시 해 주세요' };
async function base() {
  const S = await import('./sync.js'); const c = await S.config();
  if (!c || !c.url || !c.key) return null;
  return { S, url: c.url.replace(/\/+$/, '') + '/functions/v1/meet-stt', key: c.key };
}
let seen = null;
/* 켜져 있는지 (켜짐 10분·꺼짐 3분 기억) */
export async function on(force = false) {
  if (!force && seen && Date.now() - seen.at < (seen.on ? 6e5 : 18e4)) return seen.on;
  const b = await base(); if (!b) return false;
  let v = false; try { const tok = (await b.S.accessToken?.()) || b.key; const r = await fetch(b.url, { headers: { apikey: b.key, Authorization: 'Bearer ' + tok } }); v = r.ok && !!(await r.json()).on; } catch { v = !!(await db.kvGet('stt:on', false)); }
  seen = { on: v, at: Date.now() }; db.kvSet('stt:on', v).catch(() => { }); return v;
}
/* 녹음 → { text: "사람1: …" 줄들, seconds, n: 말한 사람 수 } */
export async function transcribe(blob) {
  const b = await base(); if (!b) throw new Error(WHY.off);
  const tok = await b.S.accessToken?.(); if (!tok) throw new Error(WHY.member);
  let r; try { r = await fetch(b.url, { method: 'POST', headers: { apikey: b.key, Authorization: 'Bearer ' + tok, 'Content-Type': (blob.type || 'audio/webm').split(';')[0] }, body: blob }); }
  catch { throw new Error('인터넷 연결을 확인해 주세요'); }
  let j = null; try { j = await r.json(); } catch { }
  if (!r.ok) { const e = new Error(WHY[(j && j.error) || 'server'] || WHY.server); e.stt = j && j.error; throw e; }
  return { text: lines(j.parts || [], j.text || ''), seconds: j.seconds || 0, n: new Set((j.parts || []).map(p => p.s)).size };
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

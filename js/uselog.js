// 쓰는 모습 세기: 어떤 화면을 몇 번 열었는지, 소머AI가 한 번에 알아들었는지 같은 "횟수"만 모음 (적은 내용은 안 남김)
// 기기마다, 주마다 한 줄(uselogs). 팀 공간에 올라가 관리자의 주간 업데이트에 쓰임
// 열쇠: s:<화면> 화면 연 횟수 · say 소머AI에게 한 말 · d:<종류> 만든 임시 항목 · ok:<종류> 확정 · no:<종류> 버림 · kf 종류 바꿈 · fix 고쳐 말함
//       miss 못 알아들음 · gr 불편 접수 · self 스스로 찾은 것 · ai AI가 답함 · e:<곳> 오류 · h:<시> 쓴 시각 · dv:<기기>
import * as db from './db.js';

const pend = {}; let timer = 0, started = false;
export const weekOf = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return db.dayOf(x); };   /* 그 주의 월요일 */
const device = () => { try { const w = Math.min(innerWidth, screen.width || innerWidth); return /iPad|Macintosh.*Mobile/.test(navigator.userAgent) || (w >= 700 && w < 1100 && 'ontouchstart' in window) ? '아이패드' : w < 700 ? '폰' : 'PC'; } catch { return 'PC'; } };

export function bump(key, n = 1) {
  if (!key) return; pend[key] = (pend[key] || 0) + n;
  if (!started && typeof document !== 'undefined') { started = true; pend['h:' + String(new Date().getHours()).padStart(2, '0')] = (pend['h:' + String(new Date().getHours()).padStart(2, '0')] || 0) + 1; pend['dv:' + device()] = (pend['dv:' + device()] || 0) + 1; document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush().catch(() => { }); }); }
  if (!timer && typeof setTimeout !== 'undefined') timer = setTimeout(() => flush().catch(() => { }), 45000);
}
export async function flush() {
  clearTimeout(timer); timer = 0; const keys = Object.keys(pend); if (!keys.length) return null;
  const add = {}; for (const k of keys) { add[k] = pend[k]; delete pend[k]; }
  let dev = await db.kvGet('me:device', ''); if (!dev) { dev = db.uid().slice(-10); await db.kvSet('me:device', dev); }
  const wk = weekOf(); const id = `use-${dev}-${wk}`; const cur = await db.get(id);
  const c = { ...((cur && cur.c) || {}) }; for (const k of Object.keys(add)) c[k] = (c[k] || 0) + add[k];
  const me = await db.kvGet('me:member', null); const name = await db.kvGet('name', '');
  if (cur) return db.patch(id, { c, by: name || cur.by });
  return db.put('uselogs', { id, c, by: name || '이름 없음', byId: (me && me.id) || '', week: wk, dev: device(), team: (await db.get('team-main')) ? 'team-main' : '' });
}

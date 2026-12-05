// 메신저 "팀 전체" 방. 말은 팀 공유 기록 rmsgs 한 줄씩이고, 이 파일이 메신저 화면(modules/talk.js)이 쓰는 말 모양으로 바꿔 준다.
// 정식 멤버만 본다(단기 작업자에게는 서버가 안 줌). 그냥 사내 메신저라 AI·주간 업데이트·검색으로 보내지 않는다.
import * as db from './db.js';

export const ROOM = { id: 'room-team', key: 'team', name: '팀 전체', room: true };
const K = { seen: 'room:seen:team', cut: 'room:cut:team', hid: 'room:hid:team', told: 'room:told:team' };

// 내가 어디까지 봤는지(seen), 어디서부터 지웠는지(cut), 내 화면에서만 지운 말(hid)
export async function state() { return { seen: await db.kvGet(K.seen, ''), cut: await db.kvGet(K.cut, ''), hid: await db.kvGet(K.hid, []) }; }

// 기록 한 줄 → 화면이 쓰는 말 모양. 내 말과 이미 본 말은 읽은 것으로(안 읽음 표시 "1"은 둘이 하는 대화에만 있음)
export function shape(m, meId, st = {}, names = {}) {
  const mine = m.from === meId;
  return { id: m.id, sid: m.id, col: 'rmsgs', room: true, mine, other: ROOM.id, from: m.from || '', who: names[m.from] || m.fromName || m.by || '멤버', body: m.body || '', meta: m.meta || {}, readAt: mine || (m.createdAt || '') <= (st.seen || '') ? 'x' : '', createdAt: m.createdAt || '' };
}
export function pick(rows, meId, st = {}, names = {}) {
  const hid = new Set(st.hid || []);
  return (rows || []).filter(m => m && !m.deleted && m.room === ROOM.key && !hid.has(m.id) && (m.createdAt || '') > (st.cut || '')).map(m => shape(m, meId, st, names)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function list(meId, names = {}) { return pick(await db.list('rmsgs'), meId, await state(), names); }
export async function unread(meId) { return (await list(meId)).filter(d => !d.mine && !d.readAt).length; }

// 화면에 보이는 말까지 봤다고 적음. 시각은 내 시계가 아니라 본 말의 시각(기기끼리 시계가 조금 달라도 새 말을 놓치지 않게)
export async function markSeen(msgs, me = null) {
  const top = (msgs || []).reduce((t, d) => (d.createdAt > t ? d.createdAt : t), ''), was = await db.kvGet(K.seen, '');
  if (top && top > was) await db.kvSet(K.seen, top);
  if (me) await share(me);
}
// 팀 전체 방 읽음 수 (12/05 하진: 팀 방에 읽음 수가 안 뜸): 멤버마다 어디까지 봤는지를 팀 공유 기록 rseen 한 줄(내 것만 고침)로 올림
export async function share(me) {
  if (!me || !me.id || me.kind === 'guest') return;
  const at = await db.kvGet(K.seen, ''); if (!at) return;
  const id = 'rseen-' + me.id, cur = await db.get(id);
  if (cur && !cur.deleted && (cur.at || '') >= at) return;
  try { await db.put('rseen', { id, room: ROOM.key, member: me.id, at, team: 'team-main' }); } catch { }
}
// 말마다 안 읽은 사람 수: 정식 멤버 가운데 보낸 사람을 빼고, 본 자리가 그 말보다 앞인 사람 (카톡처럼 숫자)
export function unreadOf(msgs, members, seen) {
  const out = {};
  for (const m of msgs || []) { const n = (members || []).filter(id => id !== m.from && (seen[id] || '') < (m.createdAt || '')).length; if (n) out[m.id] = n; }
  return out;
}
export async function counts(msgs, meId, roster) {
  const seen = {}; for (const r of await db.list('rseen')) if (r && !r.deleted && r.room === ROOM.key && r.member) seen[r.member] = r.at || '';
  seen[meId] = (await db.kvGet(K.seen, '')) > (seen[meId] || '') ? await db.kvGet(K.seen, '') : seen[meId] || '';
  const members = [...new Set([meId, ...(roster || []).filter(r => r && r.id && !r.room && r.kind !== 'guest' && r.active !== false).map(r => r.id)])];
  return unreadOf(msgs, members, seen);
}
export async function send(me, body, meta = {}, id = '') {
  if (!me || !me.id) throw new Error('멤버 코드로 로그인해야 보낼 수 있어요');
  if (me.kind === 'guest') throw new Error('팀 전체 방은 정식 멤버만 쓸 수 있어요');
  return db.put('rmsgs', { id: 'rm-' + (id || crypto.randomUUID()), room: ROOM.key, team: 'team-main', from: me.id, fromName: me.name || '', body: String(body || '').slice(0, 4000), meta: meta || {} });
}
// 반응: 같은 것을 다시 누르면 뺌
export async function react(d, meId, emoji) {
  const it = await db.get(d.id); if (!it || it.deleted) throw new Error('지워진 말이에요');
  const rx = { ...((it.meta && it.meta.rx) || {}) }; if (rx[meId] === emoji) delete rx[meId]; else rx[meId] = emoji;
  await db.patch(it.id, { meta: { ...(it.meta || {}), rx } });
}
// 모두에게서 지우기는 내용을 비운 뒤 지움(서버에 글이 남지 않게). 내 화면에서만 지우기는 이 기기에 번호만 적어 둠
export async function del(d, everyone) {
  if (everyone) {
    const it = await db.get(d.id);
    if (it && !it.deleted) {
      const path = it.meta && it.meta.file && it.meta.file.path;
      await db.patch(it.id, { body: '', meta: {} }); await db.remove(it.id);
      if (path) (await import('./sync.js')).chatDel([path]).catch(() => { });   /* 붙어 있던 사진·파일도 서버에서 지움 */
    }
    return { local: false };
  }
  const hid = await db.kvGet(K.hid, []); if (!hid.includes(d.id)) hid.push(d.id); await db.kvSet(K.hid, hid.slice(-500)); return { local: false };
}
export async function clear() { await db.kvSet(K.cut, new Date(Date.now() + 1000).toISOString()); await db.kvSet(K.hid, []); }

// 새로 온 말 가운데 아직 알리지 않은 가장 최근 것 하나(없으면 null). 10분 넘게 지난 것은 조용히 넘김
export async function fresh(meId, names = {}) {
  const un = (await list(meId, names)).filter(d => !d.mine && !d.readAt), last = un[un.length - 1]; if (!last) return null;
  const told = await db.kvGet(K.told, ''); if (last.createdAt <= told) return null;
  await db.kvSet(K.told, last.createdAt);
  return Date.now() - new Date(last.createdAt) > 10 * 60 * 1000 ? null : last;
}

// 구글 캘린더 양쪽 맞추기 (12/06 하진 "구글 캘린더 양쪽 맞추기"). 무료, 서버·비밀 키 없이 브라우저에서만.
// - 로그인: 구글 Identity Services 토큰 창(OAuth 웹 클라이언트 ID는 공개값, config.js). 권한은 calendar.events 하나.
// - 앱 → 구글: 내 일정(store.ownFilter)을 하진님 기본 캘린더에 넣고 고치고 지움. 구글 쪽 id를 앱 id로 정해서 기기가 여럿이어도 두 번 안 들어감.
// - 구글 → 앱: 구글에서 만든 일정은 '나만 보기' 일정(id g-<구글 id>)으로 가져오고, 바뀌거나 지워지면 따라감.
// - 토큰은 한 시간짜리라 그 안에서는 일정이 바뀔 때마다 알아서 맞추고, 지나면 "구글과 맞추기"를 한 번 누르면 됨(구글 정책상 팝업은 누를 때만).
import * as db from './db.js';
import * as store from './store.js';
import { GOOGLE_CLIENT_ID } from './config.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const TZ = 'Asia/Seoul', K = 'gsync', TK = 'somer:gtok', BACK = 90;
const RR = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', biweekly: 'WEEKLY;INTERVAL=2', weekdays: 'WEEKLY;BYDAY=MO,TU,WE,TH,FR' };
const RR_BACK = Object.fromEntries(Object.entries(RR).map(([k, v]) => ['FREQ=' + v, k]));

export const ready = () => !!GOOGLE_CLIENT_ID;
export const state = () => db.kvGet(K, { on: false, at: '', map: {}, gup: {}, n: 0 });
const save = st => db.kvSet(K, st);

/* 구글 쪽 id: 앱 id를 16진수로 (구글이 받는 글자 a-v·0-9 안) */
export const gidOf = id => 'smr' + [...new TextEncoder().encode(String(id))].map(b => b.toString(16).padStart(2, '0')).join('');
const pad = n => String(n).padStart(2, '0');
const plusDay = (d, n = 1) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const compact = d => d.replace(/-/g, '');

/* 앱 일정 → 구글 일정 내용 */
export function body(e) {
  const last = e.endDate && e.endDate > e.date ? e.endDate : e.date;
  const b = { summary: e.title || '일정', location: e.place || '', description: e.memo || '' };
  if (e.start) {
    let end = e.end || (last > e.date ? '23:59' : store.addMins(e.start, 60));
    if (last === e.date && end <= e.start) end = store.addMins(e.start, 60);
    b.start = { dateTime: `${e.date}T${e.start}:00`, timeZone: TZ }; b.end = { dateTime: `${last}T${end}:00`, timeZone: TZ };
  } else { b.start = { date: e.date }; b.end = { date: plusDay(last) }; }
  if (e.repeat && RR[e.repeat]) {
    b.recurrence = ['RRULE:FREQ=' + RR[e.repeat] + (e.until ? ';UNTIL=' + compact(e.until) + (e.start ? 'T145959Z' : '') : '')];
    for (const d of e.skip || []) b.recurrence.push(e.start ? `EXDATE;TZID=${TZ}:${compact(d)}T${e.start.replace(':', '')}00` : `EXDATE;VALUE=DATE:${compact(d)}`);
  }
  return b;
}
const hash = e => JSON.stringify(body(e));

/* 구글 일정 → 앱 일정 칸 */
export function fromGoogle(g) {
  const s = g.start || {}, en = g.end || {};
  const o = { title: g.summary || '(제목 없음)', place: g.location || '', memo: (g.description || '').replace(/<[^>]+>/g, '').slice(0, 2000), repeat: '', until: '', start: '', end: '', endDate: '' };
  if (s.date) { o.date = s.date; const last = en.date ? plusDay(en.date, -1) : s.date; if (last > s.date) o.endDate = last; }
  else if (s.dateTime) {
    const tz = x => /[zZ]|[+-]\d\d:?\d\d$/.test(x) ? x : x + '+09:00';   /* 시간대가 안 붙어 오면 한국 시간 */
    const a = new Date(tz(s.dateTime)), b = new Date(tz(en.dateTime || s.dateTime));
    const loc = d => { const k = new Date(d.getTime() + 9 * 36e5).toISOString(); return [k.slice(0, 10), k.slice(11, 16)]; };   /* 한국 시간으로 */
    const [d1, t1] = loc(a), [d2, t2] = loc(b); o.date = d1; o.start = t1; o.end = t2; if (d2 > d1) o.endDate = d2;
  }
  const rr = (g.recurrence || []).find(x => x.startsWith('RRULE:'));
  if (rr) { const m = rr.slice(6).replace(/;UNTIL=[^;]*/, '').replace(/;WKST=[^;]*/, ''); if (RR_BACK[m]) o.repeat = RR_BACK[m]; const u = rr.match(/UNTIL=(\d{8})/); if (u) o.until = `${u[1].slice(0, 4)}-${u[1].slice(4, 6)}-${u[1].slice(6, 8)}`; }
  return o;
}

/* ---------- 로그인 (구글 Identity Services) ---------- */
let gis = null, HINT = '';
db.kvGet('g:email', '').then(v => { HINT = v || ''; }).catch(() => { });
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return gis ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => ok(); s.onerror = () => { gis = null; no(new Error('구글 로그인 창을 불러오지 못했어요. 인터넷을 확인해 주세요.')); }; document.head.append(s); });
}
function saved() { try { const t = JSON.parse(sessionStorage.getItem(TK) || 'null'); return t && t.exp > Date.now() + 60e3 ? t.t : ''; } catch { return ''; } }
export const hasToken = () => !!saved();
/* 누를 때만 부름(팝업). 처음이면 구글 동의 창, 그 뒤로는 계정만 고르면 됨 */
export async function login() {
  if (!ready()) throw new Error('구글 캘린더 연결 준비가 아직 안 됐어요.');
  await loadGis();
  const hint = HINT;   /* v1.101.0 구글로 들어온 사람은 그 계정을 바로 고름 (팝업이 막히지 않게 미리 읽어 둔 값) */
  return new Promise((ok, no) => {
    const c = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPE, ...(hint ? { login_hint: hint } : {}),
      callback: r => { if (r.error || !r.access_token) return no(new Error(r.error === 'access_denied' ? '구글에서 허용을 누르지 않았어요.' : '구글 로그인이 안 됐어요.'));
        if (!window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return no(new Error('"캘린더 일정 보기·고치기"에 체크해야 맞출 수 있어요.'));
        try { sessionStorage.setItem(TK, JSON.stringify({ t: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 })); } catch { }
        ok(r.access_token); },
      error_callback: e => no(new Error(e?.type === 'popup_closed' ? '구글 창을 닫았어요.' : e?.type === 'popup_failed_to_open' ? '팝업이 막혔어요. 브라우저에서 팝업을 허용해 주세요.' : '구글 로그인이 안 됐어요.')),
    });
    c.requestAccessToken({ prompt: '' });
  });
}

async function call(method, url, data) {
  const t = saved(); if (!t) { const e = new Error('구글 로그인이 끝났어요. "구글과 맞추기"를 한 번 눌러 주세요.'); e.login = true; throw e; }
  const r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + t, ...(data ? { 'Content-Type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
  if (r.status === 401) { try { sessionStorage.removeItem(TK); } catch { } const e = new Error('구글 로그인이 끝났어요. "구글과 맞추기"를 한 번 눌러 주세요.'); e.login = true; throw e; }
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { http: r.status, j };   /* 구글 일정에도 status 칸이 있어서 따로 둠 */
}

/* ---------- 맞추기 ---------- */
let running = null;
export function sync() { return running ||= run().finally(() => { running = null; }); }
async function run() {
  const st = await state(); st.map ||= {}; st.gup ||= {};
  const from = new Date(Date.now() - BACK * 864e5), fromDay = from.toISOString().slice(0, 10);
  let pulled = 0, pushed = 0, removed = 0;

  /* 1) 구글 → 앱 */
  const all = []; let page = '';
  do {
    const q = new URLSearchParams({ timeMin: from.toISOString(), showDeleted: 'true', singleEvents: 'false', maxResults: '2500' }); if (page) q.set('pageToken', page);
    const r = await call('GET', API + '?' + q); if (r.http >= 400) throw new Error('구글 캘린더를 읽지 못했어요 (' + r.http + ')');
    all.push(...(r.j.items || [])); page = r.j.nextPageToken || '';
  } while (page);
  for (const g of all) {
    if (g.recurringEventId) continue;   /* 반복 일정의 하루만 고친 것은 건너뜀 (원래 일정으로 맞춤) */
    const mine = g.extendedProperties?.private?.somer || (g.id.startsWith('smr') ? '' : null);
    if (mine != null) {   /* 앱에서 보낸 일정: 구글에서 고친 것만 앱에 반영 */
      const aid = mine || null; if (!aid || st.gup[g.id] === g.updated) continue;
      const cur = await db.get(aid); st.gup[g.id] = g.updated;
      if (!cur || cur.deleted) continue;
      if (g.status === 'cancelled') { st.map[aid] = 'skip:' + hash(cur); continue; }   /* 구글에서만 지움: 앱에서 다시 고치기 전엔 안 보냄 */
      const f = fromGoogle(g), nx = { ...cur, ...f, scope: cur.scope, team: cur.team };
      if (hash(nx) !== hash(cur) && st.map[aid] && st.map[aid] !== hash(nx)) { try { await db.put('events', nx); st.map[aid] = hash(nx); pulled++; } catch { } }
      continue;
    }
    const aid = 'g-' + g.id, cur = await db.get(aid);
    if (g.status === 'cancelled') { if (cur && !cur.deleted) { await db.remove(aid); delete st.map[aid]; removed++; } st.gup[g.id] = g.updated; continue; }
    if (st.gup[g.id] === g.updated && cur) continue;
    const f = fromGoogle(g); if (!f.date) continue;
    const nx = { ...(cur || { scope: 'private', scopeSet: true, team: '', auto: false }), ...f, id: aid, src: 'google', gid: g.id, deleted: false };
    if (!cur || hash(nx) !== hash(cur) || cur.deleted) { await db.put('events', nx); pulled++; }
    st.map[aid] = hash(nx); st.gup[g.id] = g.updated;
  }

  /* 2) 앱 → 구글 */
  const own = await store.ownFilter();
  const evs = (await db.list('events', { includeDeleted: true })).filter(e => e.date && e.kind !== 'focus' && (e.date >= fromDay || e.endDate >= fromDay || (e.repeat && (!e.until || e.until >= fromDay))));
  for (const e of evs) {
    const fromG = e.src === 'google' && e.gid, gid = fromG ? e.gid : gidOf(e.id), had = st.map[e.id];
    const want = !e.deleted && (fromG || own(e));
    if (!want) {
      if (had && !String(had).startsWith('skip:') || (fromG && e.deleted && had)) { const r = await call('DELETE', `${API}/${gid}`); if (r.http < 300 || r.http === 404 || r.http === 410) { delete st.map[e.id]; removed++; } }
      continue;
    }
    const hv = hash(e); if (had === hv || had === 'skip:' + hv) continue;
    const b = body(e);
    let r;
    if (fromG) r = await call('PATCH', `${API}/${gid}`, b);
    else {
      b.id = gid; b.extendedProperties = { private: { somer: e.id } };
      r = await call('PUT', `${API}/${gid}`, { ...b, status: 'confirmed' });
      if (r.http === 404) r = await call('POST', API, b);
    }
    if (r.http < 300) { st.map[e.id] = hv; if (r.j.updated) st.gup[gid] = r.j.updated; pushed++; }
  }
  st.on = true; st.at = new Date().toISOString(); st.n = Object.keys(st.map).length;
  await save(st);
  return { pulled, pushed, removed };
}

export async function off() {
  try { const t = saved(); if (t) window.google?.accounts?.oauth2?.revoke?.(t, () => { }); sessionStorage.removeItem(TK); } catch { }
  const st = await state(); await save({ ...st, on: false });
}

/* 켜져 있고 로그인 시간이 남았으면, 일정이 바뀔 때 잠깐 뒤에 알아서 맞춤 */
let timer = 0;
export function watch() {
  const later = () => { clearTimeout(timer); timer = setTimeout(async () => { const st = await state(); if (st.on && hasToken()) sync().catch(() => { }); }, 5000); };
  db.onChange(col => { if (col === 'events' && !running) later(); });
  later();
}

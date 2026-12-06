// 동기화: 기기 저장(IndexedDB)이 기본, Supabase는 사본.
// · 내 기록 → items (나만 보임)
// · 공유한 팀의 팀·팀 일정·시간 조율·응답 → space_items (참여 코드로 들어온 사람끼리)
// · 바뀐 것만(dirty) 올리고, 서버 시각(server_at) 이후 것만 내려받음. 같은 항목이 양쪽에서 바뀌면 더 나중에 고친 쪽이 이김.
// · 사진·녹음·영상 원본은 용량 때문에 기기에만 남음.
import * as db from './db.js';
import { SUPABASE } from './config.js';

const SHARE_COLS = new Set(['rseen', 'pfolders', 'plikes', 'pcomments', 'pimgs', 'teams', 'events', 'polls', 'pollvotes', 'tasks', 'meetings', 'expenses', 'incomes', 'docs', 'notes', 'figmafiles', 'refs', 'reffolders', 'projects', 'leads', 'leadmarks', 'leadfb', 'vendors', 'grants', 'contacts', 'audit', 'labelsets', 'buys', 'boards', 'bnodes', 'feedback', 'gripes', 'uselogs', 'prompts', 'promptlogs', 'acts', 'emopacks', 'emos', 'dfolders', 'dfiles', 'dlinks', 'toolsubs', 'rmsgs', 'tracks', 'plnow', 'tfolders', 'tplays']);
const CHUNK = 200;
let client = null, session = null, channel = null;
let pushT = null, pullT = null, busy = null, startP = null, pendingAgain = false, wired = false;
const state = { status: 'off', last: null, error: '', pushed: 0, pulled: 0, fails: 0 };
const subs = new Set();
const set = p => { Object.assign(state, p); subs.forEach(f => { try { f({ ...state }); } catch { } }); };
export const onState = f => (subs.add(f), () => subs.delete(f));
export const getState = () => ({ ...state });
/* 사람에게 알릴 만한 동기화 문제인지: 인터넷이 잠깐 끊긴 것은 두 번 이어질 때만, 그 밖(서버가 거절, 로그인 풀림)은 바로 */
export const trouble = (st = state) => ((st.status === 'error' || st.status === 'syncing') && st.error && (st.fails >= 2 || !/인터넷 연결/.test(st.error)) ? st.error : '');
export const user = () => session?.user || null;
export const userId = () => session?.user?.id || null;

export async function config() {
  return { url: (await db.kvGet('sync:url', '')) || SUPABASE.url, key: (await db.kvGet('sync:key', '')) || SUPABASE.key };
}
export async function setConfig(url, key) {
  await db.kvSetRaw('sync:url', (url || '').trim().replace(/\/+$/, ''));
  await db.kvSetRaw('sync:key', (key || '').trim());
  if (channel) { try { await client.removeChannel(channel); } catch { } }
  client = null; session = null; channel = null; startP = null;
  return start();
}

async function getClient() {
  if (client) return client;
  const { url, key } = await config();
  if (!url || !key) return null;
  const { createClient } = await import('./vendor-supabase.js');
  client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'hajin-sync-auth', detectSessionInUrl: true } });
  client.auth.onAuthStateChange((ev, s) => {
    const was = session?.user?.id;
    session = s;
    if (s && s.user.id !== was) { listen(); syncNow(); }
    if (!s) { set({ status: 'signedout' }); if (channel) { client.removeChannel(channel); channel = null; } }
  });
  return client;
}

// 앱 시작 때 한 번
export function start() { return startP || (startP = start0()); }
/* 로그인돼 있는지 알게 될 때까지 기다림(길어도 ms). 앱을 메신저·멤버 화면에서 바로 열면 로그인 확인보다 화면이 먼저 그려져 "로그인하러 가기"가 뜨던 것을 막음 */
export const ready = (ms = 2500) => Promise.race([start().catch(() => state), new Promise(r => setTimeout(() => r(state), ms))]);
async function start0() {
  const c = await getClient().catch(e => { set({ status: 'error', error: e.message }); return null; });
  if (!c) { set({ status: 'off' }); return state; }
  const { data } = await c.auth.getSession();
  session = data.session;
  if (!session) { set({ status: 'signedout' }); return state; }
  set({ status: 'idle' });
  await loadGuest();
  listen();
  if (!wired) {
    wired = true;
    db.onChange((col, item) => { if (item?.dirty && session) schedulePush(); });
    window.addEventListener('online', () => syncNow());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refreshAll(); syncNow(); } });
    setInterval(() => syncNow(), 5 * 60 * 1000);
  }
  syncNow();
  teamKey().catch(() => { });
  return state;
}

function listen() {
  if (!client || !session || channel) return;
  channel = client.channel('hajin-' + session.user.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `owner=eq.${session.user.id}` }, () => schedulePull())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'space_items' }, () => schedulePull())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'space_members' }, () => schedulePull())
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dms' }, p => dmStore([p.new], true).catch(() => { }))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'dms' }, p => dmChanged([p.new]).catch(() => { }))   /* 상대가 읽거나 지우거나 반응하면 바로 반영 */
    .subscribe();
}
function schedulePush() { clearTimeout(pushT); pushT = setTimeout(() => syncNow(), 1500); }
function schedulePull() { clearTimeout(pullT); pullT = setTimeout(() => syncNow(), 700); }

// ── 멤버 코드 로그인 ──
// 코드 → 서버가 멤버 id 알려줌 → 그 id로 만든 계정에 로그인 (처음이면 계정 자동 생성) → 멤버에 연결 + 팀 공간 자동 참여
const loginEmail = id => `m-${id}@members.hajin.example.com`;
const loginPw = (code, id) => `hj-${code}-${id.slice(0, 8)}`;
export async function loginWithCode(code) {
  code = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{3,5}$/.test(code)) throw new Error('멤버 코드는 영문·숫자 5자리 이내예요');
  const c = await getClient(); if (!c) throw new Error('서버 연결 설정이 아직 없어요');
  const { data: m, error: e1 } = await c.rpc('check_code', { p_code: code });
  if (e1) throw new Error(koErr(e1.message));
  const mem = Array.isArray(m) ? m[0] : m;
  if (!mem?.id) throw new Error('멤버 코드가 맞지 않아요');
  const email = loginEmail(mem.id), password = loginPw(code, mem.id);
  let { error } = await c.auth.signInWithPassword({ email, password });
  if (error && /Invalid login/i.test(error.message)) {
    const r = await c.auth.signUp({ email, password });
    if (r.error) throw new Error(koErr(r.error.message));
    if (!r.data.session) throw new Error('Supabase에서 이메일 확인(Confirm email)을 꺼 주세요');
  } else if (error) throw new Error(koErr(error.message));
  const { data: me, error: e2 } = await c.rpc('claim_member', { p_code: code });
  if (e2) { await c.auth.signOut(); throw new Error(koErr(e2.message)); }
  const info = Array.isArray(me) ? me[0] : me;
  { const before = await db.kvGet('me:member', null); if (!before || before.id !== info.id) await db.kvSetRaw('me:was', []); }
  await db.kvSetRaw('me:member', info); await db.kvSetRaw('me:ended', false); await loadGuest();
  await teamKey().catch(() => { });
  const curName = await db.kvGet('name', '하진');
  await afterLogin();
  // 이름은 다른 기기에서 정해 둔 게 있으면 그걸 따르고, 없을 때만 멤버 이름으로
  { const nm = await db.kvGet('name', ''); if (!nm || nm === '하진') await db.kvSet('name', info.name.length === 3 ? info.name.slice(1) : info.name); }
  return info;
}
// ── 아이디·비밀번호 (v1.85.0, 서버 설치문 25번. 12/05 하진: 멤버 코드 대신 회원가입 + PM 입사 승인) ──
// 로그인 계정의 메일 칸은 사람이 안 보는 주소(u-아이디@…)를 씀. 진짜 메일·연락처·주소는 지원서(members)에만
export const ID_RE = /^[a-z0-9_]{4,20}$/;
const idErr = m => (/Invalid login/i.test(m) ? '이메일이나 비밀번호가 맞지 않아요' : /already registered|already exists/i.test(m) ? '이미 가입한 이메일이에요' : /rate limit|too many|security purposes/i.test(m) ? '잠깐 뒤에 다시 해 주세요 (너무 자주 눌렀어요)' : /Unable to validate email|invalid.*email|email.*invalid/i.test(m) ? '이메일 주소를 확인해 주세요' : /Password should be/i.test(m) ? '비밀번호는 6자 이상으로 정해 주세요' : /apply_member_email|set_my_email|admin_set_login/i.test(m) ? '서버에 이메일 가입 기능이 아직 없어요. PM에게 서버 설치문 28번을 실행해 달라고 해 주세요' : /login_email|apply_member|my_application|set_my_login|list_applicants|decide_member|Could not find the function/i.test(m) ? '서버에 회원가입 기능이 아직 없어요. PM에게 서버 설치문 25번을 실행해 달라고 해 주세요' : koErr(m));
async function myApp(c) { const { data, error } = await c.rpc('my_application'); if (error) throw new Error(idErr(error.message)); const r = Array.isArray(data) ? data[0] : data; return typeof r === 'string' ? JSON.parse(r) : r; }
async function enter(info) {   /* 승인된 멤버: 코드 로그인과 같은 뒤처리 */
  { const before = await db.kvGet('me:member', null); if (!before || before.id !== info.id) await db.kvSetRaw('me:was', []); }
  await db.kvSetRaw('me:member', info); await db.kvSetRaw('me:ended', false); await db.kvSetRaw('me:pending', null); await loadGuest();
  await teamKey().catch(() => { }); await afterLogin();
  { const nm = await db.kvGet('name', ''); if (!nm || nm === '하진') await db.kvSet('name', info.name.length === 3 ? info.name.slice(1) : info.name); }
  return info;
}
/* → { ok: true, member } 승인된 멤버 / { ok: false, status: 'pending'|'rejected' } */
/* v1.102.0: 이메일로 들어옴(12/06 하진 "이메일로 가입하자"). 예전에 만든 아이디(@ 없음)도 그대로 받음 */
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const realEmail = e => !!e && EMAIL_RE.test(e) && !/@members\.hajin\.example\.com$/i.test(e);
export async function loginWithId(id, password) {
  id = String(id || '').trim().toLowerCase();
  const byMail = id.includes('@');
  if (byMail ? !realEmail(id) : !ID_RE.test(id)) throw new Error(byMail ? '이메일 주소를 확인해 주세요' : '이메일 주소를 적어 주세요');
  if (!password) throw new Error('비밀번호를 적어 주세요');
  const c = await getClient(); if (!c) throw new Error('서버 연결 설정이 아직 없어요');
  let email = id;
  if (!byMail) { const r = await c.rpc('login_email', { p_login: id }); if (r.error) throw new Error(idErr(r.error.message)); email = r.data; }
  hold = true; let a;
  try {
    const { error } = await c.auth.signInWithPassword({ email: String(email), password }); if (error) throw new Error(idErr(error.message));
    a = await myApp(c).catch(async e => { await c.auth.signOut(); throw e; });
  } finally { hold = false; }
  if (a && a.status === 'active' && a.live) return { ok: true, member: await enter(a) };
  if (a && a.status === 'active') { await c.auth.signOut(); throw new Error('쓸 수 있는 기간이 끝났어요. PM에게 물어봐 주세요'); }
  await db.kvSetRaw('me:pending', a ? { name: a.name, status: a.status, at: a.applied_at } : null);
  await c.auth.signOut(); session = null;   /* 승인 전에는 로그인을 들고 있지 않음(맞추기가 서버에 막혀 오류만 쌓임). 승인되면 다시 로그인 */
  return { ok: false, status: a ? a.status : 'none' };
}
/* 입사 신청(v1.102.0): 이메일로 로그인 계정을 만들고 지원서를 냄. 승인 전에는 아무 기록도 못 봄 */
export async function applyWithEmail({ email, password, name, nameEn = '', phone = '', address = '' }) {
  email = String(email || '').trim().toLowerCase();
  if (!realEmail(email)) throw new Error('이메일 주소를 확인해 주세요');
  if (String(password || '').length < 8) throw new Error('비밀번호는 8자 이상으로 정해 주세요');
  if (!String(name || '').trim()) throw new Error('이름을 적어 주세요');
  const c = await getClient(); if (!c) throw new Error('서버 연결 설정이 아직 없어요');
  hold = true;
  try {
    let r = await c.auth.signUp({ email, password });
    if (r.error && /already registered|already exists/i.test(r.error.message)) r = await c.auth.signInWithPassword({ email, password });   /* 신청만 하다 만 사람: 같은 비밀번호면 이어서 */
    if (r.error) throw new Error(idErr(r.error.message));
    if (!r.data.session) throw new Error('Supabase에서 이메일 확인(Confirm email)을 꺼 주세요');
    const a0 = await myApp(c).catch(() => null);
    if (a0 && a0.status !== 'pending') { await c.auth.signOut(); throw new Error('이미 가입한 이메일이에요. 로그인해 주세요'); }
    const { error } = await c.rpc('apply_member_email', { p_name: name, p_name_en: nameEn, p_phone: phone, p_address: address });
    if (error) { await c.auth.signOut(); throw new Error(idErr(error.message)); }
    await db.kvSetRaw('me:pending', { name: String(name).trim(), id: email, status: 'pending', at: new Date().toISOString() });
    await c.auth.signOut(); session = null;
    return { status: 'pending' };
  } finally { hold = false; }
}
/* 비밀번호 찾기: 그 메일로 바꾸는 링크를 보냄(reset.html). 가입 안 한 메일이어도 같은 말(있는지 알려 주지 않음) */
export async function resetPassword(email) {
  email = String(email || '').trim().toLowerCase();
  if (!realEmail(email)) throw new Error('가입한 이메일 주소를 적어 주세요');
  const c = await getClient(); if (!c) throw new Error('서버 연결 설정이 아직 없어요');
  const to = new URL('reset.html', location.href.split('#')[0]).href;
  const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: to });
  if (error) throw new Error(idErr(error.message));
  return true;
}
/* 옛 아이디 가입(v1.85.0). 화면에서는 안 씀, 시험·예전 기기용 */
export async function applyWithId({ id, password, name, nameEn = '', phone = '', email = '', address = '' }) {
  id = String(id || '').trim().toLowerCase();
  if (!ID_RE.test(id)) throw new Error('아이디는 영어 소문자·숫자·_로 4~20자예요');
  if (String(password || '').length < 8) throw new Error('비밀번호는 8자 이상으로 정해 주세요');
  if (!String(name || '').trim()) throw new Error('이름을 적어 주세요');
  const c = await getClient(); if (!c) throw new Error('서버 연결 설정이 아직 없어요');
  const login = `u-${id}@members.hajin.example.com`;
  hold = true;
  try { return await apply2(c, id, login, password, name, nameEn, phone, email, address); } finally { hold = false; }
}
async function apply2(c, id, login, password, name, nameEn, phone, email, address) {
  let r = await c.auth.signUp({ email: login, password });
  if (r.error && /already registered|already exists/i.test(r.error.message)) r = await c.auth.signInWithPassword({ email: login, password });
  if (r.error) throw new Error(idErr(r.error.message));
  if (!r.data.session) throw new Error('Supabase에서 이메일 확인(Confirm email)을 꺼 주세요');
  const { error } = await c.rpc('apply_member', { p_login: id, p_name: name, p_name_en: nameEn, p_phone: phone, p_email: email, p_address: address });
  if (error) { await c.auth.signOut(); throw new Error(idErr(error.message)); }
  await db.kvSetRaw('me:pending', { name: String(name).trim(), id, status: 'pending', at: new Date().toISOString() });
  await c.auth.signOut(); session = null;
  return { status: 'pending' };
}
export const pending = () => db.kvGet('me:pending', null);
/* 지금 멤버(코드로 들어온 사람)가 이메일·비밀번호로 바꾸기(v1.102.0). 같은 로그인 계정이라 기록은 그대로, 그다음부터 코드로는 못 들어옴 */
export async function setMyLogin(email, password) {
  email = String(email || '').trim().toLowerCase();
  if (!realEmail(email)) throw new Error('이메일 주소를 확인해 주세요');
  if (String(password || '').length < 8) throw new Error('비밀번호는 8자 이상으로 정해 주세요');
  if (!session || !client) throw new Error('먼저 로그인해 주세요');
  const { error } = await client.rpc('set_my_email', { p_email: email }); if (error) throw new Error(idErr(error.message));
  const u = await client.auth.updateUser({ password }); if (u.error) throw new Error(idErr(u.error.message));
  try { const g = await client.auth.refreshSession(); if (g.data?.session) session = g.data.session; } catch { }
  const m = await db.kvGet('me:member', null); if (m) await db.kvSetRaw('me:member', { ...m, login_email: email });
  return true;
}
/* 이 로그인의 이메일 ('' = 예전 코드·아이디 계정) */
export const myEmail = () => { const e = session?.user?.email || ''; return realEmail(e) ? e : ''; };
/* PM: 입사 신청 목록 · 승인/거절 */
export async function listApplicants() {
  if (!session || !client) return [];
  const { data, error } = await client.rpc('list_applicants'); if (error) throw new Error(idErr(error.message));
  return (data || []).map(x => (typeof x === 'string' ? JSON.parse(x) : x));
}
export async function decideMember(id, ok, role = '') {
  const { data, error } = await client.rpc('decide_member', { p_id: id, p_ok: !!ok, p_role: role }); if (error) throw new Error(idErr(error.message));
  return typeof data === 'string' ? JSON.parse(data) : data;
}
/* PM이 멤버 이메일·비밀번호를 정해 줌 (v1.102.0, 서버 설치문 28번). 멤버는 그걸로 바로 들어옴, 기록은 그대로 */
export async function adminSetLogin(memberId, email, password) {
  email = String(email || '').trim().toLowerCase();
  if (!realEmail(email)) throw new Error('이메일 주소를 확인해 주세요');
  if (String(password || '').length < 6) throw new Error('비밀번호는 6자 이상으로 정해 주세요');
  if (!session || !client) throw new Error('먼저 로그인해 주세요');
  const { error } = await client.rpc('admin_set_login', { p_id: memberId, p_email: email, p_password: String(password) });
  if (error) throw new Error(/admin_set_login|Could not find the function/i.test(error.message) ? '서버에 이 기능이 아직 없어요. 설정 › 폰·PC 동기화 › 서버 설정 SQL을 복사해 SQL Editor에서 Run 해 주세요(28번)' : idErr(error.message));
  return email;
}
export async function saveMyContact({ nameEn = '', phone = '', email = '', address = '' }) {
  if (!session || !client) throw new Error('먼저 로그인해 주세요');
  const { error } = await client.rpc('save_my_profile', { p_name_en: nameEn, p_phone: phone, p_email: email, p_address: address }); if (error) throw new Error(idErr(error.message));
  return true;
}

// ── 구글(지메일)로 가입·로그인 (v1.101.0, 서버 설치문 27번. 12/06 하진 "지메일로 가입 안됨? 바로 연동해서") ──
// 처음이면 신청서(이름·영어 이름·연락처·메일·주소)를 적어 입사 신청(PM 승인 뒤 들어옴). 지금 멤버는 원래 방법으로 들어와 설정에서 [구글 계정 연결].
const gErr = m => /provider is not enabled|Unsupported provider|provider.*disabled/i.test(m) ? '서버에서 구글 로그인이 아직 꺼져 있어요. PM에게 말해 주세요'
  : /apply_member_google|Could not find the function/i.test(m) ? '서버에 구글 가입 기능이 아직 없어요. PM에게 서버 설치문 27번을 실행해 달라고 해 주세요'
  : /manual.?linking/i.test(m) ? '서버에서 계정 연결이 꺼져 있어요. PM에게 말해 주세요'
  : /identity.*already|already.*linked|identity_already_exists/i.test(m) ? '이 구글 계정은 이미 다른 로그인에 연결돼 있어요'
  : /nonce/i.test(m) ? '구글 확인이 어긋났어요. 버튼을 한 번 더 눌러 주세요' : idErr(m);
const gIdent = u => (u?.identities || []).find(i => i.provider === 'google');
/* 이 로그인에 연결된 지메일 ('' = 안 됨) */
export const googleLinked = () => { const i = gIdent(session?.user); return i ? (i.identity_data?.email || i.email || '') : ''; };
const keepGmail = async mail => { if (mail) await db.kvSetRaw('g:email', String(mail).toLowerCase()); };   /* 구글 캘린더 연결 때 이 계정을 바로 고름 */
/* → { ok: true, member } / { ok: false, status: 'pending'|'rejected' } / { ok: false, status: 'new', name, mail }
   'new'(처음 온 구글 계정)이면 로그인을 잠깐 들고 있다가 applyGoogle(입사 신청) 또는 dropGoogle(이미 멤버·취소) 중 하나를 꼭 부름 */
export async function loginWithGoogle(token, nonce) {
  const c = await getClient(); if (!c) throw new Error('서버 연결 설정이 아직 없어요');
  hold = true; let a, mail = '', u = {};
  try {
    const { data, error } = await c.auth.signInWithIdToken({ provider: 'google', token, nonce }); if (error) throw new Error(gErr(error.message));
    u = data.user || {}; mail = gIdent(u)?.identity_data?.email || u.email || '';
    a = await myApp(c).catch(async e => { await c.auth.signOut(); throw e; });
  } catch (e) { hold = false; throw e; }
  if (!a) { const md = u.user_metadata || {}; gNew = { name: String(md.full_name || md.name || '').slice(0, 40), mail }; return { ok: false, status: 'new', ...gNew }; }   /* hold 유지 */
  hold = false;
  await keepGmail(mail);
  return after(c, a, mail);
}
let gNew = null;
async function after(c, a, mail) {
  if (a.status === 'active' && a.live) return { ok: true, member: await enter(a) };
  if (a.status === 'active') { await c.auth.signOut(); throw new Error('쓸 수 있는 기간이 끝났어요. PM에게 물어봐 주세요'); }
  await db.kvSetRaw('me:pending', { name: a.name, status: a.status, at: a.applied_at, google: mail || true });
  await c.auth.signOut(); session = null;
  return { ok: false, status: a.status };
}
/* 처음 온 구글 계정 → 입사 신청. { ok:false, status:'pending' } 또는 { status:'member_gmail' }(지금 멤버의 지메일: 신청 안 하고 지움) */
export async function applyGoogle({ name = '', nameEn = '', phone = '', email = '', address = '' } = {}) {
  const c = await getClient(); if (!c || !gNew) throw new Error('구글 버튼을 다시 눌러 주세요');
  const g = gNew;
  if (!String(name || '').trim()) throw new Error('이름을 적어 주세요');
  try {
    const r = await c.rpc('apply_member_google', { p_name: String(name).trim().slice(0, 40), p_name_en: nameEn, p_phone: phone, p_email: email, p_address: address });
    if (r.error) throw new Error(gErr(r.error.message));
    const j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    if (j && j.status === 'member_gmail') { await dropGoogle(); return { ok: false, status: 'member_gmail' }; }
    const a = await myApp(c).catch(() => null) || { status: 'pending', name: name || g.name || g.mail, applied_at: new Date().toISOString() };
    gNew = null; hold = false; await keepGmail(g.mail);
    return after(c, a, g.mail);
  } catch (e) { await dropGoogle(); throw e; }
}
/* 처음 온 구글 계정을 안 쓰기로 함: 방금 생긴 빈 로그인을 서버에서 지우고 나감 */
export async function dropGoogle() {
  const c = await getClient(); gNew = null;
  try { if (c && session) await c.rpc('drop_google_signup'); } catch { }
  try { if (c) await c.auth.signOut({ scope: 'local' }); } catch { }
  session = null; hold = false;
}
/* 지금 멤버: 로그인한 채로 구글 계정을 붙임. 그다음부터 구글 버튼으로도 들어옴(기록은 같은 계정) */
export async function linkGoogle(token, nonce) {
  if (!session || !client) throw new Error('먼저 로그인해 주세요');
  const { data, error } = await client.auth.linkIdentity({ provider: 'google', token, nonce }); if (error) throw new Error(gErr(error.message));
  if (data?.session) session = data.session;
  else { const g = await client.auth.getUser(); if (g.data?.user) session = { ...session, user: g.data.user }; }
  const mail = googleLinked(); await keepGmail(mail);
  return mail;
}

export async function me() { if (!session) await ready(); return session ? await db.kvGet('me:member', null) : null; }
// 내 색·사진: 내 줄만 바꿀 수 있고, 같은 팀 기기들은 바로 다시 받아 감. null은 그대로 두라는 뜻, ''는 지우라는 뜻
export async function setProfile({ color = null, avatar = null } = {}) {
  if (!session) throw new Error('먼저 멤버 코드로 로그인해 주세요');
  const { data, error } = await client.rpc('set_my_profile', { p_color: color, p_avatar: avatar });
  if (error) throw new Error(/set_my_profile|schema cache|does not exist/i.test(error.message) ? '서버에 프로필 기능이 아직 없어요. 관리자에게 서버 설치문 15번을 실행해 달라고 해 주세요.' : koErr(error.message));
  const r = Array.isArray(data) ? data[0] : data, o = typeof r === 'string' ? JSON.parse(r) : r;
  await db.kvSetRaw('sync:roster', (await db.kvGet('sync:roster', [])).map(x => (x.id === o.id ? { ...x, color: o.color || '', avatar: o.avatar || '' } : x)));
  return o;
}
export async function isAdmin() { return !!(await me())?.is_admin; }
export async function listMembers() {
  const { data, error } = await client.rpc('list_members');
  if (error) throw new Error(koErr(error.message));
  return (data || []).map(x => (typeof x === 'string' ? JSON.parse(x) : x));
}
/* 프로젝트 이름이 바뀌면 단기 작업자에게 맡긴 프로젝트 이름도 같이 바꿈(관리자로 로그인한 기기에서만). 돌려주는 값: 바꾼 사람 이름, 못 바꿨으면 { todo: [이름] } */
export async function renameGuestProject(old, to) {
  const ros = (await db.kvGet('sync:roster', [])).filter(r => r.kind === 'guest' && (!r.projects || r.projects.includes(old)));   /* 예전 명단에는 맡은 프로젝트가 안 적혀 있어서, 없으면 서버에 물어봄 */
  if (!session || !(await isAdmin())) return ros.some(r => r.projects) ? { todo: ros.filter(r => r.projects).map(r => r.name) } : [];
  if (!ros.length) return [];
  const done = []; const all = await listMembers();
  for (const m of all) if (m.kind === 'guest' && (m.projects || []).includes(old)) { try { await saveMember({ ...m, projects: m.projects.map(x => (x === old ? to : x)) }); done.push(m.name); } catch { } }
  const left = ros.filter(r => r.projects).map(r => r.name).filter(n => !done.includes(n)); return left.length ? { todo: left, done } : done;
}
export async function saveMember(m) {
  const base = { p_id: m.id || null, p_code: m.code, p_name: m.name, p_role: m.role || '', p_gmail: m.gmail || '', p_is_admin: !!m.is_admin, p_active: m.active !== false };
  const guest = m.kind === 'guest';
  let { data, error } = await client.rpc('admin_save_member', { ...base, p_kind: guest ? 'guest' : 'member', p_until: m.until || null, p_projects: guest ? (m.projects || []) : [] });
  if (error && /Could not find the function|schema cache|does not exist/i.test(error.message)) {   /* 서버에 16번이 아직 없음 */
    if (guest || m.until) throw new Error('서버에 단기 작업자 기능이 아직 없어요. 설정의 서버 설치문(16번)을 Supabase에서 한 번 실행해 주세요.');
    ({ data, error } = await client.rpc('admin_save_member', base));
  }
  if (error) throw new Error(/duplicate|unique/i.test(error.message) ? '이미 쓰는 코드예요' : koErr(error.message));
  return data;
}
export function newCode() {
  const A = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const r = crypto.getRandomValues(new Uint8Array(5));
  return [...r].map(x => A[x % A.length]).join('');
}
// 팀원 이름 (공유 팀 공간의 멤버)
export async function teammates() {
  const sp = await db.kvGet('sync:spaces', []);
  const out = new Map();
  sp.forEach(s => s.members.forEach(m => out.set(m.user, m.name)));
  return [...out].map(([user, name]) => ({ user, name }));
}

// ── 로그인 (이메일, 예비) ──
export async function signUp(email, password) {
  const c = await getClient(); if (!c) throw new Error('먼저 Supabase 주소와 키를 넣어 주세요');
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw new Error(koErr(error.message));
  if (!data.session) return { confirm: true };
  await afterLogin(); return { confirm: false };
}
export async function signIn(email, password) {
  const c = await getClient(); if (!c) throw new Error('먼저 Supabase 주소와 키를 넣어 주세요');
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(koErr(error.message));
  await afterLogin();
}
async function afterLogin() {
  const { data } = await client.auth.getSession(); session = data.session;
  startP = null; await start();
}
// ── 팀 공용 AI 키 ──
// 관리자 기기에 직접 넣은 키는 서버에 올리고(설정에서 끌 수 있음), 다른 기기·팀원은 로그인만 하면 받아서 씀.
// 이 기기에 직접 넣은 키가 있으면 그 키를 그대로 씀. 키 값은 화면·기록에 남기지 않음.
const GK = 'secret:gemini';
export async function teamKey() {
  if (!session || !client) return { ok: false };
  try {
    const mine = (await db.kvGet(GK, '')) || '', fromTeam = !!(await db.kvGet('me:aiteam', false));
    const { data, error } = await client.rpc('team_secret', { p_k: 'gemini' }); if (error) return { ok: false, error: error.message };
    const team = typeof data === 'string' ? data : '';
    if (mine && !fromTeam) {
      if ((await isAdmin()) && (await db.kvGet('me:aishare', true)) !== false) {
        if (team !== mine) { const r = await client.rpc('admin_set_team_secret', { p_k: 'gemini', p_v: mine }); if (r.error) return { ok: false, error: r.error.message }; }
        return { ok: true, shared: true, own: true };
      }
      return { ok: true, own: true, team: !!team };
    }
    if (team) {
      if (team !== mine) { await db.kvSetRaw(GK, team); await db.kvSetRaw('ai:model', ''); }
      await db.kvSetRaw('me:aiteam', true);
      if (team !== mine) window.dispatchEvent(new CustomEvent('hajin:ai-key'));
      return { ok: true, team: true, got: team !== mine };
    }
    if (fromTeam) { await db.kvSetRaw(GK, ''); await db.kvSetRaw('me:aiteam', false); window.dispatchEvent(new CustomEvent('hajin:ai-key')); } /* 팀 키가 없어지면 받아 둔 것도 지움 */
    return { ok: true, team: false };
  } catch (e) { return { ok: false, error: e.message }; }
}
// 관리자: 내 키를 팀이 같이 쓸지
export async function setShareKey(on) {
  await db.kvSetRaw('me:aishare', !!on);
  if (!session || !client || !(await isAdmin())) return { ok: false };
  if (on) return teamKey();
  const r = await client.rpc('admin_set_team_secret', { p_k: 'gemini', p_v: '' });
  return { ok: !r.error };
}
export async function aiKeyInfo() { return { fromTeam: !!(await db.kvGet('me:aiteam', false)), share: (await db.kvGet('me:aishare', true)) !== false, admin: await isAdmin(), signedIn: !!session, hasServer: !!(await config()).url }; }

export async function signOut() {
  if (!client) return;
  await client.auth.signOut(); session = null; await db.kvSetRaw('me:member', null); await db.kvSetRaw('sync:hidden', null); await db.kvSetRaw('me:ended', false); GUEST = null; set({ status: 'signedout' });
}
function koErr(m = '') {
  if (/Invalid login/i.test(m)) return '이메일이나 비밀번호가 맞지 않아요';
  if (/not confirmed/i.test(m)) return '메일함에서 가입 확인 링크를 먼저 눌러 주세요';
  if (/already registered|already exists/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요';
  if (/at least 6/i.test(m)) return '비밀번호는 6자 이상이어야 해요';
  if (/Failed to fetch|NetworkError/i.test(m)) return '인터넷 연결을 확인해 주세요';
  if (/Could not find the function|function .* does not exist/i.test(m)) return '서버 설정이 아직 안 됐어요 (SQL 실행 필요)';
  if (/permission denied|42501/i.test(m)) return '서버가 이 기록을 열어 주지 않았어요. 관리자가 서버 설정 SQL(표 권한)을 한 번 실행해야 해요';
  if (/JWT expired|invalid JWT|session.*(missing|expired)/i.test(m)) return '로그인이 오래돼서 풀렸어요. 다시 로그인해 주세요';
  if (/row-level security|violates/i.test(m)) return '등록된 멤버만 쓸 수 있어요. 관리자에게 코드를 받아 주세요';
  if (/relation .* does not exist|schema cache/i.test(m)) return '서버 테이블이 아직 없어요. 설정의 SQL을 Supabase에서 한 번 실행해 주세요';
  return m;
}

// ── 한 번 맞추기: 내려받기 → 올리기 ──
let hold = false;   /* 아이디 로그인·입사 신청 중: 승인 여부를 알기 전에는 맞추지 않음 */
export async function syncNow() {
  if (!session || !client || hold) return state;
  if (busy) { pendingAgain = true; return busy; }
  if (!navigator.onLine) { set({ status: 'offline', error: '', fails: 0 }); return state; }
  busy = (async () => {
    set({ status: 'syncing' });   /* 지난번 문제 글은 성공할 때까지 남겨 둠 (맞추는 동안 안내가 깜빡이지 않게) */
    const once = async () => {
      const pulled = await pull();
      try { await dmPull(); } catch { }
      const pushed = await push();
      set({ status: 'idle', error: '', last: new Date().toISOString(), pulled, pushed, fails: 0 });
      if (pulled) window.dispatchEvent(new CustomEvent('hajin:remote', { detail: { pulled } }));
    };
    try {
      try { await once(); }
      catch (e) {
        /* 오래 닫아 뒀다 열면 로그인 표가 낡아 있을 수 있음: 한 번 새로 받아서 다시 해 봄 */
        if (!/JWT expired|invalid JWT|PGRST301/i.test(`${e?.code || ''} ${e?.message || ''}`)) throw e;
        const r = await client.auth.refreshSession(); if (r.error || !r.data?.session) throw e;
        session = r.data.session; await once();
      }
    } catch (e) {
      set({ status: 'error', error: koErr((e && e.message) || (e ? String(e) : '잠깐 맞추지 못했어요. 곧 다시 해 볼게요')), fails: state.fails + 1 });
    } finally {
      busy = null;
      if (pendingAgain) { pendingAgain = false; schedulePull(); }
    }
    return state;
  })();
  return busy;
}

async function teamSpaces() {
  const teams = await db.list('teams', { includeDeleted: true });
  const m = {}; teams.forEach(t => t.space && (m[t.id] = t.space));
  return m;
}
// 이 항목이 어느 팀 공간으로 가야 하는지 (없으면 개인)
const GUEST_COLS = new Set(['tasks', 'events', 'meetings', 'notes', 'docs', 'refs', 'figmafiles']);
let GUEST = null;   /* 단기 작업자면 { projects: [...] } */
export async function loadGuest() { const m = await db.kvGet('me:member', null); GUEST = m && m.kind === 'guest' ? { projects: m.projects || [] } : null; return GUEST; }
export const guestCanShare = (it, g = GUEST) => !g || it.col === 'gripes' || (GUEST_COLS.has(it.col) && !!it.project && g.projects.includes(it.project));   /* 불편 접수는 단기 작업자도 보냄(자기 것만 다시 읽음) */
/* 기간이 끝난 단기 작업자 기기에서는 받아 둔 팀 기록을 지움 (내가 따로 적은 내 기록은 그대로) */
async function dropTeamCopies() { for (const it of await db.allItems()) if (SHARE_COLS.has(it.col) && (it.team || it.space) && it.col !== '_kv') await db.purge(it.id); await db.kvSetRaw('sync:roster', []); }
/* 볼 수 있는 범위가 바뀌는 사람(단기 작업자)은 서버가 "이제 안 보여요"를 따로 알려 주지 않음. 그래서 가끔 통째로 다시 받아, 서버에 안 보이는 남의 팀 기록을 이 기기에서 치움.
   내가 쓴 것, 아직 못 올린 것, 서버가 거절한 것은 지우지 않음 */
let fullNext = false, guestFullAt = 0; const GUEST_FULL_MS = 10 * 60 * 1000;
export const refreshAll = () => { guestFullAt = 0; };
async function dropUnseen(spaceId, seen) {
  const tmap = await teamSpaces(), myName = await db.kvGet('name', ''), was = await db.kvGet('me:was', []);   /* 올린 사람(by)에는 이 이름이 적힘 */ let n = 0;
  for (const it of await db.allItems()) {
    if (it.col === '_kv' || !SHARE_COLS.has(it.col) || it.dirty || it.syncDenied || seen.has(it.id)) continue;
    if ((it.col === 'teams' ? it.space : (it.team && tmap[it.team])) !== spaceId) continue;
    if (it.by && (it.by === myName || was.includes(it.by)) && it.col !== 'audit') continue;
    await db.purge(it.id); n++;
  }
  return n;
}
/* 프로젝트 멤버끼리만 보기(setup.sql 20번): 내가 못 보게 된 줄(멤버에서 빠진 프로젝트의 것, 남의 불편 접수)은 서버가 번호만 알려 줌 → 이 기기에 받아 둔 것을 치움.
   전에 못 보던 번호가 목록에서 빠졌으면(멤버로 들어감, 프로젝트가 팀 전체로 열림) 예전 줄을 받아야 하니 통째로 다시 맞춤. 아직 못 올린 내 수정은 안 지움. 옛 서버(함수 없음)면 아무것도 안 함 */
async function scopeCheck() {
  if (GUEST) return 0;
  const had = (await db.kvGet('sync:hidden', null)) || { h: '', ids: [] }; let r;
  try { const { data, error } = await client.rpc('hidden_ids', { p_have: had.h || '' }); if (error) return 0; r = typeof data === 'string' ? JSON.parse(data) : data; } catch { return 0; }
  if (!r || !Array.isArray(r.ids)) return 0;
  const now = new Set(r.ids); let n = 0;
  if ((had.ids || []).some(id => !now.has(id))) fullNext = true;
  for (const id of r.ids) { const it = await db.get(id); if (it && !it.dirty && !it.syncDenied && it.col !== '_kv' && SHARE_COLS.has(it.col) && (it.team || it.space)) { await db.purge(id); n++; } }
  await db.kvSetRaw('sync:hidden', { h: r.h || '', ids: r.ids });
  return n;
}
/* 프로젝트 이름을 지을 때: 내가 못 보는 프로젝트가 같은 이름을 쓰고 있으면 false (서버도 막음). 로그인 안 했거나 못 물어보면 true */
export async function projectNameFree(name) {
  if (!client || !session) return true;
  try { const { data, error } = await client.rpc('project_name_free', { p_name: String(name || '').trim() }); return error ? true : data !== false; } catch { return true; }
}
/* 서버가 거절해서 못 올린 것: 다시 쓸 수 있게 되면(코드가 다시 살아남, 맡은 프로젝트가 늘어남) 한 번 더 올려 봄 */
async function retryDenied() { for (const it of await db.allItems()) { if (it.syncDenied) { const { syncDenied, ...x } = it; await db.putRaw({ ...x, dirty: true }); } else if (it.shareLater && !it.deleted) { const { shareLater, ...x } = it; await db.putRaw({ ...x, team: 'team-main', dirty: true, updatedAt: new Date().toISOString() }); } } }   /* shareLater: 단기 작업자가 코드가 멈춘 동안 맡은 프로젝트에 적은 것 */
export function spaceFor(it, tmap) {
  if (!SHARE_COLS.has(it.col)) return null;
  if (GUEST && !guestCanShare(it)) return null;
  if (it.col === 'teams') return it.space || null;
  return (it.team && tmap[it.team]) || null;
}
const row = it => { const { dirty, sharedMembers, syncDenied, shareLater, ...data } = it; return { id: it.id, col: it.col, data, deleted: !!it.deleted, updated_at: it.updatedAt || new Date().toISOString() }; };

async function push() {
  const dirty = await db.dirtyItems();
  if (!dirty.length) return 0;
  const tmap = await teamSpaces();
  const mine = [], shared = [];
  for (const it of dirty) {
    const sp = spaceFor(it, tmap);
    if (sp) shared.push({ ...row(it), space: sp }); else mine.push({ ...row(it), owner: session.user.id });
  }
  for (let i = 0; i < mine.length; i += CHUNK) {
    const { error } = await client.from('items').upsert(mine.slice(i, i + CHUNK), { onConflict: 'owner,id' });
    if (error) throw error;
  }
  const denied = new Set();
  for (let i = 0; i < shared.length; i += CHUNK) {
    const part = shared.slice(i, i + CHUNK);
    const { error } = await client.from('space_items').upsert(part, { onConflict: 'space,id' });
    if (!error) continue;
    if (!/row-level security|permission denied|42501/i.test(`${error.code || ''} ${error.message || ''}`)) throw error;
    // 권한이 없는 줄 하나 때문에 전체가 멈추지 않게: 하나씩 올리고, 막힌 것은 건너뜀
    for (const one of part) { const r1 = await client.from('space_items').upsert([one], { onConflict: 'space,id' }); if (r1.error) { if (/row-level security|permission denied|42501/i.test(`${r1.error.code || ''} ${r1.error.message || ''}`)) denied.add(one.id); else throw r1.error; } }
  }
  // 올리는 동안 또 고친 건 dirty 유지
  for (const it of dirty) {
    const cur = await db.get(it.id);
    if (cur && cur.updatedAt === it.updatedAt && cur.dirty) await db.putRaw({ ...cur, dirty: false, ...(denied.has(it.id) ? { syncDenied: true } : {}) });
  }
  return dirty.length;
}

async function apply(r, space) {
  r = { ...r, updated_at: new Date(r.updated_at).toISOString() }; // 서버 형식(+00:00) → 앱 형식(Z)
  // 팀 공간에서는 공유하는 종류만 받음. 설정(_kv)이나 내 개인 기록을 남이 덮어쓰지 못하게
  if (space && !SHARE_COLS.has(r.col)) return false;
  const cur = await db.get(r.id);
  if (space && cur && (cur.col !== r.col || !SHARE_COLS.has(cur.col))) return false;
  /* 같은 번호의 줄이 다른 곳(팀 공간 ↔ 내 개인 기록)에서 올 때: 팀 일정을 '나만 보기'로 돌리면 팀 공간에는 "지움" 줄이 남고 내 기록에 산 줄이 생김.
     내 기록이 지금 사는 곳이 아닌 데서 온 줄은, 지움 표시이거나 내 것보다 옛것이면 받지 않음 (안 그러면 팀 쪽 지움 줄이 내 일정을 숨김: 11/29 충주 버스 일정) */
  if (cur && r.col !== 'teams' && r.col !== '_kv') { const home = spaceFor(cur, TMAP) || null; if (home !== (space || null) && (r.deleted || !(r.updated_at > (cur.updatedAt || '')))) return false; }
  if (cur && cur.dirty && (cur.updatedAt || '') > r.updated_at) return false; // 아직 안 올린 내 수정이 더 최근이면 내 것을 둠. 이미 올린 건 서버 것을 따라 기기 시계가 달라도 맞춰짐
  if (cur && !cur.dirty && cur.updatedAt === r.updated_at && !!cur.deleted === r.deleted) return false;
  const item = db.clean({ ...r.data, id: r.id, col: r.col, deleted: r.deleted, updatedAt: r.updated_at, dirty: false }); if (!item) return false;
  if (space && r.col === 'teams') { item.space = space; if (cur?.sharedMembers) item.sharedMembers = cur.sharedMembers; }
  await db.putRaw(item);
  if (!space && r.col === '_kv' && item.key && db.SYNC_KV.includes(item.key)) await db.kvSetRaw(item.key, item.deleted ? null : item.value);
  return true;
}

const EPOCH = '1970-01-01T00:00:00Z';
let TMAP = {};   /* 팀 → 공간. 한 번 맞출 때마다 새로 읽음 (apply 가 줄마다 다시 읽지 않게) */
async function pullTable(table, filterCol, filterVal, curKey, space, seen = null) {
  const saved = await db.kvGet(curKey, EPOCH); let n = 0;
  /* 첫 장은 지난번 자리보다 5초 앞에서부터: 두 기기가 거의 동시에 올리면 서버에 늦게 적힌 줄이 시각은 더 이를 수 있어서, 그런 줄을 놓치지 않게 겹쳐 읽음(같은 줄은 apply가 건너뜀).
     seen을 주면 처음부터 통째로 다시 받으며 서버에 있는 id를 모음 */
  let cursor = seen ? EPOCH : saved; const t = Date.parse(saved);
  if (!seen && saved !== EPOCH && !isNaN(t)) cursor = new Date(t - 5000).toISOString();
  for (; ;) {
    let q = client.from(table).select('id,col,data,deleted,updated_at,server_at').gt('server_at', cursor).order('server_at', { ascending: true }).limit(500);
    if (filterCol) q = q.eq(filterCol, filterVal);
    const { data, error } = await q;
    if (error) throw error;
    for (const r of data) { if (seen && !r.deleted) seen.add(r.id); if (await apply(r, space)) n++; }
    if (data.length) { cursor = data[data.length - 1].server_at; if (!(Date.parse(cursor) < Date.parse(saved))) await db.kvSetRaw(curKey, cursor); }
    if (data.length < 500) break;
  }
  return n;
}

async function pull() {
  TMAP = await teamSpaces();
  /* 한 번만: 예전 판에서 팀 쪽 지움 줄에 가려진 내 기록을 되살리려고 내 개인 기록을 처음부터 다시 받음 */
  if (!(await db.kvGet('me:repair1', false))) { await db.kvSetRaw('sync:cur:' + session.user.id, EPOCH); await db.kvSetRaw('me:repair1', true); }
  let n = await pullTable('items', 'owner', session.user.id, 'sync:cur:' + session.user.id, null);
  // 내가 속한 팀 공간
  const { data: mem, error } = await client.from('space_members').select('space,user_id,name,spaces(id,name,code)').order('joined_at');
  if (error) throw error;
  const spaces = {};
  for (const m of mem) { const s = spaces[m.space] ||= { id: m.space, name: m.spaces?.name, code: m.spaces?.code, members: [] }; s.members.push({ user: m.user_id, name: m.name || '팀원' }); }
  await db.kvSetRaw('sync:spaces', Object.values(spaces));
  try { const { data: ros, error: rerr } = await client.rpc('list_members'); if (ros && !rerr) { const all = ros.map(x => (typeof x === 'string' ? JSON.parse(x) : x));
      const next = all.filter(x => x.active && !x.ended).map(x => ({ id: x.id, name: x.name, role: x.role, gmail: x.gmail, user: x.user_id, color: x.color || '', avatar: x.avatar || '', ...(x.name_en ? { nameEn: x.name_en } : {}), ...(x.phone ? { phone: x.phone } : {}), ...(x.email ? { email: x.email } : {}), ...(x.address ? { address: x.address } : {}), ...(x.kind === 'guest' ? { kind: 'guest', projects: x.projects || [] } : {}), ...(x.until ? { until: x.until } : {}) }));
      const meM = await db.kvGet('me:member', null);
      /* 로그인했는데 명단이 비어서 오면: 코드가 멈췄거나 쓸 수 있는 기간이 끝난 것 */
      const ended = !!meM && !all.length; if (ended !== !!(await db.kvGet('me:ended', false))) { await db.kvSetRaw('me:ended', ended); n++; if (ended && meM.kind === 'guest') await dropTeamCopies().catch(() => { }); if (!ended) { fullNext = true; await retryDenied().catch(() => { }); } }
      if (!ended) {
        const before = JSON.stringify(await db.kvGet('sync:roster', [])); await db.kvSetRaw('sync:roster', next);
        const mine = meM && all.find(x => x.id === meM.id);
        if (mine) { const want = { name: mine.name, role: mine.role, is_admin: !!mine.is_admin, kind: mine.kind || 'member', until: mine.until || null, projects: mine.projects || [] }, had = { name: meM.name, role: meM.role, is_admin: !!meM.is_admin, kind: meM.kind || 'member', until: meM.until || null, projects: meM.projects || [] };
          if (JSON.stringify(want) !== JSON.stringify(had)) { await db.kvSetRaw('me:member', { ...meM, ...want }); if (want.kind !== had.kind || JSON.stringify(want.projects) !== JSON.stringify(had.projects)) { fullNext = true; await retryDenied().catch(() => { }); }   /* 볼 수 있는 범위가 바뀜 → 통째로 다시 맞춤 */ if (mine.name !== meM.name) { await db.kvSetRaw('me:was', [...new Set([...(await db.kvGet('me:was', [])), await db.kvGet('name', ''), meM.name].filter(Boolean))].slice(-8));   /* 예전 이름으로 올린 것도 내 것으로 알아보게 */ await db.kvSet('name', mine.name.length === 3 ? mine.name.slice(1) : mine.name); } await loadGuest(); try { (await import('./admin.js')).clearCache(); } catch { } n++; } }
        if (before !== JSON.stringify(next)) n++;   /* 이름·역할·색·사진이 바뀌면 화면을 다시 그림. 이름과 역할은 관리자가 정한 것을 따름 */
      } } } catch { }
  n += await scopeCheck();
  for (const s of Object.values(spaces)) {
    if (!s.members.some(m => m.user === session.user.id)) continue;
    const full = fullNext || (!!GUEST && Date.now() - guestFullAt > GUEST_FULL_MS), seen = full ? new Set() : null;
    n += await pullTable('space_items', 'space', s.id, 'sync:cur:space:' + s.id, s.id, seen);
    if (seen && GUEST) n += await dropUnseen(s.id, seen);
    // 팀 기록에 공간 멤버·코드 붙이기 (기기 표시용, 올리지 않음)
    for (const t of (await db.list('teams')).filter(t => t.space === s.id)) {
      const same = JSON.stringify(t.sharedMembers || []) === JSON.stringify(s.members) && t.code === s.code;
      if (!same) { await db.putRaw({ ...t, sharedMembers: s.members, code: s.code }); n++; }
    }
  }
  if (GUEST) guestFullAt = Date.now(); fullNext = false;
  return n;
}

// ── 팀 공유 ──
export async function shareTeam(team) {
  if (!session) throw new Error('먼저 설정에서 동기화 로그인을 해 주세요');
  const me = await db.kvGet('name', '하진');
  const { data, error } = await client.rpc('create_space', { p_name: team.name, p_my_name: me });
  if (error) throw new Error(koErr(error.message));
  const s = Array.isArray(data) ? data[0] : data;
  await db.put('teams', { ...team, space: s.id, code: s.code });
  // 이미 있던 팀 일정·조율·할 일도 공간으로 올림
  for (const col of ['events', 'polls', 'pollvotes', 'tasks']) for (const x of await db.list(col)) if (x.team === team.id) await db.put(col, x);
  await syncNow();
  return s.code;
}
export async function joinTeam(code) {
  if (!session) throw new Error('먼저 설정에서 동기화 로그인을 해 주세요');
  const me = await db.kvGet('name', '하진');
  const { data, error } = await client.rpc('join_space', { p_code: code, p_my_name: me });
  if (error) throw new Error(koErr(error.message));
  const s = Array.isArray(data) ? data[0] : data;
  await syncNow();
  return s;
}
export async function leaveTeam(team) {
  if (!session || !team.space) return;
  await client.from('space_members').delete().eq('space', team.space).eq('user_id', session.user.id);
  for (const col of ['teams', 'events', 'polls', 'pollvotes', 'tasks']) for (const x of await db.list(col)) if (x.id === team.id || x.team === team.id) await db.putRaw({ ...x, deleted: true, dirty: false });
}

export const enabled = () => !!session;
// 로그인돼 있을 때만 서버 연결을 내줌 (푸시 알림 등록 같은 작은 일에 씀)
export const raw = async () => (session && client ? client : null);
// 레퍼런스 이미지 → 팀 저장소 (무료 1GB). 로그인 안 했거나 실패하면 null (그땐 기기에만 저장)
export async function uploadImage(blob) {
  if (!session || !client) return null;
  const ext = (blob.type.split('/')[1] || 'webp').replace('jpeg', 'jpg');
  const path = `${session.user.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await client.storage.from('refs').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
  if (error) return null;
  return client.storage.from('refs').getPublicUrl(path).data.publicUrl;
}
// 공유를 끈 항목: 팀 공간에서는 지운 것으로 표시 (내 쪽 기록은 그대로)
export async function unshare(it) {
  if (!session || !it?.team) return;
  const sp = spaceFor(it, await teamSpaces());
  if (!sp) return;
  await client.from('space_items').upsert([{ ...row({ ...it, deleted: true }), space: sp }], { onConflict: 'space,id' });
}

// 실시간 방 (DB를 거치지 않는 즉시 전달: 마인드맵 회의에서 서로의 움직임을 바로 보기)
export function room(name, onMsg) {
  if (!client || !session) return null;
  try {
    const ch = client.channel('room-' + name, { config: { broadcast: { self: false } } });
    ch.on('broadcast', { event: 'm' }, p => { try { onMsg(p.payload); } catch { } }).subscribe();
    return { send: payload => { try { ch.send({ type: 'broadcast', event: 'm', payload }); } catch { } }, close: () => { try { client.removeChannel(ch); } catch { } } };
  } catch { return null; }
}

// ── 개인 메신저 (dms 테이블: 보낸 사람·받는 사람만 읽을 수 있음) ──
async function dmStore(rows, live = false) {
  const my = (await me())?.id; if (!my) return 0; let n = 0, seen = 0;
  const roster = await db.kvGet('sync:roster', []);
  for (const r of rows || []) {
    if (!r?.id || (r.from_member !== my && r.to_member !== my)) continue;
    const had = await db.get('dm-' + r.id);
    const mine = r.from_member === my, other = mine ? r.to_member : r.from_member;
    if (r.gone_at || (mine ? r.hid_from : r.hid_to)) { if (had) { await db.purge(had.id); seen++; } continue; }   /* 지워졌거나 내 화면에서 숨긴 말 */
    const it = { id: 'dm-' + r.id, col: 'dms', sid: r.id, mine, other, otherName: roster.find(x => x.id === other)?.name || '멤버', body: r.body, meta: r.meta || {}, readAt: r.read_at || had?.readAt || '', createdAt: r.created_at, updatedAt: r.created_at, deleted: false, dirty: false };
    await db.putRaw({ ...(had || {}), ...it, handled: had?.handled });
    if (had && ((mine && !had.readAt && it.readAt) || JSON.stringify(had.meta || {}) !== JSON.stringify(it.meta))) seen++;   /* 읽음이나 반응이 바뀌어 있으면 화면에 알림 */
    if (!had) { n++; if (!mine) window.dispatchEvent(new CustomEvent('hajin:dm', { detail: { item: it, live } })); }
  }
  if (seen) window.dispatchEvent(new CustomEvent('hajin:dmread'));   /* 다시 받아 온 줄에 읽음이 찍혀 있으면 화면에 알림 */
  return n;
}
// 내가 보낸 말을 상대가 읽었다는 소식 반영. 바뀐 게 있으면 메신저 화면이 다시 그리게 알림
async function dmSeen(rows) {
  let n = 0;
  for (const r of rows || []) { if (!r?.id || !r.read_at) continue; const had = await db.get('dm-' + r.id); if (had && !had.readAt) { await db.putRaw({ ...had, readAt: r.read_at }); n++; } }
  if (n && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('hajin:dmread'));
  return n;
}
// 이미 받은 말이 바뀐 소식: 읽음, 지움(두 사람 모두에게서), 내 화면에서 숨김, 반응. 이 기기에 없는 말은 건너뜀
async function dmChanged(rows) {
  const my = (await me())?.id; if (!my) return 0; let n = 0;
  for (const r of rows || []) {
    if (!r?.id) continue; const had = await db.get('dm-' + r.id); if (!had) continue;
    const mine = r.from_member === my;
    if (r.gone_at || (mine ? r.hid_from : r.hid_to)) { await db.purge(had.id); n++; continue; }
    const next = { ...had }; let ch = false;
    if (r.read_at && !had.readAt) { next.readAt = r.read_at; ch = true; }
    if (r.meta && JSON.stringify(r.meta) !== JSON.stringify(had.meta || {})) { next.meta = r.meta; ch = true; }
    if (ch) { await db.putRaw(next); n++; }
  }
  if (n && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('hajin:dmread'));
  return n;
}
export async function dmPull() {
  if (!client || !session || !(await me())) return 0;
  const cur = await db.kvGet('sync:dmCursor', '1970-01-01T00:00:00Z');
  const back = new Date(new Date(cur).getTime() - 5 * 60 * 1000).toISOString(); // 보낸 기기 시계가 조금 느려도 빠뜨리지 않게 5분 겹쳐서 받음 (같은 건 id로 걸러짐)
  const { data, error } = await client.from('dms').select('*').gt('created_at', back).order('created_at').limit(500);
  if (error) { if (/does not exist|schema cache/i.test(error.message)) return 0; throw new Error(koErr(error.message)); }
  const n = await dmStore(data);
  if (data?.length) await db.kvSetRaw('sync:dmCursor', data[data.length - 1].created_at);
  try {   /* 읽음 소식: 실시간을 놓쳤어도 여기서 따라잡음 */
    const my = (await me()).id; const rc = await db.kvGet('sync:dmReadCursor', '1970-01-01T00:00:00Z');
    const { data: seen } = await client.from('dms').select('id,read_at').eq('from_member', my).gt('read_at', rc).order('read_at').limit(500);
    if (seen?.length) { await dmSeen(seen); await db.kvSetRaw('sync:dmReadCursor', seen[seen.length - 1].read_at); }
  } catch { }
  try {   /* 지움·숨김·반응 소식 (서버에 17번 설정이 있을 때만) */
    const cc = await db.kvGet('sync:dmChangeCursor', '1970-01-01T00:00:00Z');
    const { data: ch, error: e2 } = await client.from('dms').select('id,from_member,to_member,meta,read_at,gone_at,hid_from,hid_to,changed_at').gt('changed_at', cc).order('changed_at').limit(500);
    if (!e2 && ch?.length) { await dmChanged(ch); await db.kvSetRaw('sync:dmChangeCursor', ch[ch.length - 1].changed_at); }
  } catch { }
  return n;
}
export async function dmSend(toId, body, meta = {}, id = '') {
  const my = (await me())?.id; if (!client || !session || !my) throw new Error('멤버 코드로 로그인해야 메시지를 보낼 수 있어요');
  const row = { id: id || crypto.randomUUID(), from_member: my, to_member: toId, body: String(body).slice(0, 4000), meta }; // 보낸 시각은 서버가 찍음
  const { error } = await client.from('dms').insert(row);
  if (error && error.code !== '23505' && !/duplicate key/i.test(error.message || '')) throw new Error(koErr(error.message));   /* 같은 id가 이미 있으면 앞서 보낸 것이 들어간 것 (다시 보내기) */
  await dmStore([{ ...row, created_at: new Date().toISOString() }]);   /* 서버 시각을 받기 전까지는 이 기기 시각으로: 안 그러면 방금 보낸 말이 시각 없이 대화 맨 위로 올라감 */
  return row;
}
export async function dmRead(otherId) {
  const my = (await me())?.id; if (!client || !session || !my) return;
  const now = new Date().toISOString();
  for (const d of (await db.list('dms')).filter(d => !d.mine && d.other === otherId && !d.readAt)) await db.putRaw({ ...d, readAt: now });
  try { await client.from('dms').update({ read_at: now }).eq('to_member', my).eq('from_member', otherId).is('read_at', null); } catch { }
}

// 메신저로 주고받는 파일: 두 사람만 읽는 저장소(chat). 폴더 이름은 두 멤버 id를 차례대로 이은 것 (서버가 그 안에 내 id가 있는지 봄)
const ROOM_DIR = 'room-team';   /* 팀 전체 방의 파일 폴더(서버 23번). 두 사람 대화는 두 멤버 id를 이은 이름 */
const chatDir = (my, o) => o === ROOM_DIR ? ROOM_DIR : [my, o].sort().join('_');
export async function chatPut(otherId, blob, name = '') {
  const my = (await me())?.id; if (!client || !session || !my) throw new Error('멤버 코드로 로그인해야 파일을 보낼 수 있어요');
  const ext = ((String(name).match(/\.([A-Za-z0-9]{1,8})$/) || [])[1] || (blob.type.split('/')[1] || 'bin').replace('jpeg', 'jpg')).toLowerCase();
  const path = `${chatDir(my, otherId)}/${crypto.randomUUID()}.${ext}`;
  const { error } = await client.storage.from('chat').upload(path, blob, { contentType: blob.type || 'application/octet-stream', cacheControl: '31536000', upsert: false });
  if (error) throw new Error(/bucket not found/i.test(error.message || '') || (otherId === ROOM_DIR && /row-level security|unauthorized/i.test(error.message || '')) ? '서버 설정이 예전 것이라 파일을 보낼 수 없어요' : /exceeded|too large|maximum allowed/i.test(error.message || '') ? '파일이 너무 커요. 10MB까지 보낼 수 있어요' : koErr(error.message));
  return path;
}
export async function chatGet(path) {
  if (!client || !session) throw new Error('로그인해야 파일을 볼 수 있어요');
  const { data, error } = await client.storage.from('chat').download(path);
  if (error || !data) throw new Error('파일을 받지 못했어요. 지워졌을 수 있어요');
  return data;
}
// 공유 드라이브: 팀 멤버만 읽는 저장소(drive). 폴더·파일 목록은 팀 기록(dfolders·dfiles)이고 여기에는 파일 알맹이만 둠 (한 파일 50MB까지)
const driveErr = m => /bucket not found/i.test(m || '') ? '서버 설정이 예전 것이라 드라이브를 쓸 수 없어요' : /exceeded|too large|maximum allowed/i.test(m || '') ? '파일이 너무 커요. 한 파일에 50MB까지 올릴 수 있어요' : /row-level security|unauthorized/i.test(m || '') ? '이 계정은 드라이브에 올리거나 고칠 수 없어요' : koErr(m);
const drivePath = name => `f/${crypto.randomUUID()}.${((String(name).match(/\.([A-Za-z0-9]{1,8})$/) || [])[1] || 'bin').toLowerCase()}`;
export async function drivePut(blob, name = '', onProgress = null) {
  if (!client || !session || !(await me())) throw new Error('멤버 코드로 로그인해야 드라이브에 올릴 수 있어요');
  const path = drivePath(name);
  /* 진행 %가 필요하면 저장소 주소로 직접 보냄(라이브러리의 올리기는 진행을 안 알려 줌). 같은 주소·같은 로그인 표라 규칙은 똑같음 */
  if (onProgress) {
    const c = await config(), tok = await accessToken();
    await new Promise((res, rej) => { const x = new XMLHttpRequest(); x.open('POST', c.url.replace(/\/+$/, '') + '/storage/v1/object/drive/' + path);
      x.setRequestHeader('Authorization', 'Bearer ' + tok); x.setRequestHeader('apikey', c.key); x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream'); x.setRequestHeader('cache-control', 'max-age=3600'); x.setRequestHeader('x-upsert', 'false');
      x.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = () => { if (x.status >= 200 && x.status < 300) return res(); let m = ''; try { const j = JSON.parse(x.responseText); m = j.message || j.error || ''; } catch { } rej(new Error(driveErr(m || (x.status === 413 ? 'too large' : 'HTTP ' + x.status)))); };
      x.onerror = () => rej(new Error('올리다가 연결이 끊겼어요. 다시 해 주세요')); x.onabort = () => rej(new Error('올리기를 멈췄어요'));
      x.send(blob); });
    return path;
  }
  const { error } = await client.storage.from('drive').upload(path, blob, { contentType: blob.type || 'application/octet-stream', cacheControl: '3600', upsert: false });
  if (error) throw new Error(driveErr(error.message));
  return path;
}
// 잠깐 쓰는 주소(미리 보기·내려받기)와 바깥 공유용 주소(초 단위 기한) 둘 다 이걸로 만듦. download를 주면 그 이름으로 내려받아짐
export async function driveUrl(path, seconds = 3600, download = '') {
  if (!client || !session) throw new Error('로그인해야 드라이브 파일을 열 수 있어요');
  const { data, error } = await client.storage.from('drive').createSignedUrl(path, seconds);
  if (error || !data || !data.signedUrl) throw new Error('파일 주소를 만들지 못했어요. 지워졌을 수 있어요');
  return data.signedUrl + (download ? '&download=' + encodeURIComponent(download) : '');   /* 내려받는 이름은 직접 붙임: 라이브러리에 맡기면 한글 이름이 두 번 바뀌어 깨진 이름으로 받아짐 */
}
export async function driveDel(paths) { if (!client || !session || !paths?.length) return 0; const { data, error } = await client.storage.from('drive').remove(paths); if (error) throw new Error(driveErr(error.message)); return (data || []).length; }
// 파일 자리를 바꿈: 전에 만든 바깥 공유 주소가 모두 끊김
export async function driveMove(path, name = '') {
  if (!client || !session) throw new Error('로그인해야 할 수 있어요');
  const to = drivePath(name || path); const { error } = await client.storage.from('drive').move(path, to);
  if (error) throw new Error(driveErr(error.message));
  return to;
}
// ── 큰 저장소(Cloudflare R2): 서버 함수 drive-r2가 잠깐짜리 주소에 서명해 주고, 파일은 브라우저가 R2와 직접 주고받음 ──
// 함수가 없거나 열쇠가 아직 없으면 꺼진 것으로 보고 지금처럼 서버 저장소(1GB)를 씀. 파일 기록의 store가 'r2'인 것만 이 길로 다님
const R2_WHY = { member: '이 계정은 드라이브에 올릴 수 없어요', big: '파일이 너무 커요. 한 파일에 5GB까지 올릴 수 있어요', full: '공유 드라이브가 꽉 찼어요 (9GB 중 거의 다 사용). 파일을 지우거나 관리자에게 알려 주세요', off: '큰 저장소가 아직 연결되지 않았어요', setup: '서버 설정이 예전 것이라 큰 저장소를 쓸 수 없어요', auth: '로그인이 풀렸어요. 다시 로그인해 주세요', gone: '파일을 찾지 못했어요. 지워졌거나 볼 수 없는 파일이에요' };
/* 서버 함수(meet-stt 등)에 실을 로그인 표 */
export async function accessToken() { if (!client || !session) return ''; try { const { data } = await client.auth.getSession(); return data?.session?.access_token || session.access_token || ''; } catch { return session.access_token || ''; } }
async function r2call(body, { anon = false } = {}) {
  const c = await config(); if (!c.url || !c.key) throw new Error(R2_WHY.off);
  let tok = c.key;
  if (!anon) { if (!client || !session) throw new Error('로그인해야 드라이브를 쓸 수 있어요'); const { data } = await client.auth.getSession(); tok = data?.session?.access_token || session.access_token; }
  let r; try { r = await fetch(c.url.replace(/\/+$/, '') + '/functions/v1/drive-r2', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: c.key, Authorization: 'Bearer ' + tok }, body: JSON.stringify(body) }); } catch { const e = new Error('인터넷 연결을 확인해 주세요'); e.r2 = 'net'; throw e; }
  let j = null; try { j = await r.json(); } catch { }
  if (!r.ok) { const code = (j && j.error) || (r.status === 404 ? 'off' : 'server'); const e = new Error(R2_WHY[code] || '큰 저장소에 닿지 못했어요. 잠시 뒤 다시 해 주세요'); e.r2 = code; e.status = r.status; throw e; }
  return j || {};
}
// 큰 저장소가 켜져 있는지 (켜짐은 10분, 꺼짐은 3분 동안 기억. 서버에 안 닿으면 지난번 답을 씀)
let r2Seen = null;
export async function r2On(force = false) {
  if (!client || !session) return false;
  const had = r2Seen || (await db.kvGet('drive:r2', null));
  if (!force && had && Date.now() - had.at < (had.on ? 600000 : 180000)) { r2Seen = had; return !!had.on; }   /* 꺼져 있다는 답은 3분만 믿음: 연결한 뒤 곧 알아차리게 */
  let on = false; try { on = !!(await r2call({ a: 'status' }, { anon: true })).on; } catch (e) { if (e.r2 === 'net' && had) return !!had.on; on = false; }
  r2Seen = { on, at: Date.now() }; await db.kvSetRaw('drive:r2', r2Seen);
  return on;
}
// 올리기: 함수에게 자리와 올리기 주소를 받아 R2로 바로 보냄. onProgress(0~1). 돌려주는 값: { path, store: 'r2' }
export async function r2Put(blob, name = '', onProgress = null) {
  const t = await r2call({ a: 'put', name, type: blob.type || '', size: blob.size });
  try {
    await new Promise((res, rej) => { const x = new XMLHttpRequest(); x.open('PUT', t.url);
      for (const [k, v] of Object.entries(t.headers || {})) x.setRequestHeader(k, v);
      if (onProgress) x.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = () => (x.status >= 200 && x.status < 300 ? res() : rej(new Error(x.status === 403 ? '큰 저장소가 올리기를 거절했어요. 잠시 뒤 다시 해 주세요' : '올리지 못했어요. 잠시 뒤 다시 해 주세요')));
      x.onerror = () => rej(new Error('올리다가 연결이 끊겼어요. 다시 해 주세요')); x.onabort = () => rej(new Error('올리기를 멈췄어요'));
      x.send(blob); });
  } catch (e) { e.undo = t.undo; throw e; }
  return { path: t.path, store: 'r2', undo: t.undo };
}
// 올린 뒤 기록을 못 남겼을 때 방금 올린 알맹이를 치움 (올릴 때 받은 주소로만 됨)
export async function r2Undo(undo) { if (!undo) return; try { await fetch(undo, { method: 'DELETE' }); } catch { } }
// 드라이브 파일 주소: 큰 저장소 파일이면 함수에게, 아니면 서버 저장소에서. 방금 올린 파일은 기록이 서버에 닿은 뒤에야 열려서 한 번 맞추고 다시 물음
export async function driveFileUrl(f, seconds = 3600, download = '') {
  if (!f || f.store !== 'r2') return driveUrl(f.path, seconds, download);
  try { return (await r2call({ a: 'get', id: f.id, dl: !!download })).url; }
  catch (e) { if (e.r2 !== 'gone') throw e; await syncNow().catch(() => { }); return (await r2call({ a: 'get', id: f.id, dl: !!download })).url; }
}
// 드라이브 파일 알맹이 지우기 (기록을 지우기 전에 부름: 지워도 되는 사람인지 서버가 기록을 보고 가름)
export async function driveFileDel(f) {
  if (!f) return false;
  if (f.store !== 'r2') return (await driveDel([f.path])) > 0;
  return !!(await r2call({ a: 'del', id: f.id })).ok;
}
// 바깥 공유 링크로 들어온 사람이 쓰는 것 (로그인 없이). info면 이름·크기만
export async function r2Open(id, key, info = false) { return r2call({ a: 'open', id, key, info }, { anon: true }); }
// 관리자: 서버 저장소에 칸마다 파일이 몇 개, 얼마나 들었는지 (서버 설정이 예전 것이면 null)
export async function storageUse() { if (!client || !session) return null; try { const { data, error } = await client.rpc('storage_use'); return error ? null : (data || []); } catch { return null; } }
// 보관 기간이 지난 메신저 파일 치우기: 내가 낀 대화 폴더마다 오래된 것부터 지움 (서버 용량 지키기). 지운 개수를 돌려줌
export async function chatSweep(days, otherIds) {
  const my = (await me())?.id; if (!client || !session || !my || !(days > 0)) return 0;
  const cut = Date.now() - days * 86400000; let n = 0;
  for (const o of otherIds || []) {
    const dir = chatDir(my, o);
    try {
      const { data, error } = await client.storage.from('chat').list(dir, { limit: 100, sortBy: { column: 'created_at', order: 'asc' } }); if (error || !data) continue;
      const old = data.filter(f => f.created_at && Date.parse(f.created_at) < cut).map(f => `${dir}/${f.name}`); if (!old.length) continue;
      const r = await client.storage.from('chat').remove(old); n += ((r && r.data) || []).length;
    } catch { }
  }
  return n;
}
export async function chatDel(paths) { try { if (client && session && paths?.length) await client.storage.from('chat').remove(paths); } catch { } }
// 팀 이모티콘 그림: 앱이 작게 줄인 것을 공개 저장소(emo)에 올리고 주소를 돌려줌
export async function emoPut(blob) {
  if (!client || !session || !(await me())) throw new Error('멤버 코드로 로그인해야 이모티콘을 올릴 수 있어요');
  const ext = (blob.type.split('/')[1] || 'webp').replace('jpeg', 'jpg');
  const path = `${session.user.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await client.storage.from('emo').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
  if (error) throw new Error(/bucket not found/i.test(error.message || '') ? '서버 설정이 예전 것이라 이모티콘을 올릴 수 없어요' : /exceeded|too large|maximum allowed/i.test(error.message || '') ? '그림이 너무 커요' : /mime|not supported/i.test(error.message || '') ? '이 그림 형식은 올릴 수 없어요' : koErr(error.message));
  return client.storage.from('emo').getPublicUrl(path).data.publicUrl;
}
export async function emoDel(urls) { try { const ps = (urls || []).map(u => (String(u).match(/\/object\/public\/emo\/(.+)$/) || [])[1]).filter(Boolean).map(decodeURIComponent); if (client && session && ps.length) await client.storage.from('emo').remove(ps); } catch { } }

// 메시지 지우기. all이면 내가 보낸 말을 두 사람 모두에게서, 아니면 내 화면에서만. 서버가 예전 판이면 이 기기에서만 숨김
export async function dmDelete(items, all = false) {
  const list = (items || []).filter(d => d && d.sid && (!all || d.mine)); if (!list.length) return { n: 0 };
  if (!client || !session || !(await me())) throw new Error('멤버 코드로 로그인해야 지울 수 있어요');
  const { error } = await client.rpc('dm_delete', { p_ids: list.map(d => d.sid), p_all: !!all });
  const old = error && /could not find|does not exist|schema cache/i.test(error.message || '');
  if (error && !old) throw new Error(koErr(error.message));
  if (old && all) throw new Error('서버 설정이 예전 것이라 상대 화면에서는 못 지워요. 내 화면에서만 지우기를 써 주세요');
  for (const d of list) { if (old) await db.putRaw({ ...d, hidden: true, readAt: d.readAt || db.now() }); else await db.purge(d.id); }
  if (all && !old) await chatDel(list.map(d => d.meta && d.meta.file && d.meta.file.path).filter(Boolean));   /* 모두에게서 지운 말에 붙은 파일도 저장소에서 지움 */
  window.dispatchEvent(new CustomEvent('hajin:dmread'));
  return { n: list.length, local: old };
}
// 대화 지우기: 그 사람과 주고받은 말을 내 화면에서만 모두 지움 (상대 화면은 그대로)
export async function dmClear(otherId) {
  if (!client || !session || !(await me())) throw new Error('멤버 코드로 로그인해야 지울 수 있어요');
  const { error } = await client.rpc('dm_clear', { p_other: otherId });
  const old = error && /could not find|does not exist|schema cache/i.test(error.message || '');
  if (error && !old) throw new Error(koErr(error.message));
  let n = 0;
  for (const d of (await db.list('dms')).filter(d => d.other === otherId)) { if (old) await db.putRaw({ ...d, hidden: true, readAt: d.readAt || db.now() }); else await db.purge(d.id); n++; }
  window.dispatchEvent(new CustomEvent('hajin:dmread'));
  return { n, local: old };
}
// 반응(공감). 같은 것을 다시 누르면 빠짐. 화면은 먼저 바꾸고 서버 답으로 맞춤
export async function dmReact(item, emoji) {
  const my = (await me())?.id; if (!client || !session || !my) throw new Error('로그인해야 반응을 남길 수 있어요');
  const had = await db.get(item.id); if (!had) return null;
  const rx = { ...((had.meta || {}).rx || {}) }; if (!emoji || rx[my] === emoji) delete rx[my]; else rx[my] = emoji;
  await db.putRaw({ ...had, meta: { ...(had.meta || {}), rx } }); window.dispatchEvent(new CustomEvent('hajin:dmread'));
  const { data, error } = await client.rpc('dm_react', { p_id: had.sid, p_emoji: emoji || '' });
  if (error) { await db.putRaw(had); window.dispatchEvent(new CustomEvent('hajin:dmread')); throw new Error(/could not find|does not exist|schema cache/i.test(error.message || '') ? '서버 설정이 예전 것이라 반응을 남길 수 없어요' : koErr(error.message)); }
  if (data && typeof data === 'object') { const cur = await db.get(item.id); if (cur) await db.putRaw({ ...cur, meta: { ...(cur.meta || {}), rx: data } }); }
  return rx;
}

// 구글 캘린더 구독용 일정 파일(.ics). 주소에 긴 무작위 값이 들어가서 주소를 아는 사람만 볼 수 있음
export async function publishCal(text, key) {
  if (!session || !client) return null;
  key = key || `${session.user.id}/${crypto.randomUUID().replace(/-/g, '')}.ics`;
  const { error } = await client.storage.from('cal').upload(key, new Blob([text], { type: 'text/calendar' }), { contentType: 'text/calendar; charset=utf-8', cacheControl: '300', upsert: true });
  if (error) throw new Error('일정 파일을 올리지 못했어요: ' + error.message);
  return { key, url: client.storage.from('cal').getPublicUrl(key).data.publicUrl };
}
export async function removeCal(key) { if (session && client) await client.storage.from('cal').remove([key]); }
// 웹사이트 방문 통계 (setup.sql 26번 site_visits_list, 관리자만). 돌려주는 값: { rows } 또는 { err: 'auth'|'setup'|'net' }
export async function siteVisits(days = 30) {
  if (!client || !session) return { err: 'auth' };
  try { const { data, error } = await client.rpc('site_visits_list', { p_days: days }); if (error) return { err: /PGRST202|Could not find the function|does not exist/i.test((error.code || '') + ' ' + (error.message || '')) ? 'setup' : 'net' }; return { rows: data || [] }; }
  catch { return { err: 'net' }; }
}

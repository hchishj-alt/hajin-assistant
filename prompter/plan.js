// 구독: 상태, 잠금(needPro), 구독 관리 화면(#/plan), 관리 화면(#/admin)
// 구독 중 = 서버 pr_customers.paid_until > now(). 이 기기는 마지막 상태를 기억해 두고 열 때마다 새로 받는다.
import { SB, PRICE, FREE, CONTACT, BETA, OAUTH } from './config.js';
// 가격 표시: PRICE.list가 있으면 ~~정가~~ 할인율, 없으면 월 가격만(1.9.0부터 list 0)
const off = () => PRICE.list > PRICE.month ? Math.round((1 - PRICE.month / PRICE.list) * 100) : 0;
export const priceTag = () => off() ? `<span class="ptag"><span class="ev">${PRICE.event || '이벤트가'}</span><s>${won(PRICE.list)}</s><b class="off">${off()}% 할인</b><b>월 ${won(PRICE.month)}</b></span>` : `월 ${won(PRICE.month)}`;
import { cardReady, startCard, redirectKey, issue } from './billing.js';
import { ic, esc, $, el, toast, sheet, copy, buzz, wait, loaderHtml } from './ui.js';
import { legalLinks, bizLine } from './legal.js';
import { scripts, takes } from './store.js';
// 정기결제 전 알릴 것(전자상거래법): 금액·주기·해지·환불, 약관 동의
const subNote = () => `<p class="subnote">매달 ${won(PRICE.month)} 자동결제 · 매달 결제한 날 · 언제든 해지 · 결제 후 7일 안, 프로 기능을 안 썼으면 전액 환불<br>구독하면 <a href="#/terms">이용약관</a>·<a href="#/refund">환불 규정</a>에 동의하는 거예요</p>`;

const LS = { token: 'prompter:token', me: 'prompter:me', admin: 'prompter:admin' };
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export async function rpc(fn, args = {}, jwt = null) {
  const r = await fetch(`${SB.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SB.key, authorization: 'Bearer ' + (jwt || SB.key), 'content-type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout?.(8000) });
  const txt = await r.text();
  if (!r.ok) { let m = txt; try { m = JSON.parse(txt).message || txt; } catch {} throw Object.assign(new Error(m), { status: r.status }); }
  return txt ? JSON.parse(txt) : null;
}

let me = ls.get(LS.me);
const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function setMe(v) { me = v; if (v) { ls.set(LS.me, v); if (v.token) ls.set(LS.token, v.token); } listeners.forEach(f => f(me)); }
export const token = () => ls.get(LS.token);
const isForever = s => /infinity/i.test(String(s || ''));
export const isPro = () => !!me && (isForever(me.paid_until) || (me.paid_until && new Date(me.paid_until) > new Date()));
export const state = () => me;
const ymd = s => { if (isForever(s)) return '평생'; const d = new Date(s); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
const md = s => { const d = new Date(s); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const won = n => Number(n || 0).toLocaleString('ko-KR') + '원';
const group4 = s => String(s || '').replace(/(.{4})(?=.)/g, '$1 ');

export const beta = () => BETA && !cardReady();
// 보정 3일 무료 체험(12/14 하진 "가입 후 보정 3일 무료 + 이벤트 팝업"): 계정이 없어서 이 기기에서 처음 연 때부터 3일. 기기 저장이라 돈 판단(서버)과는 무관
export const TRIAL_DAYS = 3;
const TK = 'prompter:fxTrial';
export function trialEnd() { let t = 0; try { t = +localStorage.getItem(TK) || 0; if (!t) { t = Date.now() + TRIAL_DAYS * 864e5; localStorage.setItem(TK, String(t)); } } catch {} return t; }
export const trialOn = () => !isPro() && !beta() && trialEnd() > Date.now();
export const limits = () => isPro() || beta() ? { scripts: Infinity, recSec: Infinity, voice: true, hq: true, fxAll: true } : trialOn() ? { ...FREE, fxAll: true, fxTrialEnd: trialEnd() } : FREE;

// 서버에서 새로 받기 (열 때, 구독 화면 들어갈 때)
export async function refresh() {
  const t = token(); if (!t) return me;
  try { const v = await rpc('pr_me', { p_token: t }); if (v) setMe(v); } catch {}
  return me;
}
async function ensureToken() {
  if (token()) return token();
  const v = await rpc('pr_join'); setMe(v); return v.token;
}

// 결제창에서 돌아온 경우, ?gift= 링크로 들어온 경우
export async function boot() {
  const q = new URLSearchParams(location.search);
  const gift = q.get('gift');
  if (gift) { history.replaceState(null, '', location.pathname + '#/plan'); sessionStorage.setItem('prompter:gift', gift); }
  if (q.get('after') === 'card') {
    try { const k = redirectKey(); if (k) await payWith(await ensureToken(), k); }
    catch (e) { if (!e.later) toast(e.message || '카드 등록을 마치지 못했어요'); }
  }
  refresh();
}

const WHY = {
  scripts: ['대본을 더 쓰려면', `무료는 대본 ${FREE.scripts}개까지예요`],
  rec: ['더 길게 찍으려면', `무료는 한 번에 ${Math.round(FREE.recSec / 60)}분까지 찍혀요`],
  voice: ['목소리 따라가기는', '프로에서 쓸 수 있어요'],
  hq: ['1080p로 저장하려면', '무료는 720p로 저장돼요'],
  fx: ['얼굴 보정을 다 쓰려면', '무료는 눈 크게·갸름하게만 쓸 수 있어요'],
  wm: ['워터마크를 지우려면', '무료로 찍은 영상에는 PROMPRI EDIT 로고가 들어가요'],
};
const PERKS = [
  ['doc', '대본', `${FREE.scripts}개`, '무제한'],
  ['timer', '한 번 녹화', `${Math.round(FREE.recSec / 60)}분`, '무제한'],
  ['film', '저장 화질', '720p', '1080p'],
  ['mic', '목소리 따라가기', '—', '사용'],
  ['star', '얼굴 보정', '눈·갸름', '전부'],
  ['film', '워터마크', '있음', '없음'],
];
export const perkTable = () => `<div class="perks"><div class="ph"><span></span><span>무료</span><span class="pro">프로</span></div>${PERKS.map(([i, l, f, p]) => `<div class="pr"><span class="lab">${l}</span><span>${f}</span><b>${p}</b></div>`).join('')}</div>`;

export const perkRows = () => PERKS.map(([, l, f, p]) => `<tr><th>${l}</th><td>${f}</td><td>${p}</td></tr>`).join('');

// 잠긴 기능을 눌렀을 때
export function needPro(kind) {
  const [a, b] = WHY[kind] || ['프로 기능이에요', ''];
  const box = el(`<div><div class="upic">${ic('star', 26)}</div><h2 style="text-align:center;margin-bottom:4px">${a}<br>프로가 필요해요</h2><p class="muted c">${b}</p>
    ${perkTable()}
    <div class="pline">${priceTag()}</div><button class="btn acc wide${cardReady() ? '' : ' soon'}" data-card>${ic('card', 18)}카드로 구독 · 월 ${won(PRICE.month)}</button>${cardReady() ? subNote() : '<p class="tip c">카드 결제는 준비 중이에요. 지금은 기프트 키로 열 수 있어요.</p>'}
    <button class="ghost wide" data-gift style="margin-top:8px">${ic('gift', 18)}기프트 키가 있어요</button></div>`);
  const sh = sheet(box);
  $('[data-card]', box).onclick = () => { if (cardReady()) sh.close(); subscribe(); };
  box.querySelectorAll('.subnote a').forEach(a => a.addEventListener('click', () => sh.close()));
  $('[data-gift]', box).onclick = () => { sh.close(); location.hash = '#/plan'; setTimeout(() => $('#giftin')?.focus(), 500); };
}

// 첫 결제: 대기 화면에서 돌리고, 망이 끊기거나 서버가 처리 중이면(409) 오류 대신 계속 기다리며 실제 상태를 다시 본다
async function payWith(t, billingKey) {
  await wait(async () => {
    try { await issue(t, billingKey); }
    catch (e) {
      await refresh().catch(() => {});
      if (isPro() && me?.card?.status === 'active') return; // 사실은 이미 됨
      if (e.status === 409) e.transient = true;
      throw e;
    }
  }, { title: '결제를 확인하고 있어요', sub: '창을 닫지 말고 잠시만 기다려 주세요', retrySub: '결제사와 다시 연결하는 중이에요. 두 번 결제되지 않아요' });
  await refresh(); celebrate();
}
async function subscribe(btn) {
  if (!cardReady()) { toast('카드 결제는 곧 열려요. 지금은 기프트 키로 열 수 있어요'); return; }
  try {
    if (btn) btn.disabled = true;
    const t = await wait(() => ensureToken(), { title: '준비하고 있어요' });
    const k = await startCard(t);
    if (k) await payWith(t, k);
  } catch (e) { if (e.message !== 'not-ready' && !e.later) toast(e.message || '결제를 마치지 못했어요'); }
  finally { if (btn) btn.disabled = false; }
}

function celebrate(msg = '프로가 열렸어요') {
  buzz([15, 40, 15]);
  const box = el(`<div class="c"><div class="upic big">${ic('check', 34)}</div><h2>${msg}</h2><p class="muted">${isForever(me?.paid_until) ? '평생 쓸 수 있어요' : ymd(me?.paid_until) + '까지 쓸 수 있어요'}</p>${token() ? `<div class="keep"><small>${ic('key', 14)}복구 코드 · 폰을 바꾸면 이걸로 구독을 되찾아요</small><div class="code noi18n">${group4(token())}</div><button class="ghost sm" data-cp>${ic('copy', 16)}복사해 두기</button></div>` : ''}${me?.email ? '' : `<p class="tip c">${ic('mail', 14)}메일로 가입해 두면 코드 없이도 구독을 되찾아요</p><button class="ghost wide" data-mail>메일로 가입하기</button>`}<button class="btn wide" data-x>좋아요</button></div>`);
  const sh = sheet(box);
  $('[data-mail]', box)?.addEventListener('click', () => { sh.close(); sessionStorage.setItem('prompter:after', location.hash || '#/'); location.hash = '#/login'; }); $('[data-x]', box).onclick = sh.close;
  $('[data-cp]', box)?.addEventListener('click', () => copy(token(), '복구 코드를 복사했어요'));
  if (location.hash.startsWith('#/plan')) setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange')), 50);
}


/* ---------- 메일로 가입·로그인 (Supabase Auth 메일 코드) ----------
   홈 화면 앱은 사파리·크롬과 저장소가 따로라 메일 속 링크 대신 6자리 코드를 넣게 한다.
   로그인하면 서버가 이 기기의 구독(token)을 그 메일 계정에 묶고(pr_link), 다른 기기에서는 그 구독을 돌려준다. */
const mailOk = m => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m);
async function auth(path, body) {
  const r = await fetch(`${SB.url}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SB.key, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout?.(10000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.msg || j.error_description || j.message || 'auth'); e.status = r.status; e.code = j.error_code || j.code; throw e; }
  return j;
}
export const sendCode = email => auth('otp', { email, create_user: true });
const backUrl = () => location.origin + location.pathname + '?after=login';
const link = async at => { const v = await rpc('pr_link', { p_token: token() || '' }, at); setMe(v); return v; };
// 이메일·비밀번호(하진 12/14 "가입이면 가입, 로그인이면 로그인"): 가입·로그인 나눔, 잊었을 때만 메일 링크
export async function pwSignup(email, password) {
  const j = await auth('signup?redirect_to=' + encodeURIComponent(backUrl()), { email, password });
  if (j.access_token) { await link(j.access_token); return 'in'; }
  if (j.identities && !j.identities.length) { const e = new Error('exists'); e.code = 'user_already_exists'; throw e; }
  return 'confirm'; // 메일 확인 링크를 눌러야 함
}
export async function pwLogin(email, password) { const j = await auth('token?grant_type=password', { email, password }); return link(j.access_token); }
export const pwForgot = email => auth('recover?redirect_to=' + encodeURIComponent(backUrl()), { email });
async function pwSet(at, password) {
  const r = await fetch(`${SB.url}/auth/v1/user`, { method: 'PUT', headers: { apikey: SB.key, authorization: 'Bearer ' + at, 'content-type': 'application/json' }, body: JSON.stringify({ password }), signal: AbortSignal.timeout?.(10000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.msg || j.message || 'auth'); e.status = r.status; e.code = j.error_code || j.code; throw e; }
}
export async function verifyCode(email, code) {
  const s = await auth('verify', { type: 'email', email, token: code });
  const v = await rpc('pr_link', { p_token: token() || '' }, s.access_token);
  setMe(v); return v;
}
/* 간편 가입(구글·카카오, Supabase Auth). config OAUTH에서 켠 것만 단추가 보인다.
   주소 뒤 #으로 토큰이 돌아오는 방식이라, 앱이 화면을 그리기 전에 oauthReturn()이 먼저 받아서 구독을 잇는다(pr_link). */
export const oauthOn = () => Object.values(OAUTH || {}).some(Boolean);
function okOverlay(text = '로그인 성공!') {
  const ov = el(`<div class="waitov okov"><div class="okc">${ic('check', 34)}</div><b>${esc(text)}</b></div>`);
  document.body.append(ov); requestAnimationFrame(() => ov.classList.add('in')); buzz(15);
  return new Promise(r => setTimeout(() => { ov.classList.remove('in'); setTimeout(() => { ov.remove(); r(); }, 300); }, 1100));
}
export function oauthStart(provider) {
  if (!OAUTH?.[provider]) return;
  const back = location.origin + location.pathname + '?after=login';
  const ov = el(`<div class="waitov">${loaderHtml('로그인 중이에요', provider === 'kakao' ? '카카오로 이동해요' : '구글로 이동해요')}</div>`);
  document.body.append(ov); requestAnimationFrame(() => ov.classList.add('in'));
  setTimeout(() => ov.remove(), 15000); // 뒤로 돌아온 경우 남지 않게
  setTimeout(() => { location.href = `${SB.url}/auth/v1/authorize?provider=${encodeURIComponent(provider)}&redirect_to=${encodeURIComponent(back)}`; }, 450);
}
export async function oauthReturn() {
  const q = new URLSearchParams(location.search);
  if (q.get('after') !== 'login') return;
  const h = new URLSearchParams(location.hash.replace(/^#\/?/, ''));
  const at = h.get('access_token'), err = h.get('error_description') || q.get('error_description');
  if (at && h.get('type') === 'recovery') { history.replaceState(null, '', location.pathname + '#/login'); sessionStorage.setItem('prompter:recovery', at); return; }
  const back = sessionStorage.getItem('prompter:after') || '#/'; sessionStorage.removeItem('prompter:after');
  history.replaceState(null, '', location.pathname + (at ? back : '#/login'));
  if (!at) { if (err) setTimeout(() => toast('로그인하지 못했어요. 다시 해 주세요'), 800); return; }
  try { const v = await wait(() => rpc('pr_link', { p_token: token() || '' }, at), { title: '로그인 중이에요', minMs: 600 }); setMe(v); await okOverlay(isPro() ? '로그인 성공! 구독이 이어졌어요' : '로그인 성공!'); }
  catch (e) { if (!e.later) setTimeout(() => toast('로그인은 됐는데 구독을 잇지 못했어요. 다시 해 주세요'), 800); }
}
export function logout() { ls.del(LS.token); ls.del(LS.me); me = null; listeners.forEach(f => f(me)); }
const authErr = e => e.status === 429 || /rate|seconds/i.test(e.message) ? '잠시 뒤에 다시 보내 주세요 (메일은 1분에 한 번)'
  : /expired|invalid|otp/i.test(e.code + ' ' + e.message) ? '코드가 맞지 않거나 시간이 지났어요'
  : e.name === 'TimeoutError' || e instanceof TypeError ? '지금은 서버에 닿지 않아요' : '메일을 보내지 못했어요';

function accountBox() {
  if (me?.email) return `<div class="sec">${ic('mail', 16)}계정</div>
    <div class="box acct"><div class="row" style="justify-content:space-between"><div><small class="muted">로그인한 계정</small><div class="mailv noi18n">${esc(me.email)}</div></div><button class="ghost sm" id="logout">로그아웃</button></div>
    <p class="tip">다른 폰·PC에서도 이 메일로 로그인하면 구독이 그대로 따라와요.</p></div>`;
  return `<div class="sec">${ic('mail', 16)}계정</div>
    <div class="box acct"><div class="row" style="justify-content:space-between"><div><small class="muted">로그인 안 함</small><div class="tip" style="margin:2px 0 0">로그인하면 폰을 바꿔도 구독이 따라와요</div></div><a class="btn sm" href="#/login" data-login>로그인 · 가입</a></div></div>`;
}
function bindAccount(view, again) {
  const lo = $('#logout');
  if (lo) {
    let armed = false;
    lo.onclick = () => {
      if (!armed) { armed = true; lo.textContent = '한 번 더 누르면 로그아웃'; lo.classList.add('warn'); setTimeout(() => { armed = false; lo.textContent = '로그아웃'; lo.classList.remove('warn'); }, 3500); return; }
      logout(); toast('로그아웃했어요. 대본은 이 기기에 그대로 있어요'); again();
    };
    return;
  }
  document.querySelectorAll('[data-login]').forEach(a => a.onclick = () => sessionStorage.setItem('prompter:after', location.hash || '#/'));
  document.querySelectorAll('[data-oauth]').forEach(b => b.onclick = () => { buzz(8); oauthStart(b.dataset.oauth); });
  const mail = $('#mail'), go = $('#mailGo'), row = $('#codeRow'), code = $('#code'), cg = $('#codeGo'), tip = $('#acctTip');
  if (!mail || !go) return;
  let sent = '';
  const send = async () => {
    const m = mail.value.trim().toLowerCase();
    if (!mailOk(m)) { toast('메일 주소를 확인해 주세요'); return mail.focus(); }
    go.disabled = true;
    try { await wait(() => sendCode(m).catch(e => { if (e.status === 429) e.transient = false; throw e; }), { title: '코드를 보내고 있어요', sub: m }); sent = m; row.classList.remove('hid'); go.textContent = '다시 보내기'; tip.textContent = '코드를 보냈어요. 메일이 안 보이면 스팸함도 봐 주세요.'; code.focus(); }
    catch (e) { if (!e.later) toast(authErr(e)); }
    finally { setTimeout(() => { go.disabled = false; }, sent ? 30000 : 0); }
  };
  go.onclick = send;
  mail.onkeydown = e => { if (e.key === 'Enter') send(); };
  const check = async () => {
    const c = code.value.replace(/\D/g, '');
    if (c.length < 6) return code.focus();
    cg.disabled = true;
    try { const v = await wait(() => verifyCode(sent || mail.value.trim().toLowerCase(), c), { title: '로그인 중이에요' }); await okOverlay(isPro() ? '로그인 성공! 구독이 이어졌어요' : '로그인 성공!'); again(); }
    catch (e) { if (!e.later) toast(e.status ? authErr(e) : '로그인은 됐는데 구독을 잇지 못했어요. 다시 해 주세요'); }
    finally { cg.disabled = false; }
  };
  cg.onclick = check;
  code.oninput = () => { const c = code.value.replace(/\D/g, ''); if (c.length >= 6 && c.length === (code.dataset.n ? +code.dataset.n : 6)) check(); };
  code.onkeydown = e => { if (e.key === 'Enter') check(); };
}

/* ---------- 로그인 화면(#/login) — 카메라 앱처럼 따로 한 장(하진 12/14) ---------- */
export function loginView(view) {
  if (me?.email && !sessionStorage.getItem('prompter:recovery')) { location.replace(sessionStorage.getItem('prompter:after') || '#/'); sessionStorage.removeItem('prompter:after'); return; }
  const done = () => { const b = sessionStorage.getItem('prompter:after') || '#/'; sessionStorage.removeItem('prompter:after'); location.hash = b; };
  view.innerHTML = `
    <div class="login">
      <button class="iconbtn lg" data-lang aria-label="언어">${ic('globe', 20)}</button><a class="iconbtn lx" href="#/" data-skip aria-label="닫기">${ic('x', 22)}</a>
      <div class="lhd"><img src="icon.svg" alt=""><h1>프롬프리에딧</h1><p class="noi18n lsub">PROMPRI EDIT</p><p class="lt">대본 외울 필요 없이 자연스러운 시선 처리,<br>간편한 촬영!</p></div>
      <div class="lbtns">
        ${OAUTH.kakao ? `<button class="obtn kakao" data-oauth="kakao"><b class="noi18n">K</b>카카오로 시작하기</button>` : ''}
        ${OAUTH.google ? `<button class="obtn google" data-oauth="google"><b class="noi18n">G</b>구글로 시작하기</button>` : ''}
        <button class="obtn mailb" id="mailOpen">${ic('mail', 18)}메일로 시작하기</button>
        <div class="box acct hid" id="mailBox">
          <div class="seg" role="tablist"><button data-m="in" aria-pressed="true">로그인</button><button data-m="up" aria-pressed="false">가입</button></div>
          <input id="mail" class="inp" type="email" inputmode="email" autocomplete="email" placeholder="메일 주소" spellcheck="false">
          <input id="pw" class="inp" type="password" autocomplete="current-password" placeholder="비밀번호" minlength="8">
          <input id="pw2" class="inp hid" type="password" autocomplete="new-password" placeholder="비밀번호 확인">
          <button class="btn wide" id="pwGo">로그인</button>
          <p class="tip hid" id="acctTip"></p><button class="textlink" id="forgot">비밀번호를 잊었어요</button></div>
        <a class="lskip" href="#/" data-skip>로그인 없이 둘러보기</a>
      </div>
      <p class="lfine"><span>계속하면 약관에 동의하는 것으로 봐요.</span><br><a href="#/terms">이용약관</a> · <a href="#/privacy">개인정보처리방침</a></p>
    </div>`;
  const ok = () => { ls.set('prompter:loginSeen', 1); done(); };
  view.querySelectorAll('[data-skip]').forEach(a => a.onclick = e => { e.preventDefault(); ok(); });
  bindAccount(view, ok);
  const box = $('#mailBox'), mail = $('#mail'), pw = $('#pw'), pw2 = $('#pw2'), go = $('#pwGo'), tip = $('#acctTip');
  let mode = 'in';
  const rec = sessionStorage.getItem('prompter:recovery');
  const setMode = m => {
    mode = m;
    box.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m));
    box.querySelector('.seg').classList.toggle('hid', m === 'reset');
    mail.classList.toggle('hid', m === 'reset');
    pw2.classList.toggle('hid', m === 'in');
    pw.placeholder = m === 'in' ? '비밀번호' : m === 'reset' ? '새 비밀번호 (8자 이상)' : '비밀번호 (8자 이상)';
    pw.autocomplete = m === 'in' ? 'current-password' : 'new-password';
    go.textContent = m === 'in' ? '로그인' : m === 'up' ? '가입하기' : '새 비밀번호로 바꾸기';
    $('#forgot').classList.toggle('hid', m !== 'in');
  };
  const open = () => { $('#mailOpen').classList.add('hid'); box.classList.remove('hid'); (mode === 'reset' ? pw : mail).focus(); };
  $('#mailOpen').onclick = open;
  box.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { setMode(b.dataset.m); mail.focus(); });
  if (rec) { setMode('reset'); open(); toast('새 비밀번호를 정해 주세요'); }
  const errMsg = e => /already|exists/i.test(e.code + e.message) ? '이미 가입한 메일이에요. 로그인해 주세요'
    : /invalid_credentials|Invalid login/i.test(e.code + e.message) ? '메일이나 비밀번호가 맞지 않아요'
    : /not_confirmed|not confirmed/i.test(e.code + e.message) ? '메일함에서 가입 확인 링크를 먼저 눌러 주세요'
    : /weak|short|characters/i.test(e.code + e.message) ? '비밀번호를 더 길게 해 주세요 (8자 이상)'
    : authErr(e);
  const submit = async () => {
    const m = mail.value.trim().toLowerCase(), p = pw.value;
    if (mode !== 'reset' && !mailOk(m)) { toast('메일 주소를 확인해 주세요'); return mail.focus(); }
    if (p.length < (mode === 'in' ? 1 : 8)) { toast(mode === 'in' ? '비밀번호를 넣어 주세요' : '비밀번호는 8자 이상이에요'); return pw.focus(); }
    if (mode !== 'in' && pw2.value !== p) { toast('비밀번호 확인이 달라요'); return pw2.focus(); }
    go.disabled = true;
    try {
      if (mode === 'in') { await wait(() => pwLogin(m, p), { title: '로그인 중이에요' }); await okOverlay(isPro() ? '로그인 성공! 구독이 이어졌어요' : '로그인 성공!'); ok(); }
      else if (mode === 'up') {
        const r = await wait(() => pwSignup(m, p), { title: '가입하고 있어요' });
        if (r === 'in') { await okOverlay('가입 완료!'); ok(); }
        else { tip.classList.remove('hid'); tip.textContent = '확인 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나요. 안 보이면 스팸함도 봐 주세요.'; }
      } else {
        await wait(async () => { await pwSet(rec, p); await link(rec); }, { title: '비밀번호를 바꾸고 있어요' });
        sessionStorage.removeItem('prompter:recovery'); await okOverlay('비밀번호를 바꿨어요'); ok();
      }
    } catch (e) { if (!e.later) toast(errMsg(e)); }
    finally { go.disabled = false; }
  };
  go.onclick = submit;
  [mail, pw, pw2].forEach(i => i.onkeydown = e => { if (e.key === 'Enter') submit(); });
  $('#forgot').onclick = async () => {
    const m = mail.value.trim().toLowerCase();
    if (!mailOk(m)) { toast('메일 주소를 먼저 넣어 주세요'); return mail.focus(); }
    try { await wait(() => pwForgot(m), { title: '메일을 보내고 있어요', sub: m }); tip.classList.remove('hid'); tip.textContent = '비밀번호를 바꾸는 링크를 보냈어요. 메일의 링크를 누르면 여기로 돌아와요.'; }
    catch (e) { if (!e.later) toast(authErr(e)); }
  };
}
export const loggedIn = () => !!me?.email;
export const loginSeen = () => !!(me?.email || ls.get('prompter:loginSeen'));

/* ---------- 마이페이지(#/me, 하진 12/14 "로그인했으니 있긴 해야") ---------- */
export async function meView(view) {
  if (!me?.email) { sessionStorage.setItem('prompter:after', '#/me'); location.replace('#/login'); return; }
  const [all, counts] = await Promise.all([scripts.all(), takes.countBy()]);
  const nS = all.filter(x => !x.sample).length, nT = Object.values(counts).reduce((a, b) => a + b, 0);
  const pro = isPro(), forever = isForever(me?.paid_until);
  const badge = forever ? '평생 프로' : pro ? '프로' : beta() ? '베타' : '무료';
  const social = /^(kakao|google) 계정$/i.test(me.email);
  const name = social ? me.email : me.email.split('@')[0];
  view.innerHTML = `
    <div class="top"><a class="iconbtn" href="#/" aria-label="목록">${ic('left', 22)}</a><h1 class="h1s">마이페이지</h1><span style="width:44px"></span></div>
    <div class="mehd"><div class="meav noi18n">${esc((name[0] || '?').toUpperCase())}</div><div><b class="noi18n">${esc(name)}</b><small class="noi18n">${social ? '' : esc(me.email)}</small></div><span class="badge ${pro ? 'on' : ''}">${ic('star', 14)}${badge}</span></div>
    <div class="mestat"><div><b>${nS}</b><small>대본</small></div><div><b>${nT}</b><small>테이크</small></div><div><b>${pro ? (forever ? '평생' : md(me.paid_until)) : '-'}</b><small>${pro && !forever ? '프로 끝나는 날' : '프로 기간'}</small></div></div>
    <div class="box melist">
      <a href="#/plan">${ic('card', 18)}<span>구독 관리</span>${ic('left', 16)}</a>
      ${social ? '' : `<button data-pw>${ic('lock', 18)}<span>비밀번호 바꾸기</span>${ic('left', 16)}</button>`}
      <button data-lang>${ic('globe', 18)}<span>언어</span>${ic('left', 16)}</button>
      <a href="mailto:${CONTACT}?subject=${encodeURIComponent('프롬프리에딧 문의')}">${ic('help', 18)}<span>문의하기</span>${ic('left', 16)}</a>
      <a href="#/terms">${ic('doc', 18)}<span>이용약관</span>${ic('left', 16)}</a>
      <a href="#/privacy">${ic('shield', 18)}<span>개인정보처리방침</span>${ic('left', 16)}</a>
    </div>
    <div class="box melist"><button data-out>${ic('x', 18)}<span>로그아웃</span></button></div>
    <p class="mebye"><a href="mailto:${CONTACT}?subject=${encodeURIComponent('회원 탈퇴 요청')}&body=${encodeURIComponent('가입한 메일: ' + me.email)}">회원 탈퇴</a></p>
    <p class="tip c">대본과 찍은 영상은 이 기기에만 있어요. 로그아웃해도 지워지지 않아요.</p>`;
  $('[data-pw]', view)?.addEventListener('click', async () => {
    if (!mailOk(me.email)) return;
    try { await wait(() => pwForgot(me.email), { title: '메일을 보내고 있어요', sub: me.email }); toast('비밀번호를 바꾸는 링크를 메일로 보냈어요'); }
    catch (e) { if (!e.later) toast(authErr(e)); }
  });
  let armed = false;
  $('[data-out]', view).onclick = e => {
    const b = e.currentTarget.querySelector('span');
    if (!armed) { armed = true; b.textContent = '한 번 더 누르면 로그아웃'; setTimeout(() => { armed = false; b.textContent = '로그아웃'; }, 3500); return; }
    logout(); toast('로그아웃했어요. 대본은 이 기기에 그대로 있어요'); location.hash = '#/';
  };
}

/* ---------- 구독 관리 화면 ---------- */
export async function planView(view) {
  // 서버가 늦거나 안 닿으면 오류 대신 대기 화면에서 다시 해 봄('나중에 하기'를 누르면 이 기기에 저장된 정보로 보여 줌)
  if (token()) await wait(async () => { const v = await rpc('pr_me', { p_token: token() }); if (v) setMe(v); }, { title: '구독 정보를 불러오는 중이에요' }).catch(() => {});
  const pro = isPro(), card = me?.card, forever = isForever(me?.paid_until);
  const badge = forever ? '평생 프로' : pro ? '프로' : beta() ? '베타' : '무료';
  const hist = me?.history || [];
  const failed = card?.status === 'failed';
  view.innerHTML = `
    <div class="top"><a class="iconbtn" href="#/" aria-label="목록">${ic('left', 22)}</a><h1 class="h1s">구독 관리</h1><span style="width:44px"></span></div>
    ${beta() ? `<div class="notice beta">${ic('star', 18)}<span>출시 베타 기간이라 카드 결제가 열릴 때까지 프로 기능을 모두 무료로 써요. 결제가 열리면 무료 범위로 돌아가요.</span></div>` : ''}
    ${failed ? `<div class="notice">${ic('card', 18)}<span>카드 결제가 안 됐어요. 카드를 바꿔 주세요.</span></div>` : ''}
    <div class="hero ${pro ? 'on' : ''}">
      <div class="row" style="justify-content:space-between"><span class="badge">${ic('star', 14)}${badge}</span>${pro && !forever ? `<span class="until">${ymd(me.paid_until)}까지</span>` : ''}</div>
      <div class="price">${pro ? (forever ? '평생 무료' : card?.status === 'active' ? `다음 결제 ${md(card.next_at)}` : '구독 중') : priceTag()}</div>
      <p class="hs">${pro ? (card ? `${esc(card.label || '카드')} · ${card.status === 'active' ? `매달 ${won(card.amount)} 자동결제` : card.status === 'canceled' ? '해지됨 · 남은 기간만 써요' : '결제 실패'}` : forever ? '기프트 키로 열렸어요' : '기프트 키로 열렸어요') : '대본 무제한 · 길게 찍기 · 1080p · 목소리 따라가기'}</p>
    </div>
    ${perkTable()}
    <div class="acts">
      ${!pro || (card && card.status !== 'active' && !forever) ? `<button class="btn acc wide${cardReady() ? '' : ' soon'}" id="sub">${ic('card', 18)}카드로 구독 · 월 ${won(PRICE.month)}${off() ? ` (${off()}% 할인)` : ''}</button>${cardReady() ? subNote() : '<p class="tip c">카드 결제는 준비 중이에요. 지금은 기프트 키로 열 수 있어요.</p>'}` : ''}
      ${card && card.status === 'active' ? `<div class="row"><button class="ghost grow" id="chg">${ic('card', 18)}카드 바꾸기</button><button class="ghost grow" id="cancel">해지하기</button></div>` : ''}
    </div>

    ${accountBox()}

    <div class="sec">${ic('gift', 16)}기프트 키</div>
    <div class="box"><div class="row"><input id="giftin" class="inp grow" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn" id="redeem">넣기</button></div>
      <p class="tip">받은 키를 넣으면 한 달·평생처럼 키에 적힌 만큼 프로가 열려요.</p></div>

    <div class="sec">${ic('devices', 16)}${me?.email ? '복구 코드' : '메일 없이 옮기기 · 복구 코드'}</div>
    <div class="box">
      ${token() ? `<div class="row" style="justify-content:space-between"><div><small class="muted">내 복구 코드</small><div class="code">${group4(token())}</div></div><button class="ghost sm" id="cp">${ic('copy', 16)}복사</button></div><div class="hr"></div>` : ''}
      <div class="row"><input id="restore" class="inp grow" placeholder="다른 기기의 복구 코드 16자" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="ghost" id="rs">불러오기</button></div>
      <p class="tip">${me?.email ? '메일로 로그인해도 되고, 이 코드를 넣어도 돼요.' : '메일로 가입하지 않았다면 구독은 이 코드에 묶여 있어요. 폰을 바꾸면 이 코드를 넣어 주세요.'}</p></div>

    <div class="sec">${ic('doc', 16)}대본 옮기기 · 백업</div>
    <div class="box"><div class="row"><button class="ghost grow" id="bkOut">${ic('share', 16)}파일로 내보내기</button><button class="ghost grow" id="bkIn">${ic('paste', 16)}파일 가져오기</button></div>
      <p class="tip">대본과 프로젝트를 파일 하나로 저장해요(영상은 빼고). 새 폰에서 가져오면 그대로 이어 써요.</p><input type="file" id="bkFile" accept=".json,application/json" hidden></div>

    ${hist.length ? `<div class="sec">${ic('receipt', 16)}결제 내역</div><div class="box list">${hist.map(h => `<div class="li"><span>${h.method === 'card' ? '카드' : h.method === 'gift' ? '기프트 키' : '운영자 지급'}${h.status === 'failed' ? ' · 실패' : ''}</span><span class="muted">${ymd(h.created_at)}</span><b>${h.amount ? won(h.amount) : h.days ? h.days + '일' : h.status === 'failed' ? '—' : '평생'}</b></div>`).join('')}</div>` : ''}
    <p class="tip c" style="margin-top:24px"><a class="mailto" href="mailto:${CONTACT}?subject=${encodeURIComponent('[PROMPRI EDIT] 문의')}">${ic('mail', 14)}<span>결제·환불 문의</span></a> <span class="noi18n">${CONTACT}</span></p>${legalLinks()}${bizLine()}`;

  bindAccount(view, () => planView(view));
  const g = sessionStorage.getItem('prompter:gift'); if (g) { $('#giftin').value = g; sessionStorage.removeItem('prompter:gift'); }
  $('#sub')?.addEventListener('click', e => subscribe(e.currentTarget));
  $('#chg')?.addEventListener('click', e => subscribe(e.currentTarget));
  const cancel = $('#cancel');
  if (cancel) {
    let armed = false;
    cancel.onclick = async () => {
      if (!armed) { armed = true; cancel.textContent = '한 번 더 누르면 해지'; cancel.classList.add('warn'); setTimeout(() => { armed = false; cancel.textContent = '해지하기'; cancel.classList.remove('warn'); }, 3500); return; }
      try { await wait(() => rpc('pr_card_cancel', { p_token: token() }), { title: '해지하고 있어요' }); toast('해지했어요. 남은 기간은 그대로 써요'); planView(view); } catch (e) { if (!e.later) toast('해지를 마치지 못했어요. 다시 해 주세요'); }
    };
  }
  $('#redeem').onclick = async () => {
    const key = $('#giftin').value.trim(); if (!key) return $('#giftin').focus();
    const b = $('#redeem'); b.disabled = true;
    try {
      const r = await wait(() => rpc('pr_redeem', { p_token: token() || '', p_key: key }), { title: '기프트 키를 확인하고 있어요' });
      if (r?.token) ls.set(LS.token, r.token);
      if (!r?.ok && r?.why === 'mine') { await refresh(); if (isPro()) { celebrate(); return planView(view); } } // 다시 해 보기 중 이미 들어간 경우
      if (!r?.ok) return toast({ format: '키 모양이 달라요', none: '없는 키예요', expired: '기한이 지난 키예요', used: '이미 다 쓴 키예요', mine: '이미 넣은 키예요' }[r?.why] || '키를 넣지 못했어요');
      await refresh(); celebrate(r.forever ? '평생 프로가 열렸어요' : `${r.days}일 프로가 열렸어요`); planView(view);
    } catch (e) { if (!e.later) toast('키를 넣지 못했어요. 다시 해 주세요'); }
    finally { b.disabled = false; }
  };
  $('#bkOut').onclick = async () => {
    const data = { app: 'prompri-edit', v: 1, at: new Date().toISOString(), projects: ls.get('prompter:projects', []), scripts: await scripts.all() };
    const d = new Date(), name = `프롬프리에딧_대본_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const f = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] }) && /iP(hone|ad)|Android/.test(navigator.userAgent)) { try { await navigator.share({ files: [f], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
    toast(`대본 ${data.scripts.length}개를 내보냈어요`);
  };
  $('#bkIn').onclick = () => $('#bkFile').click();
  $('#bkFile').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    let d; try { d = JSON.parse(await file.text()); } catch { return toast('읽을 수 없는 파일이에요'); }
    if (d?.app !== 'prompri-edit' || !Array.isArray(d.scripts)) return toast('프롬프리에딧 백업 파일이 아니에요');
    const have = new Set((await scripts.all()).map(x => x.id));
    const projs = ls.get('prompter:projects', []), pids = new Set(projs.map(x => x.id));
    for (const p of d.projects || []) if (p?.id && !pids.has(p.id)) projs.push(p);
    ls.set('prompter:projects', projs);
    let n = 0; for (const x of d.scripts) if (x?.id && typeof x.body === 'string' && !have.has(x.id)) { await scripts.put(x); n++; }
    toast(n ? `대본 ${n}개를 가져왔어요` : '이미 다 있는 대본이에요');
  };
  $('#cp')?.addEventListener('click', () => copy(token(), '복구 코드를 복사했어요'));
  $('#rs').onclick = async () => {
    const t = $('#restore').value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (t.length !== 16) return toast('복구 코드는 16자예요');
    try { const v = await wait(() => rpc('pr_me', { p_token: t }), { title: '구독을 불러오고 있어요' }); if (!v) return toast('없는 코드예요'); setMe(v); toast('불러왔어요'); planView(view); }
    catch (e) { if (!e.later) toast('불러오지 못했어요. 다시 해 주세요'); }
  };
}

/* ---------- 관리 화면 (#/admin) ---------- */
export async function adminView(view) {
  const secret = ls.get(LS.admin);
  if (!secret) {
    view.innerHTML = `<div class="top"><a class="iconbtn" href="#/">${ic('left', 22)}</a><h1 class="h1s">관리</h1><span style="width:44px"></span></div>
      <div class="box"><p style="margin:0 0 10px">관리 비밀키를 넣어 주세요. 이 기기에만 저장돼요.</p><div class="row"><input id="sec" class="inp grow" type="password" autocomplete="off"><button class="btn" id="go">${ic('key', 18)}열기</button></div></div>`;
    $('#go').onclick = async () => { const v = $('#sec').value.trim(); try { await rpc('pr_admin', { p_secret: v }); ls.set(LS.admin, v); adminView(view); } catch { toast('비밀키가 맞지 않아요'); } };
    return;
  }
  let d, gifts;
  try { [d, gifts] = await Promise.all([rpc('pr_admin', { p_secret: secret }), rpc('pr_admin_gifts', { p_secret: secret })]); }
  catch { ls.del(LS.admin); toast('비밀키가 바뀌었어요. 다시 넣어 주세요'); return adminView(view); }
  const base = location.origin + location.pathname;
  view.innerHTML = `<div class="top"><a class="iconbtn" href="#/">${ic('left', 22)}</a><h1 class="h1s">관리</h1><button class="iconbtn" id="out" aria-label="잠그기">${ic('lock', 18)}</button></div>
    <div class="stats four">
      <div class="stat"><div class="n">${d.customers}</div><div class="l">손님</div></div>
      <div class="stat"><div class="n">${d.active}</div><div class="l">프로</div></div>
      <div class="stat"><div class="n">${d.cards}</div><div class="l">카드 구독</div></div>
      <div class="stat"><div class="n sm">${won(d.month_sum)}</div><div class="l">이번 달 카드</div></div></div>
    <div class="sec">${ic('gift', 16)}기프트 키 만들기</div>
    <div class="box">
      <div class="row wrap"><div class="seg" id="gd"><button data-d="31" aria-pressed="true">한 달</button><button data-d="365" aria-pressed="false">1년</button><button data-d="0" aria-pressed="false">평생</button></div>
        <div class="seg" id="gn"><button data-n="1" aria-pressed="true">1개</button><button data-n="5" aria-pressed="false">5개</button><button data-n="10" aria-pressed="false">10개</button></div></div>
      <div class="row" style="margin-top:8px"><input id="gnote" class="inp grow" placeholder="메모 (누구에게 줄지)" maxlength="60"><button class="btn" id="gmake">만들기</button></div></div>
    <div class="box list" id="glist">${gifts.length ? gifts.map(g => `<div class="li gk" data-k="${esc(g.key)}"><span class="code sm">${esc(g.key)}</span><span class="muted">${g.days ? g.days + '일' : '평생'} · ${g.used}/${g.max_uses}${g.note ? ' · ' + esc(g.note) : ''}</span><span class="row"><button class="mini" data-cp aria-label="링크 복사">${ic('link', 16)}</button>${g.used ? '' : `<button class="mini" data-del aria-label="지우기">${ic('trash', 16)}</button>`}</span></div>`).join('') : '<p class="muted" style="margin:0">아직 만든 키가 없어요</p>'}</div>
    <div class="sec">${ic('key', 16)}손으로 기간 주기</div>
    <div class="box"><div class="row"><input id="gt" class="inp grow" placeholder="복구 코드 앞 4자리 이상" autocapitalize="characters"><input id="gdays" class="inp" style="width:84px" type="number" placeholder="일(0=평생)"><button class="ghost" id="grant">주기</button></div></div>
    <div class="sec">${ic('receipt', 16)}최근 결제·지급</div>
    <div class="box list">${d.payments.length ? d.payments.map(p => `<div class="li"><span>${p.who} · ${p.method === 'card' ? '카드' : p.method === 'gift' ? '기프트' : '지급'}${p.status !== 'paid' ? ' · ' + p.status : ''}</span><span class="muted">${ymd(p.created_at)}</span><b>${p.amount ? won(p.amount) : p.days ? p.days + '일' : '—'}</b></div>`).join('') : '<p class="muted" style="margin:0">아직 없어요</p>'}</div>`;
  const pick = id => [...$(id).querySelectorAll('button')].forEach(b => b.onclick = () => $(id).querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)));
  pick('#gd'); pick('#gn');
  $('#out').onclick = () => { ls.del(LS.admin); adminView(view); };
  $('#gmake').onclick = async () => {
    const days = +$('#gd [aria-pressed=true]').dataset.d, n = +$('#gn [aria-pressed=true]').dataset.n;
    try { const keys = await rpc('pr_admin_gift_make', { p_secret: secret, p_days: days, p_count: n, p_max_uses: 1, p_note: $('#gnote').value.trim() });
      copy(keys.map(k => `${k}  ${base}?gift=${k}`).join('\n'), `키 ${keys.length}개를 만들고 복사했어요`); adminView(view); }
    catch { toast('만들지 못했어요'); }
  };
  view.querySelectorAll('.gk').forEach(r => {
    const k = r.dataset.k;
    $('[data-cp]', r).onclick = () => copy(`${base}?gift=${k}`, '선물 링크를 복사했어요');
    const del = $('[data-del]', r); if (del) del.onclick = async () => { await rpc('pr_admin_gift_del', { p_secret: secret, p_key: k }); adminView(view); };
  });
  $('#grant').onclick = async () => {
    const r = await rpc('pr_admin_grant', { p_secret: secret, p_token: $('#gt').value.trim(), p_days: +($('#gdays').value || 0) }).catch(() => null);
    toast(r?.ok ? '기간을 줬어요' : r ? `맞는 손님이 ${r.found}명이에요` : '주지 못했어요'); if (r?.ok) adminView(view);
  };
}

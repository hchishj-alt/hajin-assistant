// 이메일·비밀번호 로그인(v1.102.0, 예전 아이디도 됨), 비밀번호 찾기, 입사 신청, 지금 멤버의 아이디 만들기, PM의 입사 승인 (v1.85.0, 12/05 하진)
// 신청서 칸: 이름·영어 이름·연락처·메일·주소. 집 주소는 본인과 PM만 봄. 승인되면 인맥·연락처에 "우리 팀"으로 보임
import { h, ic, toast, modal, form, busy, confirmBox, clear } from './ui.js';

const S = () => import('./sync.js');
const ID_HINT = '영어 소문자·숫자·_로 4~20자';
const when = at => { try { const d = new Date(at); return `${d.getMonth() + 1}/${d.getDate()}`; } catch { return ''; } };

/* 로그인 칸: 아이디·비밀번호. 아래에 "입사 신청"과 "멤버 코드로 들어가기"(아이디를 아직 안 만든 지금 멤버) */
export function loginBox({ onIn, codeLogin } = {}) {
  const box = h('div.join-box');
  const idIn = h('input.in', { type: 'text', inputmode: 'email', placeholder: '이메일', 'aria-label': '이메일', autocomplete: 'username', autocapitalize: 'off', spellcheck: false });
  const pwIn = h('input.in', { type: 'password', placeholder: '비밀번호', 'aria-label': '비밀번호', autocomplete: 'current-password' });
  const msg = h('p.small.join-msg', { role: 'status', hidden: true });
  const say = (t, bad = true) => { msg.textContent = t; msg.hidden = !t; msg.classList.toggle('bad', bad); };
  const btn = h('button.btn.pri', { type: 'submit' }, '로그인');
  const f = h('form.join-form', { onsubmit: async e => {
    e.preventDefault(); say('');
    if (!idIn.value.trim()) { idIn.focus(); return say('이메일을 적어 주세요'); }
    busy(btn, true, '들어가는 중');
    try {
      const r = await (await S()).loginWithId(idIn.value, pwIn.value);
      if (r.ok) { toast(`${r.member.name} 님, 반가워요`); onIn && onIn(r.member); }
      else say(r.status === 'pending' ? '입사 신청을 받았어요. PM이 승인하면 이 이메일로 들어올 수 있어요.' : r.status === 'rejected' ? '이번 입사 신청은 승인되지 않았어요. PM에게 물어봐 주세요.' : '등록된 멤버가 아니에요. 아래 "입사 신청"을 눌러 주세요.', r.status !== 'pending');
    } catch (err) { say(/Failed to fetch|NetworkError|network/i.test(err.message) ? '인터넷 연결을 확인하고 다시 눌러 주세요.' : err.message); }
    busy(btn, false);
  } }, idIn, pwIn, btn);
  /* v1.101.0 구글(지메일)로 계속하기: 처음이면 바로 입사 신청, 멤버면 바로 들어옴 */
  const gWrap = h('div.join-g', { 'aria-label': '구글로 계속하기' });
  const onG = async (tok, nonce) => {
    say('구글 계정을 확인하는 중이에요', false);
    try {
      let r = await (await S()).loginWithGoogle(tok, nonce);
      if (r.status === 'new') { say(''); r = await googleNew(r); if (!r) return; }
      if (r.ok) { say(''); toast(`${r.member.name} 님, 반가워요`); onIn && onIn(r.member); return; }
      if (r.status === 'member_gmail' || r.status === 'member') return say('이미 멤버예요. 아이디나 멤버 코드로 들어온 뒤 설정 › 동기화에서 [구글 계정 연결]을 한 번 눌러 주세요. 그다음부터 구글 버튼으로 들어와요.', false);
      say(r.status === 'pending' ? (r.applied ? '구글 계정으로 입사 신청을 보냈어요. PM이 승인하면 이 버튼으로 바로 들어와요.' : '입사 신청을 PM이 보고 있어요. 승인되면 이 버튼으로 바로 들어와요.') : '이번 입사 신청은 승인되지 않았어요. PM에게 물어봐 주세요.', r.status !== 'pending');
    } catch (err) { say(/Failed to fetch|NetworkError|network/i.test(err.message) ? '인터넷 연결을 확인하고 다시 눌러 주세요.' : err.message); }
  };
  import('./glogin.js').then(g => { if (!g.ready()) return; const or = h('div.join-or', h('span', '또는 아이디로')); box.prepend(gWrap, or); requestAnimationFrame(() => g.button(gWrap, onG).then(okd => { if (okd === false) { gWrap.remove(); or.remove(); } })); }).catch(() => { });
  box.append(f, msg,
    h('div.row.join-alt', h('button.btn.sm.ghost', { type: 'button', onclick: () => applyModal() }, ic('user', 14), '입사 신청'),
      h('button.btn.sm.ghost', { type: 'button', onclick: () => forgotModal(idIn.value) }, '비밀번호를 잊었어요'),
      codeLogin ? h('button.btn.sm.ghost', { type: 'button', onclick: codeLogin }, '멤버 코드로 들어가기') : null));
  const showPending = async () => { const p = await (await S()).pending(); if (p && p.status === 'pending') { say(`${p.name} 님의 입사 신청(${when(p.at)})을 PM이 보고 있어요. 승인되면 ${p.google ? '구글 버튼으로' : String(p.id || '').includes('@') ? '이 이메일로' : '아이디로'} 들어와 주세요.`, false); if (p.id && !idIn.value) idIn.value = p.id; } };
  showPending().catch(() => { });
  document.addEventListener('hajin:joined', () => { if (box.isConnected) showPending().catch(() => { }); });
  return box;
}

/* 처음 보는 구글 계정: 입사 신청서(이름·영어 이름·연락처·메일·주소)를 적어 보냄, 또는 "이미 멤버예요". 창을 닫으면 아무것도 안 남김 */
function googleNew(g) {
  return new Promise(res => {
    let done = false; const fin = async (v, drop) => { if (done) return; done = true; if (drop) await (await S()).dropGoogle().catch(() => { }); res(v); };
    const close = modal('입사 신청', c => form([
      { k: 'name', label: '이름', req: true },
      { k: 'nameEn', label: '영어 이름' },
      { k: 'phone', label: '연락처', type: 'tel' },
      { k: 'email', label: '메일', type: 'email' },
      { k: 'address', label: '주소 (PM만 봐요)', full: true },
    ], { name: g.name || '', email: g.mail || '' }, async v => {
      try { const r = await (await S()).applyGoogle(v); done = true; c(); res({ ...r, applied: r.status === 'pending' }); }
      catch (e) { done = true; c(); toast(e.message); res(null); }
    }, { submitLabel: '신청 보내기', extra: h('div.stack', { style: { gap: '8px' } },
      h('p.faint.tiny', { style: { margin: 0, lineHeight: 1.6 } }, `구글 ${g.mail || '계정'}으로 가입해요. PM이 승인하면 다음부터 구글 버튼 하나로 들어와요. 이름·영어 이름·연락처·메일은 팀원끼리 보이고, 주소는 본인과 PM만 봐요.`),
      h('button.btn.sm.ghost', { type: 'button', style: { alignSelf: 'flex-start', minHeight: '44px' }, onclick: () => { fin({ ok: false, status: 'member' }, true); close(); } }, '이미 멤버예요')) }),
    { onClose: () => fin(null, true) });
  });
}

/* 비밀번호 찾기: 가입한 이메일로 바꾸는 링크를 보냄 */
export function forgotModal(prefill = '') {
  modal('비밀번호 찾기', close => form([{ k: 'email', label: '가입한 이메일', type: 'email', req: true }], { email: String(prefill || '').includes('@') ? prefill.trim() : '' }, async v => {
    try { await (await S()).resetPassword(v.email); close(); toast('메일을 보냈어요. 메일의 링크를 눌러 새 비밀번호를 정해 주세요'); }
    catch (e) { toast(e.message); }
  }, { submitLabel: '메일 보내기', extra: h('p.faint.tiny', { style: { margin: 0, lineHeight: 1.6 } }, '메일이 안 오면 스팸함을 봐 주세요. 예전에 멤버 코드나 아이디로만 들어오던 멤버는 PM에게 물어봐 주세요.') }));
}

/* 입사 신청서 (v1.102.0: 이메일이 곧 로그인, 비밀번호 찾기도 이 메일로) */
export function applyModal() {
  modal('입사 신청', close => saveable(form([
    { k: 'email', label: '이메일 (로그인·비밀번호 찾기에 써요)', type: 'email', req: true },
    { k: 'pw', label: '비밀번호 (8자 이상)', type: 'password', req: true },
    { k: 'pw2', label: '비밀번호 한 번 더', type: 'password', req: true },
    { k: 'name', label: '이름', req: true },
    { k: 'nameEn', label: '영어 이름' },
    { k: 'phone', label: '연락처', type: 'tel' },
    { k: 'address', label: '주소 (PM만 봐요)', full: true },
  ], {}, async v => {
    if (v.pw !== v.pw2) { toast('비밀번호 두 칸이 달라요'); return; }
    try { await (await S()).applyWithEmail({ email: v.email, password: v.pw, name: v.name, nameEn: v.nameEn, phone: v.phone, address: v.address }); close(); toast('입사 신청을 보냈어요. PM이 승인하면 이 이메일로 로그인해 주세요'); document.dispatchEvent(new CustomEvent('hajin:joined')); }
    catch (e) { toast(e.message); }
  }, { submitLabel: '신청 보내기', extra: h('p.faint.tiny', { style: { margin: 0, lineHeight: 1.6 } }, '이름·영어 이름·연락처·이메일은 팀원끼리 보여요. 주소는 본인과 PM만 봐요. 브라우저가 비밀번호 저장을 물으면 저장해 두면 다음에 자동으로 채워져요.') })));
}
/* 브라우저·아이폰 암호가 아이디·비밀번호를 저장하고 다음에 자동으로 채우게 */
function saveable(f) {
  const I = f.inputs || {}, set = (k, v) => { if (I[k]) I[k].setAttribute('autocomplete', v); };
  set('id', 'username'); set('email', I.pw ? 'username' : 'email'); set('pw', 'new-password'); set('pw2', 'new-password'); set('name', 'name'); set('nameEn', 'off'); set('phone', 'tel'); set('address', 'street-address');
  if (I.id) { I.id.setAttribute('autocapitalize', 'off'); I.id.setAttribute('spellcheck', 'false'); }
  return f;
}

/* 지금 멤버(코드로 들어온 사람)가 이메일·비밀번호 만들기 (v1.102.0) */
export function setLoginModal(onDone) {
  modal('이메일·비밀번호 만들기', close => saveable(form([
    { k: 'email', label: '이메일 (로그인·비밀번호 찾기에 써요)', type: 'email', req: true },
    { k: 'pw', label: '비밀번호 (8자 이상)', type: 'password', req: true },
    { k: 'pw2', label: '비밀번호 한 번 더', type: 'password', req: true },
  ], {}, async v => {
    if (v.pw !== v.pw2) { toast('비밀번호 두 칸이 달라요'); return; }
    try { await (await S()).setMyLogin(v.email, v.pw); close(); toast('다음부터 이 이메일로 들어와요. 멤버 코드는 이제 안 써요'); onDone && onDone(); }
    catch (e) { toast(e.message); }
  }, { submitLabel: '만들기', extra: h('p.faint.tiny', { style: { margin: 0, lineHeight: 1.6 } }, '만들면 멤버 코드로는 더 들어올 수 없어요. 기록은 그대로예요.') })));
}

/* 설정: 지금 로그인에 구글 계정 붙이기 (v1.101.0). 붙어 있으면 메일만 보여 줌 */
export async function googleLinkRow(onDone) {
  const s = await S(), g = await import('./glogin.js');
  if (!g.ready()) return null;
  const mail = s.googleLinked();
  if (mail) return h('p.faint.tiny.join-glinked', { style: { margin: '0 0 8px' } }, ic('check', 12), ` 구글 ${mail}로도 들어와요`);
  const wrap = h('div.join-g');
  const row = h('div.card.flat.join-glink', { style: { margin: '0 0 10px' } },
    h('div.small', h('b', '구글 계정 연결'), h('div.faint.tiny', '연결하면 다음부터 구글 버튼 하나로 들어와요. 기록은 그대로예요.')), wrap);
  requestAnimationFrame(() => g.button(wrap, async (tok, nonce) => {
    try { const m = await s.linkGoogle(tok, nonce); toast(`구글 ${m || '계정'}을 연결했어요`); onDone && onDone(); }
    catch (e) { toast(e.message); }
  }, { text: 'continue_with' }).then(okd => { if (okd === false) row.remove(); }));
  return row;
}

/* PM: 입사 신청 카드 (앱 관리 맨 위). 신청이 없으면 아무것도 안 그림 */
export async function applicantsCard() {
  const s = await S(); let list = [];
  try { if (!(await s.isAdmin())) return null; list = await s.listApplicants(); } catch { return null; }
  if (!list.length) return null;
  const card = h('div.card.join-apps');
  const draw = () => {
    clear(card).append(h('div.card-h', h('h3', ic('user', 16), '입사 신청'), h('span.chip.acc', `${list.length}명`)));
    if (!list.length) { card.append(h('div.empty', '다 처리했어요.')); return; }
    for (const a of list) {
      const role = h('input.in', { placeholder: '역할 (예: 아트, 영상)', 'aria-label': `${a.name} 역할` });
      const yes = h('button.btn.sm.pri', { type: 'button', onclick: async () => { busy(yes, true, '승인 중'); try { await s.decideMember(a.id, true, role.value.trim()); toast(`${a.name} 님을 팀에 넣었어요`); list = list.filter(x => x.id !== a.id); draw(); } catch (e) { toast(e.message); busy(yes, false); } } }, '승인');
      const no = h('button.btn.sm.ghost', { type: 'button', onclick: async () => { if (!(await confirmBox(`${a.name} 님의 입사 신청을 거절할까요?`, '거절'))) return; try { await s.decideMember(a.id, false); list = list.filter(x => x.id !== a.id); draw(); } catch (e) { toast(e.message); } } }, '거절');
      card.append(h('div.join-app',
        h('div.grow', h('div.t', h('b', a.name), a.name_en ? h('span.faint.small', ' ' + a.name_en) : null, h('span.faint.tiny', ` · ${a.login_id ? '@' + a.login_id : a.email || '이메일 가입'} · ${when(a.applied_at)} 신청`)),
          h('div.faint.small', [a.phone, a.login_id ? a.email : ''].filter(Boolean).join(' · ') || '연락처 없음'), a.address ? h('div.faint.tiny', ic('home', 12), ' ', a.address) : null),
        h('div.row.join-do', role, no, yes)));
    }
  };
  draw();
  return card;
}

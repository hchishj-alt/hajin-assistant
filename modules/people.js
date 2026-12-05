// 인맥 · 연락처: 팀이 같이 보는 인맥(팀 공유)과 나만 보는 연락처를 한 목록에서 봄. 아이폰 연락처처럼 첫 글자로 묶어 보여 주고,
// 폰에서 내보낸 연락처 파일(.vcf)을 가져오거나 한 사람을 폰 연락처에 저장함. 가져온 연락처는 나만 보이고 "인맥에 올리기"를 눌러야 팀에 보임
// (11/29 하진: "개인 연락처는 본인만, 중요한 사람만 인맥으로 공유"). 웹앱이라 아이폰 연락처와 저절로 맞춰지지는 않음.
import { h, ic, clear, toast, head, seg, modal, form, todayStr, fmtDate, colorFor, facePic, confirmBox, download, pickFile, tile } from '../js/ui.js';
import * as db from '../js/db.js';
import * as store from '../js/store.js';
import * as brain from '../js/brain.js';
import * as V from '../js/vcard.js';
import { FIELDS } from '../js/fields.js';
import { go } from '../js/app.js';

let scope = 'all', group = '', q = '';
const shared = c => c.team === 'team-main';
const touch = () => matchMedia('(pointer:coarse)').matches;
export default {
  async render(root, params) {
    if (params[0] === 'holiday') return holiday(root);
    if (params[0]) return detail(root, params[0]);
    const body = h('div.ppl');
    const search = h('input', { type: 'search', placeholder: '이름·소속·전화번호로 찾기', value: q, 'aria-label': '사람 찾기' });
    search.addEventListener('input', () => { q = search.value; draw(); });
    root.append(head('인맥 · 연락처', '팀이 같이 보는 인맥과 나만 보는 연락처예요.',
      h('button.btn.sm', { type: 'button', onclick: () => importMenu() }, ic('upload', 14), '가져오기'),
      h('button.btn.sm.pri', { type: 'button', onclick: () => edit(scope === 'team' ? { team: 'team-main' } : { team: '' }) }, ic('plus', 14), '사람')),
      h('div.quick', { style: { marginBottom: '10px' } }, ic('search'), search), body);
    await draw();

    async function draw() {
      clear(body);
      const cs = (await db.list('contacts')).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
      const nTeam = cs.filter(shared).length;
      body.append(h('div.ppl-seg', seg([['all', `전체 ${cs.length}`], ['team', `인맥 ${nTeam}`], ['mine', `내 연락처 ${cs.length - nTeam}`]], scope, v => { scope = v; group = ''; draw(); })));
      let xs = cs.filter(c => scope === 'all' || (scope === 'team') === shared(c));
      const groups = [...new Set(xs.map(c => c.group || '기타'))];
      if (groups.length > 1 && !q.trim()) body.append(h('div.ppl-groups', { role: 'group', 'aria-label': '그룹' }, [['', '모두'], ...groups.map(g => [g, g])].map(([v, l]) => h('button.chip' + (group === v ? '.acc' : ''), { type: 'button', 'aria-pressed': String(group === v), onclick: () => { group = v; draw(); } }, l))));
      if (group) xs = xs.filter(c => (c.group || '기타') === group);
      if (q.trim()) { const qq = q.trim(), qd = V.digits(qq); const hit = brain.similar(qq, xs.map(c => ({ id: c.id, text: `${c.name} ${c.org || ''} ${c.role || ''} ${c.memo || ''} ${c.mbti || ''} ${(c.tags || []).join(' ')} ${c.phone || ''}` })), 50).map(x => x.id); xs = xs.filter(c => hit.includes(c.id) || (c.name || '').includes(qq) || (qd.length >= 3 && V.digits(c.phone).includes(qd))); }
      /* 우리 팀 (12/05 하진: 가입해서 승인된 멤버가 인맥에 "우리 팀"으로). 이름·영어 이름·연락처·메일은 팀원끼리, 주소는 본인과 PM만(서버가 가림) */
      if (!group && scope !== 'mine') {
        const qq = q.trim().toLowerCase(), ros = ((await db.kvGet('sync:roster', [])) || []).filter(r => r.kind !== 'guest' && (!qq || `${r.name} ${r.nameEn || ''} ${r.role || ''} ${r.phone || ''} ${r.email || ''}`.toLowerCase().includes(qq)));
        if (ros.length) body.append(h('div.card.ppl-our', { style: { marginBottom: '12px' } }, h('div.card-h', h('h3', ic('users'), '우리 팀'), h('span.chip', `${ros.length}명`)),
          ros.map(r => h('div.ppl-row', h('button.ppl-main', { type: 'button', onclick: () => teamCard(r) }, avatar({ name: r.name, photo: r.avatar }),
            h('span.grow', h('b', r.name, r.nameEn ? h('span.faint.small', ' ' + r.nameEn) : null), h('span.faint.tiny', [r.role, r.phone].filter(Boolean).join(' · ')))),
            r.phone ? h('a.btn.icon.ghost', { href: 'tel:' + r.phone, 'aria-label': `${r.name}에게 전화` }, ic('phone', 16)) : null))));
      }
      if (!q.trim() && !group && scope !== 'mine') {
        const reach = await store.peopleToReach(), bd = await store.upcomingBirthdays(30);
        if (reach.length) body.append(h('div.card', { style: { marginBottom: '12px' } }, h('div.card-h', h('h3', ic('bell'), '연락할 때가 됐어요')), reach.slice(0, 5).map(c => row(c, `${c.overdue + c.cadence}일째 · 주기 ${c.cadence}일`))));
        if (bd.length) body.append(h('p.ppl-note', ic('cake', 14), `30일 안에 생일: ${bd.slice(0, 4).map(c => c.name).join(', ')}${bd.length > 4 ? ` 외 ${bd.length - 4}명` : ''}`));
      }
      if (!xs.length) { body.append(h('div.card', h('div.empty', cs.length ? (q.trim() ? '찾는 사람이 없어요' : scope === 'team' ? '아직 팀과 같이 보는 인맥이 없어요. 연락처를 열고 "인맥에 올리기"를 눌러 주세요.' : '여기에는 아직 아무도 없어요') : h('span', '아직 연락처가 없어요. 가져오기로 폰 연락처 파일을 넣거나, 소머AI에게 "김민서 010-1234-5678 디자이너"라고 말해도 돼요.')))); return; }
      const card = h('div.card.ppl-card'), marks = [];
      let ch = '';
      for (const c of xs) { const f = initial(c.name); if (f !== ch && !q.trim()) { ch = f; marks.push(f); card.append(h('div.ppl-sec', { 'data-ch': f }, f)); } card.append(row(c)); }
      body.append(card);
      if (marks.length >= 6) body.append(index(marks, card));
    }
    function row(c, sub) {
      return h('div.ppl-row', h('button.ppl-main', { type: 'button', onclick: () => go('people/' + c.id) }, avatar(c),
        h('span.grow', h('b', c.name, shared(c) && scope === 'all' ? h('span.chip.tiny.ppl-team', '인맥') : null), h('span.faint.tiny', sub || [c.org, c.role].filter(Boolean).join(' · ') || c.phone || ''))),
        c.phone ? h('a.btn.icon.ghost', { href: 'tel:' + c.phone, 'aria-label': `${c.name}에게 전화` }, ic('phone', 16)) : null);
    }
    // 오른쪽 가장자리의 첫 글자 줄: 누르거나 문지르면 그 글자로 감 (폰에서만 보임)
    function index(marks, card) {
      const jump = f => { const el = card.querySelector(`.ppl-sec[data-ch="${f}"]`); if (el) el.scrollIntoView({ block: 'start' }); };
      const bar = h('div.ppl-idx', { 'aria-label': '첫 글자로 가기', 'data-noswipe': '' }, marks.map(f => h('button', { type: 'button', 'data-ch': f, onclick: () => jump(f) }, f)));
      bar.addEventListener('touchmove', e => { const t = e.touches[0], el = document.elementFromPoint(t.clientX, t.clientY); if (el && el.dataset && el.dataset.ch && bar.contains(el)) { e.preventDefault(); jump(el.dataset.ch); } }, { passive: false });
      return bar;
    }
    function teamCard(r) {
      const line = (icon, label, v, href) => v ? h('div.li', ic(icon, 16), h('div.grow', h('div.faint.tiny', label), href ? h('a', { href }, v) : h('div', v))) : null;
      modal(r.name + (r.nameEn ? ` · ${r.nameEn}` : ''), () => h('div.stack', h('p.faint.small', { style: { margin: 0 } }, ['우리 팀', r.role].filter(Boolean).join(' · ')),
        line('phone', '연락처', r.phone, r.phone ? 'tel:' + r.phone : ''), line('mail', '메일', r.email || r.gmail, (r.email || r.gmail) ? 'mailto:' + (r.email || r.gmail) : ''), line('home', '주소 (본인과 PM만 봐요)', r.address),
        !r.phone && !r.email && !r.gmail ? h('p.faint.small', '아직 적은 연락처가 없어요.') : null));
    }
    function edit(c = {}) { modal(c.id ? '연락처 고치기' : '새 연락처', close => form(FIELDS.contact, c, async v => { const s = await db.put('contacts', { ...c, ...v }); close(); go('people/' + s.id); })); }

    // ── 가져오기·내보내기 ──
    function importMenu() {
      const act = (icon, label, sub, fn) => h('button.talk-act', { type: 'button', onclick: fn }, ic(icon, 16), h('span.grow', h('b', label), sub ? h('span.faint.tiny', sub) : null));
      const canPick = !!(navigator.contacts && navigator.contacts.select);
      modal('연락처 가져오기', c => h('div.talk-menu',
        h('p.talk-menu-q', '가져온 연락처는 나만 보여요. 팀과 같이 볼 사람만 연락처를 열고 "인맥에 올리기"를 누르면 돼요.'),
        act('upload', '연락처 파일(.vcf) 가져오기', '아이폰·안드로이드·구글 연락처에서 내보낸 파일', () => { c(); importVcf(); }),
        canPick ? act('users', '폰 연락처에서 고르기', '고른 사람만 가져와요', () => { c(); pickPhone(); }) : null,
        act('download', '모두 내보내기(.vcf)', '지금 가진 연락처를 파일 하나로', () => { c(); exportVcf(); }),
        h('p.faint.tiny', { style: { margin: '8px 4px 0' } }, '아이폰에서 파일 만들기: 연락처 앱 → 왼쪽 위 "목록" → "모든 연락처"를 길게 누르기 → "내보내기". 웹앱이라 아이폰 연락처와 저절로 맞춰지지는 않아요.')), { nofocus: true });
    }
    async function exportVcf() {
      const cs = await db.list('contacts'); if (!cs.length) { toast('내보낼 연락처가 없어요'); return; }
      download('somer-contacts.vcf', V.build(cs), 'text/vcard'); toast(`${cs.length}명을 파일로 내보냈어요`);
    }
    async function importVcf() {
      const f = await pickFile('.vcf,text/vcard,text/x-vcard'); if (!f) return;
      let cards = []; try { cards = V.parse(await f.text()); } catch { cards = []; }
      if (!cards.length) { toast('연락처 파일에서 사람을 찾지 못했어요. .vcf 파일이 맞는지 봐 주세요.'); return; }
      await bring(cards);
    }
    async function pickPhone() {
      try { const got = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true });
        const cards = (got || []).map(x => { const phones = (x.tel || []).map(V.pretty).filter(Boolean); return { name: String((x.name || [])[0] || '').trim(), phone: phones[0] || '', phones, email: (x.email || [])[0] || '', org: '', role: '', birthday: '', memo: '' }; }).filter(x => x.name);
        if (cards.length) await bring(cards); } catch (e) { if (!e || e.name !== 'AbortError') toast('폰 연락처를 열지 못했어요'); }
    }
    // 겹치는 사람은 빈 칸만 채워 합치고, 새 사람만 넣음. 넣기 전에 몇 명인지 먼저 보여 줌
    async function bring(cards) {
      const p = V.plan(cards, await db.list('contacts'));
      if (!p.add.length && !p.merge.length) { toast(`새로 넣을 사람이 없어요. ${p.same}명은 이미 있어요.`); return; }
      const parts = [p.add.length ? `새로 ${p.add.length}명` : '', p.merge.length ? `빈 칸을 채워 합칠 사람 ${p.merge.length}명` : '', p.same ? `이미 있어서 그대로 둘 사람 ${p.same}명` : ''].filter(Boolean).join(', ');
      if (!(await confirmBox(`${parts}이에요. 가져올까요? 새로 들어오는 사람은 나만 보여요.`, '가져오기'))) return;
      let n = 0, m = 0; const total = p.add.length + p.merge.length;
      for (const card of p.add) { const { phones, ...rest } = card; await db.put('contacts', { ...rest, memo: [rest.memo, phones && phones.length > 1 ? '다른 번호: ' + phones.slice(1).join(', ') : ''].filter(Boolean).join('\n'), group: '기타', cadence: 0, team: '', src: 'import' }); n++; if (n % 25 === 0) toast(`가져오는 중 ${n + m}/${total}`); }
      for (const x of p.merge) { try { await db.patch(x.id, x.patch); m++; } catch { /* 남이 올린 인맥은 못 고침: 그대로 둠 */ } }
      toast(`${n ? `${n}명을 새로 넣고 ` : ''}${m ? `${m}명은 빈 칸을 채웠어요` : '가져왔어요'}`.replace(/넣고 가져왔어요$/, '넣었어요')); scope = n ? 'mine' : scope; draw();
    }
  },
};
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
function initial(n = '') { n = String(n || '').trim(); const c = n.charCodeAt(0); if (c >= 0xac00 && c <= 0xd7a3) return CHO[Math.floor((c - 0xac00) / 588)].replace('ㄲ', 'ㄱ').replace('ㄸ', 'ㄷ').replace('ㅃ', 'ㅂ').replace('ㅆ', 'ㅅ').replace('ㅉ', 'ㅈ'); return /[A-Za-z]/.test(n[0] || '') ? n[0].toUpperCase() : '#'; }
export const avatar = (c, size = 36) => facePic(c.name, h('div.avatar', { style: { background: colorFor(c.name || ''), width: size + 'px', height: size + 'px', fontSize: size >= 60 ? '22px' : '' } }, (c.name || '?').slice(c.name?.length > 2 ? 1 : 0, c.name?.length > 2 ? 3 : 2)));

// 한 사람을 폰 연락처에 넣을 수 있는 카드로: 폰에서는 공유 창(연락처 앱으로 열기), 컴퓨터는 파일로 받음
async function savePhone(c) {
  const txt = V.build(c), name = (c.name || '연락처').replace(/[\\/:*?"<>|]/g, '').trim() + '.vcf';
  try { const file = new File([txt], name, { type: 'text/vcard' });
    if (touch() && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } } } catch { /* 파일 공유가 안 되는 기기는 내려받기로 */ }
  download(name, txt, 'text/vcard'); toast(touch() ? '받은 파일을 열면 연락처에 넣을 수 있어요' : '연락처 카드를 받았어요. 폰으로 보내서 열면 연락처에 들어가요.');
}

// 명절·연휴 인사 목록 (12/05 하진): 전화번호가 있는 사람을 한 번에 뽑아 고르고, 이름·번호를 복사하거나 문자로 보냄
async function holiday(root) {
  const HD = await import('../js/holiday.js'), today = todayStr(), hd = HD.next(today, 60) || { name: '연휴', day: today, from: today };
  const all = HD.greetList(await db.list('contacts')), groups = [...new Set(all.map(c => c.group || '기타'))];
  const picked = new Set(all.filter(c => ['팀', '클라이언트', '협력사', '투자·지원'].includes(c.group)).map(c => c.id)); if (!picked.size) all.forEach(c => picked.add(c.id));
  let g = '';
  const msg = h('textarea.in', { rows: 2, 'aria-label': '인사말' }, `즐거운 ${hd.name} 보내세요! 올해도 고마웠어요.`);
  const list = h('div.card.pad0.hd-list'), count = h('b');
  const back = h('a.btn.sm.ghost', { href: '#/people', 'data-back': '', onclick: e => { e.preventDefault(); import('../js/nav.js').then(N => N.backTo('#/people')); } }, ic('left', 14), '인맥');
  const sel = () => all.filter(c => picked.has(c.id));
  const copy = async (txt, ok) => { try { await navigator.clipboard.writeText(txt); toast(ok); } catch { toast('복사 권한이 없어요'); } };
  const paint = () => {
    clear(list); const xs = all.filter(c => !g || (c.group || '기타') === g);
    if (!xs.length) list.append(h('div.empty', '전화번호가 있는 연락처가 없어요.'));
    for (const c of xs) list.append(h('label.hd-row', h('input', { type: 'checkbox', checked: picked.has(c.id), onchange: e => { e.target.checked ? picked.add(c.id) : picked.delete(c.id); count.textContent = `${picked.size}명`; } }),
      h('span.grow', h('b', c.name), h('small.faint', [c.group, c.org, c.phone].filter(Boolean).join(' · '))),
      h('a.btn.sm.ghost', { href: 'sms:' + c.phone + '?body=' + encodeURIComponent(msg.value), 'aria-label': `${c.name}에게 문자`, onclick: e => e.stopPropagation() }, ic('msg', 14))));
    count.textContent = `${picked.size}명`;
  };
  root.append(h('div.row', { style: { marginBottom: '6px' } }, back), head(`${hd.name} 인사 목록`, `${+hd.from.slice(5, 7)}/${+hd.from.slice(8, 10)}부터 연휴예요. 전화번호가 있는 사람을 한 번에 모았어요.`),
    h('div.card.hd-top', h('label.f', '인사말', msg), h('div.row', { style: { gap: '8px', flexWrap: 'wrap', marginTop: '8px' } }, h('span.small', '고른 사람 ', count),
      h('button.btn.sm', { type: 'button', onclick: () => copy(HD.copyText(sel()), `${picked.size}명 이름·번호를 복사했어요`) }, ic('copy', 14), '이름·번호 복사'),
      h('button.btn.sm', { type: 'button', onclick: () => copy(msg.value, '인사말을 복사했어요') }, ic('copy', 14), '인사말 복사'))),
    groups.length > 1 ? h('div.ppl-groups', { role: 'group', 'aria-label': '그룹' }, [['', '모두'], ...groups.map(x => [x, x])].map(([v, l]) => h('button.chip' + (g === v ? '.acc' : ''), { type: 'button', 'aria-pressed': String(g === v), onclick: e => { g = v; e.currentTarget.parentNode.querySelectorAll('.chip').forEach(b => { b.classList.toggle('acc', b === e.currentTarget); b.setAttribute('aria-pressed', String(b === e.currentTarget)); }); paint(); } }, l))) : null,
    list);
  paint();
}
async function detail(root, id) {
  const c = await db.get(id);
  if (!c || c.deleted || c.col !== 'contacts') { root.append(h('div.empty', '연락처를 찾을 수 없어요'), h('p', { style: { textAlign: 'center' } }, h('a.btn', { href: '#/people' }, '인맥으로'))); return; }
  const A = await import('../js/admin.js'); const me = await A.who(), mine = await A.canEdit(c);
  const inter = (await db.list('interactions')).filter(i => i.contactId === id).sort((a, b) => b.date.localeCompare(a.date));
  const meetings = (await db.list('meetings')).filter(m => (m.attendees || '').includes(c.name));
  const tasks = (await db.list('tasks')).filter(t => t.who === c.name && !t.done);
  const logBtn = kind => h('button.btn.sm', { type: 'button', onclick: () => log(kind) }, ic({ 통화: 'phone', 만남: 'users', 메시지: 'msg', 메일: 'mail' }[kind], 14), kind);
  const since = c.lastContact ? Math.floor((Date.now() - new Date(c.lastContact)) / 864e5) : null;
  const quick = (icon, label, attrs) => h(attrs.href ? 'a.ppl-q' : 'button.ppl-q', { ...(attrs.href ? {} : { type: 'button' }), ...attrs }, h('span.ppl-qi', ic(icon, 18)), h('span', label));
  const back = h('a.btn.sm.ghost', { href: '#/people', 'data-back': '', onclick: e => { e.preventDefault(); import('../js/nav.js').then(N => N.backTo('#/people')); } }, ic('left', 14), '인맥');
  const shareRow = h('div.ppl-share');
  const paintShare = () => { clear(shareRow).append(h('span.chip' + (shared(c) ? '.acc' : ''), shared(c) ? '팀이 같이 보는 인맥' : '나만 보는 연락처'),
    mine ? h('button.btn.sm', { type: 'button', onclick: toggleShare }, ic(shared(c) ? 'user' : 'users', 14), shared(c) ? '나만 보기로 바꾸기' : '인맥에 올리기') : h('span.faint.tiny', `${c.by || '팀원'} 님이 올린 인맥이에요`)); };
  async function toggleShare() {
    if (!shared(c) && !me.loggedIn) { toast('멤버 코드로 로그인하면 팀과 같이 볼 수 있어요', { label: '로그인', fn: () => go('settings/sync') }); return; }
    if (shared(c) && !(await confirmBox(`${c.name} 님을 나만 보기로 바꿀까요? 팀원 화면에서는 사라져요.`, '바꾸기'))) return;
    try { const to = shared(c) ? '' : 'team-main'; await db.patch(id, { team: to }); c.team = to; paintShare(); toast(to ? '인맥에 올렸어요. 팀원도 볼 수 있어요.' : '나만 보기로 바꿨어요'); } catch (e) { toast(e.message); }
  }
  paintShare();
  root.append(
    h('div.row', { style: { marginBottom: '6px' } }, back),
    h('div.card.ppl-top', avatar(c, 72), h('h1', c.name), [c.role, c.org, c.group].filter(Boolean).length ? h('p.muted', [c.role, c.org, c.group].filter(Boolean).join(' · ')) : null, shareRow,
      h('div.ppl-qs', c.phone ? quick('phone', '전화', { href: 'tel:' + c.phone }) : null, c.phone ? quick('msg', '문자', { href: 'sms:' + c.phone }) : null, c.email ? quick('mail', '메일', { href: 'mailto:' + c.email }) : null,
        quick('download', touch() ? '폰에 저장' : '카드 받기', { onclick: () => savePhone(c), 'aria-label': '폰 연락처에 저장' }),
        quick('send', '공유', { onclick: async () => (await import('../js/share.js')).open('person', c), 'aria-label': '메신저로 공유' })),
      mine ? h('div.ppl-edit', h('button.btn.sm.ghost', { type: 'button', onclick: () => modal('연락처 고치기', close => form(FIELDS.contact, c, async v => { await db.put('contacts', { ...c, ...v }); close(); go('people/' + id); })) }, ic('edit', 14), '고치기'),
        h('button.btn.sm.ghost', { type: 'button', onclick: async () => { if (await confirmBox(`${c.name}님을 지울까요?`, '지우기')) { try { await db.remove(id); go('people'); } catch (e) { toast(e.message); } } } }, ic('trash', 14), '지우기')) : null),
    h('div.tiles', { style: { margin: '14px 0' } }, tile('clock', since == null ? '–' : since + '일', '마지막 연락 후'), tile('msg', inter.length, '기록'), tile('mic', meetings.length, '함께한 회의'), tile('check2', tasks.length, '맡긴 일')),
    h('div.grid.g2',
      h('div.card', h('div.card-h', h('h3', ic('file'), '정보')), h('div.list',
        [['전화', c.phone], ['이메일', c.email], ['생일', c.birthday && fmtDate(c.birthday)], ['MBTI', c.mbti], ['SNS', c.sns], ['메모', c.memo]].filter(x => x[1]).map(([k, v]) => h('div.li', h('div.faint.small', { style: { width: '70px', flex: 'none' } }, k), h('div.grow.small.prose', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, /^https?:/.test(v) ? h('a', { href: v, target: '_blank', rel: 'noopener' }, v) : v))))),
      h('div.card', h('div.card-h', h('h3', ic('msg'), '연락 기록'), h('div.row', logBtn('통화'), logBtn('만남'), logBtn('메시지'))),
        inter.length ? h('div.timeline', inter.map(i => h('div.tl-i', h('div.faint.tiny', `${fmtDate(i.date)} · ${i.kind}`), h('div.small', i.memo || '')))) : h('div.empty', '연락할 때마다 기록하면 다음 대화가 쉬워져요'),
        meetings.length ? h('div', { style: { marginTop: '10px' } }, h('div.small', { style: { fontWeight: 650 } }, '함께한 회의'), meetings.map(m => h('div.li.click', { onclick: () => go('meetings/' + m.id) }, ic('mic', 14), h('div.small.grow', m.title), h('span.faint.tiny', m.date)))) : null,
        tasks.length ? h('div', { style: { marginTop: '10px' } }, h('div.small', { style: { fontWeight: 650 } }, '맡긴 일'), tasks.map(t => h('div.li', ic('check2', 14), h('div.small.grow', t.title), h('span.faint.tiny', t.due || '')))) : null)));

  function log(kind) {
    modal(`${kind} 기록`, close => form([{ k: 'date', label: '날짜', type: 'date', default: todayStr() }, { k: 'memo', label: '무슨 얘기를 했나요', type: 'textarea', rows: 4 }], {}, async v => {
      await db.put('interactions', { contactId: id, kind, ...v });
      if (!c.lastContact || v.date > c.lastContact) { try { await db.patch(id, { lastContact: v.date }); } catch { /* 남이 올린 인맥이면 기록만 남김 */ } }
      close(); go('people/' + id);
    }));
  }
}

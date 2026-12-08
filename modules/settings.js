import { h, ic, clear, toast, head, seg, modal, form, confirmBox, download, pickFile, busy, colorFor, facePic, faceOf, COLORS } from '../js/ui.js';
import * as Install from '../js/install.js';
import { panel as alarmPanel } from '../js/alarmui.js';
import * as db from '../js/db.js';
import { VERSION } from '../js/version.js';
import { applyTheme, go, loadFaces } from '../js/app.js';

export default {
  async render(root, params) {
    const name = await db.kvGet('name', '하진');
    const theme = await db.kvGet('theme', 'auto');
    const accent = await db.kvGet('accent', '#2f6fdd');
    const est = await navigator.storage?.estimate?.().catch(() => null);
    const persisted = await navigator.storage?.persisted?.().catch(() => false);

    const nameIn = h('input.in', { value: name, onchange: async () => { await db.kvSet('name', nameIn.value.trim() || '하진'); toast('저장했어요'); } });
    const goalIn = h('input.in', { type: 'number', value: Math.round((await db.kvGet('focusGoal', 240)) / 60), onchange: async () => db.kvSet('focusGoal', (+goalIn.value || 4) * 60) });
    const accIn = h('input', { type: 'color', 'aria-label': '강조 색', value: accent, oninput: async () => { await db.kvSet('accent', accIn.value); applyTheme(); } });
    const sec = (title, iconName, ...kids) => h('div.card', { style: { marginBottom: '14px' }, id: 'sec-' + iconName }, h('div.card-h', h('h3', ic(iconName), title)), ...kids);

    /* 12/05 하진: 설정이 길고 복잡해서 타고 들어가게. 첫 화면은 목록, 누르면 #/settings/<키> */
    const PAGES = [
      ['profile', '내 프로필', 'user', '사진·색·부를 이름', async () => [await profileSection(sec, nameIn, name), await (async () => { const H = await import('../js/helper.js'); const me = await H.who(); return me.local ? sec('내 역할', 'users', h('p.small.muted', '역할에 맞춰 소머AI가 먼저 권하는 것이 달라져요. 로그인하면 관리자가 정한 역할을 써요.'), H.rolePicker(me, () => toast('역할에 맞췄어요'))) : null; })()]],
      ['screen', '화면 · 색', 'palette', '밝게·어둡게, 색 조합, 일정 종류 색', async () => [      sec('화면 · 색 조합', 'palette',
        h('div.row', { style: { marginBottom: '12px' } }, seg([['auto', '시스템 따라'], ['light', '밝게'], ['dark', '어둡게']], theme, async v => { await db.kvSet('theme', v); await applyTheme(v); go('settings/screen'); })),
        await palettePicker()), await labelSection()]],
      ['greet', '인사말', 'smile', '안부·교훈·내 좌우명', async () => [await greetSection()]],
      ['home', '메인 화면 · 메뉴 순서', 'menu', '홈 화면 카드, 메뉴 순서·숨기기, 처음 화면', async () => [await homeMenuSection()]],
      ['alarm', '알림', 'bell', '일정·마감·아침 브리핑', async () => [      sec('알림', 'bell', h('p.small.muted', '일정 시작 전, 할 일 마감, 아침 브리핑을 알려요. 멤버 코드로 로그인하고 켜면 앱을 닫아도 와요.'), alarmPanel())]],
      ['sync', '폰·PC 동기화', 'refresh', '로그인, 팀과 맞추기', async () => [await syncSection(false)]],
      ['ai', '외부 AI 연결', 'sparkles', 'Gemini 키', async () => [      sec('외부 AI 연결', 'sparkles', h('p.small.muted', '링크 본문 읽기와 페이지 이미지 찾기는 키 없이 돼요. 구글 Gemini 무료 키를 넣으면 쓴 말을 AI가 먼저 읽어서 날짜·사람·종류를 정리하고, 소머AI가 질문과 대화에 앱 기록을 보고 답하고, 링크·회의록·마인드맵·문서 요약, SNS 캡션, 지원사업 순위 설명, 자료 태그도 AI가 써요. 인터넷이 없거나 키가 없으면 앱 안 규칙이 대신해요. AI가 만든 항목은 늘 확인 대기로만 들어가요. 멤버 코드로 로그인한 기기는 팀 공용 키를 받아서 바로 쓰고, 로그인하지 않은 기기에는 아래 “키 보내기”나 “따라 하며 연결하기”로 넣을 수 있어요.'),
        (() => { const i = h('input.in', { type: 'password', placeholder: 'Gemini API 키 (선택)', autocomplete: 'off', 'aria-label': 'Gemini API 키' }); const on = h('input', { type: 'checkbox', onchange: () => db.kvSet('ai:on', on.checked) }); const out = h('span.faint.tiny');
          import('../js/ai.js').then(async AI => { i.value = (await db.kvGet(AI.KEY, '')) || ''; on.checked = await db.kvGet('ai:on', true); });
          const teamBox = h('div.stack'); const drawTeam = async () => { const S = await import('../js/sync.js'); const f = await S.aiKeyInfo(); clear(teamBox); if (!f.hasServer) return;
            if (f.fromTeam) teamBox.append(h('p.small', ic('users', 13), ' 팀 공용 키를 쓰는 중이에요. 따로 넣지 않아도 돼요.'));
            else if (!f.signedIn) teamBox.append(h('p.small.muted', '멤버 코드로 로그인하면 팀 공용 키를 받아서 바로 쓸 수 있어요 (아래 동기화에서 로그인).'));
            else if (f.admin) { const sh = h('input', { type: 'checkbox', checked: f.share, onchange: async () => { const r = await S.setShareKey(sh.checked); toast(sh.checked ? (r && r.ok ? '팀이 이 키를 같이 써요' : '키를 저장하면 팀에 올라가요') : '팀 공용 키를 내렸어요'); } }); teamBox.append(h('label.row.small', { style: { gap: '8px', cursor: 'pointer', minHeight: '44px' } }, sh, '이 키를 팀이 같이 쓰기 (내 다른 기기와 팀원은 로그인만 하면 AI가 돼요)')); }
            else teamBox.append(h('p.small.muted', '팀 공용 키가 아직 없어요. 관리자가 키를 넣으면 이 기기도 같이 써요.')); };
          drawTeam().catch(() => { });
          return h('div.stack', teamBox, h('div.row', { style: { gap: '6px' } }, h('div.grow', i), h('button.btn.sm', { onclick: async () => { const AI = await import('../js/ai.js'); await db.kvSet(AI.KEY, i.value.trim()); await db.kvSet('ai:model', ''); await db.kvSetRaw('me:aiteam', false); import('../js/sync.js').then(S => S.teamKey()).then(() => drawTeam()).catch(() => { }); if (!i.value.trim()) { out.textContent = '키를 지웠어요. 앱 안 규칙만 써요.'; return; } out.textContent = '시험하는 중…'; try { const a = await AI.ask('“연결됐어요”라고만 답해.'); out.textContent = `잘 돼요: ${a.slice(0, 30)} (${await db.kvGet('ai:model', '')})`; } catch (e) { out.textContent = e.message; } } }, '저장하고 시험')), out,
            h('label.row.small', { style: { gap: '8px', cursor: 'pointer' } }, on, '쓴 말을 AI가 먼저 읽기'),
            h('div.row', { style: { gap: '6px', flexWrap: 'wrap' } },
              h('button.btn.sm', { onclick: async () => (await import('../js/keyshare.js')).showQR() }, ic('phone', 14), '폰·아이패드로 키 보내기'),
              h('button.btn.sm', { onclick: async () => (await import('../js/keyshare.js')).scan(k => { i.value = k; out.textContent = '키를 받았어요. 바로 쓸 수 있어요.'; }) }, ic('camera', 14), 'QR로 키 받기'),
              h('button.btn.sm', { onclick: async () => (await import('../js/keyshare.js')).guide(async () => { i.value = (await db.kvGet('secret:gemini', '')) || ''; on.checked = true; }) }, ic('sparkles', 14), '따라 하며 연결하기')),
            h('p.faint.tiny', '키 받는 곳: ', h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'Google AI Studio'), ' → API 키 만들기(무료, 카드 등록 없음). 키는 이 기기에 저장되고, 관리자가 넣은 키는 로그인한 팀원 기기가 같이 써요(위에서 끌 수 있어요). 공개 저장소에는 올라가지 않아요. AI를 쓸 때는 그 문장이나 링크 본문, 답장을 추천받을 때는 받은 메시지가, 소머AI에게 질문할 때는 할 일·일정·돈 기록의 제목·날짜·금액과 사람 이름(전화번호·메모 본문은 빼고)이 구글로 전송되고, 무료 등급은 구글이 품질 개선에 쓸 수 있으니 민감한 내용은 피해 주세요.')); })())]],
      ['data', '데이터 · 백업', 'shield', '백업, 복원, 지우기', async () => [      sec('데이터', 'shield',
        h('p.small.muted', `모든 기록은 이 기기 안에만 있어요. ${est ? `사용 ${(est.usage / 1e6).toFixed(1)}MB` : ''}${persisted ? ' · 자동 삭제 방지 켜짐' : ''}`),
        h('div.row', { style: { marginTop: '8px' } },
          h('button.btn.sm', { onclick: async () => download(`hajin-backup-${db.dayOf(new Date())}.json`, JSON.stringify(await db.exportAll()), 'application/json') }, ic('download', 14), '백업 (기록만)'),
          h('button.btn.sm', { onclick: async e => { const btn = e.currentTarget; busy(btn, true, '묶는 중'); try { download(`hajin-backup-full-${db.dayOf(new Date())}.json`, JSON.stringify(await db.exportAll({ withBlobs: true })), 'application/json'); } catch (er) { toast('사진·녹음이 너무 많아 한 파일로 묶지 못했어요. “백업 (기록만)”을 써 주세요.'); } finally { busy(btn, false); } } }, ic('download', 14), '백업 (사진·녹음 포함)'),
          h('button.btn.sm', { onclick: async () => { const f = await pickFile('.json,application/json'); if (!f) return; try { await db.importAll(JSON.parse(await f.text())); toast('복원했어요'); setTimeout(() => location.reload(), 600); } catch (e) { toast(e.message); } } }, ic('upload', 14), '복원'),
          h('button.btn.sm.ghost.danger', { onclick: async () => { if (!(await confirmBox('모든 기록을 지울까요? 되돌릴 수 없어요. 먼저 백업을 권해요.', '모두 지우기'))) return; indexedDB.deleteDatabase('hajin-assistant'); toast('지웠어요'); setTimeout(() => location.reload(), 600); } }, '모두 지우기')),
        h('p.faint.tiny', { style: { marginTop: '8px' } }, '동기화를 켜면 폰과 PC가 자동으로 맞춰져요. 백업 파일은 만약을 위한 사본이에요.'))]],
      ['update', '업데이트 · 설치', 'download', `지금 v${VERSION}`, async () => [      sec('업데이트', 'refresh', h('p.small.muted', '새 버전이 올라오면 앱이 스스로 받아 두고 "업데이트" 알림을 띄워요. 기록은 그대로 남아요.'),
        h('div.row', { style: { marginTop: '8px' } }, h('span.chip', `현재 v${VERSION}`), h('button.btn.sm', { onclick: async () => { const r = await navigator.serviceWorker?.getRegistration(); if (!r) { toast('오프라인 모드가 아직 준비 안 됐어요'); return; } await r.update().catch(() => { }); if (r.waiting) { toast('새 버전으로 바꾸는 중이에요'); r.waiting.postMessage('skip'); return; } if (r.installing) { const w = r.installing; toast('새 버전을 받는 중이에요'); w.addEventListener('statechange', () => { if (w.state === 'installed') w.postMessage('skip'); }); return; } toast('최신 버전이에요'); } }, '지금 확인'))),
      sec('앱으로 설치', 'phone', h('p.small.muted', '스토어 없이 무료로 홈 화면에 설치해요. 아이폰·아이패드·안드로이드·PC 모두 돼요.'),
        h('div.row', { style: { margin: '8px 0 10px' } }, Install.where().installed ? h('span.chip.ok', ic('check', 14), '앱으로 설치돼 있어요') : h('button.btn.pri', { type: 'button', style: { minHeight: '44px' }, onclick: () => Install.guide() }, ic('download', 16), '설치하기')),
        h('div.list',
        h('div.li', h('b.small', { style: { width: '70px' } }, '아이폰'), h('span.small', 'Safari로 열기 → 공유 버튼 → "홈 화면에 추가"')),
        h('div.li', h('b.small', { style: { width: '70px' } }, '안드로이드'), h('span.small', 'Chrome으로 열기 → 메뉴 ⋮ → "앱 설치" 또는 "홈 화면에 추가"')),
        h('div.li', h('b.small', { style: { width: '70px' } }, 'PC'), h('span.small', 'Chrome·Edge 주소창 오른쪽 설치 아이콘'))))]],
      ['tour', '앱 둘러보기', 'book', '처음 쓰는 사람을 위한 30초 안내', null, '#/today/tour'],
      ['gripe', '불편 접수하기', 'flag', '쓰다 불편한 것 알리기', null, '#/dev'],
      ['look', '꾸미기', 'palette', '글자 크기, 모서리, 배경, 움직임', null, '#/look'],
    ];
    /* 12/07 하진: PC 위젯 창 '맨 위에 두기'는 PC 위젯 안에서만(설정 › PC 위젯) */
    if (window.somerWidget) PAGES.splice(PAGES.findIndex(x => x[0] === 'sync') + 1, 0, ['widget', 'PC 위젯', 'pin', '창을 다른 창 위에 둘지', async () => [await widgetSection(sec)]]);
    const pg = PAGES.find(x => x[0] === params[0]);
    if (pg && pg[4]) { root.append(head(pg[1], null)); for (const el of await pg[4]()) if (el) root.append(el); return; }
    { const H = await import('../js/helper.js'); const me = await H.who().catch(() => ({})); const nm = me.name || name; if (nm) PAGES[0][3] = [nm, me.role].filter(Boolean).join(' · ') + ' · 사진·색'; }   /* 첫 줄에 내 이름·역할 */
    root.append(head('설정', `소머스튜디오 v${VERSION}`), h('div.card.pad0.set-list', PAGES.map(([k, t, icon, sub, , href]) => h('a.set-row', { href: href || '#/settings/' + k }, h('span.set-ic', ic(icon, 18)), h('span.grow', h('b', t), h('small', sub)), ic('right', 16)))));
  },
};

// 내 프로필: 사진과 색은 내가 정하고 팀원 화면에도 바로 보임. 이름은 관리자가 정한 것만
const FACE_COLORS = [...COLORS, '#111827', '#0ea5e9', '#f43f5e', '#84cc16'];
async function shrink(file, px = 128) {   // 가운데를 정사각형으로 잘라 작게 줄임 (서버에 글자로 넣을 수 있는 크기)
  const img = await new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('그림 파일을 열지 못했어요')); }; i.src = u; });
  const side = Math.min(img.naturalWidth, img.naturalHeight); if (!side) throw new Error('그림 파일을 열지 못했어요');
  for (const [size, q] of [[px, .85], [px, .7], [96, .7], [72, .6]]) { const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    const d = c.toDataURL('image/jpeg', q); if (d.length <= 38000) return d; }
  throw new Error('사진이 너무 커요. 다른 사진으로 해 주세요');
}
async function profileSection(sec, nameIn, localName) {
  const meM = await db.kvGet('me:member', null);
  const box = h('div');
  const draw = async () => {
    const who = meM ? meM.name : localName, f = faceOf(who) || {}, col = f.color || colorFor(who || '?');
    const save = async patch => {
      try {
        const S = await import('../js/sync.js');
        if (meM && await S.me()) await S.setProfile(patch);
        else { if (meM) toast('지금은 로그인이 풀려 있어서 이 기기에만 바꿨어요'); const cur = (await db.kvGet('me:face', null)) || {}; await db.kvSetRaw('me:face', { color: patch.color ?? cur.color ?? '', avatar: patch.avatar ?? cur.avatar ?? '' }); }
        await loadFaces(); await draw(); toast(meM ? '바꿨어요. 팀원 화면에도 바로 보여요' : '바꿨어요');
      } catch (e) { toast(e.message || '바꾸지 못했어요'); }
    };
    const pic = facePic(who, h('span.avatar', { style: { background: col, width: '64px', height: '64px', fontSize: '24px' } }, (who || '?').slice(who && who.length > 2 ? 1 : 0, who && who.length > 2 ? 2 : 1)));
    const pick = h('button.btn.sm', { type: 'button', onclick: async () => { const file = await pickFile('image/*'); if (!file) return; busy(pick, true, '올리는 중'); try { await save({ avatar: await shrink(file) }); } catch (e) { toast(e.message || '사진을 넣지 못했어요'); } finally { busy(pick, false); } } }, ic('image', 14), f.avatar ? '사진 바꾸기' : '사진 넣기');
    const drop = f.avatar ? h('button.btn.sm.ghost', { type: 'button', onclick: () => save({ avatar: '' }) }, '사진 빼기') : null;
    const custom = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(col) ? col : '#2f6fdd', 'aria-label': '다른 색 고르기', style: { width: '44px', height: '44px', padding: '0', border: '0', background: 'none' }, onchange: () => save({ color: custom.value }) });
    box.replaceChildren(
      h('div.row.nowrap', { style: { gap: '14px', alignItems: 'center', marginBottom: '12px' } }, pic,
        h('div.grow', h('div', h('b', who || '이름 없음'), meM && meM.role ? h('span.chip', { style: { marginLeft: '6px' } }, meM.role) : null),
          h('p.faint.tiny', { style: { margin: '2px 0 0' } }, meM ? (meM.is_admin ? '이름과 역할은 관리자 화면의 멤버에서 바꿔요.' : '이름과 역할은 관리자가 정해요. 바꾸려면 관리자에게 말해 주세요.') : '멤버 코드로 로그인하면 사진과 색이 팀원 화면에도 보여요.'))),
      h('div.row', { style: { gap: '8px', marginBottom: '12px' } }, pick, drop),
      h('div.small.muted', { style: { marginBottom: '6px' } }, '내 색'),
      h('div.swatches.face-sw', FACE_COLORS.map(c => h('button.sw' + (c.toLowerCase() === String(col).toLowerCase() ? '.on' : ''), { type: 'button', 'aria-label': '색 ' + c, style: { background: c }, onclick: () => save({ color: c }) })), custom),
      meM && !meM.is_admin ? null : h('div.grid.g2', { style: { marginTop: '14px' } }, h('label.f', meM ? '소머AI가 부를 이름' : '부를 이름', nameIn)));
  };
  await draw();
  return sec('내 프로필', 'user', box);
}
/* 메인 화면 카드 순서·켜고 끄기, 메뉴 순서·숨기기, 처음 화면 (예전 꾸미기에 있던 것) */
// 오늘 화면 인사말 (12/05 하진): 안부(기본) · 교훈(날마다 바뀜) · 직접 쓰기(좌우명, 날마다 돌아가거나 하나 고정)
async function greetSection() {
  const G = await import('../js/greet.js');
  const box = h('div.card', { style: { marginBottom: '14px' } });
  let g = await G.get(), timer = 0; const nm = await db.kvGet('name', '');
  const prev = h('div.gr-prev', { 'aria-live': 'polite' });
  const showPrev = () => { const l = G.line(g); clear(prev); prev.append(l ? `“${l.t}”` : (g.mode === 'mine' ? '아래에 문구를 적으면 여기 보여요' : `${nm ? nm + '님, ' : ''}${G.hiAt()}`), l && l.by ? h('small', l.by) : g.mode === 'hi' ? h('small', '할 일·일정이 없을 때 큰 글씨로, 있으면 남은 일을 먼저 보여 줘요') : null); };
  const draw = () => {
    clear(box);
    box.append(h('div.card-h', h('h3', ic('smile'), '인사말')), h('p.small.muted', { style: { marginBottom: '10px' } }, '오늘 화면 맨 위, 날짜 아래에 보이는 말이에요. 내 폰·PC에 같이 적용돼요.'),
      h('div.gr-modes', { role: 'radiogroup', 'aria-label': '인사말 방식' }, G.MODES.map(([k, t, sub]) => h('button.gr-mode' + (g.mode === k ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(g.mode === k), onclick: async () => { g = await G.save({ mode: k }); draw(); } }, h('b', t), h('small', sub)))),
      h('div.faint.small', '오늘 보일 말'), prev);
    if (g.mode === 'mine') {
      const ta = h('textarea.in.gr-list', { rows: 5, placeholder: '한 줄에 하나씩 적어요\n예) 완벽보다 완성\n예) 오늘도 한 걸음', 'aria-label': '내 인사말 목록 (한 줄에 하나)' });
      ta.value = (g.list || []).join('\n');
      const put = async () => { clearTimeout(timer); g = await G.save({ list: ta.value.split('\n') }); showPrev(); };
      ta.addEventListener('input', () => { clearTimeout(timer); g = { ...g, list: ta.value.split('\n').map(x => x.trim()).filter(Boolean) }; showPrev(); timer = setTimeout(put, 500); });
      ta.addEventListener('blur', put);
      box.append(ta, h('div.gr-pick', { role: 'radiogroup', 'aria-label': '여러 줄일 때' }, [['day', '날마다 돌아가며'], ['fixed', '첫 줄만 늘']].map(([k, t]) => h('button.btn.sm' + (g.pick === k ? '.pri' : ''), { type: 'button', role: 'radio', 'aria-checked': String(g.pick === k), onclick: async () => { await put(); g = await G.save({ pick: k }); draw(); } }, t))));
    }
    showPrev();
  };
  draw();
  return box;
}
async function homeMenuSection() {
  const L = await import('../js/look.js'); const T = await import('./today.js'); const { MODULES, SECS, ORDER_KEY, buildNav, canOpen } = await import('../js/app.js');
  const adm = await (await import('../js/admin.js')).isAdmin();
  const box = h('div');
  const draw = async () => {
    const cur = await L.get(); const order = T.homeOrder(cur); const mo = await db.kvGet(ORDER_KEY, []);
    const set = async patch => { await L.save(patch); draw(); };
    const HE = await import('../js/homeedit.js'); const guest = (await (await import('../js/admin.js')).who()).guest;
    const home = h('div.card', { style: { marginBottom: '14px' } }, h('div.card-h', h('h3', ic('home'), '메인 화면'), h('a.btn.sm.ghost', { href: '#/today/edit' }, '홈 화면에서 편집')), h('p.small.muted', { style: { marginBottom: '10px' } }, '줄을 끌어서 순서를 바꾸고, − 로 빼고, 위젯 추가에서 다시 넣어요. 폰과 PC가 같은 배치를 써요.'),
      HE.editor({ labels: T.HOME, order, off: cur.homeOff || [], skip: guest ? ['people', 'activity'] : [], onChange: v => L.save(v) }));
    const menu = h('div.card', { style: { marginBottom: '14px' } }, h('div.card-h', h('h3', ic('menu'), '메뉴 순서')), h('p.small.muted', { style: { marginBottom: '6px' } }, '묶음 안에서 위아래로 옮기고, 안 쓰는 건 숨겨요. 아래 탭(홈·일정·소머AI·대기함·메뉴)은 그대로예요.'));
    for (const [sec, nm] of SECS) {
      const all = MODULES.filter(m => !m.hidden && !m.tab && (m.sec || 'home') === sec && canOpen(m, adm)).map((m, i) => ({ m, i })).sort((a, b) => ((mo.indexOf(a.m.id) + 1) || 999) - ((mo.indexOf(b.m.id) + 1) || 999) || a.i - b.i).map(x => x.m);
      if (!all.length) continue; menu.append(h('div.faint.small.menu-h', nm || (sec === 'home' ? '메인' : '설정')));
      all.forEach((m, i) => { const off = cur.hidden.includes(m.id);
        const mv = d => async () => { const ids = all.map(x => x.id); const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; const rest = mo.filter(x => !ids.includes(x)); await db.kvSet(ORDER_KEY, [...rest, ...ids]); await buildNav(); draw(); };
        menu.append(h('div.li', { style: { opacity: off ? .5 : 1 } }, ic(m.icon, 16), h('div.grow.small', { style: { fontWeight: 620 } }, m.title),
          h('button.btn.sm.icon', { type: 'button', 'aria-label': `${m.title} 위로`, disabled: i === 0, onclick: mv(-1) }, ic('up', 14)), h('button.btn.sm.icon', { type: 'button', 'aria-label': `${m.title} 아래로`, disabled: i === all.length - 1, onclick: mv(1) }, ic('down', 14)),
          m.id === 'settings' ? h('span.btn.sm.ghost', { style: { visibility: 'hidden' } }, '보임') : h('button.btn.sm' + (off ? '' : '.on'), { type: 'button', 'aria-pressed': String(!off), onclick: async () => { await L.save({ hidden: off ? cur.hidden.filter(x => x !== m.id) : [...cur.hidden, m.id] }); await buildNav(); draw(); } }, off ? '숨김' : '보임'))); });
    }
    const start = h('div.card', { style: { marginBottom: '14px' } }, h('div.card-h', h('h3', ic('home'), '처음 화면')), h('select.in', { 'aria-label': '처음 화면', onchange: async e => { await L.save({ start: e.target.value }); toast('다음에 열 때부터 이 화면이 먼저 떠요'); } }, MODULES.filter(m => !m.hidden && !m.adminOnly && !m.out && canOpen(m, adm)).map(m => h('option', { value: m.id, selected: cur.start === m.id }, m.title))));
    box.replaceChildren(home, menu, start);
  };
  await draw();
  return box;
}

// ── 폰·PC 동기화 (Supabase) ──
let syncOff = null;
/* v1.102.1 아이폰: 불러온 뒤 복사하면 사파리가 막아서, 누르는 순간 ClipboardItem(약속)으로 복사. 그래도 안 되면 글 상자를 띄워 직접 복사 */
async function copySql(done) {
  const p = fetch('supabase/setup.sql', { cache: 'no-store' }).then(r => r.text());
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': p.then(t => new Blob([t], { type: 'text/plain' })) })]);
    else await navigator.clipboard.writeText(await p);
    toast(done); return;
  } catch { }
  try { await navigator.clipboard.writeText(await p); toast(done); return; } catch { }
  let sql = ''; try { sql = await p; } catch { toast('SQL을 불러오지 못했어요. 인터넷을 확인해 주세요'); return; }
  const ta = h('textarea.in', { readonly: true, rows: 8, 'aria-label': '서버 설정 SQL', style: { width: '100%', fontFamily: 'ui-monospace,monospace', fontSize: '12px' } }); ta.value = sql;
  modal('서버 설정 SQL', c => h('div.stack', h('p.faint.small', { style: { margin: 0 } }, '[전체 선택]을 누른 뒤 [복사]를 눌러 SQL Editor에 붙여넣어 주세요.'), ta,
    h('div.modal-f', h('button.btn', { type: 'button', onclick: c }, '닫기'), h('button.btn.pri', { type: 'button', onclick: () => { ta.focus(); ta.select(); ta.setSelectionRange(0, sql.length); } }, '전체 선택'))));
}
async function syncSection(focus) {
  const sync = await import('../js/sync.js');
  const box = h('div.card', { style: { marginBottom: '14px', outline: focus ? '2px solid var(--acc)' : '' }, id: 'sec-sync' });
  const LABEL = { off: ['꺼짐', ''], signedout: ['로그인 필요', 'warn'], idle: ['켜짐', 'ok'], syncing: ['맞추는 중', 'acc'], error: ['문제 있음', 'bad'], offline: ['오프라인', 'warn'] };
  let off = null;
  async function draw() {
    clear(box);
    const st = sync.getState();
    const cfg = await sync.config();
    const [lab, tone] = LABEL[st.status] || ['', ''];
    box.append(h('div.card-h', h('h3', ic('refresh'), '폰·PC 동기화'), h('span.chip' + (tone ? '.' + tone : ''), lab)),
      h('p.small.muted', '내 기록은 나만 볼 수 있게 내 Supabase에 사본으로 올라가고, 폰과 PC가 자동으로 맞춰져요. 인터넷이 없어도 기기에서 그대로 쓰고, 연결되면 알아서 맞춰요. 사진·녹음·영상 원본은 기기에만 남아요.'));
    if (!cfg.url || !cfg.key || focus === 'cfg') {
      const u = h('input.in', { placeholder: 'https://xxxx.supabase.co', value: cfg.url });
      const k = h('input.in', { placeholder: 'sb_publishable_… (공개 키)', value: cfg.key });
      box.append(h('div.grid.g2', { style: { marginTop: '10px' } }, h('label.f', 'Project URL', u), h('label.f', 'Publishable 키', k)),
        h('p.faint.tiny', { style: { marginTop: '6px' } }, 'secret 키는 절대 넣지 마세요. 공개 키만으로 충분해요.'),
        h('div.row', { style: { marginTop: '8px' } }, h('button.btn.sm.pri', { onclick: async () => { if (!/^https:\/\/.+/.test(u.value.trim()) || !k.value.trim()) { toast('주소와 키를 확인해 주세요'); return; } if (/secret|service_role/i.test(k.value)) { toast('secret 키는 넣으면 안 돼요. publishable 키를 넣어 주세요'); return; } focus = false; await sync.setConfig(u.value, k.value); draw(); } }, '연결'),
          h('button.btn.sm', { onclick: () => copySql('서버 설정 SQL을 복사했어요. Supabase SQL Editor에 붙여넣고 Run 하세요') }, ic('copy', 14), '서버 설정 SQL 복사')));
      return;
    }
    const me = sync.user();
    if (!me) {
      const codeIn = h('input.in', { placeholder: '멤버 코드', 'aria-label': '멤버 코드', maxlength: 5, autocapitalize: 'characters', autocomplete: 'one-time-code', style: { textTransform: 'uppercase', letterSpacing: '.2em', fontWeight: 700, maxWidth: '220px', flex: '1 1 120px', minWidth: 0 } });
      const go1 = async btn => { busy(btn, true, '들어가는 중'); try { const m = await sync.loginWithCode(codeIn.value); toast(`${m.name} 님, 반가워요. 맞추는 중이에요`); } catch (e) { toast(e.message); } busy(btn, false); draw(); };
      codeIn.addEventListener('keydown', e => e.key === 'Enter' && !e.isComposing && go1(e.target.nextSibling));
      /* 12/05 하진: 아이디·비밀번호로 들어옴. 아이디를 아직 안 만든 지금 멤버만 "멤버 코드로 들어가기" */
      const J = await import('../js/joinui.js');
      const codeRow = h('div', { hidden: true }, h('div.row', { style: { marginTop: '10px' } }, codeIn, h('button.btn.sm.pri', { style: { flex: 'none' }, onclick: e => go1(e.currentTarget) }, '코드로 로그인')),
        h('p.faint.tiny', { style: { marginTop: '6px' } }, '아이디를 아직 안 만든 멤버만 써요. 들어온 뒤 설정에서 아이디·비밀번호를 만들어 주세요.'));
      box.append(h('div', { style: { marginTop: '10px' } }, J.loginBox({ onIn: () => draw(), codeLogin: () => { codeRow.hidden = false; codeIn.focus(); } })), codeRow,
        h('button.btn.sm.ghost', { style: { marginTop: '2px', marginLeft: '-8px' }, onclick: () => { focus = 'cfg'; draw(); } }, '서버 바꾸기'));
      return;
    }
    const mm = await sync.me();
    const gRow = h('div');   /* v1.101.0 구글 계정 연결 */
    if (mm) import('../js/joinui.js').then(J => J.googleLinkRow(() => draw())).then(r => { if (r) gRow.replaceWith(r); }).catch(() => { });
    box.append(h('div.row', { style: { marginTop: '10px', gap: '6px' } }, h('span.chip.ok', ic('user', 14), mm ? `${mm.name} 님으로 로그인됨` : '로그인됨'), mm?.is_admin ? h('span.chip.acc', '관리자') : null, mm?.role ? h('span.chip', mm.role) : null),
      h('div.tiles', { style: { margin: '10px 0' } },
      h('div.tile', h('div.tn', st.last ? new Date(st.last).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '–'), h('div.tl', '마지막 맞춤')),
      h('div.tile', h('div.tn', String(st.pushed || 0)), h('div.tl', '방금 올린 것')),
      h('div.tile', h('div.tn', String(st.pulled || 0)), h('div.tl', '방금 받은 것'))),
      st.error ? h('p.small', { style: { color: 'var(--bad)' } }, st.error) : null,
      gRow,
      mm && !sync.myEmail() && !sync.googleLinked() ? h('div.card.flat.join-nudge', { style: { margin: '0 0 10px' } }, h('div.row.between', { style: { gap: '10px' } }, h('div.small', h('b', '이메일·비밀번호를 만들어 주세요'), h('div.faint.tiny', mm.login_id ? '이메일로 들어오게 바뀌고, 비밀번호를 잊어도 메일로 찾을 수 있어요. 기록은 그대로예요.' : '멤버 코드 대신 이메일로 들어오게 바뀌어요. 기록은 그대로예요.')),
        h('button.btn.sm.pri', { type: 'button', style: { flex: 'none' }, onclick: async () => (await import('../js/joinui.js')).setLoginModal(() => draw()) }, '만들기'))) : sync.myEmail() ? h('p.faint.tiny', { style: { margin: '0 0 8px' } }, `이메일 ${sync.myEmail()}로 들어와요`) : null,
      h('div.row', h('button.btn.sm.pri', { onclick: async e => { const btn = e.currentTarget; busy(btn, true, '맞추는 중'); await sync.syncNow(); busy(btn, false); draw(); } }, ic('refresh', 14), '지금 맞추기'),
        h('button.btn.sm', { onclick: () => copySql('서버 설정 SQL을 복사했어요') }, ic('copy', 14), '서버 설정 SQL'),
        h('button.btn.sm.ghost', { onclick: async () => { if (await confirmBox('이 기기에서 로그아웃할까요? 기록은 기기에 그대로 남아요.', '로그아웃')) { await sync.signOut(); draw(); } } }, '로그아웃')));
  }
  syncOff?.(); /* 예전 화면의 구독은 끊음 */
  off = syncOff = sync.onState(() => { if (!document.body.contains(box)) { off?.(); return; } draw(); });
  await draw();
  return box;
}

// ── 색 조합 고르기 ──
async function palettePicker() {
  const T = await import('../js/theme.js');
  const cur = await T.current();
  const dark = T.isDark(await db.kvGet('theme', 'auto'));
  const pick = async id => { await db.kvSet('palette', id); await db.kvSet('accent', null); await applyTheme(); go('settings/screen'); };
  const sw = (id, p) => { const [bg, card, ink, acc] = dark ? p.dark : p.light; return h('button.palb' + (cur.id === id ? '.on' : ''), { onclick: () => pick(id), 'aria-pressed': cur.id === id }, h('div.pv', { style: { background: bg } }, h('i', { style: { background: card } }), h('i', { style: { background: ink, opacity: .85 } }), h('i', { style: { background: acc } })), h('b', p.name), h('span', p.note)); };
  const tint = h('input', { type: 'color', 'aria-label': '바탕 색', value: cur.tint, oninput: async () => { await db.kvSet('palTint', tint.value); await db.kvSet('palette', 'custom'); await db.kvSet('accent', null); applyTheme(); } });
  const acc = h('input', { type: 'color', 'aria-label': '강조 색', value: cur.cacc, oninput: async () => { await db.kvSet('palAcc', acc.value); await db.kvSet('palette', 'custom'); await db.kvSet('accent', null); applyTheme(); } });
  return h('div',
    h('div.pals', Object.entries(T.PALETTES).map(([id, p]) => sw(id, p)), sw('custom', T.customPalette(cur.tint, cur.cacc))),
    h('div.row', { style: { marginTop: '12px', gap: '14px', flexWrap: 'wrap' } }, h('span.small', { style: { fontWeight: 650 } }, '내 조합 만들기'), h('label.row.small', '배경 톤', tint), h('label.row.small', '포인트', acc), h('span.faint.tiny', '고르면 밝게·어둡게 둘 다 자동으로 맞춰요. 글자가 안 보일 조합은 알아서 보정해요.')));
}

// 중요도·분류 색: 일정·회의에 붙이는 라벨 (팀 공유, 관리자가 관리)
async function labelSection() {
  const LB = await import('../js/labels.js');
  const admin = await (await import('../js/admin.js')).isAdmin();
  let list = (await LB.load()).map(l => ({ ...l }));
  const box = h('div.card', { style: { marginBottom: '14px' }, id: 'sec-labels' });
  const save = async () => { try { await LB.save(list.filter(l => l.name.trim())); } catch (e) { toast(e.message); } };
  const draw = () => {
    clear(box);
    box.append(h('div.card-h', h('h3', ic('palette'), '일정 종류 · 색'), admin ? h('div.row', h('button.btn.sm', { onclick: async () => { list.push({ id: 'l' + Date.now().toString(36), name: '새 종류', color: '#14a3c7', kw: '' }); await save(); draw(); } }, ic('plus', 14), '추가')) : null),
      h('p.small.muted', { style: { marginBottom: '8px' } }, admin ? '기본은 일반(회색)이고, 여기 있는 종류만 색이 달라요. 안 고른 일정은 제목에 든 말로 알아서 붙어요. 이름과 색을 바꾸면 팀 전체에 같게 적용돼요.' : '기본은 일반(회색)이고, 여기 있는 종류만 색이 달라요. 안 고른 일정은 제목에 든 말로 알아서 붙어요. 바꾸는 건 관리자만 할 수 있어요.'),
      ...list.map((l, i) => h('div.li', h('input', { type: 'color', 'aria-label': `${l.name || '중요도'} 색`, value: l.color, disabled: !admin, onchange: async e => { l.color = e.target.value; await save(); } }),
        h('input.in.grow', { value: l.name, disabled: !admin, 'aria-label': '종류 이름', onchange: async e => { l.name = e.target.value.trim(); await save(); } }),
        admin ? h('button.btn.sm.icon', { 'aria-label': '위로', disabled: i === 0, onclick: async () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; await save(); draw(); } }, ic('up', 14)) : null,
        admin ? h('button.btn.sm.icon', { 'aria-label': '지우기', onclick: async () => { list.splice(i, 1); await save(); draw(); } }, ic('trash', 14)) : null)));
  };
  draw();
  return box;
}

/* PC 위젯 창 (12/07 01:57·02:01 하진): 기본은 보통 창(맨 위 고정은 하진이 Ctrl+Win+T로), 다른 창을 누르면 막대로 줄이기 */
async function widgetSection(sec) {
  const WC = await import('../js/widgetchrome.js');
  const note = h('p.small.muted', { style: { margin: '8px 0 0' } });
  const say = v => { note.textContent = v === 'always' ? '플리 막대도, 크게 연 소머스튜디오 창도 늘 다른 창 위에 떠 있어요.' : v === 'bar' ? '플리 막대일 때만 맨 위에 떠 있고, 크게 연 창은 보통 창처럼 다른 창 뒤로 가요.' : '보통 창처럼 다른 창이 위로 올라와요. 잠깐 맨 위에 두고 싶으면 PowerToys의 Ctrl+Win+T를 쓰면 돼요.'; };
  say(WC.topPref());
  const sg = seg(WC.TOPS, WC.topPref(), v => { WC.setTop(v); say(v); sg.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', WC.TOPS[i][0] === v)); toast('바꿨어요'); });
  sg.querySelectorAll('button').forEach(b => { b.style.minHeight = '44px'; });
  const ab = h('input', { type: 'checkbox', checked: WC.autoBar(), onchange: () => { WC.setAutoBar(ab.checked); toast(ab.checked ? '다른 창을 누르면 막대로 줄어요' : '크게 연 채로 둘게요'); } });
  const ts = h('input', { type: 'checkbox', checked: WC.tabsSlim(), onchange: () => { WC.setTabsSlim(ts.checked); toast(ts.checked ? '바로가기 줄을 얇게 붙였어요' : '바로가기 줄을 예전 모양으로 돌렸어요'); } });
  return sec('PC 위젯 창', 'pin',
    h('label.row', { style: { gap: '10px', minHeight: '44px', cursor: 'pointer', marginBottom: '10px' } }, ts, h('span.grow', h('b.small', '막대 밑 바로가기 줄 얇게 붙이기'), h('div.faint.tiny', '끄면 예전처럼 따로 떨어진 큰 줄로 돌아가요.'))),
    h('label.row', { style: { gap: '10px', minHeight: '44px', cursor: 'pointer', marginBottom: '10px' } }, ab, h('span.grow', h('b.small', '다른 창을 누르면 막대로 줄이기'), h('div.faint.tiny', '크게 연 소머스튜디오 창이 뒤로 가면 알아서 플리 막대로 돌아가요.'))),
    h('div.small', { style: { margin: '0 0 6px', fontWeight: 600 } }, '맨 위에 두기'), h('div.row', sg), note,
    WC.canTop() ? null : h('p.small', { style: { margin: '8px 0 0', color: 'var(--warn, #c77700)' } }, '위젯 프로그램이 예전 판이에요. 위젯을 다시 켜면 적용돼요.'));
}

// 메신저: 팀원과 1:1로 주고받는 사내 메신저. 받은 말을 읽어 일정·할 일·답장을 권하지 않음(11/29 하진: "그냥 사내 메신저")
// 화면 틀은 한 번만 만들고 말 목록만 갈아 끼움: 적던 글과 스크롤 자리가 새 말이 올 때마다 날아가지 않게.
// 보낸 말은 서버 답을 기다리지 않고 먼저 보여 줌(보내는 중 → 실패하면 다시 보내기).
import { h, ic, clear, toast, head, colorFor, fmtDate, facePic, clock, whenShort, modal, confirmBox } from '../js/ui.js';
import * as db from '../js/db.js';
import { go, updateBadge } from '../js/app.js';

let open = '';
const PAGE = 60;   /* 한 번에 그리는 말 수. 더 옛날 것은 "이전 대화 더 보기" */
const RX = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
export default {
  async render(root, params) {
    const sync = await import('../js/sync.js');
    const meM = await sync.me();
    const phone = matchMedia('(max-width:900px)').matches, touch = matchMedia('(pointer:coarse)').matches;
    root.append(head('메신저', '팀원과 주고받는 사내 메신저예요. 두 사람만 볼 수 있어요.'));
    if (!meM) { root.append(h('div.card', h('div.empty', ic('msg', 28), h('p', '멤버 코드로 로그인하면 팀원과 메시지를 주고받을 수 있어요.'), h('a.btn.pri', { href: '#/settings/sync', style: { marginTop: '10px' } }, '로그인하러 가기')))); return; }
    if (params[0]) open = params[0]; else if (phone) open = '';   /* 폰에서는 목록 주소로 오면 목록을 보여 줌 (뒤로 가기가 먹게) */
    const roster = (await db.kvGet('sync:roster', [])).filter(r => r.id && r.id !== meM.id);
    const other = roster.find(r => r.id === open) || null; if (!other) open = '';
    const wrap = h('div.talk' + (other ? '.open' : '')), listEl = h('div.talk-list'), pane = h('div.talk-pane');
    const log = h('div.talk-log', { role: 'log', 'aria-label': '대화 내용' });
    const pill = h('button.talk-new.hide', { type: 'button', onclick: () => toBottom() }, ic('down', 14), '새 메시지');
    const ta = h('textarea', { rows: 1, placeholder: other ? `${other.name} 님에게 전할 말` : '', 'aria-label': '메시지', enterkeyhint: touch ? 'enter' : 'send' });
    const replyBar = h('div.talk-reply.hide'), recBar = h('div.talk-rec.hide'), findBar = h('div.talk-find.hide');
    const findIn = h('input.in', { type: 'search', placeholder: '대화에서 찾을 말', 'aria-label': '대화에서 찾기' });
    const micBtn = h('button.btn.icon.ghost.talk-mic', { type: 'button', 'aria-label': '말로 입력', title: '말로 입력', onclick: () => toggleMic() }, ic('mic', 18));
    const vv = window.visualViewport || null;
    let all = [], pending = [], shown = PAGE, replyTo = null, query = '', sig = '', seenIn = -1, recorder = null, micBusy = false, micBase = '', chain = Promise.resolve();
    wrap.append(listEl, pane); root.append(wrap);
    document.body.classList.add('talk-pg'); if (phone && other) document.body.classList.add('talk-on');
    fit();
    const onDm = () => refresh();
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };   /* 돌아와서 화면을 봤을 때 읽음 처리 */
    const onFit = () => fit();
    window.addEventListener('hajin:dm', onDm); window.addEventListener('hajin:dmread', onDm); document.addEventListener('visibilitychange', onShow);
    if (vv) { vv.addEventListener('resize', onFit); vv.addEventListener('scroll', onFit); }
    window.addEventListener('resize', onFit);
    const poll = setInterval(() => { if (open && document.visibilityState === 'visible') sync.dmPull().catch(() => { }); }, 30000);   /* 실시간이 끊겨도 읽음·지움이 늦지 않게 */
    await load(); drawList(); buildPane(); fit(); fill('bottom'); await markRead();
    return () => {
      window.removeEventListener('hajin:dm', onDm); window.removeEventListener('hajin:dmread', onDm); document.removeEventListener('visibilitychange', onShow);
      if (vv) { vv.removeEventListener('resize', onFit); vv.removeEventListener('scroll', onFit); }
      window.removeEventListener('resize', onFit); clearInterval(poll); document.body.classList.remove('talk-on', 'talk-pg');
      if (recorder && recorder.running) recorder.stop().catch(() => { });
    };

    async function load() { all = (await db.list('dms')).filter(d => !d.hidden).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')); }
    function refresh() { chain = chain.then(async () => { await load(); drawList(); fill(); await markRead(); }).catch(() => { }); return chain; }
    function thread() { if (!other) return []; const got = new Set(all.map(d => d.id)); return [...all.filter(d => d.other === other.id), ...pending.filter(d => d.other === other.id && !got.has(d.id))]; }
    function near() { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; }
    function toBottom() { log.scrollTop = log.scrollHeight; pill.classList.add('hide'); }
    function grow() { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; }
    // 폰: 대화를 열면 화면 전체를 쓰고, 키보드가 올라오면 보이는 높이에 맞춤 (입력 칸이 키보드에 가리지 않게)
    function fit() {
      if (!phone) { wrap.style.height = Math.max(380, Math.round(innerHeight - (wrap.getBoundingClientRect().top + scrollY) - 80)) + 'px'; return; }   /* 큰 화면: 남은 높이를 채우고 쪽 전체는 안 밀리게 */
      if (!other) return;
      const stick = near(), hgt = vv ? vv.height : innerHeight;
      wrap.style.height = Math.round(hgt) + 'px'; wrap.style.top = Math.round(vv ? vv.offsetTop : 0) + 'px';
      wrap.classList.toggle('kb', hgt < innerHeight - 120);
      if (stick) log.scrollTop = log.scrollHeight;
    }
    async function markRead() {
      if (!other || document.visibilityState !== 'visible' || !all.some(d => d.other === other.id && !d.mine && !d.readAt)) return;   /* 화면을 보고 있을 때만 읽음으로 */
      await sync.dmRead(other.id); await load(); drawList(); updateBadge();
    }

    function drawList() {
      clear(listEl);
      if (!roster.length) listEl.append(h('div.empty', '아직 다른 멤버가 없어요.'));
      const rows = roster.map(r => { const ms = all.filter(d => d.other === r.id); return { r, last: ms[ms.length - 1], unread: ms.filter(d => !d.mine && !d.readAt).length }; }).sort((a, b) => (b.last?.createdAt || '').localeCompare(a.last?.createdAt || ''));
      for (const { r, last, unread } of rows) listEl.append(h('button.talk-p' + (open === r.id ? '.on' : ''), { type: 'button', onclick: () => { open = r.id; go('talk/' + r.id); } },
        facePic(r.name, h('span.avatar', { style: { background: colorFor(r.name), width: '38px', height: '38px' } }, r.name.slice(-2, -1) || r.name[0])),
        h('span.grow', h('b', r.name, r.kind === 'guest' ? h('span.chip.tiny.guest-chip', '단기') : null), h('span.faint.tiny', last ? `${last.mine ? '나: ' : ''}${last.body}` : (r.user ? '아직 대화가 없어요' : '아직 로그인 전이에요'))),
        unread ? h('span.badge', unread) : last ? h('span.faint.tiny', whenShort(last.createdAt)) : null));
    }

    function buildPane() {
      clear(pane);
      if (!other) { pane.append(h('div.empty', ic('msg', 26), h('p', '왼쪽에서 대화할 사람을 골라요.'))); return; }
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch) { e.preventDefault(); send(); } });   /* 폰에서는 엔터가 줄 바꿈, 보내기는 단추 */
      ta.addEventListener('input', grow);
      findIn.addEventListener('input', () => { query = findIn.value; fill('bottom'); });
      findIn.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); find(false); } });
      findBar.append(ic('search', 15), findIn, h('button.btn.sm.ghost', { type: 'button', onclick: () => find(false) }, '닫기'));
      log.addEventListener('scroll', () => { if (near()) pill.classList.add('hide'); }, { passive: true });
      pane.append(
        h('div.talk-h', h('button.btn.sm.icon.ghost.talk-back', { type: 'button', 'aria-label': '목록', 'data-back': '1', onclick: () => { open = ''; import('../js/nav.js').then(N => N.backTo('#/talk')); } }, ic('left', 16)),
          facePic(other.name, h('span.avatar', { style: { background: colorFor(other.name), width: '30px', height: '30px', fontSize: '12px' } }, other.name.slice(-2, -1) || other.name[0])),
          h('b', other.name), h('span.faint.tiny.grow', other.role || ''),
          h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': '대화에서 찾기', title: '대화에서 찾기', onclick: () => find(findBar.classList.contains('hide')) }, ic('search', 16)),
          h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': '대화 메뉴', title: '대화 메뉴', onclick: () => roomMenu() }, ic('more', 16))),
        findBar, h('div.talk-mid', log, pill), replyBar, recBar,
        h('div.talk-in', micBtn, ta, h('button.btn.pri.icon', { type: 'button', 'aria-label': '보내기', onpointerdown: e => e.preventDefault(), onclick: () => send() }, ic('send', 16))));   /* 단추를 눌러도 키보드가 안 내려가게 */
    }

    // 말 목록 그리기. mode: 'bottom' 맨 아래로 / 'older' 옛 말을 위에 붙임(보던 자리 유지) / 없음: 맨 아래를 보고 있었으면 따라 내려가고 아니면 그대로
    function fill(mode) {
      if (!other) return;
      const ms = thread(), q = query.trim().toLowerCase();
      const view = q ? ms.filter(d => (d.body || '').toLowerCase().includes(q)) : ms.slice(-shown);
      const more = !q && ms.length > view.length;
      const key = JSON.stringify([q, more, view.map(d => [d.id, d.readAt ? 1 : 0, d.state || '', (d.meta && d.meta.rx) || 0])]);
      if (key === sig) { if (mode === 'bottom') toBottom(); return; }   /* 바뀐 게 없으면 다시 안 그림 */
      const stick = mode === 'bottom' || near(), fromEnd = log.scrollHeight - log.scrollTop, top = log.scrollTop;
      const lastSeen = [...ms].reverse().find(d => d.mine && d.readAt);   /* 읽음은 마지막으로 읽힌 내 말에만, 안 읽은 말에는 카톡처럼 1 */
      const kids = []; let day = '';
      sig = key;
      if (more) kids.push(h('button.btn.sm.ghost.talk-older', { type: 'button', onclick: () => { shown += PAGE; fill('older'); } }, '이전 대화 더 보기'));
      if (q) kids.push(h('div.talk-day', view.length ? `찾은 말 ${view.length}개. 누르면 그 자리로 가요.` : '찾는 말이 없어요.'));
      view.forEach((d, i) => { const ds = db.dayOf(d.createdAt || ''); if (ds !== day) { day = ds; kids.push(h('div.talk-day', fmtDate(ds))); } kids.push(bubble(d, view[i + 1], lastSeen, q)); });
      if (!ms.length) kids.push(h('div.empty', `${other.name} 님에게 전할 말을 아래에 적어 보세요.`));
      log.replaceChildren(...kids);
      if (stick) toBottom(); else if (mode === 'older') log.scrollTop = log.scrollHeight - fromEnd; else log.scrollTop = top;
      const inc = ms.filter(d => !d.mine).length;
      if (!stick && mode !== 'older' && seenIn >= 0 && inc > seenIn) pill.classList.remove('hide');   /* 위쪽을 읽는 중에 새 말이 오면 끌어내리지 않고 알림만 */
      seenIn = inc;
    }
    function mark(text, q) {
      if (!q) return [text];
      const out = [], low = text.toLowerCase(); let i = 0;
      for (let at = low.indexOf(q); at >= 0; at = low.indexOf(q, i)) { if (at > i) out.push(text.slice(i, at)); out.push(h('mark', text.slice(at, at + q.length))); i = at + q.length; }
      if (i < text.length) out.push(text.slice(i));
      return out;
    }
    function bubble(d, next, lastSeen, q) {
      const re = d.meta && d.meta.re, rx = (d.meta && d.meta.rx) || {}, counts = {};
      for (const k of Object.keys(rx)) counts[rx[k]] = (counts[rx[k]] || 0) + 1;
      const same = !!next && next.mine === d.mine && !next.state && !d.state && (next.createdAt || '').slice(0, 16) === (d.createdAt || '').slice(0, 16);   /* 같은 분에 이어 보낸 말은 마지막에만 시각 */
      const body = h('div.talk-t', re ? h('button.talk-q', { type: 'button', onclick: e => { e.stopPropagation(); jump(re.id); } }, h('b', re.who || ''), h('span', re.text || '')) : null, mark(d.body || '', q));
      const rxRow = Object.keys(counts).length ? h('div.talk-rx', Object.keys(counts).map(e => h('button.talk-rxc' + (rx[meM.id] === e ? '.on' : ''), { type: 'button', 'aria-label': `반응 ${e} ${counts[e]}명`, onclick: ev => { ev.stopPropagation(); react(d, e); } }, e, h('span', String(counts[e]))))) : null;
      const tm = d.state === 'sending' ? h('span.talk-tm', '보내는 중')
        : d.state === 'failed' ? h('span.talk-tm.bad', h('span', '못 보냈어요'), h('button.talk-retry', { type: 'button', onclick: () => post(d) }, '다시 보내기'), h('button.talk-retry', { type: 'button', onclick: () => { pending = pending.filter(x => x !== d); drawList(); fill(); } }, '지우기'))
          : h('span.talk-tm', d.mine && !d.readAt ? h('b.talk-un', { 'aria-label': '안 읽음', title: '아직 안 읽었어요' }, '1') : d === lastSeen ? h('span.talk-rd', '읽음') : null, same ? null : clock(d.createdAt));
      const more = d.state || q ? null : h('button.talk-more', { type: 'button', 'aria-label': '메시지 메뉴', title: '답장·반응·삭제', onclick: () => menu(d) }, ic('more', 14));
      const b = h('div.talk-b' + (d.mine ? '.mine' : '') + (d.state ? '.' + d.state : '') + (q ? '.hit' : ''), { 'data-id': d.sid || d.id }, h('div.talk-r', body, tm, more), rxRow);
      if (q) b.addEventListener('click', () => jump(d.sid));
      else if (touch && !d.state) press(body, d);
      return b;
    }
    // 폰: 말을 길게 누르면 메뉴 (답장·반응·복사·삭제)
    function press(el, d) {
      let t = 0, x = 0, y = 0;
      el.addEventListener('touchstart', e => { const p = e.touches[0]; x = p.clientX; y = p.clientY; clearTimeout(t); t = setTimeout(() => { t = 0; try { navigator.vibrate && navigator.vibrate(8); } catch { } menu(d); }, 450); }, { passive: true });
      el.addEventListener('touchmove', e => { const p = e.touches[0]; if (Math.abs(p.clientX - x) > 10 || Math.abs(p.clientY - y) > 10) clearTimeout(t); }, { passive: true });
      el.addEventListener('touchend', () => clearTimeout(t)); el.addEventListener('touchcancel', () => clearTimeout(t));
      el.addEventListener('contextmenu', e => e.preventDefault());
    }
    function act(icon, label, sub, fn) { return h('button.talk-act', { type: 'button', onclick: fn }, ic(icon, 16), h('span.grow', h('b', label), sub ? h('span.faint.tiny', sub) : null)); }
    function menu(d) {
      modal('메시지', c => h('div.talk-menu',
        h('p.talk-menu-q', (d.body || '').slice(0, 140)),
        h('div.talk-rxpick', RX.map(e => h('button' + (((d.meta && d.meta.rx) || {})[meM.id] === e ? '.on' : ''), { type: 'button', 'aria-label': '반응 ' + e, onclick: () => { c(); react(d, e); } }, e))),
        act('msg', '답장', '이 말을 붙여서 답해요', () => { c(); setReply(d); }),
        act('copy', '복사', '', async () => { c(); try { await navigator.clipboard.writeText(d.body || ''); toast('복사했어요'); } catch { toast('복사하지 못했어요'); } }),
        d.mine ? act('trash', '모두에게서 삭제', '상대 화면에서도 사라져요', () => { c(); del(d, true); }) : null,
        act('trash', '내 화면에서만 삭제', '상대 화면에는 그대로 남아요', () => { c(); del(d, false); })), { nofocus: true });
    }
    function roomMenu() {
      modal(`${other.name} 님과의 대화`, c => h('div.talk-menu',
        act('search', '대화에서 찾기', '주고받은 말에서 낱말을 찾아요', () => { c(); find(true); }),
        act('trash', '대화 지우기', '내 화면에서만 모두 지워요. 상대 화면에는 남아요', () => { c(); wipe(); }),
        h('p.faint.tiny.talk-tip', touch ? '말을 길게 누르면 답장, 반응, 복사, 삭제를 할 수 있어요.' : '말에 마우스를 올리면 나오는 점 세 개를 누르면 답장, 반응, 복사, 삭제를 할 수 있어요.')), { nofocus: true });
    }
    async function del(d, everyone) {
      if (!(await confirmBox(everyone ? '이 말을 두 사람 화면 모두에서 지울까요? 되돌릴 수 없어요.' : '이 말을 내 화면에서 지울까요? 되돌릴 수 없어요.', '삭제'))) return;
      try { const r = await sync.dmDelete([d], everyone); await load(); drawList(); fill(); updateBadge(); toast(r.local ? '이 기기에서만 지웠어요' : everyone ? '두 사람 화면에서 지웠어요' : '내 화면에서 지웠어요'); } catch (e) { toast(e.message); }
    }
    async function wipe() {
      if (!thread().length) { toast('지울 대화가 없어요'); return; }
      if (!(await confirmBox(`${other.name} 님과 나눈 대화를 내 화면에서 모두 지울까요? 상대 화면에는 그대로 남고, 되돌릴 수 없어요.`, '대화 지우기'))) return;
      try { await sync.dmClear(other.id); pending = pending.filter(d => d.other !== other.id); shown = PAGE; await load(); drawList(); fill('bottom'); updateBadge(); toast('대화를 지웠어요'); } catch (e) { toast(e.message); }
    }
    async function react(d, e) { try { await sync.dmReact(d, e); } catch (err) { toast(err.message); } }
    function setReply(d) {
      replyTo = d || null; clear(replyBar); replyBar.classList.toggle('hide', !d);
      if (d) { replyBar.append(h('span.grow', h('b', `${d.mine ? meM.name : other.name} 님에게 답장`), h('span.faint.tiny', (d.body || '').slice(0, 80))), h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': '답장 취소', onclick: () => setReply(null) }, ic('x', 14))); ta.focus(); }
    }
    function find(on) {
      findBar.classList.toggle('hide', !on);
      if (on) { findIn.focus(); return; }
      if (query) { query = ''; findIn.value = ''; fill('bottom'); }
    }
    // 그 말이 있는 자리로 가서 잠깐 표시 (답장에 붙은 말, 찾은 말)
    function jump(sid) {
      if (query || !findBar.classList.contains('hide')) { query = ''; findIn.value = ''; findBar.classList.add('hide'); }
      const ms = thread(), i = ms.findIndex(d => d.sid === sid);
      if (i < 0) { fill(); toast('지워졌거나 이 기기에 없는 말이에요'); return; }
      if (ms.length - i > shown) shown = ms.length - i + 10;
      fill();
      const el = [...log.querySelectorAll('.talk-b')].find(x => x.dataset.id === sid); if (!el) return;
      log.scrollTop = Math.max(0, el.offsetTop - log.clientHeight / 2); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600);
    }

    async function send(text = ta.value) {
      text = text.trim(); if (!text || !other) return;
      if (text.length > 4000) { toast('한 번에 4,000자까지 보낼 수 있어요. 나눠서 보내 주세요.'); return; }
      const id = crypto.randomUUID(), meta = replyTo ? { re: { id: replyTo.sid, who: replyTo.mine ? meM.name : other.name, text: (replyTo.body || '').slice(0, 80) } } : {};
      const it = { id: 'dm-' + id, sid: id, col: 'dms', mine: true, other: other.id, body: text, meta, readAt: '', createdAt: new Date().toISOString(), state: 'sending' };
      ta.value = ''; grow(); setReply(null); pending.push(it); drawList(); fill('bottom');
      await post(it);
    }
    async function post(it) {
      it.state = 'sending'; fill();
      try { await sync.dmSend(it.other, it.body, it.meta, it.sid); pending = pending.filter(x => x !== it); await load(); }
      catch (e) { it.state = 'failed'; toast(e.message); }
      drawList(); fill();
    }

    // 말로 입력: 말한 것을 입력 칸에 글로 적어 줌(보내기 전에 고칠 수 있음). 메신저 내용은 AI로 보내지 않으므로 기기에서 받아쓸 수 있을 때만 됨
    function micOff() { recBar.classList.add('hide'); clear(recBar); micBtn.classList.remove('rec'); }
    async function toggleMic() {
      if (micBusy) return;
      const V = await import('../js/voice.js');
      if (recorder && recorder.running) {
        micBusy = true;
        try {
          const r = await recorder.stop(); let text = (r.text || '').trim();
          if (!text && r.blob) { try { const ext = await import('../js/ext.js'); if (await ext.isReady('stt')) { clear(recBar).append(h('span.spin'), h('span.small.muted.grow', '글로 바꾸는 중이에요…')); text = ((await ext.transcribe(r.blob)).text || '').trim(); } } catch { } }
          micOff();
          if (text) { ta.value = micBase + text; grow(); ta.focus(); } else toast('받아쓴 말이 없어요. 키보드의 마이크(받아쓰기)를 눌러 말해도 돼요.');
        } finally { micBusy = false; }
        return;
      }
      if (!V.canVoice()) { toast('이 브라우저는 말로 입력할 수 없어요. 키보드의 마이크(받아쓰기)를 써 주세요.'); ta.focus(); return; }
      const wave = V.waveEl(20), live = h('span.small.muted.grow', '듣고 있어요…');
      micBase = ta.value ? ta.value.replace(/\s*$/, ' ') : '';
      clear(recBar).append(h('span.dot', { style: { background: 'var(--bad)' } }), wave, live, h('button.btn.sm', { type: 'button', onclick: () => toggleMic() }, '끝'));
      recBar.classList.remove('hide'); micBtn.classList.add('rec');
      recorder = V.createRecorder({ record: false, onLevel: v => wave.level(v), onInterim: t => { if (t) live.textContent = t.slice(-60); }, onText: full => { ta.value = micBase + full; grow(); live.textContent = '듣고 있어요…'; },
        onState: (s, mode) => {
          if (s === 'recording' && mode === 'rec') live.textContent = '녹음하고 있어요. 다 말하면 끝을 눌러 주세요.';
          else if (s === 'denied') { micOff(); toast('마이크가 막혀 있어요. 기기 설정에서 이 앱의 마이크를 허용해 주세요.'); }
          else if (s === 'unsupported' || s === 'no-engine') { micOff(); toast('이 기기에서는 말로 입력할 수 없어요. 키보드의 마이크(받아쓰기)를 써 주세요.'); }
        } });
      micBusy = true;
      try { await recorder.start(); } catch (e) { if (!e.told) toast(e.message); micOff(); } finally { micBusy = false; }
    }
  },
};

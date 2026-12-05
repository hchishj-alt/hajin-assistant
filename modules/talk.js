// 메신저: 팀원과 1:1로 주고받는 사내 메신저. 받은 말을 읽어 일정·할 일·답장을 권하지 않음(11/29 하진: "그냥 사내 메신저")
// 화면 틀은 한 번만 만들고 말 목록만 갈아 끼움: 적던 글과 스크롤 자리가 새 말이 올 때마다 날아가지 않게.
// 보낸 말은 서버 답을 기다리지 않고 먼저 보여 줌(보내는 중 → 실패하면 다시 보내기).
import { h, ic, clear, toast, head, colorFor, fmtDate, facePic, clock, whenShort, modal, confirmBox, download, pickFile } from '../js/ui.js';
import * as db from '../js/db.js';
import * as F from '../js/files.js';
import * as SH from '../js/share.js';
import { go, updateBadge } from '../js/app.js';

let open = '';
const PAGE = 60;   /* 한 번에 그리는 말 수. 더 옛날 것은 "이전 대화 더 보기" */
const RX = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
export default {
  async render(root, params = [], opts = {}) {
    const dock = opts.dock || null;   /* PC 오른쪽 아래 작은 창(js/dock.js)에 띄운 메신저: 폰처럼 목록 ↔ 대화 한 칸씩, 주소는 안 바꿈 */
    const sync = await import('../js/sync.js');
    const meM = await sync.me();
    const phone = !!dock || matchMedia('(max-width:900px)').matches, touch = matchMedia('(pointer:coarse)').matches;
    if (!dock) root.append(head('메신저', '팀원과 주고받는 사내 메신저예요. 팀 전체 방은 팀원 모두가, 그 밖의 대화는 두 사람만 봐요.'));
    if (!meM) { root.append(h('div.card', h('div.empty', ic('msg', 28), h('p', '멤버 코드로 로그인하면 팀원과 메시지를 주고받을 수 있어요.'), h('a.btn.pri', { href: '#/settings/sync', style: { marginTop: '10px' } }, '로그인하러 가기')))); return; }
    if (dock) open = params[0] || ''; else if (params[0]) open = params[0]; else if (phone) open = '';   /* 폰에서는 목록 주소로 오면 목록을 보여 줌 (뒤로 가기가 먹게) */
    const roster = (await db.kvGet('sync:roster', [])).filter(r => r.id && r.id !== meM.id);
    const RM = await import('../js/room.js'), inRoom = meM.kind !== 'guest', names = Object.fromEntries(roster.map(r => [r.id, r.name]));   /* 팀 전체 방은 정식 멤버에게만 */
    if (inRoom) roster.unshift({ ...RM.ROOM, n: roster.filter(r => r.kind !== 'guest').length + 1 });
    const other = roster.find(r => r.id === open) || null; if (!other) open = '';
    const isAdmin = !!(await (await import('../js/admin.js')).who()).admin, keep0 = await F.keepDays();
    const wrap = h('div.talk' + (other ? '.open' : '')), listEl = h('div.talk-list'), pane = h('div.talk-pane');
    const log = h('div.talk-log', { role: 'log', 'aria-label': '대화 내용' });
    const pill = h('button.talk-new.hide', { type: 'button', onclick: () => toBottom() }, ic('down', 14), '새 메시지');
    const ta = h('textarea', { rows: 1, placeholder: other ? (phone ? '메시지' : other.room ? '팀 전체에게 전할 말' : `${other.name} 님에게 전할 말`) : '', 'aria-label': '메시지', enterkeyhint: touch ? 'enter' : 'send' });
    const replyBar = h('div.talk-reply.hide'), recBar = h('div.talk-rec.hide'), findBar = h('div.talk-find.hide'), emoBox = h('div.talk-emos.hide');
    const plusBtn = h('button.btn.icon.ghost', { type: 'button', 'aria-label': '사진·파일 보내기', title: '사진·파일 보내기', onclick: () => attach() }, ic('plus', 18));
    const emoBtn = h('button.btn.icon.ghost.talk-emo-btn', { type: 'button', 'aria-label': '이모티콘', title: '이모티콘', onclick: () => toggleEmo() }, ic('smile', 18));
    const findIn = h('input.in', { type: 'search', placeholder: '대화에서 찾을 말', 'aria-label': '대화에서 찾기' });
    const micBtn = h('button.btn.icon.ghost.talk-mic', { type: 'button', 'aria-label': '말로 입력', title: '말로 입력', onclick: () => toggleMic() }, ic('mic', 18));
    const vv = window.visualViewport || null;
    let rc = {};   /* 팀 전체 방: 말마다 안 읽은 사람 수 */
    let all = [], pending = [], shown = PAGE, replyTo = null, query = '', sig = '', seenIn = -1, recorder = null, micBusy = false, micBase = '', chain = Promise.resolve(), emoPanel = null, emoBusy = false, keep = keep0;
    wrap.append(listEl, pane); root.append(wrap);
    if (!dock) { document.body.classList.add('talk-pg'); if (phone && other) document.body.classList.add('talk-on'); }
    fit();
    const onDm = () => refresh();
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };   /* 돌아와서 화면을 봤을 때 읽음 처리 */
    const onFit = () => fit();
    window.addEventListener('hajin:dm', onDm); window.addEventListener('hajin:dmread', onDm); document.addEventListener('visibilitychange', onShow);
    if (vv) { vv.addEventListener('resize', onFit); vv.addEventListener('scroll', onFit); }
    window.addEventListener('resize', onFit);
    const offDb = db.onChange(col => { if ((col === 'rmsgs' || col === 'rseen') && inRoom) refresh(); if ((col === 'emos' || col === 'emopacks') && emoPanel) emoPanel.redraw(); if (col === 'teams') F.keepDays().then(n => { if (n !== keep) { keep = n; sig = ''; fill(); } }); });   /* 팀원이 이모티콘을 넣으면 열려 있는 판에도 바로 */
    const poll = setInterval(() => { if (open && document.visibilityState === 'visible') (other && other.room ? sync.syncNow() : sync.dmPull()).catch(() => { }); }, 30000);   /* 실시간이 끊겨도 읽음·지움이 늦지 않게 */
    await load(); drawList(); buildPane(); fit(); fill('bottom'); await markRead();
    setTimeout(() => F.sweep(), 4000);   /* 보관 기간이 지난 파일 치우기 (기기마다 하루 한 번) */
    return () => {
      window.removeEventListener('hajin:dm', onDm); window.removeEventListener('hajin:dmread', onDm); document.removeEventListener('visibilitychange', onShow);
      if (vv) { vv.removeEventListener('resize', onFit); vv.removeEventListener('scroll', onFit); }
      window.removeEventListener('resize', onFit); clearInterval(poll); offDb(); if (!dock) document.body.classList.remove('talk-on', 'talk-pg');
      if (recorder && recorder.running) recorder.stop().catch(() => { });
    };

    async function load() { all = [...(await db.list('dms')).filter(d => !d.hidden), ...(inRoom ? await RM.list(meM.id, names) : [])].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')); rc = inRoom && other && other.room ? await RM.counts(all.filter(d => d.room), meM.id, roster) : {}; }
    function refresh() { chain = chain.then(async () => { await load(); drawList(); fill(); await markRead(); }).catch(() => { }); return chain; }
    function thread() { if (!other) return []; const got = new Set(all.map(d => d.id)); return [...all.filter(d => d.other === other.id), ...pending.filter(d => d.other === other.id && !got.has(d.id))]; }
    function near() { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; }
    function toBottom() { log.scrollTop = log.scrollHeight; pill.classList.add('hide'); }
    function grow() { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; micBtn.classList.toggle('hide', !!ta.value.trim() && !(recorder && recorder.running)); }   /* 글을 적는 동안은 마이크를 접어 칸을 넓힘 */
    // 폰: 대화를 열면 화면 전체를 쓰고, 키보드가 올라오면 보이는 높이에 맞춤 (입력 칸이 키보드에 가리지 않게)
    function fit() {
      if (dock) { if (other && near()) log.scrollTop = log.scrollHeight; return; }   /* 작은 창은 창 높이를 그대로 씀 */
      if (!phone) { wrap.style.height = Math.max(380, Math.round(innerHeight - (wrap.getBoundingClientRect().top + scrollY) - 80)) + 'px'; return; }   /* 큰 화면: 남은 높이를 채우고 쪽 전체는 안 밀리게 */
      if (!other) return;
      const stick = near(), hgt = vv ? vv.height : innerHeight;
      wrap.style.height = Math.round(hgt) + 'px'; wrap.style.top = Math.round(vv ? vv.offsetTop : 0) + 'px';
      wrap.classList.toggle('kb', hgt < innerHeight - 120);
      if (stick) log.scrollTop = log.scrollHeight;
    }
    async function markRead() {
      if (other && other.room && document.visibilityState === 'visible') RM.share(meM);   /* 예전에 본 자리도 팀에 알림 (읽음 수) */
      if (!other || document.visibilityState !== 'visible' || !all.some(d => d.other === other.id && !d.mine && !d.readAt)) return;   /* 화면을 보고 있을 때만 읽음으로 */
      if (other.room) await RM.markSeen(all.filter(d => d.other === other.id), meM); else await sync.dmRead(other.id);
      await load(); drawList(); updateBadge();
    }

    function drawList() {
      if (!listEl.dataset.drawn) { listEl.dataset.drawn = '1'; listEl.classList.add('enter'); setTimeout(() => listEl.classList.remove('enter'), 900); }   /* 처음 열 때만 한 줄씩 톡톡 */
      clear(listEl);
      if (!roster.length) listEl.append(h('div.empty', '아직 다른 멤버가 없어요.'));
      const rows = roster.map(r => { const ms = all.filter(d => d.other === r.id); return { r, last: ms[ms.length - 1], unread: ms.filter(d => !d.mine && !d.readAt).length }; }).sort((a, b) => (b.r.room ? 1 : 0) - (a.r.room ? 1 : 0) || (b.last?.createdAt || '').localeCompare(a.last?.createdAt || ''));
      for (const { r, last, unread } of rows) listEl.append(h('button.talk-p' + (open === r.id ? '.on' : ''), { type: 'button', onclick: () => { open = r.id; if (dock) dock.go(r.id); else go('talk/' + r.id); } },
        r.room ? h('span.avatar.talk-room-av', { style: { width: '38px', height: '38px' } }, ic('users', 18)) : facePic(r.name, h('span.avatar', { style: { background: colorFor(r.name), width: '38px', height: '38px' } }, r.name.slice(-2, -1) || r.name[0])),
        h('span.grow', h('b', r.name, r.kind === 'guest' ? h('span.chip.tiny.guest-chip', '단기') : null), h('span.faint.tiny', last ? `${last.mine ? '나: ' : r.room && last.who ? last.who + ': ' : ''}${last.body}` : (r.room ? '팀원 모두가 같이 보는 방이에요' : r.user ? '아직 대화가 없어요' : '아직 로그인 전이에요'))),
        unread ? h('span.badge', unread) : last ? h('span.faint.tiny', whenShort(last.createdAt)) : null));
    }

    function buildPane() {
      clear(pane);
      if (!other) { pane.append(h('div.empty', ic('msg', 26), h('p', '왼쪽에서 대화할 사람을 골라요.'))); return; }
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch) { e.preventDefault(); send(); } });   /* 폰에서는 엔터가 줄 바꿈, 보내기는 단추 */
      ta.addEventListener('input', grow);
      ta.addEventListener('focus', () => { if (touch) { emoBox.classList.add('hide'); emoBtn.classList.remove('open'); } });
      log.addEventListener('click', e => { if (!emoBox.classList.contains('hide') && !e.target.closest('button, a')) { emoBox.classList.add('hide'); emoBtn.classList.remove('open'); emoBtn.setAttribute('aria-pressed', 'false'); } });   /* 대화 쪽을 누르면 이모티콘 판이 닫힘 */
      ta.addEventListener('paste', e => { const fs = [...((e.clipboardData && e.clipboardData.files) || [])]; if (fs.length) { e.preventDefault(); sendFiles(fs); } });   /* 복사한 그림을 붙여 넣으면 바로 보냄 */
      pane.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); pane.classList.add('drop'); } });
      pane.addEventListener('dragleave', e => { if (!pane.contains(e.relatedTarget)) pane.classList.remove('drop'); });
      pane.addEventListener('drop', e => { pane.classList.remove('drop'); const fs = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (fs.length) { e.preventDefault(); sendFiles(fs); } });
      findIn.addEventListener('input', () => { query = findIn.value; fill('bottom'); });
      findIn.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); find(false); } });
      findBar.append(ic('search', 15), findIn, h('button.btn.sm.ghost', { type: 'button', onclick: () => find(false) }, '닫기'));
      log.addEventListener('scroll', () => { if (near()) pill.classList.add('hide'); }, { passive: true });
      pane.append(
        h('div.talk-h', h('button.btn.sm.icon.ghost.talk-back', { type: 'button', 'aria-label': '목록', 'data-back': '1', onclick: () => { open = ''; if (dock) { dock.go(''); return; } import('../js/nav.js').then(N => N.backTo('#/talk')); } }, ic('left', 16)),
          other.room ? h('span.avatar.talk-room-av', { style: { width: '30px', height: '30px' } }, ic('users', 15)) : facePic(other.name, h('span.avatar', { style: { background: colorFor(other.name), width: '30px', height: '30px', fontSize: '12px' } }, other.name.slice(-2, -1) || other.name[0])),
          h('b', other.name), h('span.faint.tiny.grow', other.room ? `${other.n}명` : (other.role || '')),
          h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': '대화에서 찾기', title: '대화에서 찾기', onclick: () => find(findBar.classList.contains('hide')) }, ic('search', 16)),
          h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': '대화 메뉴', title: '대화 메뉴', onclick: () => roomMenu() }, ic('more', 16))),
        findBar, h('div.talk-mid', log, pill), replyBar, recBar, emoBox,
        h('div.talk-in', plusBtn, ta, emoBtn, micBtn, h('button.btn.pri.icon', { type: 'button', 'aria-label': '보내기', onpointerdown: e => e.preventDefault(), onclick: () => send() }, ic('send', 16))));   /* 단추를 눌러도 키보드가 안 내려가게 */
    }

    // 말 목록 그리기. mode: 'bottom' 맨 아래로 / 'older' 옛 말을 위에 붙임(보던 자리 유지) / 없음: 맨 아래를 보고 있었으면 따라 내려가고 아니면 그대로
    function fill(mode) {
      if (!other) return;
      const ms = thread(), q = query.trim().toLowerCase();
      const view = q ? ms.filter(d => (d.body || '').toLowerCase().includes(q)) : ms.slice(-shown);
      const more = !q && ms.length > view.length;
      const key = JSON.stringify([q, more, view.map(d => [d.id, d.readAt ? 1 : 0, d.state || '', (d.meta && d.meta.rx) || 0, rc[d.id] || 0])]);
      if (key === sig) { if (mode === 'bottom') toBottom(); return; }   /* 바뀐 게 없으면 다시 안 그림 */
      const stick = mode === 'bottom' || near(), fromEnd = log.scrollHeight - log.scrollTop, top = log.scrollTop;
      const lastSeen = other.room ? null : [...ms].reverse().find(d => d.mine && d.readAt);   /* 읽음은 마지막으로 읽힌 내 말에만, 안 읽은 말에는 카톡처럼 1 */
      const kids = []; let day = '';
      sig = key;
      if (more) kids.push(h('button.btn.sm.ghost.talk-older', { type: 'button', onclick: () => { shown += PAGE; fill('older'); } }, '이전 대화 더 보기'));
      if (q) kids.push(h('div.talk-day', view.length ? `찾은 말 ${view.length}개. 누르면 그 자리로 가요.` : '찾는 말이 없어요.'));
      view.forEach((d, i) => { const ds = db.dayOf(d.createdAt || ''); if (ds !== day) { day = ds; kids.push(h('div.talk-day', fmtDate(ds))); } kids.push(bubble(d, view[i + 1], lastSeen, q, q ? null : view[i - 1])); });
      if (!ms.length) kids.push(h('div.empty', other.room ? '팀 전체에게 전할 말을 아래에 적어 보세요. 팀원 모두가 같이 봐요.' : `${other.name} 님에게 전할 말을 아래에 적어 보세요.`));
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
    function bubble(d, next, lastSeen, q, prev) {
      const re = d.meta && d.meta.re, rx = (d.meta && d.meta.rx) || {}, counts = {};
      for (const k of Object.keys(rx)) counts[rx[k]] = (counts[rx[k]] || 0) + 1;
      const same = !!next && next.mine === d.mine && (next.from || '') === (d.from || '') && !next.state && !d.state && (next.createdAt || '').slice(0, 16) === (d.createdAt || '').slice(0, 16);   /* 같은 분에 이어 보낸 말은 마지막에만 시각 */
      const body = content(d, re, q);
      const rxRow = Object.keys(counts).length ? h('div.talk-rx', Object.keys(counts).map(e => h('button.talk-rxc' + (rx[meM.id] === e ? '.on' : ''), { type: 'button', 'aria-label': `반응 ${e} ${counts[e]}명`, onclick: ev => { ev.stopPropagation(); react(d, e); } }, e, h('span', String(counts[e]))))) : null;
      const tm = d.state === 'sending' ? h('span.talk-tm', '보내는 중')
        : d.state === 'failed' ? h('span.talk-tm.bad', h('span', '못 보냈어요'), h('button.talk-retry', { type: 'button', onclick: () => post(d) }, '다시 보내기'), h('button.talk-retry', { type: 'button', onclick: () => { pending = pending.filter(x => x !== d); drawList(); fill(); } }, '지우기'))
          : h('span.talk-tm', d.room ? (rc[d.id] ? h('b.talk-un', { 'aria-label': `안 읽은 사람 ${rc[d.id]}명`, title: `${rc[d.id]}명이 아직 안 읽었어요` }, String(rc[d.id])) : null) : d.mine && !d.readAt ? h('b.talk-un', { 'aria-label': '안 읽음', title: '아직 안 읽었어요' }, '1') : d === lastSeen ? h('span.talk-rd', '읽음') : null, same ? null : clock(d.createdAt));
      const more = d.state || q ? null : h('button.talk-more', { type: 'button', 'aria-label': '메시지 메뉴', title: '답장·반응·삭제', onclick: () => menu(d) }, ic('more', 14));
      const b = h('div.talk-b' + (d.mine ? '.mine' : '') + (d.state ? '.' + d.state : '') + (q ? '.hit' : ''), { 'data-id': d.sid || d.id }, d.room && !d.mine && !(prev && !prev.mine && prev.from === d.from && db.dayOf(prev.createdAt || '') === db.dayOf(d.createdAt || '')) ? h('div.talk-who', d.who) : null, h('div.talk-r', body, tm, more), rxRow);
      if (q) b.addEventListener('click', () => jump(d.sid));
      else if (touch && !d.state) press(body, d, b);
      return b;
    }
    // 말 한 칸의 알맹이: 이모티콘 / 사진 / 파일 / 글
    function content(d, re, q) {
      const f = d.meta && d.meta.file, emo = d.meta && d.meta.emo;
      if (f && !d.state && F.expired(d.createdAt, keep)) return h('div.talk-t.talk-gone', ic(f.img ? 'image' : 'file', 15), h('span', `${f.img ? '사진' : (f.name || '파일')} · 보관 기간이 지나 지워졌어요`));
      const until = f && !d.state ? F.untilText(d.createdAt, keep) : '';
      if (emo && emo.url) { const card = /^emo\/reply\/[a-z]+\.gif$/.test(emo.url); return h('div.talk-emo' + (card ? '.emo-card' : ''), h('img', { src: emo.url, alt: card && /^\(이모티콘\) ./.test(d.body || '') ? d.body.slice(7) + ' 이모티콘' : '이모티콘', loading: 'lazy' })); }   /* 기본 프로젝트의 네모 카드는 모서리를 둥글게 */
      if (f && f.img) {
        const box = h('button.talk-img', { type: 'button', 'aria-label': '사진 크게 보기', style: { aspectRatio: `${f.w || 4} / ${f.h || 3}`, width: Math.max(90, Math.min(240, f.w || 240)) + 'px' }, onclick: () => { if (!q) view(d); } });
        const src = d.local || (f.path && F.knownUrl(f.path));
        if (src) box.append(h('img', { src, alt: f.name || '사진' }));
        else if (f.path) F.chatUrl(f.path).then(u => box.replaceChildren(h('img', { src: u, alt: f.name || '사진' }))).catch(() => box.replaceChildren(h('span.faint.tiny', '사진을 불러오지 못했어요')));
        return h('div.talk-pic', box, until ? h('span.talk-until', until) : null);
      }
      if (d.meta && d.meta.card && d.meta.card.t) {   /* 메신저로 공유한 카드: 누르면 그 항목 화면으로 (js/share.js) */
        const c = d.meta.card, own = (d.body || '') !== SH.cardText(c);
        return h('div.talk-t.talk-cardw', re ? h('button.talk-q', { type: 'button', onclick: e => { e.stopPropagation(); jump(re.id); } }, h('b', re.who || ''), h('span', re.text || '')) : null, own ? h('div.talk-cardn', mark(d.body || '', q)) : null, SH.preview(c, e => { e.stopPropagation(); if (!q) SH.follow(c); }));
      }
      if (f) return h('button.talk-file', { type: 'button', 'aria-label': `${f.name || '파일'} 받기`, onclick: () => { if (!q) save(d); } }, ic('file', 20), h('span.grow', h('b', f.name || '파일'), h('span.faint.tiny', [F.fmtSize(f.size), until].filter(Boolean).join(' · '))), ic('download', 16));
      return h('div.talk-t', re ? h('button.talk-q', { type: 'button', onclick: e => { e.stopPropagation(); jump(re.id); } }, h('b', re.who || ''), h('span', re.text || '')) : null, mark(d.body || '', q));
    }
    async function blobOf(d) { const f = d.meta && d.meta.file; if (d.blob) return d.blob; if (!f || !f.path) throw new Error('아직 올라가지 않은 파일이에요'); return F.chatBlob(f.path); }
    // 폰에서는 공유 창(사진 저장·파일에 저장)을 띄우고, 안 되는 기기와 컴퓨터는 내려받기
    async function save(d) {
      try {
        const f = d.meta.file, blob = await blobOf(d), name = f.name || '파일';
        if (touch && navigator.canShare) { const file = new File([blob], name, { type: blob.type || f.type || 'application/octet-stream' }); if (navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } } }
        download(name, blob);
      } catch (e) { toast(e.message); }
    }
    // 오래 둘 파일은 공유 드라이브(공용)로 옮겨 담음: 메신저 파일은 보관 기간이 지나면 지워지지만 드라이브 것은 남음
    async function toDrive(d) {
      try {
        const f = d.meta.file, name = f.name || '파일';
        toast('드라이브에 저장하는 중이에요');
        const blob = await blobOf(d);
        let thumb = ''; const sm = await F.shrink(blob, { max: 320, q: .7 }).catch(() => null); if (sm && sm.blob.size <= 60 * 1024) thumb = await db.blobToDataURL(sm.blob);
        const path = await sync.drivePut(blob, name);
        try { await db.put('dfiles', { name, size: blob.size, type: blob.type || f.type || '', parent: '', project: '', path, thumb, team: 'team-main' }); } catch (e) { sync.driveDel([path]).catch(() => { }); throw e; }
        toast('공유 드라이브의 공용에 저장했어요', { label: '보기', fn: () => go('drive') });
      } catch (e) { toast(e.message); }
    }
    async function view(d) {   /* 사진 크게 보기: 이 대화의 사진을 넘겨 보며(PhotoSwipe), 저장 단추 */
      const all = thread().filter(x => x.meta && x.meta.file && x.meta.file.img && x.meta.file.path && !F.expired(x.createdAt, keep));
      let i = all.findIndex(x => x.id === d.id); if (i < 0) { all.unshift(d); i = 0; }
      const lo = Math.max(0, i - 15), list = all.slice(lo, i + 16);
      const items = await Promise.all(list.map(async x => { const f = x.meta.file; let src = x.local || F.knownUrl(f.path); if (!src) src = await F.chatUrl(f.path).catch(() => ''); return { src, w: f.w, h: f.h, alt: f.name || '사진' }; }));
      const keepIdx = items.map((x, k) => x.src ? k : -1).filter(k => k >= 0);
      if (!keepIdx.length) return toast('사진을 불러오지 못했어요');
      const V = await import('../js/viewer.js');
      V.images(keepIdx.map(k => items[k]), Math.max(0, keepIdx.indexOf(i - lo)), { onSave: n => save(list[keepIdx[n]]) });
    }
    function gallery() {
      const fs = thread().filter(d => d.meta && d.meta.file && d.meta.file.path && !F.expired(d.createdAt, keep)).reverse(), imgs = fs.filter(d => d.meta.file.img), docs = fs.filter(d => !d.meta.file.img);
      modal('사진·파일 모아 보기', c => h('div.talk-gal',
        h('p.faint.tiny', { style: { margin: '0 0 10px' } }, `사진과 파일은 보낸 지 ${keep}일이 지나면 자동으로 지워져요. 오래 둘 것은 저장해 두세요.`),
        !fs.length ? h('div.empty', '주고받은 사진이나 파일이 아직 없어요.') : null,
        imgs.length ? h('div.talk-gal-g', imgs.map(d => { const b = h('button', { type: 'button', 'aria-label': '사진 크게 보기', onclick: () => { c(); view(d); } }); F.chatUrl(d.meta.file.path).then(u => b.append(h('img', { src: u, alt: d.meta.file.name || '사진', loading: 'lazy' }))).catch(() => { }); return b; })) : null,
        docs.length ? h('div.talk-gal-l', docs.map(d => h('button.talk-file', { type: 'button', onclick: () => save(d) }, ic('file', 20), h('span.grow', h('b', d.meta.file.name || '파일'), h('span.faint.tiny', `${F.fmtSize(d.meta.file.size)} · ${d.mine ? '내가 보냄' : d.who || other.name} · ${F.untilText(d.createdAt, keep)}`)), ic('download', 16)))) : null), { wide: true, nofocus: true });
    }
    async function attach() { const fs = await pickFile('', true); if (fs && fs.length) sendFiles(fs); }
    // 사진은 줄여서, 그 밖의 파일은 그대로 (10MB까지). 한 번에 10개까지
    async function sendFiles(files) {
      if (!other) return;
      if (files.length > 10) toast('한 번에 10개까지 보낼 수 있어요. 앞의 10개만 보낼게요.');
      for (const file of [...files].slice(0, 10)) {
        let blob = file, w = 0, hh = 0, img = file.type === 'image/gif', name = file.name || '파일';
        const sm = await F.shrink(file).catch(() => null);
        if (sm) { blob = sm.blob; w = sm.w; hh = sm.h; img = true; if (blob !== file) name = name.replace(/\.[^.]+$/, '') + (blob.type === 'image/webp' ? '.webp' : '.jpg'); }
        if (blob.size > F.MAX_FILE) { toast(`${name}: 10MB보다 커서 보낼 수 없어요`); continue; }
        if (!blob.size) { toast(`${name}: 빈 파일이에요`); continue; }
        const id = crypto.randomUUID();
        const it = { id: 'dm-' + id, sid: id, col: 'dms', mine: true, other: other.id, body: img ? '(사진)' : `(파일) ${name}`.slice(0, 200), meta: { file: { name, size: blob.size, type: blob.type || file.type || '', w, h: hh, img } }, readAt: '', createdAt: new Date().toISOString(), state: 'sending', blob, local: img ? URL.createObjectURL(blob) : '' };
        if (other.room) Object.assign(it, { id: 'rm-' + id, sid: 'rm-' + id, uid: id, col: 'rmsgs', room: true, from: meM.id, who: meM.name, readAt: 'x' });   /* 팀 전체 방: 올린 뒤 팀 기록으로 */
        pending.push(it); drawList(); fill('bottom');
        await post(it);
      }
    }
    async function toggleEmo() {
      /* 판은 하나만: 처음 불러오는 동안 단추를 또 눌러도 하나 더 만들지 않음(폰에서 판이 두 개 겹쳐 뜨던 문제) */
      if (emoBusy) return;
      if (!emoPanel) { emoBusy = true; try { const EM = await import('../js/emo.js'); if (!emoPanel) { emoPanel = EM.panel({ onPick: e => sendEmo(e, EM), onManage: () => EM.manage(() => emoPanel.redraw()) }); emoBox.replaceChildren(emoPanel); } } finally { emoBusy = false; } }
      const on = emoBox.classList.toggle('hide') === false; emoBtn.classList.toggle('open', on); emoBtn.setAttribute('aria-pressed', String(on));
      if (on) { if (touch) ta.blur(); emoPanel.redraw(); if (near()) setTimeout(toBottom, 0); }
    }
    async function sendEmo(e, EM) {
      const id = crypto.randomUUID(), say = e.label ? `(이모티콘) ${e.label}` : '(이모티콘)';   /* 기본 프로젝트는 목록·알림에 무슨 답인지 보이게 */
      if (other.room) { try { await RM.send(meM, say, { emo: { url: e.url, w: e.w || 0, h: e.h || 0 } }, id); EM.used(e).catch(() => { }); await load(); drawList(); fill('bottom'); } catch (err) { toast(err.message); } return; }
      const it = { id: 'dm-' + id, sid: id, col: 'dms', mine: true, other: other.id, body: say, meta: { emo: { url: e.url, w: e.w || 0, h: e.h || 0 } }, readAt: '', createdAt: new Date().toISOString(), state: 'sending' };
      pending.push(it); drawList(); fill('bottom'); EM.used(e).catch(() => { });
      await post(it);
    }
    // 폰 (12/05 하진 "모바일에서 반응·답장 기능 없는 거 만들어줘"): 카톡처럼
    //  · 왼쪽으로 살짝 밀면 답장 화살표가 따라 나오고, 놓으면 답장 (오른쪽 밀기는 뒤로 가기라 안 씀)
    //  · 두 번 톡톡 → ❤️ (한 번 더 하면 빠짐)
    //  · 길게 누르면 반응·답장·복사·삭제. 메뉴는 손을 뗄 때 열어서 떼는 순간의 "누름"이 메뉴를 바로 닫지 않게 함
    function press(el, d, b) {
      let t = 0, x = 0, y = 0, held = false, slide = false, dx = 0, moved = false, lastUp = 0;
      const tip = h('span.talk-swipe', { 'aria-hidden': 'true' }, ic('msg', 16));
      const reset = () => { b.style.transition = 'transform .35s var(--spring)'; b.style.transform = ''; tip.style.opacity = '0'; b.classList.remove('talk-held'); setTimeout(() => { if (!slide) tip.remove(); }, 380); };
      el.addEventListener('touchstart', e => {
        const p = e.touches[0]; x = p.clientX; y = p.clientY; held = slide = moved = false; dx = 0; clearTimeout(t);
        t = setTimeout(() => { t = 0; if (moved) return; held = true; b.classList.add('talk-held'); try { navigator.vibrate && navigator.vibrate(8); } catch { } }, 380);
      }, { passive: true });
      el.addEventListener('touchmove', e => {
        const p = e.touches[0], mx = p.clientX - x, my = p.clientY - y;
        if (!slide && (Math.abs(mx) > 8 || Math.abs(my) > 8)) { moved = true; clearTimeout(t); if (held) return; if (mx < -10 && Math.abs(mx) > Math.abs(my) * 1.5) { slide = true; if (!tip.isConnected) b.append(tip); b.style.transition = 'none'; } }
        if (!slide) return;
        if (e.cancelable) e.preventDefault();
        dx = Math.max(-84, Math.min(0, mx)); b.style.transform = `translateX(${dx}px)`; tip.style.opacity = String(Math.min(1, -dx / 56));
        if (dx <= -56 && !tip.classList.contains('on')) { tip.classList.add('on'); try { navigator.vibrate && navigator.vibrate(6); } catch { } } else if (dx > -56) tip.classList.remove('on');
      }, { passive: false });
      el.addEventListener('touchend', e => {
        clearTimeout(t);
        if (slide) { if (e.cancelable) e.preventDefault(); const go = dx <= -56; reset(); slide = false; if (go) setReply(d); return; }
        if (held) { if (e.cancelable) e.preventDefault(); held = false; reset(); menu(d); return; }
        if (moved) return;
        const now = Date.now();
        if (now - lastUp < 320) { lastUp = 0; if (e.cancelable) e.preventDefault(); b.classList.add('talk-pop'); setTimeout(() => b.classList.remove('talk-pop'), 450); react(d, '❤️'); return; }
        lastUp = now;
      }, { passive: false });
      el.addEventListener('touchcancel', () => { clearTimeout(t); held = slide = false; reset(); });
      el.addEventListener('contextmenu', e => e.preventDefault());
    }
    function act(icon, label, sub, fn) { return h('button.talk-act', { type: 'button', onclick: fn }, ic(icon, 16), h('span.grow', h('b', label))); }   /* 12/05 하진: 단추 밑 설명은 뺌 */
    function menu(d) {
      modal('메시지', c => h('div.talk-menu',
        h('p.talk-menu-q', (d.body || '').slice(0, 140)),
        h('div.talk-rxpick', RX.map(e => h('button' + (((d.meta && d.meta.rx) || {})[meM.id] === e ? '.on' : ''), { type: 'button', 'aria-label': '반응 ' + e, onclick: () => { c(); react(d, e); } }, e))),
        act('msg', '답장', '이 말을 붙여서 답해요', () => { c(); setReply(d); }),
        d.meta && d.meta.file ? (F.expired(d.createdAt, keep) ? null : [act('download', '저장', '이 기기에 내려받아요', () => { c(); save(d); }), meM.kind === 'guest' ? null : act('folder', '드라이브에 저장', '보관 기간이 지나도 공유 드라이브에 남아요', () => { c(); toDrive(d); })]) : d.meta && d.meta.emo ? null : act('copy', '복사', '', async () => { c(); try { await navigator.clipboard.writeText(d.body || ''); toast('복사했어요'); } catch { toast('복사하지 못했어요'); } }),
        d.mine || (d.room && isAdmin) ? act('trash', '모두에게서 삭제', d.room ? '팀원 모두의 화면에서 사라져요' : '상대 화면에서도 사라져요', () => { c(); del(d, true); }) : null,
        act('trash', '내 화면에서만 삭제', d.room ? '다른 팀원 화면에는 그대로 남아요' : '상대 화면에는 그대로 남아요', () => { c(); del(d, false); })), { nofocus: true });
    }
    function roomMenu() {
      modal(other.room ? '팀 전체 대화' : `${other.name} 님과의 대화`, c => h('div.talk-menu',
        act('search', '대화에서 찾기', '주고받은 말에서 낱말을 찾아요', () => { c(); find(true); }),
        act('image', '사진·파일 모아 보기', '이 대화에서 주고받은 것만 모아 봐요', () => { c(); gallery(); }),
        act('clock', `사진·파일 보관 기간 · ${keep}일`, isAdmin ? '지나면 자동으로 지워져요. 눌러서 기간을 바꿔요. 글과 이모티콘은 안 지워져요.' : '지나면 자동으로 지워져요. 기간은 관리자가 정해요. 글과 이모티콘은 안 지워져요.', () => { if (isAdmin) { c(); keepPick(); } }),
        act('trash', '대화 지우기', other.room ? '내 화면에서만 모두 지워요. 다른 팀원 화면에는 남아요' : '내 화면에서만 모두 지워요. 상대 화면에는 남아요', () => { c(); wipe(); }),
        null), { nofocus: true });
    }
    async function del(d, everyone) {
      if (!(await confirmBox(everyone ? (d.room ? '이 말을 팀원 모두의 화면에서 지울까요? 되돌릴 수 없어요.' : '이 말을 두 사람 화면 모두에서 지울까요? 되돌릴 수 없어요.') : '이 말을 내 화면에서 지울까요? 되돌릴 수 없어요.', '삭제'))) return;
      try { const r = d.room ? await RM.del(d, everyone) : await sync.dmDelete([d], everyone); await load(); drawList(); fill(); updateBadge(); toast(r.local ? '이 기기에서만 지웠어요' : everyone ? (d.room ? '모두의 화면에서 지웠어요' : '두 사람 화면에서 지웠어요') : '내 화면에서 지웠어요'); } catch (e) { toast(e.message); }
    }
    // 관리자: 메신저 사진·파일을 며칠 두고 지울지 (팀 전체에 적용)
    function keepPick() {
      const useLine = h('p.faint.tiny', { style: { margin: '0 0 8px' } });
      sync.storageUse().then(rows => { if (!rows) return; const ch = rows.find(r => r.bucket === 'chat') || { files: 0, bytes: 0 }, total = rows.reduce((n, r) => n + (+r.bytes || 0), 0); useLine.textContent = `지금 서버에 메신저 사진·파일 ${ch.files}개(${F.fmtSize(+ch.bytes || 0)}). 전체 파일은 ${F.fmtSize(total)}이고 무료로 쓸 수 있는 건 1GB예요.`; });
      modal('사진·파일 보관 기간', c => h('div.talk-menu',
        h('p.small.muted', { style: { margin: '0 0 8px', lineHeight: 1.6 } }, '메신저로 주고받은 사진과 파일은 이 기간이 지나면 서버에서 자동으로 지워져요. 팀 전체 대화에 똑같이 적용되고, 글과 이모티콘은 지워지지 않아요.'), useLine,
        F.KEEP.map(n => h('button.talk-act' + (n === keep ? '.on' : ''), { type: 'button', 'aria-pressed': String(n === keep), onclick: async () => { try { await F.setKeepDays(n); keep = n; sig = ''; fill(); c(); toast(`${n}일 뒤에 지워지게 했어요`); F.sweep(true); } catch (e) { toast(e.message); } } }, ic(n === keep ? 'check' : 'clock', 16), h('span.grow', h('b', `${n}일`), h('span.faint.tiny', n === 7 ? '용량을 가장 아껴요' : n === 30 ? '기본' : n === 90 ? '가장 오래 둬요' : ''))))), { nofocus: true });
    }
    async function wipe() {
      if (!thread().length) { toast('지울 대화가 없어요'); return; }
      if (!(await confirmBox(other.room ? '팀 전체 방의 대화를 내 화면에서 모두 지울까요? 다른 팀원 화면에는 그대로 남고, 되돌릴 수 없어요.' : `${other.name} 님과 나눈 대화를 내 화면에서 모두 지울까요? 상대 화면에는 그대로 남고, 되돌릴 수 없어요.`, '대화 지우기'))) return;
      try { if (other.room) await RM.clear(); else await sync.dmClear(other.id); pending = pending.filter(d => d.other !== other.id); shown = PAGE; await load(); drawList(); fill('bottom'); updateBadge(); toast('대화를 지웠어요'); } catch (e) { toast(e.message); }
    }
    async function react(d, e) { try { if (d.room) await RM.react(d, meM.id, e); else await sync.dmReact(d, e); } catch (err) { toast(err.message); } }
    function setReply(d) {
      replyTo = d || null; clear(replyBar); replyBar.classList.toggle('hide', !d);
      if (d) { replyBar.append(h('span.grow', h('b', `${d.mine ? meM.name : d.who || other.name} 님에게 답장`), h('span.faint.tiny', (d.body || '').slice(0, 80))), h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': '답장 취소', onclick: () => setReply(null) }, ic('x', 14))); ta.focus(); }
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
      const id = crypto.randomUUID(), meta = replyTo ? { re: { id: replyTo.sid, who: replyTo.mine ? meM.name : replyTo.who || other.name, text: (replyTo.body || '').slice(0, 80) } } : {};
      if (other.room) {   /* 팀 전체 방: 이 기기에 먼저 적히고 팀 기록으로 올라감 */
        ta.value = ''; grow(); setReply(null); emoBox.classList.add('hide'); emoBtn.classList.remove('open');
        try { await RM.send(meM, text, meta, id); } catch (e) { toast(e.message); ta.value = text; grow(); return; }
        await load(); drawList(); fill('bottom'); return;
      }
      const it = { id: 'dm-' + id, sid: id, col: 'dms', mine: true, other: other.id, body: text, meta, readAt: '', createdAt: new Date().toISOString(), state: 'sending' };
      ta.value = ''; grow(); setReply(null); emoBox.classList.add('hide'); emoBtn.classList.remove('open'); pending.push(it); drawList(); fill('bottom');
      await post(it);
    }
    async function post(it) {
      it.state = 'sending'; fill();
      try {
        if (it.blob && !it.meta.file.path) { it.meta.file.path = await sync.chatPut(it.other, it.blob, it.meta.file.name); F.remember(it.meta.file.path, it.blob); }   /* 파일은 먼저 올리고 그 자리를 말에 붙임 */
        if (it.room) await RM.send(meM, it.body, it.meta, it.uid); else await sync.dmSend(it.other, it.body, it.meta, it.sid);
        pending = pending.filter(x => x !== it); await load();
      }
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

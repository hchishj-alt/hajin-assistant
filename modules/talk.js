// 메신저: 팀원과 1:1로 주고받는 사내 메신저. 받은 말을 읽어 일정·할 일·답장을 권하지 않음(11/29 하진: "그냥 사내 메신저")
import { h, ic, clear, toast, head, colorFor, fmtDate, facePic, clock, whenShort } from '../js/ui.js';
import * as db from '../js/db.js';
import { go, updateBadge } from '../js/app.js';

let open = '';
export default {
  async render(root, params) {
    const sync = await import('../js/sync.js');
    const meM = await sync.me();
    root.append(head('메신저', '팀원과 주고받는 사내 메신저예요. 두 사람만 볼 수 있어요.'));
    if (!meM) { root.append(h('div.card', h('div.empty', ic('msg', 28), h('p', '멤버 코드로 로그인하면 팀원과 메시지를 주고받을 수 있어요.'), h('a.btn.pri', { href: '#/settings/sync', style: { marginTop: '10px' } }, '로그인하러 가기')))); return; }
    if (params[0]) open = params[0]; else if (matchMedia('(max-width:900px)').matches) open = '';   /* 폰에서는 목록 주소로 오면 목록을 보여 줌 (뒤로 가기가 먹게) */
    const roster = (await db.kvGet('sync:roster', [])).filter(r => r.id && r.id !== meM.id);
    const wrap = h('div.talk' + (open ? '.open' : '')); const listEl = h('div.talk-list'); const pane = h('div.talk-pane');
    wrap.append(listEl, pane); root.append(wrap);
    const onDm = () => draw(false); window.addEventListener('hajin:dm', onDm); window.addEventListener('hajin:dmread', onDm);
    const onShow = () => { if (document.visibilityState === 'visible') draw(false); }; document.addEventListener('visibilitychange', onShow);   /* 돌아와서 화면을 봤을 때 읽음 처리 */
    const poll = setInterval(() => { if (open && document.visibilityState === 'visible') sync.dmPull().catch(() => { }); }, 30000);   /* 실시간이 끊겨도 읽음 표시가 늦지 않게 */
    await draw(true);
    return () => { window.removeEventListener('hajin:dm', onDm); window.removeEventListener('hajin:dmread', onDm); document.removeEventListener('visibilitychange', onShow); clearInterval(poll); };

    async function draw(scroll) {
      const all = (await db.list('dms')).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
      clear(listEl);
      if (!roster.length) listEl.append(h('div.empty', '아직 다른 멤버가 없어요.'));
      const rows = roster.map(r => { const ms = all.filter(d => d.other === r.id); return { r, last: ms[ms.length - 1], unread: ms.filter(d => !d.mine && !d.readAt).length }; }).sort((a, b) => (b.last?.createdAt || '').localeCompare(a.last?.createdAt || ''));
      for (const { r, last, unread } of rows) listEl.append(h('button.talk-p' + (open === r.id ? '.on' : ''), { onclick: () => { open = r.id; go('talk/' + r.id); } },
        facePic(r.name, h('span.avatar', { style: { background: colorFor(r.name), width: '38px', height: '38px' } }, r.name.slice(-2, -1) || r.name[0])),
        h('span.grow', h('b', r.name, r.kind === 'guest' ? h('span.chip.tiny.guest-chip', '단기') : null), h('span.faint.tiny', last ? `${last.mine ? '나: ' : ''}${last.body}` : (r.user ? '아직 대화가 없어요' : '아직 로그인 전이에요'))),
        unread ? h('span.badge', unread) : last ? h('span.faint.tiny', whenShort(last.createdAt)) : null));
      clear(pane);
      const other = roster.find(r => r.id === open);
      if (!other) { open = ''; wrap.classList.remove('open'); pane.append(h('div.empty', ic('msg', 26), h('p', '왼쪽에서 대화할 사람을 골라요.'))); return; }
      wrap.classList.add('open');
      const ms = all.filter(d => d.other === other.id);
      const ta = h('textarea', { rows: 1, placeholder: `${other.name} 님에게 전할 말`, 'aria-label': '메시지' });
      const send = async (text = ta.value) => { text = text.trim(); if (!text) return; ta.value = ''; try { await sync.dmSend(other.id, text); await draw(true); } catch (e) { toast(e.message); ta.value = text; } };
      const log = h('div.talk-log');
      const lastSeen = [...ms].reverse().find(d => d.mine && d.readAt);   /* 읽음은 마지막으로 읽힌 내 말에만, 안 읽은 말에는 카톡처럼 1 */
      let day = '';
      for (const d of ms) {
        const ds = db.dayOf(d.createdAt || ''); if (ds !== day) { day = ds; log.append(h('div.talk-day', fmtDate(ds))); }
        const b = h('div.talk-b' + (d.mine ? '.mine' : ''), h('div.talk-t', d.body), h('span.talk-tm', d.mine && !d.readAt ? h('b.talk-un', { 'aria-label': '안 읽음', title: '아직 안 읽었어요' }, '1') : d === lastSeen ? h('span.talk-rd', '읽음') : null, clock(d.createdAt)));
        log.append(b);
      }
      if (!ms.length) log.append(h('div.empty', `${other.name} 님에게 전할 말을 아래에 적어 보세요.`));
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
      ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; });
      pane.append(h('div.talk-h', h('button.btn.sm.icon.ghost.talk-back', { 'aria-label': '목록', onclick: () => { open = ''; wrap.classList.remove('open'); go('talk'); } }, ic('left', 16)), facePic(other.name, h('span.avatar', { style: { background: colorFor(other.name), width: '30px', height: '30px', fontSize: '12px' } }, other.name.slice(-2, -1) || other.name[0])), h('b', other.name), h('span.faint.tiny', other.role || '')),
        log, h('div.talk-in', ta, h('button.btn.pri.icon', { 'aria-label': '보내기', onclick: () => send() }, ic('send', 16))));
      if (scroll !== false || true) log.scrollTop = log.scrollHeight;
      if (document.visibilityState === 'visible' && ms.some(d => !d.mine && !d.readAt)) { await sync.dmRead(other.id); updateBadge(); }   /* 화면을 보고 있을 때만 읽음으로 */

    }
  },
};

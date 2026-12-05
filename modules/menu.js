import { h, ic, head, clear } from '../js/ui.js';
import * as db from '../js/db.js';
import { MODULES, SECS, openPalette, canOpen } from '../js/app.js';
// 메뉴 (12/05 하진): 주기능 · 관리(PM만) · 베타 · 휴지통. 순서와 숨기기는 설정 › 메뉴에서
export default {
  async render(root) {
    const body = h('div');
    root.append(head('메뉴', null, h('button.btn.sm.ghost.ps-tap', { type: 'button', onclick: async () => (await import('../js/helper.js')).openSheet('menu', '뭐 할 수 있어?') }, ic('bulb', 14), '쓰는 법'), h('a.btn.sm.ghost.ps-tap', { href: '#/settings/home' }, ic('sliders', 14), '순서'), h('button.btn.sm.ps-tap', { type: 'button', onclick: openPalette }, ic('search', 14), '검색')), body);
    await draw();
    async function draw() {
      const adm = await (await import('../js/admin.js')).isAdmin(); const hid = (await db.kvGet('look', null))?.hidden || [];
      const order = await db.kvGet('menu:order', []); const pos = id => { const i = order.indexOf(id); return i < 0 ? 999 : i; };
      const trashOpen = await db.kvGet('menu:trash', false); const site = await (await import('../js/logo.js')).siteUrl();
      const all = MODULES.filter(m => !m.hidden && !m.tab && !hid.includes(m.id) && canOpen(m, adm)).map((m, i) => ({ m, i })).sort((a, b) => pos(a.m.id) - pos(b.m.id) || a.i - b.i).map(x => x.m);
      const cell = m => h('a', m.out ? { href: site, target: '_blank', rel: 'noopener' } : { href: '#/' + m.id }, ic(m.icon, 26), m.short || m.title, m.sec === 'beta' ? h('span.beta', '베타') : '');
      clear(body);
      for (const [sec, name] of SECS) {
        const list = all.filter(m => (m.sec || 'main') === sec); if (!list.length) continue;
        if (sec === 'trash') {
          body.append(h('button.menu-more', { type: 'button', 'aria-expanded': String(trashOpen), onclick: async () => { await db.kvSet('menu:trash', !trashOpen); draw(); } }, h('span', `휴지통 ${list.length}개`), h('small', trashOpen ? '곧 정리할 기능이에요' : list.map(m => m.short || m.title).join(' · ')), ic(trashOpen ? 'up' : 'down', 16)));
          if (trashOpen) body.append(h('div.menu-grid.menu-trash', list.map(cell)));
          continue;
        }
        body.append(h('div.faint.small.menu-h', name, sec === 'manage' ? h('span.tiny', ' · PM만 보여요') : sec === 'beta' ? h('span.tiny', ' · 만드는 중이에요') : ''), h('div.menu-grid', list.map(cell)));
      }
    }
  },
};

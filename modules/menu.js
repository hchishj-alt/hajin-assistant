import { h, ic, head, clear } from '../js/ui.js';
import * as db from '../js/db.js';
import { MODULES, SECS, ORDER_KEY, openPalette, canOpen } from '../js/app.js';
// 메뉴 (12/06 하진): 메인 · 일정 · 기획 · 활동 · 관리(PM만) · 베타 · 설정. 순서와 숨기기는 설정 › 메뉴에서
export default {
  async render(root) {
    const body = h('div');
    root.append(head('메뉴', null, h('button.btn.sm.ghost.ps-tap', { type: 'button', onclick: async () => (await import('../js/helper.js')).openSheet('menu', '뭐 할 수 있어?') }, ic('bulb', 14), '쓰는 법'), h('a.btn.sm.ghost.ps-tap', { href: '#/settings/home' }, ic('sliders', 14), '순서'), h('button.btn.sm.ps-tap', { type: 'button', onclick: openPalette }, ic('search', 14), '검색')), body);
    await draw();
    async function draw() {
      const adm = await (await import('../js/admin.js')).isAdmin(); const hid = (await db.kvGet('look', null))?.hidden || [];
      const order = await db.kvGet(ORDER_KEY, []); const pos = id => { const i = order.indexOf(id); return i < 0 ? 999 : i; };
      const site = await (await import('../js/logo.js')).siteUrl();
      const all = MODULES.filter(m => !m.hidden && !m.tab && !hid.includes(m.id) && canOpen(m, adm)).map((m, i) => ({ m, i })).sort((a, b) => pos(a.m.id) - pos(b.m.id) || a.i - b.i).map(x => x.m);
      const cell = m => h('a', m.out ? { href: site, target: '_blank', rel: 'noopener' } : { href: '#/' + m.id }, ic(m.icon, 26), m.short || m.title, m.sec === 'beta' ? h('span.beta', '베타') : m.perk ? h('span.perk', m.perk) : '');
      clear(body);
      for (const [sec, name] of SECS) {
        const list = all.filter(m => (m.sec || 'home') === sec); if (!list.length) continue;
        body.append(name ? h('div.faint.small.menu-h', name, sec === 'manage' ? h('span.tiny', ' · PM만 보여요') : sec === 'beta' ? h('span.tiny', ' · 만드는 중이에요') : '') : h('div.menu-h.menu-h0'), h('div.menu-grid', list.map(cell)));
      }
    }
  },
};

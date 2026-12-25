// 팀 이모티콘: 누구나 "이모티콘 프로젝트"를 만들어 그림을 넣고, 팀원 모두가 메신저에서 같이 씀 (11/29 하진: "이모티콘 프로젝트 만들어서 안에 임티 넣고 모두가 같이 쓸 수 있음")
// 그림은 올릴 때 작게 줄여서(한 장 50KB 안팎) 팀 저장소에 두고, 프로젝트와 그림 목록은 팀 공유 기록(emopacks, emos)으로 맞춤
import { h, ic, clear, toast, modal, confirmBox, pickFile, busy } from './ui.js';
import * as db from './db.js';
import { BUILTIN, isCard } from './emoset.js';
import { sortable } from './reorder.js';

const RECENT = 'emo:recent';
const byTime = (a, b) => (a.createdAt || '').localeCompare(b.createdAt || '');
/* 관리에서 끌어 정한 순서(ord, 팀 공용)가 먼저, 없으면 만든 순서 (12/05 하진) */
const byOrd = (a, b) => (a.ord ?? 1e9) - (b.ord ?? 1e9) || byTime(a, b);
/* 기본 "소머 답장"도 다른 프로젝트와 똑같이 옮기고 빼고 그림을 더함(12/05 22:39 하진). 그림은 앱에 들어 있어서,
   순서·뺀 것·통째로 뺌은 같은 id(BUILTIN.id)의 팀 기록 한 줄(ord, iord, hid, off)에 적음 */
export async function packs() {
  const recs = await db.list('emopacks'), meta = recs.find(p => p.id === BUILTIN.id) || {}, es = (await db.list('emos')).filter(e => e.url), hid = new Set(meta.hid || []);
  const base = meta.off ? null : { ...BUILTIN, by: '', ord: meta.ord ?? -1, items: [...BUILTIN.items.filter(e => !hid.has(e.id)).map(e => ({ ...e, ord: (meta.iord || {})[e.id] })), ...es.filter(e => e.pack === BUILTIN.id)] };
  const all = [base, ...recs.filter(p => p.id !== BUILTIN.id).map(p => ({ ...p, items: es.filter(e => e.pack === p.id) }))].filter(Boolean).sort(byOrd);
  all.forEach(p => p.items.sort(byOrd));
  return all;
}
async function setMeta(f) { const m = await db.get(BUILTIN.id); return m && !m.deleted ? db.patch(BUILTIN.id, f) : db.put('emopacks', { id: BUILTIN.id, name: BUILTIN.name, team: 'team-main', meta: true, ...f }); }
// 최근 쓴 것은 기기마다 따로 (16개까지)
export async function used(e) { const r = (await db.kvGet(RECENT, [])).filter(x => x.url !== e.url); r.unshift({ url: e.url, w: e.w || 0, h: e.h || 0, ...(e.label ? { label: e.label } : {}) }); await db.kvSetRaw(RECENT, r.slice(0, 16)); }

// 입력 칸 위에 뜨는 고르는 판. 누르면 바로 보냄
export function panel({ onPick, onManage }) {
  const el = h('div.emo-panel'); let tab = '';
  async function draw() {
    const ps = await packs(), alive = new Set(ps.flatMap(p => p.items.map(e => e.url))), rec = (await db.kvGet(RECENT, [])).filter(e => alive.has(e.url));
    if (tab !== 'recent' && !ps.some(p => p.id === tab)) tab = rec.length ? 'recent' : ps.find(p => p.items.length)?.id || ps[0]?.id || 'recent';
    const cur = tab === 'recent' ? rec : ps.find(p => p.id === tab).items;
    clear(el).append(
      h('div.emo-tabs', { role: 'tablist' },
        h('button.emo-tab' + (tab === 'recent' ? '.on' : ''), { type: 'button', role: 'tab', onclick: () => { tab = 'recent'; draw(); } }, ic('clock', 14), '최근'),
        ps.map(p => h('button.emo-tab' + (tab === p.id ? '.on' : ''), { type: 'button', role: 'tab', onclick: () => { tab = p.id; draw(); } }, p.items[0] ? h('img' + (isCard(p.items[0].url) ? '.emo-card' : ''), { src: p.items[0].url, alt: '' }) : null, p.name)),
        h('button.emo-tab.emo-add', { type: 'button', onclick: () => onManage && onManage() }, ic('plus', 14), ps.length > 1 ? '관리' : '만들기')),
      cur.length ? h('div.emo-grid', cur.map(e => h('button', { type: 'button', 'aria-label': e.label ? `${e.label} 이모티콘 보내기` : '이모티콘 보내기', title: e.label || '', onclick: () => onPick(e) }, h('img' + (isCard(e.url) ? '.emo-card' : ''), { src: e.url, alt: '', loading: 'lazy' }))))
        : h('div.empty', !ps.length ? '아직 이모티콘이 없어요. 만들기를 눌러 이모티콘 프로젝트를 만들고 그림을 넣으면 팀원 모두가 같이 써요.' : tab === 'recent' ? '아직 쓴 이모티콘이 없어요.' : '이 프로젝트에 아직 그림이 없어요. 관리에서 넣을 수 있어요.'));
  }
  el.redraw = draw; draw();
  return el;
}

// 이모티콘 프로젝트 만들기·그림 넣기. 12/06 하진 "끄는 게 너무 많아 복잡, 안드로이드에선 안 됨": 아이폰·안드로이드·PC 같은 방식으로
//  첫 화면 = 프로젝트 목록만(프로젝트끼리 끌어서 순서), 누르면 그 프로젝트 안으로(이모티콘끼리 끌어서 순서, 빼기). 편집 모드·손잡이 없음
export function manage(onChange) {
  let open = '', offs = [];
  modal('이모티콘 프로젝트', () => {
    const box = h('div.emo-man');
    draw();
    return box;
    async function draw() {
      const A = await import('./admin.js'), me = await A.who(), ps = await packs(), meta = (await db.get(BUILTIN.id)) || {};
      offs.forEach(f => f()); offs = [];
      const pm = !me.loggedIn || me.admin;   /* 프로젝트 순서는 팀 전체 메신저에 같이 보여서 PM만 */
      const canEdit = p => pm || (!p.builtin && (!p.by || p.by === me.name || (me.was || []).includes(p.by)));   /* 안의 그림 순서·빼기: PM·만든 사람. 기본 프로젝트는 PM */
      const card = x => (isCard(x.url) ? '.emo-card' : '');
      const cur = open && ps.find(p => p.id === open);
      if (!cur) { open = ''; return drawList(); }
      return drawPack(cur);

      function drawList() {
        const nameIn = h('input.in', { placeholder: '새 프로젝트 이름 (예: 우리 팀 짤)', maxlength: 20, 'aria-label': '새 이모티콘 프로젝트 이름' });
        const packBox = h('div.emo-packs');
        const sortOn = pm && ps.length > 1;
        clear(box).append(
          h('p.small.muted.emo-hint', `프로젝트를 누르면 안의 이모티콘을 보고 넣을 수 있어요.${sortOn ? ' ↑↓ 단추로 순서를 바꿔요.' : ''}`),
          h('form.row.emo-new', { onsubmit: async e => { e.preventDefault(); const name = nameIn.value.trim(); if (!name) { nameIn.focus(); return; } if (ps.some(p => p.name === name)) { toast('같은 이름의 프로젝트가 있어요'); return; } try { const n = await db.put('emopacks', { name, team: 'team-main' }); open = n.id; done(); } catch (err) { toast(err.message); } } }, nameIn, h('button.btn.pri', { type: 'submit' }, '만들기')),
          packBox, meta.off && pm ? h('button.btn.sm.ghost', { type: 'button', style: { marginTop: '8px' }, onclick: async () => { await setMeta({ off: false }); done(); } }, ic('plus', 14), `기본 "${BUILTIN.name}" 다시 넣기`) : null);
        packBox.append(...ps.map((p, k) => h('div.emo-prow', { 'data-id': p.id, role: 'button', tabindex: 0, 'aria-label': `${p.name} 프로젝트 열기${sortOn ? '' : ''}`, onclick: () => { open = p.id; draw(); }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open = p.id; draw(); } } },
          h('span.emo-pth', p.items[0] ? h('img' + card(p.items[0]), { src: p.items[0].url, alt: '', draggable: 'false' }) : ic('smile', 20)),
          h('span.emo-pnm', h('b', p.name), h('small.faint', [p.builtin ? '기본' : p.by, `${p.items.length}개`].filter(Boolean).join(' · '))),
          sortOn ? h('span.emo-ord', { onclick: e => e.stopPropagation(), onkeydown: e => e.stopPropagation() },   /* 12/06 08:36 하진: 끌어 옮기기 말고 화살표로 위·아래 */
            h('button.emo-ob', { type: 'button', 'aria-label': `${p.name} 위로`, title: '위로', disabled: k === 0, onclick: () => move(k, -1) }, ic('up', 16)),
            h('button.emo-ob', { type: 'button', 'aria-label': `${p.name} 아래로`, title: '아래로', disabled: k === ps.length - 1, onclick: () => move(k, 1) }, ic('down', 16))) : ic('right', 16))));
        async function move(k, d) { const ids = ps.map(x => x.id); [ids[k], ids[k + d]] = [ids[k + d], ids[k]]; await save(ids); draw(); }
      }

      function drawPack(p) {
        const can = canEdit(p), sortOn = can && p.items.length > 1;
        const addBtn = h('button.btn.sm.pri', { type: 'button', onclick: () => add(p, addBtn) }, ic('plus', 14), '그림 넣기');
        const grid = p.items.length ? h('div.emo-grid.man' + (sortOn ? '.so-grid' : ''), p.items.map(e => h('div.emo-it', { 'data-id': e.id, title: e.label || '', ...(sortOn ? { tabindex: 0, role: 'button', 'aria-label': `${e.label || '이 이모티콘'} 옮기기 (화살표 키)` } : {}) },
          h('img' + card(e), { src: e.url, alt: e.label || '', loading: 'lazy', draggable: 'false' }),
          can ? h('button.emo-x', { type: 'button', 'aria-label': `${e.label || '이 이모티콘'} 빼기`, onclick: () => dropOne(p, e) }, ic('minus', 14)) : null)))
          : h('p.faint.small', { style: { margin: '12px 0 0' } }, '그림 넣기를 눌러 사진이나 그림을 골라요. 여러 장을 한 번에 넣을 수 있어요.');
        clear(box).append(
          h('div.row.emo-phead', h('button.btn.sm.ghost', { type: 'button', onclick: () => { open = ''; draw(); } }, ic('left', 14), '프로젝트'), h('span.grow'),
            can ? h('button.btn.sm.ghost.emo-drop', { type: 'button', 'aria-label': `${p.name} 프로젝트 빼기`, onclick: () => dropPack(p) }, ic('trash', 14)) : null, addBtn),
          h('div.emo-ptitle', h('b', p.name), h('span.faint.tiny', [p.builtin ? '기본' : p.by, `${p.items.length}개`].filter(Boolean).join(' · '))),
          sortOn ? h('p.small.muted.emo-hint', '길게 눌러 끌면 순서가 바뀌어요.') : null,
          grid);
        if (sortOn) offs.push(sortable(grid, '.emo-it', ids => save(ids, p)));
      }
      /* 놓은 순서대로 ord를 매김(팀 공용 기록이라 모두의 메신저에 같은 순서). 기본 그림은 기본 줄의 iord에 */
      async function save(ids, pack) {
        try {
          if (!pack) { for (let i = 0; i < ids.length; i++) { const x = ps.find(q => q.id === ids[i]); if (!x || x.ord === i) continue; if (x.builtin) await setMeta({ ord: i }); else await db.patch(x.id, { ord: i }); x.ord = i; } }
          else { const iord = { ...((await db.get(BUILTIN.id))?.iord || {}) }; let bi = false;
            for (let i = 0; i < ids.length; i++) { const x = pack.items.find(q => q.id === ids[i]); if (!x || x.ord === i) continue; if (/^emo-reply-/.test(x.id)) { iord[x.id] = i; bi = true; } else await db.patch(x.id, { ord: i }); x.ord = i; }
            if (bi) await setMeta({ iord }); }
          onChange && onChange();
        } catch (err) { toast('순서를 저장하지 못했어요: ' + err.message); }
      }
      function done() { draw(); onChange && onChange(); }
      async function add(p, btn) {
        const files = (await pickFile('image/*', true) || []).slice(0, 30); if (!files.length) return;
        const F = await import('./files.js'), sync = await import('./sync.js'); let ok = 0, still = 0, fail = '';
        busy(btn, true, '올리는 중');
        for (const f of files) {
          try { const s = await F.emoShrink(f); const url = await sync.emoPut(s.blob); await db.put('emos', { pack: p.id, url, w: s.w, h: s.h, size: s.blob.size, team: 'team-main' }); ok++; if (s.still) still++; }
          catch (err) { fail = err.message; if (/로그인|서버 설정/.test(fail)) break; }
        }
        busy(btn, false);
        toast(ok ? `${ok}장을 넣었어요.${still ? ' 큰 움직이는 그림은 멈춘 그림으로 넣었어요.' : ''}${fail ? ' 일부는 못 넣었어요: ' + fail : ''}` : (fail || '넣지 못했어요'));
        done();
      }
      /* 빼기: 한 번 묻고, 빼고 나서 "되돌리기". 올린 그림 파일은 되돌릴 틈(10초)이 지난 뒤에 지움 */
      function later(urls) { return setTimeout(async () => { const left = (await db.list('emos')).map(e => e.url); const gone = urls.filter(u => !left.includes(u)); if (gone.length) (await import('./sync.js')).emoDel(gone); }, 10000); }   /* 12/25: const였을 때는 draw()가 먼저 return해서 정의가 안 돼 빼기가 오류났음 → 함수 선언 */
      async function dropOne(p, e) {
        if (!(await confirmBox('이 이모티콘을 뺄까요? 팀원 모두의 메신저에서 사라져요.', '빼기'))) return;
        try {
          if (/^emo-reply-/.test(e.id)) { const hid = [...new Set([...(((await db.get(BUILTIN.id)) || {}).hid || []), e.id])]; await setMeta({ hid }); done(); toast('뺐어요', { label: '되돌리기', fn: async () => { await setMeta({ hid: (((await db.get(BUILTIN.id)) || {}).hid || []).filter(x => x !== e.id) }); done(); } }); }
          else { await db.remove(e.id); done(); later([e.url]); toast('뺐어요', { label: '되돌리기', fn: async () => { await db.patch(e.id, { deleted: false }); done(); } }); }
        } catch (err) { toast(err.message); }
      }
      async function dropPack(p) {
        if (!(await confirmBox(`"${p.name}" 프로젝트를 뺄까요? 안의 이모티콘 ${p.items.length}개가 팀원 모두의 메신저에서 사라져요.`, '빼기'))) return;
        try {
          const mine = p.items.filter(e => !/^emo-reply-/.test(e.id));
          for (const e of mine) await db.remove(e.id);
          if (p.builtin) await setMeta({ off: true }); else await db.remove(p.id);
          open = ''; done(); later(mine.map(e => e.url));
          toast(`"${p.name}"을 뺐어요`, { label: '되돌리기', fn: async () => { for (const e of mine) await db.patch(e.id, { deleted: false }); if (p.builtin) await setMeta({ off: false }); else await db.patch(p.id, { deleted: false }); done(); } });
        } catch (err) { toast(err.message); }
      }
    }
  }, { wide: true, nofocus: true });
}

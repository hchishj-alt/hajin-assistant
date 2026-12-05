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
export async function packs() {
  const ps = (await db.list('emopacks')).sort(byOrd), es = (await db.list('emos')).filter(e => e.url).sort(byOrd);
  return [BUILTIN, ...ps.map(p => ({ ...p, items: es.filter(e => e.pack === p.id) }))];   /* 기본 프로젝트 "소머 답장"이 맨 앞 */
}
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

// 이모티콘 프로젝트 만들기·그림 넣기·지우기
export function manage(onChange) {
  let edit = false, offs = [];
  modal('이모티콘 프로젝트', () => {
    const box = h('div.emo-man');
    draw();
    return box;
    async function draw() {
      const A = await import('./admin.js'), me = await A.who(), ps = await packs();
      const mine = x => !me.loggedIn || me.admin || !x.by || x.by === me.name || (me.was || []).includes(x.by);
      offs.forEach(f => f()); offs = [];
      const canPack = !me.loggedIn || me.admin;   /* 프로젝트 순서는 팀 전체 메신저에 같이 보여서 PM만. 안의 그림 순서는 PM·만든 사람 */
      const nameIn = h('input.in', { placeholder: '새 프로젝트 이름 (예: 우리 팀 짤)', maxlength: 20, 'aria-label': '새 이모티콘 프로젝트 이름' });
      const team = ps.filter(p => !p.builtin), canSort = canPack ? team.length > 1 || team.some(p => p.items.length > 1) : team.some(p => mine(p) && p.items.length > 1);
      const sortBtn = canSort ? h('button.btn.sm' + (edit ? '.pri' : '.ghost') + '.emo-sort', { type: 'button', 'aria-pressed': String(edit), onclick: () => { edit = !edit; if (!edit) toast('순서를 저장했어요. 팀원 모두의 메신저에 같은 순서로 보여요'); draw(); } }, ic(edit ? 'check' : 'menu', 14), edit ? '완료' : '순서 바꾸기') : null;
      box.classList.toggle('emo-editing', edit);
      const packBox = h('div.emo-packs');
      clear(box).append(
        h('div.row.between.emo-top', { style: { gap: '10px', alignItems: 'flex-start', margin: '0 0 10px' } }, h('p.small.muted', { style: { margin: 0, lineHeight: 1.6 } }, edit ? (canPack ? '프로젝트는 왼쪽 손잡이를, 그림은 그대로 끌어서 옮겨요.' : '그림을 끌어서 옮겨요.') + ' 놓으면 바로 저장돼요.' : '프로젝트를 만들고 그림을 넣으면 팀원 모두의 메신저에 나와요. 그림은 올릴 때 작게 줄여요.'), sortBtn),
        edit ? null : h('form.row.emo-new', { onsubmit: async e => { e.preventDefault(); const name = nameIn.value.trim(); if (!name) { nameIn.focus(); return; } if (ps.some(p => p.name === name)) { toast('같은 이름의 프로젝트가 있어요'); return; } try { await db.put('emopacks', { name, team: 'team-main' }); done(); } catch (err) { toast(err.message); } } }, nameIn, h('button.btn.pri', { type: 'submit' }, '만들기')),
        ...ps.filter(p => p.builtin).map(packEl), packBox);
      packBox.append(...team.map(packEl));
      if (edit && canPack && team.length > 1) offs.push(sortable(packBox, '.emo-pack', save, { handle: '.emo-grip' }));
      function packEl(p) {
          if (p.builtin) return h('div.emo-pack', h('div.row.between', h('span', h('b', p.name), h('span.faint.tiny', { style: { marginLeft: '8px' } }, `기본 · ${p.items.length}개`))),
            h('p.faint.tiny', { style: { margin: '6px 0 0' } }, '자주 쓰는 답을 움직이는 글자로 만든 기본 프로젝트예요. 앱에 들어 있어서 고치거나 지울 수 없어요.'),
            edit ? null : h('div.emo-grid.man', p.items.map(e => h('div.emo-it', { title: e.label }, h('img.emo-card', { src: e.url, alt: e.label, loading: 'lazy' })))));
          const addBtn = h('button.btn.sm', { type: 'button', onclick: () => add(p, addBtn) }, ic('plus', 14), '그림 넣기');
          const moveIt = edit && mine(p) && p.items.length > 1;
          const grid = p.items.length ? h('div.emo-grid.man' + (moveIt ? '.so-grid' : ''), p.items.map(e => h('div.emo-it', { 'data-id': e.id, ...(moveIt ? { tabindex: 0, role: 'button', 'aria-label': '이 이모티콘 옮기기 (화살표 키)' } : {}) }, h('img', { src: e.url, alt: '', loading: 'lazy', draggable: 'false' }), !edit && (mine(e) || mine(p)) ? h('button.emo-x', { type: 'button', 'aria-label': '이 이모티콘 지우기', onclick: () => dropOne(e) }, ic('x', 12)) : null))) : null;
          if (moveIt) offs.push(sortable(grid, '.emo-it', save));
          return h('div.emo-pack', { 'data-id': p.id }, h('div.row.between', h('span.row', { style: { gap: '6px', alignItems: 'center', minWidth: 0 } }, edit && canPack && team.length > 1 ? h('button.grip.emo-grip', { type: 'button', 'aria-label': `${p.name} 프로젝트 옮기기 (위아래 화살표)`, title: '끌어서 옮기기' }, ic('menu', 18)) : null, h('b', p.name), h('span.faint.tiny', [p.by, `${p.items.length}개`].filter(Boolean).join(' · '))),
            edit ? null : h('span.row', { style: { gap: '6px' } }, addBtn, mine(p) ? h('button.btn.sm.icon.ghost', { type: 'button', 'aria-label': `${p.name} 프로젝트 지우기`, title: '프로젝트 지우기', onclick: () => dropPack(p) }, ic('trash', 14)) : null)),
            grid || (edit ? null : h('p.faint.tiny', { style: { margin: '8px 0 0' } }, '그림 넣기를 눌러 사진이나 그림을 골라요. 여러 장을 한 번에 넣을 수 있어요.')));
      }
      /* 놓은 순서대로 ord를 매김(팀 공용 기록이라 모두의 메신저에 같은 순서). 바뀐 것만 고침 */
      async function save(ids) {
        try { const all = new Map([...ps, ...ps.flatMap(p => p.items)].map(x => [x.id, x])); for (let i = 0; i < ids.length; i++) { const x = all.get(ids[i]); if (x && x.ord !== i) { await db.patch(ids[i], { ord: i }); x.ord = i; } } onChange && onChange(); }
        catch (err) { toast('순서를 저장하지 못했어요: ' + err.message); }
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
      async function dropOne(e) { try { await db.remove(e.id); (await import('./sync.js')).emoDel([e.url]); done(); } catch (err) { toast(err.message); } }
      async function dropPack(p) {
        if (!(await confirmBox(`"${p.name}" 프로젝트와 안의 이모티콘 ${p.items.length}개를 지울까요? 팀원 모두에게서 사라져요.`, '지우기'))) return;
        try { for (const e of p.items) await db.remove(e.id); await db.remove(p.id); (await import('./sync.js')).emoDel(p.items.map(e => e.url)); done(); } catch (err) { toast(err.message); }
      }
    }
  }, { wide: true, nofocus: true });
}

// 레퍼런스 아카이브: 링크만 붙이면 미리보기, 프로젝트 = 대분류 폴더, 색·느낌·올린 사람·종류로 필터
import { h, ic, clear, toast, head, modal, form, confirmBox, tile, seg, busy, rel, debounce, colorFor, facePic, pickFile, popMenu } from '../js/ui.js';
import * as db from '../js/db.js';
import * as brain from '../js/brain.js';
import * as LP from '../js/linkpreview.js';
import { go } from '../js/app.js';
import { nameCanon } from '../js/store.js';
import { canEdit, who as whoAmI } from '../js/admin.js';

const F = { folder: '', sub: '', kind: '', hues: new Set(), moods: new Set(), uses: new Set(), by: '', q: '', sort: 'new', open: null };
const SORTS = { new: ['최신순', (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')], old: ['오래된순', (a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')], name: ['이름순', (a, b) => (a.title || '').localeCompare(b.title || '', 'ko')], color: ['색상순', (a, b) => hueOf(a) - hueOf(b)], who: ['올린 사람순', (a, b) => (a.by || '').localeCompare(b.by || '', 'ko') || (b.createdAt || '').localeCompare(a.createdAt || '')] };
const hueOf = r => { const c = r.colors?.[0]; if (!c) return 999; const [R, G, B] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255); const mx = Math.max(R, G, B), mn = Math.min(R, G, B), d = mx - mn; if (d < .08) return 400 + (1 - mx) * 100; const hh = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4; return (hh * 60 + 360) % 360; };
const KIND = { video: ['영상', 'film'], image: ['이미지', 'image'], web: ['웹', 'globe'] };
const teamOf = async () => ((await db.get('team-main')) ? 'team-main' : '');
const meName = () => db.kvGet('name', '하진');
const blobUrls = new Map();
let canon = w => w;   // 올린 사람 이름을 명단 이름 하나로 ("민서"·"최민서"가 따로 나오지 않게)
const face = (name, cls = 'span.av') => facePic(name, h(cls, { style: { background: colorFor(name || '?') } }, (name || '?').slice(-2, -1) || (name || '?')[0]));

export default {
  async render(root, params) {
    const shownSrc = new Map();   /* 그리드에 보이는 순서대로: 크게 보기에서 넘겨 보려고 */
    if (params[0] === 'p' && params[1]) { F.folder = params[1]; F.sub = params[2] || ''; }
    const box = h('div');
    root.append(head('레퍼런스 아카이브', '링크만 붙이면 미리보기가 떠요. 색·느낌은 자동으로 골라 둬요.',
      h('button.btn.sm.member-only', { onclick: newFolder }, ic('plus', 14), '폴더'),
      h('button.btn.sm', { onclick: () => stockModal(), title: 'Unsplash·무료 이미지·미술관 자료를 한 번에 찾아 담기, 핀터레스트 등은 바로 열기' }, ic('search', 14), '레퍼런스 찾기'),
      h('button.btn.sm', { onclick: pasteLink, title: '다른 앱에서 복사한 링크를 바로 담아요' }, ic('copy', 14), '복사한 링크 담기'),
      h('button.btn.sm', { onclick: async () => { const f = await pickFile('image/*', true); const fs = [].concat(f || []).filter(Boolean); if (fs.length) addImages(fs); } }, ic('upload', 14), '이미지 올리기'),
      h('button.btn.sm.pri', { onclick: () => addLinks() }, ic('link', 14), '링크 추가')), box);
    // 어디서든 링크·이미지 붙여넣기
    const onPaste = async e => {
      if (!document.body.contains(box) || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
      const t = e.clipboardData?.getData('text') || '';
      const files = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); addImages(files, t && /https?:\/\//.test(t) ? t.trim() : ''); }
      else if (/https?:\/\//.test(t)) { e.preventDefault(); addLinks(t); }
    };
    document.addEventListener('paste', onPaste);
    await draw();
    if (params[0] === 'i' && params[1]) { const r = await db.get(params[1]); if (r && !r.deleted && r.col === 'refs') { let src = r.thumb || ''; if (r.imgKey) { const b = await db.getBlob(r.imgKey); if (b) src = URL.createObjectURL(b); } open(r, src); } else (await import('../js/share.js')).missing('레퍼런스'); }   /* 메신저 카드: #/archive/i/번호 */
    return () => document.removeEventListener('paste', onPaste);

    async function draw() {
      clear(box);
      const [all, projects, subs] = await Promise.all([db.list('refs'), db.list('projects'), db.list('reffolders')]);
      canon = await nameCanon();
      const people = [...new Set(all.map(r => r.by && canon(r.by)).filter(Boolean))];
      const inFolder = all.filter(r => (!F.folder || (F.folder === '_none' ? !r.project : r.project === F.folder)) && (!F.sub || r.sub === F.sub));
      const shown = inFolder.filter(r => (!F.kind || (r.kind || 'image') === F.kind) && (!F.by || canon(r.by || '') === F.by) && [...F.hues].every(x => (r.hues || []).includes(x)) && [...F.moods].every(x => (r.mood || []).includes(x)) && [...F.uses].every(x => (r.uses || []).includes(x)) && (!F.q || `${r.title} ${r.memo || ''} ${(r.tags || []).join(' ')} ${r.provider || ''}`.toLowerCase().includes(F.q.toLowerCase())));
      box.append(h('div.tiles', { style: { marginBottom: '14px' } }, tile('layers', all.length, '전체 레퍼런스'), tile('film', all.filter(r => r.kind === 'video').length, '영상'), tile('image', all.filter(r => (r.kind || 'image') === 'image').length, '이미지'), tile('users', people.length, '올린 사람')));
      const layout = h('div.arch');
      // 폴더 (대분류 = 프로젝트)
      const tree = h('nav.arch-tree', h('div.arch-tl', '폴더'));
      const fbtn = (label, folder, sub, n, color) => h('button.arch-f' + (F.folder === folder && F.sub === sub ? '.on' : '') + (sub ? '.sub' : ''), { onclick: () => { F.folder = folder; F.sub = sub; draw(); } }, color ? h('span.dot', { style: { background: color } }) : ic(sub ? 'file' : 'inbox', 14), h('span.grow', label), h('span.n', n));
      tree.append(fbtn('전체', '', '', all.length));
      for (const p of projects.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'))) {
        tree.append(fbtn(p.name, p.name, '', all.filter(r => r.project === p.name).length, p.color || colorFor(p.name)));
        if (F.folder === p.name) subs.filter(s => s.project === p.name).forEach(s => tree.append(fbtn(s.name, p.name, s.name, all.filter(r => r.project === p.name && r.sub === s.name).length)));
      }
      const none = all.filter(r => !r.project).length;
      if (none) tree.append(fbtn('분류 안 됨', '_none', '', none));
      // 필터
      const q = h('input.in', { placeholder: '제목·태그·사이트 찾기', value: F.q, oninput: debounce(e => { F.q = e.target.value; draw().then(() => { const i = box.querySelector('.arch-q input'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); }, 250) });
      const sw = h('div.swatches', LP.HUES.map(([n, c]) => h('button.sw' + (F.hues.has(n) ? '.on' : ''), { title: n, 'aria-label': n, style: { background: c }, onclick: () => { F.hues.has(n) ? F.hues.delete(n) : F.hues.add(n); draw(); } })));
      const moods = h('div.chips', LP.MOODS.filter(m => all.some(r => (r.mood || []).includes(m))).map(m => h('button.chip' + (F.moods.has(m) ? '.acc' : ''), { onclick: () => { F.moods.has(m) ? F.moods.delete(m) : F.moods.add(m); draw(); } }, m)));
      const who = h('div.chips', people.map(p => h('button.chip' + (F.by === p ? '.acc' : ''), { onclick: () => { F.by = F.by === p ? '' : p; draw(); } }, face(p), p)));
      const useList = LP.USES.map(u => u[0]).filter(u => all.some(r => (r.uses || []).includes(u)));
      const uses = h('div.chips', useList.map(m => h('button.chip' + (F.uses.has(m) ? '.acc' : ''), { onclick: () => { F.uses.has(m) ? F.uses.delete(m) : F.uses.add(m); draw(); } }, m)));
      const detailN = F.hues.size + F.moods.size + F.uses.size + (F.by ? 1 : 0);
      if (F.open == null) F.open = innerWidth > 900;
      const active = detailN + (F.kind ? 1 : 0) + (F.q ? 1 : 0);
      const filters = h('div.card.arch-filter',
        h('div.row', { style: { gap: '10px', flexWrap: 'wrap' } }, h('div.arch-q.grow', { style: { minWidth: '180px' } }, q), seg([['', '전체'], ['video', '영상'], ['image', '이미지'], ['web', '웹']], F.kind, v => { F.kind = v; draw(); }), active ? h('button.btn.sm.ghost', { onclick: () => { F.hues.clear(); F.moods.clear(); F.uses.clear(); F.by = ''; F.kind = ''; F.q = ''; draw(); } }, '필터 지우기') : null),
        h('div.row', { style: { gap: '8px', flexWrap: 'wrap' } },
          h('button.btn.sm' + (detailN ? '.pri' : ''), { 'aria-expanded': !!F.open, onclick: () => { F.open = !F.open; draw(); } }, ic(F.open ? 'up' : 'down', 14), `세부 필터${detailN ? ' ' + detailN : ''}`),
          h('select.in', { 'aria-label': '정렬', style: { width: 'auto', padding: '6px 10px' }, onchange: e => { F.sort = e.target.value; draw(); } }, Object.entries(SORTS).map(([k, v]) => h('option', { value: k, selected: F.sort === k }, v[0])))),
        F.open ? h('div.arch-detail', h('div.arch-frow', h('span.lbl', '색'), sw), all.some(r => r.mood?.length) ? h('div.arch-frow', h('span.lbl', '느낌'), moods) : null, useList.length ? h('div.arch-frow', h('span.lbl', '작업 분야'), uses) : null, people.length ? h('div.arch-frow', h('span.lbl', '올린 사람'), who) : null) : null);
      // 그리드
      const grid = h('div.masonry');
      if (!shown.length) grid.append(h('div.card', h('div.empty', all.length ? '조건에 맞는 레퍼런스가 없어요' : '링크를 붙여넣기(Ctrl+V) 하거나 “링크 추가”를 눌러 보세요. 유튜브·비메오·핀터레스트·비핸스·인스타·이미지 주소 다 돼요.')));
      for (const r of shown.sort((SORTS[F.sort] || SORTS.new)[1])) grid.append(await cardOf(r));
      const dz = h('div.drop.arch-drop', { onclick: () => addLinks() }, ic('link', 16), ' 링크·이미지 붙여넣기(Ctrl+V) · 끌어놓기 · 눌러서 링크 추가');
      dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
      dz.ondrop = async e => { e.preventDefault(); dz.classList.remove('over'); const t = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text'); const fs = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/')); if (fs.length) return addImages(fs, t && /^https?:/.test(t) ? t : ''); if (t) return addLinks(t); };
      layout.append(tree, h('div.arch-main', filters, dz, h('div.faint.tiny', { style: { margin: '2px 2px 8px' } }, `${shown.length}개${F.folder ? ' · ' + (F.folder === '_none' ? '분류 안 됨' : F.folder) + (F.sub ? ' › ' + F.sub : '') : ''}`), grid));
      box.append(layout);
    }

    async function cardOf(r) {
      let src = r.thumb || '';
      if (r.imgKey) { if (!blobUrls.has(r.imgKey)) { const b = await db.getBlob(r.imgKey); if (b) blobUrls.set(r.imgKey, URL.createObjectURL(b)); } src = blobUrls.get(r.imgKey) || ''; }
      const k = KIND[r.kind || 'image'];
      shownSrc.set(r.id, { r, src });
      const go = () => r.kind === 'video' && (r.embed || r.url) ? import('../js/viewer.js').then(V => V.video(r, { more: () => open(r, src) }) || open(r, src)) : open(r, src);   /* 영상은 바로 재생(유튜브 팝업) */
      const el = h('div.ref', { tabindex: 0, onclick: go, onkeydown: e => e.key === 'Enter' && go() },
        h('div.ref-img', src ? h('img', { src, loading: 'lazy', alt: r.title || '', referrerpolicy: 'no-referrer', onerror: e => { e.target.replaceWith(h('div.ref-ph', ic(k[1], 28))); } }) : h('div.ref-ph', ic(k[1], 28)),
          r.kind === 'video' ? h('span.ref-play', ic('play', 16)) : null,
          h('div.ref-hover', face(r.by ? canon(r.by) : '?'), h('div', h('b', r.by ? canon(r.by) : '알 수 없음'), h('div', `${rel(db.dayOf(r.createdAt || ''))} 올림`)))),
        h('div.ref-b', h('div.ref-t', r.title || r.url), h('div.row.between', { style: { gap: '6px' } }, h('span.faint.tiny', { style: { display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 } }, ic(k[1], 12), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, r.provider || k[0])),
          r.colors?.length ? h('div.pal', r.colors.slice(0, 5).map(c => h('i', { style: { background: c }, title: c }))) : null)));
      return el;
    }

    async function open(r, src) {
      const mine = await canEdit(r);   // 남이 올린 팀 자료는 올린 사람과 관리자만 고침: 눌러도 거절만 뜨는 단추는 안 보여 줌
      modal(r.title || '레퍼런스', close => {
        const okEmbed = /^https:\/\//i.test(r.embed || '');
        const media = okEmbed && r.kind === 'video' ? (/\.(mp4|webm|mov)/i.test(r.embed) ? h('video', { src: r.embed, controls: true, style: { width: '100%', borderRadius: '12px' } }) : h('div.ratio', h('iframe', { src: r.embed, allow: 'autoplay; encrypted-media; picture-in-picture', allowfullscreen: true, loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin' })))
          : src ? h('img', { src, referrerpolicy: 'no-referrer', alt: r.title || '', title: '크게 보기', style: { width: '100%', borderRadius: '12px', display: 'block', maxHeight: '60vh', objectFit: 'contain', background: 'var(--bg2)', cursor: 'zoom-in' },
            onclick: async () => { const gal = [...shownSrc.values()].filter(x => x.src && x.r.kind !== 'video' && !x.r.deleted); const i = Math.max(0, gal.findIndex(x => x.r.id === r.id)); const V = await import('../js/viewer.js'); V.images((i >= 0 && gal.length ? gal : [{ r, src }]).map(x => ({ src: x.src, w: x.r.w, h: x.r.h, alt: x.r.title || '' })), gal.length ? i : 0); } }) : null;
        return h('div',
          media,
          h('div.row', { style: { margin: '12px 0 6px', gap: '8px', flexWrap: 'wrap' } },
            r.colors?.length ? h('div.pal.lg', r.colors.map(c => h('button', { title: c + ' 복사', style: { background: c }, onclick: async () => { try { await navigator.clipboard.writeText(c); } catch { toast('복사 권한이 없어요. 색 값: ' + c); return; } toast(c + ' 복사했어요'); } }))) : null,
            ...(r.mood || []).map(m => h('span.chip', m)), ...(r.hues || []).map(x => h('span.chip', x))),
          h('p.faint.small', [r.by && `${canon(r.by)} 올림`, r.provider, r.project && `폴더 ${r.project}${r.sub ? ' › ' + r.sub : ''}`].filter(Boolean).join(' · ')),
          r.credit ? h('p.faint.tiny', '사진: ', /^https:\/\//.test(r.creditUrl || '') ? h('a', { href: r.creditUrl, target: '_blank', rel: 'noopener' }, r.credit) : r.credit) : null,
          r.memo ? h('p.small', r.memo) : null,
          mine ? null : h('p.faint.tiny', `고치기·지우기는 올린 사람(${canon(r.by || '')})과 관리자만 할 수 있어요.`),
          h('div.modal-f',
            h('button.btn.ghost', { type: 'button', 'aria-label': '메신저로 공유', title: '메신저로 공유', onclick: async () => (await import('../js/share.js')).open('ref', r) }, ic('send', 14)),
            !mine ? null : h('button.btn.ghost.danger', { 'aria-label': '이 레퍼런스 지우기', onclick: async () => { if (await confirmBox('이 레퍼런스를 지울까요?', '지우기')) { await db.remove(r.id); close(); draw(); } } }, ic('trash', 14)),
            mine && src && !r.colors?.length ? h('button.btn', { onclick: async e => { const btn = e.currentTarget; busy(btn, true, '분석 중'); try { await db.patch(r.id, await LP.analyzeColors(src)); toast('색을 분석했어요'); close(); draw(); } catch { toast('이 이미지는 색을 못 읽었어요'); busy(btn, false); } } }, '색 분석') : null,
            r.url && r.kind === 'web' ? h('button.btn', { onclick: () => { close(); pickImages([r.url], { project: r.project, sub: r.sub, memo: '' }); } }, ic('image', 14), '페이지 이미지 고르기') : null,
            mine ? h('button.btn', { onclick: () => { close(); edit(r); } }, ic('edit', 14), '고치기') : null,
            /^https?:\/\//i.test(r.url || '') ? h('a.btn.pri', { href: r.url, target: '_blank', rel: 'noopener' }, '원본 열기') : null));
      }, { wide: true });
    }

    async function folderFields(cur = {}) {
      const projects = (await db.list('projects')).map(p => p.name).filter(Boolean);
      const subs = await db.list('reffolders'); const g = await whoAmI();
      return [{ k: 'project', label: '폴더 (프로젝트)', type: 'select', options: [...(g.guest && projects.length ? [] : [['', '분류 안 됨']]), ...projects.map(p => [p, p])] },
        { k: 'sub', label: '하위 폴더', type: 'select', options: [['', '없음'], ...subs.filter(s => !cur.project || s.project === cur.project).map(s => [s.name, `${s.project} › ${s.name}`])] }];
    }
    async function edit(r) {
      const ff = await folderFields(r);
      modal('레퍼런스 고치기', close => form([{ k: 'title', label: '제목', full: true }, ...ff, { k: 'tagsS', label: '태그 (쉼표로)', full: true }, { k: 'usesS', label: '작업 분야 (쉼표로: 캐릭터, 배경, UI, 모션…)', full: true }, { k: 'moodS', label: '느낌 (쉼표로)', full: true }, { k: 'memo', label: '메모', type: 'textarea', rows: 3 }],
        { ...r, tagsS: (r.tags || []).join(', '), usesS: (r.uses || []).join(', '), moodS: (r.mood || []).join(', ') }, async v => {
          const { tagsS, moodS, usesS, ...rest } = v; const sp = s => s.split(/[,，]/).map(x => x.trim()).filter(Boolean);
          await db.put('refs', { ...r, ...rest, tags: sp(tagsS), mood: sp(moodS), uses: sp(usesS) }); close(); draw();
        }));
    }

    // 새로 담을 때 기본 폴더: 보던 폴더, 단기 작업자는 맡은 프로젝트
    async function defFolder() { if (F.folder && F.folder !== '_none') return F.folder; const g = await whoAmI(); if (!g.guest) return ''; const ps = (await db.list('projects')).map(p => p.name); return g.projects.find(x => ps.includes(x)) || ps[0] || ''; }
    /* 레퍼런스 찾기. 12/06 06:32 하진 "사이트 정보들이 바로 모여서 볼 수 있게, 담기 바로바로, 지금은 이미지가 하나도 안 뜸":
       열자마자 주제 칩 첫째로 바로 피드, 무료 공개 API(js/refsearch.js) + Unsplash·Pexels(서버 키)를 한 격자에 섞음, 내리면 계속.
       그림마다 [담기] 한 번이면 바로 레퍼런스에(사진 주소·작가·원본 링크·라이선스 같이). 누르면 크게 보기. 담을 곳은 위 한 줄에서 고름 */
    async function stockModal() {
      const SA = await import('../js/somerapi.js'), RS = await import('../js/refsearch.js'); const inf = await SA.info(true).catch(() => ({}));
      const SRC = [...RS.FREE.map(x => x[0]), inf.unsplash && 'unsplash', inf.pexels && 'pexels'].filter(Boolean);
      const NM = { ...RS.NAME, pexels: 'Pexels' };
      const recent = [...new Set((await db.list('refs')).sort((x, y) => (y.createdAt || '').localeCompare(x.createdAt || '')).flatMap(r => r.tags || []).filter(t => t && t.length >= 2 && t.length <= 12))].slice(0, 4);
      const TOPICS = [...recent, ...['포스터', '타이포그래피', '일러스트', '캐릭터 디자인', '패키지 디자인', 'UI 디자인', '사진 무드', '애니메이션 아트'].filter(t => !recent.includes(t))].slice(0, 10);
      let q = TOPICS[0] || '포스터', only = '', items = [], pages = {}, ended = new Set(), busyNow = false, folder = await defFolder(), gen = 0;
      const saved = new Set((await db.list('refs')).map(r => r.url));
      const input = h('input', { type: 'search', placeholder: '찾을 말 (예: 겨울 카페, neon street)', 'aria-label': '찾을 말', enterkeyhint: 'search' });
      const grid = h('div.stk-grid.stk-feed'), foot = h('div.stk-foot'), topicEl = h('div.chips.stk-topics'), srcEl = h('div.chips.stk-srcs'), whereBtn = h('button.btn.sm.ghost.stk-where', { type: 'button' });
      const paintWhere = () => whereBtn.replaceChildren(ic('folder', 14), h('span', '담을 곳: ' + (folder || '분류 안 됨')), ic('down', 12));
      whereBtn.onclick = async () => { const ps = (await db.list('projects')).map(p => p.name).filter(Boolean); popMenu(whereBtn, { title: '담을 곳', items: [{ label: '분류 안 됨', on: !folder, fn: () => { folder = ''; paintWhere(); } }, ...ps.map(n => ({ label: n, icon: 'folder', on: folder === n, fn: () => { folder = n; paintWhere(); } }))] }); };
      const paintTopics = () => topicEl.replaceChildren(...TOPICS.map(t => h('button.chip' + (t === q && !input.value.trim() ? '.acc' : ''), { type: 'button', onclick: () => { input.value = ''; q = t; paintTopics(); run(true); } }, t)));
      const paintSrc = () => srcEl.replaceChildren(h('span.faint.tiny', '보기'), ...[['', '전체'], ...SRC.map(x => [x, NM[x] || x])].map(([v, l]) => h('button.chip.sm' + (only === v ? '.acc' : ''), { type: 'button', 'aria-pressed': String(only === v), onclick: () => { only = v; paintSrc(); run(true); } }, l)));
      async function keep(x, btn) {
        if (saved.has(x.page)) return toast('이미 담아 둔 거예요');
        btn && busy(btn, true, '');
        try {
          if (x.src === 'unsplash') SA.track(x.id.replace(/^us/, '')); const pv = NM[x.src] || x.src;
          const item = await db.put('refs', { kind: 'image', title: (x.alt || '사진').slice(0, 80), thumb: x.full || x.thumb, url: x.page, provider: pv, credit: `${x.by} · ${pv}`, creditUrl: x.byUrl, license: x.license || '', project: folder || '', sub: '', by: await meName(), team: await teamOf(), tags: brain.keywords(`${q} ${x.alt || ''}`, 4) });
          LP.analyzeColors(x.thumb).then(c => db.patch(item.id, c)).catch(() => { });
          saved.add(x.page); toast(`담았어요${folder ? ` · ${folder}` : ''}`, { label: '되돌리기', fn: async () => { await db.remove(item.id); saved.delete(x.page); paint(); draw(); } }); draw();
        } catch (e) { toast(e.message || '담지 못했어요'); }
        btn && busy(btn, false); paint();
      }
      const tile = (x, i) => { const on = saved.has(x.page);
        return h('div.stk-it' + (on ? '.on' : ''), { role: 'button', tabindex: 0, 'aria-label': `${x.alt || '사진'} · ${x.by} · 크게 보기`, onclick: () => zoom(i), onkeydown: e => { if (e.key === 'Enter') zoom(i); } },
          h('img', { src: x.thumb, alt: x.alt || '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: e => e.target.closest('.stk-it')?.remove() }),
          h('span.stk-by', `${x.by} · ${NM[x.src] || ''}`),
          h('button.stk-keep' + (on ? '.on' : ''), { type: 'button', 'aria-label': on ? '담았어요' : '레퍼런스에 담기', onclick: e => { e.stopPropagation(); keep(x, e.currentTarget); } }, ic(on ? 'check' : 'plus', 14), on ? '담음' : '담기')); };
      const paint = () => grid.replaceChildren(...items.map(tile), ...(srcs().some(s => !ended.has(s)) ? [sentinel] : []));   /* 맨 끝 칸이 보이면 더 모음 */
      const zoom = async i => (await import('../js/viewer.js')).images(items.map(y => ({ src: y.full, w: y.w, h: y.h, alt: y.alt })), i);
      const srcs = () => only ? [only] : SRC;
      const one = (s, page) => RS.FREE.some(f => f[0] === s) ? RS.search(s, q, page) : SA.ref(q, s, page, 'photo');
      /* 여러 곳을 한 번에 부르고 번갈아 섞음(한 곳이 늦거나 막혀도 나머지는 보임) */
      async function run(fresh) {
        if (busyNow && !fresh) return; const my = ++gen; busyNow = true;
        if (fresh) { items = []; pages = {}; ended = new Set(); grid.replaceChildren(h('div.pdf-wait', h('span.spin'), h('span.faint.small', `'${q}' 모으는 중`))); }
        const want = srcs().filter(s => !ended.has(s));
        const res = await Promise.all(want.map(s => { pages[s] = (pages[s] || 0) + 1; return one(s, pages[s]).then(r => { if (!r.more) ended.add(s); return (r.items || []).filter(x => x.kind !== 'video'); }).catch(() => { ended.add(s); return []; }); }));
        if (my !== gen) return;
        const seen = new Set(items.map(x => x.thumb)), mix = [];
        for (let k = 0; res.some(r => r[k]); k++) for (const r of res) if (r[k] && !seen.has(r[k].thumb)) { seen.add(r[k].thumb); mix.push(r[k]); }
        items = items.concat(mix); busyNow = false;
        if (!items.length) grid.replaceChildren(h('p.faint.small', `'${q}'로 찾은 게 없어요. 다른 말이나 주제를 눌러 보세요.`)); else paint();
      }
      const sentinel = h('div.stk-more', h('span.spin'));
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !busyNow && items.length) run(false); }, { root: grid, rootMargin: '300px' }); io.observe(sentinel);
      input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const v = input.value.trim(); if (!v) return; q = v; paintTopics(); run(true); } });
      const jump = h('div.stk-jump', h('span.faint.tiny', '앱 안에 못 띄우는 곳은 같은 말로 바로 열기'), h('div.chips', RS.JUMPS.map(([n, fn]) => h('a.chip.sm', { href: '#', target: '_blank', rel: 'noopener', onclick: e => { e.currentTarget.href = fn(input.value.trim() || q); } }, n, ic('right', 12)))),
        h('span.faint.tiny', '거기서 마음에 드는 게 있으면 링크를 복사해 오고, 레퍼런스 화면의 [복사한 링크 담기]를 눌러요.'));
      modal('레퍼런스 찾기', () => {
        paintTopics(); paintSrc(); paintWhere(); run(true);
        return h('div.stk', h('div.quick', ic('search'), input, h('button.btn.icon.ghost', { type: 'button', 'aria-label': '찾기', onclick: () => { const v = input.value.trim(); if (v) { q = v; paintTopics(); run(true); } } }, ic('send'))),
          topicEl, h('div.row.between.stk-bar', srcEl, whereBtn), grid,
          h('p.faint.tiny.stk-note', '작가 이름과 원본 링크가 같이 담겨요. 쓰기 전에 라이선스를 확인해 주세요.'), jump);
      }, { wide: true, onClose: () => { io.disconnect(); gen++; } });
    }
    /* 아이폰 웹앱은 공유 메뉴에 못 들어가서: 다른 앱에서 링크 복사 → 여기서 한 번 누르면 붙여서 담기 창 */
    async function pasteLink() {
      let t = ''; try { t = await navigator.clipboard.readText(); } catch { }
      if (!/https?:\/\/|www\./.test(t || '')) { toast(t ? '복사한 내용에 링크가 없어요' : '링크를 붙여 넣어 주세요'); return addLinks(''); }
      addLinks(t);
    }
    async function addLinks(text = '') {
      const ta = h('textarea.in', { rows: 4, placeholder: '링크를 한 줄에 하나씩 (여러 개 한 번에 돼요)' });
      ta.value = text;
      const def = await defFolder(); const ff = await folderFields({ project: def });
      modal('링크로 레퍼런스 추가', close => {
        const f = form([...ff, { k: 'memo', label: '메모 (선택)', full: true }], { project: def, sub: F.sub }, async v => {
          const urls = [...new Set((ta.value.match(/https?:\/\/[^\s<>"']+|(?:www\.)[^\s<>"']+/g) || []))];
          if (!urls.length) { toast('링크를 찾지 못했어요'); return; }
          // 기다리지 않게 대기열로 넘기고 창은 바로 닫음
          const by = await meName(), team = await teamOf(); const Q = await import('../js/queue.js');
          for (const u of urls) Q.add('레퍼런스 불러오기', u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40), async () => {
            if ((await db.list('refs')).find(x => x.url === u)) return;
            let p; try { p = await LP.preview(u); } catch { p = { url: u, title: u, kind: 'web' }; }
            const item = await db.put('refs', { ...p, project: v.project, sub: v.sub, memo: v.memo, by, team, tags: brain.keywords(`${p.title} ${p.desc || ''} ${v.memo || ''}`, 4), uses: LP.usesOf(`${p.title} ${p.desc || ''} ${v.memo || ''}`) });
            if (p.thumb) LP.analyzeColors(p.thumb).then(c => db.patch(item.id, c)).then(() => draw()).catch(() => { });
            import('../js/ai.js').then(AI => AI.tags(`${p.title || ''}\n${p.desc || ''}\n${v.memo || ''}\n${u}`)).then(t => t && db.patch(item.id, { tags: t })).then(() => draw()).catch(() => { });
          }, () => draw());
          toast(`${urls.length}개를 대기열에 넣었어요. 불러오는 동안 다른 걸 해도 돼요`); close();
          await db.kvSet('refs:pageimgs', pg.checked);
          const pages = urls.filter(u => !LP.ytId(u) && !/\.(png|jpe?g|gif|webp|avif|mp4|mov|webm)(\?|$)/i.test(u));
          if (pg.checked && pages.length) pickImages(pages, v);
        }, { submitLabel: '담기' });
        const pg = h('input', { type: 'checkbox' }); db.kvGet('refs:pageimgs', true).then(x => (pg.checked = x));
        f.insertBefore(h('label.row.small', { style: { gap: '8px', cursor: 'pointer', minHeight: '32px' } }, pg, h('span', '페이지 본문 이미지도 펼쳐서 골라 담기', h('span.faint', ' (메뉴·광고·아이콘은 알아서 빼요)'))), f.lastChild);
        f.prepend(ta);
        setTimeout(() => ta.focus(), 50);
        return f;
      });
    }
    // 링크 속 본문 이미지를 촤르륵 펼쳐서, 뺄 것만 눌러 빼고 담기. 작은 그림·깨진 그림은 자동으로 빠짐
    async function pickImages(pages, v) {
      const AI = await import('../js/ai.js'); const st = { items: [], off: new Set() };
      modal('담을 이미지 고르기', close => {
        const grid = h('div.pk-grid'), info = h('span.small.muted', '페이지를 읽는 중…'), go2 = h('button.btn.pri', { disabled: true }, '담기');
        const alive = () => st.items.filter(x => !x.dead), chosen = () => alive().filter(x => !st.off.has(x.src));
        const paint = () => { const n = chosen().length; go2.disabled = !n; go2.textContent = n ? `${n}장 담기` : '담기'; if (st.done) info.textContent = alive().length ? `${alive().length}장 찾음 · 뺄 건 눌러서 빼요` : '본문에서 담을 만한 이미지를 찾지 못했어요'; };
        const add = (src, page, title, i) => { const it = { src, page, title }; st.items.push(it);
          const img = h('img', { src, alt: '', referrerpolicy: 'no-referrer', loading: 'eager', decoding: 'async' });
          const b = h('button.pk', { type: 'button', style: { '--i': Math.min(i, 30) }, 'aria-pressed': 'true', 'aria-label': '이미지 ' + (i + 1), onclick: () => { st.off.has(src) ? st.off.delete(src) : st.off.add(src); b.setAttribute('aria-pressed', String(!st.off.has(src))); paint(); } }, img, h('span.pk-c', ic('check', 12)));
          const drop = () => { it.dead = true; b.remove(); paint(); };
          img.onerror = drop; img.onload = () => { if (img.naturalWidth < 240 || img.naturalHeight < 160 || img.naturalWidth / img.naturalHeight > 5 || img.naturalHeight / img.naturalWidth > 5) drop(); else { it.w = img.naturalWidth; b.classList.add('in'); } };
          grid.append(b); };
        (async () => { let n = 0, fail = 0;
          for (const u of pages) { try { const p = await AI.readPage(u); for (const src of p.images.slice(0, 60)) if (!st.items.some(x => x.src === src)) add(src, u, p.title, n++); } catch { fail++; } paint(); }
          st.done = true; if (!n) { close(); toast(fail ? '페이지 이미지는 읽지 못했어요. 링크만 담았어요' : '본문에서 담을 만한 이미지를 찾지 못했어요. 링크만 담았어요'); } else paint(); })();
        go2.onclick = async () => { const list = chosen(); const by = await meName(), team = await teamOf(); const Q = await import('../js/queue.js'); const have = new Set((await db.list('refs')).map(x => x.thumb));
          list.filter(x => !have.has(x.src)).forEach((x, i) => Q.add('이미지 담기', `${x.title || hostOf(x.page)} ${i + 1}`, async () => { const item = await db.put('refs', { kind: 'image', title: `${x.title || hostOf(x.page)} ${i + 1}`.slice(0, 80), thumb: x.src, url: x.page, provider: hostOf(x.page), project: v.project || '', sub: v.sub || '', memo: v.memo || '', by, team, fromPage: true }); LP.analyzeColors(x.src).then(c => db.patch(item.id, c)).then(() => draw()).catch(() => { }); }, () => draw()));
          close(); toast(`${list.length}장을 대기열에 넣었어요`); };
        return h('div', h('div.row.between', { style: { marginBottom: '10px', gap: '8px', flexWrap: 'wrap' } }, info, h('div.row', { style: { gap: '6px' } },
          h('button.btn.sm.ghost', { type: 'button', onclick: () => { st.off.clear(); grid.querySelectorAll('.pk').forEach(b => b.setAttribute('aria-pressed', 'true')); paint(); } }, '전부 고르기'),
          h('button.btn.sm.ghost', { type: 'button', onclick: () => { alive().forEach(x => st.off.add(x.src)); grid.querySelectorAll('.pk').forEach(b => b.setAttribute('aria-pressed', 'false')); paint(); } }, '전부 빼기'))),
          grid, h('div.modal-f', h('button.btn.ghost', { onclick: close }, '안 담기'), go2));
      }, { wide: true });
    }
    // 이미지 (붙여넣기·올리기·끌어놓기): 링크는 선택, 팀 저장소에 webp로 줄여 올림 (로그인 안 했으면 이 기기에만)
    async function addImages(files, link = '') {
      const def = await defFolder(); const ff = await folderFields({ project: def });
      const urls = files.map(f => URL.createObjectURL(f));
      modal(files.length > 1 ? `이미지 ${files.length}장 담기` : '이미지 담기', close => {
        const f = form([{ k: 'title', label: '제목 (비우면 파일 이름)', full: true, req: false }, { k: 'url', label: '원본 링크 (선택)', type: 'url', full: true, default: link }, ...ff, { k: 'memo', label: '메모 (선택)', full: true }],
          { project: def, sub: F.sub, url: link }, async v => {
            const by = await meName(), team = await teamOf();
            const sync = await import('../js/sync.js'); const Q = await import('../js/queue.js');
            close(); toast(`${files.length}장을 대기열에 넣었어요. 올리는 동안 다른 걸 해도 돼요`);
            for (const [i, file] of files.entries()) Q.add('이미지 올리기', file.name || `이미지 ${i + 1}`, async () => {
              const small = await shrink(file);
              const pub = await sync.uploadImage(small).catch(() => null);
              const base = { kind: 'image', title: (files.length > 1 && v.title ? `${v.title} ${i + 1}` : v.title) || (file.name && !/^image\.\w+$/.test(file.name) ? file.name.replace(/\.\w+$/, '') : '붙여넣은 이미지'), url: v.url || '', project: v.project, sub: v.sub, memo: v.memo, by, provider: v.url ? hostOf(v.url) : pub ? '팀 저장소' : '이 기기에만' };
              let item;
              if (pub) { item = await db.put('refs', { ...base, thumb: pub, team }); }
              else { const key = await db.putBlob(small); blobUrls.set(key, URL.createObjectURL(small)); item = await db.put('refs', { ...base, imgKey: key, team: '' }); }
              LP.analyzeColors(urls[i]).then(c => db.patch(item.id, c)).then(() => draw()).catch(() => { });
            }, () => draw());
          }, { submitLabel: '담기' });
        f.prepend(h('div', { style: { display: 'flex', gap: '8px', overflowX: 'auto', marginBottom: '10px' } }, urls.map(u => h('img', { src: u, style: { height: '120px', borderRadius: '10px', flex: 'none' } }))));
        return f;
      });
    }
    async function newFolder() {
      const projects = (await db.list('projects')).map(p => p.name).filter(Boolean);
      modal('새 폴더', close => form([{ k: 'kind', label: '종류', type: 'select', options: [['project', '대분류 (새 프로젝트)'], ['sub', '하위 폴더']], default: F.folder && F.folder !== '_none' ? 'sub' : 'project' }, { k: 'project', label: '어느 프로젝트 안에 (하위 폴더일 때)', type: 'select', options: projects.map(p => [p, p]), default: F.folder }, { k: 'name', label: '이름', full: true }], {}, async v => {
        if (!v.name?.trim()) { toast('이름을 적어 주세요'); return; }
        const team = await teamOf();
        try {
          if (v.kind === 'project') { const nm = v.name.trim();
            if (!projects.includes(nm)) { if (team && !(await (await import('../js/sync.js')).projectNameFree(nm))) { toast(`“${nm}”은 다른 프로젝트가 쓰고 있는 이름이에요. 다른 이름으로 지어 주세요.`); return; } await db.put('projects', { name: nm, status: '진행', color: colorFor(nm), team }); }
            F.folder = nm; F.sub = ''; }
          else { if (!v.project) { toast('프로젝트를 골라 주세요'); return; } await db.put('reffolders', { project: v.project, name: v.name.trim(), team }); F.folder = v.project; F.sub = v.name.trim(); }
        } catch (e) { toast(e.message || '만들지 못했어요'); return; }
        close(); draw();
      }, { submitLabel: '만들기' }));
    }
  },
};

const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// 긴 변 1600px, webp로 줄이기 (용량 1/5 정도)
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (file.type === 'image/gif' && file.size < 2.5e6) return file;
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/webp', 0.82));
    return b && b.size < file.size ? b : file;
  } catch { return file; }
}

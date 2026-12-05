import { h, ic, clear, toast, head, seg, modal, form, fmtDate, colorFor, confirmBox, debounce, popMenu } from '../js/ui.js';
import * as db from '../js/db.js';
import * as store from '../js/store.js';
import { go } from '../js/app.js';
import * as PF from '../js/projform.js';

/* 아이디어 보드 (12/05 하진): 기본은 팀 모두가 봄, 쓸 때·고칠 때 "나만 보기"(서버에도 내 칸에만 있어 관리자도 못 봄).
   폴더(pfolders, 팀 누구나 만들고 고침)로 나누고 옮김, 적은 사람 자동 표시, 하트 = 관심(plikes) → 관심 탭에 모아 봄. 프로젝트 없이도 씀. */
let tab = 'all', folderF = '';
const LK = (ref, name) => 'plk-' + ref + '-' + [...String(name || '')].reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7).toString(36);
const plain = t => String(t || '').replace(/^>.*$/gm, '').replace(/[#>*_`\-]+/g, ' ').replace(/\s+/g, ' ').trim();
const teamOn = async () => !!(await db.get('team-main'));
async function me() { return (await import('../js/admin.js')).who(); }
async function likesMap() { const m = new Map(); for (const l of await db.list('plikes')) { if (!l.ref) continue; if (!m.has(l.ref)) m.set(l.ref, []); m.get(l.ref).push(l.by || ''); } return m; }
export async function toggleLike(n) {
  const { name } = await me(); const id = LK(n.id, name); const cur = await db.get(id);
  if (cur && !cur.deleted) { await db.remove(id); return false; }
  await db.put('plikes', { id, ref: n.id, by: name, team: n.team && (await teamOn()) ? 'team-main' : '', deleted: false });
  return true;
}
/* 댓글 (12/06 하진 "아이디어보드에 댓글 기능"): pcomments { ref 글 id, by, body, at, team 글과 같게(나만 보기 글엔 나만) }.
   내가 쓴 댓글만 고치기·지우기. 내 글에 달리거나 @이름으로 불리면 앱 안 알림(app.js → freshComment). */
const ago = t => { const m = (Date.now() - new Date(t)) / 6e4; if (m < 1) return '방금'; if (m < 60) return `${m | 0}분 전`; if (m < 1440) return `${m / 60 | 0}시간 전`; const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
async function cmtsOf(ref) { return (await db.list('pcomments')).filter(c => c.ref === ref).sort((a, b) => String(a.at).localeCompare(String(b.at))); }
async function cmtCount() { const m = new Map(); for (const c of await db.list('pcomments')) if (c.ref) m.set(c.ref, (m.get(c.ref) || 0) + 1); return m; }
const rich = t => String(t).split(/(@[가-힣A-Za-z0-9_]+)/).map((x, i) => i % 2 ? h('b.pb-at', x) : x);
const sameName = (a, b) => !!a && !!b && (a === b || a.endsWith(b) || b.endsWith(a));   /* '하진'과 '김하진'은 같은 사람 */
const calls = (t, name) => (String(t).match(/@[가-힣A-Za-z0-9_]+/g) || []).some(x => sameName(x.slice(1), name));
const BOOT = new Date(performance.timeOrigin || Date.now()).toISOString();   /* 앱을 연 때 */
export async function freshComment() {
  const { name } = await me(); if (!name) return null;
  const seen = await db.kvGet('pcmt:seen', '') || BOOT, cs = (await db.list('pcomments')).filter(c => c.at && !sameName(c.by, name)).sort((a, b) => a.at.localeCompare(b.at));   /* 처음 쓰는 기기는 앱을 연 뒤 달린 것부터 */
  const fresh = cs.filter(c => c.at > seen); if (!fresh.length) return null; await db.kvSet('pcmt:seen', fresh[fresh.length - 1].at);
  for (const c of fresh.reverse()) { const n = await db.get(c.ref); if (!n || n.deleted) continue; const mention = calls(c.body, name); if (mention || sameName(n.by, name)) return { ref: c.ref, by: c.by, body: c.body, title: n.title || '(제목 없음)', mention }; }
  return null;
}
function comments(id, my) {
  const listEl = h('div.pb-clist'), cnt = h('small');
  const cin = h('input.in', { placeholder: '댓글 달기 (@이름으로 부를 수 있어요)', 'aria-label': '댓글', maxlength: 500, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } } });
  async function send() {
    const v = cin.value.trim(); if (!v) return; cin.value = '';
    const n = await db.get(id); if (!n || n.deleted) { toast('지워진 글이에요'); return; }
    try { await db.put('pcomments', { ref: id, by: my.name, body: v, at: new Date().toISOString(), team: n.team || '', deleted: false }); } catch (e) { cin.value = v; toast(e.message); return; }
    await paint(); listEl.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }
  async function paint() {
    const cs = await cmtsOf(id); cnt.textContent = cs.length || '';
    clear(listEl).append(...(cs.length ? cs.map(c => row(c)) : [h('div.faint.small.pb-cnone', '아직 댓글이 없어요')]));
  }
  function row(c) {
    const mine = c.by === my.name || (my.was || []).includes(c.by);
    const p = h('p.pb-ct', ...rich(c.body));
    const edit = () => { const e = h('input.in', { value: c.body, 'aria-label': '댓글 고치기', maxlength: 500, onkeydown: async ev => { if (ev.key === 'Escape') return paint(); if (ev.key !== 'Enter' || ev.isComposing) return; const v = e.value.trim(); if (!v) return; try { await db.patch(c.id, { body: v, edited: true }); } catch (er) { toast(er.message); } paint(); }, onblur: () => setTimeout(() => { if (e.isConnected) paint(); }, 200) }); p.replaceWith(e); e.focus(); };
    const del = async () => { try { await db.remove(c.id); } catch (e) { toast(e.message); return; } toast('댓글을 지웠어요', { label: '되돌리기', fn: async () => { await db.patch(c.id, { deleted: false }); paint(); } }); paint(); };
    return h('div.pb-c', h('span.pb-cav', { style: { background: colorFor(c.by || '') } }, [...String(c.by || '?')][0]),
      h('div.grow', h('div.pb-cm', h('b', c.by || '알 수 없음'), h('span.faint.tiny', ago(c.at) + (c.edited ? ' · 고침' : ''))), p),
      mine ? h('div.pb-cact', h('button.btn.icon.ghost', { type: 'button', 'aria-label': '댓글 고치기', onclick: edit }, ic('edit', 14)), h('button.btn.icon.ghost', { type: 'button', 'aria-label': '댓글 지우기', onclick: del }, ic('trash', 14))) : null);
  }
  const box = h('div.card.pb-cmts', h('h4.pb-ch', ic('msg', 16), '댓글', cnt), listEl, h('div.pb-cin', cin, h('button.btn.sm.pri', { type: 'button', onclick: send }, '등록')));
  paint();
  return { box, paint };
}
const isPost = n => n && !n.deleted && (n.type === 'doc' || n.type === 'memo' || n.type === 'idea' || !n.type);
async function folderOpts() { return (await db.list('pfolders')).filter(f => f.name).sort((a, b) => a.name.localeCompare(b.name, 'ko')); }
async function newFolder() {
  return new Promise(res => modal('새 폴더', close => form([{ k: 'name', label: '폴더 이름' }], {}, async v => { const f = await db.put('pfolders', { name: v.name.trim().slice(0, 30), team: (await teamOn()) ? 'team-main' : '' }); res(f); close(); }), { onClose: () => res(null) }));
}
/* 새 글: 제목·내용·폴더·누가 보나요. 기본은 팀 모두 */
export async function newPost({ folder = '', onDone } = {}) {
  const fs = await folderOpts(), team = await teamOn();
  modal('새 글', close => form([
    { k: 'title', label: '제목', full: true, req: false },
    { k: 'body', label: '내용', type: 'textarea', rows: 6, full: true },
    { k: 'folder', label: '폴더', type: 'select', options: [['', '폴더 없음'], ...fs.map(f => [f.id, f.name])], default: folder },
    { k: 'vis', label: '누가 보나요', type: 'select', options: [['team', '팀 모두'], ['me', '나만 보기 (관리자도 못 봐요)']], default: 'team' },
  ], { folder }, async v => {
    if (!v.title && !v.body) { toast('제목이나 내용을 적어 주세요'); return; }
    const { name } = await me();
    const n = await db.put('notes', { type: 'idea', title: v.title || plain(v.body).slice(0, 30), body: v.body, folder: v.folder, team: v.vis === 'me' || !team ? '' : 'team-main', by: name, project: '', tags: [] });
    close(); toast(v.vis === 'me' ? '나만 보는 글로 올렸어요' : '보드에 올렸어요'); onDone?.(n);
  }, { submitLabel: '올리기' }));
}

export default {
  async render(root, params) {
    if (params[0] === 'projects') return projectsView(root, params[1] || '');
    if (params[0] === 'like') tab = 'like';
    else if (params[0] === 'f') { tab = 'all'; folderF = params[1] || ''; }
    else if (params[0]) { const it = await db.get(params[0]); if (it?.col === 'refs') { go('archive/i/' + it.id); return; } return editor(root, params[0]); }
    const body = h('div.pb');
    root.append(head('아이디어 보드', '팀이 같이 보는 아이디어·메모. "나만 보기"로 쓴 글은 관리자도 못 봐요.',
      h('button.btn.sm.pri', { onclick: () => newPost({ folder: tab === 'all' ? folderF : '', onDone: () => draw() }) }, ic('plus', 14), '새 글')), body);
    await draw();
    const off = db.onChange(col => { if ((col === 'notes' || col === 'plikes' || col === 'pfolders') && body.isConnected) redraw(); });
    const redraw = debounce(() => draw(), 300);
    return () => off();

    async function draw() {
      const [notes, fs, likes, my, team, cmts] = await Promise.all([db.list('notes'), folderOpts(), likesMap(), me(), teamOn(), cmtCount()]);
      if (folderF && !fs.some(f => f.id === folderF)) folderF = '';
      const fname = new Map(fs.map(f => [f.id, f.name]));
      const posts = notes.filter(isPost);
      let xs = tab === 'like' ? posts.filter(n => (likes.get(n.id) || []).includes(my.name)) : posts.filter(n => !folderF || n.folder === folderF);
      xs.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      clear(body);
      body.append(h('div.pb-bar', seg([['all', '모두'], ['like', '관심']], tab, v => { tab = v; draw(); }), h('span.pb-count', 'post ' + xs.length)));
      if (tab === 'all') {
        const fold = h('div.pb-folders', { role: 'group', 'aria-label': '폴더' },
          h('button.pb-f' + (!folderF ? '.on' : ''), { type: 'button', 'aria-pressed': String(!folderF), onclick: () => { folderF = ''; draw(); } }, '전체'),
          fs.map(f => h('button.pb-f' + (folderF === f.id ? '.on' : ''), { type: 'button', 'aria-pressed': String(folderF === f.id), onclick: () => { folderF = f.id; draw(); } }, ic('folder', 14), f.name, h('small', posts.filter(n => n.folder === f.id).length))),
          h('button.pb-f.pb-add', { type: 'button', onclick: async () => { const f = await newFolder(); if (f) { folderF = f.id; draw(); } } }, ic('plus', 14), '폴더'));
        body.append(fold);
        if (folderF) body.append(h('div.row.pb-fbar', h('span.faint.small.grow', `${fname.get(folderF)} 폴더`),
          h('button.btn.sm.ghost', { onclick: () => renameFolder(folderF) }, ic('edit', 14), '이름 바꾸기'),
          h('button.btn.sm.ghost.danger', { onclick: () => dropFolder(folderF) }, ic('trash', 14), '폴더 지우기')));
      }
      if (!xs.length) { body.append(h('div.card', h('div.empty', tab === 'like' ? '하트를 누른 글이 여기 모여요' : folderF ? '이 폴더엔 아직 글이 없어요' : '떠오른 아이디어를 "새 글"로 올려 보세요'))); return; }
      const g = h('div.pb-grid');
      for (const n of xs) {
        const ls = likes.get(n.id) || [], mine = ls.includes(my.name), cc = cmts.get(n.id) || 0;
        const heart = h('button.pb-heart' + (mine ? '.on' : ''), { type: 'button', 'aria-label': '관심', 'aria-pressed': String(mine), title: ls.length ? ls.join(', ') : '관심', onclick: async e => { e.stopPropagation(); await toggleLike(n); draw(); } }, ic('heart', 16), ls.length ? h('span', ls.length) : null);
        g.append(h('div.card.click.pb-card', { 'data-id': n.id, onclick: () => go('plan/' + n.id) },
          h('h3', n.title || '(제목 없음)'),
          plain(n.body) ? h('p.pb-prev', plain(n.body).slice(0, 140)) : null,
          h('div.pb-meta', team && !n.team ? h('span.pb-lock', { title: '나만 보기' }, ic('eye', 12), '나만') : null, h('span.cut', [n.by || my.name, fmtDate(n.updatedAt)].filter(Boolean).join(' · ')), tab === 'like' || !folderF ? (n.folder && fname.get(n.folder) ? h('span.chip.cut', fname.get(n.folder)) : null) : null, h('span.grow'), cc ? h('span.pb-cc', { title: `댓글 ${cc}개`, 'aria-label': `댓글 ${cc}개` }, ic('msg', 13), cc) : null, heart)));
      }
      body.append(g);
    }
    async function renameFolder(id) {
      const f = await db.get(id); if (!f) return;
      modal('폴더 이름 바꾸기', close => form([{ k: 'name', label: '폴더 이름' }], { name: f.name }, async v => { try { await db.patch(id, { name: v.name.trim().slice(0, 30) }); } catch (e) { toast(e.message); return; } close(); draw(); }));
    }
    async function dropFolder(id) {
      const f = await db.get(id); if (!f) return;
      const inside = (await db.list('notes')).filter(n => n.folder === id);
      if (!(await confirmBox(`“${f.name}” 폴더를 지울까요?${inside.length ? ` 안에 있는 글 ${inside.length}개는 지워지지 않고 "폴더 없음"으로 가요.` : ''}`, '지우기'))) return;
      let miss = 0; for (const n of inside) { try { await db.patch(n.id, { folder: '' }); } catch { miss++; } }
      try { await db.remove(id); } catch (e) { toast(e.message); return; }
      folderF = ''; toast(miss ? `폴더를 지웠어요. ${miss}개는 옮기지 못했어요` : '폴더를 지웠어요'); draw();
    }
  },
};

/* 프로젝트 (아이디어 보드 탭에서 빼고 따로: 오늘 화면 "프로젝트 › 전체", 소머AI 칩, 메신저 카드로 들어옴) */
async function projectsView(root, hl) {
  const body = h('div');
  root.append(head('프로젝트', '할 일·일정·돈을 프로젝트별로 모아 봐요. 멤버를 고르면 그 멤버끼리만 같이 봐요.',
    h('button.btn.sm.pri', { onclick: () => newProject() }, ic('plus', 14), '프로젝트')), body);
  await draw();
  if (hl) (await import('../js/share.js')).flash(body, hl, '프로젝트');   /* 메신저 카드로 들어옴 */
  async function draw() {
    clear(body);
    const projects = await db.list('projects');
        const g = h('div.grid.gauto');
        const tasks = await db.list('tasks'); const exps = await db.list('expenses'); const logs = await db.list('timelogs'); const stats = new Map((await store.projectStats()).map(x => [x.name, x]));
        const roster = await db.kvGet('sync:roster', []), A = await import('../js/admin.js'); const mayEdit = new Map(); for (const p of projects) mayEdit.set(p.id, await A.canEdit(p));
        const md2 = s => s ? `${+s.slice(5, 7)}/${+s.slice(8, 10)}` : ''; const sw = n => n >= 10000 ? (Math.round(n / 1000) / 10).toLocaleString() + '만' : n.toLocaleString();
        for (const p of projects) { const st = stats.get(p.name) || {};
          const t = tasks.filter(x => x.project === p.name), done = t.filter(x => x.done).length;
          const spend = exps.filter(x => x.project === p.name).reduce((s, x) => s + (Number(x.amount) || 0), 0);
          const m = logs.filter(x => x.project === p.name).reduce((s, x) => s + (x.minutes || 0), 0);
          g.append(h('div.card', { 'data-id': p.id }, h('div.row', h('span.dot', { style: { background: p.color || colorFor(p.name), width: '12px', height: '12px' } }), h('h3.grow', p.name), h('span.chip', p.status || '진행')),
            PF.periodText(p) || PF.whoText(p, roster) ? h('div.row.tiny.faint.pm-meta', PF.periodText(p) ? h('span', ic('calendar', 12), ' ' + PF.periodText(p)) : null, PF.whoText(p, roster) ? h('span.pm-who', ic('users', 12), ' ' + PF.whoText(p, roster)) : null) : null,
            p.desc ? h('p.faint.small', { style: { marginTop: '4px' } }, p.desc) : null,
            h('div.bar', { style: { margin: '10px 0 6px' } }, h('i', { style: { width: (t.length ? done / t.length * 100 : 0) + '%' } })),
            h('div.row.between.tiny.faint', h('span', `할 일 ${done}/${t.length}`), st.late ? h('span.chip.bad', `밀림 ${st.late}`) : null, m >= 30 ? h('span', `${Math.round(m / 60)}시간`) : null, h('span', `쓴 돈 ${spend.toLocaleString()}원`)),
            st.next ? h('div.small', { style: { marginTop: '8px' } }, ic('check2', 14), ` 다음 마감 ${md2(st.next.due)} · ${st.next.title}${st.next.who ? ' (' + st.next.who + ')' : ''}`) : null,
            st.nextEv ? h('div.small', { style: { marginTop: '4px' } }, ic('calendar', 14), ` 다음 일정 ${md2(st.nextEv.date)}${st.nextEv.endDate && st.nextEv.endDate > st.nextEv.date ? '~' + md2(st.nextEv.endDate) : ''} · ${st.nextEv.title}`) : null,
            st.got || st.due ? h('div.small', { style: { marginTop: '4px' } }, ic('receipt', 14), ` 받은 돈 ${sw(st.got)} · 받을 돈 ${sw(st.due)} · 남는 돈 ${sw(st.got + st.due - st.out)}`) : null,
            st.who && st.who.length ? h('div.chips', { style: { marginTop: '6px' } }, st.who.slice(0, 5).map(([n, c]) => h('span.chip', `${n} ${c}`))) : null,
            h('div.row', { style: { marginTop: '8px' } }, h('button.btn.sm.ghost', { 'aria-label': `${p.name} 메신저로 공유`, title: '메신저로 공유', onclick: async () => (await import('../js/share.js')).open('project', p) }, ic('send', 14)), mayEdit.get(p.id) ? h('button.btn.sm.ghost', { 'aria-label': '프로젝트 고치기', onclick: () => newProject(p) }, ic('edit', 14)) : null, mayEdit.get(p.id) ? h('button.btn.sm.ghost.danger', { 'aria-label': '프로젝트 지우기', onclick: async () => { if (await confirmBox(`“${p.name}” 프로젝트를 지울까요? 이 프로젝트에 적어 둔 할 일·지출·문서는 지워지지 않아요.${PF.memberIds(p).length ? ' 멤버끼리만 보던 것도 팀 전체가 보게 돼요.' : ''}`, '지우기')) { try { await db.remove(p.id); } catch (e) { toast(e.message); return; } toast('프로젝트를 지웠어요'); draw(); } } }, ic('trash', 14)) : null)));
        }
        if (!projects.length) g.append(h('div.card', h('div.empty', '프로젝트를 만들면 할 일·지출·작업 시간이 프로젝트별로 모여요. 멤버를 고르면 그 멤버끼리만 같이 봐요.')));
        body.append(g);
  }
  function newProject(p = {}) { PF.editProject(p, { onDone: () => draw() }); }
}

async function editor(root, id) {
  const n = await db.get(id);
  if (!n || n.deleted) { root.append(h('div.empty', '글을 찾을 수 없어요')); return; }
  const my = await me();
  const title = h('input.in.in-title.lg', { value: n.title || '', placeholder: '제목', 'aria-label': '제목', style: { fontWeight: 700, border: 0, padding: '4px 0', background: 'transparent' } });
  const ta = h('textarea.in', { rows: 18, 'aria-label': '내용', style: { minHeight: '50vh', fontSize: '15px', lineHeight: 1.7 } }, n.body || '');
  const status = h('span.faint.tiny', '저장됨');
  /* 같은 글을 다른 기기(내 폰·PC, 관리자)에서도 고칠 수 있음. 마지막으로 맞춰 본 내용(base)과 견줘, 안 겹치면 합치고 같은 칸을 둘 다 고쳤으면 멈추고 물음 */
  const canEdit = await (await import('../js/admin.js')).canEdit(n);
  const F = { title, body: ta }; const KEYS = ['title', 'body'];
  let base = { title: n.title || '', body: n.body || '', at: n.updatedAt }, held = null;
  const note = h('div');
  const setVal = (el, v) => { const a = el.selectionStart, b = el.selectionEnd, on = document.activeElement === el; el.value = v; if (on) { try { el.setSelectionRange(Math.min(a, v.length), Math.min(b, v.length)); } catch { } } };
  const doSave = async () => { try { const sv = await db.patch(id, { title: title.value, body: ta.value }); if (sv) base = { title: title.value, body: ta.value, at: sv.updatedAt }; status.textContent = '저장됨'; } catch (e) { status.textContent = '저장 못 함'; toast(e.message); } };
  const settle = async how => {
    const t = held; if (!t) return; held = null; clear(note);
    if (how === 'theirs') { for (const k of KEYS) setVal(F[k], t[k]); base = { ...t }; status.textContent = '저장됨'; return; }
    if (how === 'both' && t.clash.includes('body')) setVal(ta, ta.value.replace(/\s+$/, '') + '\n\n――― 다른 기기에서 고친 내용 ―――\n' + t.body);
    base = { title: t.title, body: t.body, at: t.at }; await doSave();
  };
  const merge = async cur => {
    const t = { title: cur.title || '', body: cur.body || '', at: cur.updatedAt, clash: [] };
    for (const k of KEYS) { const mine = F[k].value; if (t[k] === base[k] || t[k] === mine) continue; if (mine === base[k]) setVal(F[k], t[k]); else t.clash.push(k); }
    if (!t.clash.length) { base = { title: t.title, body: t.body, at: t.at }; return true; }
    held = t; status.textContent = '저장 멈춤';
    clear(note).append(h('div.guest-strip.end', { role: 'alert', style: { margin: '0 0 12px' } }, ic('cloud', 16), h('div.grow', h('b', '이 글을 다른 기기에서도 고쳤어요'), h('span', '지금 쓴 내용은 아직 이 화면에만 있어요. 어떻게 할지 골라 주세요.'),
      h('div.row', { style: { gap: '6px', marginTop: '8px', flexWrap: 'wrap' } }, h('button.btn.sm.pri', { onclick: () => settle('both') }, '둘 다 남기기'), h('button.btn.sm', { onclick: () => settle('mine') }, '내 내용으로'), h('button.btn.sm', { onclick: () => settle('theirs') }, '그쪽 내용으로')))));
    return false;
  };
  const save = debounce(async () => {
    if (held || !canEdit) return;
    const cur = await db.get(id); if (!cur || cur.deleted) { status.textContent = '지워진 글이에요'; return; }
    if (cur.updatedAt !== base.at && !(await merge(cur))) return;
    await doSave();
  }, 700);
  if (canEdit) [title, ta].forEach(x => x.addEventListener('input', () => { if (!held) status.textContent = '저장 중…'; save(); }));
  else { for (const x of [title, ta]) x.readOnly = true; status.textContent = '읽기 전용'; note.append(h('div.guest-strip', { style: { margin: '0 0 12px' } }, ic('eye', 16), h('div', h('b', `${n.by} 님이 올린 글이에요`), h('span', '읽기만 할 수 있어요. 하트를 누르거나 메신저로 의견을 전해 주세요.')))); }
  const C = comments(id, my);
  const onRemote = async () => { if (ta.isConnected && !C.box.querySelector('.pb-clist').contains(document.activeElement)) C.paint(); if (!ta.isConnected || held || !canEdit) return; const cur = await db.get(id); if (cur && !cur.deleted && cur.updatedAt !== base.at) await merge(cur); };
  window.addEventListener('hajin:remote', onRemote);

  /* 폴더 옮기기는 팀 누구나 (정리하는 일이라), 나만 보기는 쓴 사람만 */
  let fs = await folderOpts();
  const setFolder = async v => { try { await db.patch(id, { folder: v }); n.folder = v; paintF(); toast(v ? '폴더로 옮겼어요' : '폴더에서 뺐어요'); } catch (er) { toast(er.message); } };
  /* 12/06 하진 "폴더 없음 누르면 UI 이상해": 기본 선택 목록 대신 앱 메뉴, 새 폴더는 메뉴 안에서 바로 이름 쓰기 */
  const folderSel = h('button.btn.sm.ghost.pb-fbtn', { type: 'button', 'aria-haspopup': 'menu', onclick: async () => { fs = await folderOpts(); popMenu(folderSel, { title: '어느 폴더에 둘까요?', items: [{ label: '폴더 없음', on: !n.folder, fn: () => setFolder('') }, ...fs.map(f => ({ label: f.name, icon: 'folder', on: n.folder === f.id, fn: () => setFolder(f.id) }))], newLabel: '새 폴더 이름', onNew: async name => { try { const f = await db.put('pfolders', { name: name.slice(0, 30), team: (await teamOn()) ? 'team-main' : '' }); await setFolder(f.id); } catch (er) { toast(er.message); } } }); } });
  const paintF = () => { const f = fs.find(x => x.id === n.folder); clear(folderSel).append(ic('folder', 14), h('span', f ? f.name : '폴더 없음'), ic('down', 12)); folderSel.setAttribute('aria-label', `폴더: ${f ? f.name : '폴더 없음'}. 눌러서 바꾸기`); };
  paintF();
  const visBtn = h('button.btn.sm.pb-vis', { type: 'button', onclick: async () => {
    const toMe = !!n.team;
    if (toMe && !(await confirmBox('나만 보기로 바꿀까요? 팀원과 관리자 화면에서 이 글이 사라져요.', '나만 보기'))) return;
    if (!toMe && !(await teamOn())) { toast('로그인해야 팀에 올릴 수 있어요'); return; }
    try { const sv = await db.patch(id, { team: toMe ? '' : 'team-main' }); n.team = sv.team; if (sv) base.at = sv.updatedAt; } catch (e) { toast(e.message); return; }
    paintVis(); toast(toMe ? '나만 보는 글이 됐어요' : '팀 모두가 보는 글이 됐어요');
  } });
  const paintVis = () => { clear(visBtn).append(ic('eye', 14), n.team ? '팀 모두' : '나만 보기'); visBtn.setAttribute('aria-label', `누가 보나요: ${n.team ? '팀 모두' : '나만 보기'}. 눌러서 바꾸기`); visBtn.classList.toggle('on', !n.team); };
  paintVis();
  const ls = (await likesMap()).get(id) || [];
  const heart = h('button.btn.sm.ghost.pb-heart' + (ls.includes(my.name) ? '.on' : ''), { type: 'button', 'aria-label': '관심', 'aria-pressed': String(ls.includes(my.name)), onclick: async () => { const on = await toggleLike(n); heart.classList.toggle('on', on); heart.setAttribute('aria-pressed', String(on)); const c = heart.querySelector('span'); const k = (+(c?.textContent || 0)) + (on ? 1 : -1); if (c) c.textContent = k || ''; } }, ic('heart', 16), h('span', ls.length || ''));
  root.append(
    h('div.row.between.pb-top', h('a.btn.sm.ghost', { href: '#/plan', 'data-back': '' }, ic('left', 14), '아이디어 보드'),
      h('div.row', { style: { gap: '4px' } }, status, heart,
        h('button.btn.sm.ghost', { 'aria-label': '메신저로 공유', title: '메신저로 공유', onclick: async () => (await import('../js/share.js')).open('note', { ...((await db.get(id)) || n), title: title.value }) }, ic('send', 14)),
        canEdit ? h('button.btn.sm.ghost.danger', { 'aria-label': '이 글 지우기', onclick: async () => { if (await confirmBox('이 글을 지울까요?', '지우기')) { await db.remove(id); go('plan'); } } }, ic('trash', 14)) : null)),
    note,
    h('div.card.pb-ed', title,
      h('div.pb-edmeta', h('span.faint.small.cut', [n.by || my.name, fmtDate(n.createdAt)].filter(Boolean).join(' · ')), h('span.grow'), folderSel, !(await teamOn()) ? null : canEdit && (!n.by || n.by === my.name || (my.was || []).includes(n.by)) ? visBtn : (!n.team ? h('span.pb-lock', ic('eye', 12), '나만') : null)),
      ta),
    C.box);
  return () => window.removeEventListener('hajin:remote', onRemote);
}

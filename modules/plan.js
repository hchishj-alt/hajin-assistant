import { h, ic, clear, toast, head, seg, modal, form, fmtDate, colorFor, confirmBox, debounce, dropzone, download, md, tile } from '../js/ui.js';
import * as db from '../js/db.js';
import * as store from '../js/store.js';
import * as brain from '../js/brain.js';
import { FIELDS } from '../js/fields.js';
import { go } from '../js/app.js';
import * as PF from '../js/projform.js';

export const TEMPLATES = {
  '기획서': '## 한 줄 정의\n\n## 왜 (문제)\n\n## 누구에게 (타깃)\n\n## 무엇을 (핵심 기능 3개)\n- \n- \n- \n\n## 어떻게 보일까 (톤·무드)\n\n## 일정\n- \n\n## 리스크·확인할 것\n- ',
  '콘셉트 기획': '## 콘셉트 키워드 3개\n\n## 무드\n\n## 색 (주조·보조·포인트)\n\n## 타이포\n\n## 레퍼런스에서 가져올 것\n- \n\n## 하지 않을 것\n- ',
  '린 캔버스': '## 문제\n\n## 고객군\n\n## 고유 가치 제안\n\n## 솔루션\n\n## 채널\n\n## 수익원\n\n## 비용 구조\n\n## 핵심 지표\n\n## 경쟁 우위',
  'KPT 회고': '## Keep (좋았던 것)\n- \n\n## Problem (아쉬웠던 것)\n- \n\n## Try (다음에 해 볼 것)\n- ',
  '사용자 여정': '## 페르소나\n\n## 단계별\n### 알게 됨\n### 써 봄\n### 계속 씀\n\n## 불편한 순간\n\n## 기회',
  '콘텐츠 기획': '## 주제\n\n## 첫 1.5초 훅\n\n## 컷 구성\n1. \n2. \n3. \n\n## 자막·문구\n\n## 해시태그\n',
  '피치덱 목차': '1. 문제\n2. 해결책\n3. 시장 크기\n4. 제품\n5. 비즈니스 모델\n6. 경쟁\n7. 팀\n8. 지표·성과\n9. 로드맵\n10. 투자 요청',
};
let tab = 'docs', projF = '';
export default {
  async render(root, params) {
    let hl = ''; if (params[0] === 'projects') { tab = 'projects'; hl = params[1] || ''; }
    else if (params[0]) { const it = await db.get(params[0]); if (it?.col === 'refs') tab = 'refs'; else return editor(root, params[0]); }
    const body = h('div');
    root.append(head('기획 보드', '메모·아이디어·기획서·레퍼런스를 한곳에. 쓰면 키워드와 비슷한 기록을 찾아 줘요.',
      h('button.btn.sm', { onclick: () => newProject() }, ic('grid', 14), '프로젝트'),
      h('button.btn.sm.pri', { onclick: () => newDoc() }, ic('plus', 14), '새 문서')), body);
    await draw();
    if (hl) (await import('../js/share.js')).flash(body, hl, '프로젝트');   /* 메신저 카드로 들어옴 */

    async function draw() {
      clear(body);
      const [notes, refs, projects] = await Promise.all([db.list('notes'), db.list('refs'), db.list('projects')]);
      body.append(h('div.tiles', { style: { marginBottom: '12px' } }, tile('file', notes.filter(n => n.type !== 'idea').length, '문서·메모'), tile('bulb', notes.filter(n => n.type === 'idea').length, '아이디어'), tile('link', refs.length, '레퍼런스'), tile('grid', projects.length, '프로젝트')));
      body.append(h('div.row.between', { style: { marginBottom: '12px' } },
        seg([['docs', '문서'], ['ideas', '아이디어 보드'], ['refs', '레퍼런스'], ['projects', '프로젝트']], tab, v => { tab = v; draw(); }),
        h('select.in', { 'aria-label': '프로젝트 고르기', style: { width: 'auto' }, onchange: e => { projF = e.target.value; draw(); } }, h('option', { value: '' }, '모든 프로젝트'), projects.map(p => h('option', { value: p.name, selected: p.name === projF }, p.name)))));
      const pf = x => !projF || x.project === projF;
      if (tab === 'docs') {
        const xs = notes.filter(n => n.type !== 'idea' && pf(n)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        const g = h('div.grid.gauto');
        if (!xs.length) body.append(h('div.card', h('div.empty', '새 문서에서 템플릿을 골라 시작해 보세요')));
        xs.forEach(n => g.append(h('div.card.click', { onclick: () => go('plan/' + n.id) },
          h('div.row.between', h('span.chip' + (n.type === 'memo' ? '' : '.acc'), n.template || (n.type === 'memo' ? '메모' : '문서')), h('span.faint.tiny', fmtDate(n.updatedAt))),
          h('h3', { style: { margin: '8px 0 4px' } }, n.title || '(제목 없음)'),
          h('p.faint.small', { style: { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, (n.body || '').replace(/[#\-*]/g, '').slice(0, 160)),
          h('div.chips', { style: { marginTop: '8px' } }, (Array.isArray(n.tags) ? n.tags : []).slice(0, 4).map(t => h('span.chip', '#' + t)), n.project ? h('span.chip.acc.cut', { title: n.project }, n.project) : null))));
        body.append(g);
      }
      if (tab === 'ideas') {
        const cols = ['아이디어', '검토', '진행', '보류'];
        const xs = notes.filter(n => n.type === 'idea' && pf(n));
        const kan = h('div.kan');
        for (const c of cols) {
          const col = h('div.kcol', h('h4', c, h('span', xs.filter(x => (x.stage || '아이디어') === c).length)));
          col.ondragover = e => { e.preventDefault(); col.classList.add('over'); };
          col.ondragleave = () => col.classList.remove('over');
          col.ondrop = async e => { e.preventDefault(); col.classList.remove('over'); await db.patch(e.dataTransfer.getData('text'), { stage: c }); draw(); };
          xs.filter(x => (x.stage || '아이디어') === c).forEach(x => col.append(h('div.kcard', { draggable: true, ondragstart: e => e.dataTransfer.setData('text', x.id), onclick: () => go('plan/' + x.id) }, h('div', { style: { fontWeight: 600 } }, x.title), x.tags?.length ? h('div.chips', { style: { marginTop: '6px' } }, x.tags.slice(0, 3).map(t => h('span.chip', '#' + t))) : null,
            h('div.row', { style: { marginTop: '6px', gap: '4px' } }, cols.filter(cc => cc !== c).map(cc => h('button.btn.sm.ghost', { style: { padding: '2px 6px', fontSize: '11px' }, onclick: async e => { e.stopPropagation(); await db.patch(x.id, { stage: cc }); draw(); } }, '→' + cc))))));
          if (c === '아이디어') col.append(h('button.btn.sm.ghost', { style: { width: '100%' }, onclick: () => modal('새 아이디어', close => form(FIELDS.idea, { project: projF }, async v => { await db.put('notes', { ...v, type: 'idea', stage: '아이디어', tags: brain.keywords(v.title + ' ' + v.body, 4) }); close(); draw(); })) }, ic('plus', 14), '추가'));
          kan.append(col);
        }
        body.append(kan);
      }
      if (tab === 'refs') { tab = 'docs'; go('archive' + (projF ? '/p/' + encodeURIComponent(projF) : '')); return; }
      if (tab === 'projects') {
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
            h('div.row', { style: { marginTop: '8px' } }, h('button.btn.sm', { onclick: () => { projF = p.name; tab = 'docs'; draw(); } }, '문서'), h('button.btn.sm.ghost', { 'aria-label': `${p.name} 메신저로 공유`, title: '메신저로 공유', onclick: async () => (await import('../js/share.js')).open('project', p) }, ic('send', 14)), mayEdit.get(p.id) ? h('button.btn.sm.ghost', { 'aria-label': '프로젝트 고치기', onclick: () => newProject(p) }, ic('edit', 14)) : null, mayEdit.get(p.id) ? h('button.btn.sm.ghost.danger', { 'aria-label': '프로젝트 지우기', onclick: async () => { if (await confirmBox(`“${p.name}” 프로젝트를 지울까요? 이 프로젝트에 적어 둔 할 일·지출·문서는 지워지지 않아요.${PF.memberIds(p).length ? ' 멤버끼리만 보던 것도 팀 전체가 보게 돼요.' : ''}`, '지우기')) { try { await db.remove(p.id); } catch (e) { toast(e.message); return; } if (projF === p.name) projF = ''; toast('프로젝트를 지웠어요'); draw(); } } }, ic('trash', 14)) : null)));
        }
        if (!projects.length) g.append(h('div.card', h('div.empty', '프로젝트를 만들면 할 일·지출·작업 시간이 프로젝트별로 모여요. 멤버를 고르면 그 멤버끼리만 같이 봐요.')));
        body.append(g);
      }
    }
    function newProject(p = {}) { PF.editProject(p, { onDone: r => { if (r.old && projF === r.old) projF = r.name; tab = 'projects'; draw(); } }); }
    function newDoc() {
      modal('새 문서', close => h('div.grid.g2', [['빈 문서', ''], ...Object.entries(TEMPLATES)].map(([name, tpl]) => h('button.card.click', { style: { textAlign: 'left', font: 'inherit', color: 'inherit' }, onclick: async () => { const n = await db.put('notes', { type: 'doc', template: name === '빈 문서' ? '' : name, title: name === '빈 문서' ? '' : name, body: tpl, project: projF, tags: [] }); close(); go('plan/' + n.id); } }, h('h3', name), h('p.faint.tiny', tpl.split('\n').filter(l => l.startsWith('#')).slice(0, 3).map(l => l.replace(/#+\s*/, '')).join(' · ') || '자유롭게')))), { wide: true });
    }
  },
};

async function refsView(refs, redraw) {
  const wrap = h('div');
  wrap.append(h('div.row', { style: { marginBottom: '12px' } },
    dropzone(h('span', ic('image'), ' 이미지 끌어놓기 · 눌러서 고르기 · 붙여넣기(Ctrl+V)'), 'image/*', async files => { for (const f of files) await addImg(f); redraw(); }),
    h('button.btn', { onclick: () => modal('링크 레퍼런스', close => form(FIELDS.reference, { project: projF }, async v => { const it = await db.put('refs', { ...v, tags: brain.keywords(v.title + ' ' + v.memo, 4) }); close(); redraw(); import('../js/ai.js').then(AI => AI.tags(`${v.title || ''}\n${v.memo || ''}\n${v.url || ''}`)).then(t => t && db.patch(it.id, { tags: t })).then(() => redraw()).catch(() => { }); })) }, ic('link', 14), '링크 추가')));
  wrap.firstChild.firstChild.style.flex = '1';
  const onPaste = async e => { const f = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith('image/')); if (f.length) { for (const x of f) await addImg(x); redraw(); } };
  document.addEventListener('paste', onPaste, { once: true });
  async function addImg(f) { const key = await db.putBlob(f); await db.put('refs', { title: f.name.replace(/\.\w+$/, ''), imgKey: key, project: projF, tags: [] }); }
  const g = h('div', { style: { columns: '220px', columnGap: '12px' } });
  if (!refs.length) wrap.append(h('div.card', h('div.empty', '레퍼런스를 모아 두면 기획 문서에서 비슷한 걸 추천해 드려요')));
  for (const r of refs.sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const blob = r.imgKey ? await db.getBlob(r.imgKey) : null;
    g.append(h('div.card', { style: { breakInside: 'avoid', marginBottom: '12px', padding: '8px' } },
      blob ? h('img', { src: URL.createObjectURL(blob), style: { width: '100%', borderRadius: '8px', display: 'block' }, loading: 'lazy' }) : null,
      h('div', { style: { padding: '6px 4px 2px' } }, h('div.small', { style: { fontWeight: 650 } }, r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.title || r.url) : r.title),
        r.memo ? h('p.faint.tiny', r.memo) : null,
        h('div.row.between', { style: { marginTop: '4px' } }, h('div.chips', (r.tags || []).slice(0, 3).map(t => h('span.chip', '#' + t)), r.project ? h('span.chip.acc.cut', { title: r.project }, r.project) : null),
          h('div.row', { style: { gap: '2px' } }, h('button.btn.sm.ghost', { 'aria-label': '고치기', onclick: () => modal('레퍼런스 고치기', close => form([...FIELDS.reference, { k: 'tagsS', label: '태그 (쉼표로)', full: true }], { ...r, tagsS: (r.tags || []).join(', ') }, async v => { const { tagsS, ...rest } = v; await db.put('refs', { ...r, ...rest, tags: tagsS.split(/[,，]/).map(s => s.trim()).filter(Boolean) }); close(); redraw(); })) }, ic('edit', 13)), h('button.btn.sm.ghost', { 'aria-label': '지우기', onclick: async () => { if (await confirmBox('지울까요?', '지우기')) { await db.remove(r.id); redraw(); } } }, ic('trash', 13)))))));
  }
  wrap.append(g);
  return wrap;
}

async function editor(root, id) {
  const n = await db.get(id);
  if (!n || n.deleted) { root.append(h('div.empty', '문서를 찾을 수 없어요')); return; }
  const title = h('input.in.in-title.lg', { value: n.title || '', placeholder: '제목', 'aria-label': '제목', style: { fontWeight: 700, border: 0, padding: '4px 0', background: 'transparent' } });
  const ta = h('textarea.in', { rows: 22, style: { minHeight: '50vh', fontSize: '15px', lineHeight: 1.7 } }, n.body || '');
  const status = h('span.faint.tiny', '저장됨');
  const proj = h('input.in', { value: n.project || '', placeholder: '프로젝트', style: { width: '140px', padding: '5px 10px', fontSize: '13px' } });
  const side = h('div.stack');
  /* 같은 문서를 다른 기기(내 폰·PC, 관리자)에서도 고칠 수 있음. 마지막으로 맞춰 본 내용(base)과 견줘, 안 겹치면 합치고 같은 칸을 둘 다 고쳤으면 멈추고 물음 */
  const canEdit = await (await import('../js/admin.js')).canEdit(n);
  const F = { title, body: ta, project: proj }; const KEYS = ['title', 'body', 'project'];
  let base = { title: n.title || '', body: n.body || '', project: n.project || '', at: n.updatedAt }, held = null;
  const note = h('div');
  const setVal = (el, v) => { const a = el.selectionStart, b = el.selectionEnd, on = document.activeElement === el; el.value = v; if (on) { try { el.setSelectionRange(Math.min(a, v.length), Math.min(b, v.length)); } catch { } } };
  const doSave = async () => { try { const sv = await db.patch(id, { title: title.value, body: ta.value, project: proj.value }); if (sv) base = { title: title.value, body: ta.value, project: proj.value, at: sv.updatedAt }; status.textContent = '저장됨'; drawSide(); } catch (e) { status.textContent = '저장 못 함'; toast(e.message); } };
  const settle = async how => {
    const t = held; if (!t) return; held = null; clear(note);
    if (how === 'theirs') { for (const k of KEYS) setVal(F[k], t[k]); base = { ...t }; status.textContent = '저장됨'; drawSide(); return; }
    if (how === 'both' && t.clash.includes('body')) setVal(ta, ta.value.replace(/\s+$/, '') + '\n\n――― 다른 기기에서 고친 내용 ―――\n' + t.body);
    base = { title: t.title, body: t.body, project: t.project, at: t.at }; await doSave();
  };
  /* 다른 곳에서 바뀐 것을 받아 맞춤. 겹치지 않으면 true(이어서 저장해도 됨), 같은 칸을 둘 다 고쳤으면 false(고를 때까지 자동 저장을 멈춤) */
  const merge = async cur => {
    const t = { title: cur.title || '', body: cur.body || '', project: cur.project || '', at: cur.updatedAt, clash: [] };
    for (const k of KEYS) { const mine = F[k].value; if (t[k] === base[k] || t[k] === mine) continue; if (mine === base[k]) setVal(F[k], t[k]); else t.clash.push(k); }
    if (!t.clash.length) { base = { title: t.title, body: t.body, project: t.project, at: t.at }; return true; }
    held = t; status.textContent = '저장 멈춤';
    clear(note).append(h('div.guest-strip.end', { role: 'alert', style: { margin: '0 0 12px' } }, ic('cloud', 16), h('div.grow', h('b', '이 문서를 다른 기기에서도 고쳤어요'), h('span', '지금 쓴 내용은 아직 이 화면에만 있어요. 어떻게 할지 골라 주세요.'),
      h('div.row', { style: { gap: '6px', marginTop: '8px', flexWrap: 'wrap' } }, h('button.btn.sm.pri', { onclick: () => settle('both') }, '둘 다 남기기'), h('button.btn.sm', { onclick: () => settle('mine') }, '내 내용으로'), h('button.btn.sm', { onclick: () => settle('theirs') }, '그쪽 내용으로')))));
    return false;
  };
  const save = debounce(async () => {
    if (held || !canEdit) return;
    const cur = await db.get(id); if (!cur || cur.deleted) { status.textContent = '지워진 문서예요'; return; }
    if (cur.updatedAt !== base.at && !(await merge(cur))) return;
    await doSave();
  }, 700);
  if (canEdit) [title, ta, proj].forEach(x => x.addEventListener('input', () => { if (!held) status.textContent = '저장 중…'; save(); }));
  else { for (const x of [title, ta, proj]) x.readOnly = true; status.textContent = '읽기 전용'; note.append(h('div.guest-strip', { style: { margin: '0 0 12px' } }, ic('eye', 16), h('div', h('b', `${n.by} 님이 올린 문서예요`), h('span', '읽기만 할 수 있어요. 고칠 내용은 메신저로 전해 주세요.')))); }
  const onRemote = async () => { if (!ta.isConnected || held || !canEdit) return; const cur = await db.get(id); if (cur && !cur.deleted && cur.updatedAt !== base.at) { await merge(cur); if (!held) drawSide(); } };
  window.addEventListener('hajin:remote', onRemote);
  root.append(
    h('div.row.between', { style: { marginBottom: '8px' } }, h('a.btn.sm.ghost', { href: '#/plan' }, ic('left', 14), '기획 보드'),
      h('div.row', status, proj, h('button.btn.sm.ghost', { 'aria-label': '메신저로 공유', title: '메신저로 공유', onclick: async () => (await import('../js/share.js')).open('note', { ...((await db.get(id)) || n), title: title.value }) }, ic('send', 14)), h('button.btn.sm.ghost', { onclick: () => download((title.value || '문서') + '.md', `# ${title.value}\n\n${ta.value}`, 'text/markdown') }, ic('download', 14)),
        canEdit ? h('button.btn.sm.ghost.danger', { 'aria-label': '이 문서 지우기', onclick: async () => { if (await confirmBox('이 문서를 지울까요?', '지우기')) { await db.remove(id); go('plan'); } } }, ic('trash', 14)) : null)),
    note,
    h('div.grid', { style: { gridTemplateColumns: 'minmax(0,1fr) 300px', alignItems: 'start' }, class: 'editor-grid' }, h('div.card', title, ta), side));
  drawSide();
  return () => window.removeEventListener('hajin:remote', onRemote);

  async function drawSide() {
    const text = title.value + '\n' + ta.value;
    clear(side);
    if (text.trim().length < 10) { side.append(h('div.card.flat', h('p.faint.small', '쓰기 시작하면 키워드·요약·레퍼런스 추천이 여기 떠요. 모두 제안일 뿐이라 누르기 전엔 바뀌지 않아요.'))); return; }
    const kws = brain.keywords(text, 8);
    const cur = new Set(n.tags || []);
    side.append(h('div.card', h('div.card-h', h('h3', ic('hash'), '키워드 제안')),
      h('div.chips', kws.map(k => h('button.chip' + (cur.has(k) ? '.acc' : ''), { disabled: !canEdit, onclick: async e => { cur.has(k) ? cur.delete(k) : cur.add(k); n.tags = [...cur]; const sv = await db.patch(id, { tags: n.tags }); if (sv && !held) base.at = sv.updatedAt; e.target.classList.toggle('acc'); } }, '#' + k))),
      canEdit ? h('p.faint.tiny', { style: { marginTop: '6px' } }, '눌러서 태그로 확정') : null));
    if (sentCount(text) >= 4) {
      const sum = brain.summarize(text, 3);
      let lines = sum; const ul = h('ul', { style: { margin: 0, paddingLeft: '18px' } }, sum.map(s => h('li.small', s)));
      const aiBtn = h('button.btn.sm', { style: { marginTop: '8px' }, onclick: async () => { const AI = await import('../js/ai.js'); if (!(await AI.enabled())) { toast('설정에서 Gemini 키를 넣으면 AI가 요약해요', { label: '설정', fn: () => go('settings') }); return; } aiBtn.disabled = true; aiBtn.textContent = 'AI가 읽는 중…'; const r = await AI.summarize(text, title.value); aiBtn.disabled = false; aiBtn.textContent = 'AI로 요약'; if (!r) { toast('AI가 답하지 못했어요. 조금 뒤에 다시 해 주세요.'); return; } lines = r.lines; clear(ul).append(...lines.map(s => h('li.small', s))); } }, ic('sparkles', 14), 'AI로 요약');
      side.append(h('div.card', h('div.card-h', h('h3', ic('sparkles'), '요약 미리보기'), h('span.chip.warn', '임시')), ul,
        h('div.row', { style: { gap: '6px', flexWrap: 'wrap' } }, aiBtn, h('button.btn.sm', { style: { marginTop: '8px' }, disabled: !canEdit, onclick: async () => { ta.value = `> 요약\n${lines.map(s => '> - ' + s).join('\n')}\n\n` + ta.value; save(); } }, '문서 맨 위에 넣기'))));
      const a = brain.analyzeNotes(text);
      if (a.actions.length) side.append(h('div.card', h('div.card-h', h('h3', ic('check2'), '할 일 후보'), h('span.chip', a.actions.length)), a.actions.slice(0, 5).map(t => h('div.li', h('div.grow.small', t.title), h('button.btn.sm', { onclick: async e => { await store.draft('task', { title: t.title, due: t.due || '', who: t.who, project: proj.value, priority: 'normal' }, { source: t.src, sourceRef: id, origin: 'doc' }); e.target.disabled = true; e.target.textContent = '대기함'; } }, '+')))));
    }
    const refs = await db.list('refs'); const notes = (await db.list('notes')).filter(x => x.id !== id);
    const r = brain.recommendRefs(text, [...refs.map(x => ({ id: x.id, title: x.title, text: `${x.title} ${x.memo || ''} ${(x.tags || []).join(' ')}`, route: 'plan', url: x.url })), ...notes.map(x => ({ id: x.id, title: x.title, text: `${x.title} ${x.body || ''}`, route: 'plan/' + x.id }))]);
    side.append(h('div.card', h('div.card-h', h('h3', ic('star'), '레퍼런스 추천')),
      r.mine.length ? h('div', h('div.tiny.faint', { style: { fontWeight: 650 } }, '내 기록 중 비슷한 것'), r.mine.map(m => h('div.li.click', { onclick: () => /^https?:\/\//i.test(m.url || '') ? window.open(m.url, '_blank', 'noopener') : go(m.route) }, ic('file', 14), h('div.small.grow', m.title || '(제목 없음)')))) : null,
      h('div.tiny.faint', { style: { fontWeight: 650, marginTop: '8px' } }, '찾아볼 곳'),
      r.links.map(l => h('a.li.click', { href: l.url, target: '_blank', rel: 'noopener', style: { textDecoration: 'none', color: 'inherit' } }, ic('globe', 14), h('div.grow', h('div.small', l.site), h('div.faint.tiny', l.q)))),
      r.moods.length || r.styleTags.length ? h('div.chips', { style: { marginTop: '8px' } }, [...r.styleTags, ...r.moods].map(t => h('span.chip', t))) : null,
      h('div.tiny.faint', { style: { fontWeight: 650, marginTop: '10px' } }, '체크리스트'), h('ul', { style: { margin: '4px 0 0', paddingLeft: '18px' } }, r.checklist.map(c => h('li.tiny', c)))));
  }
}
const sentCount = t => brain.sentences(t).length;

// 공유 드라이브: 팀이 같이 쓰는 파일 칸. 공용 + 프로젝트마다 폴더, 그 안에 폴더를 만들어 올리고, 미리 보고, 내려받고, 공유 링크를 복사함
// (11/29 하진: "드라이브에 올리고 공유용 링크 복사할 수 있어야"). 목록은 팀 공유 기록(dfolders·dfiles·dlinks), 파일 알맹이는 서버 저장소 drive.
// 서버 무료 공간(1GB) 안에서는 한 파일 50MB까지. 큰 저장소(Cloudflare R2)가 연결돼 있으면 새로 올리는 파일은 그쪽으로 가고(한 파일 5GB, 모두 9GB까지), 기록에 store: 'r2'가 붙음.
import { h, ic, clear, toast, head, modal, confirmBox, pickFile, busy, fmtDate, debounce } from '../js/ui.js';
import * as db from '../js/db.js';
import * as F from '../js/files.js';
import * as PF from '../js/projform.js';
import { KINDS, TEAM, visOf, cleanVis, sameVis, label, badge, scopeNote, followers } from '../js/drivevis.js';
import { go } from '../js/app.js';

const MAX = 50 * 1024 * 1024, QUOTA = 1024 * 1024 * 1024, R2_MAX = 5e9, R2_CAP = 9e9;
const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const outLink = l => new URL('s.html', location.href.split('#')[0]).href + '#' + l.id + '.' + l.key;
const kindOf = f => { const t = f.type || '', n = (f.name || '').toLowerCase(); return /^image\//.test(t) ? 'image' : /^video\//.test(t) ? 'video' : /^audio\//.test(t) ? 'audio' : (/pdf/.test(t) || /\.pdf$/.test(n)) ? 'pdf' : 'file'; };
const ICON = { image: 'image', video: 'film', audio: 'mic', pdf: 'file', file: 'file' };
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'ko');
const dataUrl = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => res(''); r.readAsDataURL(blob); });
const DAYS = [1, 7, 30];

export default {
  async render(root, params) {
    const sync = await import('../js/sync.js'), A = await import('../js/admin.js');
    const me = await A.who(), meM = await sync.me();
    const body = h('div.drv'), jobHead = h('div.drv-work-h'), workLine = h('div.drv-work.hide', { role: 'status' }, jobHead);
    const newBtn = h('button.btn.sm', { type: 'button', onclick: () => newFolder() }, ic('folder', 14), '새 폴더');
    const upBtn = h('button.btn.sm.pri', { type: 'button', onclick: () => pick() }, ic('upload', 14), '올리기');
    const searchIn = h('input.in', { type: 'search', placeholder: '파일 이름으로 찾기', 'aria-label': '드라이브에서 찾기' });
    const where = { project: '', parent: '' };
    let folders = [], files = [], links = [], projects = [], projRecs = [], roster = [], q = '', usage = null, openId = '', r2 = false, upQueue = Promise.resolve(), jobs = [], jobSeq = 0, jobRows = new Map(), jobsRaf = 0;
    root.append(head('문서', null, meM && !me.guest ? newBtn : null, meM && !me.guest ? upBtn : null), body);
    if (!meM) { body.append(h('div.card', h('div.empty', ic('folder', 28), h('p', '멤버 코드로 로그인하면 팀 드라이브를 쓸 수 있어요.'), h('a.btn.pri', { href: '#/settings/sync', style: { marginTop: '10px' } }, '로그인하러 가기')))); return; }
    if (me.guest) { body.append(h('div.card', h('div.empty', ic('folder', 28), h('p', '문서는 팀 멤버만 쓸 수 있어요. 필요한 파일은 메신저로 받아 주세요.')))); return; }
    await load(); locate(); draw();
    searchIn.addEventListener('input', debounce(() => { q = searchIn.value.trim(); drawList(); }, 200));
    const redraw = debounce(async () => { await load(); drawList(); }, 250);
    const offDb = db.onChange(col => { if (col === 'dfolders' || col === 'dfiles' || col === 'dlinks' || col === 'projects') redraw(); });
    const onOver = e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); body.classList.add('drop'); } };
    const onLeave = e => { if (!root.contains(e.relatedTarget)) body.classList.remove('drop'); };
    const onDrop = e => { body.classList.remove('drop'); const fs = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (fs.length) { e.preventDefault(); upload(fs); } };
    root.addEventListener('dragover', onOver); root.addEventListener('dragleave', onLeave); root.addEventListener('drop', onDrop);
    if (me.admin) sync.storageUse().then(rows => { usage = rows; drawUse(); });
    sync.r2On().then(on => { r2 = on; if (root.isConnected) drawUse(); }).catch(() => { });
    if (openId) {   /* 파일 링크로 들어옴: 그 파일이 든 자리로 주소를 바꿔 두고(다시 그릴 때 또 열리지 않게) 한 번만 보여 줌 */
      const f = files.find(x => x.id === openId);
      (await import('../js/nav.js')).swap('#/drive' + (where.parent ? '/d/' + where.parent : where.project ? '/p/' + encodeURIComponent(where.project) : ''));
      if (f) setTimeout(() => { if (root.isConnected) view(f); }, 300); else toast('그 파일은 지워졌거나 볼 수 없어요');
    }
    return () => { offDb(); root.removeEventListener('dragover', onOver); root.removeEventListener('dragleave', onLeave); root.removeEventListener('drop', onDrop); };

    async function load() {
      folders = (await db.list('dfolders')).sort(byName); files = (await db.list('dfiles')).filter(f => f.path).sort(byName);
      links = (await db.list('dlinks')).filter(l => l.exp && l.exp > new Date().toISOString());
      projRecs = (await db.list('projects')).filter(p => p.name && !p.deleted);
      roster = (await db.kvGet('sync:roster', [])).filter(r => r && r.id && r.kind !== 'guest');
      projects = projRecs.map(p => p.name).sort((a, b) => a.localeCompare(b, 'ko'));
    }
    // 주소에서 지금 자리를 읽음: #/drive (맨 위) · #/drive/p/프로젝트 · #/drive/d/폴더 · #/drive/f/파일(그 파일이 든 자리를 열고 미리 보기)
    function locate() {
      const [k, v] = params || [];
      if (k === 'p' && v) where.project = v;   /* 주소 조각은 app.js가 이미 풀어서 줌 */
      else if (k === 'd' && v) { const f = folders.find(x => x.id === v); if (f) { where.project = f.project || ''; where.parent = f.id; } }
      else if (k === 'f' && v) { const f = files.find(x => x.id === v); openId = v; if (f) { where.project = f.project || ''; where.parent = f.parent || ''; } }
    }
    function trail() { const out = []; let id = where.parent, n = 0; while (id && n++ < 30) { const f = folders.find(x => x.id === id); if (!f) break; out.unshift(f); id = f.parent || ''; } return out; }
    function mine(x) { return me.admin || !x.by || x.by === me.name || (me.was || []).includes(x.by); }
    /* 프로젝트 폴더가 누구에게 보이는지 (프로젝트 멤버 설정을 그대로 따름: 팀 전체 / 고른 사람만) */
    function whoOfProj(name) { const po = projRecs.find(x => x.name === name); return po ? (PF.whoText(po, roster) || '팀 전체') : ''; }
    /* 공유 범위 (v1.73.0): 폴더·파일마다. 따라가는 것은 상위 폴더 범위를 그대로 씀 */
    function inheritedVis(folderId = where.parent) { const d = folderId ? folders.find(x => x.id === folderId) : null; return d ? visOf(d) : TEAM; }
    function scopeTag(rec) { return badge(rec.vis) + (rec.own ? ' · 따로' : ''); }
    /* 범위 고르는 창. start: 처음 값, onOk(vis)는 고르고 "정하기"를 눌렀을 때 한 번 */
    function pickScope(start, title, okLabel, onOk) {
      const st = { k: visOf(start).k, p: visOf(start).p || '', m: [...(visOf(start).m || [])] };
      if (st.k === 'project' && !st.p) st.p = projects[0] || '';
      const box = h('div.drv-scope');
      const paint = () => clear(box).append(
        h('div.seg', { role: 'group', 'aria-label': '공유 범위' }, KINDS.map(([k, t]) => h('button' + (st.k === k ? '.on' : ''), { type: 'button', 'aria-pressed': String(st.k === k), onclick: () => { st.k = k; if (k === 'project' && !st.p) st.p = projects[0] || ''; paint(); } }, t))),
        st.k === 'project' ? (projects.length ? h('select.in', { 'aria-label': '프로젝트', onchange: e => { st.p = e.target.value; } }, projects.map(p => h('option', { value: p, selected: p === st.p }, p))) : h('p.faint.small', '프로젝트가 없어요. 먼저 프로젝트를 만들어 주세요.')) : '',
        st.k === 'members' ? h('div.drv-mems', roster.map(r => h('label.drv-mem', h('input', { type: 'checkbox', value: r.id, checked: st.m.includes(r.id), onchange: e => { st.m = e.target.checked ? [...new Set([...st.m, r.id])] : st.m.filter(x => x !== r.id); } }), ' ', r.name))) : '',
        h('p.faint.small', { style: { margin: '6px 0 0' } }, scopeNote(st.k)));
      modal(title, c => {
        paint();
        return h('div', box, h('div.modal-f', h('button.btn.pri', { type: 'button', onclick: () => {
          if (st.k === 'project' && !st.p) { toast('프로젝트를 골라 주세요'); return; }
          if (st.k === 'members' && !st.m.length) { toast('멤버를 한 명 이상 골라 주세요'); return; }
          const vis = cleanVis({ k: st.k, p: st.p, m: st.m }); c(); onOk(vis);
        } }, okLabel)));
      }, { nofocus: true });
    }
    async function changeFolderScope(d) {
      const inh = inheritedVis(d.parent || '');
      pickScope(visOf(d), '폴더 공유 범위', '바꾸기', async vis => {
        try {
          const own = !sameVis(vis, inh), plan = followers(d.id, folders, files);
          let cascade = false;
          if (plan.length) cascade = await confirmBox(`안의 파일 ${plan.length}개도 같이 바꿀까요? (따로 지정한 것은 빼고)`, '같이 바꾸기');
          await db.patch(d.id, { vis, own });
          let fail = 0;
          for (const x of plan) {
            try { if (cascade) await db.patch(x.id, { vis }); else await db.patch(x.id, { own: true }); }   /* 안 바꾸면 지금 범위를 따로 지정한 것으로 남김 */
            catch { fail++; }
          }
          await load(); drawList(); toast(fail ? `바꿨어요. 올린 사람만 바꿀 수 있는 ${fail}개는 그대로예요` : '공유 범위를 바꿨어요');
        } catch (e) { toast(e.message); }
      });
    }
    function changeFileScope(f) {
      const inh = inheritedVis(f.parent || '');
      pickScope(visOf(f), '파일 공유 범위', '바꾸기', async vis => {
        try { await db.patch(f.id, { vis, own: !sameVis(vis, inh) }); await load(); drawList(); toast('공유 범위를 바꿨어요'); } catch (e) { toast(e.message); }
      });
    }
    function inHere(x) { return (x.project || '') === where.project && (x.parent || '') === where.parent; }
    function under(folderId) { const ids = new Set([folderId]); let grew = true; while (grew) { grew = false; for (const f of folders) if (f.parent && ids.has(f.parent) && !ids.has(f.id)) { ids.add(f.id); grew = true; } } return ids; }
    function linkOf(kind, id) { return `${location.origin}${location.pathname}#/drive/${kind}/${kind === 'p' ? encodeURIComponent(id) : id}`; }
    function placeOf(f) { const names = []; let id = f.parent || '', n = 0; while (id && n++ < 30) { const d = folders.find(x => x.id === id); if (!d) break; names.unshift(d.name); id = d.parent || ''; } return [f.project || '공용', ...names].join(' › '); }

    function draw() {
      const tr = trail(), crumbs = h('nav.drv-crumbs', { 'aria-label': '지금 자리' });
      const crumb = (label, to, last) => (last ? h('b', label) : h('a', { href: '#/' + to }, label));
      crumbs.append(crumb('드라이브', 'drive', !where.project && !tr.length));
      if (where.project) crumbs.append(ic('right', 12), crumb(where.project, 'drive/p/' + encodeURIComponent(where.project), !tr.length));
      tr.forEach((f, i) => crumbs.append(ic('right', 12), crumb(f.name, 'drive/d/' + f.id, i === tr.length - 1)));
      clear(body).append(crumbs, h('div.drv-tools', searchIn), workLine, h('div.drv-use'), h('div.drv-list'));
      drawUse(); drawList();
    }
    function drawUse() {
      const el = body.querySelector('.drv-use'); if (!el) return;
      const sum = files.reduce((n, f) => n + (+f.size || 0), 0);
      clear(el).append(h('span', `드라이브에 파일 ${files.length}개 · ${F.fmtSize(sum)}`));
      el.classList.remove('warn');
      const big = files.filter(f => f.store === 'r2').reduce((n, f) => n + (+f.size || 0), 0);
      if (r2 || big) {
        const pct = Math.min(100, Math.round(big / R2_CAP * 100));
        el.append(h('div.drv-bar', { role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': '큰 저장소' }, h('i', { style: { width: Math.max(2, pct) + '%' } })),
          h('span', `큰 저장소 9GB 중 ${F.fmtSize(big)} 사용 (${pct}%) · 한 파일 5GB까지${!r2 ? '. 지금은 연결이 꺼져 있어 새 파일은 서버 저장소로 가요.' : pct >= 80 ? '. 거의 찼어요. 안 쓰는 파일을 지워 주세요.' : ''}`));
        if (r2 && pct >= 80) el.classList.add('warn');
      } else if (me.admin) el.append(h('button.btn.sm.ghost.drv-r2', { type: 'button', onclick: () => r2Help() }, ic('upload', 14), '큰 파일도 올리려면 (큰 저장소 연결)'));
      if (usage) {
        const total = usage.reduce((n, r) => n + (+r.bytes || 0), 0), pct = Math.min(100, Math.round(total / QUOTA * 100));
        el.append(h('div.drv-bar', { role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': '서버 저장 공간' }, h('i', { style: { width: Math.max(2, pct) + '%' } })),
          h('span', `서버 저장 공간 1GB 중 ${F.fmtSize(total)} 사용 (${pct}%)${pct >= 80 ? '. 거의 찼어요. 안 쓰는 파일을 지우거나 큰 저장소를 연결해 주세요.' : ''}`));
        if (pct >= 80 && !r2) el.classList.add('warn');
      }
    }
    function drawList() {
      const list = body.querySelector('.drv-list'); if (!list) return; clear(list);
      if (q) {
        const hit = files.filter(f => (f.name || '').toLowerCase().includes(q.toLowerCase()));
        list.append(h('p.drv-sec', hit.length ? `찾은 파일 ${hit.length}개` : '찾는 파일이 없어요.'), hit.length ? h('div.card.drv-card', hit.map(f => fileRow(f, true))) : '');
        return;
      }
      const atRoot = !where.project && !where.parent;
      const fs = folders.filter(inHere), ff = files.filter(inHere);
      if (atRoot && projects.length) list.append(h('p.drv-sec', '프로젝트'), h('div.card.drv-card', projects.map(p => { const n = files.filter(f => (f.project || '') === p).length; return row('folder', p, [n ? `파일 ${n}개` : '비어 있음', whoOfProj(p)].filter(Boolean).join(' · '), () => go('drive/p/' + encodeURIComponent(p)), () => share({ kind: 'p', id: p, name: p })); })));
      if (atRoot) list.append(h('p.drv-sec', '공용'));
      if (!fs.length && !ff.length) { list.append(h('div.card', h('div.empty', ic('upload', 26), h('p', atRoot ? '아직 올린 파일이 없어요. 올리기를 누르거나 파일을 여기로 끌어다 놓으세요.' : '이 폴더는 비어 있어요. 올리기를 누르거나 파일을 여기로 끌어다 놓으세요.')))); return; }
      list.append(h('div.card.drv-card', fs.map(d => { const ids = under(d.id), n = files.filter(f => ids.has(f.parent || '')).length; return row('folder', d.name, [n ? `파일 ${n}개` : '비어 있음', scopeTag(d), d.by].filter(Boolean).join(' · '), () => go('drive/d/' + d.id), () => folderMenu(d)); }), ff.map(f => fileRow(f))));
    }
    function row(icon, name, sub, onOpen, onMore, thumb) {
      return h('div.drv-row', h('button.drv-main', { type: 'button', onclick: onOpen }, thumb ? h('img.drv-thumb', { src: thumb, alt: '' }) : h('span.drv-thumb', ic(icon, 20)), h('span.grow', h('b', name), h('span.faint.tiny', sub))),
        h('button.btn.icon.ghost', { type: 'button', 'aria-label': `${name} 메뉴`, onclick: onMore }, ic('more', 16)));
    }
    function fileRow(f, withPlace) {
      const n = links.filter(l => l.file === f.id).length;
      const el = row(ICON[kindOf(f)], f.name, [F.fmtSize(+f.size || 0), scopeTag(f), f.by, fmtDate(db.dayOf(f.createdAt || '')), withPlace ? placeOf(f) : '', n ? '바깥 링크 켜짐' : ''].filter(Boolean).join(' · '), () => view(f), () => fileMenu(f), f.thumb);
      el.dataset.id = f.id; if (f.id === openId) el.classList.add('hit');
      return el;
    }
    function act(icon, label, sub, fn) { return h('button.talk-act', { type: 'button', onclick: fn }, ic(icon, 16), h('span.grow', h('b', label), sub ? h('span.faint.tiny', sub) : null)); }
    function ask(title, value, label, okLabel, onOk) {
      modal(title, c => { const inp = h('input.in', { value: value || '', maxlength: 80, 'aria-label': label, placeholder: label });
        setTimeout(() => { inp.focus(); inp.select(); }, 60);
        return h('form', { onsubmit: async e => { e.preventDefault(); const v = inp.value.trim(); if (!v) { inp.focus(); return; } try { await onOk(v); c(); } catch (err) { toast(err.message); } } }, inp, h('div.modal-f', h('button.btn.pri', { type: 'submit' }, okLabel))); }, { nofocus: true });
    }

    // ── 폴더 ──
    function newFolder() {
      modal('새 폴더', c => { const inp = h('input.in', { value: '', maxlength: 80, 'aria-label': '폴더 이름', placeholder: '폴더 이름' });
        setTimeout(() => inp.focus(), 60);
        return h('form', { onsubmit: e => { e.preventDefault(); const name = inp.value.trim(); if (!name) { inp.focus(); return; }
          if (folders.some(f => inHere(f) && f.name === name)) { toast('같은 이름의 폴더가 있어요'); return; }
          c(); const inh = inheritedVis();   /* 다음 창에서 범위를 고르고 만듦 */
          pickScope(inh, '폴더 공유 범위', '만들기', async vis => { try { await db.put('dfolders', { name, parent: where.parent, project: where.project, team: 'team-main', vis, own: !sameVis(vis, inh) }); await load(); drawList(); toast('폴더를 만들었어요'); } catch (err) { toast(err.message); } }); } }, inp, h('div.modal-f', h('button.btn.pri', { type: 'submit' }, '다음'))); }, { nofocus: true });
    }
    function folderMenu(d) {
      modal(d.name, c => h('div.talk-menu',
        act('send', '메신저로 공유', '팀 방이나 팀원에게 카드로 올려요', async () => { c(); (await import('../js/share.js')).open('folder', d); }),
        act('link', '공유 링크 복사', '로그인한 팀원이 이 폴더를 바로 열어요', () => { c(); share({ kind: 'd', id: d.id, name: d.name }); }),
        mine(d) ? act('eye', '공유 범위 바꾸기', label(d.vis, roster) + (d.own ? ' · 따로 지정' : ' · 위 폴더를 따라감'), () => { c(); changeFolderScope(d); }) : null,
        mine(d) && d.own ? act('folder', '위 폴더 범위 따라가기', '안의 것은 그대로 두고 이 폴더만 따라가요', async () => { c(); const pv = inheritedVis(d.parent || ''); try { await db.patch(d.id, { vis: pv, own: false }); await load(); drawList(); toast('위 폴더 범위를 따라가요'); } catch (e) { toast(e.message); } }) : null,
        mine(d) ? act('edit', '이름 바꾸기', '', () => { c(); ask('폴더 이름 바꾸기', d.name, '폴더 이름', '바꾸기', async name => { await db.patch(d.id, { name }); await load(); draw(); }); }) : null,
        mine(d) ? act('trash', '폴더 지우기', '비어 있는 폴더만 지울 수 있어요', async () => { c(); const ids = under(d.id); if (files.some(f => ids.has(f.parent || '')) || folders.some(f => f.parent === d.id)) { toast('안에 든 파일과 폴더를 먼저 지우거나 옮겨 주세요'); return; } try { await db.remove(d.id); await load(); drawList(); toast('폴더를 지웠어요'); } catch (e) { toast(e.message); } }) : null), { nofocus: true });
    }

    // ── 올리기 ──
    /* 올리기 전에 범위를 고른 뒤 파일을 고름 (끌어다 놓으면 지금 폴더의 범위를 따름) */
    function pick() { const inh = inheritedVis(); pickScope(inh, '올릴 파일의 공유 범위', '파일 고르기', async vis => { const fs = await pickFile('', true); if (fs && fs.length) upload(fs, { vis, own: !sameVis(vis, inh) }); }); }
    /* 올리기는 한 줄로 선다: 올라가는 중에 새로 고르면 뒤에 붙고, 앞의 것은 그대로 끝까지 올라감. 파일마다 자기 줄만 그림 */
    function upload(list, scope) {
      const sc = scope || { vis: inheritedVis(), own: false };
      const made = [...list].map(file => ({ id: ++jobSeq, file, name: file.name, size: file.size, status: 'wait', pct: 0, msg: '', scope: sc }));
      jobs.push(...made); drawJobs();
      window.__busy = (window.__busy || 0) + 1;   /* 끝날 때까지 새 버전으로 바꾸지 않음 (app.js) */
      const job = upQueue.then(() => runJobs(made)).catch(() => { }).finally(() => { window.__busy = Math.max(0, (window.__busy || 1) - 1); }); upQueue = job; return job;
    }
    function drawJobs() {
      const running = jobs.filter(j => j.status === 'run').length, waiting = jobs.filter(j => j.status === 'wait').length, done = jobs.filter(j => j.status === 'done').length;
      for (const [id, row] of jobRows) if (!jobs.some(j => j.id === id)) { row.el.remove(); jobRows.delete(id); }
      if (!jobs.length) { workLine.classList.add('hide'); return; }
      workLine.classList.remove('hide');
      jobHead.textContent = `올리는 중 ${running} · 대기 ${waiting} · 완료 ${done}/${jobs.length}`;
      for (const j of jobs) {
        let row = jobRows.get(j.id);
        if (!row) { row = { el: h('div.drv-job', h('div.drv-job-t', h('b.drv-job-n'), h('span.drv-job-s')), h('div.drv-jbar', h('i'))) }; row.n = row.el.querySelector('.drv-job-n'); row.s = row.el.querySelector('.drv-job-s'); row.i = row.el.querySelector('.drv-jbar i'); jobRows.set(j.id, row); }
        row.n.textContent = j.name; row.i.style.width = `${Math.round((j.status === 'done' ? 1 : j.pct) * 100)}%`;
        row.s.textContent = { wait: '대기 중', run: `올리는 중 ${Math.round(j.pct * 100)}%`, done: '완료', fail: j.msg || '못 올렸어요' }[j.status];
        workLine.append(row.el);
      }
    }
    function scheduleJobs() { if (!jobsRaf) jobsRaf = requestAnimationFrame(() => { jobsRaf = 0; drawJobs(); }); }
    async function runJobs(made) {
      busy(upBtn, true, '올리는 중');
      r2 = await sync.r2On().catch(() => false);   /* 큰 저장소가 켜져 있으면 새 파일은 그쪽으로 */
      let used = files.filter(f => (f.store === 'r2') === r2).reduce((n, f) => n + (+f.size || 0), 0);
      let ok = 0, fail = '', sent = false, stop = false;
      for (const j of made) {
        const file = j.file;
        if (stop) { j.status = 'fail'; j.msg = fail; scheduleJobs(); continue; }
        j.status = 'run'; j.pct = 0; drawJobs();
        if (file.size > (r2 ? R2_MAX : MAX)) { j.status = 'fail'; j.msg = `${r2 ? '5GB' : '50MB'}보다 커서 올릴 수 없어요 (이 파일 ${(file.size / 1e9).toFixed(1)}GB)`; fail = j.msg; drawJobs(); continue; }
        if (!file.size) { j.status = 'fail'; j.msg = '빈 파일이거나 폴더예요'; fail = `${file.name}: ${j.msg}`; drawJobs(); continue; }
        if (used + file.size > (r2 ? R2_CAP : QUOTA * .9)) { j.status = 'fail'; j.msg = r2 ? `공유 드라이브가 꽉 찼어요 (9GB 중 ${(used / 1e9).toFixed(1)}GB 사용). 파일을 지우거나 관리자에게 알려 주세요` : '서버 저장 공간이 거의 찼어요. 안 쓰는 파일을 지워 주세요'; fail = j.msg; drawJobs(); stop = true; continue; }
        let path = '', undo = '';
        try {
          let thumb = ''; const sm = /^image\//.test(file.type || '') ? await F.shrink(file, { max: 320, q: .7 }).catch(() => null) : null; if (sm && sm.blob.size <= 60 * 1024) thumb = await dataUrl(sm.blob);
          if (r2) { const up = await sync.r2Put(file, file.name, p => { j.pct = p; scheduleJobs(); }); path = up.path; undo = up.undo; sent = true; }
          else path = await sync.drivePut(file, file.name, p => { j.pct = p; scheduleJobs(); });
          await db.put('dfiles', { name: file.name, size: file.size, type: file.type || '', parent: where.parent, project: where.project, path, thumb, team: 'team-main', vis: j.scope.vis, own: j.scope.own, ...(r2 ? { store: 'r2' } : {}) });
          used += file.size; ok++; j.status = 'done'; j.pct = 1; drawJobs();
        } catch (e) {
          j.status = 'fail'; j.msg = e.message; fail = `${file.name}: ${e.message}`; drawJobs();
          if (r2) sync.r2Undo(undo || e.undo); else if (path) sync.driveDel([path]).catch(() => { });
          if (/로그인|서버 설정|이 계정|연결되지/.test(e.message)) stop = true;
        }
      }
      busy(upBtn, false);
      if (sent) sync.syncNow().catch(() => { });   /* 큰 저장소 파일은 기록이 서버에 닿아야 열리고 공유됨 */
      if (!jobs.some(j => j.status === 'wait' || j.status === 'run')) { jobs.length = 0; drawJobs(); }
      toast(ok ? `${ok}개를 올렸어요.${fail ? ' 일부는 못 올렸어요: ' + fail : ''}` : (fail || '올리지 못했어요'));
      await load(); drawUse(); drawList();
      if (me.admin) sync.storageUse().then(rows => { usage = rows; drawUse(); });
    }

    // ── 파일 ──
    // 미리 보기 창: 사진·영상·소리는 바로, 그 밖은 이름과 단추. 내려받기·새 창 단추는 주소가 준비되면 눌러짐(누르는 순간에 여는 것이라 막히지 않음)
    function view(f) {
      const k = kindOf(f), stage = h('div.drv-stage', h('span.spin'));
      const dl = h('a.btn', { 'aria-disabled': 'true' }, ic('download', 14), '내려받기'), openA = h('a.btn', { target: '_blank', rel: 'noopener', 'aria-disabled': 'true' }, ic('eye', 14), '새 창에서 열기');
      sync.driveFileUrl(f, 3600).then(u => {
        openA.href = u; openA.removeAttribute('aria-disabled');
        if (k === 'image') stage.replaceChildren(h('img', { src: u, alt: f.name, title: '크게 보기', style: { cursor: 'zoom-in' }, onclick: () => import('../js/viewer.js').then(V => V.images([{ src: u, alt: f.name }], 0, { onSave: () => save(f) })) }));
        else if (k === 'pdf') { stage.classList.add('drv-pdf'); import('../js/viewer.js').then(V => V.pdfInto(stage, u)); }   /* PDF.js로 바로 넘겨 보기 */
        else if (k === 'video') stage.replaceChildren(h('video', { src: u, controls: true, playsinline: true, preload: 'metadata' }));
        else if (k === 'audio') stage.replaceChildren(h('audio', { src: u, controls: true }));
        else stage.replaceChildren(h('div.drv-noprev', ic(ICON[k], 30), h('p', '이 파일은 내려받아서 열어요.')));
      }).catch(e => stage.replaceChildren(h('div.drv-noprev', ic('file', 30), h('p', e.message))));
      sync.driveFileUrl(f, 3600, f.name).then(u => { dl.href = u; dl.removeAttribute('aria-disabled'); }).catch(() => { });
      modal(f.name, c => h('div.drv-view', stage,
        h('p.faint.tiny', { style: { margin: 0 } }, [F.fmtSize(+f.size || 0), f.by, fmtDate(db.dayOf(f.createdAt || '')), placeOf(f)].filter(Boolean).join(' · ')),
        h('div.modal-f', dl, k === 'image' || k === 'pdf' || k === 'file' ? openA : null, h('button.btn.pri', { type: 'button', onclick: () => { c(); share({ kind: 'f', id: f.id, name: f.name, file: f }); } }, ic('link', 14), '공유 링크 복사'))), { wide: true, nofocus: true });
    }
    async function save(f) { try { const u = await sync.driveFileUrl(f, 300, f.name); const a = h('a', { href: u }); document.body.append(a); a.click(); a.remove(); } catch (e) { toast(e.message); } }
    function fileMenu(f) {
      modal(f.name, c => h('div.talk-menu',
        act('eye', '열기', '', () => { c(); view(f); }),
        act('download', '내려받기', '', () => { c(); save(f); }),
        act('send', '메신저로 공유', '팀 방이나 팀원에게 카드로 올려요', async () => { c(); (await import('../js/share.js')).open('file', f); }),
        act('link', '공유 링크 복사', '팀 전용 또는 기한 있는 바깥 링크', () => { c(); share({ kind: 'f', id: f.id, name: f.name, file: f }); }),
        mine(f) ? act('edit', '이름 바꾸기', '', () => { c(); ask('파일 이름 바꾸기', f.name, '파일 이름', '바꾸기', async name => { await db.patch(f.id, { name }); await load(); drawList(); }); }) : null,
        mine(f) ? act('folder', '다른 폴더로 옮기기', '', () => { c(); moveTo(f); }) : null,
        mine(f) ? act('eye', '공유 범위 바꾸기', label(f.vis, roster) + (f.own ? ' · 따로 지정' : ' · 폴더를 따라감'), () => { c(); changeFileScope(f); }) : null,
        mine(f) && f.own ? act('folder', '폴더 범위 따라가기', '이 파일을 위 폴더 범위에 맞춰요', async () => { c(); const pv = inheritedVis(f.parent || ''); try { await db.patch(f.id, { vis: pv, own: false }); await load(); drawList(); toast('폴더 범위를 따라가요'); } catch (e) { toast(e.message); } }) : null,
        mine(f) ? act('trash', '지우기', '팀 모두에게서 사라지고 되돌릴 수 없어요', () => { c(); drop(f); }) : null), { nofocus: true });
    }
    function moveTo(f) {
      const dests = [{ label: '공용', project: '', parent: '' }, ...projects.map(p => ({ label: p, project: p, parent: '' })), ...folders.map(d => ({ label: placeOf(d) + ' › ' + d.name, project: d.project || '', parent: d.id }))].filter(d => !(d.project === (f.project || '') && d.parent === (f.parent || '')));
      modal('어디로 옮길까요', c => h('div.talk-menu', dests.length ? dests.map(d => act('folder', d.label, '', async () => { try { const dv = d.parent ? inheritedVis(d.parent) : TEAM; await db.patch(f.id, f.own ? { project: d.project, parent: d.parent } : { project: d.project, parent: d.parent, vis: dv }); c(); await load(); drawList(); toast(`${d.label}(으)로 옮겼어요`); } catch (e) { toast(e.message); } })) : h('div.empty', '옮길 다른 폴더가 없어요. 먼저 폴더를 만들어 주세요.')), { nofocus: true });
    }
    async function drop(f) {
      if (!(await confirmBox(`"${f.name}" 파일을 지울까요? 팀 모두에게서 사라지고 되돌릴 수 없어요.`, '지우기'))) return;
      try {
        if (f.store === 'r2') { try { await sync.driveFileDel(f); } catch (e) { if (e.r2 !== 'gone' && e.r2 !== 'off') throw e; } }   /* 큰 저장소 파일은 알맹이부터: 지워도 되는 사람인지 서버가 기록을 보고 가름 */
        await db.remove(f.id); for (const l of (await db.list('dlinks')).filter(x => x.file === f.id)) await db.remove(l.id);
        if (f.store !== 'r2') sync.driveDel([f.path]).catch(() => { });
        await load(); drawUse(); drawList(); toast('지웠어요');
      } catch (e) { toast(e.message); }
    }

    // 관리자에게만: 큰 저장소를 붙이는 순서 (열쇠는 관리자가 직접 넣음. 앱·채팅에는 적지 않음)
    function r2Help() {
      const step = (n, t, d) => h('div.drv-step', h('b', `${n}. ${t}`), h('span.faint.small', d));
      modal('큰 저장소 연결', c => h('div.drv-help',
        h('p.small', { style: { margin: 0 } }, '지금은 서버 무료 공간(1GB, 한 파일 50MB)만 써요. Cloudflare R2를 연결하면 한 파일 5GB, 모두 9GB까지 올릴 수 있어요. 무료 범위(10GB)를 넘지 않게 앱이 9GB에서 막아요.'),
        step(1, 'Cloudflare 가입 · R2 켜기', '가입할 때 결제 수단을 물어볼 수 있어요. 10GB까지는 요금이 없어요.'),
        step(2, '버킷 만들기', '이름은 somer-drive 처럼 정하고, 설정의 CORS에 안내받은 내용을 붙여 넣어요.'),
        step(3, 'API 토큰 만들기', '권한은 Object Read & Write, 그 버킷만. 나오는 열쇠 두 개는 한 번만 보여요.'),
        step(4, 'Supabase에 열쇠 넣기', 'Edge Functions › Secrets 에 네 가지 값을 직접 붙여 넣어요.'),
        h('p.faint.tiny', { style: { margin: 0 } }, '열쇠는 채팅이나 앱에 적지 말고 Supabase 화면에만 넣어 주세요. 연결되면 이 화면에 큰 저장소 사용량이 보여요.'),
        h('div.modal-f', h('a.btn', { href: 'https://github.com/hchishj-alt/hajin-assistant/blob/main/docs/DRIVE-R2.md', target: '_blank', rel: 'noopener' }, ic('book', 14), '자세한 순서 보기'), h('button.btn.pri', { type: 'button', onclick: async e => { const b = e.currentTarget; busy(b, true, '확인 중'); r2 = await sync.r2On(true).catch(() => false); busy(b, false); if (r2) { c(); drawUse(); toast('큰 저장소가 연결됐어요'); } else toast('아직 연결되지 않았어요'); } }, '연결됐는지 확인'))), { nofocus: true });
    }

    // ── 공유 링크: 팀 전용(로그인한 팀원만) / 바깥용(기한이 지나면 저절로 막힘, 언제든 끊을 수 있음) ──
    function share(t) {
      const f = t.file || null;
      modal('공유 링크', c => {
        const box = h('div.drv-share'); let days = 7;
        paint();
        return box;
        function copyBox(url, note) {
          const inp = h('input.in', { value: url, readOnly: true, 'aria-label': '공유 링크', onfocus: e => e.target.select() });
          return h('div.drv-link', h('p.small', { style: { margin: '0 0 6px' } }, note), h('div.row', { style: { gap: '6px' } }, inp, h('button.btn.pri', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요'); } catch { inp.focus(); inp.select(); toast('길게 눌러 복사해 주세요'); } } }, ic('copy', 14), '복사')));
        }
        function paint(made) {
          const mineLinks = f ? links.filter(l => l.file === f.id) : [];
          clear(box).append(
            h('p.drv-share-n', t.name),
            t.kind === 'p' ? h('div.drv-opt', h('b', '누가 볼 수 있나요'), h('span.faint.tiny', `${whoOfProj(t.id)} 볼 수 있어요. 멤버를 바꾸면 빠진 사람의 기기에서는 이 프로젝트와 안의 것이 사라져요.`),
              h('button.btn', { type: 'button', onclick: () => { const po = projRecs.find(x => x.name === t.id); c(); if (po) PF.editProject(po, { onDone: () => { load().then(() => drawList()); } }); } }, '누가 보는지 바꾸기')) : '',
            h('div.drv-opt', h('b', '팀 전용 링크'), h('span.faint.tiny', '로그인한 팀원만 열 수 있어요. 기한이 없어요.'),
              h('button.btn', { type: 'button', onclick: async () => { const u = linkOf(t.kind, t.id); try { await navigator.clipboard.writeText(u); toast('팀 전용 링크를 복사했어요'); } catch { paint({ url: u, note: '팀 전용 링크예요. 아래 주소를 복사해 주세요.' }); } } }, ic('link', 14), '팀 전용 링크 복사')),
            f && visOf(f).k !== 'team' ? h('p.faint.tiny', { style: { margin: 0 } }, `이 파일은 "${label(f.vis, roster)}"이라서 바깥 링크를 만들 수 없어요. 범위를 팀 전체로 바꾸면 만들 수 있어요.`) : f ? h('div.drv-opt', h('b', '바깥 공유 링크'), h('span.faint.tiny', '주소를 아는 사람은 로그인 없이 받을 수 있어요. 기한이 지나면 저절로 막혀요.'),
              h('div.seg', { role: 'group', 'aria-label': '기한' }, DAYS.map(n => h('button' + (n === days ? '.on' : ''), { type: 'button', 'aria-pressed': String(n === days), onclick: () => { days = n; paint(); } }, `${n}일`))),
              h('button.btn.pri', { type: 'button', onclick: async e => { const btn = e.currentTarget; busy(btn, true, '만드는 중'); try { const exp = new Date(Date.now() + days * 86400000).toISOString(); let url;
                if (f.store === 'r2') { const l = await db.put('dlinks', { file: f.id, days, exp, key: newKey(), team: 'team-main' }); await sync.syncNow().catch(() => { }); url = outLink(l); }   /* 큰 저장소 파일: 링크 기록의 번호와 열쇠로 여는 주소. 하나씩 끊을 수 있음 */
                else { url = await sync.driveUrl(f.path, days * 86400); await db.put('dlinks', { file: f.id, days, exp, team: 'team-main' }); }
                await load(); drawList(); let copied = false; try { await navigator.clipboard.writeText(url); copied = true; } catch { } paint({ url, note: `${copied ? '복사했어요. ' : ''}${fmtDate(db.dayOf(exp))}까지 열려요.` }); } catch (err) { busy(btn, false); toast(err.message); } } }, ic('globe', 14), `${days}일짜리 링크 만들기`)) : h('p.faint.tiny', { style: { margin: 0 } }, '바깥 공유 링크는 파일마다 만들 수 있어요. 폴더는 팀 전용 링크만 돼요.'),
            made ? copyBox(made.url, made.note) : '',
            mineLinks.length ? h('div.drv-opt', h('b', `켜져 있는 바깥 링크 ${mineLinks.length}개`), ...mineLinks.map(l => l.key && f.store === 'r2'
              ? h('div.drv-lk', h('span.faint.tiny.grow', `${l.by || '팀원'} 님이 만듦 · ${fmtDate(db.dayOf(l.exp))}까지`),
                h('button.btn.sm', { type: 'button', onclick: async () => { const u = outLink(l); try { await navigator.clipboard.writeText(u); toast('링크를 복사했어요'); } catch { paint({ url: u, note: '아래 주소를 복사해 주세요.' }); } } }, ic('copy', 14), '복사'),
                h('button.btn.sm.ghost', { type: 'button', onclick: async () => { try { await db.remove(l.id); sync.syncNow().catch(() => { }); await load(); drawList(); toast('그 링크를 끊었어요'); paint(); } catch (err) { toast(err.message); } } }, '끊기'))
              : h('span.faint.tiny', `${l.by || '팀원'} 님이 만듦 · ${fmtDate(db.dayOf(l.exp))}까지`)),
              mine(f) ? h('button.btn', { type: 'button', onclick: async e => { const btn = e.currentTarget; if (!(await confirmBox('이 파일의 바깥 링크를 모두 끊을까요? 이미 보낸 주소로는 더 못 열어요.', '끊기'))) return; busy(btn, true, '끊는 중'); try { if (f.store !== 'r2') { const to = await sync.driveMove(f.path, f.name); await db.patch(f.id, { path: to }); f.path = to; } for (const l of (await db.list('dlinks')).filter(x => x.file === f.id)) await db.remove(l.id); if (f.store === 'r2') await sync.syncNow().catch(() => { }); await load(); drawList(); toast('바깥 링크를 모두 끊었어요'); paint(); } catch (err) { busy(btn, false); toast(err.message); } } }, ic('trash', 14), '바깥 링크 모두 끊기') : h('span.faint.tiny', '끊기는 올린 사람과 관리자만 할 수 있어요.')) : '');
        }
      }, { nofocus: true });
    }
  },
};

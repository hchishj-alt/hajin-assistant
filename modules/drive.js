// 공유 드라이브: 팀이 같이 쓰는 파일 칸. 공용 + 프로젝트마다 폴더, 그 안에 폴더를 만들어 올리고, 미리 보고, 내려받고, 공유 링크를 복사함
// (11/29 하진: "드라이브에 올리고 공유용 링크 복사할 수 있어야"). 목록은 팀 공유 기록(dfolders·dfiles·dlinks), 파일 알맹이는 서버 저장소 drive.
// 지금은 서버 무료 공간(1GB) 안에서 한 파일 50MB까지. 큰 저장소(Cloudflare)를 붙이면 큰 파일은 그쪽으로 보냄.
import { h, ic, clear, toast, head, modal, confirmBox, pickFile, busy, fmtDate, debounce } from '../js/ui.js';
import * as db from '../js/db.js';
import * as F from '../js/files.js';
import { go } from '../js/app.js';

const MAX = 50 * 1024 * 1024, QUOTA = 1024 * 1024 * 1024;
const kindOf = f => { const t = f.type || '', n = (f.name || '').toLowerCase(); return /^image\//.test(t) ? 'image' : /^video\//.test(t) ? 'video' : /^audio\//.test(t) ? 'audio' : (/pdf/.test(t) || /\.pdf$/.test(n)) ? 'pdf' : 'file'; };
const ICON = { image: 'image', video: 'film', audio: 'mic', pdf: 'file', file: 'file' };
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'ko');
const dataUrl = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => res(''); r.readAsDataURL(blob); });
const DAYS = [1, 7, 30];

export default {
  async render(root, params) {
    const sync = await import('../js/sync.js'), A = await import('../js/admin.js');
    const me = await A.who(), meM = await sync.me();
    const body = h('div.drv'), workLine = h('div.drv-work.hide', { role: 'status' });
    const newBtn = h('button.btn.sm', { type: 'button', onclick: () => newFolder() }, ic('folder', 14), '새 폴더');
    const upBtn = h('button.btn.sm.pri', { type: 'button', onclick: () => pick() }, ic('upload', 14), '올리기');
    const searchIn = h('input.in', { type: 'search', placeholder: '파일 이름으로 찾기', 'aria-label': '드라이브에서 찾기' });
    const where = { project: '', parent: '' };
    let folders = [], files = [], links = [], projects = [], q = '', usage = null, openId = '';
    root.append(head('공유 드라이브', '팀이 같이 쓰는 파일 보관함이에요.', meM && !me.guest ? newBtn : null, meM && !me.guest ? upBtn : null), body);
    if (!meM) { body.append(h('div.card', h('div.empty', ic('folder', 28), h('p', '멤버 코드로 로그인하면 팀 드라이브를 쓸 수 있어요.'), h('a.btn.pri', { href: '#/settings/sync', style: { marginTop: '10px' } }, '로그인하러 가기')))); return; }
    if (me.guest) { body.append(h('div.card', h('div.empty', ic('folder', 28), h('p', '공유 드라이브는 팀 멤버만 쓸 수 있어요. 필요한 파일은 메신저로 받아 주세요.')))); return; }
    await load(); locate(); draw();
    searchIn.addEventListener('input', debounce(() => { q = searchIn.value.trim(); drawList(); }, 200));
    const redraw = debounce(async () => { await load(); drawList(); }, 250);
    const offDb = db.onChange(col => { if (col === 'dfolders' || col === 'dfiles' || col === 'dlinks' || col === 'projects') redraw(); });
    const onOver = e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); body.classList.add('drop'); } };
    const onLeave = e => { if (!root.contains(e.relatedTarget)) body.classList.remove('drop'); };
    const onDrop = e => { body.classList.remove('drop'); const fs = [...((e.dataTransfer && e.dataTransfer.files) || [])]; if (fs.length) { e.preventDefault(); upload(fs); } };
    root.addEventListener('dragover', onOver); root.addEventListener('dragleave', onLeave); root.addEventListener('drop', onDrop);
    if (me.admin) sync.storageUse().then(rows => { usage = rows; drawUse(); });
    if (openId) {   /* 파일 링크로 들어옴: 그 파일이 든 자리로 주소를 바꿔 두고(다시 그릴 때 또 열리지 않게) 한 번만 보여 줌 */
      const f = files.find(x => x.id === openId);
      (await import('../js/nav.js')).swap('#/drive' + (where.parent ? '/d/' + where.parent : where.project ? '/p/' + encodeURIComponent(where.project) : ''));
      if (f) setTimeout(() => { if (root.isConnected) view(f); }, 300); else toast('그 파일은 지워졌거나 볼 수 없어요');
    }
    return () => { offDb(); root.removeEventListener('dragover', onOver); root.removeEventListener('dragleave', onLeave); root.removeEventListener('drop', onDrop); };

    async function load() {
      folders = (await db.list('dfolders')).sort(byName); files = (await db.list('dfiles')).filter(f => f.path).sort(byName);
      links = (await db.list('dlinks')).filter(l => l.exp && l.exp > new Date().toISOString());
      projects = (await db.list('projects')).map(p => p.name).filter(Boolean).sort((a, b) => a.localeCompare(b, 'ko'));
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
      if (usage) {
        const total = usage.reduce((n, r) => n + (+r.bytes || 0), 0), pct = Math.min(100, Math.round(total / QUOTA * 100));
        el.append(h('div.drv-bar', { role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': '서버 저장 공간' }, h('i', { style: { width: Math.max(2, pct) + '%' } })),
          h('span', `서버 저장 공간 1GB 중 ${F.fmtSize(total)} 사용 (${pct}%)${pct >= 80 ? '. 거의 찼어요. 안 쓰는 파일을 지우거나 큰 저장소를 연결해 주세요.' : ''}`));
        if (pct >= 80) el.classList.add('warn');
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
      if (atRoot && projects.length) list.append(h('p.drv-sec', '프로젝트'), h('div.card.drv-card', projects.map(p => { const n = files.filter(f => (f.project || '') === p).length; return row('folder', p, n ? `파일 ${n}개` : '비어 있음', () => go('drive/p/' + encodeURIComponent(p)), () => share({ kind: 'p', id: p, name: p })); })));
      if (atRoot) list.append(h('p.drv-sec', '공용'));
      if (!fs.length && !ff.length) { list.append(h('div.card', h('div.empty', ic('upload', 26), h('p', atRoot ? '아직 올린 파일이 없어요. 올리기를 누르거나 파일을 여기로 끌어다 놓으세요.' : '이 폴더는 비어 있어요. 올리기를 누르거나 파일을 여기로 끌어다 놓으세요.')))); return; }
      list.append(h('div.card.drv-card', fs.map(d => { const ids = under(d.id), n = files.filter(f => ids.has(f.parent || '')).length; return row('folder', d.name, [n ? `파일 ${n}개` : '비어 있음', d.by].filter(Boolean).join(' · '), () => go('drive/d/' + d.id), () => folderMenu(d)); }), ff.map(f => fileRow(f))));
    }
    function row(icon, name, sub, onOpen, onMore, thumb) {
      return h('div.drv-row', h('button.drv-main', { type: 'button', onclick: onOpen }, thumb ? h('img.drv-thumb', { src: thumb, alt: '' }) : h('span.drv-thumb', ic(icon, 20)), h('span.grow', h('b', name), h('span.faint.tiny', sub))),
        h('button.btn.icon.ghost', { type: 'button', 'aria-label': `${name} 메뉴`, onclick: onMore }, ic('more', 16)));
    }
    function fileRow(f, withPlace) {
      const n = links.filter(l => l.file === f.id).length;
      const el = row(ICON[kindOf(f)], f.name, [F.fmtSize(+f.size || 0), f.by, fmtDate(db.dayOf(f.createdAt || '')), withPlace ? placeOf(f) : '', n ? '바깥 링크 켜짐' : ''].filter(Boolean).join(' · '), () => view(f), () => fileMenu(f), f.thumb);
      el.dataset.id = f.id; if (f.id === openId) el.classList.add('hit');
      return el;
    }
    function act(icon, label, sub, fn) { return h('button.talk-act', { type: 'button', onclick: fn }, ic(icon, 16), h('span.grow', h('b', label), sub ? h('span.faint.tiny', sub) : null)); }
    function setWork(t) { workLine.textContent = t; workLine.classList.toggle('hide', !t); }
    function ask(title, value, label, okLabel, onOk) {
      modal(title, c => { const inp = h('input.in', { value: value || '', maxlength: 80, 'aria-label': label, placeholder: label });
        setTimeout(() => { inp.focus(); inp.select(); }, 60);
        return h('form', { onsubmit: async e => { e.preventDefault(); const v = inp.value.trim(); if (!v) { inp.focus(); return; } try { await onOk(v); c(); } catch (err) { toast(err.message); } } }, inp, h('div.modal-f', h('button.btn.pri', { type: 'submit' }, okLabel))); }, { nofocus: true });
    }

    // ── 폴더 ──
    function newFolder() {
      ask('새 폴더', '', '폴더 이름', '만들기', async name => {
        if (folders.some(f => inHere(f) && f.name === name)) throw new Error('같은 이름의 폴더가 있어요');
        await db.put('dfolders', { name, parent: where.parent, project: where.project, team: 'team-main' }); await load(); drawList(); toast('폴더를 만들었어요');
      });
    }
    function folderMenu(d) {
      modal(d.name, c => h('div.talk-menu',
        act('link', '공유 링크 복사', '로그인한 팀원이 이 폴더를 바로 열어요', () => { c(); share({ kind: 'd', id: d.id, name: d.name }); }),
        mine(d) ? act('edit', '이름 바꾸기', '', () => { c(); ask('폴더 이름 바꾸기', d.name, '폴더 이름', '바꾸기', async name => { await db.patch(d.id, { name }); await load(); draw(); }); }) : null,
        mine(d) ? act('trash', '폴더 지우기', '비어 있는 폴더만 지울 수 있어요', async () => { c(); const ids = under(d.id); if (files.some(f => ids.has(f.parent || '')) || folders.some(f => f.parent === d.id)) { toast('안에 든 파일과 폴더를 먼저 지우거나 옮겨 주세요'); return; } try { await db.remove(d.id); await load(); drawList(); toast('폴더를 지웠어요'); } catch (e) { toast(e.message); } }) : null), { nofocus: true });
    }

    // ── 올리기 ──
    async function pick() { const fs = await pickFile('', true); if (fs && fs.length) upload(fs); }
    async function upload(list) {
      const fs = [...list]; let used = files.reduce((n, f) => n + (+f.size || 0), 0), ok = 0, fail = '';
      busy(upBtn, true, '올리는 중');
      for (const [i, file] of fs.entries()) {
        if (file.size > MAX) { fail = `${file.name}: 50MB보다 커서 올릴 수 없어요`; continue; }
        if (!file.size) { fail = `${file.name}: 빈 파일이거나 폴더예요`; continue; }
        if (used + file.size > QUOTA * .9) { fail = '서버 저장 공간이 거의 찼어요. 안 쓰는 파일을 지워 주세요'; break; }
        setWork(`올리는 중 ${i + 1}/${fs.length} · ${file.name}`);
        let path = '';
        try {
          let thumb = ''; const sm = await F.shrink(file, { max: 320, q: .7 }).catch(() => null); if (sm && sm.blob.size <= 60 * 1024) thumb = await dataUrl(sm.blob);
          path = await sync.drivePut(file, file.name);
          await db.put('dfiles', { name: file.name, size: file.size, type: file.type || '', parent: where.parent, project: where.project, path, thumb, team: 'team-main' });
          used += file.size; ok++;
        } catch (e) { fail = e.message; if (path) sync.driveDel([path]).catch(() => { }); if (/로그인|서버 설정|이 계정/.test(fail)) break; }
      }
      busy(upBtn, false); setWork('');
      toast(ok ? `${ok}개를 올렸어요.${fail ? ' 일부는 못 올렸어요: ' + fail : ''}` : (fail || '올리지 못했어요'));
      await load(); drawUse(); drawList();
      if (me.admin) sync.storageUse().then(rows => { usage = rows; drawUse(); });
    }

    // ── 파일 ──
    // 미리 보기 창: 사진·영상·소리는 바로, 그 밖은 이름과 단추. 내려받기·새 창 단추는 주소가 준비되면 눌러짐(누르는 순간에 여는 것이라 막히지 않음)
    function view(f) {
      const k = kindOf(f), stage = h('div.drv-stage', h('span.spin'));
      const dl = h('a.btn', { 'aria-disabled': 'true' }, ic('download', 14), '내려받기'), openA = h('a.btn', { target: '_blank', rel: 'noopener', 'aria-disabled': 'true' }, ic('eye', 14), '새 창에서 열기');
      sync.driveUrl(f.path, 3600).then(u => {
        openA.href = u; openA.removeAttribute('aria-disabled');
        if (k === 'image') stage.replaceChildren(h('img', { src: u, alt: f.name }));
        else if (k === 'video') stage.replaceChildren(h('video', { src: u, controls: true, playsinline: true, preload: 'metadata' }));
        else if (k === 'audio') stage.replaceChildren(h('audio', { src: u, controls: true }));
        else stage.replaceChildren(h('div.drv-noprev', ic(ICON[k], 30), h('p', k === 'pdf' ? '새 창에서 열어 볼 수 있어요.' : '이 파일은 내려받아서 열어요.')));
      }).catch(e => stage.replaceChildren(h('div.drv-noprev', ic('file', 30), h('p', e.message))));
      sync.driveUrl(f.path, 3600, f.name).then(u => { dl.href = u; dl.removeAttribute('aria-disabled'); }).catch(() => { });
      modal(f.name, c => h('div.drv-view', stage,
        h('p.faint.tiny', { style: { margin: 0 } }, [F.fmtSize(+f.size || 0), f.by, fmtDate(db.dayOf(f.createdAt || '')), placeOf(f)].filter(Boolean).join(' · ')),
        h('div.modal-f', dl, k === 'image' || k === 'pdf' || k === 'file' ? openA : null, h('button.btn.pri', { type: 'button', onclick: () => { c(); share({ kind: 'f', id: f.id, name: f.name, file: f }); } }, ic('link', 14), '공유 링크 복사'))), { wide: true, nofocus: true });
    }
    async function save(f) { try { const u = await sync.driveUrl(f.path, 300, f.name); const a = h('a', { href: u }); document.body.append(a); a.click(); a.remove(); } catch (e) { toast(e.message); } }
    function fileMenu(f) {
      modal(f.name, c => h('div.talk-menu',
        act('eye', '열기', '', () => { c(); view(f); }),
        act('download', '내려받기', '', () => { c(); save(f); }),
        act('link', '공유 링크 복사', '팀 전용 또는 기한 있는 바깥 링크', () => { c(); share({ kind: 'f', id: f.id, name: f.name, file: f }); }),
        mine(f) ? act('edit', '이름 바꾸기', '', () => { c(); ask('파일 이름 바꾸기', f.name, '파일 이름', '바꾸기', async name => { await db.patch(f.id, { name }); await load(); drawList(); }); }) : null,
        mine(f) ? act('folder', '다른 폴더로 옮기기', '', () => { c(); moveTo(f); }) : null,
        mine(f) ? act('trash', '지우기', '팀 모두에게서 사라지고 되돌릴 수 없어요', () => { c(); drop(f); }) : null), { nofocus: true });
    }
    function moveTo(f) {
      const dests = [{ label: '공용', project: '', parent: '' }, ...projects.map(p => ({ label: p, project: p, parent: '' })), ...folders.map(d => ({ label: placeOf(d) + ' › ' + d.name, project: d.project || '', parent: d.id }))].filter(d => !(d.project === (f.project || '') && d.parent === (f.parent || '')));
      modal('어디로 옮길까요', c => h('div.talk-menu', dests.length ? dests.map(d => act('folder', d.label, '', async () => { try { await db.patch(f.id, { project: d.project, parent: d.parent }); c(); await load(); drawList(); toast(`${d.label}(으)로 옮겼어요`); } catch (e) { toast(e.message); } })) : h('div.empty', '옮길 다른 폴더가 없어요. 먼저 폴더를 만들어 주세요.')), { nofocus: true });
    }
    async function drop(f) {
      if (!(await confirmBox(`"${f.name}" 파일을 지울까요? 팀 모두에게서 사라지고 되돌릴 수 없어요.`, '지우기'))) return;
      try { await db.remove(f.id); for (const l of (await db.list('dlinks')).filter(x => x.file === f.id)) await db.remove(l.id); sync.driveDel([f.path]).catch(() => { }); await load(); drawUse(); drawList(); toast('지웠어요'); } catch (e) { toast(e.message); }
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
            h('div.drv-opt', h('b', '팀 전용 링크'), h('span.faint.tiny', '로그인한 팀원만 열 수 있어요. 기한이 없어요.'),
              h('button.btn', { type: 'button', onclick: async () => { const u = linkOf(t.kind, t.id); try { await navigator.clipboard.writeText(u); toast('팀 전용 링크를 복사했어요'); } catch { paint({ url: u, note: '팀 전용 링크예요. 아래 주소를 복사해 주세요.' }); } } }, ic('link', 14), '팀 전용 링크 복사')),
            f ? h('div.drv-opt', h('b', '바깥 공유 링크'), h('span.faint.tiny', '주소를 아는 사람은 로그인 없이 받을 수 있어요. 기한이 지나면 저절로 막혀요.'),
              h('div.seg', { role: 'group', 'aria-label': '기한' }, DAYS.map(n => h('button' + (n === days ? '.on' : ''), { type: 'button', 'aria-pressed': String(n === days), onclick: () => { days = n; paint(); } }, `${n}일`))),
              h('button.btn.pri', { type: 'button', onclick: async e => { const btn = e.currentTarget; busy(btn, true, '만드는 중'); try { const url = await sync.driveUrl(f.path, days * 86400); const exp = new Date(Date.now() + days * 86400000).toISOString(); await db.put('dlinks', { file: f.id, days, exp, team: 'team-main' }); await load(); drawList(); let copied = false; try { await navigator.clipboard.writeText(url); copied = true; } catch { } paint({ url, note: `${copied ? '복사했어요. ' : ''}${fmtDate(db.dayOf(exp))}까지 열려요.` }); } catch (err) { busy(btn, false); toast(err.message); } } }, ic('globe', 14), `${days}일짜리 링크 만들기`)) : h('p.faint.tiny', { style: { margin: 0 } }, '바깥 공유 링크는 파일마다 만들 수 있어요. 폴더는 팀 전용 링크만 돼요.'),
            made ? copyBox(made.url, made.note) : '',
            mineLinks.length ? h('div.drv-opt', h('b', `켜져 있는 바깥 링크 ${mineLinks.length}개`), ...mineLinks.map(l => h('span.faint.tiny', `${l.by || '팀원'} 님이 만듦 · ${fmtDate(db.dayOf(l.exp))}까지`)),
              mine(f) ? h('button.btn', { type: 'button', onclick: async e => { const btn = e.currentTarget; if (!(await confirmBox('이 파일의 바깥 링크를 모두 끊을까요? 이미 보낸 주소로는 더 못 열어요.', '끊기'))) return; busy(btn, true, '끊는 중'); try { const to = await sync.driveMove(f.path, f.name); await db.patch(f.id, { path: to }); f.path = to; for (const l of (await db.list('dlinks')).filter(x => x.file === f.id)) await db.remove(l.id); await load(); drawList(); toast('바깥 링크를 모두 끊었어요'); paint(); } catch (err) { busy(btn, false); toast(err.message); } } }, ic('trash', 14), '바깥 링크 모두 끊기') : h('span.faint.tiny', '끊기는 올린 사람과 관리자만 할 수 있어요.')) : '');
        }
      }, { nofocus: true });
    }
  },
};

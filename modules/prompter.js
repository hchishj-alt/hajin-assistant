import { h, ic, clear, toast, head, seg, modal, confirmBox, tile } from '../js/ui.js';
import { scripts, takes, uid } from '../prompter/store.js';
import { mountStage, autoSec } from '../prompter/stage.js';

/* 프롬프터 (12/06 하진: "프롬프트 스튜디오 없애고 프롬프리에딧을 그대로, 무료로, 우리 UI대로")
   프롬프리에딧(/prompter/)과 같은 기기 저장소(IndexedDB 'hajin-prompter', localStorage 'prompter:*')를 같이 써서
   거기 써 둔 대본·프로젝트·테이크가 그대로 보여요. 촬영 화면은 프롬프리에딧 엔진(prompter/stage.js) 그대로, 잠금 없이 전부 무료.
   대본·영상은 이 기기에만 있어요(서버로 안 감). */

const PK = 'prompter:projects', CUR = 'prompter:proj';
const projects = {
  all() { try { return JSON.parse(localStorage.getItem(PK) || '[]'); } catch { return []; } },
  save(list) { try { localStorage.setItem(PK, JSON.stringify(list)); } catch { } },
  add(name) { const p = { id: uid(), name: name.trim().slice(0, 30) || '새 프로젝트', createdAt: Date.now() }; this.save([...this.all(), p]); return p; },
  rename(id, name) { this.save(this.all().map(p => p.id === id ? { ...p, name: name.trim().slice(0, 30) || p.name } : p)); },
  remove(id) { this.save(this.all().filter(p => p.id !== id)); },
  get(id) { return this.all().find(p => p.id === id); },
};
const curProj = () => { try { return localStorage.getItem(CUR) || 'all'; } catch { return 'all'; } };
const setCurProj = v => { try { localStorage.setItem(CUR, v); } catch { } };
const STATUS = { draft: ['쓰는 중', 'edit'], ready: ['촬영 대기', 'camera'], done: ['완료', 'check'] };
const FREE_ALL = () => ({ scripts: Infinity, recSec: Infinity, voice: true, hq: true, fxAll: true });   /* 앱 안에서는 잠금 없음 */
const secOf = s => s.sec || autoSec(s.body);
const chars = s => (s || '').replace(/\s/g, '').length;
const paras = s => (s || '').split(/\n\s*\n/).filter(p => p.trim()).length;
const fmt = sec => { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
const firstLine = s => (s.body || '').replace(/\[\[.+?\]\]\n?/g, '').trim().split('\n')[0] || '';
const nameOf = s => s.title || firstLine(s).slice(0, 24) || '제목 없음';
const buzz = n => { try { navigator.vibrate?.(n); } catch { } };
const goR = r => { location.hash = '#/prompter' + (r ? '/' + r : ''); };
const replaceR = r => location.replace('#/prompter' + (r ? '/' + r : ''));
let SEL = null;   /* 여러 개 고르기 중이면 고른 대본 id */

/* 씬: 대본은 글 한 덩어리로 저장하고 [[이름]] 줄로 나눔 (프롬프리에딧과 같은 방식) */
function toScenes(body) {
  const seg2 = String(body || '').split(/^[ \t]*\[\[(.+?)\]\][ \t]*$/m), out = [];
  if (seg2[0].trim() || seg2.length === 1) out.push({ name: '', text: seg2[0].replace(/^\n+|\s+$/g, '') });
  for (let i = 1; i < seg2.length; i += 2) out.push({ name: seg2[i].trim(), text: (seg2[i + 1] || '').replace(/^\n+|\s+$/g, '') });
  return out.length ? out : [{ name: '', text: '' }];
}
function fromScenes(sc) {
  if (sc.length === 1 && !sc[0].name.trim()) return sc[0].text;
  return sc.map((c, i) => `[[${c.name.trim() || '씬 ' + (i + 1)}]]\n${c.text}`).join('\n\n');
}
export function splitParts(body) {
  const seg2 = String(body || '').split(/^[ \t]*\[\[(.+?)\]\][ \t]*$/m), out = [];
  if (seg2[0].trim()) out.push({ name: '씬 1', text: seg2[0].trim() });
  for (let i = 1; i < seg2.length; i += 2) { const name = seg2[i].trim(), text = (seg2[i + 1] || '').trim(); if (text) out.push({ name, text: `[[${name}]]\n${text}` }); }
  return out;
}

function ask(title, value = '', { ok = '저장', placeholder = '' } = {}) {
  return new Promise(res => {
    let done = false; const inp = h('input', { value, maxlength: 30, placeholder, 'aria-label': title });
    const fin = (v, close) => { if (done) return; done = true; res(v); close?.(); };
    const close = modal(title, cl => h('div.stack', inp, h('div.modal-f.row', h('button.btn.grow', { type: 'button', onclick: () => fin(null, cl) }, '그만두기'), h('button.btn.pri.grow', { type: 'button', onclick: () => fin(inp.value.trim() || null, cl) }, ok))), { onClose: () => fin(null) });
    inp.onkeydown = e => { if (e.key === 'Enter') fin(inp.value.trim() || null, close); };
    setTimeout(() => inp.focus(), 250);
  });
}
function pickProject(cur, onPick, { title = '프로젝트로 옮기기' } = {}) {
  modal(title, close => h('div.list.pr-plist',
    projects.all().map(p => h('button.li.pr-pi' + (cur === p.id ? '.on' : ''), { type: 'button', onclick: () => { close(); onPick(p.id); } }, ic('folder', 16), h('span.grow', p.name), cur === p.id ? ic('check', 16) : '')),
    h('button.li.pr-pi' + (cur === '' ? '.on' : ''), { type: 'button', onclick: () => { close(); onPick(''); } }, ic('file', 16), h('span.grow', '프로젝트 없음'), cur === '' ? ic('check', 16) : ''),
    h('button.li.pr-pi', { type: 'button', onclick: async () => { close(); const n = await ask('새 프로젝트', '', { ok: '만들기', placeholder: '예: 인스타 릴스 12월' }); if (n) onPick(projects.add(n).id); } }, ic('plus', 16), h('span.grow', '새 프로젝트 만들기'))));
}

/* 12/06 하진: 프롬프리에딧은 밖에서 유료로 팔 제품, 소머스튜디오 팀원은 특별 혜택으로 PRO 전부 무료.
   처음 들어올 때 한 번만 반짝이는 환영 카드. 결제·가격·업그레이드 안내는 앱 안에 두지 않음. */
const PERK_K = 'somer:prompter-perk';
function perkCard() {
  try { if (localStorage.getItem(PERK_K)) return null; localStorage.setItem(PERK_K, String(Date.now())); } catch { return null; }
  const c = h('div.card.pr-perk', { role: 'note' },
    h('div.pr-perk-ic', ic('award', 22)),
    h('div.grow',
      h('div.pr-perk-k', 'SOMER 멤버 특별 혜택'),
      h('b.pr-perk-t', '소머스튜디오 멤버라서 프롬프리에딧 PRO 기능을 전부 무료로 써요'),
      h('div.chips.pr-perk-c', ['대본 무제한', '녹화 시간 무제한', '목소리 따라가기', '1080p 고화질'].map(t => h('span.chip', ic('check', 12), t)))),
    h('button.pr-x', { type: 'button', 'aria-label': '닫기', title: '닫기', onclick: () => { c.classList.add('bye'); setTimeout(() => c.remove(), 260); } }, ic('x', 18)));   /* 12/06 하진: '좋아요' 대신 X로만 닫기 */
  return c;
}

/* 새 기능 안내 (12/06 하진 "모두가 받을 수 있게 안내"): 촬영 보정. 프롬프리에딧과 같은 열쇠라 한쪽에서 닫으면 둘 다 안 뜸 */
const NEWS_K = 'prompter:newsFx';
function newsCard() {
  try { if (localStorage.getItem(NEWS_K)) return null; } catch { return null; }
  const c = h('div.card.pr-news', { role: 'note' },
    h('div.grow', h('b', '새 기능 · 얼굴 보정과 배경 바꾸기'),
      h('div.small', '촬영 화면의 "보정"에서 눈·코·턱선을 다듬고 배경을 단색이나 흐림으로 바꿔요. 이 기기 안에서만 처리돼요.')),
    h('button.pr-x', { type: 'button', 'aria-label': '닫기', title: '닫기', onclick: () => { try { localStorage.setItem(NEWS_K, '1'); } catch { } c.remove(); } }, ic('x', 18)));
  return c;
}

/* ---------- 목록 ---------- */
async function listView(root) {
  const body = h('div.pr');
  root.append(head(['프롬프리에딧', h('span.perk.lg', { title: '소머스튜디오 팀원 특별 혜택 · 무료' }, 'PRO · 팀 혜택')], null, h('button.btn.sm.pri', { type: 'button', onclick: () => newScript() }, ic('plus', 14), '새 대본')), body);
  const pk = perkCard(); if (pk) root.insertBefore(pk, body);
  const nw = !pk && newsCard(); if (nw) root.insertBefore(nw, body);
  const draw = async () => {
    const all = await scripts.all(), counts = await takes.countBy(), projs = projects.all();
    let cp = curProj(); if (cp !== 'all' && cp !== 'none' && !projects.get(cp)) { cp = 'all'; setCurProj(cp); }
    const inP = s => cp === 'all' ? true : cp === 'none' ? !s.project || !projects.get(s.project) : s.project === cp;
    const list = all.filter(inP), P = projects.get(cp);
    const nNone = all.filter(s => !s.project || !projects.get(s.project)).length;
    const done = list.filter(s => s.status === 'done').length;
    const chip = (v, label, n, icon) => h('button.chip' + (cp === v ? '.on' : ''), { type: 'button', 'aria-pressed': String(cp === v), onclick: () => { setCurProj(v); SEL = null; buzz(8); draw(); } }, icon ? ic(icon, 13) : '', label, n != null ? h('b.pr-n', String(n)) : '');
    const order = { ready: 0, draft: 1, done: 2 };
    list.sort((x, y) => (order[x.status || 'draft'] - order[y.status || 'draft']) || (y.updatedAt - x.updatedAt));
    const selN = h('span.grow.small', '0개 골랐어요');
    const card = (s, i) => {
      const [st, sic] = STATUS[s.status || 'draft']; const pj = cp === 'all' && projects.get(s.project);
      const picked = SEL?.has(s.id);
      const c = h('div.card.pr-card' + (s.status === 'done' ? '.isdone' : '') + (picked ? '.picked' : ''), { style: { animationDelay: i * 30 + 'ms' } },
        h('button.pr-main', { type: 'button', 'aria-label': nameOf(s) + ' 열기', onclick: () => { if (SEL) { SEL.has(s.id) ? SEL.delete(s.id) : SEL.add(s.id); buzz(6); draw(); return; } goR('s/' + s.id); } },
          h('div.pr-top', h('span.pr-st.st-' + (s.status || 'draft'), ic(sic, 12), st), pj ? h('span.pr-pj', ic('folder', 12), pj.name) : ''),
          h('b.pr-t', nameOf(s)), h('span.pr-pv', firstLine(s) || '내용 없음'),
          h('span.pr-meta', h('span', ic('type', 13), chars(s.body) + '자'), h('span', ic('clock', 13), fmt(secOf(s))), h('span', ic('film', 13), String(counts[s.id] || 0)))),
        SEL ? h('span.pr-ck' + (picked ? '.on' : ''), ic('check', 16))
          : h('div.pr-acts', h('button.btn.icon.pri.pr-shoot', { type: 'button', 'aria-label': '이 대본으로 찍기', title: '이 대본으로 찍기', onclick: () => goR('shoot/' + s.id) }, ic('camera', 20)),
            h('button.btn.icon.ghost', { type: 'button', 'aria-label': '더 보기', title: '더 보기', onclick: () => cardMenu(s, draw) }, ic('more', 18))));
      return c;
    };
    clear(body).append(
      h('div.chips.pr-chips', chip('all', '전체', all.length), projs.map(p => chip(p.id, p.name, all.filter(s => s.project === p.id).length, 'folder')),
        nNone && projs.length ? chip('none', '미분류', nNone) : '',
        h('button.chip.ghost', { type: 'button', onclick: async () => { const n = await ask('새 프로젝트', '', { ok: '만들기', placeholder: '예: 인스타 릴스 12월' }); if (!n) return; setCurProj(projects.add(n).id); draw(); } }, ic('plus', 13), '프로젝트')),
      P ? h('div.card.pr-phead', h('div.grow', h('b', P.name), h('span.faint.small', ` 대본 ${list.length} · 완료 ${done}`)), h('button.btn.icon.ghost', { type: 'button', 'aria-label': '프로젝트 관리', title: '프로젝트 관리', onclick: () => projectMenu(P, list, draw) }, ic('more', 18))) : '',
      h('div.tiles.pr-tiles',
        tile('file', String(list.length), '대본' + (done ? ` · 완료 ${done}` : '')),
        tile('film', String(list.reduce((a, s) => a + (counts[s.id] || 0), 0)), '찍은 테이크'),
        tile('clock', fmt(list.reduce((a, s) => a + secOf(s), 0)), '읽는 시간 합')),
      list.length > 1 ? h('div.row.pr-lhead', h('span.grow'), h('button.btn.sm.ghost', { type: 'button', onclick: () => { SEL = SEL ? null : new Set(); draw(); } }, SEL ? '그만 고르기' : '여러 개 고르기')) : '',
      list.length ? h('div.pr-list', list.map(card)) : h('div.card.empty', ic('file', 28), h('p', P ? '이 프로젝트에 아직 대본이 없어요.' : '아직 대본이 없어요.', h('br'), '새 대본을 쓰거나 복사한 글을 붙여 넣어요.'), h('button.btn.pri', { type: 'button', onclick: () => newScript() }, ic('plus', 16), '새 대본 쓰기')),
      SEL ? h('div.card.pr-selbar', selN,
        h('button.btn.sm', { type: 'button', disabled: !SEL.size, onclick: () => { const pick = list.filter(x => SEL.has(x.id)); pickProject(null, async pid => { for (const x of pick) { x.project = pid; x.updatedAt = Date.now(); await scripts.put(x); } toast(pid ? `'${projects.get(pid)?.name}'로 옮겼어요` : '미분류로 옮겼어요'); SEL = null; draw(); }, { title: `대본 ${pick.length}개 옮기기` }); } }, ic('folder', 14), '옮기기'),
        h('button.btn.sm.danger', { type: 'button', disabled: !SEL.size, onclick: async () => {
          const gone = list.filter(x => SEL.has(x.id)); const keep = [];
          for (const x of gone) { keep.push([x, await takes.of(x.id)]); await scripts.remove(x.id); }
          SEL = null; draw(); toast(`대본 ${gone.length}개를 지웠어요`, { label: '되돌리기', fn: async () => { for (const [x, ts] of keep) { await scripts.put(x); for (const t of ts) await takes.put(t); } draw(); } });
        } }, ic('trash', 14), '지우기')) : '',
      h('p.faint.tiny.pr-local', ic('phone', 12), ' 대본·프로젝트·찍은 영상은 이 기기에만 저장돼요. 영상은 테이크의 저장하기로 앨범이나 다른 앱에 보낼 수 있어요.'));
    if (SEL) selN.textContent = `${SEL.size}개 골랐어요`;
  };
  await draw();
  return () => { SEL = null; };
}
async function newScript() {
  const cp = curProj();
  const s = { id: uid(), title: '', body: '', project: cp !== 'all' && cp !== 'none' ? cp : '', sec: 0, status: 'draft', createdAt: Date.now(), updatedAt: Date.now() };
  await scripts.put(s); goR('s/' + s.id);
}
function cardMenu(s, redraw) {
  modal(nameOf(s), close => h('div.list.pr-plist',
    h('button.li.pr-pi', { type: 'button', onclick: () => { close(); pickProject(s.project || '', async pid => { s.project = pid; s.updatedAt = Date.now(); await scripts.put(s); toast('옮겼어요'); redraw(); }); } }, ic('folder', 16), h('span.grow', '프로젝트 옮기기'), h('small.faint', projects.get(s.project)?.name || '')),
    h('button.li.pr-pi', { type: 'button', onclick: async () => { close(); const n = await ask('대본 이름', s.title); if (n != null && n !== s.title) { s.title = n.trim(); s.updatedAt = Date.now(); await scripts.put(s); redraw(); } } }, ic('edit', 16), h('span.grow', '이름 바꾸기')),
    h('button.li.pr-pi', { type: 'button', onclick: async () => { close(); await scripts.put({ ...s, id: uid(), title: nameOf(s) + ' 사본', sample: false, status: 'draft', createdAt: Date.now(), updatedAt: Date.now() }); toast('복제했어요'); redraw(); } }, ic('copy', 16), h('span.grow', '복제하기')),
    h('button.li.pr-pi.pr-red', { type: 'button', onclick: async () => { close(); const keep = await takes.of(s.id); await scripts.remove(s.id); redraw(); toast('대본을 지웠어요', { label: '되돌리기', fn: async () => { await scripts.put(s); for (const t of keep) await takes.put(t); redraw(); } }); } }, ic('trash', 16), h('span.grow', '지우기'))));
}
function projectMenu(P, list, redraw) {
  modal(P.name, close => h('div.stack',
    h('button.btn', { type: 'button', onclick: async () => { close(); const n = await ask('프로젝트 이름', P.name); if (n) { projects.rename(P.id, n); redraw(); } } }, ic('edit', 16), '이름 바꾸기'),
    h('button.btn.danger', { type: 'button', onclick: async () => { for (const s of list) { s.project = ''; await scripts.put(s); } projects.remove(P.id); setCurProj('all'); close(); toast('프로젝트를 지웠어요. 대본은 미분류로 옮겼어요'); redraw(); } }, ic('trash', 16), '프로젝트 지우기'),
    h('p.faint.small', '프로젝트를 지워도 대본은 지워지지 않고 미분류로 옮겨져요.')));
}

/* ---------- 편집 ---------- */
async function editView(root, id) {
  const s = await scripts.get(id);
  if (!s) { replaceR(''); return; }
  let SC = toScenes(s.body), autoS = !s.sec, t = 0, dirty = false, lastTa = null;
  const tk = h('div.pr-takes');
  const partSig = b => splitParts(b).map(p => p.name).join('|');
  const save = async () => {
    clearTimeout(t); if (!dirty) return; dirty = false; const was = partSig(s.body);
    s.title = ti.value.trim(); s.body = fromScenes(SC); s.updatedAt = Date.now(); await scripts.put(s);
    if (partSig(s.body) !== was && tk.isConnected) renderTakes(s, tk);   /* 씬이 바뀌면 테이크 칸(씬별 찍기·이어 붙이기)도 */
  };
  const later = () => { dirty = true; clearTimeout(t); t = setTimeout(save, 400); };
  const ti = h('input.in-title.pr-title', { value: s.title || '', maxlength: 60, placeholder: '제목 (비우면 첫 줄)', 'aria-label': '대본 제목', oninput: later });
  const em = h('span.pr-meta');
  const sec = h('input.pr-secin', { type: 'number', min: 5, max: 3600, inputmode: 'numeric', value: secOf(s), 'aria-label': '읽는 시간(초)' });
  const scn = h('div.pr-scenes');
  const meta = () => { const v = fromScenes(SC); em.replaceChildren(h('span', ic('type', 13), chars(v) + '자'), h('span', ic('menu', 13), '문단 ' + paras(v))); };
  const changed = () => { if (autoS) { s.sec = 0; sec.value = autoSec(fromScenes(SC)); } meta(); later(); };
  const grow = ta => { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight + 2, SC.length > 1 ? 120 : Math.round(innerHeight * .4)) + 'px'; };
  const drawScenes = (focus = -1) => {
    const multi = SC.length > 1;
    scn.classList.toggle('multi', multi);
    scn.replaceChildren(...SC.map((c, i) => {
      const ta = h('textarea.pr-ed', { spellcheck: false, 'aria-label': multi ? `씬 ${i + 1} 대사` : '대본', placeholder: multi ? '이 씬에서 할 말' : '여기에 대본을 쓰거나 붙여 넣어요.\n\n여러 번 나눠 찍으려면 아래 "씬 추가"를 눌러요.' });
      ta.value = c.text;
      const cnt = h('span.faint.small', chars(c.text) + '자');
      ta.oninput = () => { SC[i].text = ta.value; grow(ta); cnt.textContent = chars(ta.value) + '자'; changed(); };
      ta.onfocus = () => { lastTa = ta; };
      return h('div.card.pr-scene',
        multi ? h('div.pr-shead', h('b.pr-snum', String(i + 1)), h('input.pr-sname', { value: c.name, placeholder: '씬 ' + (i + 1), maxlength: 30, 'aria-label': `씬 ${i + 1} 이름`, oninput: e => { SC[i].name = e.target.value; changed(); } }), cnt,
          h('button.btn.icon.ghost', { type: 'button', 'aria-label': '위로', title: '위로', disabled: !i, onclick: () => { [SC[i - 1], SC[i]] = [SC[i], SC[i - 1]]; changed(); drawScenes(); buzz(8); } }, ic('up', 16)),
          h('button.btn.icon.ghost', { type: 'button', 'aria-label': '씬 지우기', title: '씬 지우기', onclick: () => { const gone = SC.splice(i, 1)[0]; if (SC.length === 1 && /^씬 \d+$/.test(SC[0].name)) SC[0].name = ''; changed(); drawScenes(); if (gone.text.trim()) toast('씬을 지웠어요', { label: '되돌리기', fn: () => { SC.splice(i, 0, gone); changed(); drawScenes(); } }); } }, ic('trash', 16))) : '',
        ta);
    }));
    requestAnimationFrame(() => scn.querySelectorAll('textarea').forEach(grow));
    if (focus >= 0) setTimeout(() => scn.querySelectorAll('textarea')[focus]?.focus(), 200);
  };
  const stepper = () => seg(Object.entries(STATUS).map(([k, [n]]) => [k, n]), s.status || 'draft', v => { s.status = v; stp.replaceWith(stp = stepper()); buzz(8); later(); });
  let stp = stepper(); stp.classList.add('pr-stt'); stp.setAttribute('aria-label', '진행 상태');
  const pjBtn = h('button.chip', { type: 'button', onclick: () => pickProject(s.project || '', pid => { s.project = pid; pjBtn.lastChild.textContent = projects.get(pid)?.name || '프로젝트 없음'; later(); toast('옮겼어요'); }) }, ic('folder', 13), h('span', projects.get(s.project)?.name || '프로젝트 없음'));
  root.append(
    head('대본 고치기', null,
      h('button.btn.sm.ghost', { type: 'button', onclick: async () => {
        if (!(await confirmBox('이 대본을 지울까요? 찍은 테이크도 같이 지워져요.', '지우기'))) return;
        dirty = false; const keep = await takes.of(s.id); await scripts.remove(s.id); replaceR('');
        setTimeout(() => toast('대본을 지웠어요', { label: '되돌리기', fn: async () => { await scripts.put(s); for (const x of keep) await takes.put(x); goR('s/' + s.id); } }), 300);
      } }, ic('trash', 14), '지우기'),
      h('button.btn.sm.pri', { type: 'button', onclick: async () => { await save(); goR('shoot/' + s.id); } }, ic('camera', 14), '찍기')),
    h('div.pr-edit',
      h('div.pr-emain', ti,
        h('div.row.pr-erow', pjBtn, stp),
        h('div.row.pr-emeta', em, h('span.grow'), h('button.btn.sm.ghost', { type: 'button', onclick: async () => {
          try { const txt = await navigator.clipboard.readText(); if (!txt.trim()) return toast('복사한 글이 없어요');
            const ta = lastTa || scn.querySelectorAll('textarea')[SC.length - 1]; const at = ta.selectionStart ?? ta.value.length;
            ta.value = ta.value.slice(0, at) + txt + ta.value.slice(ta.selectionEnd ?? at); ta.oninput(); toast(`${chars(txt)}자를 붙였어요`);
          } catch { (lastTa || scn.querySelector('textarea'))?.focus(); toast('글 칸을 길게 눌러 붙여 넣어 주세요'); }
        } }, ic('copy', 14), '붙여넣기')),
        scn,
        h('button.btn.wide.pr-addscn', { type: 'button', onclick: () => { SC.push({ name: '', text: '' }); changed(); drawScenes(SC.length - 1); buzz(8); } }, ic('plus', 16), '씬 추가'),
        h('div.card.pr-secrow', h('span.row', ic('timer', 16), '읽는 시간'), sec, h('span.faint', '초'), h('span.grow'),
          h('button.btn.sm.ghost', { type: 'button', onclick: () => { s.sec = 0; autoS = true; sec.value = autoSec(fromScenes(SC)); later(); toast(`${sec.value}초로 맞췄어요`); } }, '글자 수로 맞추기')),
        h('p.faint.small', '대사는 이 시간에 맞춰 올라가요. 촬영 화면에서 속도(%)로 더 조절할 수 있어요.')),
      h('div.pr-eside', tk, h('button.btn.pri.wide', { type: 'button', onclick: async () => { await save(); goR('shoot/' + s.id); } }, ic('camera', 16), '이 대본으로 찍기'))));
  sec.onchange = () => { s.sec = Math.max(5, Math.min(3600, +sec.value || 30)); sec.value = s.sec; autoS = false; later(); };
  drawScenes(); meta();
  if (!s.body) setTimeout(() => scn.querySelector('textarea')?.focus(), 300);
  await renderTakes(s, tk);
  /* 아무것도 안 쓰고 나간 새 대본은 치움 */
  return async () => { await save(); const cur = await scripts.get(s.id); if (cur && !cur.title && !(cur.body || '').trim() && !(await takes.of(s.id)).length) await scripts.remove(s.id); };
}

/* ---------- 테이크 ---------- */
async function renderTakes(s, box) {
  const list = await takes.of(s.id), P = splitParts(s.body), urls = [];
  const card = (t, n, star) => {
    const u = URL.createObjectURL(t.blob); urls.push(u);
    const v = h('video', { src: u + '#t=0.1', playsinline: true, muted: true, preload: 'metadata', 'aria-label': '테이크 보기' });
    v.onclick = () => takeSheet(s, t, n, () => renderTakes(s, box));
    return h('div.pr-take' + (star ? '.pick' : ''), v,
      star != null ? h('button.pr-star', { type: 'button', 'aria-pressed': String(!!star), 'aria-label': '이 테이크 쓰기', title: '이 테이크 쓰기', onclick: async () => { s.picks = { ...(s.picks || {}), [t.part]: t.id }; await scripts.put(s); buzz(8); renderTakes(s, box); } }, ic('star', 16)) : '',
      h('div.pr-tb', h('span.small', (t.joined ? '이어 붙임' : '#' + n) + ' · ' + fmt(t.dur)),
        h('button.btn.icon.ghost', { type: 'button', 'aria-label': '저장', title: '저장', onclick: () => saveTake(s, t, n) }, ic('download', 16)),
        h('button.btn.icon.ghost', { type: 'button', 'aria-label': '지우기', title: '지우기', onclick: async () => { await takes.remove(t.id); renderTakes(s, box); toast('테이크를 지웠어요', { label: '되돌리기', fn: async () => { await takes.put(t); renderTakes(s, box); } }); } }, ic('trash', 16))));
  };
  const grid = (arr, f) => h('div.pr-tgrid', arr.map(f));
  const out = [];
  if (P.length <= 1) {
    const own = list.filter(t => !t.joined);
    out.push(own.length ? [h('h3.pr-sec', ic('film', 16), '찍은 테이크 ' + own.length), grid(own, (t, i) => card(t, own.length - i, null))]
      : h('div.card.empty.small', ic('film', 22), h('p', '찍은 테이크가 여기에 모여요.', h('br'), '씬을 나누면 씬별로 모이고 한 번에 이어 붙일 수 있어요.')));
  } else {
    const pick = {};
    for (const p of P) { const mine = list.filter(t => t.part === p.name && !t.joined); pick[p.name] = mine.find(t => t.id === s.picks?.[p.name]) || mine[0] || null; }
    const ready = P.filter(p => pick[p.name]), miss = P.filter(p => !pick[p.name]);
    out.push(h('div.card.pr-join', h('div.grow', h('b', '이어서 한 번에 저장'), h('div.faint.small', `${ready.length}/${P.length}씬 · ${fmt(ready.reduce((a, p) => a + (pick[p.name].dur || 0), 0))}` + (miss.length ? ` · 아직 안 찍은 씬: ${miss.map(p => p.name).join(', ')}` : ''))),
      h('button.btn.pri', { type: 'button', disabled: ready.length < 2, onclick: () => joinSheet(s, ready.map(p => pick[p.name]), miss, () => renderTakes(s, box)) }, ic('film', 16), '이어 붙이기')));
    const joined = list.filter(t => t.joined);
    if (joined.length) out.push(h('h3.pr-sec', ic('film', 16), '이어 붙인 영상 ' + joined.length), grid(joined, (t, i) => card(t, joined.length - i, null)));
    P.forEach((p, pi) => {
      const mine = list.filter(t => t.part === p.name && !t.joined);
      out.push(h('div.row.pr-scs', h('h3.pr-sec.grow', ic('film', 16), p.name, mine.length ? h('span.faint', ` ${mine.length}개`) : ''), h('button.btn.sm.ghost', { type: 'button', onclick: () => goR(`shoot/${s.id}/${pi + 1}`) }, ic('camera', 14), '이 씬 찍기')));
      out.push(mine.length ? grid(mine, (t, i) => card(t, mine.length - i, pick[p.name] === t)) : h('p.faint.small', '아직 안 찍었어요'));
    });
    const rest = list.filter(t => !t.joined && !P.some(p => p.name === t.part));
    if (rest.length) out.push(h('h3.pr-sec', ic('film', 16), '통째로 찍은 테이크 ' + rest.length), grid(rest, (t, i) => card(t, rest.length - i, null)));
  }
  box.replaceChildren(...out.flat());
  setTimeout(() => urls.forEach(u => URL.revokeObjectURL(u)), 60000);
}
function fileName(s, n, mime, t) {
  const ext = /mp4/.test(mime) ? 'mp4' : 'webm';
  const base = (s.title || firstLine(s) || '대본').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 24);
  return `${base}${t?.joined ? '_전체' : (t?.part ? '_' + t.part.replace(/\s+/g, '') : '') + '_테이크' + n}.${ext}`;
}
async function saveTake(s, t, n) {
  const name = fileName(s, n, t.mime, t), file = new File([t.blob], name, { type: (t.mime || 'video/webm').split(';')[0] });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  const a = h('a', { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); toast('내려받기를 시작했어요');
}
function takeSheet(s, t, n, onChange, { fresh, joined, next } = {}) {
  const u = URL.createObjectURL(t.blob);
  const title = joined ? '이어 붙였어요' : fresh ? '찍었어요' : t.joined ? '이어 붙인 영상' : (t.part ? t.part + ' · ' : '') + '테이크 ' + n;
  return modal(title, close => h('div.stack',
    h('video.pr-tview', { src: u, playsinline: true, controls: true, autoplay: !!fresh }),
    h('div.row.faint.small.pr-tinfo', h('span', ic('clock', 13), fmt(t.dur)), h('span', ic('film', 13), t.joined ? '이어 붙임' : (t.part ? t.part + ' ' : '') + '테이크 ' + n), h('span', (t.blob.size / 1048576).toFixed(1) + 'MB')),
    h('div.modal-f.row',
      h('button.btn.grow', { type: 'button', onclick: async () => { await takes.remove(t.id); close(); onChange?.(); toast('테이크를 지웠어요', { label: '되돌리기', fn: async () => { await takes.put(t); onChange?.(); } }); } }, ic('trash', 16), '지우기'),
      h('button.btn.pri.grow', { type: 'button', onclick: () => saveTake(s, t, n) }, ic('download', 16), '사진첩에 저장')),
    fresh && !joined ? h('button.btn.wide', { type: 'button', onclick: close }, ic('camera', 16), '다시 찍기') : '',
    next ? h('button.btn.pri.wide', { type: 'button', onclick: () => { close(); next.go(); } }, ic('play', 16), '다음 씬 · ' + next.name) : ''),
  { onClose: () => setTimeout(() => URL.revokeObjectURL(u), 500) });
}
function joinSheet(s, list, miss, onDone) {
  let busy = false;
  const bar = h('i'), pct = h('p.faint.small', '0%');
  const goBtn = h('button.btn.pri.grow', { type: 'button' }, ic('film', 16), '시작'), xBtn = h('button.btn.grow', { type: 'button' }, '그만두기');
  const close = modal(`${list.length}개 씬을 이어 붙여요`, h('div.stack',
    h('p.faint.small', list.map(t => t.part).join(' → '), miss.length ? h('span', h('br'), '아직 안 찍은 씬은 빼고 붙여요: ' + miss.map(p => p.name).join(', ')) : '', h('br'), `영상 길이(${fmt(list.reduce((a, t) => a + (t.dur || 0), 0))})만큼 걸려요. 그동안 화면을 켜 두세요.`),
    h('div.pr-jprog', bar), pct, h('div.modal-f.row', xBtn, goBtn)));
  xBtn.onclick = () => { if (!busy) close(); };
  goBtn.onclick = async () => {
    if (busy) return; busy = true; goBtn.disabled = xBtn.disabled = true;
    try {
      const r = await joinTakes(list, f => { bar.style.width = (f * 100).toFixed(1) + '%'; pct.textContent = Math.round(f * 100) + '%'; });
      const t = { id: uid(), scriptId: s.id, createdAt: Date.now(), dur: r.dur, mime: r.mime, blob: r.blob, joined: true };
      try { await takes.put(t); } catch { toast('저장 공간이 부족해요. 지금 바로 저장해 주세요'); }
      try { navigator.storage?.persist?.(); } catch { }
      busy = false; close(); onDone?.(); setTimeout(() => takeSheet(s, t, 1, onDone, { fresh: true, joined: true }), 400);
    } catch (e) { busy = false; goBtn.disabled = xBtn.disabled = false; toast('이어 붙이지 못했어요 · ' + (e?.message || e)); }
  };
}
/* 고른 테이크들을 차례로 틀면서 캔버스+소리로 다시 녹화 (서버·라이브러리 없이 기기 안에서, 영상 길이만큼 걸림) */
async function joinTakes(list, onP) {
  const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:-9999px;width:2px;height:2px'; document.body.append(v);
  const meta = t => new Promise((ok, no) => { const u = URL.createObjectURL(t.blob); v.onloadedmetadata = () => ok(u); v.onerror = () => no(new Error('영상을 열지 못했어요')); v.src = u; });
  const firstU = await meta(list[0]); const W = v.videoWidth || 720, H = v.videoHeight || 1280; URL.revokeObjectURL(firstU);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const ac = new (window.AudioContext || window.webkitAudioContext)(); await ac.resume();
  const dest = ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(dest);
  const outS = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mt = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  const rec = new MediaRecorder(outS, { mimeType: mt || undefined, videoBitsPerSecond: H >= 1080 || W >= 1920 ? 8e6 : 4e6, audioBitsPerSecond: 160e3 });
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const stopped = new Promise(ok => { rec.onstop = ok; });
  const total = list.reduce((a, t) => a + (t.dur || 0), 0) || 1; let done = 0, raf = 0;
  const drawF = () => { const vw = v.videoWidth, vh = v.videoHeight; if (vw) { const r = Math.min(W / vw, H / vh), dw = vw * r, dh = vh * r; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh); } onP?.(Math.min(1, (done + (v.currentTime || 0)) / total)); raf = requestAnimationFrame(drawF); };
  let wl = null; try { wl = await navigator.wakeLock?.request('screen'); } catch { }
  const onVis = () => { if (document.hidden) { try { v.pause(); rec.state === 'recording' && rec.pause(); } catch { } } else { try { rec.state === 'paused' && rec.resume(); v.ended || v.play().catch(() => { }); navigator.wakeLock?.request('screen').then(w => { wl = w; }).catch(() => { }); } catch { } } };
  document.addEventListener('visibilitychange', onVis);
  rec.start(1000); drawF();
  try {
    for (const t of list) { const u = await meta(t); await new Promise((ok, no) => { v.onended = ok; v.onerror = () => no(new Error('재생이 멈췄어요')); v.currentTime = 0; v.play().catch(no); }); done += t.dur || v.duration || 0; URL.revokeObjectURL(u); }
  } finally {
    await new Promise(r => setTimeout(r, 120)); cancelAnimationFrame(raf); rec.stop(); await stopped;
    outS.getTracks().forEach(x => x.stop()); ac.close(); v.remove(); document.removeEventListener('visibilitychange', onVis); try { wl?.release(); } catch { }
  }
  const blob = new Blob(chunks, { type: (mt || 'video/webm').split(';')[0] });
  return { blob, mime: blob.type, dur: total };
}

/* ---------- 촬영 (프롬프리에딧 엔진 그대로) ---------- */
let cssOn = false;
function stageCss() { if (cssOn) return; cssOn = true; document.head.append(h('link', { rel: 'stylesheet', href: 'prompter/stage.css' })); }
async function shootView(root, id, k = 0) {
  const s = await scripts.get(id);
  if (!s) { replaceR(''); return; }
  stageCss();
  const title = s.title || firstLine(s) || '새 대본';
  const P = splitParts(s.body), names = P.length > 1 ? ['전체', ...P.map(p => p.name)] : null;
  if (!names || k >= names.length) k = 0;
  const scriptFor = i => {
    if (!i) return { id: s.id, title, body: (s.body || '').trim() || '대본이 비어 있어요. 나가서 대본을 써 주세요.', sec: secOf(s) };
    const p = P[i - 1], all = Math.max(1, autoSec(s.body));
    return { id: s.id, title, body: p.text, sec: Math.max(5, Math.round(secOf(s) * autoSec(p.text) / all)) };
  };
  root.append(h('div.pr-shooting', h('p.faint', '촬영 화면을 여는 중이에요')));
  document.body.classList.add('pr-on');
  const swap = i => { k = i; st.setScript(scriptFor(i), i); history.replaceState(null, '', `#/prompter/shoot/${s.id}${i ? '/' + i : ''}`); buzz(8); };
  const st = mountStage({
    script: scriptFor(k), parts: names, part: k,
    onPart: swap,
    limits: FREE_ALL, needPro: () => { },
    onExit: () => replaceR('s/' + s.id),
    onTake: async ({ blob, mime, dur }) => {
      const t = { id: uid(), scriptId: s.id, createdAt: Date.now(), dur, mime, blob };
      if (k) t.part = names[k];
      try { await takes.put(t); } catch { toast('저장 공간이 부족해요. 지금 바로 저장해 주세요'); }
      try { navigator.storage?.persist?.(); } catch { }
      const list = await takes.of(s.id);
      const done = !names || !k || P.every(p => list.some(x => x.part === p.name));
      if (done && s.status !== 'done') { s.status = 'done'; s.updatedAt = Date.now(); await scripts.put(s); }
      const nk = k && k < names.length - 1 ? k + 1 : 0;
      takeSheet(s, t, list.filter(x => x.part === t.part && !x.joined).length, null, { fresh: true, next: nk ? { name: names[nk], go: () => swap(nk) } : null });
    },
  });
  document.getElementById('st2')?.setAttribute('data-noswipe', '');
  return () => { st.destroy(); document.body.classList.remove('pr-on'); };
}

export default {
  async render(root, params) {
    const [a, b, c] = params || [];
    if (a === 's' && b) return editView(root, b);
    if (a === 'shoot' && b) return shootView(root, b, +c || 0);
    if (a === 'new') { await newScript(); return; }
    return listView(root);
  },
};

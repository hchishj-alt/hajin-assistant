/* 아이디어 보드 글 편집기 (12/06 하진: "메모장처럼 간단한 편집: 굵게·중간·얇게 / 글씨 색 / 글씨 크기 세 가지", 사진 붙여넣기·사진첩·PC, 저장소는 안 씀)
   - 글은 html(허용한 태그·스타일만)로, 미리 보기·검색용 body(그냥 글)도 같이 저장
   - 사진은 줄여서(긴 쪽 1280, 200KB 안) 'pimgs'에 한 장씩 따로 저장 → 글 html에는 <img data-img="id">만. 글을 고칠 때마다 사진까지 다시 올리지 않게 */
import { h, toast } from './ui.js';
import { shrink } from './files.js';

export const WEIGHTS = [['700', '굵게'], ['500', '중간'], ['300', '얇게']];
export const COLORS = [['', '기본'], ['#e5484d', '빨강'], ['#f76b15', '주황'], ['#d6a100', '노랑'], ['#30a46c', '초록'], ['#3e63dd', '파랑'], ['#8e4ec6', '보라']];
export const SIZES = [['13px', '작게'], ['15px', '보통'], ['20px', '크게']];
export const MAX_IMGS = 10, IMG_LIMIT = 200 * 1024;
const OK_W = new Set(WEIGHTS.map(x => x[0])), OK_C = new Set(COLORS.map(x => x[0]).filter(Boolean)), OK_S = new Set(SIZES.map(x => x[0]));
const TAGS = new Set(['P', 'DIV', 'BR', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'IMG']);
const rgbHex = c => { const m = String(c).match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/); return m ? '#' + m.slice(1, 4).map(x => (+x).toString(16).padStart(2, '0')).join('') : String(c).toLowerCase(); };

/* 허용한 것만 남김(붙여 넣은 서식·스크립트·링크 속성 모두 버림) */
export function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const walk = (src, dst) => {
    for (const n of [...src.childNodes]) {
      if (n.nodeType === 3) { dst.append(n.textContent); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName;
      if (!TAGS.has(tag)) { if (!/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT)$/.test(tag)) walk(n, dst); continue; }
      if (tag === 'IMG') { const id = n.getAttribute('data-img'); if (id && /^[\w-]+$/.test(id)) { const im = document.createElement('img'); im.setAttribute('data-img', id); im.alt = ''; dst.append(im); } continue; }
      const el = document.createElement(tag === 'STRONG' ? 'b' : tag === 'EM' ? 'i' : tag.toLowerCase());
      if (tag === 'SPAN' || tag === 'P' || tag === 'DIV' || tag === 'LI') {
        const st = n.style, out = [];
        const w = String(st.fontWeight || ''); if (OK_W.has(w)) out.push(`font-weight:${w}`);
        const c = rgbHex(st.color || ''); if (OK_C.has(c)) out.push(`color:${c}`);
        const s = String(st.fontSize || ''); if (OK_S.has(s)) out.push(`font-size:${s}`);
        if (out.length) el.setAttribute('style', out.join(';'));
        if (tag === 'SPAN' && !out.length) { walk(n, dst); continue; }
      }
      walk(n, el); dst.append(el);
    }
  };
  const out = document.createElement('div'); walk(doc.body.firstChild || doc.body, out);
  return out.innerHTML.replace(/(<br>\s*){3,}/g, '<br><br>').trim();
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* 예전 글(그냥 글)은 줄바꿈만 살려 html로 */
export const fromPlain = t => String(t || '').split('\n').map(l => l ? `<div>${esc(l)}</div>` : '<div><br></div>').join('');
export function toPlain(html) {
  const d = document.createElement('div'); d.innerHTML = html || '';
  d.querySelectorAll('br').forEach(b => b.replaceWith('\n')); d.querySelectorAll('div,p,li').forEach(b => b.append('\n'));
  return d.textContent.replace(/\n{3,}/g, '\n\n').trim();
}
export const imgIds = html => [...String(html || '').matchAll(/data-img="([\w-]+)"/g)].map(m => m[1]);

/* 사진 → 200KB 안 dataURL. 작게 줄이며 여러 번 */
export async function imgData(file) {
  if (file.type === 'image/gif' && file.size <= IMG_LIMIT) return { src: await asURL(file), w: 0, h: 0 };
  for (const [max, q] of [[1280, .82], [1280, .7], [1024, .7], [800, .65], [640, .6], [480, .5], [360, .45]]) {
    const r = await shrink(file, { max, q }); if (!r) throw new Error('사진 파일만 넣을 수 있어요');
    if (r.blob.size <= IMG_LIMIT) return { src: await asURL(r.blob), w: r.w, h: r.h };
  }
  throw new Error('사진이 너무 커서 줄이지 못했어요');
}
const asURL = b => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => no(new Error('사진을 읽지 못했어요')); fr.readAsDataURL(b); });

/* 선택한 글에 스타일 입히기: 고른 부분을 span으로 감싸고, 안쪽의 같은 스타일은 지움 */
function applyStyle(ed, prop, val) {
  const sel = getSelection(); if (!sel.rangeCount) return false;
  const r = sel.getRangeAt(0); if (!ed.contains(r.commonAncestorContainer)) return false;
  if (r.collapsed) return false;
  const frag = r.extractContents();
  frag.querySelectorAll('span').forEach(s => { s.style[prop] = ''; if (!s.getAttribute('style')) s.replaceWith(...s.childNodes); });
  const sp = document.createElement('span'); if (val) sp.style[prop] = val; sp.append(frag);
  r.insertNode(sp); const nr = document.createRange(); nr.selectNodeContents(sp); sel.removeAllRanges(); sel.addRange(nr);
  return true;
}

/* 편집기. html: 저장된 글, imgs: Map(id → src), readOnly, onChange(html) 글이 바뀔 때, addImg(file) → {id, src} 사진 한 장 저장 */
export function rtEditor({ html = '', imgs = new Map(), readOnly = false, onChange = () => { }, addImg } = {}) {
  const ed = h('div.in.pb-rt', { contenteditable: readOnly ? 'false' : 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': '내용', spellcheck: 'false' });
  const fill = (x, im = imgs) => { ed.innerHTML = sanitize(x); for (const el of ed.querySelectorAll('img[data-img]')) { const s = im.get(el.getAttribute('data-img')); if (s) el.src = s; else el.classList.add('pb-img-miss'); } };
  fill(html); setTimeout(() => mark());
  const value = () => sanitize(ed.innerHTML);
  const mark = () => ed.classList.toggle('blank', !ed.textContent.trim() && !ed.querySelector('img'));   /* 빈 글이면 안내 글 */
  const changed = () => { mark(); onChange(value()); };
  let saved = null;   /* 단추를 눌러도 고른 글이 안 풀리게 기억 */
  const keep = () => { const s = getSelection(); if (s.rangeCount && ed.contains(s.getRangeAt(0).commonAncestorContainer)) saved = s.getRangeAt(0).cloneRange(); };
  document.addEventListener('selectionchange', keep);
  const style = (prop, val) => {
    if (saved) { const s = getSelection(); s.removeAllRanges(); s.addRange(saved); }
    if (!applyStyle(ed, prop, val)) { toast('바꿀 글자를 먼저 골라 주세요'); return; }
    ed.focus(); changed();
  };
  const addFiles = async files => {
    if (!addImg) return;
    const list = [...files].filter(f => /^image\//.test(f.type)); if (!list.length) return;
    const have = ed.querySelectorAll('img[data-img]').length;
    if (have >= MAX_IMGS) { toast(`사진은 글 하나에 ${MAX_IMGS}장까지예요`); return; }
    const take = list.slice(0, MAX_IMGS - have); if (take.length < list.length) toast(`사진은 글 하나에 ${MAX_IMGS}장까지라 ${take.length}장만 넣어요`);
    for (const f of take) {
      try {
        const { id, src } = await addImg(f);
        const im = document.createElement('img'); im.setAttribute('data-img', id); im.src = src; im.alt = '';
        const s = getSelection(); let r = saved || (s.rangeCount ? s.getRangeAt(0) : null);
        if (!r || !ed.contains(r.commonAncestorContainer)) { ed.append(im); } else { r.collapse(false); r.insertNode(im); r.setStartAfter(im); r.collapse(true); s.removeAllRanges(); s.addRange(r); saved = r.cloneRange(); }
        changed();
      } catch (e) { toast(e.message || '사진을 넣지 못했어요'); }
    }
  };
  if (!readOnly) {
    ed.addEventListener('input', changed);
    ed.addEventListener('paste', e => {
      const files = [...(e.clipboardData?.files || [])];
      e.preventDefault();
      if (files.length) { addFiles(files); return; }
      const t = e.clipboardData?.getData('text/plain') || ''; if (t) document.execCommand('insertText', false, t);   /* 서식은 버리고 글만 */
    });
    ed.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); ed.classList.add('drop'); } });
    ed.addEventListener('dragleave', () => ed.classList.remove('drop'));
    ed.addEventListener('drop', e => { const fs = e.dataTransfer?.files; ed.classList.remove('drop'); if (fs && fs.length) { e.preventDefault(); const p = document.caretRangeFromPoint?.(e.clientX, e.clientY); if (p) saved = p; addFiles(fs); } });
  }
  const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: e => { addFiles(e.target.files); e.target.value = ''; } });
  const tb = (label, attrs, ...kids) => h('button.pb-tb', { type: 'button', 'aria-label': label, title: label, onmousedown: e => e.preventDefault(), ...attrs }, ...kids);
  const bar = readOnly ? null : h('div.pb-tools', { role: 'toolbar', 'aria-label': '글자 꾸미기' },
    h('div.pb-tg', WEIGHTS.map(([w, n]) => tb(n, { onclick: () => style('fontWeight', w) }, h('span', { style: { fontWeight: w } }, n)))),
    h('div.pb-tg', SIZES.map(([s, n]) => tb(`크기 ${n}`, { onclick: () => style('fontSize', s === '15px' ? '' : s) }, h('span', { style: { fontSize: s === '20px' ? '17px' : s === '13px' ? '12px' : '14px' } }, n)))),
    h('div.pb-tg.pb-colors', COLORS.map(([c, n]) => tb(`글씨 색 ${n}`, { onclick: () => style('color', c) }, h('i.pb-sw' + (c ? '' : '.none'), { style: c ? { background: c } : {} })))),
    addImg ? tb('사진 넣기', { onclick: () => picker.click() }, h('span', '사진')) : null, picker);
  return {
    ed, bar, value, text: () => toPlain(value()), focused: () => ed.contains(document.activeElement) || document.activeElement === ed,
    set(x, im) { fill(x, im); mark(); }, destroy() { document.removeEventListener('selectionchange', keep); },
  };
}

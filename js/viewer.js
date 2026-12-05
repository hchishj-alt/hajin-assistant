// 크게 보기 모음 (12/05 하진 예약 라이브러리 2·3번)
// - 사진: PhotoSwipe 5.4.4 (MIT, vendor/photoswipe) — 넘기기·두 손가락 확대·아래로 밀어 닫기
// - PDF: PDF.js 4.10.38 legacy (Apache-2.0, vendor/pdfjs) — 문서 화면에서 바로 넘겨 보기, 한글 글꼴 표(cmaps) 포함
// - 유튜브: youtube-nocookie 퍼가기로 바로 재생
// 라이브러리는 처음 쓸 때만 불러와요(sw.js SHELL에 안 넣음, 한 번 받으면 서비스 워커가 담아 둠).
import { h, ic, modal, toast } from './ui.js';

const V = p => new URL('../vendor/' + p, import.meta.url).href;
let css = false;
function size(src, ms = 4000) {
  return new Promise(res => { const im = new Image(); const t = setTimeout(() => res([0, 0]), ms); im.onload = () => { clearTimeout(t); res([im.naturalWidth, im.naturalHeight]); }; im.onerror = () => { clearTimeout(t); res([0, 0]); }; im.referrerPolicy = 'no-referrer'; im.src = src; });
}
const SAVE_SVG = '<svg aria-hidden="true" class="pswp__icn" viewBox="0 0 32 32" width="32" height="32"><path d="M16 6v13m0 0-5-5m5 5 5-5M8 22v3h16v-3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* items: [{ src, w?, h?, alt? }] — 크기를 모르면 불러와서 잼 */
export async function images(items, index = 0, { onSave } = {}) {
  items = items.filter(x => x && x.src); if (!items.length) return null;
  index = Math.max(0, Math.min(index, items.length - 1));
  if (!css) { css = true; document.head.append(h('link', { rel: 'stylesheet', href: V('photoswipe/photoswipe.css') })); }
  const [{ default: PhotoSwipe }, ds] = await Promise.all([
    import(V('photoswipe/photoswipe.esm.min.js')),
    Promise.all(items.map(async it => { let [w, hh] = [+it.w || 0, +it.h || 0]; if (!w || !hh) [w, hh] = await size(it.src); return { src: it.src, width: w || 1600, height: hh || 1200, alt: it.alt || '' }; })),
  ]);
  const ps = new PhotoSwipe({ dataSource: ds, index, bgOpacity: .94, showHideAnimationType: 'fade', wheelToZoom: true, closeTitle: '닫기', zoomTitle: '확대', arrowPrevTitle: '이전 사진', arrowNextTitle: '다음 사진', errorMsgEl: null, errorMsg: '사진을 열지 못했어요', indexIndicatorSep: ' / ', preloaderDelay: 300 });
  if (onSave) ps.on('uiRegister', () => ps.ui.registerElement({ name: 'save', ariaLabel: '저장', title: '저장', order: 9, isButton: true, html: SAVE_SVG, onClick: () => onSave(ps.currIndex) }));
  ps.init();
  return ps;
}

/* PDF를 stage 안에 쪽마다 그림으로. 보이는 쪽만 그려서 큰 파일도 가볍게 */
let pdfLib = null;
export async function pdfInto(stage, url, { onFail } = {}) {
  stage.replaceChildren(h('div.pdf-wait', h('span.spin'), h('span.faint.small', 'PDF 여는 중')));
  try {
    if (!pdfLib) { pdfLib = await import(V('pdfjs/pdf.min.mjs')); pdfLib.GlobalWorkerOptions.workerSrc = V('pdfjs/pdf.worker.min.mjs'); }
    const doc = await pdfLib.getDocument({ url, cMapUrl: V('pdfjs/cmaps/'), cMapPacked: true, standardFontDataUrl: V('pdfjs/standard_fonts/'), isEvalSupported: false }).promise;
    const wrap = h('div.pdf-pages'), info = h('div.pdf-info.faint.tiny', `${doc.numPages}쪽`);
    stage.replaceChildren(info, wrap);
    const W = () => Math.max(240, (wrap.clientWidth || stage.clientWidth || 600) - 2);
    const draw = async (n, box) => {
      const page = await doc.getPage(n); const v1 = page.getViewport({ scale: 1 }); const scale = W() / v1.width; const dpr = Math.min(2, devicePixelRatio || 1);
      const vp = page.getViewport({ scale: scale * dpr }); const cv = h('canvas', { width: Math.floor(vp.width), height: Math.floor(vp.height), 'aria-label': `${n}쪽` });
      cv.style.width = Math.floor(vp.width / dpr) + 'px'; cv.style.height = Math.floor(vp.height / dpr) + 'px';
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; box.replaceChildren(cv);
    };
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !e.target.dataset.done) { e.target.dataset.done = '1'; draw(+e.target.dataset.n, e.target).catch(() => e.target.replaceChildren(h('p.faint.small', '이 쪽을 그리지 못했어요'))); } }), { root: null, rootMargin: '600px 0px' });
    const first = await doc.getPage(1); const r = first.getViewport({ scale: 1 }); const ratio = r.height / r.width;
    for (let n = 1; n <= doc.numPages; n++) { const box = h('div.pdf-page', { 'data-n': n, style: { aspectRatio: `1 / ${ratio}` } }); wrap.append(box); io.observe(box); }
    return { pages: doc.numPages, stop: () => { io.disconnect(); doc.destroy(); } };
  } catch (e) {
    console.warn(e); stage.replaceChildren(h('div.drv-noprev', ic('file', 30), h('p', '여기서 PDF를 열지 못했어요. 새 창에서 열어 주세요.')));
    onFail?.(e); return null;
  }
}

/* 유튜브·영상 레퍼런스 바로 재생 */
export function ytEmbed(u) { const m = String(u || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/); return m ? `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0&playsinline=1` : ''; }
export function video(r, { more } = {}) {
  const src = ytEmbed(r.url) || ytEmbed(r.embed) || (/^https:\/\//.test(r.embed || '') ? r.embed : '');
  if (!src) { toast('바로 재생할 수 없는 영상이에요'); return null; }
  const file = /\.(mp4|webm|mov)(\?|$)/i.test(src);
  return modal(r.title || '영상', c => h('div.vid-pop',
    file ? h('video', { src, controls: true, autoplay: true, playsinline: true }) : h('div.ratio', h('iframe', { src, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', title: r.title || '영상' })),
    h('div.modal-f', more ? h('button.btn', { type: 'button', onclick: () => { c(); more(); } }, ic('more', 14), '자세히') : null,
      /^https?:\/\//.test(r.url || '') ? h('a.btn.pri', { href: r.url, target: '_blank', rel: 'noopener' }, '원본 열기') : null)), { wide: true, nofocus: true });
}

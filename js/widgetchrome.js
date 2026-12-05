/* PC '소머 위젯' 창 손잡이(12/06 07:55 하진: "스크롤바 없이, 사방 둥글게, 점 잡고 옮기기, 창 크기 조절")
   - 위쪽 가운데 점 손잡이: 잡고 끌면 창이 옮겨짐(-webkit-app-region: drag, 위젯 프로그램이 처리)
   - 오른쪽 아래 모서리: 끌면 창 크기 조절(somerWidget.resize). 막대만 보일 땐 너비, 목록을 펼쳤으면 목록 높이도
   - 닫기(×): somerWidget.close */
import { h, ic } from './ui.js';

export function init() {
  const W = window.somerWidget || {};
  if (W.resizeTo) return;   /* 위젯 프로그램이 손잡이·크기 모서리를 직접 그리면(12/06 하진 PC 판) 겹치지 않게 앱 쪽은 안 그림 */
  const grip = h('div#wg-grip', { title: '잡고 끌어서 옮기기', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  const close = W.close ? h('button#wg-x', { type: 'button', 'aria-label': '위젯 닫기', title: '닫기', onclick: () => W.close() }, ic('x', 14)) : null;
  const rs = W.resize ? h('div#wg-rs', { title: '끌어서 창 크기 바꾸기', 'aria-hidden': 'true' }) : null;
  document.body.append(...[grip, close, rs].filter(Boolean));
  if (!rs) return;
  let d = null;
  rs.addEventListener('pointerdown', e => {
    if (e.button > 0) return; e.preventDefault(); rs.setPointerCapture(e.pointerId);
    const panel = document.querySelector('.mu-panel:not([hidden])');
    d = { x: e.screenX, y: e.screenY, w: window.outerWidth, h: window.outerHeight, panel, ph: panel ? panel.getBoundingClientRect().height : 0 };
    document.documentElement.classList.add('wg-resizing');
  });
  rs.addEventListener('pointermove', e => {
    if (!d) return;
    const w = Math.max(320, Math.round(d.w + e.screenX - d.x)), dy = e.screenY - d.y;
    if (document.documentElement.classList.contains('widget-on')) {
      if (d.panel) { const ph = Math.max(160, Math.round(d.ph + dy)); d.panel.style.maxHeight = ph + 'px'; try { localStorage.setItem('widget:ph', String(ph)); } catch { } }
      W.resize(w, 0);   /* 높이는 막대·목록에 맞춰 위젯이 정함(0 = 그대로) */
    } else W.resize(w, Math.max(240, Math.round(d.h + dy)));
  });
  const end = () => { d = null; document.documentElement.classList.remove('wg-resizing'); };
  rs.addEventListener('pointerup', end); rs.addEventListener('pointercancel', end);
}
/* 펼친 목록 높이(사용자가 정한 것) */
export const panelH = () => { try { return +localStorage.getItem('widget:ph') || 0; } catch { return 0; } };

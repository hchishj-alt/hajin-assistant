// 움직임 도우미 (12/05 하진: "노잼이야, 쫀득하고 상큼하게"): 누른 단추에서 동그랗게 퍼지며 다음 화면으로
import { h } from './ui.js';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function burst(from, go, color = '') {
  if (!from || calm() || !from.getBoundingClientRect || !Element.prototype.animate) { go(); return; }
  const r = from.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const c = h('div.burst', { style: { left: x + 'px', top: y + 'px', ...(color ? { background: color } : {}) } }); document.body.append(c);
  c.animate([{ transform: 'translate(-50%,-50%) scale(.2)' }, { transform: `translate(-50%,-50%) scale(${(R / 22).toFixed(2)})` }], { duration: 440, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
  setTimeout(go, 240);
  setTimeout(() => { const a = c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: 'ease-out', fill: 'forwards' }); a.onfinish = () => c.remove(); }, 560);
}

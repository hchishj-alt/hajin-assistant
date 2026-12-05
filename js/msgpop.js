// 앱 안에서 메신저 말이 오면 띄우는 카드 (12/05 하진 "카톡·디코처럼, 보기 말고 화살표로 바로 가기", "밑에서 올라오는 거 좋음 폰 알림이랑 안 겹쳐서")
// 아래(메뉴 바로 위)에서 쫀득하게 올라옴. 프로필 동그라미·이름 · 방·말 한두 줄·오른쪽 ">". 카드를 누르면 그 대화로.
// 같은 방에서 연달아 오면 한 장으로 "새 메시지 3개". 아래로 밀면 닫히고 4.5초 뒤 저절로 사라짐. 저장했어요 같은 알림(#toast)과는 따로.
import { h, ic, clear } from './ui.js';

let el = null, cur = null, timer = 0;
const hue = s => { let n = 0; for (const c of String(s || '')) n = (n * 31 + c.charCodeAt(0)) % 360; return n; };

function box() {
  if (el && el.isConnected) return el;
  el = h('div#msgpop', { role: 'status', 'aria-live': 'polite' });
  let y0 = null, dy = 0;
  el.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; dy = 0; el.style.transition = 'none'; }, { passive: true });
  el.addEventListener('touchmove', e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 4) el.style.transform = `translateX(-50%) translateY(${dy}px)`; }, { passive: true });
  el.addEventListener('touchend', () => { el.style.transition = ''; el.style.transform = ''; if (dy > 40) hide(); y0 = null; });
  document.body.append(el);
  return el;
}

export function hide() { clearTimeout(timer); if (el) el.classList.remove('on'); cur = null; }

/* key: 방 주소(같은 방은 한 장), who: 보낸 사람, room: 방 이름(1:1이면 빈칸), body: 말, go: 누르면 */
export function msgPop({ key, who, room = '', body = '', avatar = '', go }) {
  const b = box();
  if (cur && cur.key === key && b.classList.contains('on')) { cur.n++; cur.lines = cur.lines.concat(`${who}: ${body}`).slice(-2); }
  else cur = { key, n: 1, lines: [`${who}: ${body}`] };
  if (go) cur.go = go;
  const many = cur.n > 1;
  const face = avatar ? h('img.mp-face', { src: avatar, alt: '' }) : h('span.mp-face', { style: { '--h': hue(who) } }, (who || '?').trim().slice(0, 1));
  clear(b).append(h('button.mp-card', { type: 'button', 'aria-label': `${room || who} 대화로 가기`, onclick: () => { const g = cur && cur.go; hide(); g && g(); } },
    face,
    h('span.mp-txt',
      h('span.mp-h', h('b', many ? (room || who) : who), room && !many ? h('span.mp-room', ' · ' + room) : null, many ? h('span.mp-room', ` · 새 메시지 ${cur.n}개`) : null),
      h('span.mp-b', many ? cur.lines.join('\n') : body)),
    h('span.mp-go', { 'aria-hidden': 'true' }, ic('right', 18))));
  b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  clearTimeout(timer); timer = setTimeout(hide, 4500);
}

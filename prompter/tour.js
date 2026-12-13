// 첫 방문 가이드 (12/14 하진 "첫방문시 가이드 다음다음다음"): 화면의 실제 단추를 하나씩 비추고 [다음]으로 넘긴다.
// tour('list', steps) — 한 번 끝내거나 건너뛰면 'prompter:tour_<key>'에 기록해서 다시 안 뜬다.
// steps: [{ sel, title, text }] · 화면에 없는 단추는 건너뜀. 글은 i18n 사전(i18n.js)에도 넣어 둘 것.

const CSS = `
.tour{position:fixed;inset:0;z-index:9999;pointer-events:auto}
.tour .tspot{position:fixed;border-radius:16px;box-shadow:0 0 0 9999px rgba(10,10,14,.62);transition:all .45s cubic-bezier(.34,1.56,.64,1);pointer-events:none}
.tour .tspot::after{content:"";position:absolute;inset:-4px;border-radius:20px;border:2px solid #ff4f7b;animation:tpulse 1.6s ease-out infinite}
@keyframes tpulse{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(1.12)}}
.tour .tbub{position:fixed;width:min(320px,calc(100vw - 32px));background:#fff;color:#16161a;border-radius:20px;padding:18px 18px 14px;box-sizing:border-box;font-family:"Pretendard Variable",Pretendard,-apple-system,system-ui,sans-serif;letter-spacing:-.01em;transition:top .45s cubic-bezier(.34,1.56,.64,1),left .45s cubic-bezier(.34,1.56,.64,1),opacity .2s;animation:tin .4s cubic-bezier(.34,1.56,.64,1)}
@keyframes tin{from{opacity:0;transform:translateY(8px) scale(.96)}}
.tour .tbub b{display:block;font-size:17px;font-weight:750;margin-bottom:4px}
.tour .tbub p{margin:0 0 14px;color:#6b6b74;font-size:14.5px;line-height:1.5}
.tour .trow{display:flex;align-items:center;gap:8px}
.tour .tdots{display:flex;gap:5px;flex:1}
.tour .tdots i{width:6px;height:6px;border-radius:3px;background:#e2e0db;transition:all .3s cubic-bezier(.34,1.56,.64,1)}
.tour .tdots i.on{width:18px;background:#ff4f7b}
.tour .tskip{border:0;background:none;color:#6b6b74;font:inherit;font-size:14px;font-weight:600;padding:10px 8px;cursor:pointer}
.tour .tnext{border:0;background:#ff4f7b;color:#fff;font:inherit;font-size:15px;font-weight:700;border-radius:14px;padding:11px 18px;min-width:84px;cursor:pointer;transition:transform .2s cubic-bezier(.34,1.56,.64,1)}
.tour .tnext:active{transform:scale(.95)}
@media (prefers-reduced-motion:reduce){.tour .tspot,.tour .tbub{transition:none;animation:none}.tour .tspot::after{animation:none}}
`;

const done = k => { try { return !!localStorage.getItem('prompter:tour_' + k); } catch { return true; } };
const mark = k => { try { localStorage.setItem('prompter:tour_' + k, '1'); } catch {} };
let open = null;

export function tour(key, steps, { force = false } = {}) {
  if (open || (!force && done(key))) return;
  const list = steps.filter(s => { const e = document.querySelector(s.sel); return e && e.getClientRects().length; });
  if (!list.length) return;
  if (!document.getElementById('tour-css')) { const st = document.createElement('style'); st.id = 'tour-css'; st.textContent = CSS; document.head.append(st); }
  const root = document.createElement('div'); root.className = 'tour'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
  root.innerHTML = `<div class="tspot"></div><div class="tbub"><b></b><p></p><div class="trow"><div class="tdots">${list.map(() => '<i></i>').join('')}</div><button class="tskip">건너뛰기</button><button class="tnext">다음</button></div></div>`;
  document.body.append(root); open = root;
  const spot = root.querySelector('.tspot'), bub = root.querySelector('.tbub');
  let i = 0;
  const close = () => { mark(key); root.remove(); open = null; removeEventListener('resize', place); removeEventListener('keydown', onKey, true); };
  function place() {
    const s = list[i], e = document.querySelector(s.sel); if (!e) return next();
    e.scrollIntoView?.({ block: 'nearest' });
    const r = e.getBoundingClientRect(), pad = 6;
    Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    const bw = bub.offsetWidth, bh = bub.offsetHeight, vw = innerWidth, vh = innerHeight;
    const below = r.bottom + pad + 14 + bh < vh - 8;
    const top = below ? r.bottom + pad + 14 : Math.max(8, r.top - pad - 14 - bh);
    const left = Math.min(vw - bw - 16, Math.max(16, r.left + r.width / 2 - bw / 2));
    Object.assign(bub.style, { top: top + 'px', left: left + 'px' });
  }
  function show() {
    const s = list[i];
    bub.querySelector('b').textContent = s.title; bub.querySelector('p').textContent = s.text;
    root.querySelectorAll('.tdots i').forEach((d, k) => d.classList.toggle('on', k === i));
    root.querySelector('.tnext').textContent = i === list.length - 1 ? '시작하기' : '다음';
    root.querySelector('.tskip').hidden = i === list.length - 1;
    requestAnimationFrame(place);
  }
  function next() { if (++i >= list.length) return close(); show(); }
  const onKey = e => { e.stopPropagation(); if (e.key === 'Escape') close(); else if (e.key === 'Enter' || e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next(); } };
  root.querySelector('.tnext').onclick = e => { e.stopPropagation(); next(); };
  root.querySelector('.tskip').onclick = e => { e.stopPropagation(); close(); };
  root.addEventListener('pointerdown', e => { if (!e.target.closest('.tbub')) { e.stopPropagation(); e.preventDefault(); } }, true);
  addEventListener('resize', place); addEventListener('keydown', onKey, true);
  show();
}
export const tourOpen = () => !!open;
export function closeTour() { open?.querySelector('.tskip')?.click(); }

export const LIST_STEPS = [
  { sel: '.card .shoot', title: '바로 찍기', text: '카메라 단추를 누르면 이 대본이 카메라 위에 떠요. 예시 대본으로 먼저 찍어 보세요.' },
  { sel: '.card', title: '대본 쓰기', text: '카드를 누르면 대본을 고치고, [씬 추가]로 나눠 찍을 수 있어요.' },
  { sel: '.top a[href="#/new"]', title: '새 대본', text: '여기서 새 대본을 써요. 복사한 글을 붙여 넣어도 돼요.' },
  { sel: '#addP', title: '프로젝트로 묶기', text: '영상 기획마다 폴더를 만들어 대본을 정리해요.' },
  { sel: '.planbtn', title: '무료와 프로', text: '무료로 대본 3개까지 써요. 더 쓰려면 여기서 프로로 바꿔요.' },
];
export const SHOOT_STEPS = [
  { sel: '#go', title: '녹화', text: '누르면 3·2·1 뒤에 녹화가 시작되고 대본이 흘러가요. 한 번 더 누르면 멈춰요.' },
  { sel: '#flip', title: '대본 멈추기', text: '화면을 누르면 대본이 멈추고, 다시 누르면 흘러가요.' },
  { sel: '.s-spd', title: '속도', text: '대본이 빠르거나 느리면 −·+로 맞춰요.' },
  { sel: '#fxB', title: '보정', text: '눈 크게·갸름하게·배경 바꾸기는 무료예요. 모두 이 기기 안에서 처리돼요.' },
  { sel: '#mP', title: '화면 비율', text: '릴스·쇼츠는 세로 9:16, 유튜브는 가로 16:9로 찍어요.' },
  { sel: '#setBtn', title: '설정', text: '글자 크기, 색, 좌우 반전, 화질은 설정에서 바꿔요.' },
];

// 새 팀원 첫 화면 안내 (Driver.js 1.3.1, MIT, vendor/driver). 12/05 하진 예약 라이브러리 1번.
// 로그인한 멤버가 홈을 처음 열 때 한 번(kv tour:v1), 설정 › 앱 둘러보기에서 다시. 라이브러리는 그때만 불러와요.
import * as db from './db.js';
let lib = null;
function load() {
  if (lib) return lib;
  lib = new Promise((res, rej) => {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/driver/driver.css' }));
    const s = Object.assign(document.createElement('script'), { src: 'vendor/driver/driver.js.iife.js' });
    s.onload = () => res(window.driver.js.driver); s.onerror = () => { lib = null; rej(new Error('안내를 불러오지 못했어요')); };
    document.head.append(s);
  });
  return lib;
}
const shown = sel => { const el = typeof sel === 'string' ? document.querySelector(sel) : sel; if (!el) return null; const r = el.getBoundingClientRect(); return r.width && r.height && getComputedStyle(el).visibility !== 'hidden' ? el : null; };
const link = to => document.querySelector(`#nav a.navlink[href="#/${to}"]`) || document.querySelector(`#tabbar a[href="#/${to}"]`);

function steps() {
  const pc = innerWidth > 900;
  const S = [];
  const add = (el, title, description, side) => { if (el) S.push({ element: el, popover: { title, description, side } }); };
  S.push({ popover: { title: '소머스튜디오에 오신 걸 환영해요', description: '자주 쓰는 곳만 30초 안에 둘러볼게요. 언제든 닫아도 되고, 설정 › 앱 둘러보기에서 다시 볼 수 있어요.' } });
  if (pc) {
    add(shown('#nav'), '메뉴', '일정 · 기획 · 활동으로 묶여 있어요. 순서는 설정 › 메인 화면에서 바꿔요.', 'right');
    add(shown(link('inbox')), '확인 대기함', '소머AI가 만든 일정·할 일은 바로 저장되지 않고 여기서 확정해요.', 'right');
    add(shown('#msg-fab'), '메신저', '팀 전체 방과 1:1 대화. 화면을 옮겨도 작은 창으로 떠 있어요.', 'left');
    add(shown('#ai-fab'), '소머AI', '"내일 3시 민서랑 촬영"처럼 말하듯 적으면 일정·할 일로 정리해 줘요.', 'left');
  } else {
    add(shown('#tabbar'), '아래 탭', '홈 · 일정 · 소머AI · 대기함 · 메뉴. 다른 화면은 메뉴에 있어요.', 'top');
    add(shown('#tabbar .tab-ai') || shown('#tabbar a[href="#/assistant"]'), '소머AI', '"내일 3시 민서랑 촬영"처럼 말하듯 적으면 일정·할 일로 정리해 줘요. 꾹 누르면 메신저도 열려요.', 'top');
    add(shown(link('inbox')), '확인 대기함', '소머AI가 만든 것은 여기서 확정해요.', 'top');
  }
  add(shown('#view .talk-fab'), '메신저 바로가기', '안 읽은 메시지 수가 여기 떠요.', 'bottom');
  add(shown('#view .home-head [aria-label="메인 화면 편집"]'), '홈 편집', '홈 카드 순서를 끌어서 바꾸고, 안 쓰는 카드는 빼요.', 'bottom');
  S.push({ popover: { title: '다 봤어요', description: '불편한 점은 설정 › 불편 접수하기로 알려 주세요. PM이 보고 고쳐요.' } });
  return S;
}
/* 설명 창이 화면(상태 표시줄 아래 ~ 보이는 아래 끝) 밖이면 안으로. 옮겼으면 화살표는 숨김 */
let safeTop = null;
function keepIn() {
  const po = document.querySelector('.driver-popover'); if (!po) return;
  if (safeTop == null) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px)'; document.body.append(d); safeTop = parseFloat(getComputedStyle(d).paddingTop) || 0; d.remove(); }
  const vv = window.visualViewport, top0 = safeTop + 8, lim = (vv ? Math.min(innerHeight, vv.height + vv.offsetTop) : innerHeight) - 8, W = document.documentElement.clientWidth;
  const r = po.getBoundingClientRect(); let dy = 0, dx = 0;
  if (r.top < top0) dy = top0 - r.top; else if (r.bottom > lim) dy = Math.max(top0 - r.top, lim - r.bottom);
  if (r.left < 8) dx = 8 - r.left; else if (r.right > W - 8) dx = W - 8 - r.right;
  if (!dy && !dx) return;
  const cs = getComputedStyle(po); po.style.top = (parseFloat(cs.top) || 0) + dy + 'px'; po.style.left = (parseFloat(cs.left) || 0) + dx + 'px'; po.style.bottom = 'auto'; po.style.right = 'auto';
  const ar = po.querySelector('.driver-popover-arrow'); if (ar && dy) ar.style.display = 'none';
}
export async function start() {
  const driver = await load();
  const d = driver({ steps: steps(), showProgress: true, progressText: '{{current}} / {{total}}', nextBtnText: '다음', prevBtnText: '이전', doneBtnText: '시작하기', allowClose: true, overlayOpacity: .5, stagePadding: 6, stageRadius: 12, popoverClass: 'somer-tour', smoothScroll: false, onHighlighted: () => keepIn(), onPopoverRender: () => requestAnimationFrame(keepIn) });   /* 12/06 08:56 하진 아이폰: 설명 창이 화면 위로 나감 → 부드러운 스크롤 끔(고정 탭을 스크롤하며 자리를 잘못 잼) + 화면 안으로 밀어 넣기 */
  const re = () => setTimeout(keepIn, 60); addEventListener('resize', re); addEventListener('scroll', re, { passive: true }); window.visualViewport?.addEventListener('resize', re);
  d.drive();
  await db.kvSet('tour:v1', new Date().toISOString());
  return d;
}
/* 홈을 처음 연 로그인 멤버에게 한 번 */
export async function maybe() {
  try { if (localStorage.getItem('tour:off')) return; } catch { }   /* 화면 시험(fakesb)은 끔 */
  if (await db.kvGet('tour:v1', '')) return;
  const sync = await import('./sync.js'); if (!sync.user()) return;
  if (document.querySelector('.modal-bg')) return;
  start().catch(() => { });
}

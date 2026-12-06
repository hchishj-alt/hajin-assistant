// 폰 플리 시험판 (12/07 02:59 하진 "mp3처럼 하는 기능 한번 만들어 보자, 별로면 다른 거 안 건드리고 지울 수 있게").
// 이 파일 하나 + app.js 의 import 한 줄이 전부. 지우려면 둘만 지우면 됨(화면 모양도 여기서 넣음, today.js 안 건드림).
// · 폰 홈 메신저 동그라미 왼쪽에 ♪ 단추 → 아래에서 올라오는 판. 목록·폴더는 PC 플리와 같은 공유 목록(tracks·tfolders).
// · mp3 같은 음원 링크: <audio>로 틀어서 다른 앱·잠금 화면에서도 계속, 잠금 화면 ⏮⏯⏭.
// · 유튜브·사운드클라우드: 판 안에 보이는 재생기로. 폰 규칙상 앱을 화면에 띄워 둔 동안만 나옴 → [검은 화면으로 듣기](화면 안 꺼짐 + 검정).
// · 재생 상태는 이 폰에만(localStorage musicm:now). PC 플리(music.js)의 재생 상태와 섞지 않음.
import { h, ic, toast } from './ui.js';
import * as db from './db.js';

const isPhone = () => matchMedia('(max-width:900px) and (pointer:coarse)').matches;
const K = 'musicm:now';
let st = { cur: '', loop: 'all', shuffle: false };
try { Object.assign(st, JSON.parse(localStorage.getItem(K) || '{}')); } catch { }
const save = () => { try { localStorage.setItem(K, JSON.stringify(st)); } catch { } };

let M = null;            /* music.js (링크 읽기·담기만 빌려 씀) */
let Q = [];              /* 지금 목록(공유) 캐시: 누르는 순간 바로 틀려고(아이폰은 누른 그 순간에만 소리를 허락함) */
let sheet = null, tab = 'q', playing = false, kind = '';
const audio = new Audio(); audio.preload = 'auto';
let yt = null, ytReady = null, sc = null, scFrame = null;

/* ───────── 화면 모양(이 파일 안에만) ───────── */
const CSS = `
.plm-btn{position:relative;display:grid;place-items:center;width:44px;height:44px;padding:0;border:calc(var(--bw,1px)*1) solid var(--line);border-radius:calc(12px*var(--rd,1));background:var(--card);color:var(--ink);cursor:pointer}
.plm-btn.on{color:var(--acc)}
.plm-btn.on::after{content:'';position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:99px;background:var(--acc)}
.plm-wrap{position:fixed;inset:0;z-index:55;pointer-events:none}
.plm-dim{position:absolute;inset:0;background:rgba(0,0,0,.35);opacity:0;transition:opacity .2s}
.plm-sheet{position:absolute;left:0;right:0;bottom:0;max-height:88dvh;display:flex;flex-direction:column;gap:10px;padding:8px 16px calc(14px + env(safe-area-inset-bottom));background:var(--card);color:var(--ink);border-radius:20px 20px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.18);transform:translateY(105%);transition:transform .3s cubic-bezier(.32,.72,0,1)}
.plm-wrap.open{pointer-events:auto}.plm-wrap.open .plm-dim{opacity:1}.plm-wrap.open .plm-sheet{transform:none}
.plm-grab{align-self:center;width:40px;height:5px;border-radius:9px;background:var(--line);margin:2px 0 2px}
.plm-head{display:flex;align-items:center;gap:8px}.plm-head b{flex:1;font-size:17px}
.plm-x{width:44px;height:44px;display:grid;place-items:center;border:0;background:none;color:var(--ink3);border-radius:99px}
.plm-stage{border-radius:14px;overflow:hidden;background:#000;aspect-ratio:16/9;position:relative}
.plm-stage.au,.plm-stage.none{aspect-ratio:auto;height:72px;background:var(--bg2);display:flex;align-items:center;gap:12px;padding:0 12px}
.plm-stage.sc{aspect-ratio:auto;height:120px;background:var(--bg2)}
.plm-stage iframe,.plm-stage .plm-yt,.plm-stage .plm-sc{position:absolute;inset:0;width:100%;height:100%;border:0}
.plm-stage .plm-yt,.plm-stage .plm-sc{display:none}.plm-stage.yt .plm-yt,.plm-stage.sc .plm-sc{display:block}
.plm-art{display:none;align-items:center;gap:12px;min-width:0}.plm-stage.au .plm-art,.plm-stage.none .plm-art{display:flex}
.plm-art .ic{width:44px;height:44px;display:grid;place-items:center;border-radius:10px;background:var(--card);color:var(--acc);flex:none}
.plm-art small{display:block;color:var(--ink3);font-size:12px}
.plm-now{font-weight:700;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.plm-ctl{display:flex;align-items:center;justify-content:center;gap:6px}
.plm-ib{width:48px;height:48px;display:grid;place-items:center;border:0;border-radius:99px;background:none;color:var(--ink);position:relative}
.plm-ib[aria-pressed="true"]{color:var(--acc)}
.plm-ib.plm-play{width:60px;height:60px;background:var(--ink);color:var(--card)}
.plm-one{position:absolute;right:11px;bottom:11px;font-size:9px;font-weight:800}
.plm-tip{margin:0;font-size:12px;color:var(--ink3);text-align:center;line-height:1.45}
.plm-dark[hidden]{display:none}
.plm-dark{display:flex;align-items:center;justify-content:center;gap:6px;min-height:44px;border:calc(var(--bw,1px)*1) solid var(--line);border-radius:12px;background:var(--bg2);color:var(--ink);font:inherit;font-weight:650;font-size:14px}
.plm-add{display:flex;gap:6px}.plm-add input{flex:1;min-width:0;min-height:44px;font-size:16px}.plm-add .btn{min-height:44px}
.plm-tabs{display:flex;border-bottom:1px solid var(--line)}
.plm-tabs button{flex:1;min-height:44px;border:0;background:none;color:var(--ink3);font:inherit;font-weight:650;font-size:14px;border-bottom:2px solid transparent}
.plm-tabs button[aria-selected="true"]{color:var(--ink);border-bottom-color:var(--ink)}
.plm-list{flex:1;min-height:120px;overflow:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:2px}
.plm-row{display:flex;align-items:center;gap:10px;min-height:52px;padding:4px 4px 4px 6px;border-radius:10px}
.plm-row.cur{background:color-mix(in srgb,var(--acc) 10%,transparent)}.plm-row.cur b{color:var(--acc)}
.plm-pick{flex:1;min-width:0;display:flex;align-items:center;gap:10px;min-height:44px;border:0;background:none;color:inherit;font:inherit;text-align:left;padding:0}
.plm-th{flex:none;width:52px;height:30px;border-radius:6px;overflow:hidden;background:var(--bg2);display:grid;place-items:center;color:var(--ink3)}
.plm-th img{width:100%;height:100%;object-fit:cover}
.plm-tt{min-width:0;display:flex;flex-direction:column}
.plm-tt b{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.plm-tt small{font-size:11px;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.plm-row .plm-ib{width:44px;height:44px;color:var(--ink3);flex:none}
.plm-empty{margin:18px 6px;font-size:13px;color:var(--ink3);text-align:center}
.plm-f{display:flex;align-items:center;gap:8px;min-height:52px;padding:0 4px 0 8px;border:1px solid var(--line);border-radius:12px;margin-bottom:6px}
.plm-f b{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.plm-f .btn{min-height:44px}
.plm-black{position:fixed;inset:0;z-index:80;background:#000;color:#555;display:none;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center;font-size:13px;user-select:none}
.plm-black.on{display:flex}.plm-black b{color:#777;font-size:14px;max-width:90%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

/* ───────── 소리 ───────── */
const loadJS = src => new Promise((ok, no) => { if ([...document.scripts].some(s => s.src === src)) return ok(); const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = no; document.head.append(s); });
function ensureYT() {
  if (ytReady) return ytReady;
  ytReady = new Promise(ok => {
    const go = () => { yt = new window.YT.Player(sheet.querySelector('.plm-yt'), { width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, autoplay: 0 },
      events: { onReady: () => ok(yt), onStateChange: e => { if (kind !== 'yt') return; if (e.data === 0) next(false); playing = e.data === 1 || e.data === 3 ? true : e.data === 2 || e.data === 0 ? false : playing; paintCtl(); }, onError: () => { if (kind === 'yt') { toast('이 유튜브 곡은 다른 곳에서 재생을 막아 둬서 건너뛰어요'); next(true); } } } }); };
    if (window.YT && window.YT.Player) return go();
    const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch { } go(); };
    loadJS('https://www.youtube.com/iframe_api').catch(() => { ytReady = null; });
    const t = setInterval(() => { if (window.YT && window.YT.Player && !yt) { clearInterval(t); go(); } }, 500); setTimeout(() => clearInterval(t), 15000);
  });
  return ytReady;
}
async function ensureSC() { if (!window.SC || !window.SC.Widget) await loadJS('https://w.soundcloud.com/player/api.js'); }
function stopOthers(keep) {
  if (keep !== 'au') { try { audio.pause(); } catch { } }
  if (keep !== 'yt') { try { yt && yt.pauseVideo && yt.pauseVideo(); } catch { } }
  if (keep !== 'sc') { try { sc && sc.pause(); } catch { } }
}
/* 아이폰: 음원 재생기는 처음 한 번 누른 순간에 깨워 둬야 나중에 저절로 다음 곡을 틀 수 있음 */
let woke = false;
function wake() { if (woke) return; woke = true; try { audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='; const p = audio.play(); p && p.then(() => audio.pause()).catch(() => { }); } catch { } }

/* 누른 순간(같은 흐름)에 바로 부름. t는 Q 안의 곡 */
function playT(t, fromTap = true) {
  if (!t) return;
  if (fromTap && t.src !== 'au') wake();
  st.cur = t.id; save(); kind = t.src; stopOthers(t.src); setStage(t);
  if (t.src === 'au') { if (audio.src !== t.key) audio.src = t.key; const p = audio.play(); playing = true; p && p.catch(() => { playing = false; paintCtl(); toast('이 음원은 재생이 안 돼요. 링크를 확인해 주세요'); }); }
  else if (t.src === 'yt') { if (yt && yt.loadVideoById) yt.loadVideoById(t.key); else ensureYT().then(p => p.loadVideoById(t.key)); playing = true; hintTap(); }
  else if (t.src === 'sc') { const go = () => { if (!scFrame) { scFrame = h('iframe.plm-sc', { title: '사운드클라우드', allow: 'autoplay', src: 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(t.key) + '&auto_play=true&visual=false&show_comments=false' }); sheet.querySelector('.plm-stage').append(scFrame); sc = window.SC.Widget(scFrame); sc.bind(window.SC.Widget.Events.FINISH, () => { if (kind === 'sc') next(false); }); sc.bind(window.SC.Widget.Events.PLAY, () => { playing = true; paintCtl(); }); sc.bind(window.SC.Widget.Events.PAUSE, () => { playing = false; paintCtl(); }); } else sc.load(t.key, { auto_play: true, visual: false, show_comments: false }); }; window.SC && window.SC.Widget ? go() : ensureSC().then(go); playing = true; }
  media(t); paint();
}
let tipT = 0;
function hintTap() { clearTimeout(tipT); tipT = setTimeout(() => { try { if (kind === 'yt' && yt && yt.getPlayerState && yt.getPlayerState() !== 1) { playing = false; paintCtl(); toast('소리가 안 나면 영상을 한 번 눌러 주세요'); } } catch { } }, 3500); }
function pauseNow() { stopOthers(''); playing = false; paintCtl(); media(cur()); }
function resumeNow() {
  const t = cur(); if (!t) return playT(Q[0]);
  if (kind !== t.src) return playT(t);
  if (t.src === 'au') { audio.play().catch(() => { }); playing = true; }
  else if (t.src === 'yt' && yt) { yt.playVideo(); playing = true; hintTap(); }
  else if (t.src === 'sc' && sc) { sc.play(); playing = true; }
  else return playT(t);
  paintCtl(); media(t);
}
const cur = () => Q.find(t => t.id === st.cur) || null;
function next(tap = true) {
  if (!Q.length) return;
  const c = cur(), i = c ? Q.indexOf(c) : -1;
  if (c && st.loop === 'one' && !tap) return playT(c, false);
  let n = st.shuffle && Q.length > 1 ? Q.filter(t => t !== c)[Math.floor(Math.random() * (Q.length - 1))] : Q[i + 1];
  if (!n && st.loop !== 'off') n = Q[0];
  if (!n) { playing = false; paintCtl(); return; }
  playT(n, tap);
}
function prev() { const c = cur(), i = c ? Q.indexOf(c) : 0; if (kind === 'au' && audio.currentTime > 4) { audio.currentTime = 0; return; } playT(Q[(i - 1 + Q.length) % Q.length]); }
audio.addEventListener('ended', () => { if (kind === 'au' && audio.src.startsWith('http')) next(false); });
audio.addEventListener('pause', () => { if (kind === 'au') { playing = false; paintCtl(); } });
audio.addEventListener('play', () => { if (kind === 'au' && audio.src.startsWith('http')) { playing = true; paintCtl(); } });

/* 잠금 화면·알림의 곡 이름과 ⏮⏯⏭ (음원 링크에서 제일 잘 됨) */
/* 12/07 03:54 하진 "해 보자, 대신 원래 것으로 되돌릴 수 있게": false로 바꾸면 v1.104.1과 같음(모든 곡을 우리가 잠금 화면에 올림) */
const YT_BG_TRY = true;
function media(t) {
  const ms = navigator.mediaSession; if (!ms || !window.MediaMetadata) return;
  /* 유튜브·사클은 잠금 화면·제어 센터를 그 영상이 직접 잡게 둠(12/07 하진: 앱 안 영상이 사파리처럼 ▶로 이어지게).
     우리가 잡으면 앱을 내린 사이 우리 코드가 멈춰 있어서 ▶가 안 먹음. 음원(<audio>)일 때만 우리가 잡음 */
  const mine = t && (!YT_BG_TRY || t.src === 'au');
  try {
    for (const [a, f] of [['play', resumeNow], ['pause', pauseNow], ['previoustrack', prev], ['nexttrack', () => next(true)]]) ms.setActionHandler(a, mine ? f : null);
    ms.metadata = mine ? new MediaMetadata({ title: t.title || '', artist: t.artist || '소머 플레이리스트', artwork: t.thumb ? [{ src: t.thumb, sizes: '320x180' }] : [] }) : null;
    if (mine) ms.playbackState = playing ? 'playing' : 'paused';
  } catch { }
}

/* ───────── 검은 화면으로 듣기: 화면이 안 꺼지게 잡고 검게. 누르면 돌아옴 ───────── */
let lock = null, black = null;
async function darkOn() {
  if (!black) { black = h('div.plm-black', { onclick: darkOff }, h('b'), h('span', '누르면 돌아가요'), h('span', '다른 앱으로 가면 유튜브·사클은 멈춰요')); document.body.append(black); }
  black.querySelector('b').textContent = (cur() && cur().title) || '플레이리스트';
  black.classList.add('on');
  try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; }
  if (!lock) toast('이 폰은 화면 꺼짐을 막지 못해요. 설정에서 자동 잠금을 길게 해 주세요');
}
function darkOff() { black && black.classList.remove('on'); try { lock && lock.release(); } catch { } lock = null; }
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && black && black.classList.contains('on') && !lock) { try { lock = await navigator.wakeLock?.request('screen'); } catch { } } });

/* ───────── 판 ───────── */
const ib = (name, label, fn, cls = '') => h('button.plm-ib' + cls, { type: 'button', 'aria-label': label, title: label, onclick: fn }, ic(name, 20));
const SRCN = { yt: '유튜브', sc: '사운드클라우드', au: '음원' };
function build() {
  const inp = h('input.in', { type: 'url', placeholder: '유튜브·사클·mp3·드라이브 링크', 'aria-label': '곡 링크', onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) addLink(inp); } });
  sheet = h('div.plm-wrap', { 'aria-hidden': 'true' },
    h('div.plm-dim', { onclick: close }),
    h('div.plm-sheet', { role: 'dialog', 'aria-label': '플레이리스트' },
      h('div.plm-grab'),
      h('div.plm-head', h('b', '플레이리스트'), h('button.plm-x', { type: 'button', 'aria-label': '닫기 (노래는 계속)', onclick: close }, ic('down', 22))),
      h('div.plm-stage.none', h('div.plm-yt'), h('div.plm-art', ic('music', 22), h('div', { style: { minWidth: '0' } }, h('div.plm-now'), h('small.plm-by')))),
      h('div.plm-ctl',
        h('button.plm-ib.plm-shuf', { type: 'button', 'aria-label': '랜덤', onclick: () => { st.shuffle = !st.shuffle; save(); paintCtl(); } }, ic('shuffle', 20)),
        ib('prev', '이전 곡', prev),
        h('button.plm-ib.plm-play', { type: 'button', 'aria-label': '재생', onclick: () => playing ? pauseNow() : resumeNow() }, ic('play', 24)),
        ib('next', '다음 곡', () => next(true)),
        h('button.plm-ib.plm-loop', { type: 'button', 'aria-label': '반복', onclick: () => { st.loop = { off: 'all', all: 'one', one: 'off' }[st.loop] || 'all'; save(); paintCtl(); } }, ic('repeat', 20), h('span.plm-one', { hidden: true }, '1'))),
      h('p.plm-tip'),
      h('button.plm-dark', { type: 'button', onclick: darkOn }, ic('moon', 16), '검은 화면으로 듣기'),
      h('div.plm-add', inp, h('button.btn.sm', { type: 'button', onclick: () => addLink(inp) }, ic('plus', 14), '담기')),
      h('div.plm-tabs', { role: 'tablist' }, ...[['q', '지금 목록'], ['f', '폴더']].map(([k, n]) => h('button', { type: 'button', role: 'tab', 'data-t': k, onclick: () => { tab = k; paint(); } }, n))),
      h('div.plm-list')));
  document.body.append(sheet);
  /* 아래로 끌어 닫기 */
  const sh = sheet.querySelector('.plm-sheet'); let y0 = null;
  sh.querySelector('.plm-grab').parentElement.addEventListener('touchstart', e => { if (e.target.closest('.plm-list,.plm-stage,input')) return; y0 = e.touches[0].clientY; }, { passive: true });
  sh.addEventListener('touchmove', e => { if (y0 == null) return; const d = Math.max(0, e.touches[0].clientY - y0); sh.style.transition = 'none'; sh.style.transform = `translateY(${d}px)`; }, { passive: true });
  sh.addEventListener('touchend', e => { if (y0 == null) return; const d = (e.changedTouches[0].clientY - y0); y0 = null; sh.style.transition = ''; sh.style.transform = ''; if (d > 90) close(); });
  addEventListener('hashchange', close);
}
/* 구글 드라이브 공유 링크(…/file/d/ID/…, open?id=ID) → 바로 받는 주소로 바꿔 음원으로 넣음. 파일 이름은 밖에서 못 읽어서 물어봄 */
function driveAudio(v) {
  let u; try { u = new URL(v); } catch { return null; }
  if (!/(^|\.)drive\.google\.com$/.test(u.hostname) && u.hostname !== 'docs.google.com') return null;
  const id = (u.pathname.match(/\/file\/d\/([\w-]{10,})/) || [])[1] || u.searchParams.get('id') || '';
  if (!/^[\w-]{10,}$/.test(id)) return null;
  const title = (prompt('곡 이름을 적어 주세요 (드라이브 파일 이름은 앱에서 못 읽어요)', '') || '').trim().slice(0, 80) || '드라이브 음원';
  return { src: 'au', key: 'https://drive.google.com/uc?export=download&id=' + id, title, artist: '', thumb: '' };
}
async function addLink(inp) {
  const v = inp.value.trim(); if (!v) return toast('링크를 붙여 넣어 주세요');
  try { const d = driveAudio(v); const items = d ? [d] : await M.resolve(v); const r = await M.addTracks(items); inp.value = ''; toast(M.addedMsg(r)); await refresh(); }
  catch (e) { toast(e.message || '담지 못했어요'); }
}
function open() { if (!sheet) build(); sheet.classList.add('open'); sheet.setAttribute('aria-hidden', 'false'); refresh(); if (cur() && cur().src === 'yt') ensureYT(); }
function close() { if (!sheet) return; sheet.classList.remove('open'); sheet.setAttribute('aria-hidden', 'true'); }
async function refresh() { Q = await M.queue(); if (!st.cur && Q[0]) { st.cur = Q[0].id; save(); } const c = cur(); if (c && !kind) setStage(c); else if (c && c.src === 'yt') ensureYT(); paint(); }
function setStage(t) {
  if (!sheet) return; const s = sheet.querySelector('.plm-stage');
  s.className = 'plm-stage ' + (t ? t.src : 'none');
  sheet.querySelector('.plm-now').textContent = t ? t.title || '제목 없음' : '링크를 넣어 시작해요';
  sheet.querySelector('.plm-by').textContent = t ? [SRCN[t.src], t.by ? t.by + ' 님이 넣음' : ''].filter(Boolean).join(' · ') : '';
  if (t && t.src === 'yt') ensureYT().then(p => { try { if (!playing && kind !== 'yt' && p.cueVideoById) p.cueVideoById(t.key); } catch { } });
}
function paintCtl() {
  const b = document.querySelector('.plm-btn'); if (b) { b.classList.toggle('on', playing); b.setAttribute('aria-label', playing ? '플레이리스트 (재생 중)' : '플레이리스트'); }
  if (!sheet) return;
  const pb = sheet.querySelector('.plm-play'); pb.replaceChildren(ic(playing ? 'pause' : 'play', 24)); pb.setAttribute('aria-label', playing ? '멈춤' : '재생');
  sheet.querySelector('.plm-shuf').setAttribute('aria-pressed', String(st.shuffle));
  const lp = sheet.querySelector('.plm-loop'); lp.setAttribute('aria-pressed', String(st.loop !== 'off')); lp.setAttribute('aria-label', { off: '반복 끔', all: '전체 반복', one: '한 곡 반복' }[st.loop]); lp.querySelector('.plm-one').hidden = st.loop !== 'one';
  const c = cur(); const k = c ? c.src : '';
  sheet.querySelector('.plm-tip').textContent = k === 'au' ? '음원 링크는 다른 앱을 쓰거나 화면을 잠가도 계속 나와요.' : k ? '유튜브·사클은 이 화면을 띄워 둔 동안만 나와요. 폰을 내려놓을 땐 검은 화면으로 들어요.' : '';
  sheet.querySelector('.plm-dark').hidden = !k || k === 'au';
  try { if (navigator.mediaSession) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; } catch { }
}
async function paint() {
  paintCtl(); if (!sheet || !sheet.classList.contains('open')) return;
  sheet.querySelectorAll('.plm-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === tab)));
  const box = sheet.querySelector('.plm-list'); box.replaceChildren();
  if (tab === 'q') {
    if (!Q.length) return box.append(h('p.plm-empty', '지금 목록이 비어 있어요. 위에 링크를 넣거나 폴더에서 담아요.'));
    for (const t of Q) box.append(h('div.plm-row' + (t.id === st.cur ? '.cur' : ''),
      h('button.plm-pick', { type: 'button', onclick: () => playT(t) }, h('span.plm-th', t.thumb ? h('img', { src: t.thumb, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : ic('music', 16)), h('span.plm-tt', h('b', t.title || '제목 없음'), h('small', [SRCN[t.src], t.by ? t.by + ' 님이 넣음' : ''].filter(Boolean).join(' · ')))),
      ib('minus', '목록에서 빼기', async () => { if (t.id === st.cur && playing) next(true); await db.remove(t.id); toast('목록에서 뺐어요', { label: '되돌리기', fn: async () => { await db.patch(t.id, { deleted: false }); refresh(); } }); refresh(); })));
  } else {
    const fs = (await db.list('tfolders')).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    if (!fs.length) return box.append(h('p.plm-empty', '아직 폴더가 없어요. 폴더는 PC 플리에서 만들어요.'));
    for (const f of fs) box.append(h('div.plm-f', ic('folder', 18), h('b', f.name), h('small.faint', `${(f.items || []).length}곡`),
      h('button.btn.sm', { type: 'button', disabled: !(f.items || []).length, onclick: async () => { toast(M.addedMsg(await M.addTracks(f.items || []))); tab = 'q'; await refresh(); } }, ic('plus', 14), '담기')));
  }
}

/* ───────── 홈 메신저 동그라미 왼쪽에 ♪ 단추 ───────── */
function place() {
  if (!isPhone()) { document.querySelectorAll('.plm-btn').forEach(b => b.remove()); return; }
  const talk = document.querySelector('#view .today-acts-r .talk-fab'); if (!talk || talk.previousElementSibling?.classList.contains('plm-btn')) return;
  talk.before(h('button.plm-btn', { type: 'button', 'aria-label': '플레이리스트', title: '플레이리스트', onclick: open }, ic('music', 18)));
  paintCtl();
}
let started = false;
export async function start() {
  if (started) return; started = true;
  const q = new URLSearchParams(location.search); if (q.has('widget') || q.has('inwidget')) return;
  M = await import('./music.js');
  if (!document.getElementById('plm-css')) { const s = document.createElement('style'); s.id = 'plm-css'; s.textContent = CSS; document.head.append(s); }
  const v = document.getElementById('view') || document.body; let t = 0;
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(place, 30); }).observe(v, { childList: true, subtree: true });
  matchMedia('(max-width:900px) and (pointer:coarse)').addEventListener('change', place); place();
  let r = 0; db.onChange(col => { if (!['tracks', 'tfolders'].includes(col) || !isPhone()) return; clearTimeout(r); r = setTimeout(refresh, 80); });
  if (isPhone()) Q = await M.queue();
}

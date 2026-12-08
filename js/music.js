// 팀 플레이리스트 (12/06 하진): 블로그 배경음악처럼 PC 화면 오른쪽 위 작은 플레이어. 작업하면서 듣는 용도.
// · 유튜브(영상·재생목록·믹스), 사운드클라우드(곡·세트), mp3 같은 음원 링크를 붙여 넣으면 '지금 목록'에 쌓이고 차례대로 재생.
// · 팀원 누구나 넣고 빼고 넘길 수 있음(디스코드 음악 봇처럼). 소리는 '이 컴퓨터에서 재생'을 누른 컴퓨터 한 대에서만 남(작업실 한 컴퓨터).
//   다른 기기는 지금 곡·다음 곡을 보면서 넣기·넘기기만. 볼륨은 기기마다.
// · 반복(끔·전체·한 곡), 랜덤(켬·끔)은 같이 씀. 다음 곡을 고르는 건 소리 나는 컴퓨터 한 곳이라 모두 같은 순서로 보임.
// · 지난 곡: 들은 곡 기록(tplays), 다시 담기·폴더에 저장. 폴더(tfolders)는 저장함: 폴더에서 바로 듣지 않고 '+ 담기'로 지금 목록에 올려 들음.
// 키·결제 없음: YouTube IFrame API, SoundCloud Widget API, <audio>. 애플뮤직·멜론·벅스·스포티파이 전곡은 다른 사이트에서 재생을 막아 둬서 안 됨.
// 모바일은 나중(하진: PC 먼저).
import { h, ic, toast } from './ui.js';
import * as db from './db.js';

const TEAM = 'team-main', NOW = 'plnow-main', LOG_MAX = 300;
/* PC '소머 위젯' 프로그램 안(?widget=1)이면 창이 좁아도 막대를 띄움 */
const WG = new URLSearchParams(location.search).has('widget');
const wide = () => WG || !matchMedia('(max-width:900px)').matches;
let devId = 'd-local';
/* 탭마다 따로(같은 컴퓨터에 앱 창이 둘이면 둘 다 소리 내고 지난 곡이 두 번 찍혔음, 12/06). 새로고침해도 같은 탭이면 그대로 */
try { devId = sessionStorage.getItem('music:dev') || ''; if (!devId) { devId = 'd' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('music:dev', devId); } } catch { }

/* ───────── 링크 읽기 ───────── */
const YTID = /^[\w-]{11}$/;
export function parse(raw) {
  let u; try { u = new URL(String(raw || '').trim()); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  if (host === 'youtu.be') { const v = u.pathname.slice(1).split('/')[0]; return YTID.test(v) ? { src: 'yt', key: v, list: u.searchParams.get('list') || '' } : null; }
  if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
    const v = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/) || [])[1] || '', list = u.searchParams.get('list') || '';
    if (YTID.test(v) || list) return { src: 'yt', key: YTID.test(v) ? v : '', list };
    return null;
  }
  if (host === 'soundcloud.com' || host === 'on.soundcloud.com' || host === 'api.soundcloud.com') return { src: 'sc', key: u.origin + u.pathname.replace(/\/$/, ''), set: /\/sets\//.test(u.pathname) };
  if (/\.(mp3|m4a|ogg|oga|opus|wav|aac|flac)$/i.test(u.pathname)) return { src: 'au', key: u.href };
  return { src: 'no', host };
}
const NOPE = { 'music.apple.com': '애플뮤직', 'melon.com': '멜론', 'music.bugs.co.kr': '벅스', 'open.spotify.com': '스포티파이', 'genie.co.kr': '지니', 'vibe.naver.com': '바이브', 'flo.com': '플로' };
const urlOf = t => t.src === 'yt' ? 'https://www.youtube.com/watch?v=' + t.key : t.key;
const thumbOf = t => t.src === 'yt' ? `https://i.ytimg.com/vi/${t.key}/mqdefault.jpg` : '';
const SRCN = { yt: 'YouTube', sc: 'SoundCloud', au: '음원 파일' };

async function oembed(t) {
  const api = t.src === 'yt' ? 'https://www.youtube.com/oembed?format=json&url=' : t.src === 'sc' ? 'https://soundcloud.com/oembed?format=json&url=' : '';
  if (!api) return { title: decodeURIComponent(t.key.split('/').pop() || '음원') };
  try { const r = await fetch(api + encodeURIComponent(urlOf(t)), { signal: AbortSignal.timeout(8000) }); if (r.ok) { const j = await r.json(); return { title: j.title || '', artist: j.author_name || '', thumb: j.thumbnail_url || '' }; } } catch { }
  return {};
}

/* ───────── 바깥 재생기 불러오기 ───────── */
const scripts = new Map();
const loadScript = src => { if (!scripts.has(src)) scripts.set(src, new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = () => { scripts.delete(src); no(new Error('불러오지 못했어요')); }; document.head.append(s); })); return scripts.get(src); };
let ytP = null;
function loadYT() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (!ytP) ytP = new Promise((ok, no) => { const prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = () => { try { prev && prev(); } catch { } ok(window.YT); }; loadScript('https://www.youtube.com/iframe_api').catch(e => { ytP = null; no(e); }); setTimeout(() => { if (window.YT && window.YT.Player) ok(window.YT); }, 4000); });
  return ytP;
}
const loadSC = () => window.SC && window.SC.Widget ? Promise.resolve(window.SC) : loadScript('https://w.soundcloud.com/player/api.js').then(() => window.SC);

/* 유튜브 재생목록·믹스(list=RD…)를 곡 번호로 풀기: 숨긴 플레이어에 목록을 걸고 getPlaylist()를 읽음(키 없이 되는 길) */
async function ytList(list, first = '') {
  const YT = await loadYT(); const box = h('div', { style: { position: 'fixed', left: '-9999px', top: '0', width: '320px', height: '180px' } }); const el = h('div'); box.append(el); document.body.append(box);
  try {
    const ids = await new Promise(res => {
      let done = false; const end = v => { if (!done) { done = true; res(v); } };
      const p = new YT.Player(el, { width: 320, height: 180, playerVars: { listType: 'playlist', list, autoplay: 0, mute: 1 }, events: { onReady: () => { let n = 0; const tick = () => { let a = null; try { a = p.getPlaylist(); } catch { } if (a && a.length) return end(a); if (++n > 40) return end([]); setTimeout(tick, 250); }; tick(); }, onError: () => end([]) } });
      setTimeout(() => end([]), 15000);
    });
    const out = [...new Set([first, ...ids].filter(x => YTID.test(x || '')))];
    return out.slice(0, 100);
  } finally { box.remove(); }
}

/* 사운드클라우드 세트(플리) → 곡들. 숨긴 위젯에 세트를 불러 getSounds (12/06 하진: 세트가 한 덩어리로 들어가고 안 틀렸음).
   뒤쪽 곡은 id만 오기도 해서 api.soundcloud.com/tracks/{id} 주소로 넣고 제목은 oEmbed로 */
async function scList(url) {
  const SC = await loadSC(); const f = h('iframe', { title: '사운드클라우드 목록 읽기', allow: 'autoplay', src: 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url) + '&auto_play=false', style: { position: 'fixed', left: '-9999px', top: '0', width: '320px', height: '120px' } });
  document.body.append(f);
  try {
    return await new Promise(res => {
      let done = false; const end = v => { if (!done) { done = true; res(v); } }; const w = SC.Widget(f);
      w.bind(SC.Widget.Events.READY, () => { let n = 0, last = -1; const tick = () => w.getSounds(a => { a = a || []; if (a.length && a.length === last && a.every(x => x && x.id)) return end(a); last = a.length; if (++n > (a.length ? 24 : 8)) return end(a); setTimeout(tick, 500); }); tick(); });
      w.bind(SC.Widget.Events.ERROR, () => end([])); setTimeout(() => end([]), 20000);
    }).then(a => a.filter(x => x && x.id).slice(0, 200).map(x => ({ src: 'sc', key: x.permalink_url || `https://api.soundcloud.com/tracks/${x.id}`, title: x.title || '', artist: (x.user && x.user.username) || '', thumb: x.artwork_url || '' })));
  } finally { f.remove(); }
}
/* 링크 하나 → 넣을 곡들 [{src,key,title,artist,thumb}] */
export async function resolve(raw) {
  const p = parse(raw); if (!p) throw new Error('링크 모양이 아니에요');
  if (p.src === 'no') { const n = Object.entries(NOPE).find(([k]) => p.host.endsWith(k)); throw new Error(n ? `${n[1]}은 다른 사이트에서 재생을 막아 둬서 못 넣어요. 같은 곡을 유튜브나 사운드클라우드 링크로 넣어 주세요.` : '유튜브·사운드클라우드·음원 파일(mp3 등) 링크만 넣을 수 있어요.'); }
  let items = [];
  if (p.src === 'yt' && p.list) { const ids = await ytList(p.list, p.key).catch(() => []); items = (ids.length ? ids : [p.key]).filter(Boolean).map(key => ({ src: 'yt', key })); }
  else if (p.src === 'sc' && p.set) { items = await scList(p.key).catch(() => []); if (!items.length) throw new Error('사운드클라우드 플리를 읽지 못했어요. 비공개거나 지워진 플리일 수 있어요'); }
  else items = [{ src: p.src, key: p.key }];
  if (!items.length) throw new Error('목록을 읽지 못했어요');
  await Promise.all(items.map(async (t, i) => { if (t.title && t.thumb) return; await new Promise(r => setTimeout(r, Math.min(i, 30) * 60)); const o = await oembed(t); Object.assign(t, { title: t.title || o.title || (t.src === 'yt' ? '유튜브 영상' : t.key), artist: t.artist || o.artist || '', thumb: t.thumb || o.thumb || thumbOf(t) }); }));
  await canonize(items);
  return items;
}
/* AI(Gemini, 앱에 키가 있을 때)로 '가수|곡' 한 줄 이름 붙이기: 'IU - 밤편지 (MV)'와 '아이유 밤편지 가사'를 같은 곡으로 알아봄. 실패하면 제목 비교만 */
async function canonize(items) {
  try {
    const AI = await import('./ai.js'); if (!(await AI.enabled())) return;
    const list = items.slice(0, 60).map((t, i) => `${i}\t${t.title}\t${t.artist}`).join('\n');
    const out = await AI.ask(`아래는 음악 영상·곡 제목과 올린 채널이야. 줄마다 실제 가수와 곡 이름을 알아내서 JSON 배열로만 답해: [{"i":번호,"a":"가수","s":"곡"}]. 가수는 가장 널리 쓰는 영어 표기 소문자(예: iu, newjeans, bts), 곡은 원래 곡 이름 소문자(번역·MV·가사·라이브 같은 말 빼기). 곡이 아니면 s를 빈칸으로.\n${list}`, { json: true, fast: true, ms: 12000 });
    for (const x of Array.isArray(out) ? out : []) { const t = items[+x.i]; const a = String(x.a || '').trim().toLowerCase(), so = String(x.s || '').trim().toLowerCase(); if (t && so) t.canon = (a + '|' + so).replace(/\s+/g, ' '); }
  } catch { }
}

/* ───────── 공유 기록 ───────── */
const meName = () => db.kvGet('name', '');
export const queue = async () => (await db.list('tracks')).sort((a, b) => (a.order || 0) - (b.order || 0));
/* 재생은 컴퓨터마다 따로 (12/06 08:04 하진 "다른 컴퓨터에서도 동시에 틀 수 있어야지, 재생목록만 실시간 공유, 트는 건 자유"):
   지금 곡·재생/멈춤·반복·랜덤은 이 컴퓨터 localStorage(music:now). 목록·폴더·지난 곡만 공유. 처음엔 예전 공유 기록(plnow)의 곡·반복·랜덤을 이어받음 */
const NOWK = 'music:now';
let nowMem = null;
const nowDoc = async () => {
  if (nowMem) return { ...nowMem };
  try { const v = JSON.parse(localStorage.getItem(NOWK) || 'null'); if (v && typeof v === 'object') return { ...(nowMem = v) }; } catch { }
  let o = null; try { o = await db.get(NOW); } catch { }
  nowMem = { cur: (o && o.cur) || '', playing: false, loop: (o && o.loop) || 'off', shuffle: !!(o && o.shuffle), rev: 0 };
  return { ...nowMem };
};
let nowT = 0;
const setNow = async patch => {
  nowMem = { ...(await nowDoc()), ...patch }; delete nowMem.speaker;
  try { localStorage.setItem(NOWK, JSON.stringify(nowMem)); } catch { }
  clearTimeout(nowT); nowT = setTimeout(async () => { await reconcile(); paint(); }, 0);
  return nowMem;
};
/* 같은 곡 알아보기(12/06 하진 "이미 담긴 건 거절, 제목 인식해서 중복 안 되게"): 링크가 같거나, 제목에서 (Official MV)·[가사]·feat. 같은 꼬리를 떼고 비교 */
export const songKey = t => String((t && t.title) || '').toLowerCase()
  .replace(/[\(\[【「『][^\)\]】」』]*[\)\]】」』]/g, ' ')   /* 괄호 안(공식 MV·가사·영문 이름 등)은 뺌 */
  .replace(/\b(official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics?|m\/v|mv|audio|visualizer|official)\b/g, ' ').replace(/\s(feat|ft)\.?\s.*$/, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, '');
const sameSong = (a, b) => (a.src === b.src && a.key === b.key) || (!!a.canon && a.canon === b.canon) || (songKey(a).length >= 3 && songKey(a) === songKey(b));
const pick = t => ({ src: t.src, key: t.key, title: t.title || '', artist: t.artist || '', thumb: t.thumb || '', set: !!t.set, canon: t.canon || '' });
export async function addTracks(items, { front = false } = {}) {
  const q = await queue(), by = await meName(); const n = await nowDoc(); const cur = q.find(t => t.id === n.cur);
  let base; if (front && cur) { const after = q[q.indexOf(cur) + 1]; base = (cur.order || 0); var step = ((after ? after.order : base + 1) - base) / (items.length + 1); }
  else { base = Math.max(Date.now(), ...q.map(t => t.order || 0)); step = 1; }
  const fresh = []; for (const t of items) if (!q.some(x => sameSong(x, t)) && !fresh.some(x => sameSong(x, t))) fresh.push(t);
  for (let i = 0; i < fresh.length; i++) await db.put('tracks', { ...pick(fresh[i]), by, order: base + step * (i + 1), team: TEAM });
  if (!n.cur) { const f = (await queue())[0]; if (f) await setNow({ cur: f.id }); }
  return { added: fresh.length, dup: items.length - fresh.length, one: items.length === 1 ? items[0].title : '' };
}
/* 담은 결과를 한 줄로 */
export const addedMsg = (r, where = '지금 목록') => !r.added ? `이미 ${where}에 담겨 있어요${r.one ? ': ' + r.one : ''}` : r.dup ? `${r.added + r.dup}곡 중 ${r.dup}곡은 이미 있어서 빼고 ${r.added}곡을 ${where}에 담았어요` : `${r.added}곡을 ${where}에 담았어요`;
const folders = async () => (await db.list('tfolders')).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
export async function saveTo(folderName, items) {
  const name = String(folderName || '').trim().slice(0, 40); if (!name) return null;
  const f = (await folders()).find(x => x.name === name); const have = (f && f.items) || [];
  const add = []; for (const x of items.map(pick)) if (!have.some(y => sameSong(y, x)) && !add.some(y => sameSong(y, x))) add.push(x);
  await db.put('tfolders', { ...(f || {}), name, items: [...have, ...add], by: (f && f.by) || await meName(), team: TEAM });
  return { added: add.length, dup: items.length - add.length, one: items.length === 1 ? items[0].title : '' };
}
const logPlay = async t => { const last = (await db.list('tplays')).sort((a, b) => b.at.localeCompare(a.at))[0]; if (last && last.src + last.key === t.src + t.key && Date.now() - new Date(last.at) < 6e4) return; await db.put('tplays', { ...pick(t), by: t.by || '', at: new Date().toISOString(), team: TEAM }); };   /* 1분 안에 같은 곡은 한 번만 */

/* ───────── 소리 내기 (컴퓨터마다 따로) ───────── */
let host = null, playingId = '', vol = 70, muted = false, busy = false;
/* 곡 넘김 디졸브 (12/06 하진 "툭 끊기지 않고 디졸브"): 종류마다 재생기 두 대(덱)를 번갈아 씀. 새 곡은 다른 덱에서 0부터 올리고 앞 곡은 내림.
   저절로 끝날 때는 끝나기 0.8초 전에 다음 곡으로 넘어가며 살짝 겹침, 넘기기·고르기는 0.3초. 다음 곡은 15초 전에 빈 덱에 미리 불러 둠(유튜브·음원).
   길이는 이 컴퓨터에만(music:fade, 0·3·6초). 한 곡 반복은 겹치지 않고 처음으로. */
/* 12/06 07:01 하진 "디졸브 너무 느림, 거의 바로, 자연스럽게 잇기만": 끝날 때 0.8초, 넘기기·고르기 0.3초. 설정 단추는 뺌 */
const FADE = .8, SKIP_MS = 300; let act = null, nextFade = SKIP_MS, ramp = 0;
const decks = { yt: [null, null], sc: [null, null], au: [null, null] };
const curve = (x, out) => out ? Math.cos(x * Math.PI / 2) : Math.sin(x * Math.PI / 2);   /* 같은 크기로 들리게(등전력) */
function mkYT(i) {
  const d = { kind: 'yt', i, vol: 1, ready: null, p: null, cued: '' };
  d.ready = (async () => { const YT = await loadYT(); const el = h('div'); host.querySelector('.mu-yt').append(el);
    await new Promise(ok => { d.p = new YT.Player(el, { width: 320, height: 180, playerVars: { autoplay: 0, playsinline: 1, rel: 0 }, events: { onReady: ok, onStateChange: e => { if (e.data === 0 && act === d) ended(); paint(); }, onError: () => { if (act === d) failed(); else d.bad = d.cued; } } }); }); })();
  d.ready.catch(() => { decks.yt[i] = null; });
  Object.assign(d, {
    async play(key) { await d.ready; d.bad = ''; if (d.cued === key && d.p.playVideo) { d.p.playVideo(); } else d.p.loadVideoById(key); d.cued = key; },
    async cue(key) { await d.ready; if (d.cued !== key && d.p.cueVideoById) { d.cued = key; d.p.cueVideoById(key); } },
    stop() { try { d.p && d.p.stopVideo && d.p.stopVideo(); } catch { } d.cued = ''; }, pause() { try { d.p.pauseVideo(); } catch { } },
    resume() { try { if (d.p.getPlayerState && d.p.getPlayerState() === 2) d.p.playVideo(); } catch { } },
    set(v) { try { d.p && d.p.setVolume && d.p.setVolume(Math.round(v)); } catch { } },
    alive: async () => { try { return d.p.getPlayerState() === 1 || d.p.getCurrentTime() > 0; } catch { return false; } },
    left: async () => { try { const D = d.p.getDuration && d.p.getDuration(), C = d.p.getCurrentTime && d.p.getCurrentTime(); return D > 0 && C >= 0 ? D - C : null; } catch { return null; } },
  });
  return d;
}
function mkSC(i) {
  const d = { kind: 'sc', i, vol: 1, w: null, ready: null };
  d.ready = (async () => { const SC = await loadSC(); })();
  const make = key => new Promise(ok => { const SC = window.SC; const f = h('iframe', { title: '사운드클라우드', allow: 'autoplay', src: 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(key) + '&auto_play=false&visual=false&show_comments=false', width: '320', height: '120' }); host.querySelector('.mu-sc').append(f); d.w = SC.Widget(f);
    d.w.bind(SC.Widget.Events.PLAY_PROGRESS, () => { d.prog = Date.now(); });
    d.w.bind(SC.Widget.Events.FINISH, () => { if (act !== d) return; d.w.getSounds(s => d.w.getCurrentSoundIndex(k => { if (!s || k >= s.length - 1) ended(); })); }); d.w.bind(SC.Widget.Events.ERROR, () => { if (act === d) failed(); }); d.w.bind(SC.Widget.Events.READY, () => ok()); });
  Object.assign(d, {
    async play(key) { await d.ready; if (!d.w) await make(key); else await new Promise(ok => d.w.load(key, { auto_play: false, visual: false, show_comments: false, callback: ok })); d.set(d.lastV ?? 0); d.w.play(); },
    alive: async () => !!d.prog && Date.now() - d.prog < 4000,
    async cue() { }, stop() { try { d.w && d.w.pause(); } catch { } d.prog = 0; }, pause() { try { d.w.pause(); } catch { } }, resume() { try { d.w.play(); } catch { } },
    set(v) { d.lastV = v; try { d.w && d.w.setVolume(Math.round(v)); } catch { } },
    left: () => new Promise(ok => { if (!d.w) return ok(null); let D = 0; const t = setTimeout(() => ok(null), 400); try { d.w.getDuration(x => { D = x; d.w.getPosition(y => { clearTimeout(t); ok(D > 0 ? (D - y) / 1000 : null); }); }); } catch { clearTimeout(t); ok(null); } }),
  });
  return d;
}
function mkAU(i) {
  const a = new Audio(); a.preload = 'auto'; const d = { kind: 'au', i, vol: 1, a, cued: '' };
  a.onended = () => { if (act === d) ended(); }; a.onerror = () => { if (act === d) failed(); };
  Object.assign(d, {
    async play(key) { if (d.cued !== key) a.src = key; d.cued = key; await a.play(); }, async cue(key) { if (d.cued !== key) { d.cued = key; a.src = key; a.load(); } },
    stop() { a.pause(); d.cued = ''; }, pause() { a.pause(); }, resume() { if (a.paused) a.play().catch(() => { }); }, set(v) { a.volume = Math.max(0, Math.min(1, v / 100)); },
    alive: async () => !a.paused && a.currentTime > 0,
    left: async () => a.duration > 0 ? a.duration - a.currentTime : null,
  });
  return d;
}
const MK = { yt: mkYT, sc: mkSC, au: mkAU };
/* 지금 소리 내는 덱이 아닌 쪽 덱 */
function freeDeck(kind) { const L = decks[kind], i = act && act.kind === kind ? 1 - act.i : 0; if (!L[i]) L[i] = MK[kind](i); return L[i]; }
const level = () => muted ? 0 : vol;
function applyVol() { if (act) act.set(level() * act.vol); syncVol(); }
/* 막대·작은 창의 볼륨·음소거 단추를 같은 값으로 (12/06 하진: 크롬 하나로 쓰니 소머 소리는 앱 안에서 끄기) */
function syncVol() {
  for (const root of [bar, mini && mini.document]) { if (!root) continue;
    for (const b of root.querySelectorAll('.mu-mute')) { b.replaceChildren(ic(muted ? 'mute' : 'vol', 16)); b.setAttribute('aria-label', muted ? '소리 켜기 (이 컴퓨터만)' : '음소거 (이 컴퓨터만)'); b.setAttribute('aria-pressed', String(muted)); b.title = b.getAttribute('aria-label'); }
    for (const r of root.querySelectorAll('.mu-vr')) if (+r.value !== vol) r.value = vol; }
}
function setVol(v) { vol = v; muted = false; applyVol(); try { localStorage.setItem('music:vol', vol); } catch { } }
function toggleMute() { muted = !muted; applyVol(); }
function stopAll() { for (const L of Object.values(decks)) for (const d of L) if (d) d.stop(); act = null; cancelAnimationFrame(ramp); }
/* 새 덱을 0에서 올리고 앞 덱은 내림. ms=0이면 바로 바꿈 */
function cross(from, to, ms) {
  cancelAnimationFrame(ramp); const t0 = performance.now();
  if (from && from !== to) from.fading = true;
  const step = () => { const x = ms ? Math.min(1, (performance.now() - t0) / ms) : 1;
    to.vol = curve(x, false); to.set(level() * to.vol);
    if (from && from !== to) { from.vol = curve(x, true); from.set(level() * from.vol); }
    if (x < 1) ramp = requestAnimationFrame(step); else if (from && from !== to) { from.stop(); from.fading = false; } };
  if (ms) setTimeout(() => { if (from && from !== to && from.fading) { from.stop(); from.fading = false; } }, ms + 400);   /* 탭이 뒤에 있어 프레임이 멈춰도 앞 곡은 끔 */
  step();
}
async function playTrack(t, ms = nextFade) {
  nextFade = SKIP_MS; playingId = t.id;
  try {
    const from = act, to = freeDeck(t.src);
    to.vol = ms ? 0 : 1; to.set(ms ? 0 : level());
    await to.play(t.key);
    act = to; cross(from, to, from ? ms : 0);
    await logPlay(t);
    /* 10초 안에 소리가 안 나면(사이트에서 막힘·자동 재생 막힘) 말하고 다음 곡 (12/06 하진: 조용히 안 틀림) */
    /* 12/08: 유튜브 광고가 길면 10초 안에 곡이 안 시작돼 '막힘'으로 넘겨 버려 또 광고가 나왔음 → 광고로 보이는 동안은 90초까지 기다림 */
    const chk = async k => { if (act !== to || playingId !== t.id) return; const n = await nowDoc(); if (!n.playing) return; if (await to.alive().catch(() => true)) return; if (adOn && k < 16) { setTimeout(() => chk(k + 1), 5000); return; } failed(); };
    setTimeout(() => chk(0), 10000);
  } catch (e) { console.warn(e); failed(); }
}
/* 끝나기 FADE초 전이면 다음 곡으로 넘어가며 겹침, 15초 전이면 다음 곡을 빈 덱에 미리 불러 둠 */
let watchT = 0, early = '', cuedFor = '';
/* 12/08 하진 "광고면 건너뛰기라도 돼야지, 미적으로 해치지 않게": 유튜브 곡이 재생 중인데 2.5초 넘게 시간이 안 가면 광고(또는 긴 로딩)로 보고,
   그동안만 막대 밑에 작은 유튜브 화면을 붙여 유튜브의 '건너뛰기'를 직접 누를 수 있게. 자동으로 누르지는 않음(약관). 시간이 다시 가면 숨김 */
let adOn = false, adCard = false, lastCT = -1;
function adCardView(on) {
  on = !!(on && adOn); if (on === adCard || !host) return; adCard = on;
  for (const f of host.querySelectorAll('.mu-yt iframe')) f.classList.toggle('cur', !!(on && act && act.p && act.p.getIframe && act.p.getIframe() === f));
  if (on && bar) { const r = bar.getBoundingClientRect(), w = Math.min(256, Math.max(200, r.width * .5)); host.style.setProperty('--ad-w', Math.round(w) + 'px'); const tb = document.getElementById('wg-tabs'), tr = tb ? tb.getBoundingClientRect() : null; host.style.top = Math.round(Math.max(r.bottom, tr && tr.height ? tr.bottom : 0) + 6) + 'px';   /* 위젯 바로가기 줄 밑으로 */ host.style.left = Math.round(Math.max(6, r.right - w)) + 'px'; }
  host.classList.toggle('ad', on); if (!on) { host.style.top = ''; host.style.left = ''; }
  const b = bar && bar.querySelector('.mu-ad-see'); if (b) { b.textContent = on ? '숨기기' : '보기'; b.setAttribute('aria-expanded', String(on)); }
  document.dispatchEvent(new Event('wg:tabs'));   /* 위젯 창 높이 다시 맞춤 */
}
/* 광고 중이면 곡 제목 자리에 작고 흐린 '광고 중 · 보기'. 화면은 [보기]를 눌렀을 때만, 광고가 끝나면 저절로 숨김 */
function adView(on) {
  if (on === adOn) return; adOn = on;
  if (bar) { bar.classList.toggle('mu-adon', on); const a = bar.querySelector('.mu-ad'); if (a) a.hidden = !on; }
  if (!on) adCardView(false);
}
/* 12/08 하진 위젯 실측: 처음 광고(프리롤)는 상태 -1에 시간만 흐름. 중간 광고는 상태 1(재생)이라 상태로는 못 잡음 →
   ① 플레이어가 아는 지금 영상 길이(playerInfo.progressState.duration, 광고 길이)가 본 곡 길이(getDuration)와 다름
   ② 본 곡 위치(getMediaReferenceTime)는 멈췄는데 getCurrentTime(광고 시간)만 흐름. 둘 다 1.2초 넘게 이어지면 '광고 중' */
let adSince = 0, lastMRT = -1, mrtSince = 0;
function adCheck(n) {
  const now = Date.now(), p = act && act.p;
  if (!act || act.kind !== 'yt' || !n.playing || busy || act.fading || !p) { lastCT = -1; lastMRT = -1; adSince = 0; mrtSince = 0; adView(false); return; }
  let ct = 0, st = -1, dur = 0, psd = 0, mrt = -1;
  try { ct = p.getCurrentTime(); st = p.getPlayerState(); dur = p.getDuration() || 0; } catch { }
  try { const ps = p.playerInfo && p.playerInfo.progressState; psd = ps && +ps.duration || 0; } catch { }
  try { if (p.getMediaReferenceTime) mrt = +p.getMediaReferenceTime(); } catch { }
  const moving = lastCT >= 0 && ct > lastCT; lastCT = ct;
  if (mrt >= 0 && mrt === lastMRT && moving) { if (!mrtSince) mrtSince = now; } else if (mrt !== lastMRT) mrtSince = 0; lastMRT = mrt;
  const odd = st !== 1 && st !== 2 && st !== 0, lenDiff = st !== 2 && psd > 0 && dur > 0 && Math.abs(psd - dur) > 1, stuck = st !== 2 && mrtSince && now - mrtSince > 2000;
  const ad = (odd && moving) || lenDiff || stuck;
  if (!ad) adSince = 0; else if (!adSince) adSince = now;
  adView(!!adSince && now - adSince > 1200);
}
async function watch() {
  try {
    const n = await nowDoc(); adCheck(n); if (adOn || !act || !n.playing || busy || act.fading) return;   /* 광고 중엔 시간·길이가 광고 것이라 곡 끝 계산 안 함 */
    const left = await act.left(); if (left == null) return;
    if (left < 15 && cuedFor !== playingId) { const nx = await peekNext(n); if (!nx || nx.src === 'sc') cuedFor = playingId; else { const d = freeDeck(nx.src); if (!d.fading) { cuedFor = playingId; d.cue(nx.key).catch(() => { }); } } }   /* 앞 곡이 아직 작아지는 중인 덱엔 안 불러 둠 */
    if (FADE && n.loop !== 'one' && left <= FADE + .15 && left > .3 && early !== playingId) { early = playingId; nextFade = Math.max(SKIP_MS, Math.min(FADE * 1000, left * 1000)); await advance(false); }
  } catch { }
}
async function peekNext(n) { const q = await queue(); const cur = q.find(t => t.id === n.cur); const rest = q.filter(t => t !== cur); const at = cur ? cur.order || 0 : -Infinity; return n.shuffle ? null : (rest.find(t => (t.order || 0) > at) || (n.loop === 'all' ? rest[0] || cur : null)); }
async function failed() { const n = await nowDoc(); const t = await db.get(n.cur); toast(`'${(t && t.title) || '이 곡'}'은 재생이 막혀 있어서 건너뛰어요`); await advance(true, true); }
async function ended() { await advance(false); }
/* 다음 곡으로. skip: 넘기기 단추, bad: 재생이 안 되는 곡(반복이어도 목록에서 뺌) */
export async function advance(skip = true, bad = false) {
  if (busy) return; busy = true;
  try {
    const n = await nowDoc(), q = await queue(), cur = q.find(t => t.id === n.cur);
    if (cur && n.loop === 'one' && !skip) { playingId = ''; await setNow({ cur: cur.id, rev: (n.rev || 0) + 1 }); return; }
    /* 컴퓨터마다 따로 들으니 들은 곡을 공유 목록에서 지우지 않고 다음 칸으로만 감(재생이 막힌 곡만 뺌) */
    const at = cur ? cur.order || 0 : -Infinity;
    if (cur && bad) await db.remove(cur.id);
    const rest = (await queue()).filter(t => !cur || t.id !== cur.id);
    let next = rest.find(t => (t.order || 0) > at) || (n.loop === 'all' || !cur ? rest[0] : null);
    if (n.shuffle && rest.length) next = rest[Math.floor(Math.random() * rest.length)];
    if (!next && cur && n.loop === 'all' && !bad) next = cur;
    await setNow({ cur: next ? next.id : '', playing: !!next && n.playing, rev: (n.rev || 0) + 1 });
  } finally { busy = false; }
}
export async function prev() {
  const n = await nowDoc(), cur = await db.get(n.cur || '-');
  if (cur && !cur.deleted) { const before = (await queue()).filter(t => (t.order || 0) < (cur.order || 0)).pop(); if (before) return setNow({ cur: before.id, rev: (n.rev || 0) + 1 }); }   /* 목록에 앞 곡이 있으면 그 곡으로 */
  const log = (await db.list('tplays')).sort((a, b) => b.at.localeCompare(a.at));
  const last = log.find(x => !cur || x.src + x.key !== cur.src + cur.key); if (!last) return toast('지난 곡이 없어요');
  const q = await queue(); const order = (cur ? cur.order : (q[0] ? q[0].order : Date.now())) - 0.5;
  const t = await db.put('tracks', { ...pick(last), by: last.by || '', order, team: TEAM }); await setNow({ cur: t.id, rev: (n.rev || 0) + 1 });
}
/* 이 컴퓨터의 재생 상태·공유 목록이 바뀌면 맞춰 틀거나 멈춤 */
async function reconcile() {
  const n = await nowDoc();
  if (!n.playing) { if (playingId) { stopAll(); playingId = ''; } return; }
  const t = n.cur ? await db.get(n.cur) : null;
  if (!t || t.deleted) { const q = await queue(), f = (t && q.find(x => (x.order || 0) > (t.order || 0))) || q[0]; if (f) await setNow({ cur: f.id }); else { stopAll(); playingId = ''; await setNow({ playing: false }); } return; }
  if (playingId !== t.id || (n.rev && n.rev !== lastRev)) { lastRev = n.rev; if (playingId !== t.id || n.loop === 'one') await playTrack(t, playingId === t.id ? 0 : nextFade); }
  else resume();
}
let lastRev = 0;
function resume() { try { act && act.resume(); } catch { } }

/* ───────── 화면 ───────── */
let bar = null, panel = null, tab = 'q', addBusy = false, sel = null;   /* sel: 지금 목록에서 고르는 중이면 고른 곡 id들 */
const fmtAgo = iso => { const d = (Date.now() - new Date(iso)) / 6e4; return d < 1 ? '방금' : d < 60 ? Math.floor(d) + '분 전' : d < 1440 ? Math.floor(d / 60) + '시간 전' : Math.floor(d / 1440) + '일 전'; };
const dayGroup = iso => { const d = new Date(iso), t = new Date(); const k = Math.floor((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); return k <= 0 ? '오늘' : k === 1 ? '어제' : k < 7 ? '이번 주' : '그 전'; };
const LOOPN = { off: '반복 끔', all: '전체 반복', one: '한 곡 반복' };

function pickFolder(anchor, items) {
  document.querySelectorAll('.mu-menu').forEach(m => m.remove());
  folders().then(fs => {
    const m = h('div.mu-menu', { role: 'menu' }, h('small.faint', '어느 폴더에 저장할까요?'),
      ...fs.map(f => h('button', { type: 'button', role: 'menuitem', onclick: async () => { m.remove(); toast(addedMsg(await saveTo(f.name, items), `'${f.name}' 폴더`)); } }, ic('folder', 14), f.name, h('span.faint', ` ${(f.items || []).length}`))),
      h('div.mu-newf', h('input.in', { placeholder: '새 폴더 이름', 'aria-label': '새 폴더 이름', maxlength: 40, onkeydown: async e => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { m.remove(); const nm = e.target.value.trim(); toast(addedMsg(await saveTo(nm, items), `'${nm}' 폴더`)); } } }), h('button.btn.sm', { type: 'button', onclick: async e => { const v = e.currentTarget.previousSibling.value.trim(); if (!v) return; m.remove(); toast(addedMsg(await saveTo(v, items), `'${v}' 폴더`)); } }, '만들기')));
    panel.append(m); const r = anchor.getBoundingClientRect(), pr = panel.getBoundingClientRect(); m.style.top = Math.min(r.bottom - pr.top + 4, pr.height - 220) + 'px';
    setTimeout(() => { const off = e => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', off, true); } }; addEventListener('pointerdown', off, true); m.querySelector('input').focus(); }, 0);
  });
}
const row = (t, { cur, actions }) => h('div.mu-row' + (cur ? '.cur' : ''), h('span.mu-th', t.thumb ? h('img', { src: t.thumb, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : ic('music', 16)),
  h('div.mu-tt', h('b', { title: t.title }, t.title || '제목 없음'), h('small.faint', [SRCN[t.src] || '', t.artist, t.by ? t.by + ' 님이 넣음' : '', t.at ? fmtAgo(t.at) : ''].filter(Boolean).join(' · '))), h('div.mu-act', ...actions));
const ib = (name, label, fn, extra = {}) => h('button.mu-ib', { type: 'button', 'aria-label': label, title: label, onclick: e => { e.stopPropagation(); fn(e); }, ...extra }, ic(name, 16));

async function addFrom(input, toFolder) {
  const v = input.value.trim(); if (!v || addBusy) return; addBusy = true; const btns = panel.querySelectorAll('.mu-add button'); btns.forEach(b => b.disabled = true);
  const st = panel.querySelector('.mu-st'); st.textContent = parse(v) && parse(v).list ? '재생목록을 읽는 중이에요' : '곡 정보를 읽는 중이에요';
  try { const items = await resolve(v); if (toFolder) { pickFolder(input, items); st.textContent = `${items.length}곡을 찾았어요. 저장할 폴더를 골라요.`; } else { st.textContent = addedMsg(await addTracks(items)); } input.value = ''; }
  catch (e) { st.textContent = e.message || '넣지 못했어요'; }
  finally { addBusy = false; btns.forEach(b => b.disabled = false); }
}

async function paint() {
  if (!bar) return;
  const n = await nowDoc(), q = await queue(), cur = q.find(t => t.id === n.cur);
  const ytPlaying = !!n.playing; window.__muPlaying = ytPlaying;   /* PC 위젯 자동 업데이트가 노래 도중 새로고침하지 않게 */
  paintMini(cur, ytPlaying, false); mediaSess(cur, ytPlaying);
  bar.querySelector('.mu-now').textContent = cur ? cur.title : q.length ? '지금 목록 ' + q.length + '곡' : '링크를 넣어 플레이리스트를 시작해요';
  bar.querySelector('.mu-now').title = cur ? `${cur.title}${cur.by ? ' · ' + cur.by + ' 님이 넣음' : ''}` : '';
  const pb = bar.querySelector('.mu-play'); pb.replaceChildren(ic(ytPlaying ? 'pause' : 'play', 16)); pb.setAttribute('aria-label', ytPlaying ? '멈춤' : '재생'); pb.title = pb.getAttribute('aria-label');
  bar.classList.toggle('on', !!n.playing); bar.classList.remove('away');
  if (!panel || panel.hidden) return;
  const sh = panel.querySelector('.mu-shuf'), lp = panel.querySelector('.mu-loop');
  sh.setAttribute('aria-pressed', String(!!n.shuffle)); sh.title = n.shuffle ? '랜덤 켬' : '랜덤 끔';
  lp.setAttribute('aria-pressed', String(n.loop !== 'off')); lp.title = LOOPN[n.loop || 'off']; lp.querySelector('.mu-one').hidden = n.loop !== 'one';
  panel.querySelectorAll('.mu-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === tab)));
  const box = panel.querySelector('.mu-list'); box.replaceChildren();
  if (tab === 'q') {
    if (!q.length) box.append(h('p.mu-empty', '지금 목록이 비어 있어요. 위에 링크를 붙여 넣거나 폴더에서 + 담기를 눌러요.'));
    else if (!sel) box.append(h('div.mu-qh', h('small.faint', `${q.length}곡`), h('div.mu-qa', h('button.btn.sm.ghost', { type: 'button', onclick: () => { sel = new Set(); paint(); } }, ic('check', 14), '고르기'),
      h('button.btn.sm.ghost', { type: 'button', onclick: async () => { if (!confirm(`지금 목록 ${q.length}곡을 모두 비울까요? 폴더와 지난 곡은 그대로예요.`)) return; for (const t of q) await db.remove(t.id); await setNow({ cur: '', playing: false }); toast('지금 목록을 비웠어요', { label: '되돌리기', fn: async () => { for (const t of q) await db.patch(t.id, { deleted: false }); } }); } }, ic('trash', 14), '전체 비우기'))));
    else { const picked = q.filter(t => sel.has(t.id));   /* 12/06 하진: 고른 것 삭제·폴더에 담기, 단순하게 */
      box.append(h('div.mu-qh.mu-selbar', h('button.btn.sm.ghost', { type: 'button', onclick: () => { sel = picked.length === q.length ? new Set() : new Set(q.map(t => t.id)); paint(); } }, picked.length === q.length ? '모두 해제' : '모두 고르기'),
        h('div.mu-qa', h('button.btn.sm', { type: 'button', disabled: !picked.length, onclick: e => pickFolder(e.currentTarget, picked) }, ic('folder', 14), `폴더에 ${picked.length || ''}`),
          h('button.btn.sm', { type: 'button', disabled: !picked.length, onclick: async () => { if (picked.some(t => t.id === n.cur)) await advance(true, true); for (const t of picked) await db.remove(t.id); sel = null; toast(`${picked.length}곡을 뺐어요`, { label: '되돌리기', fn: async () => { for (const t of picked) await db.patch(t.id, { deleted: false }); } }); paint(); } }, ic('trash', 14), `삭제 ${picked.length || ''}`),
          h('button.btn.sm.pri', { type: 'button', onclick: () => { sel = null; paint(); } }, '완료')))); }
    if (sel) q.forEach(t => box.append(h('label.mu-row.mu-pick' + (sel.has(t.id) ? '.on' : ''), h('input', { type: 'checkbox', checked: sel.has(t.id), 'aria-label': t.title, onchange: e => { e.target.checked ? sel.add(t.id) : sel.delete(t.id); paint(); } }),
      h('span.mu-th', t.thumb ? h('img', { src: t.thumb, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : ic('music', 16)), h('div.mu-tt', h('b', t.title || '제목 없음'), h('small.faint', [SRCN[t.src], t.by ? t.by + ' 님이 넣음' : ''].filter(Boolean).join(' · '))))));
    else q.forEach(t => box.append(row(t, { cur: t.id === n.cur, actions: [
      t.id === n.cur ? null : ib('play', '이 곡 지금 듣기', async () => { await setNow({ cur: t.id, playing: true, rev: (n.rev || 0) + 1 }); }),
      ib('star', '폴더에 저장', e => pickFolder(e.currentTarget, [t])),
      ib('minus', '목록에서 빼기', async () => { if (t.id === n.cur) await advance(true, true); else await db.remove(t.id); }),
    ].filter(Boolean) })));
  } else if (tab === 'h') {
    const log = (await db.list('tplays')).sort((a, b) => b.at.localeCompare(a.at)).slice(0, LOG_MAX);
    if (!log.length) box.append(h('p.mu-empty', '아직 들은 곡이 없어요.'));
    let g = ''; for (const t of log) { const k = dayGroup(t.at); if (k !== g) { g = k; box.append(h('div.mu-day', k)); } box.append(row(t, { actions: [ib('plus', '지금 목록에 담기', async () => toast(addedMsg(await addTracks([t])))), ib('star', '폴더에 저장', e => pickFolder(e.currentTarget, [t]))] })); }
  } else {
    const fs = await folders();
    box.append(h('div.mu-qh', h('small.faint', '폴더는 저장함이에요. + 담기로 지금 목록에 올려 들어요.'), h('button.btn.sm.ghost', { type: 'button', onclick: e => pickFolder(e.currentTarget, []) }, ic('plus', 14), '새 폴더')));
    if (!fs.length) box.append(h('p.mu-empty', '아직 폴더가 없어요. 곡 옆 ☆로 저장해요.'));
    for (const f of fs) {
      const items = f.items || []; const open = openF.has(f.id);
      box.append(h('div.mu-f' + (open ? '.open' : ''),
        h('div.mu-fh', h('button.mu-fn', { type: 'button', 'aria-expanded': String(open), onclick: () => { open ? openF.delete(f.id) : openF.add(f.id); paint(); } }, ic('folder', 16), h('b', f.name), h('span.faint', `${items.length}곡`)),
          h('button.btn.sm.pri', { type: 'button', disabled: !items.length, onclick: async () => toast(addedMsg(await addTracks(items))) }, ic('plus', 14), '담기'),
          ib('edit', '폴더 이름 바꾸기', async () => { const v = (prompt('폴더 이름', f.name) || '').trim(); if (v && v !== f.name) await db.patch(f.id, { name: v.slice(0, 40) }); }),
          ib('trash', '폴더 지우기', async () => { if (!confirm(`'${f.name}' 폴더를 지울까요? 안에 담긴 ${items.length}곡 목록도 같이 없어져요.`)) return; await db.remove(f.id); toast('폴더를 지웠어요', { label: '되돌리기', fn: () => db.patch(f.id, { deleted: false }) }); })),
        open ? h('div.mu-fl', ...items.map((t, i) => row(t, { actions: [ib('plus', '이 곡만 담기', async () => toast(addedMsg(await addTracks([t])))), ib('minus', '폴더에서 빼기', async () => { await db.patch(f.id, { items: items.filter((_, j) => j !== i) }); })] }))) : null));
    }
  }
}
const openF = new Set();

function build() {
  host = h('div.mu-host', { 'aria-hidden': 'true' }, h('div.mu-yt'), h('div.mu-sc'));
  const inp = h('input.in', { type: 'url', placeholder: '유튜브·사클·mp3 링크', 'aria-label': '곡 링크', onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) addFrom(inp, false); } });
  const volR = h('input.mu-vr', { type: 'range', min: 0, max: 100, value: vol, 'aria-label': '볼륨 (이 컴퓨터만)', oninput: e => setVol(+e.target.value) });
  panel = h('div.mu-panel', { hidden: true, role: 'dialog', 'aria-label': '플레이리스트' },
    h('div.mu-add', inp, h('button.btn.sm.pri', { type: 'button', onclick: () => addFrom(inp, false) }, ic('plus', 14), '담기'), h('button.btn.sm.mu-tofolder', { type: 'button', 'aria-label': '폴더에 담기', title: '폴더에 담기', onclick: () => addFrom(inp, true) }, ic('folder', 16))),   /* 12/06 하진: 링크 칸 + 담기 + 폴더에 둘 다 */
    h('p.mu-st.faint', { role: 'status' }),
    h('div.mu-tabs', { role: 'tablist' }, ...[['q', '지금 목록'], ['h', '지난 곡'], ['f', '폴더']].map(([k, n]) => h('button', { type: 'button', role: 'tab', 'data-t': k, onclick: () => { tab = k; sel = null; paint(); } }, n))),
    h('div.mu-list'),
    h('div.mu-foot',
      h('button.mu-ib.mu-shuf', { type: 'button', 'aria-label': '랜덤 재생', onclick: async () => { const n = await nowDoc(); await setNow({ shuffle: !n.shuffle }); } }, ic('shuffle', 16)),
      h('button.mu-ib.mu-loop', { type: 'button', 'aria-label': '반복 (끔·전체·한 곡)', onclick: async () => { const n = await nowDoc(); await setNow({ loop: { off: 'all', all: 'one', one: 'off' }[n.loop || 'off'] }); } }, ic('repeat', 16), h('span.mu-one', { hidden: true }, '1')),
      h('span.mu-vol', h('button.mu-ib.mu-mute', { type: 'button', 'aria-label': '음소거 (이 컴퓨터만)', onclick: toggleMute }, ic('vol', 16)), volR),
      WG && window.somerWidget?.opacity ? h('label.mu-wop', { title: '위젯 창 투명도 (이 컴퓨터만)' }, ic('eye', 16), h('input', { type: 'range', min: 30, max: 100, value: wop(), 'aria-label': '위젯 창 투명도', oninput: e => { const v = +e.target.value; try { localStorage.setItem('widget:op', v); } catch { } window.somerWidget.opacity(v / 100); } })) : null));
  bar = h('div#music-bar', { role: 'region', 'aria-label': '플레이리스트' },
    h('span.mu-ic.mu-grip', { title: WG ? '' : '끌어서 옮기기 (두 번 누르면 원래 자리)', 'aria-hidden': 'true' }, ic('music', 16)), h('button.mu-now', { type: 'button', onclick: toggle }), h('span.mu-ad', { hidden: true }, h('span.mu-ad-t', {}, '광고 중'), h('button.mu-ad-see', { type: 'button', 'aria-expanded': 'false', onclick: () => adCardView(!adCard) }, '보기')),
    h('button.mu-ib', { type: 'button', 'aria-label': '이전 곡', title: '이전 곡', onclick: () => prev() }, ic('prev', 16)),
    h('button.mu-ib.mu-play', { type: 'button', onclick: playPause }, ic('play', 16)),
    h('button.mu-ib', { type: 'button', 'aria-label': '다음 곡', title: '다음 곡', onclick: () => advance(true) }, ic('next', 16)),
    !WG && 'documentPictureInPicture' in window ? h('button.mu-ib.mu-pip', { type: 'button', 'aria-label': '작은 창으로 띄우기 (최소화해도 위에 떠 있음)', title: '작은 창으로 띄우기 (최소화해도 위에 떠 있음)', onclick: openMini }, ic('layers', 16)) : null,
    h('button.mu-ib.mu-more', { type: 'button', 'aria-label': '목록 펼치기', 'aria-expanded': 'false', onclick: toggle }, ic('down', 16)),
    WG ? h('button.mu-ib.mu-wfull', { type: 'button', 'aria-label': '소머스튜디오 화면 펼치기', title: '소머스튜디오 화면 펼치기', onclick: () => { fold(); import('./widgetchrome.js').then(m => m.setMode('full')); } }, fullIc()) : null, panel);
  document.body.append(bar, host); document.body.classList.add('has-music');   /* host: 목록(숨김) 안이 아니라 body에 둬야 광고 때 보일 수 있음 */ dragBar(); setAlpha(alpha);
}
/* 12/06 하진 "창 최소화해도 플리 바 뜨게, 투명도 조절, 위치 끌어서 이동" */
let alpha = 100, mini = null;
const fullIc = () => { const s = document.createElement('span'); s.className = 'ic'; s.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 6l5 5 5-5"/><path d="M7 13l5 5 5-5"/></svg>'; return s; };   /* ⌄⌄ */
const wop = () => { try { return Math.max(30, Math.min(100, +(localStorage.getItem('widget:op') || 100))); } catch { return 100; } };
/* 위젯: 막대·펼친 목록 높이에 맞춰 창 높이를 바꿔 달라고 함(빈 곳이 창을 막지 않게) */
function widgetSize() {
  if (!WG || !bar || !window.somerWidget?.size) return;
  const fit = () => { if (!document.documentElement.classList.contains('widget-on')) return; if (panel && !panel.hidden && !panel.style.maxHeight) { try { const ph = +localStorage.getItem('widget:ph'); if (ph) panel.style.maxHeight = ph + 'px'; } catch { } } const r = bar.getBoundingClientRect(), pr = panel && !panel.hidden ? panel.getBoundingClientRect() : null; document.documentElement.style.setProperty('--wg-bar-h', Math.round(r.height) + 'px'); const tb = !pr && document.getElementById('wg-tabs'), tr = tb && tb.getClientRects().length ? tb.getBoundingClientRect() : null, ar = host && host.classList.contains('ad') ? host.getBoundingClientRect() : null; window.somerWidget.size(Math.ceil(Math.max(r.bottom, pr ? pr.bottom : 0, tr ? tr.bottom : 0, ar ? ar.bottom : 0)) + 6); };
  new ResizeObserver(fit).observe(bar); if (panel) new ResizeObserver(fit).observe(panel);
  new MutationObserver(fit).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }); document.addEventListener('wg:tabs', fit); fit();
  if (window.somerWidget.opacity) window.somerWidget.opacity(wop() / 100);
}
function setAlpha(v) { alpha = Math.max(30, Math.min(100, v)); const a = alpha / 100 + ''; if (bar) bar.style.setProperty('--mu-a', a); if (mini) mini.document.documentElement.style.setProperty('--mu-a', a); }
function placeBar(x, y) {
  const r = bar.getBoundingClientRect(), W = r.width, H = r.height; x = Math.max(8, Math.min(innerWidth - W - 8, x)); y = Math.max(8, Math.min(innerHeight - H - 8, y));
  Object.assign(bar.style, { left: x + 'px', top: y + 'px', right: 'auto' }); bar.classList.toggle('up', y > innerHeight / 2); return { x, y };
}
function dragBar() {
  if (WG) return;   /* 위젯은 창째로 끌어 옮김(손잡이에 app-region:drag) */
  const g = bar.querySelector('.mu-grip'); let d = null;
  try { const p = JSON.parse(localStorage.getItem('music:pos') || 'null'); if (p) requestAnimationFrame(() => placeBar(p.x, p.y)); } catch { }
  g.addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); const r = bar.getBoundingClientRect(); d = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId }; g.setPointerCapture(e.pointerId); bar.classList.add('drag'); });
  g.addEventListener('pointermove', e => { if (d && e.pointerId === d.id) placeBar(e.clientX - d.dx, e.clientY - d.dy); });
  const up = e => { if (!d || e.pointerId !== d.id) return; d = null; bar.classList.remove('drag'); const r = bar.getBoundingClientRect(); try { localStorage.setItem('music:pos', JSON.stringify({ x: r.left, y: r.top })); } catch { } };
  g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  g.addEventListener('dblclick', () => { Object.assign(bar.style, { left: '', top: '', right: '' }); bar.classList.remove('up'); try { localStorage.removeItem('music:pos'); } catch { } });
  addEventListener('resize', () => { if (bar.style.left) { const r = bar.getBoundingClientRect(); placeBar(r.left, r.top); } });
}
/* 작은 창: 크롬 문서 PiP(항상 위, 끌어서 옮김). 재생기는 본 창에 두고 여기엔 조작만(옮기면 소리가 끊김) */
async function openMini() {
  if (mini) { mini.focus(); return; }
  try { mini = await documentPictureInPicture.requestWindow({ width: 460, height: 76 }); } catch (e) { mini = null; return toast('작은 창을 열지 못했어요'); }
  const doc = mini.document; for (const l of document.querySelectorAll('link[rel="stylesheet"],style')) doc.head.append(l.cloneNode(true));
  doc.documentElement.setAttribute('data-theme', document.documentElement.getAttribute('data-theme') || ''); for (const a of ['data-pal', 'style']) { const v = document.documentElement.getAttribute(a); if (v) doc.documentElement.setAttribute(a, v); }
  doc.body.className = 'mu-mini-body'; doc.title = '소머 플레이리스트';
  const box = h('div.mu-mini', h('span.mu-ic', ic('music', 16)), h('div.mu-mt', h('b.mu-mn'), h('small.faint.mu-mb')),
    h('button.mu-ib', { type: 'button', 'aria-label': '이전 곡', onclick: () => prev() }, ic('prev', 16)), h('button.mu-ib.mu-play', { type: 'button', onclick: playPause }, ic('play', 16)), h('button.mu-ib', { type: 'button', 'aria-label': '다음 곡', onclick: () => advance(true) }, ic('next', 16)),
    h('button.mu-ib.mu-mute', { type: 'button', 'aria-label': '음소거 (이 컴퓨터만)', onclick: toggleMute }, ic('vol', 16)),
    h('input.mu-vr.mu-mv', { type: 'range', min: 0, max: 100, value: vol, title: '볼륨 (이 컴퓨터만)', 'aria-label': '볼륨 (이 컴퓨터만)', oninput: e => setVol(+e.target.value) }),
  );   /* 진하기 슬라이더는 뺌(12/06 하진: 원한 건 창 자체 투명도 → 웹으로는 안 돼서 PC 위젯으로) */
  doc.body.append(box); setAlpha(alpha); syncVol(); bar.classList.add('mini-on');
  mini.addEventListener('pagehide', () => { mini = null; bar && bar.classList.remove('mini-on'); });
  paint();
}
/* 키보드 미디어 키·윈도우 미디어 창에서 이전·재생·다음 (12/06) */
let msOn = false;
function mediaSess(cur, playing) {
  const ms = navigator.mediaSession; if (!ms || !window.MediaMetadata) return;
  try {
    if (!msOn) { msOn = true; ms.setActionHandler('play', () => playPause()); ms.setActionHandler('pause', () => playPause()); ms.setActionHandler('previoustrack', () => prev()); ms.setActionHandler('nexttrack', () => advance(true)); }
    ms.metadata = cur ? new MediaMetadata({ title: cur.title || '', artist: cur.artist || '소머 플레이리스트', artwork: cur.thumb ? [{ src: cur.thumb, sizes: '320x180' }] : [] }) : null;
    ms.playbackState = playing ? 'playing' : 'paused';
  } catch { }
}
async function paintMini(cur, playingHere, elsewhere) {
  if (!mini) return; const d = mini.document, q = s => d.querySelector(s); if (!q('.mu-mini')) return;
  q('.mu-mn').textContent = cur ? cur.title : '플레이리스트'; q('.mu-mb').textContent = cur ? [cur.artist, cur.by ? cur.by + ' 님이 넣음' : ''].filter(Boolean).join(' · ') : '';
  const pb = q('.mu-play'); pb.replaceChildren(ic(playingHere ? 'pause' : 'play', 16)); pb.setAttribute('aria-label', playingHere ? '멈춤' : elsewhere ? '이 컴퓨터에서 재생' : '재생');
}
/* 펼친 목록 저절로 접기 (12/06 하진: 다른 화면 가면 접혀야지): 화면 이동·바깥 누름·Esc. 링크를 쓰다 만 상태면 바깥 누름으로는 안 접음 */
function fold(focus) { if (!panel || panel.hidden) return; toggle(); if (focus) bar.querySelector('.mu-more').focus(); }
function autoFold() {
  addEventListener('hashchange', () => fold(false));
  addEventListener('pointerdown', e => { if (!panel || panel.hidden || bar.contains(e.target) || e.target.closest('.mu-menu,.pop-menu,#wg-rs,#wg-grip,#wg-top,#wg-op,[id^=sw-],#modal-root,dialog,#toast,[role=alertdialog]')) return; if (panel.querySelector('.mu-add input').value.trim()) return; fold(false); }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && panel && !panel.hidden && !document.querySelector('.mu-menu,.pop-menu') && !document.querySelector('#modal-root')?.children.length) fold(true); });
}
function toggle() { panel.hidden = !panel.hidden; bar.querySelector('.mu-more').setAttribute('aria-expanded', String(!panel.hidden)); bar.classList.toggle('open', !panel.hidden); paint(); }
async function playPause() {
  const n = await nowDoc();
  if (n.playing) { stopPause(); await setNow({ playing: false }); return; }
  let cur = n.cur; if (!cur) { const f = (await queue())[0]; if (!f) { if (panel.hidden) toggle(); panel.querySelector('.mu-add input').focus(); return toast('먼저 링크를 넣어 주세요'); } cur = f.id; }
  await setNow({ cur, playing: true });
}
function stopPause() { try { act && act.pause(); } catch { } }

let started = false;
export async function start() {
  if (started) return; started = true;
  if (new URLSearchParams(location.search).has('inwidget')) return;   /* 위젯이 따로 연 소머스튜디오 창: 플리는 위젯 막대에서만(소리 두 겹 방지) */
  try { localStorage.removeItem('music:alpha'); localStorage.removeItem('music:fade'); } catch { }
  try { vol = Math.max(0, Math.min(100, +(localStorage.getItem('music:vol') || 70))); } catch { }
  setInterval(watch, 300);
  const mount = () => { if (wide() && !bar) { build(); paint(); } else if (!wide() && bar) { document.body.classList.remove('has-music'); } if (bar) bar.hidden = !wide(); };
  mount(); matchMedia('(max-width:900px)').addEventListener('change', mount); autoFold(); widgetSize();
  let t = 0; db.onChange(col => { if (!['tracks', 'tfolders', 'tplays'].includes(col)) return; clearTimeout(t); t = setTimeout(async () => { await reconcile(); paint(); }, 60); });
  reconcile();
  setInterval(async () => { const log = (await db.list('tplays')).sort((a, b) => b.at.localeCompare(a.at)); for (const x of log.slice(LOG_MAX)) await db.remove(x.id); }, 30 * 6e4);
}

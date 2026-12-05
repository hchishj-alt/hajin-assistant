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
const wide = () => !matchMedia('(max-width:900px)').matches;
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

/* 링크 하나 → 넣을 곡들 [{src,key,title,artist,thumb}] */
export async function resolve(raw) {
  const p = parse(raw); if (!p) throw new Error('링크 모양이 아니에요');
  if (p.src === 'no') { const n = Object.entries(NOPE).find(([k]) => p.host.endsWith(k)); throw new Error(n ? `${n[1]}은 다른 사이트에서 재생을 막아 둬서 못 넣어요. 같은 곡을 유튜브나 사운드클라우드 링크로 넣어 주세요.` : '유튜브·사운드클라우드·음원 파일(mp3 등) 링크만 넣을 수 있어요.'); }
  let items = [];
  if (p.src === 'yt' && p.list) { const ids = await ytList(p.list, p.key).catch(() => []); items = (ids.length ? ids : [p.key]).filter(Boolean).map(key => ({ src: 'yt', key })); }
  else items = [{ src: p.src, key: p.key, set: !!p.set }];
  if (!items.length) throw new Error('목록을 읽지 못했어요');
  await Promise.all(items.map(async (t, i) => { await new Promise(r => setTimeout(r, Math.min(i, 30) * 60)); const o = await oembed(t); Object.assign(t, { title: o.title || (t.src === 'yt' ? '유튜브 영상' : t.key), artist: o.artist || '', thumb: o.thumb || thumbOf(t) }); }));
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
const nowDoc = async () => (await db.get(NOW)) || { id: NOW, cur: '', playing: false, loop: 'off', shuffle: false, speaker: '' };
const setNow = async patch => { const n = await nowDoc(); return db.put('plnow', { ...n, ...patch, id: NOW, team: TEAM }); };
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

/* ───────── 소리 내기 (이 컴퓨터가 스피커일 때만) ───────── */
let host = null, yt = null, ytReady = null, sc = null, scIframe = null, au = null, playingId = '', playingSrc = '', vol = 70, muted = false, busy = false;
const amSpeaker = n => n.speaker === devId;
function stopAll(except) {
  try { if (except !== 'yt' && yt && yt.stopVideo) yt.stopVideo(); } catch { }
  try { if (except !== 'sc' && sc) sc.pause(); } catch { }
  try { if (except !== 'au' && au) au.pause(); } catch { }
}
function applyVol() { const v = muted ? 0 : vol; try { yt && yt.setVolume && yt.setVolume(v); } catch { } try { sc && sc.setVolume(v); } catch { } if (au) au.volume = v / 100; }
async function ensureYT() {
  if (ytReady) return ytReady;
  ytReady = (async () => { const YT = await loadYT(); const el = h('div'); host.querySelector('.mu-yt').append(el);
    await new Promise(ok => { yt = new YT.Player(el, { width: 320, height: 180, playerVars: { autoplay: 1, playsinline: 1, rel: 0 }, events: { onReady: ok, onStateChange: e => { if (e.data === 0) ended(); paint(); }, onError: () => failed() } }); });
    return yt; })().catch(e => { ytReady = null; throw e; });
  return ytReady;
}
async function playTrack(t) {
  playingId = t.id; playingSrc = t.src; stopAll(t.src);
  try {
    if (t.src === 'yt') { await ensureYT(); yt.loadVideoById(t.key); applyVol(); }
    else if (t.src === 'sc') {
      const SC = await loadSC(); const src = 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(t.key) + '&auto_play=true&visual=false&show_comments=false';
      if (!scIframe) { scIframe = h('iframe', { title: '사운드클라우드', allow: 'autoplay', src, width: '320', height: '120' }); host.querySelector('.mu-sc').append(scIframe); sc = SC.Widget(scIframe);
        sc.bind(SC.Widget.Events.FINISH, () => { sc.getSounds(s => sc.getCurrentSoundIndex(i => { if (!s || i >= s.length - 1) ended(); })); }); sc.bind(SC.Widget.Events.ERROR, () => failed()); sc.bind(SC.Widget.Events.READY, () => { applyVol(); sc.play(); }); }
      else sc.load(t.key, { auto_play: true, visual: false, show_comments: false, callback: () => { applyVol(); sc.play(); } });
    } else { if (!au) { au = new Audio(); au.onended = () => ended(); au.onerror = () => failed(); } au.src = t.key; applyVol(); await au.play(); }
    await logPlay(t);
  } catch (e) { console.warn(e); failed(); }
}
async function failed() { const n = await nowDoc(); if (!amSpeaker(n)) return; const t = await db.get(n.cur); toast(`'${(t && t.title) || '이 곡'}'은 재생이 막혀 있어서 건너뛰어요`); await advance(true, true); }
async function ended() { const n = await nowDoc(); if (!amSpeaker(n)) return; await advance(false); }
/* 다음 곡으로. skip: 넘기기 단추, bad: 재생이 안 되는 곡(반복이어도 목록에서 뺌) */
export async function advance(skip = true, bad = false) {
  if (busy) return; busy = true;
  try {
    const n = await nowDoc(), q = await queue(), cur = q.find(t => t.id === n.cur);
    if (cur && n.loop === 'one' && !skip) { playingId = ''; await setNow({ cur: cur.id, rev: (n.rev || 0) + 1 }); return; }
    if (cur) { if (n.loop === 'all' && !bad) await db.patch(cur.id, { order: Math.max(...q.map(t => t.order || 0)) + 1 }); else await db.remove(cur.id); }
    const rest = (await queue()).filter(t => !cur || t.id !== cur.id || q.length === 1);
    let next = rest[0];
    if (n.shuffle && rest.length > 1) { const pool = rest.filter(t => !cur || t.id !== cur.id); next = pool[Math.floor(Math.random() * pool.length)]; }
    if (cur && n.loop === 'all' && !bad && !next) next = await db.get(cur.id);
    await setNow({ cur: next ? next.id : '', playing: !!next && n.playing, rev: (n.rev || 0) + 1 });
  } finally { busy = false; }
}
export async function prev() {
  const n = await nowDoc(), cur = await db.get(n.cur || '-'); const log = (await db.list('tplays')).sort((a, b) => b.at.localeCompare(a.at));
  const last = log.find(x => !cur || x.src + x.key !== cur.src + cur.key); if (!last) return toast('지난 곡이 없어요');
  const q = await queue(); const order = (cur ? cur.order : (q[0] ? q[0].order : Date.now())) - 0.5;
  const t = await db.put('tracks', { ...pick(last), by: last.by || '', order, team: TEAM }); await setNow({ cur: t.id, rev: (n.rev || 0) + 1 });
}
/* 공유 상태가 바뀌면 스피커 컴퓨터가 맞춰 틀거나 멈춤 */
async function reconcile() {
  const n = await nowDoc();
  if (!amSpeaker(n) || !n.playing) { if (playingId) { stopAll(); playingId = ''; } return; }
  const t = n.cur ? await db.get(n.cur) : null;
  if (!t || t.deleted) { const f = (await queue())[0]; if (f) await setNow({ cur: f.id }); else { stopAll(); playingId = ''; await setNow({ playing: false }); } return; }
  if (playingId !== t.id || (n.rev && n.rev !== lastRev)) { lastRev = n.rev; if (playingId !== t.id || n.loop === 'one') await playTrack(t); }
  else resume();
}
let lastRev = 0;
function resume() { try { if (playingSrc === 'yt' && yt && yt.getPlayerState && yt.getPlayerState() === 2) yt.playVideo(); if (playingSrc === 'sc' && sc) sc.play(); if (playingSrc === 'au' && au && au.paused) au.play(); } catch { } }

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
  const n = await nowDoc(), q = await queue(), cur = q.find(t => t.id === n.cur), here = amSpeaker(n), elsewhere = n.playing && n.speaker && !here;
  const ytPlaying = here && n.playing;
  bar.querySelector('.mu-now').textContent = cur ? cur.title : q.length ? '지금 목록 ' + q.length + '곡' : '링크를 넣어 플레이리스트를 시작해요';
  bar.querySelector('.mu-now').title = cur ? `${cur.title}${cur.by ? ' · ' + cur.by + ' 님이 넣음' : ''}` : '';
  const pb = bar.querySelector('.mu-play'); pb.replaceChildren(ic(ytPlaying ? 'pause' : 'play', 16)); pb.setAttribute('aria-label', ytPlaying ? '멈춤' : elsewhere ? '이 컴퓨터에서 재생' : '재생'); pb.title = pb.getAttribute('aria-label');
  bar.classList.toggle('on', !!n.playing); bar.classList.toggle('away', !!elsewhere);
  if (!panel || panel.hidden) return;
  panel.querySelector('.mu-where').textContent = elsewhere ? '다른 컴퓨터에서 재생 중이에요. 여기서는 넣기·넘기기만 돼요.' : here && n.playing ? '이 컴퓨터에서 재생 중이에요' : '▶를 누른 컴퓨터에서 소리가 나요';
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
      t.id === n.cur ? null : ib('play', '이 곡 지금 듣기', async () => { await setNow({ cur: t.id, playing: true, speaker: n.speaker && n.playing ? n.speaker : devId, rev: (n.rev || 0) + 1 }); }),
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
  const inp = h('input.in', { type: 'url', placeholder: '곡 링크 붙여 넣기 (유튜브·사클·mp3)', 'aria-label': '곡 링크', onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) addFrom(inp, false); } });
  const volR = h('input', { type: 'range', min: 0, max: 100, value: vol, 'aria-label': '볼륨 (이 컴퓨터만)', oninput: e => { vol = +e.target.value; muted = false; applyVol(); try { localStorage.setItem('music:vol', vol); } catch { } } });
  panel = h('div.mu-panel', { hidden: true, role: 'dialog', 'aria-label': '플레이리스트' },
    h('div.mu-add', inp, h('button.btn.sm.pri', { type: 'button', onclick: () => addFrom(inp, false) }, ic('plus', 14), '담기')),   /* 12/06 하진: 링크 칸과 담기만 */
    h('p.mu-st.faint', { role: 'status' }),
    h('div.mu-tabs', { role: 'tablist' }, ...[['q', '지금 목록'], ['h', '지난 곡'], ['f', '폴더']].map(([k, n]) => h('button', { type: 'button', role: 'tab', 'data-t': k, onclick: () => { tab = k; sel = null; paint(); } }, n))),
    h('div.mu-list'),
    h('div.mu-foot',
      h('button.mu-ib.mu-shuf', { type: 'button', 'aria-label': '랜덤 재생', onclick: async () => { const n = await nowDoc(); await setNow({ shuffle: !n.shuffle }); } }, ic('shuffle', 16)),
      h('button.mu-ib.mu-loop', { type: 'button', 'aria-label': '반복 (끔·전체·한 곡)', onclick: async () => { const n = await nowDoc(); await setNow({ loop: { off: 'all', all: 'one', one: 'off' }[n.loop || 'off'] }); } }, ic('repeat', 16), h('span.mu-one', { hidden: true }, '1')),
      h('span.mu-vol', h('button.mu-ib', { type: 'button', 'aria-label': '음소거 (이 컴퓨터만)', onclick: e => { muted = !muted; applyVol(); e.currentTarget.replaceChildren(ic(muted ? 'mute' : 'vol', 16)); } }, ic('vol', 16)), volR),
      h('small.mu-where.faint')), host);
  bar = h('div#music-bar', { role: 'region', 'aria-label': '플레이리스트' },
    h('span.mu-ic', ic('music', 16)), h('button.mu-now', { type: 'button', onclick: toggle }),
    h('button.mu-ib', { type: 'button', 'aria-label': '이전 곡', title: '이전 곡', onclick: () => prev() }, ic('prev', 16)),
    h('button.mu-ib.mu-play', { type: 'button', onclick: playPause }, ic('play', 16)),
    h('button.mu-ib', { type: 'button', 'aria-label': '다음 곡', title: '다음 곡', onclick: () => advance(true) }, ic('next', 16)),
    h('button.mu-ib.mu-more', { type: 'button', 'aria-label': '목록 펼치기', 'aria-expanded': 'false', onclick: toggle }, ic('down', 16)), panel);
  document.body.append(bar); document.body.classList.add('has-music');
}
function toggle() { panel.hidden = !panel.hidden; bar.querySelector('.mu-more').setAttribute('aria-expanded', String(!panel.hidden)); bar.classList.toggle('open', !panel.hidden); paint(); }
async function playPause() {
  const n = await nowDoc();
  if (n.playing && amSpeaker(n)) { stopPause(); await setNow({ playing: false }); return; }
  let cur = n.cur; if (!cur) { const f = (await queue())[0]; if (!f) { if (panel.hidden) toggle(); panel.querySelector('.mu-add input').focus(); return toast('먼저 링크를 넣어 주세요'); } cur = f.id; }
  await setNow({ cur, playing: true, speaker: devId });   /* 누른 컴퓨터가 스피커가 됨(다른 컴퓨터는 멈춤) */
}
function stopPause() { try { if (playingSrc === 'yt' && yt) yt.pauseVideo(); if (playingSrc === 'sc' && sc) sc.pause(); if (playingSrc === 'au' && au) au.pause(); } catch { } }

let started = false;
export async function start() {
  if (started) return; started = true;
  try { vol = Math.max(0, Math.min(100, +(localStorage.getItem('music:vol') || 70))); } catch { }
  const mount = () => { if (wide() && !bar) { build(); paint(); } else if (!wide() && bar) { document.body.classList.remove('has-music'); } if (bar) bar.hidden = !wide(); };
  mount(); matchMedia('(max-width:900px)').addEventListener('change', mount);
  let t = 0; db.onChange(col => { if (!['tracks', 'plnow', 'tfolders', 'tplays'].includes(col)) return; clearTimeout(t); t = setTimeout(async () => { await reconcile(); paint(); }, 60); });
  reconcile();
  setInterval(async () => { const log = (await db.list('tplays')).sort((a, b) => b.at.localeCompare(a.at)); for (const x of log.slice(LOG_MAX)) await db.remove(x.id); }, 30 * 6e4);
}

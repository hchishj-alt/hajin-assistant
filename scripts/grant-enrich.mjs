// 지원사업 글 보강 (12/05 하진): 모인 글 대부분이 뉴스 기사라서, 기사에서 사업 이름·기관을 뽑아 실제 공고 원문(기관 홈페이지·기업마당)을 찾고
// 원문의 포스터·대표 이미지와 마감을 붙여요. 원문을 못 찾은 뉴스는 cls:'news'(참고 뉴스)로 두고 랭킹에서 빠져요.
// robots.txt에서 허용한 주소만 읽고(scripts/robots.mjs), 한 곳에 너무 자주 가지 않게 쉬어 가며, 한 번에 MAX개까지만 봐요.
// 사용: node scripts/grant-enrich.mjs   (DRY=1 이면 저장 안 하고 로그만, ONLY=낱말 이면 제목에 그 낱말이 든 것만, MAX=개수, BUDGET_MIN=분: 시간이 다 되면 멈추고 남은 건 다음 날)
// 12/06: 첫 실행에서 원문 0건 → 기업마당 검색 쪽 모양을 넓히고, 기업마당·K-Startup 공식 API 공고(grant-api.mjs)와 먼저 맞춰 봄.
import fs from 'node:fs';
import { canFetch, UA } from './robots.mjs';

const MAX = +process.env.MAX || 400, BUDGET = (+process.env.BUDGET_MIN || 30) * 6e4, T0 = Date.now(), DRY = !!process.env.DRY, ONLY = process.env.ONLY || '';
const FEED = 'data/feed.json';
const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const un = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&middot;/g, '·').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/\s+/g, ' ').trim();
const log = [];
const say = (...a) => { const s = a.join(' '); log.push(s); console.log(s); };

/* ── 글 나누기: 모집·공고 글인지, 그냥 소식인지 ── */
export const CALL = /(모집|공고|신청\s*(접수|받)|접수|참여\s*(기업|기관|자|팀)|지원\s*대상|선착순|참가\s*(기업|팀)|입주\s*(기업|자)|지원사업\s*(안내|설명회)|공모(?!전\s*(수상|시상|성료|결과)))/;
export const NEWSY = /(수상|시상|성료|마무리|마쳐|마쳤|개최했|열었|열려|열린|공개|선보|선정됐|선정돼|선정\s*(결과|기업\s*발표)|뽑혔|협약|MOU|업무\s*협약|간담회|출범|성과|기탁|방문|전시|축제|페스티벌|지정됐|지정|달성|기념|우수상|대상\s*수상|인터뷰|발간|체결|참석|삭감|지적|논란|조례|의원)/;
export function classify(title) {
  const t = String(title || '');
  const call = CALL.test(t), news = NEWSY.test(t);
  if (/(시상|수상|입상작|성료|선정\s*(결과|발표)|개최했|마쳤|마무리)/.test(t) && !/모집|공고/.test(t)) return 'news';   /* "83편 접수…10편 시상" 같은 결과 기사 */
  return call && !(news && !/모집|공고|신청|접수/.test(t)) ? 'call' : 'news';
}
/* 기사 제목에서 사업 이름 뽑기: 따옴표 안, 없으면 기관·동사 꼬리를 뗀 앞부분 */
export function nameOf(title) {
  const t = String(title || '');
  const q = t.match(/[‘'"“「『<《]([^’'"”」』>》]{4,40})[’'"”」』>》]/); if (q) return q[1].trim();
  return t.replace(/^\[[^\]]*\]\s*/, '').replace(/^[가-힣A-Za-z0-9·]{2,15}(시|군|구|도|원|청|부|공단|재단|진흥원|센터|협회|대학교?)\s*[,·]\s*/, '').replace(/\s*(참여|참가)?\s*(기업|기관|자|팀)?\s*(모집|공고|신청|접수|추진|시작|개시|진행).*$/, '').replace(/[…·,]+$/, '').trim().slice(0, 40);
}
export const words = s => [...new Set(String(s || '').replace(/[^가-힣A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length >= 2 && !/^(및|등|의|년|올해|내년|2026|2027|2028|지원|사업|모집|공고|신청|참여|기업|위한|대상)$/.test(w)))];
export function overlap(a, b) { const A = words(a), B = new Set(words(b)); if (!A.length) return 0; return A.filter(w => B.has(w) || [...B].some(x => x.includes(w) || w.includes(x))).length / A.length; }
/* 마감: "신청기간 2026.12.01 ~ 2026.12.20" 같은 줄에서 끝 날짜 */
export function dueOf(text) {
  const t = un(text);
  const m = t.match(/(신청|접수|모집|공고)\s*(기간|마감|일정)?[^0-9]{0,20}((20\d\d)[.\-/년 ]\s*\d{1,2}[.\-/월 ]\s*\d{1,2}[^~∼\-–]{0,20}[~∼\-–]\s*((20\d\d)[.\-/년 ]\s*)?(\d{1,2})[.\-/월 ]\s*(\d{1,2}))/);
  if (m) { const y = m[6] || m[4]; return `${y}-${String(+m[7]).padStart(2, '0')}-${String(+m[8]).padStart(2, '0')}`; }
  const d = t.match(/(마감|까지)[^0-9]{0,10}(20\d\d)[.\-/년 ]\s*(\d{1,2})[.\-/월 ]\s*(\d{1,2})/) || t.match(/(20\d\d)[.\-/년 ]\s*(\d{1,2})[.\-/월 ]\s*(\d{1,2})[^0-9]{0,8}(마감|까지)/);
  if (d) { const [y, mo, dd] = d[1].length === 4 ? [d[1], d[2], d[3]] : [d[2], d[3], d[4]]; return `${y}-${String(+mo).padStart(2, '0')}-${String(+dd).padStart(2, '0')}`; }
  return '';
}
const meta = (html, k) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, 'i')); return m ? un(m[1]) : ''; };
const abs = (u, base) => { try { return new URL(u.replace(/&amp;/g, '&'), base).href; } catch { return ''; } };
const GENERIC_IMG = /logo|favicon|sns_thumbnail|og_?default|default_?og|noimage|no_image|blank|common\/|icon|banner_top|share_img|ci\.(png|jpg)/i;
/* 본문 안 포스터 고르기: 업로드·첨부·에디터 이미지 중 로고·아이콘이 아닌 것 */
function posterIn(html, base) {
  const body = html.replace(/<header[\s\S]*?<\/header>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>/gi, ' ');
  const imgs = [...body.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)].map(m => ({ src: abs(m[1], base), tag: m[0] }));
  const good = imgs.filter(x => x.src && /^https?:/.test(x.src) && !GENERIC_IMG.test(x.src) && !/width=["']?([1-9]\d?)["'\s>]/i.test(x.tag) && /(upload|atch|attach|file|editor|poster|포스터|board|bbs|data|photo|image)/i.test(x.src));
  const named = good.find(x => /포스터|poster|공고/i.test(x.tag)); return (named || good[0] || {}).src || '';
}

/* ── 가져오기 (robots 지키고, 같은 곳은 1.5초 쉬기) ── */
const lastHit = new Map();
let API = [];   /* grant-api.mjs가 넣은 공식 공고 */
async function get(url, { method = 'GET', body, headers = {}, raw = false } = {}) {
  const can = await canFetch(url); if (!can.ok) { say('  · 건너뜀(robots)', new URL(url).host); return null; }
  const host = new URL(url).host; const wait = Math.max(1500, (can.delay || 0) * 1000) - (Date.now() - (lastHit.get(host) || 0)); if (wait > 0) await sleep(wait); lastHit.set(host, Date.now());
  try { const r = await fetch(url, { method, body, headers: { 'User-Agent': UA.replace('compatible; ', 'compatible; ') , 'Accept-Language': 'ko', ...headers }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    if (!r.ok) { say('  · HTTP', r.status, url.slice(0, 90)); return null; }
    return raw ? r : { url: r.url, html: await r.text() }; } catch (e) { say('  · 실패', e.message, url.slice(0, 90)); return null; }
}
/* 구글 뉴스 주소 → 실제 기사 주소 (구글 뉴스가 주는 서명으로 한 번 물어봄) */
async function gnews(url) {
  const id = (url.match(/news\.google\.com\/(?:rss\/)?articles\/([^?/#]+)/) || [])[1]; if (!id) return url;
  await sleep(700);
  try {
    const page = await fetch(`https://news.google.com/rss/articles/${id}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) }).then(r => r.text());
    const sg = (page.match(/data-n-a-sg="([^"]+)"/) || [])[1], ts = (page.match(/data-n-a-ts="([^"]+)"/) || [])[1]; if (!sg || !ts) return '';
    const req = [[['Fbv4je', `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sg}"]`]]];
    const r = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': 'Mozilla/5.0' }, body: 'f.req=' + encodeURIComponent(JSON.stringify(req)), signal: AbortSignal.timeout(15000) });
    const t = await r.text(); const j = JSON.parse(t.split('\n\n')[1]); return JSON.parse(j[0][2])[1] || '';
  } catch (e) { say('  · 구글 뉴스 주소 풀기 실패', e.message); return ''; }
}
const OFFICIAL = /(\.go\.kr|\.or\.kr|bizinfo|k-startup|kocca|kised|nipa\.kr|kosmes|sba\.seoul|seoul\.go|gg\.go|busan\.go|ccei|ripc|kipa|kca\.kr|gcon|gica|ckl\.or|kofic|kpf\.or|arko|kocca\.kr|ntis|iris\.go)/i;
/* 기사 본문의 기관 링크 */
function officialLinks(html, base) {
  const host = new URL(base).host;
  return [...new Set([...html.matchAll(/<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(m => ({ u: abs(m[1], base), t: un(m[2]) })).filter(x => /^https?:/.test(x.u) && !x.u.includes(host) && OFFICIAL.test(new URL(x.u).host) && !/\/(index|main)(\.\w+)?$|\/$/.test(new URL(x.u).pathname)).map(x => x.u))].slice(0, 3);
}
/* 기업마당 찾기: 사업 이름으로 검색해 제목이 많이 겹치는 공고 */
async function bizinfo(name) {
  const q = words(name).slice(0, 4).join(' '); if (!q) return null;
  let rows = [];
  for (const url of [`https://www.bizinfo.go.kr/web/lay1/bbs/S1T122C128/AS/74/list.do?rows=15&cpage=1&condition=searchPblancNm&keyword=${encodeURIComponent(q)}`, `https://www.bizinfo.go.kr/sii/siia/selectSIIA200View.do?schKeyword=${encodeURIComponent(q)}&rows=15&cpage=1`]) {
    const res = await get(url); if (!res) continue;
    /* 공고 번호(PBLN_…)가 href든 onclick이든 들어 있는 링크 */
    rows = [...res.html.matchAll(/<a\b([^>]*(PBLN_\d+)[^>]*)>([\s\S]*?)<\/a>/gi)].map(m => ({ u: `https://www.bizinfo.go.kr/web/lay1/bbs/S1T122C128/AS/74/view.do?pblancId=${m[2]}`, t: un(m[3]) || un((m[1].match(/title=["']([^"']+)/) || [])[1]) })).filter(x => x.t && x.t.length > 4);
    if (!rows.length && /PBLN_/.test(res.html) === false) say('  · 기업마당 목록 모양 모름', url.slice(30, 80), res.html.length + '자');
    if (rows.length) break;
  }
  say(`  · 기업마당 "${q}" → ${rows.length}건${rows[0] ? ' 첫째: ' + rows[0].t.slice(0, 40) : ''}`);
  const best = rows.map(x => ({ ...x, s: overlap(name, x.t) })).sort((a, b) => b.s - a.s)[0];
  return best && best.s >= 0.6 ? best : null;
}
/* 원문 한 쪽 읽기: 제목·이미지·마감 */
async function readPage(u) {
  const res = await get(u); if (!res) return null;
  const { html } = res; const og = abs(meta(html, 'og:image'), res.url);
  const title = meta(html, 'og:title') || un((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  return { u: res.url, t: title.slice(0, 120), host: new URL(res.url).host, img: posterIn(html, res.url) || (og && !GENERIC_IMG.test(og) ? og : ''), due: dueOf(html), desc: meta(html, 'og:description') || meta(html, 'description') };
}

/* ── 한 글 보강 ── */
async function enrich(it) {
  const out = { cls: classify(it.title), chk: today };
  say(`\n[${out.cls}] ${it.title}`);
  const name = nameOf(it.title); say('  · 사업 이름:', name);
  let art = it.link;
  if (/news\.google\.com/.test(art)) { art = await gnews(art); say('  · 기사:', art ? art.slice(0, 100) : '(못 풂)'); }
  let page = null, links = [];
  if (art && /^https?:/.test(art)) { const res = await get(art); if (res) { page = res; out.art = res.url; const og = abs(meta(res.html, 'og:image'), res.url); if (og && !GENERIC_IMG.test(og)) out.aimg = og; links = officialLinks(res.html, res.url); if (!it.desc) out.desc = (meta(res.html, 'og:description') || '').slice(0, 240); } }
  say('  · 기사 이미지:', out.aimg ? '있음' : '없음', '· 기관 링크', links.length);
  let orig = null;
  /* 기업마당·K-Startup 공식 공고와 제목이 많이 겹치면 그것이 원문 */
  { const best = API.map(a => ({ a, s: Math.max(overlap(name, a.title), overlap(it.title, a.title)) })).sort((x, y) => y.s - x.s)[0];
    if (best && best.s >= 0.6) { const a = best.a; orig = { u: a.link, t: a.title, host: a.orig?.host || '', due: a.due || '', img: a.img || '' }; say('  · 공식 공고와 맞음', a.q, Math.round(best.s * 100) + '%'); } }
  if (!orig) for (const u of links) { const p = await readPage(u); if (p && (overlap(name, p.t) >= 0.4 || /공고|모집|신청/.test(p.t))) { orig = p; break; } }
  if (!orig) { const b = await bizinfo(name); if (b) orig = await readPage(b.u); }
  else if (!orig.img && orig.u && !orig.host.includes('k-startup')) { const p = await readPage(orig.u); if (p && p.img) orig.img = p.img; }   /* 공식 공고에 그림이 없으면 원문 쪽 포스터 */
  if (orig) { out.orig = { u: orig.u, t: orig.t, host: orig.host, due: orig.due || '' }; if (orig.img) out.img = orig.img; if (orig.due) out.due = orig.due; if (out.cls === 'news' && (!orig.due || orig.due >= today)) out.cls = 'call'; say('  · 원문:', orig.t.slice(0, 50), orig.u.slice(0, 80), orig.due ? '마감 ' + orig.due : '', orig.img ? '포스터 있음' : ''); }
  else say('  · 원문 못 찾음');
  /* 기사 대표 사진(aimg)은 공고 사진으로 안 씀(12/06 하진: 엉뚱한 사진) */
  if (!out.due && page) { const d = dueOf(page.html); if (d && d >= today) out.due = d; }
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('grant-enrich.mjs')) {
  const feed = JSON.parse(fs.readFileSync(FEED, 'utf8'));
  API = feed.items.filter(i => i.api);
  /* 원문을 못 찾았던 글도 공식 공고가 새로 들어왔으면 한 번 더 맞춰 봄(가져오기 없이 제목만) */
  for (const it of feed.items) if (it.type === 'grant' && !it.api && it.chk && !it.orig && API.length) {
    const n = nameOf(it.title); const best = API.map(a => ({ a, s: Math.max(overlap(n, a.title), overlap(it.title, a.title)) })).sort((x, y) => y.s - x.s)[0];
    if (best && best.s >= 0.6) { const a = best.a; it.orig = { u: a.link, t: a.title, host: a.orig?.host || '', due: a.due || '' }; if (a.img) it.img = a.img; if (a.due) it.due = a.due; if (it.cls === 'news' && (!a.due || a.due >= today)) it.cls = 'call'; say('다시 맞춤:', it.title.slice(0, 40), '→', a.title.slice(0, 40)); }
  }
  const todo = feed.items.filter(i => i.type === 'grant' && !i.api && !i.chk && (!ONLY || i.title.includes(ONLY))).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, MAX);
  say(`보강할 글 ${todo.length}개 (전체 지원사업 ${feed.items.filter(i => i.type === 'grant').length})`);
  let found = 0, img = 0;
  for (const it of todo) { if (Date.now() - T0 > BUDGET) { say(`\n시간이 다 돼서 멈춤 · 남은 ${todo.filter(i => !i.chk).length}개는 다음에`); break; } try { const r = await enrich(it); Object.assign(it, r); if (r.orig) found++; if (r.img) img++; } catch (e) { say('  · 오류', e.message); it.chk = today; } }
  say(`\n원문 찾음 ${found} · 이미지 ${img} · 참고 뉴스 ${todo.filter(i => i.cls === 'news').length}`);
  if (!DRY) { feed.enrichLog = log.slice(-60); fs.writeFileSync(FEED, JSON.stringify(feed, null, 1)); }
}

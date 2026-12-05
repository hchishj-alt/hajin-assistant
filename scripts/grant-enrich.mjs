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
/* 기사 제목 ↔ 공고 제목: 기사 앞부분이 사업 이름이 아닐 때가 많아(…뒤에 진짜 이름) 공고 제목 낱말이 기사 제목에 얼마나 있는지도 봄 */
export const fit = (name, title, cand) => Math.max(overlap(name, cand), /모집|공고|신청/.test(cand) && words(cand).length >= 3 ? overlap(cand, title) : 0);   /* 낱말이 너무 적은 공고는 거꾸로 맞추면 다 맞아 보여서 3개 이상만 */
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
/* 기업마당 찾기: 사업 이름으로 검색해 제목이 많이 겹치는 공고.
   12/06 하진 PC 조사: 짧은 쿼리는 HTTP 500, 아래 파라미터를 빈 값까지 전부 넣어야 HTML에 결과 a 태그가 나옴(schEndAt=N = 진행 중만) */
export const bizURL = kw => 'https://www.bizinfo.go.kr/sii/siia/selectSIIA200View.do?pblancId=&hashCode=&rowsSel=6&rows=15&cpage=1&cat=&schJrsdCodeTy=&schWntyAt=&schAreaDetailCodes=&schEndAt=N&orderGb=&sort=&schPblancDiv=&condition=searchPblancNm&condition1=AND&preKeywords=&keyword=' + encodeURIComponent(kw);
export function bizRows(html) {
  const seen = new Set();
  return [...String(html).matchAll(/pblancId=(PBLN_\d+)["'][^>]*?title=["']([^"']+)["']/g), ...String(html).matchAll(/<a\b[^>]*pblancId=(PBLN_\d+)[^>]*>([\s\S]*?)<\/a>/gi)]
    .map(m => ({ id: m[1], t: un(m[2]).replace(/\s*새창\s*열림.*$/, '').trim() })).filter(x => x.t.length > 4 && !seen.has(x.id) && seen.add(x.id))
    .map(x => ({ u: `https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=${x.id}`, t: x.t }));
}
async function bizinfo(name, title = name) {
  const ws = words(name); if (!ws.length) return null;
  let best = null;
  for (const q of [ws.slice(0, 3).join(' '), ...ws.slice().sort((a, b) => b.length - a.length).slice(0, 2)]) {   /* 여러 낱말 AND, 안 되면 가장 긴 낱말 하나씩 */
    const res = await get(bizURL(q)); if (!res) continue;
    const rows = bizRows(res.html);
    say(`  · 기업마당 "${q}" → ${rows.length}건${rows[0] ? ' 첫째: ' + rows[0].t.slice(0, 40) : ''}`);
    const b = rows.map(x => ({ ...x, s: fit(name, title, x.t) })).sort((a, b) => b.s - a.s)[0];
    if (b && (!best || b.s > best.s)) best = b; if (best && best.s >= 0.6) break;
  }
  return best && best.s >= 0.6 ? best : null;
}
/* 기사 속 기관 이메일 → 기관 누리집(12/06 하진 예: 안양 디지털콘텐츠기업 성장지원센터 기사엔 링크 없이 'dcc@ncia.kr'만 있었음) */
const MAILHOST = /^(naver|gmail|daum|hanmail|kakao|nate|hotmail|outlook|yahoo|icloud|korea|empas|paran|chol|dreamwiz|hanmir|lycos)\./i;
export function mailSites(html, base) {
  const own = new URL(base).host.replace(/^www\./, ''), text = un(html);
  return [...new Set([...text.matchAll(/[\w.+-]+@((?:[\w-]+\.)+(?:kr|com|org|net))\b/gi)].map(m => m[1].toLowerCase()))]
    .filter(d => !MAILHOST.test(d) && !own.endsWith(d.split('.').slice(-3).join('.')) && !/news|press|media|times|ilbo|journal|daily|tv|kbs|mbc|sbs|ytn|yna|newsis|nocut/i.test(d)).slice(0, 2);
}
/* 그누보드 게시판: 첫 화면의 bo_table 중 공지·공고 게시판 */
export function gnuBoards(html) {
  const all = [...String(html).matchAll(/board\.php\?bo_table=(\w+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)].map(m => ({ b: m[1], t: un(m[2]) }));
  const score = x => (/notice|공지/i.test(x.b + x.t) ? 3 : 0) + (/공고|모집|사업|입주|bid|biz/i.test(x.b + x.t) ? 2 : 0);
  return [...new Set(all.filter(x => score(x) > 0).sort((a, b) => score(b) - score(a)).map(x => x.b))].slice(0, 3);
}
export function gnuRows(html, base) {
  const seen = new Set();
  return [...String(html).matchAll(/<a\b[^>]*href=["']([^"']*board\.php\?[^"']*wr_id=(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map(m => ({ u: abs(m[1], base), id: m[2], t: un(m[3]) })).filter(x => x.u && x.t.length > 4 && !/^\d+$/.test(x.t) && !seen.has(x.id) && seen.add(x.id));
}
async function agencyBoard(name, dom, title = name) {
  for (const home of [`https://www.${dom.replace(/^www\./, '')}/`]) {
    const h0 = await get(home); if (!h0) continue;
    const found = gnuBoards(h0.html), boards = found.length ? found : /\/bbs\/|gnuboard|g5_/i.test(h0.html) ? ['notice'] : []; say('  · 기관 누리집', dom, '게시판', boards.join(',') || '(그누보드 아님)');
    const ws = words(title).sort((a, b) => b.length - a.length);
    for (const bt of boards) for (const kw of ws.slice(0, 2)) {
      const r = await get(new URL(`/bbs/board.php?bo_table=${bt}&sfl=wr_subject&stx=${encodeURIComponent(kw)}`, h0.url).href); if (!r) continue;
      const best = gnuRows(r.html, r.url).map(x => ({ ...x, s: fit(name, title, x.t) })).sort((a, b) => b.s - a.s || +b.id - +a.id)[0];
      if (best && best.s >= 0.6) { say('  · 기관 게시판에서 찾음', best.t.slice(0, 50)); return best; }
    }
  }
  return null;
}
/* 그림 크기(앞부분만 받아서 PNG·JPEG·GIF 머리 읽기) */
export function imgDims(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b[0] === 0x89 && b[1] === 0x50) return { w: (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0, h: (b[20] << 24 | b[21] << 16 | b[22] << 8 | b[23]) >>> 0 };
  if (b[0] === 0x47 && b[1] === 0x49) return { w: b[6] | b[7] << 8, h: b[8] | b[9] << 8 };
  if (b[0] === 0xff && b[1] === 0xd8) { let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1], len = b[i + 2] << 8 | b[i + 3]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b[i + 7] << 8 | b[i + 8], h: b[i + 5] << 8 | b[i + 6] }; i += 2 + len; } }
  return null;
}
/* 기사 본문 속 그림(대표 사진 og:image 말고). 세로로 긴 것(세로/가로 > 1.2)이 포스터 */
export function bodyImgs(html, base) {
  const m = String(html).match(/<div[^>]+(?:id=["']article-view-content-div["']|itemprop=["']articleBody["']|class=["'][^"']*(?:article_?body|news_?body|article-body|view_?con|art_body)[^"']*["'])[^>]*>([\s\S]*?)(?:<div[^>]+class=["'][^"']*(?:byline|copyright|relate|reporter)|<\/article>|$)/i);
  const part = m ? m[1] : String(html).replace(/<header[\s\S]*?<\/header>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>|<aside[\s\S]*?<\/aside>/gi, ' ');
  return [...new Set([...part.matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/gi)].map(x => abs(x[1], base)).filter(u => /^https?:/.test(u) && !GENERIC_IMG.test(u)))].slice(0, 6);
}
async function portraitIn(html, base) {
  for (const u of bodyImgs(html, base)) {
    try { const can = await canFetch(u); if (!can.ok) continue;
      const r = await fetch(u, { headers: { 'User-Agent': UA, Range: 'bytes=0-65535' }, signal: AbortSignal.timeout(15000) }); if (!r.ok) continue;
      const d = imgDims(new Uint8Array(await r.arrayBuffer())); if (d && d.w >= 300 && d.h / d.w > 1.2) { say('  · 기사 속 세로 포스터', d.w + '×' + d.h); return u; } } catch { }
  }
  return '';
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
  const out = { cls: classify(it.title), chk: today, ev: 2 };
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
  if (!orig) { const b = await bizinfo(name, it.title); if (b) orig = (await readPage(b.u)) || { u: b.u, t: b.t, host: 'www.bizinfo.go.kr' }; }
  if (!orig && page) for (const d of mailSites(page.html, page.url)) { const b = await agencyBoard(name, d, it.title); if (b) { orig = (await readPage(b.u)) || { u: b.u, t: b.t, host: new URL(b.u).host }; break; } }
  else if (!orig.img && orig.u && !orig.host.includes('k-startup')) { const p = await readPage(orig.u); if (p && p.img) orig.img = p.img; }   /* 공식 공고에 그림이 없으면 원문 쪽 포스터 */
  if (orig && !orig.img && page) orig.img = await portraitIn(page.html, page.url);   /* 공식 공고에 포스터가 없으면 기사 본문 속 세로 포스터(대표 사진 말고) */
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
  const todo = feed.items.filter(i => i.type === 'grant' && !i.api && (!i.chk || (!i.orig && i.ev !== 2)) && (!ONLY || i.title.includes(ONLY)))   /* ev 2: 12/06 기업마당 검색·기관 이메일 방식으로 한 번 더 */.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, MAX);
  say(`보강할 글 ${todo.length}개 (전체 지원사업 ${feed.items.filter(i => i.type === 'grant').length})`);
  let found = 0, img = 0;
  for (const it of todo) { if (Date.now() - T0 > BUDGET) { say(`\n시간이 다 돼서 멈춤 · 남은 ${todo.filter(i => i.ev !== 2).length}개는 다음에`); break; } try { const r = await enrich(it); Object.assign(it, r); if (r.orig) found++; if (r.img) img++; } catch (e) { say('  · 오류', e.message); it.chk = today; it.ev = 2; } }
  say(`\n원문 찾음 ${found} · 이미지 ${img} · 참고 뉴스 ${todo.filter(i => i.cls === 'news').length}`);
  if (!DRY) { feed.enrichLog = log.slice(-60); fs.writeFileSync(FEED, JSON.stringify(feed, null, 1)); }
}

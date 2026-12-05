// 기업마당·K-Startup 공식 API로 지금 모집 중인 지원사업 공고를 모아 data/feed.json에 넣어요 (12/05 하진 지시, 12/06 키 이름 확정).
// 키는 GitHub Actions 비밀에만: BIZINFO_API_KEY(기업마당), DATA_GO_KR_KEY(공공데이터포털 K-Startup 조회서비스). 키가 없으면 그냥 건너뛰어요.
// 모은 공고는 그 자체가 원문이라 orig·cls:'call'·chk가 붙어 있고, grant-enrich.mjs는 뉴스 기사를 이 공고들과 제목으로 맞춰 원문·포스터를 붙여요.
// 사용: node scripts/grant-api.mjs   (DRY=1 이면 저장 안 하고 로그만)
import fs from 'node:fs';

const FEED = 'data/feed.json', DRY = !!process.env.DRY;
const BIZ = process.env.BIZINFO_API_KEY || '', KS = process.env.DATA_GO_KR_KEY || '';
const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
const log = []; const say = (...a) => { const s = a.join(' '); log.push(s); console.log(s); };
const un = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const pick = (o, ...ks) => { for (const k of ks) if (o && o[k] != null && String(o[k]).trim()) return String(o[k]).trim(); return ''; };
/* "20261201", "2026-12-01", "2026.12.01" → 2026-12-01 */
export const ymd = s => { const m = String(s || '').match(/(20\d\d)[.\-/년 ]?\s*(\d{1,2})[.\-/월 ]?\s*(\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; };
/* "2026-12-01 ~ 2026-12-20" → 끝 날짜. 상시·예산 소진 시 같은 건 '' */
export const endOf = s => { const all = [...String(s || '').matchAll(/(20\d\d)[.\-/년 ]?\s*(\d{1,2})[.\-/월 ]?\s*(\d{1,2})/g)]; const m = all[all.length - 1]; return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; };
const IMG = /\.(png|jpe?g|gif|webp)(\?|$)/i;
const host = u => { try { return new URL(u).host; } catch { return ''; } };
const absBiz = u => !u ? '' : /^https?:/.test(u) ? u : 'https://www.bizinfo.go.kr' + (u.startsWith('/') ? '' : '/') + u;

async function json(url, label) {
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    const t = await r.text();
    if (!r.ok) { say(`${label}: HTTP ${r.status} ${t.slice(0, 160).replace(/\s+/g, ' ')}`); return null; }
    try { return JSON.parse(t); } catch { say(`${label}: JSON이 아님 · ${t.slice(0, 160).replace(/\s+/g, ' ')}`); return null; }
  } catch (e) { say(`${label}: 실패 ${e.message}`); return null; }
}

/* 기업마당 지원사업정보 API */
export function fromBiz(x) {
  const title = un(pick(x, 'pblancNm', 'title')); if (!title) return null;
  const link = absBiz(pick(x, 'pblancUrl', 'link')) || (pick(x, 'pblancId') ? `https://www.bizinfo.go.kr/web/lay1/bbs/S1T122C128/AS/74/view.do?pblancId=${pick(x, 'pblancId')}` : '');
  const period = pick(x, 'reqstBeginEndDe', 'reqstDt'); const due = endOf(period);
  const imgP = [pick(x, 'printFlpthNm'), pick(x, 'flpthNm')].map(absBiz).find(u => IMG.test(u)) || '';
  const org = pick(x, 'jrsdInsttNm', 'author') || pick(x, 'excInsttNm');
  return { title, link, desc: un(pick(x, 'bsnsSumryCn', 'description')).slice(0, 240), date: new Date((ymd(pick(x, 'creatPnttm', 'pubDate')) || today) + 'T00:00:00+09:00').toISOString(), source: '기업마당' + (org ? ' · ' + org : ''), type: 'grant', q: '기업마당', api: 'bizinfo',
    cls: 'call', chk: today, due: due || '', period: period.slice(0, 60), target: un(pick(x, 'trgetNm')).slice(0, 60), area: un(pick(x, 'pldirSportRealmLclasCodeNm')).slice(0, 30), tagsApi: pick(x, 'hashtags').split(',').map(s => s.trim()).filter(Boolean).slice(0, 8),
    orig: { u: link, t: title, host: host(link), due: due || '' }, ...(imgP ? { img: imgP } : {}) };
}
/* K-Startup 창업지원사업 공고 (공공데이터포털) */
export function fromKs(x) {
  const title = un(pick(x, 'biz_pbanc_nm', 'intg_pbanc_biz_nm')); if (!title) return null;
  const link = pick(x, 'detl_pg_url') || (pick(x, 'pbanc_sn') ? `https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do?schM=view&pbancSn=${pick(x, 'pbanc_sn')}` : '');
  const due = ymd(pick(x, 'pbanc_rcpt_end_dt')); const begin = ymd(pick(x, 'pbanc_rcpt_bgng_dt'));
  const org = pick(x, 'pbanc_ntrp_nm', 'sprv_inst');
  return { title, link, desc: un(pick(x, 'pbanc_ctnt', 'aply_trgt_ctnt')).slice(0, 240), date: new Date((begin || today) + 'T00:00:00+09:00').toISOString(), source: 'K-Startup' + (org ? ' · ' + org : ''), type: 'grant', q: 'K-Startup', api: 'kstartup',
    cls: 'call', chk: today, due: due || '', period: begin && due ? `${begin} ~ ${due}` : '', target: un(pick(x, 'aply_trgt', 'aply_trgt_ctnt')).slice(0, 60), area: un(pick(x, 'supt_biz_clsfc')).slice(0, 30), region: un(pick(x, 'supt_regin')).slice(0, 30),
    orig: { u: link, t: title, host: host(link), due: due || '' } };
}

async function bizinfo() {
  if (!BIZ) { say('기업마당: 키(BIZINFO_API_KEY) 없음, 건너뜀'); return { state: 'nokey', items: [] }; }
  const j = await json(`https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do?crtfcKey=${encodeURIComponent(BIZ)}&dataType=json&searchCnt=300`, '기업마당');
  const arr = !j ? null : Array.isArray(j) ? j : j.jsonArray || j.items || j.item || (j.channel && j.channel.item) || null;
  if (!Array.isArray(arr)) { if (j) say('기업마당: 모르는 모양 · 열쇠', Object.keys(j).slice(0, 8).join(',')); return { state: 'error', items: [] }; }
  if (arr[0]) say('기업마당: 칸 이름', Object.keys(arr[0]).slice(0, 30).join(','));
  const items = arr.map(fromBiz).filter(Boolean).filter(x => !x.due || x.due >= today);
  say(`기업마당: 받은 ${arr.length}건 · 마감 안 지난 ${items.length}건`);
  return { state: 'ok', items };
}
async function kstartup() {
  if (!KS) { say('K-Startup: 키(DATA_GO_KR_KEY) 없음, 건너뜀'); return { state: 'nokey', items: [] }; }
  const key = /%/.test(KS) ? KS : encodeURIComponent(KS);   /* 포털의 "Encoding" 키든 "Decoding" 키든 */
  const all = [];
  for (let page = 1; page <= 5; page++) {
    const j = await json(`https://apis.data.go.kr/B552735/kisedKstartupService01/getAnnouncementInformation01?serviceKey=${key}&page=${page}&perPage=100&returnType=json&cond%5Brcrt_prgs_yn%3A%3AEQ%5D=Y`, 'K-Startup');
    const arr = j && (j.data || (j.response && j.response.body && j.response.body.items && j.response.body.items.item));
    if (!Array.isArray(arr)) { if (j) say('K-Startup: 모르는 모양 · 열쇠', Object.keys(j).slice(0, 8).join(',')); if (page === 1) return { state: 'error', items: [] }; break; }
    if (page === 1 && arr[0]) say('K-Startup: 칸 이름', Object.keys(arr[0]).slice(0, 30).join(','));
    all.push(...arr); if (arr.length < 100) break;
  }
  const items = all.map(fromKs).filter(Boolean).filter(x => !x.due || x.due >= today);
  say(`K-Startup: 받은 ${all.length}건 · 마감 안 지난 ${items.length}건`);
  return { state: 'ok', items };
}

if (process.argv[1] && process.argv[1].endsWith('grant-api.mjs')) {
  const feed = JSON.parse(fs.readFileSync(FEED, 'utf8'));
  const [b, k] = [await bizinfo(), await kstartup()];
  const byLink = new Map(feed.items.map(i => [i.link, i]));
  let add = 0;
  for (const it of [...b.items, ...k.items]) { if (!it.link) continue; const old = byLink.get(it.link); if (old) Object.assign(old, it, { date: old.date }); else { feed.items.push(it); byLink.set(it.link, it); add++; } }
  /* 공식 API 공고 중 마감이 지난 것은 뺌 (뉴스 글은 fetch-feed가 날짜로 정리) */
  feed.items = feed.items.filter(i => !i.api || !i.due || i.due >= today);
  feed.apiState = { bizinfo: b.state, kstartup: k.state, at: new Date().toISOString() };
  feed.apiLog = log.slice(-30);
  say(`새로 넣은 공고 ${add}개`);
  if (!DRY) fs.writeFileSync(FEED, JSON.stringify(feed, null, 1));
}

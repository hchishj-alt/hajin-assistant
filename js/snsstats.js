// SNS 성과 계산 (화면·db 안 씀, 숫자만). 올린 글의 날짜·시각·조회수·반응으로 언제·어떤 형식이 좋았는지 봐요.
// 글 한 개: { date: 'YYYY-MM-DD', at: 'HH:MM', format, views, likes, comments, saves, shares, status }
// 적은 숫자로 단정하지 않아요: 묶음마다 글 수(n)를 같이 돌려주고, 글이 적으면 화면에서 "참고만"이라고 알려요.

export const FORMATS = ['릴스·숏폼', '영상', '사진', '카드뉴스', '글'];
export const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
export const SLOTS = [['새벽', 0, 6], ['아침', 6, 11], ['점심', 11, 14], ['오후', 14, 18], ['저녁', 18, 22], ['밤', 22, 24]];
export const MIN_N = 2;      // 한 묶음을 "가장 좋았다"고 말하려면 글이 이만큼은 있어야 함
export const ENOUGH = 8;     // 전체 글이 이보다 적으면 "아직 참고만"

/* "1.2만", "3,400", "1.5k", "2천" → 숫자. 못 읽으면 null */
export function num(v) {
  if (v == null) return null; if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  const s = String(v).trim().replace(/,/g, '').replace(/\s+/g, ''); if (!s || s === '-') return null;
  const m = s.match(/^(\d+(?:\.\d+)?)(만|천|억|k|m)?(?:회|개|명|건)?$/i); if (!m) return null;
  const mul = { 만: 1e4, 천: 1e3, 억: 1e8, k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1;
  return Math.round(parseFloat(m[1]) * mul);
}
/* 반응 = 좋아요 + 댓글 + 저장 + 공유 */
export const react = p => (num(p.likes) || 0) + (num(p.comments) || 0) + (num(p.saves) || 0) + (num(p.shares) || 0);
const hasNum = p => [p.views, p.likes, p.comments, p.saves, p.shares].some(x => num(x) != null);
const okDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
/* 성과를 볼 수 있는 글: 올린 날이 있고 숫자가 하나라도 적힌 것 */
export const measured = posts => (posts || []).filter(p => okDate(p.date) && hasNum(p));
export const dayOf = d => new Date(d + 'T00:00:00Z').getUTCDay();
export function slotOf(at) { const m = String(at || '').match(/^(\d{1,2}):(\d{2})/); if (!m) return ''; const hh = +m[1]; const s = SLOTS.find(([, a, b]) => hh >= a && hh < b); return s ? s[0] : ''; }

/* 묶음 하나의 평균: 조회수는 적힌 글만으로 평균(안 적은 글을 0으로 치지 않음) */
function sum(xs) {
  const withViews = xs.filter(p => num(p.views) != null); const v = withViews.reduce((a, p) => a + num(p.views), 0); const r = xs.reduce((a, p) => a + react(p), 0);
  return { n: xs.length, views: withViews.length ? Math.round(v / withViews.length) : null, react: xs.length ? Math.round(r / xs.length) : 0, rate: v > 0 ? withViews.reduce((a, p) => a + react(p), 0) / v : null };
}
function group(posts, keyOf, order) {
  const m = new Map(); for (const p of posts) { const k = keyOf(p); if (k === '' || k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
  const keys = order ? order.filter(k => m.has(k)) : [...m.keys()];
  return keys.map(k => ({ key: k, ...sum(m.get(k)) }));
}
/* 무엇으로 견줄지: 조회수가 절반 넘게 적혀 있으면 조회수, 아니면 반응 수 */
export function metricOf(posts) { const ms = measured(posts); const v = ms.filter(p => num(p.views) != null).length; return ms.length && v * 2 >= ms.length ? 'views' : 'react'; }
export const valueOf = (g, metric) => (metric === 'views' ? g.views : g.react) || 0;
/* 가장 좋았던 묶음. 글이 MIN_N개 이상인 묶음 중에서만 고르고, 그런 묶음이 둘도 안 되면 고르지 않음(견줄 것이 없으니까) */
export function best(groups, metric) {
  const ok = groups.filter(g => g.n >= MIN_N && (metric !== 'views' || g.views != null)); if (ok.length < 2) return null;
  return ok.slice().sort((a, b) => valueOf(b, metric) - valueOf(a, metric))[0];
}
export function byDay(posts) { return group(measured(posts), p => DAYS[dayOf(p.date)], DAYS); }
export function bySlot(posts) { return group(measured(posts), p => slotOf(p.at), SLOTS.map(s => s[0])); }
export function byFormat(posts) { return group(measured(posts), p => p.format || '', FORMATS); }
/* 달마다 추이 (최근 6달) */
export function byMonth(posts) { const g = group(measured(posts), p => p.date.slice(0, 7)); return g.sort((a, b) => a.key.localeCompare(b.key)).slice(-6); }
/* 추이 한마디: 가장 최근 달과 그 앞 달을 견줌. 두 달 다 글이 MIN_N개 이상일 때만 */
export function trend(posts, metric = metricOf(posts)) {
  const ms = byMonth(posts); if (ms.length < 2) return null; const [a, b] = ms.slice(-2); if (a.n < MIN_N || b.n < MIN_N) return null;
  const x = valueOf(a, metric), y = valueOf(b, metric); if (!x) return null; const pct = Math.round((y - x) / x * 100);
  return { from: a.key, to: b.key, pct, dir: pct >= 10 ? 'up' : pct <= -10 ? 'down' : 'flat' };
}
export function overall(posts) { const ms = measured(posts); return { ...sum(ms), enough: ms.length >= ENOUGH, metric: metricOf(posts) }; }

/* 표 붙여넣기: 엑셀·시트에서 복사한 줄(탭)이나 쉼표로 나눈 줄을 읽어요. 첫 줄이 제목 줄이면 칸 이름으로, 아니면 "날짜 시각 형식 조회 좋아요 댓글 저장 공유 제목" 순서로 */
const HEAD = [['date', /날짜|게시일|올린\s*날|date/i], ['at', /시각|시간|time/i], ['format', /형식|종류|유형|format|type/i], ['views', /조회|도달|노출|재생|view|reach|play/i], ['likes', /좋아요|하트|like/i], ['comments', /댓글|comment/i], ['saves', /저장|save/i], ['shares', /공유|share/i], ['title', /제목|내용|캡션|글|title|caption/i]];
const DEFAULT = ['date', 'at', 'format', 'views', 'likes', 'comments', 'saves', 'shares', 'title'];
export function dateOf(s, year = new Date().getFullYear()) {
  const t = String(s || '').trim(); let m = t.match(/^(\d{4})[.\-\/]\s*(\d{1,2})[.\-\/]\s*(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[.\-\/월]\s*(\d{1,2})/); if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) return `${year}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return '';
}
export function timeOf(s) {
  const t = String(s || '').trim(); let m = t.match(/(오전|오후|am|pm)?\s*(\d{1,2})\s*[:시]\s*(\d{1,2})?/i); if (!m) return '';
  let hh = +m[2]; const mm = +(m[3] || 0); const ap = (m[1] || '').toLowerCase(); if ((ap === '오후' || ap === 'pm') && hh < 12) hh += 12; if ((ap === '오전' || ap === 'am') && hh === 12) hh = 0;
  return hh <= 23 && mm <= 59 ? `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` : '';
}
export function formatOf(s) { const t = String(s || ''); if (/릴스|숏|쇼츠|shorts|reel/i.test(t)) return '릴스·숏폼'; if (/영상|동영상|video/i.test(t)) return '영상'; if (/카드|캐러셀|슬라이드|carousel/i.test(t)) return '카드뉴스'; if (/사진|이미지|photo|image/i.test(t)) return '사진'; if (/글|텍스트|text/i.test(t)) return '글'; return ''; }
export function parseTable(text, year) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean); if (!lines.length) return { rows: [], skipped: 0 };
  const cut = l => (l.includes('\t') ? l.split('\t') : l.split(',')).map(c => c.trim());
  let cols = DEFAULT; const first = cut(lines[0]);
  if (!dateOf(first[0], year) && first.some(c => HEAD.some(([, re]) => re.test(c)))) { cols = first.map(c => (HEAD.find(([, re]) => re.test(c)) || [''])[0]); lines.shift(); }
  const rows = []; let skipped = 0;
  for (const l of lines) {
    const cs = cut(l); const o = {}; cols.forEach((k, i) => { if (k && cs[i] != null && cs[i] !== '') o[k] = cs[i]; });
    const date = dateOf(o.date, year); const r = { date, at: timeOf(o.at), format: formatOf(o.format), title: o.title || '' };
    for (const k of ['views', 'likes', 'comments', 'saves', 'shares']) { const n = num(o[k]); if (n != null) r[k] = n; }
    if (!date || !hasNum(r)) { skipped++; continue; }
    rows.push(r);
  }
  return { rows, skipped };
}

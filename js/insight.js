// 웹사이트 방문 통계 계산 (화면 없이 도는 순수 함수, tests/insight.mjs). 한 줄 = 한 번 들어와서 나갈 때까지 본 것(somer-studio-site/track.js)
const DAY = 864e5;
const pad = n => String(n).padStart(2, '0');
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/* 들어온 곳 이름 */
const SRC = [[/instagram|^ig$/i, '인스타그램'], [/naver/i, '네이버'], [/google/i, '구글'], [/kakao|daum/i, '카카오·다음'], [/youtube|youtu\.be/i, '유튜브'], [/tiktok/i, '틱톡'], [/facebook|fb\.com|^fb$/i, '페이스북'], [/(^|\.)t\.co$|twitter|^x\.com$/i, 'X'], [/linkedin/i, '링크드인'], [/behance/i, '비핸스'], [/notion/i, '노션'], [/qr|card/i, '명함 QR'], [/hajin-assistant|somer/i, '소머스튜디오 앱']];
export const srcName = r => { r = String(r || '').trim(); if (!r) return '직접 방문'; const m = SRC.find(([re]) => re.test(r)); return m ? m[1] : r; };
export const devName = d => ({ phone: '폰', tablet: '태블릿', pc: 'PC' }[d] || '기타');
/* 구역 이름 (사이트 section id) */
const SEC = { top: '첫 화면', hero: '첫 화면', work: '작업', works: '작업', about: '소개', service: '서비스', services: '서비스', process: '진행 방식', contact: '문의', faq: '자주 묻는 것', clients: '고객사' };
export const secName = s => SEC[s] || s;
const count = (arr, key) => { const m = new Map(); for (const x of arr) { const k = key(x); if (k == null || k === '') continue; m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
const uniq = (arr, key) => new Set(arr.map(key)).size;
/* rows(최신순), days, now → 화면에 쓸 숫자 */
export function stats(rows, days = 30, now = Date.now()) {
  const all = (rows || []).map(r => ({ ...r, t: new Date(r.at).getTime() })).filter(r => !isNaN(r.t));
  const since = n => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime() - (n - 1) * DAY; };
  const inR = all.filter(r => r.t >= since(days));
  const vis = n => uniq(all.filter(r => r.t >= since(n)), r => r.vid);
  /* 한 번 들어온 것(sid)마다 머문 시간을 합침 */
  const ses = new Map(); for (const r of inR) { const s = ses.get(r.sid || r.id) || { sec: 0, vid: r.vid }; s.sec += +r.sec || 0; ses.set(r.sid || r.id, s); }
  const secs = [...ses.values()].map(s => s.sec);
  const visitors = uniq(inR, r => r.vid);
  const back = new Set(inR.filter(r => !r.first).map(r => r.vid)); const newbies = new Set(inR.filter(r => r.first).map(r => r.vid));
  const ret = visitors ? Math.round([...new Set(inR.map(r => r.vid))].filter(v => back.has(v) && !newbies.has(v)).length / visitors * 100) : 0;
  const daily = []; for (let i = days - 1; i >= 0; i--) { const k = dayKey(since(1) - i * DAY); daily.push({ day: k, n: 0, v: new Set() }); }
  const di = new Map(daily.map((d, i) => [d.day, i])); for (const r of inR) { const i = di.get(dayKey(r.t)); if (i != null) daily[i].v.add(r.vid); }
  daily.forEach(d => { d.n = d.v.size; delete d.v; });
  const hours = Array(24).fill(0); for (const r of inR) hours[new Date(r.t).getHours()]++;
  return {
    days, today: vis(1), week: vis(7), month: vis(30), visitors, views: inR.length, sessions: ses.size,
    avgSec: secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length) : 0, returnRate: ret,
    daily, hours,
    pages: count(inR, r => r.path).slice(0, 10),
    sections: count(inR.flatMap(r => (r.seen || []).map(s => ({ s }))), x => secName(x.s)).slice(0, 10),
    sources: count(inR, r => srcName(r.ref)).slice(0, 8),
    devices: count(inR, r => devName(r.dev)),
    clicks: count(inR.flatMap(r => (r.clicks || []).map(c => ({ c }))), x => x.c).slice(0, 10),
    recent: inR.slice(0, 30),
  };
}
export const fmtSec = s => s >= 3600 ? `${Math.floor(s / 3600)}시간 ${Math.round(s % 3600 / 60)}분` : s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`;

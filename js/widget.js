// 아이폰·아이패드 홈 화면 전용 위젯.
// 웹앱은 홈 화면 위젯을 직접 만들 수 없어서, 무료 앱 Scriptable이 내 일정 파일(.ics 구독 주소)을 읽어 위젯으로 그리게 함.
// 여기서는 그 위젯 코드를 만들어 줌 (구독 주소가 코드 안에 들어감). 서버나 비용이 더 들지 않음.

// 위젯 안에서 도는 코드. Scriptable(아이폰 앱)에서 실행됨. 시험할 수 있게 계산 부분(core)은 따로 둠
export const core = `
function unesc(s) { return String(s || '').replace(/\\\\n/gi, ' ').replace(/\\\\([,;\\\\])/g, '$1'); }
function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function dkey(v) { return v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8); }
function parse(text) {
  const out = []; let cur = null;
  for (const raw of String(text || '').split(/\\r?\\n/)) {
    if (raw === 'BEGIN:VEVENT') { cur = { ex: [] }; continue; }
    if (raw === 'END:VEVENT') { if (cur && cur.date) out.push(cur); cur = null; continue; }
    if (!cur) continue;
    const i = raw.indexOf(':'); if (i < 0) continue;
    const key = raw.slice(0, i), val = raw.slice(i + 1), name = key.split(';')[0];
    if (name === 'SUMMARY') cur.title = unesc(val);
    else if (name === 'LOCATION') cur.place = unesc(val);
    else if (name === 'DTSTART') { cur.date = dkey(val); cur.start = val.length > 8 ? val.slice(9, 11) + ':' + val.slice(11, 13) : ''; }
    else if (name === 'DTEND') { cur.endDate = dkey(val); cur.endAll = val.length <= 8; cur.end = val.length > 8 ? val.slice(9, 11) + ':' + val.slice(11, 13) : ''; }
    else if (name === 'RRULE') { for (const kv of val.split(';')) { const p = kv.split('='); if (p[0] === 'FREQ') cur.freq = p[1]; if (p[0] === 'INTERVAL') cur.every = Number(p[1]) || 1; if (p[0] === 'BYDAY') cur.byday = p[1]; if (p[0] === 'UNTIL') cur.until = dkey(p[1]); } }
    else if (name === 'EXDATE') cur.ex.push(dkey(val));
    else if (name === 'X-SOMER-SCOPE') cur.team = val === 'team';
  }
  for (const e of out) { e.task = /^마감 · /.test(e.title || ''); if (e.task) e.title = e.title.replace(/^마감 · /, ''); if (e.endDate) { if (e.endAll) { const d = new Date(e.endDate + 'T00:00'); d.setDate(d.getDate() - 1); e.last = ymd(d); } else e.last = e.endDate; } }
  return out;
}
function occurs(e, date) {
  if (e.ex.indexOf(date) >= 0) return false;
  if (e.date === date) return true;
  if (date < e.date) return false;
  if (!e.freq) return !!(e.last && date <= e.last);
  if (e.until && date > e.until) return false;
  const a = new Date(e.date + 'T00:00'), b = new Date(date + 'T00:00'), days = Math.round((b - a) / 864e5);
  if (e.freq === 'DAILY') return true;
  if (e.freq === 'WEEKLY') { if (e.byday) return b.getDay() > 0 && b.getDay() < 6; return a.getDay() === b.getDay() && days % (7 * (e.every || 1)) === 0; }
  if (e.freq === 'MONTHLY') return a.getDate() === b.getDate();
  return false;
}
// 위젯을 둘로 나눠 쓰기: Scriptable 위젯 편집의 Parameter에 "일정"이라고 적으면 일정만, "할 일"이라고 적으면 할 일만. 비우면 둘 다
/* 12/08 하진: 큰 위젯에 앱 캘린더처럼 한 달 칸. Parameter에 "달력"(또는 "한 달") → 큰 위젯이면 한 달, 작은 위젯이면 일정 목록 */
function modeOf(p) { p = String(p || '').trim(); return /할\\s*일|todo|task/i.test(p) ? 'todo' : /달력|한\\s*달|month/i.test(p) ? 'month' : /일정|캘린더|cal/i.test(p) ? 'cal' : 'all'; }
function pick(days, mode) { if (mode === 'all') return days; if (mode === 'month') mode = 'cal'; return days.map(function (d) { return { date: d.date, label: d.label, rows: d.rows.filter(function (r) { return mode === 'todo' ? !!r.task : !r.task; }) }; }); }
// 한 달 칸(월요일 시작, 앱 캘린더와 같음): [{ days: [{ date, d, out, today, tasks }], bars: [{ s, e, lane, title, team, first }], more: [n×7] }]
function monthGrid(events, now, lanes) {
  const y = now.getFullYear(), m = now.getMonth(), first = new Date(y, m, 1), off = (first.getDay() + 6) % 7, today = ymd(now);
  const nDays = new Date(y, m + 1, 0).getDate(), rows = Math.ceil((off + nDays) / 7), weeks = [];
  const evs = events.filter(function (e) { return !e.task; }), tks = events.filter(function (e) { return e.task; });
  for (let r = 0; r < rows; r++) {
    const days = [];
    for (let c = 0; c < 7; c++) { const d = new Date(y, m, 1 - off + r * 7 + c), date = ymd(d); days.push({ date: date, d: d.getDate(), out: d.getMonth() !== m, today: date === today, tasks: tks.filter(function (t) { return t.date === date; }).length }); }
    const segs = [];
    for (const e of evs) {
      let s = -1;
      for (let c = 0; c <= 7; c++) {
        const on = c < 7 && occurs(e, days[c].date);
        if (on && s < 0) s = c;
        if (!on && s >= 0) { segs.push({ s: s, e: c - 1, title: e.title || '일정', team: !!e.team, start: e.start || '', first: days[s].date === e.date || s === 0 }); s = -1; }
      }
    }
    segs.sort(function (a, b) { return a.s - b.s || (b.e - b.s) - (a.e - a.s) || a.start.localeCompare(b.start); });
    const used = [], bars = [], more = [0, 0, 0, 0, 0, 0, 0];
    for (const g of segs) {
      let l = 0; while (l < lanes && used.some(function (u) { return u.l === l && !(u.e < g.s || u.s > g.e); })) l++;
      if (l >= lanes) { for (let c = g.s; c <= g.e; c++) more[c]++; continue; }
      used.push({ l: l, s: g.s, e: g.e }); g.lane = l; bars.push(g);
    }
    weeks.push({ days: days, bars: bars, more: more });
  }
  return weeks;
}
// 오늘부터 며칠 치를 날짜별로: [{ date, label, rows: [{ time, title, task }] }]
function agenda(events, now, span) {
  const W = ['일', '월', '화', '수', '목', '금', '토'], out = [], hm = pad(now.getHours()) + ':' + pad(now.getMinutes());
  for (let i = 0; i < span; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i), date = ymd(d);
    let ev = events.filter(function (e) { return !e.task && occurs(e, date); }).sort(function (a, b) { return (a.start || '').localeCompare(b.start || ''); });
    if (i === 0) ev = ev.filter(function (e) { return !e.start || (e.end && e.endDate === e.date ? e.end : e.start) >= hm || e.start >= hm; });   /* 오늘은 이미 지난 일정을 뺌 */
    const tk = events.filter(function (e) { return e.task && (e.date === date || (i === 0 && e.date < date)); });
    const rows = ev.map(function (e) { return { time: e.start || '종일', title: e.title || '일정', place: e.place || '' }; }).concat(tk.map(function (e) { return { time: e.date < date ? '밀림' : '마감', title: e.title, task: true }; }));
    out.push({ date: date, label: i === 0 ? '오늘' : i === 1 ? '내일' : (d.getMonth() + 1) + '/' + d.getDate() + ' (' + W[d.getDay()] + ')', rows: rows });
  }
  return out;
}
`;

export function script(url, appUrl = 'https://hchishj-alt.github.io/hajin-assistant/') {
  return `// 소머스튜디오 위젯 (Scriptable). 내 일정 주소가 들어 있으니 다른 사람에게 보내지 마세요.
const FEED = ${JSON.stringify(url)};
const APP = ${JSON.stringify(appUrl)};
${core}
async function load() {
  const fm = FileManager.local(), path = fm.joinPath(fm.cacheDirectory(), 'hajin-widget.ics');
  try { const r = new Request(FEED + (FEED.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now()); r.timeoutInterval = 12; const s = await r.loadString(); if (s && s.indexOf('BEGIN:VCALENDAR') >= 0) { fm.writeString(path, s); return { text: s, fresh: true }; } } catch (e) { }
  return { text: fm.fileExists(path) ? fm.readString(path) : '', fresh: false };   /* 인터넷이 안 되면 지난번에 받아 둔 것 */
}
const fam = config.widgetFamily || 'medium';
const data = await load(), now = new Date();
const MODE = modeOf(typeof args !== 'undefined' && args ? args.widgetParameter : '');
const days = pick(agenda(parse(data.text), now, 7), MODE);
const ink = Color.dynamic(new Color('#16161a'), new Color('#f4f4f6')), sub = Color.dynamic(new Color('#6b6b76'), new Color('#a0a0ad')), acc = Color.dynamic(new Color('#5b5bf0'), new Color('#8f8fff')), warn = Color.dynamic(new Color('#d9480f'), new Color('#ff9a62'));
const w = new ListWidget();
const BIG = fam === 'large' || fam === 'extraLarge';
if (MODE === 'month' && BIG) {   /* 앱 캘린더 월 보기를 그림 한 장으로 그려 위젯 배경에 깜 */
  const S = 2, CW = 338 * S, CH = 354 * S, ctx = new DrawContext(); ctx.size = new Size(CW, CH); ctx.opaque = true; ctx.respectScreenScale = false;
  const C = function (h) { return new Color(h); }, box = function (x, y, ww, hh, r, col) { const p = new Path(); p.addRoundedRect(new Rect(x, y, ww, hh), r, r); ctx.addPath(p); ctx.setFillColor(col); ctx.fillPath(); };
  const txt = function (s, x, y, ww, hh, size, col, bold, align) { ctx.setFont(bold ? Font.boldSystemFont(size) : Font.systemFont(size)); ctx.setTextColor(col); if (align === 'c') ctx.setTextAlignedCenter(); else ctx.setTextAlignedLeft(); ctx.drawTextInRect(s, new Rect(x, y, ww, hh)); };
  const fit = function (s, ww, size) { let n = 0, out = ''; for (const ch of String(s)) { n += ch.charCodeAt(0) > 255 ? size : size * 0.58; if (n > ww) return out; out += ch; } return out; };
  box(0, 0, CW, CH, 0, C('#161a22'));
  const PADX = 10 * S, HEAD = 30 * S, WK = 18 * S, top = HEAD + WK, cw = (CW - PADX * 2) / 7;
  txt(now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월', PADX + 2 * S, 7 * S, 200 * S, 20 * S, 15 * S, C('#eef1f6'), true);
  if (!data.fresh) txt(data.text ? '오프라인' : '못 받아 옴', CW - PADX - 80 * S, 9 * S, 80 * S, 16 * S, 10 * S, C('#8a90a0'), false);
  const WD = ['월', '화', '수', '목', '금', '토', '일'];
  for (let c = 0; c < 7; c++) txt(WD[c], PADX + c * cw, HEAD + 2 * S, cw, WK, 10 * S, C(c === 5 ? '#5b8cf5' : c === 6 ? '#e0605a' : '#8a90a0'), true, 'c');
  const probe = monthGrid([], now, 1), rows = probe.length, rh = (CH - top - 6 * S) / rows, DN = 17 * S, LH = 13 * S, lanes = Math.max(1, Math.floor((rh - DN - 4 * S) / LH));
  const weeks = monthGrid(parse(data.text), now, lanes);
  for (let r = 0; r < rows; r++) {
    const y0 = top + r * rh, wkx = weeks[r];
    box(PADX, y0, CW - PADX * 2, 1 * S / 2, 0, C('#262b36'));
    for (let c = 0; c < 7; c++) {
      const d = wkx.days[c], x0 = PADX + c * cw;
      if (d.today) { box(x0 + 2 * S, y0 + 2 * S, 15 * S, 15 * S, 7.5 * S, C('#7fd6f2')); }
      const dc = d.today ? '#10141b' : d.out ? '#4a5060' : c === 5 ? '#5b8cf5' : c === 6 ? '#e0605a' : '#e9ecf2';
      txt(String(d.d), x0 + 2 * S, y0 + 3.5 * S, 15 * S, 13 * S, 10 * S, C(dc), true, 'c');
      if (d.tasks && !d.out) txt('✓' + d.tasks, x0 + 18 * S, y0 + 4 * S, cw - 19 * S, 12 * S, 8.5 * S, C('#8a90a0'), true);
      if (wkx.more[c]) { ctx.setFont(Font.boldSystemFont(8 * S)); ctx.setTextColor(C('#8a90a0')); ctx.setTextAlignedRight(); ctx.drawTextInRect('+' + wkx.more[c], new Rect(x0, y0 + 4 * S, cw - 3 * S, 12 * S)); }
    }
    for (const b of wkx.bars) {
      const x = PADX + b.s * cw + 1.5 * S, ww = (b.e - b.s + 1) * cw - 3 * S, y = y0 + DN + b.lane * LH, out = wkx.days[b.s].out && wkx.days[b.e].out;
      box(x, y, ww, LH - 2 * S, 3 * S, C(b.team ? (out ? '#18262d' : '#1d3842') : (out ? '#1c2028' : '#2a2f3a')));
      box(x, y, 2.5 * S, LH - 2 * S, 1.2 * S, C(b.team ? '#6fd3e8' : '#8a90a0'));
      txt(fit(b.title, ww - 6 * S, 8.5 * S), x + 4.5 * S, y + 0.8 * S, ww - 5 * S, LH - 2 * S, 8.5 * S, C(out ? '#6a7080' : '#e9ecf2'), false);
    }
  }
  w.backgroundImage = ctx.getImage(); w.setPadding(0, 0, 0, 0); w.addSpacer();
  w.url = APP + '#/calendar'; w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (config.runsInWidget) Script.setWidget(w); else await w.presentLarge();
  Script.complete();
} else {
w.backgroundColor = Color.dynamic(new Color('#ffffff'), new Color('#17171c'));
w.url = APP + (MODE === 'todo' ? '#/tasks' : MODE === 'cal' ? '#/calendar' : '#/today');
w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

if (fam.indexOf('accessory') === 0) {   /* 잠금 화면 위젯: 다음 일정 하나 */
  let next = null; for (const d of days) { if (d.rows.length) { next = { d: d, r: d.rows[0] }; break; } }
  const a = w.addText(next ? (next.d.label === '오늘' ? '' : next.d.label + ' ') + next.r.time : MODE === 'todo' ? '할 일 없음' : '일정 없음'); a.font = Font.boldSystemFont(13);
  if (next) { const b = w.addText(next.r.title); b.font = Font.systemFont(12); b.lineLimit = 2; }
} else {
  const small = fam === 'small', budget = small ? 4 : fam === 'large' || fam === 'extraLarge' ? 13 : 5;
  w.setPadding(small ? 12 : 14, small ? 12 : 16, small ? 10 : 12, small ? 12 : 16);
  const W = ['일', '월', '화', '수', '목', '금', '토'];
  const head = w.addStack(); head.layoutHorizontally(); head.centerAlignContent();
  const t1 = head.addText((now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + W[now.getDay()] + '요일'); t1.font = Font.boldSystemFont(small ? 13 : 14); t1.textColor = ink;
  head.addSpacer();
  const n = days[0].rows.length; const t2 = head.addText(small ? String(n) : (MODE === 'todo' ? '할 일 ' : MODE === 'cal' ? '일정 ' : '오늘 ') + n + '개'); t2.font = Font.semiboldSystemFont(12); t2.textColor = acc;
  w.addSpacer(small ? 6 : 8);
  let used = 0, any = false;
  for (const d of days) {
    if (used >= budget) break;
    if (!d.rows.length) { if (d.label === '오늘') { const e = w.addText(MODE === 'todo' ? '오늘 마감인 할 일이 없어요' : '오늘 남은 일정이 없어요'); e.font = Font.systemFont(12); e.textColor = sub; w.addSpacer(4); used++; } continue; }
    if (d.label !== '오늘') { if (used + 2 > budget) break; const h = w.addText(d.label); h.font = Font.semiboldSystemFont(11); h.textColor = sub; w.addSpacer(2); used++; }
    for (const r of d.rows) {
      if (used >= budget) break;
      const row = w.addStack(); row.layoutHorizontally(); row.centerAlignContent(); row.spacing = 8;
      const tm = row.addText(r.time); tm.font = Font.semiboldSystemFont(small ? 12 : 13); tm.textColor = r.task ? warn : acc; tm.lineLimit = 1;
      const tt = row.addText(r.title + (!small && r.place ? ' · ' + r.place : '')); tt.font = Font.systemFont(small ? 12 : 13); tt.textColor = ink; tt.lineLimit = 1;
      row.addSpacer();
      w.addSpacer(small ? 3 : 4); used++; any = true;
    }
  }
  w.addSpacer();
  if (!data.text) { const e = w.addText('일정을 못 받아 왔어요. 인터넷을 확인해 주세요.'); e.font = Font.systemFont(11); e.textColor = warn; }
  else if (!data.fresh) { const e = w.addText('오프라인: 지난번에 받은 일정'); e.font = Font.systemFont(10); e.textColor = sub; }
}
if (config.runsInWidget) Script.setWidget(w); else await w.presentMedium();
Script.complete();
}
`;
}

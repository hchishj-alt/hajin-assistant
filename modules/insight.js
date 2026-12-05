// 인사이트 (관리, PM만): somer-studio.com 방문 통계를 그래프로 (12/06 하진 "관리 카테고리에서 인사이트, 그래프랑 등등으로")
// 기록은 사이트의 track.js가 Supabase site_hit으로 보냄(setup.sql 26번). 누군지 모르는 방문 번호만, IP·이름 없음.
import { h, ic, clear, head, seg, tile } from '../js/ui.js';
import * as db from '../js/db.js';
import * as sync from '../js/sync.js';
import { stats, fmtSec, secName, srcName, devName } from '../js/insight.js';

const NS = 'http://www.w3.org/2000/svg';
const sv = (tag, at = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); kids.forEach(k => k && e.append(k)); return e; };
const md = s => { const [, m, d] = s.split('-'); return `${+m}/${+d}`; };

/* 날마다 방문자 (선 + 점, 마지막 값 표시) */
function lineChart(daily) {
  const W = 640, H = 180, P = { l: 28, r: 10, t: 14, b: 24 }, n = daily.length, max = Math.max(1, ...daily.map(d => d.n));
  const x = i => P.l + (n > 1 ? i * (W - P.l - P.r) / (n - 1) : (W - P.l - P.r) / 2), y = v => H - P.b - v / max * (H - P.t - P.b);
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ins-line', role: 'img', 'aria-label': `날마다 방문자, 가장 많은 날 ${max}명` });
  for (const g of [0, .5, 1]) { const v = Math.round(max * g); s.append(sv('line', { x1: P.l, x2: W - P.r, y1: y(v), y2: y(v), class: 'ins-grid' }), sv('text', { x: P.l - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'ins-ax' }, document.createTextNode(String(v)))); }
  const pts = daily.map((d, i) => `${x(i)},${y(d.n)}`).join(' ');
  s.append(sv('polygon', { points: `${x(0)},${y(0)} ${pts} ${x(n - 1)},${y(0)}`, class: 'ins-area' }), sv('polyline', { points: pts, class: 'ins-pl' }));
  const step = Math.ceil(n / 6);
  daily.forEach((d, i) => {
    if (d.n) s.append(sv('circle', { cx: x(i), cy: y(d.n), r: n > 40 ? 2 : 3, class: 'ins-dot' }, sv('title', {}, document.createTextNode(`${md(d.day)} · ${d.n}명`))));
    if (i % step === 0 || i === n - 1) s.append(sv('text', { x: x(i), y: H - 6, 'text-anchor': 'middle', class: 'ins-ax' }, document.createTextNode(md(d.day))));
  });
  return s;
}
/* 가로 막대 목록 */
function bars(list, unit = '번', empty = '아직 없어요') {
  if (!list.length) return h('div.faint.small.ins-empty', empty);
  const max = list[0][1];
  return h('div.ins-bars', list.map(([k, v]) => h('div.ins-bar', h('div.ins-bk', h('span', k), h('b', `${v}${unit}`)), h('div.ins-bt', h('i', { style: { width: Math.max(3, v / max * 100) + '%' } })))));
}
/* 도넛 (들어온 곳·기기) */
const PAL = ['#3182f6', '#12b886', '#f59f00', '#e64980', '#7950f2', '#15aabf', '#868e96', '#fa5252'];
function donut(list, label) {
  const tot = list.reduce((a, [, v]) => a + v, 0);
  if (!tot) return h('div.faint.small.ins-empty', '아직 없어요');
  const r = 42, c = 2 * Math.PI * r; let off = 0;
  const s = sv('svg', { viewBox: '0 0 120 120', class: 'ins-donut', role: 'img', 'aria-label': label });
  s.append(sv('circle', { cx: 60, cy: 60, r, class: 'ins-dbg' }));
  list.forEach(([k, v], i) => { const len = v / tot * c; s.append(sv('circle', { cx: 60, cy: 60, r, stroke: PAL[i % PAL.length], 'stroke-dasharray': `${len} ${c - len}`, 'stroke-dashoffset': -off, class: 'ins-dseg', transform: 'rotate(-90 60 60)' }, sv('title', {}, document.createTextNode(`${k} ${v}`)))); off += len; });
  return h('div.ins-dn', s, h('div.ins-lg', list.map(([k, v], i) => h('div.ins-li', h('i', { style: { background: PAL[i % PAL.length] } }), h('span', k), h('b', Math.round(v / tot * 100) + '%')))));
}
/* 시간대 (0~23시 세로 막대) */
function hourBars(hours) {
  const max = Math.max(1, ...hours), top = hours.indexOf(Math.max(...hours));
  return h('div', h('div.ins-hours', { role: 'img', 'aria-label': `시간대별 방문, 가장 많은 때 ${top}시` }, hours.map((v, i) => h('div.ins-hc', { title: `${i}시 · ${v}` }, h('i', { style: { height: Math.max(v ? 6 : 2, v / max * 100) + '%' }, class: i === top && v ? 'top' : '' })))),
    h('div.ins-hx', ['0시', '6시', '12시', '18시', '23시'].map(t => h('span', t))));
}
const box = (title, iconName, ...kids) => h('div.card.ins-card', h('div.card-h', h('h3', ic(iconName, 16), title)), ...kids);

export default {
  async render(root) {
    let days = +(await db.kvGet('insight:days', 30)) || 30;
    const body = h('div.ins');
    const top = h('div.row');
    root.append(head('인사이트', 'somer-studio.com', top), body);
    const draw = async () => {
      clear(top); top.append(seg([[7, '7일'], [30, '30일'], [90, '90일']], days, v => { days = v; db.kvSet('insight:days', v); draw(); }));
      clear(body); body.append(h('div.faint.small', h('span.spin'), ' 불러오는 중…'));
      const r = await sync.siteVisits(Math.max(days, 30));
      clear(body);
      if (r.err) {
        body.append(h('div.card.ins-off', h('b', { auth: '로그인한 PM만 볼 수 있어요', setup: '서버 설정 26번을 실행하면 시작돼요', net: '기록을 불러오지 못했어요' }[r.err]),
          h('p.small.faint', r.err === 'setup' ? 'Supabase SQL Editor에서 supabase/setup.sql의 26번을 한 번 실행하면, 그때부터 somer-studio.com 방문이 여기에 쌓여요.' : r.err === 'auth' ? '설정에서 로그인한 뒤 다시 열어 주세요.' : '인터넷을 확인하고 다시 열어 주세요.')));
        return;
      }
      const s = stats(r.rows, days);
      body.append(h('div.tiles.ins-tiles',
        tile('eye', s.today, '오늘 방문자'), tile('trend', s.week, '7일 방문자'), tile('globe', s.month, '30일 방문자'),
        tile('clock', fmtSec(s.avgSec), '평균 머문 시간'), tile('refresh', s.returnRate + '%', '다시 온 사람'), tile('file', s.views, `페이지뷰 (${days}일)`)));
      if (!r.rows.length) body.append(h('div.card.ins-off', h('b', '아직 방문 기록이 없어요'), h('p.small.faint', 'somer-studio.com에 누가 들어왔다 나가면 여기에 쌓여요. 맨 아래 "기록 안 함"을 누른 기기는 안 쌓여요.')));
      body.append(
        box(`날마다 방문자 (${days}일)`, 'trend', lineChart(s.daily)),
        h('div.ins-grid2',
          box('많이 본 구역', 'eye', bars(s.sections)),
          box('많이 누른 버튼', 'check', bars(s.clicks)),
          box('들어온 곳', 'globe', donut(s.sources, '들어온 곳')),
          box('기기', 'phone', donut(s.devices, '기기')),
          box('시간대', 'clock', hourBars(s.hours)),
          box('페이지', 'file', bars(s.pages))),
        box('최근 방문', 'clock', s.recent.length ? h('div.ins-log', s.recent.map(v => h('div.ins-row',
          h('span.ins-t', new Date(v.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
          h('span.ins-p', (v.seen && v.seen.length ? v.seen.map(secName).join(' › ') : v.path) + (v.clicks && v.clicks.length ? ` · ${v.clicks.slice(0, 3).join(', ')}` : '')),
          h('span.ins-m', `${fmtSec(+v.sec || 0)} · ${srcName(v.ref)} · ${devName(v.dev)}${v.first ? ' · 처음' : ''}`)))) : h('div.faint.small.ins-empty', '아직 없어요')));
    };
    await draw();
  }
};

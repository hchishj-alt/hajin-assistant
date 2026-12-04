// SNS 성과: 올린 글마다 올린 날·시각·조회수·반응을 적어 두면, 언제 올린 글과 어떤 형식이 반응이 좋았는지 보여 줘요.
// 숫자는 사람이 적거나 표를 붙여넣어요(인스타·유튜브·틱톡에서 자동으로 가져오기는 아직 없음). 계산은 js/snsstats.js
import { h, ic, clear, toast, seg, modal, form, tile, fmtDate, confirmBox } from '../js/ui.js';
import * as db from '../js/db.js';
import * as S from '../js/snsstats.js';
import { PLATFORMS, editAcct } from './feed.js';

let cur = '';
const NUMS = [['views', '조회수'], ['likes', '좋아요'], ['comments', '댓글'], ['saves', '저장'], ['shares', '공유']];
export const short = x => (x == null ? '-' : x >= 10000 ? (x / 10000).toFixed(x >= 100000 ? 0 : 1).replace(/\.0$/, '') + '만' : Number(x).toLocaleString('ko-KR'));
const iga = w => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이' : '가'; };   /* 받침에 맞춰 이/가 */
const nameOf = p => (p.title || String(p.caption || '').split('\n')[0] || '').trim() || '제목 없는 글';
const FIELDS = [
  { k: 'title', label: '어떤 글인지', full: true, req: false, placeholder: '예: 가을 메이크업 릴스' },
  { k: 'date', label: '올린 날', type: 'date', req: true },
  { k: 'at', label: '올린 시각', type: 'time' },
  { k: 'format', label: '형식', type: 'select', options: [['', '고르기'], ...S.FORMATS.map(x => [x, x])] },
  ...NUMS.map(([k, label]) => ({ k, label, type: 'number', inputmode: 'numeric', placeholder: '0' })),
];
/* 폼에서 읽은 값을 저장할 모양으로: 숫자 칸은 숫자로, 비운 칸은 지움 */
export function clean(v) {
  const o = { title: String(v.title || '').trim(), date: v.date || '', at: v.at || '', format: v.format || '' };
  for (const [k] of NUMS) { const x = S.num(v[k]); o[k] = x == null ? null : x; }
  return o;
}

export async function statsView(redraw) {
  const wrap = h('div.sst');
  const accts = (await db.list('accts')).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  if (!accts.find(a => a.id === cur)) cur = accts[0]?.id || '';
  const acct = accts.find(a => a.id === cur);
  if (!acct) {
    wrap.append(h('div.card', h('div.empty', ic('trend', 28), h('p', '성과를 볼 계정을 먼저 하나 추가해요.'), h('button.btn.pri', { style: { marginTop: '10px' }, onclick: () => editAcct({}, redraw) }, ic('plus', 14), '계정 추가'))));
    return wrap;
  }
  wrap.append(h('div.fd-accts', accts.map(a => h('button.chip' + (a.id === cur ? '.acc' : ''), { onclick: () => { cur = a.id; redraw(); } }, a.name, h('span.faint.tiny', PLATFORMS[a.platform]?.name)))));
  const all = (await db.list('posts')).filter(p => p.acct === acct.id);
  const posts = S.measured(all); const o = S.overall(all); const metric = o.metric; const mName = metric === 'views' ? '조회수' : '반응';
  const waiting = all.filter(p => p.status === '게시' && !posts.includes(p));   /* 올렸는데 숫자를 아직 안 적은 글 */

  wrap.append(h('div.row', { style: { margin: '10px 0', flexWrap: 'wrap', gap: '8px' } },
    h('button.btn.pri', { onclick: () => edit({}) }, ic('plus', 14), '올린 글 숫자 적기'),
    h('button.btn', { onclick: () => paste() }, ic('copy', 14), '표 붙여넣기')));

  if (!posts.length) {
    wrap.append(h('div.card', h('div.empty', ic('trend', 28),
      h('p', '올린 글의 날짜·시각·조회수·반응을 적으면, 언제 올린 글이 반응이 좋았는지 여기서 계산해 드려요.'),
      h('p.faint.small', '인스타그램 인사이트나 유튜브 스튜디오에 나오는 숫자를 그대로 옮겨 적으면 돼요. 여러 개는 표를 복사해 한 번에 넣을 수 있어요.'))));
  } else {
    wrap.append(h('div.tiles', { style: { marginBottom: '12px' } },
      tile('film', posts.length, '숫자 적은 글'), tile('eye', short(o.views), '평균 조회수'), tile('thumb', short(o.react), '평균 반응'),
      tile('trend', o.rate == null ? '-' : (o.rate * 100).toFixed(1) + '%', '조회 대비 반응')));
    if (!o.enough) wrap.append(h('p.faint.small', { style: { margin: '0 0 10px' } }, `아직 글이 ${posts.length}개라 참고만 하세요. ${S.ENOUGH}개쯤 모이면 믿을 만해져요.`));

    const day = S.byDay(all), slot = S.bySlot(all), fmt = S.byFormat(all), mon = S.byMonth(all);
    const bd = S.best(day, metric), bs = S.best(slot, metric), bf = S.best(fmt, metric), tr = S.trend(all, metric);
    const say = [];
    if (bd) say.push(`${bd.key}요일에 올린 글이 가장 좋았어요 (평균 ${mName} ${short(S.valueOf(bd, metric))}, 글 ${bd.n}개).`);
    if (bs) say.push(`시간대는 ${bs.key}${iga(bs.key)} 가장 좋았어요 (평균 ${short(S.valueOf(bs, metric))}, 글 ${bs.n}개).`);
    if (bf) say.push(`형식은 ${bf.key}${iga(bf.key)} 가장 좋았어요 (평균 ${short(S.valueOf(bf, metric))}, 글 ${bf.n}개).`);
    if (tr) say.push(tr.dir === 'flat' ? `지난달과 비슷해요 (${tr.pct >= 0 ? '+' : ''}${tr.pct}%).` : `지난달보다 평균 ${mName}${iga(mName)} ${Math.abs(tr.pct)}% ${tr.dir === 'up' ? '올랐어요' : '내렸어요'}.`);
    wrap.append(h('div.card', { style: { marginBottom: '12px' } }, h('h3', '한눈에'),
      say.length ? h('ul.sst-say', say.map(s => h('li', s))) : h('p.faint.small', '아직 견줄 만큼 글이 모이지 않았어요. 같은 요일이나 같은 형식의 글이 2개 이상 있어야 서로 견줘요.')));

    const chart = (title, groups, bestKey, note) => {
      const max = Math.max(1, ...groups.map(g => S.valueOf(g, metric)));
      return h('div.card', h('h3', title), note ? h('p.faint.tiny', { style: { margin: '-2px 0 8px' } }, note) : null,
        groups.length ? h('div.sst-rows', groups.map(g => h('div.sst-row' + (g.key === bestKey ? '.best' : ''),
          h('span.sst-k', g.key), h('div.bar', h('i', { style: { width: Math.max(2, Math.round(S.valueOf(g, metric) / max * 100)) + '%' } })),
          h('span.sst-v', metric === 'views' && g.views == null ? '-' : short(S.valueOf(g, metric))), h('span.sst-n.faint.tiny', `${g.n}개`)))) : h('p.faint.small', '아직 없어요'));
    };
    wrap.append(h('div.grid.gauto', { style: { marginBottom: '12px' } },
      chart('요일별 평균 ' + mName, day, bd?.key),
      chart('시간대별 평균 ' + mName, slot, bs?.key, slot.length ? '' : '올린 시각을 적은 글이 있어야 보여요'),
      chart('형식별 평균 ' + mName, fmt, bf?.key, fmt.length ? '' : '형식을 고른 글이 있어야 보여요'),
      chart('달마다 평균 ' + mName, mon.map(g => ({ ...g, key: +g.key.slice(5) + '월' })), '')));
  }

  if (waiting.length) wrap.append(h('div.card', { style: { marginBottom: '12px' } }, h('h3', '숫자를 아직 안 적은 글', h('span.faint.tiny', { style: { marginLeft: '6px' } }, waiting.length + '개')),
    h('div.sst-list', waiting.slice(0, 20).map(p => h('button.sst-item', { onclick: () => edit(p) }, h('span.sst-t', nameOf(p)), h('span.faint.tiny', p.date ? fmtDate(p.date) : '날짜 없음'), ic('edit', 14))))));

  if (posts.length) wrap.append(h('div.card', h('h3', '올린 글'),
    h('div.sst-list', posts.slice().sort((a, b) => (b.date + (b.at || '')).localeCompare(a.date + (a.at || ''))).map(p => h('button.sst-item', { onclick: () => edit(p) },
      h('span.sst-t', nameOf(p)),
      h('span.faint.tiny', [fmtDate(p.date) + (p.at ? ' ' + p.at : ''), p.format, S.num(p.views) != null ? '조회 ' + short(S.num(p.views)) : '', '반응 ' + short(S.react(p))].filter(Boolean).join(' · ')), ic('edit', 14))))));

  wrap.append(h('p.faint.tiny', { style: { marginTop: '12px' } }, '숫자는 직접 적거나 표로 붙여넣어요. 인스타그램·유튜브·틱톡 계정에서 자동으로 가져오는 것은 아직 안 돼요.'));
  return wrap;

  function edit(p) {
    modal(p.id ? '올린 글 숫자' : '올린 글 숫자 적기', close => {
      const f = form(FIELDS, { ...p, title: p.id ? nameOf(p) === '제목 없는 글' ? '' : (p.title || nameOf(p)) : '' }, async v => {
        const c = clean(v); if (!NUMS.some(([k]) => c[k] != null)) return toast('조회수나 좋아요 같은 숫자를 하나는 적어 주세요');
        await db.put('posts', { ...p, ...c, acct: acct.id, status: '게시', ...(p.id ? {} : { statOnly: true, imgs: [] }) }); close(); redraw();
      });
      if (p.id) f.querySelector('.modal-f')?.prepend(h('button.btn.danger', { type: 'button', 'aria-label': '지우기', onclick: async () => {
        if (p.statOnly) { if (!await confirmBox('이 글의 기록을 지울까요?', '지우기')) return; await db.remove(p.id); }
        else { if (!await confirmBox('적어 둔 숫자만 지울까요? 피드에 놓은 글은 그대로 있어요.', '숫자 지우기')) return; await db.put('posts', { ...p, views: null, likes: null, comments: null, saves: null, shares: null }); }
        close(); redraw();
      } }, ic('trash', 14)));
      return f;
    });
  }
  function paste() {
    modal('표 붙여넣기', close => {
      const ta = h('textarea.in', { rows: 8, 'aria-label': '붙여넣을 표', placeholder: '날짜\t시각\t형식\t조회수\t좋아요\t댓글\t저장\t공유\t제목\n2026-11-07\t19:00\t릴스\t1.2만\t300\t20\t80\t5\t가을 메이크업' });
      const out = h('p.faint.small'); let rows = [];
      const read = () => { const r = S.parseTable(ta.value); rows = r.rows; out.textContent = !ta.value.trim() ? '' : `읽은 글 ${rows.length}개${r.skipped ? ` · 날짜나 숫자가 없어 건너뛴 줄 ${r.skipped}개` : ''}`; };
      ta.addEventListener('input', read);
      return h('div.stack', h('p.muted.small', '엑셀이나 구글 시트에서 줄을 복사해 붙여넣어요. 첫 줄에 칸 이름(날짜, 시각, 형식, 조회수, 좋아요, 댓글, 저장, 공유, 제목)을 적으면 순서가 달라도 알아서 읽어요.'), ta, out,
        h('div.modal-f', h('button.btn.pri', { onclick: async e => {
          read(); if (!rows.length) return toast('읽을 수 있는 줄이 없어요. 날짜와 숫자가 있는지 봐 주세요'); e.currentTarget.disabled = true;
          const have = new Set(all.map(p => [p.date, p.at || '', nameOf(p)].join('|'))); let added = 0;
          for (const r of rows) { const key = [r.date, r.at || '', r.title || '제목 없는 글'].join('|'); if (have.has(key)) continue; have.add(key); await db.put('posts', { ...r, acct: acct.id, status: '게시', statOnly: true, imgs: [] }); added++; }
          toast(added ? `글 ${added}개를 넣었어요` : '이미 들어 있는 글이에요'); close(); redraw();
        } }, '넣기')));
    }, { wide: true });
  }
}

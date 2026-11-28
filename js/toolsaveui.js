// 지원사업 › 툴 비용: 우리가 내는 툴을 적어 두고, 비용을 줄이는 길을 부담이 가벼운 순으로 봄 (규칙·목록은 toolsave.js)
import * as db from './db.js';
import { h, ic, clear, toast, modal, form, confirmBox } from './ui.js';
import * as TS from './toolsave.js';

let only = 'all', live = null;   // live: 지금 화면에 붙어 있는 칸을 다시 그리는 함수 (화면이 새로 그려진 뒤의 되돌리기가 옛 칸을 건드리지 않게)
const wonText = n => (Number(n) || 0).toLocaleString() + '원';
const md = s => (s ? `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` : '');

export async function draw(body) {
  const subs = (await db.list('toolsubs')).sort((a, b) => (Number(b.cost) || 0) - (Number(a.cost) || 0));
  const hide = await db.kvGet('toolsave:hide', []), today = db.dayOf(new Date());
  const A = await import('./admin.js'), me = await A.who();
  const box = h('div.ts'); body.append(box);
  live = async () => { const now = await db.kvGet('toolsave:hide', []); hide.length = 0; hide.push(...now); paint(); };
  paint();

  function paint() {
    clear(box);
    const total = TS.monthly(subs), list = TS.rank(TS.CATALOG, subs, { today, hide, only }), can = TS.canSave(subs, TS.CATALOG, { today, hide });
    // 우리가 내는 툴
    box.append(h('div.card', h('div.card-h', h('h3', ic('wallet'), '우리가 내는 툴'), h('button.btn.sm.pri', { onclick: () => edit() }, ic('plus', 14), '툴 적기')),
      subs.length ? h('div.ts-sum', h('b', '한 달 ' + wonText(total)), can ? h('span.faint.small', `이 가운데 ${wonText(can)}쯤 줄일 길이 있어요`) : null) : null,
      subs.length ? h('div.list', subs.map(s => h('button.li.click.ts-sub', { type: 'button', onclick: () => edit(s) }, h('div.grow', h('div.t', s.name), h('div.faint.tiny', [s.who && s.who + ' 결제', s.note].filter(Boolean).join(' · ') || '눌러서 고치기')), h('span.ts-won', s.cost ? '월 ' + wonText(s.cost) : '금액 없음'))))
        : h('div.empty', '지금 돈 내고 쓰는 툴을 적어 두면, 그 툴 비용을 줄이는 길부터 보여 드려요. 소머AI에게 “피그마 월 2만2천원 내고 있어”처럼 말해도 적혀요.')));
    // 고르기
    const n = k => TS.rank(TS.CATALOG, subs, { today, hide, only: k }).length;
    box.append(h('div.ts-pick', { role: 'group', 'aria-label': '보기' }, [['all', '전체'], ['light', '가볍게'], ['mine', '우리 툴']].map(([k, l]) => h('button.chip' + (only === k ? '.acc' : ''), { type: 'button', 'aria-pressed': only === k ? 'true' : 'false', onclick: () => { only = k; paint(); } }, `${l} ${n(k)}`))));
    if (!list.length) box.append(h('div.card', h('div.empty', only === 'mine' ? (subs.length ? '적어 둔 툴에 맞는 것이 아직 없어요.' : '툴을 먼저 적어 주세요.') : '보여 줄 것이 없어요.')));
    for (const x of list) box.append(card(x));
    box.append(h('div.card.ts-none', h('div.card-h', h('h3', ic('book'), '학생 할인이 없는 것')), h('div.list', TS.NONE.map(([name, text]) => h('div.li', h('div.grow', h('div.t.small', name), h('div.faint.small', text))))),
      h('p.faint.tiny', '이 칸은 공식 안내가 아니라 다른 글에서 본 것이라 확인이 필요해요.')));
    box.append(h('p.faint.small.ts-foot', `위 목록은 ${md(TS.CHECKED)}에 공식 페이지와 안내 글을 읽고 적었어요. 가격과 조건은 바뀔 수 있으니 신청하기 전에 공식 페이지를 한 번 더 봐 주세요.`,
      hide.length ? h('button.btn.sm.ghost', { type: 'button', style: { marginLeft: '8px' }, onclick: async () => { await db.kvSet('toolsave:hide', []); await live(); } }, `숨긴 ${hide.length}개 다시 보기`) : null));
  }

  function card(x) {
    const it = x.it, paid = TS.monthly(x.mine);
    return h('div.card.ts-card' + (x.ended ? '.ended' : ''), { 'data-id': it.id },
      h('div.ts-top', h('span.chip.' + x.effort.chip, x.effort.label), h('span.chip', TS.KIND[it.kind] || '기타'), it.biz ? h('span.chip', '사업자 필요') : null, it.region ? h('span.chip', it.region) : null,
        x.ended ? h('span.chip', '끝남') : x.dday != null ? h('span.chip' + (x.dday <= 14 ? '.warn' : ''), x.dday === 0 ? '오늘까지' : `D-${x.dday}`) : null),
      h('h3.ts-t', it.title),
      h('p.ts-save', it.save),
      x.mine.length ? h('p.ts-mine', ic('wallet', 14), ` 우리가 내는 ${x.mine.map(s => s.name).join(', ')}${paid ? ' (월 ' + wonText(paid) + ')' : ''}에 해당해요${x.save ? '. 한 달 ' + wonText(x.save) + '쯤 줄어요' : ''}`) : null,
      h('dl.ts-dl', h('dt', '부담'), h('dd', it.why), h('dt', '누가'), h('dd', it.who), h('dt', '어떻게'), h('dd', it.how), it.deadline ? h('dt', '기한') : null, it.deadline ? h('dd', md(it.deadline) + '까지') : null),
      it.unsure || !it.checked ? h('p.ts-unsure', h('b', '확인 필요 '), it.unsure || '공식 페이지로 확인하지 못했어요.') : null,
      h('div.ts-foot2', h('a.btn.sm.pri', { href: it.url, target: '_blank', rel: 'noopener' }, ic('link', 14), '공식 페이지'),
        me.guest ? null : h('button.btn.sm', { type: 'button', onclick: () => toTask(it) }, ic('check2', 14), '할 일로'),
        h('button.btn.sm.ghost', { type: 'button', onclick: async () => { await setHide(it.id, true); toast('목록에서 숨겼어요', { label: '되돌리기', fn: () => setHide(it.id, false) }); } }, '관심 없음'),
        h('span.faint.tiny.ts-chk', it.checked ? `${md(it.checked)} 확인` : '확인 전')));
  }

  async function setHide(id, on) {
    const now = (await db.kvGet('toolsave:hide', [])).filter(x => x !== id); if (on) now.push(id);
    await db.kvSet('toolsave:hide', now); if (live) await live();
  }

  async function toTask(it) {
    const title = `${it.title} 신청하기`;
    if ((await db.list('tasks')).some(t => t.title === title && !t.done)) { toast('이미 할 일에 있어요'); return; }
    try { await db.put('tasks', { title, due: it.deadline || '', memo: `${it.how}\n${it.url}`, done: false }); toast('할 일에 담았어요'); } catch (e) { toast(e.message || '담지 못했어요'); }
  }

  function edit(s = {}) {
    modal(s.id ? '툴 고치기' : '툴 적기', close => {
      const f = form([{ k: 'name', label: '툴 이름', placeholder: '예: Figma, 어도비, Claude' }, { k: 'costText', label: '한 달에 내는 돈 (원)', placeholder: '예: 22000 또는 2만2천', inputmode: 'text' }, { k: 'who', label: '누가 내요', placeholder: '예: 하진' }, { k: 'note', label: '메모', full: true }],
        { ...s, costText: s.cost ? String(s.cost) : '' }, async v => {
          const cost = v.costText ? TS.won(v.costText) : 0; if (v.costText && !cost) { toast('금액은 숫자로 적어 주세요 (예: 22000)'); return; }
          const { costText, ...rest } = v;
          try { const saved = await db.put('toolsubs', { ...s, ...rest, cost, team: s.id ? s.team : ((await db.get('team-main')) && !me.guest ? 'team-main' : '') });
            const i = subs.findIndex(x => x.id === saved.id); if (i >= 0) subs[i] = saved; else subs.push(saved); subs.sort((a, b) => (Number(b.cost) || 0) - (Number(a.cost) || 0)); } catch (e) { toast(e.message || '저장하지 못했어요'); return; }
          close(); paint();
        });
      if (s.id) f.querySelector('.modal-f').prepend(h('button.btn.ghost.danger', { type: 'button', onclick: async () => { if (!(await confirmBox(`“${s.name}”을 목록에서 지울까요?`, '지우기'))) return; try { await db.remove(s.id); } catch (e) { toast(e.message); return; } subs.splice(subs.findIndex(x => x.id === s.id), 1); close(); paint(); } }, '지우기'));
      return f;
    });
  }
}

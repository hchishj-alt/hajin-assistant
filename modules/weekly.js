// 주간 업데이트 (관리자만): 한 주 동안 팀이 쓴 모습, 불편 접수, 소머AI가 스스로 찾은 것을 묶어 다음에 고칠 것 순서를 보여 줌
import { h, ic, clear, toast, head, seg } from '../js/ui.js';
import * as db from '../js/db.js';
import * as W from '../js/weekly.js';
import * as C from '../js/codex.js';
import { isAdmin } from '../js/admin.js';

let kind = 'week', back = 0;   /* back: 몇 주(분기) 전을 보는지 */
export default {
  async render(root, params = [], opt = {}) {
    const body = h('div');
    if (!(await isAdmin())) { root.append(head('주간 업데이트', '관리자만 볼 수 있어요.')); return; }
    if (opt.embedded) root.append(h('p.faint.small', { style: { margin: '0 2px 12px' } }, '팀이 쓴 모습과 불편 접수를 묶어, 다음에 고칠 것을 순서대로 정리해요. 매주 토요일 아침 9시에 알려 드려요.'), body);
    else root.append(head('주간 업데이트', '팀이 쓴 모습과 불편 접수를 묶어, 다음에 고칠 것을 순서대로 정리해요. 매주 토요일 아침 9시에 알려 드려요.'), body);
    await (await import('../js/uselog.js')).flush().catch(() => { });
    await draw();
    async function draw() {
      const at = new Date(); if (kind === 'week') at.setDate(at.getDate() - back * 7); else at.setMonth(at.getMonth() - back * 3);
      const r = await W.load(kind, at); clear(body);
      const sent = new Set((await db.list('devreqs')).map(x => x.wkey).filter(Boolean));
      const send = async t => { const req = await C.build(t.text); const saved = await C.save(t.text, req); await db.patch(saved.id, { wkey: `${r.from}|${t.key}`, title: t.title }); try { await navigator.clipboard.writeText(req.body); toast('개발 요청으로 넣고 복사했어요'); } catch { toast('개발 요청으로 넣었어요'); } draw(); };
      body.append(
        h('div.row.between.wk-top', seg([['week', '주간'], ['quarter', '분기']], kind, v => { kind = v; back = 0; draw(); }),
          h('div.row.cal-nav', h('button.btn.icon.ghost', { type: 'button', 'aria-label': '이전', onclick: () => { back++; draw(); } }, ic('left')), h('b.wk-label', r.label + (back ? '' : kind === 'week' ? ' (이번 주)' : ' (이번 분기)')), h('button.btn.icon.ghost', { type: 'button', 'aria-label': '다음', disabled: !back, onclick: () => { if (back) { back--; draw(); } } }, ic('right')))),
        h('div.card.wk-head', h('h2', r.head),
          h('div.wk-tiles',
            tile(r.gripes.told, '팀이 말한 불편'), tile(r.gripes.self, '스스로 찾은 것'), tile(r.gripes.open, '아직 열린 접수', r.gripes.open ? 'warn' : ''), tile(r.gripes.fixed, '반영한 것', r.gripes.fixed ? 'ok' : ''), tile(r.ai.rate == null ? '없음' : r.ai.rate + '%', '한 번에 알아들은 말', r.ai.rate != null && r.ai.rate < 80 ? 'warn' : '')),
          h('div.row', { style: { gap: '8px', flexWrap: 'wrap', marginTop: '12px' } },
            h('button.btn.pri', { type: 'button', onclick: async () => { const tx = W.asText(r); try { await navigator.clipboard.writeText(tx); toast('정리한 글을 복사했어요. 개발 요청에 붙여 넣으세요'); } catch { toast('복사하지 못했어요'); } } }, ic('copy', 14), '이 정리 모아 복사'),
            h('a.btn', { href: '#/dev' }, ic('flag', 14), '불편 접수 보기'))),
        h('div.card', h('div.card-h', h('h3', ic('zap', 15), ' 고칠 것 순서'), h('span.chip', r.todo.length)),
          r.todo.length ? h('div.list', r.todo.map((t, i) => { const done = sent.has(`${r.from}|${t.key}`);
            return h('div.li.wk-li', h('span.wk-n', String(i + 1)), h('div.grow', h('div.t.small', t.title), h('div.faint.tiny', t.why)),
              done ? h('span.chip', ic('check', 12), '보냄') : h('button.btn.sm', { type: 'button', onclick: () => send(t) }, '개발 요청으로 보내기')); }))
            : h('div.empty', '이번에는 고칠 것으로 잡힌 게 없어요.')),
        h('div.card', h('div.card-h', h('h3', ic('sparkles', 15), ' 소머AI 알아듣기')),
          h('div.wk-tiles', tile(r.ai.say, '한 말'), tile(r.ai.made, '만든 항목'), tile(r.ai.ok, '확정'), tile(r.ai.no, '버림'), tile(r.ai.miss, '못 알아들음', r.ai.miss ? 'warn' : ''), tile(r.ai.fix, '고쳐 말함', r.ai.fix ? 'warn' : ''), tile(r.ai.kf, '종류 바꿈', r.ai.kf ? 'warn' : ''))),
        h('div.card', h('div.card-h', h('h3', ic('users', 15), ' 팀이 쓴 모습')),
          r.members.length ? h('div.list', r.members.map(m => h('div.li', h('div.grow', h('div.t.small', m.name), h('div.faint.tiny', [`말 ${m.say}번`, `만든 것 ${m.made}개`, m.dev.join('·'), m.when && '주로 ' + m.when].filter(Boolean).join(' · ')), m.top.length ? h('div.chips', { style: { marginTop: '6px' } }, m.top.map(t => h('span.chip', t))) : null))))
            : h('div.empty', '아직 모인 게 없어요. 새 판을 받은 기기부터 쌓여요.'),
          r.top.length ? h('p.small', { style: { margin: '12px 0 0' } }, h('b', '많이 연 화면 '), r.top.map(t => `${t.title} ${t.n}번`).join(', ')) : null),
        h('div.card', h('div.card-h', h('h3', ic('x', 15), ' 숨기거나 뺄 후보'), h('span.chip', r.hide.length)),
          r.hide.length ? h('div.chips', r.hide.map(x => h('span.chip', x.title))) : h('div.empty', r.weeksSeen < 3 ? `쓰는 모습을 모은 지 ${r.weeksSeen}주째예요. 3주가 쌓이면 아무도 안 여는 화면을 알려 드려요.` : '아무도 안 여는 화면은 없어요.'),
          r.hide.length ? h('p.faint.tiny', { style: { marginTop: '8px' } }, '3주 넘게 아무도 열지 않은 화면이에요. 꾸미기에서 메뉴를 숨기거나, 개발 요청으로 빼 달라고 할 수 있어요.') : null),
        h('details.card.dev-lim', h('summary', h('b', '무엇을 모으나요')),
          h('p.small', { style: { margin: '10px 0 0', lineHeight: 1.7 } }, '화면을 몇 번 열었는지, 소머AI에게 몇 번 말했고 한 번에 알아들었는지 같은 횟수만 모아요. 팀원이 적은 일정·메모 내용은 여기 오지 않아요. 예외는 두 가지예요. 불편 접수는 한 말과 그때의 답이 같이 오고, 소머AI가 스스로 찾은 것(못 알아들은 말, 만들자마자 버려진 것)은 그 말이 같이 와요. 병원·가족·돈처럼 개인 내용으로 보이는 말은 가려서 와요.')));
    }
    function tile(v, label, tone = '') { return h('div.wk-tile' + (tone ? '.' + tone : ''), h('b', String(v)), h('span', label)); }
  },
};

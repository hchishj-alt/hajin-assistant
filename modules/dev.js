// 앱 개선 요청: 불편 접수 → 수락 → 한 요청서로 합쳐 복사 → 고친 뒤 버전 적고 수정 완료 → 버전별 기록
// 관리자가 아닌 사람은 접수만 하고 자기 접수가 어디까지 왔는지 봄
import { h, ic, clear, toast, head, fmtDate, confirmBox, seg } from '../js/ui.js';
import { go } from '../js/app.js';
import * as db from '../js/db.js';
import * as C from '../js/codex.js';
import * as G from '../js/gripe.js';
import * as A from '../js/admin.js';
import { VERSION } from '../js/version.js';

const copy = async (text, el, ok) => { try { await navigator.clipboard.writeText(text); toast(ok); return true; } catch { if (el) { el.focus(); el.select(); } toast('글을 골라 뒀어요. 복사해 주세요'); return false; } };
const meta = (g, admin) => [admin ? g.by : '', fmtDate(g.createdAt, { time: true }), g.route, g.dev, g.ver ? 'v' + g.ver : '', G.KIND[g.kind] || ''].filter(Boolean).join(' · ');
const ctxOf = g => { const c = [g.said && ['그 전에 한 말', g.said], g.bot && [`소머AI 답${g.ai ? ' (AI)' : ''}`, g.bot], g.made && g.made.length && ['만들어진 것', g.made.join(' / ')], g.fixNote && ['반영', g.fixNote]].filter(Boolean); return c.length ? h('details.gr-ctx', h('summary', '앞뒤 보기'), c.map(([k, v]) => h('p', h('b', k), v))) : null; };
const stChip = g => h('span.dev-st' + (g.status === '반영됨' ? '.done' : g.status === '확인' || g.status === '수정 중' ? '.on' : ''), g.status === '반영됨' && G.verOf(g) ? 'v' + G.verOf(g) : G.label(g.status));

export default {
  async render(root, params = []) {
    const me = await A.who(); const gbox = h('div'); let gAll = false;
    if (me.admin) {   /* 12/05 하진: 주간 업데이트 + 앱 개선 요청 = 앱 관리 */
      const tab = params[0] === 'week' ? 'week' : 'req';
      root.append(head('앱 관리', null, h('a.btn.sm.ghost.fold', { href: '#/admin' }, ic('users', 14), '멤버·기록 관리')), h('div.dev-tabs', seg([['req', '개선 요청'], ['week', '주간 업데이트']], tab, v => go(v === 'week' ? 'dev/week' : 'dev'))));
      { const ap = await (await import('../js/joinui.js')).applicantsCard().catch(() => null); if (ap) root.append(ap); }   /* 입사 신청이 있으면 맨 위 (12/05 하진: PM이 최종 승인) */
      if (tab === 'req') { const sc = await (await import('../js/stt.js')).adminCard().catch(() => null); if (sc) root.append(sc); const ac = await (await import('../js/somerapi.js')).adminCard().catch(() => null); if (ac) root.append(ac); }   /* 12/06 하진: Deepgram 먼저, 끝나면 무료로 → 어느 길을 쓰는지·남은 크레딧 */
      if (tab === 'week') { const W = (await import('./weekly.js')).default; await W.render(root, [], { embedded: true }); return; }
      root.append(h('p.faint.small', { style: { margin: '0 2px 12px' } }, '들어온 불편을 수락하면 한 요청서로 모여요. 고친 뒤 버전을 적고 수정 완료를 누르면 버전별로 남아요.'));
    } else root.append(head('앱 개선 요청', '쓰다 불편한 건 여기나 소머AI에 그냥 말해 주세요. 접수되고, 고쳐지면 알려 드려요.'));
    const gin = h('input.in', { placeholder: '예: 폰에서 캘린더 글씨가 너무 작아요', 'aria-label': '불편한 점 적기' });
    const gsend = async () => { const t = gin.value.trim(); if (!t) return toast('불편한 점을 적어 주세요'); await G.file({ text: t, kind: 'write', route: '앱 개선 요청' }); gin.value = ''; toast(me.admin ? '접수했어요' : '접수했어요. 고쳐지면 알려 드릴게요'); drawGripes(); };
    gin.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); gsend(); } });
    const inRow = h('div.row.gr-in', gin, h('button.btn', { type: 'button', onclick: gsend }, '접수'));

    /* 관리자가 아닌 사람: 내가 접수한 것과 지금 어디까지 왔는지 */
    async function drawMine() {
      const xs = (await G.all()).filter(g => g.kind !== 'self' && (g.by === me.name || (me.was || []).includes(g.by)));
      const open = xs.filter(G.isOpen); const shown = gAll ? xs : open;
      const row = g => h('div.li.gr-li', stChip(g), h('div.grow', h('div.t.small', g.text), (g.more || []).map(m => h('div.small.gr-more', m)), h('div.faint.tiny', meta(g, false)), ctxOf(g)),
        g.status === '반영됨' ? h('button.btn.sm.ghost', { type: 'button', title: '다시 접수돼요', onclick: async () => { await G.stillBroken(g.id); toast('다시 접수했어요'); drawGripes(); } }, '아직 안 돼요') : null,
        g.status === '접수' ? h('button.btn.sm.ghost.icon', { type: 'button', 'aria-label': '접수 지우기', onclick: async () => { if (await confirmBox('이 접수를 지울까요?', '지우기')) { await db.remove(g.id); drawGripes(); } } }, ic('trash', 14)) : null);
      clear(gbox);
      gbox.append(h('div.card', h('div.card-h', h('h3', ic('flag', 15), ' 내가 접수한 불편'), h('span.chip' + (open.length ? '.acc' : ''), `열린 것 ${open.length}`)), inRow,
        h('p.faint.tiny', { style: { margin: '8px 0 0' } }, '소머AI에게 “왜 이래”, “이상하게 알아듣네”처럼 말해도 접수돼요. 수락되면 “수락함”, 고쳐지면 고친 버전이 붙어요.'),
        shown.length ? h('div.list', { style: { marginTop: '10px' } }, shown.slice(0, 60).map(row)) : h('div.empty', gAll ? '접수된 게 없어요' : '열려 있는 접수가 없어요'),
        xs.length > open.length || gAll ? h('div.row', { style: { marginTop: '10px' } }, h('button.btn.sm.ghost', { type: 'button', onclick: () => { gAll = !gAll; drawGripes(); } }, gAll ? '열린 것만 보기' : `끝난 것도 보기 (${xs.length - open.length})`)) : null));
    }

    /* 관리자: ① 새로 들어온 것 ② 이번에 고칠 것(요청서) ③ 버전별 기록 */
    async function drawAdmin() {
      const every = await G.all(); const xs = every.filter(g => g.kind !== 'self'); const selfs = every.filter(g => g.kind === 'self' && G.isOpen(g));
      const fresh = xs.filter(g => g.status === '접수' || !g.status); const pick = G.picked(xs); const vers = G.byVersion(xs); const nope = xs.filter(g => g.status === '접수 취소');
      const reqs = await db.list('devreqs'); const batch = reqs.filter(r => r.kind === 'batch' && r.status !== '반영됨').sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0] || null;
      clear(gbox);

      /* ① 새로 들어온 것 */
      const freshRow = g => h('div.li.gr-li', h('div.grow', h('div.t.small', g.text), (g.more || []).map(m => h('div.small.gr-more', m)), h('div.faint.tiny', meta(g, true)), ctxOf(g),
        h('div.row.gr-act',
          h('button.btn.sm.gr-ok', { type: 'button', onclick: async () => { await G.accept([g.id]); toast('수락했어요. 이번에 고칠 것에 넣었어요'); drawGripes(); } }, ic('check', 14), '수락'),
          h('button.btn.sm.ghost', { type: 'button', onclick: async () => { await G.reject(g.id); toast('불편 아님으로 넘겼어요'); drawGripes(); } }, '불편 아님'),
          h('button.btn.sm.ghost.icon', { type: 'button', 'aria-label': '접수 지우기', onclick: async () => { if (await confirmBox('이 접수를 지울까요?', '지우기')) { await db.remove(g.id); drawGripes(); } } }, ic('trash', 14)))));
      gbox.append(h('div.card.gr-card', h('div.card-h', h('h3', h('span.gr-n', '1'), ' 새로 들어온 불편'), h('span.chip' + (fresh.length ? '.acc' : ''), `${fresh.length}건`)),
        inRow,
        h('p.faint.tiny', { style: { margin: '8px 0 0' } }, '소머AI에게 한 불평, 아쉬워요, 같은 걸 거듭 고쳐 말한 것이 자동으로 들어와요. 고칠 것이면 수락을 눌러요.'),
        fresh.length ? h('div.list', { style: { marginTop: '10px' } }, fresh.slice(0, 60).map(freshRow)) : h('div.empty', '새로 들어온 불편이 없어요'),
        fresh.length > 1 ? h('div.row', { style: { marginTop: '10px' } }, h('button.btn.sm', { type: 'button', onclick: async () => { await G.accept(fresh.map(g => g.id)); toast(`${fresh.length}건 모두 수락했어요`); drawGripes(); } }, `${fresh.length}건 모두 수락`)) : null,
        nope.length ? h('details.gr-self', h('summary', `불편 아님으로 넘긴 것 ${nope.length}건`), h('div.list', nope.slice(0, 30).map(g => h('div.li.gr-li', h('div.grow', h('div.t.small', g.text), h('div.faint.tiny', meta(g, true))), h('button.btn.sm.ghost', { type: 'button', onclick: async () => { await G.reopen(g.id); drawGripes(); } }, '되돌리기'))))) : null,
        selfs.length ? h('details.gr-self', h('summary', ic('sparkles', 14), ` 소머AI가 스스로 찾은 것 ${selfs.reduce((n, g) => n + (g.n || 1), 0)}번`), h('div.list', selfs.slice(0, 40).map(g => h('div.li.gr-li', h('span.dev-st', (g.n || 1) + '번'), h('div.grow', h('div.t.small', g.text), h('div.faint.tiny', [g.by, fmtDate(g.createdAt, { time: true }), g.route, g.dev, g.ver ? 'v' + g.ver : ''].filter(Boolean).join(' · ')), g.said ? h('div.small.gr-more', '한 말: ' + g.said) : null, g.bot ? h('div.small.gr-more', '답: ' + g.bot) : null), h('button.btn.sm.ghost.icon', { type: 'button', 'aria-label': '지우기', onclick: async () => { await db.remove(g.id); drawGripes(); } }, ic('trash', 14))))), h('p.faint.tiny', { style: { marginTop: '6px' } }, '못 알아들은 말, 만들자마자 버려진 것, 스스로 고친 오타처럼 소머AI가 답하면서 걸러 적은 것이에요. 주간 업데이트의 고칠 것 순서에 들어가요.')) : null));

      /* ② 이번에 고칠 것: 수락한 것을 한 요청서로 */
      const card2 = h('div.card.gr-card.gr-batch', h('div.card-h', h('h3', h('span.gr-n', '2'), ' 이번에 고칠 것'), h('span.chip' + (pick.length ? '.acc' : ''), `${pick.length}건`)));
      gbox.append(card2);
      if (!pick.length) card2.append(h('div.empty', '수락한 불편이 여기 모여 한 요청서가 돼요'));
      else {
        const ids = pick.map(g => g.id); const same = batch && (batch.gripeIds || []).length === ids.length && ids.every(id => batch.gripeIds.includes(id));
        let r = same ? batch : await C.build(G.batchText(pick), { route: '앱 개선 요청', extra: G.batchExtra() });
        const pre = h('textarea.in.dev-out', { rows: 12, 'aria-label': '합친 요청서' }); pre.value = r.body;
        const saveBatch = async status => { const v = { kind: 'batch', gripeIds: ids, text: G.batchText(pick), title: `불편 ${ids.length}건 고치기`, body: pre.value, areas: r.areas || [], status }; r = batch ? await db.patch(batch.id, v) : await db.put('devreqs', v); return r; };
        const vin = h('input.in.gr-vin', { value: VERSION, inputmode: 'decimal', 'aria-label': '고친 버전', placeholder: '1.76.0' });
        const going = pick.some(g => g.status === '수정 중');
        card2.append(
          h('div.list.gr-pick', pick.map((g, i) => h('div.li.gr-li', h('span.gr-i', String(i + 1)), h('div.grow', h('div.t.small', g.text), h('div.faint.tiny', [g.by, g.route, g.status === '수정 중' ? '고치는 중' : ''].filter(Boolean).join(' · '))),
            h('button.btn.sm.ghost', { type: 'button', title: '새로 들어온 불편으로 돌려요', onclick: async () => { await G.reopen(g.id); drawGripes(); } }, '빼기')))),
          h('p.faint.tiny.gr-say', '아래 요청서를 복사해 코딩 AI(Codex 등)에 붙여 넣고 고쳐요. 글을 고쳐도 복사할 때 그대로 남아요.'),
          pre,
          h('div.row.gr-btns',
            h('button.btn' + (going ? '' : '.pri'), { type: 'button', onclick: async () => { await saveBatch('요청함'); await G.fixing(ids); await copy(pre.value, pre, '복사했어요. 고치는 중으로 바꿨어요'); drawGripes(); } }, ic('copy', 14), '요청서 복사'),
            h('a.btn', { href: 'https://chatgpt.com/codex', target: '_blank', rel: 'noopener' }, ic('link', 14), 'Codex 열기'),
            h('a.btn.ghost', { href: C.issueUrl({ title: `불편 ${ids.length}건 고치기`, body: pre.value }), target: '_blank', rel: 'noopener', title: '저장소에 기록으로 남겨요' }, ic('flag', 14), 'GitHub 이슈')),
          h('div.gr-done',
            h('div.gr-done-t', h('b', '다 고쳤으면'), h('span.faint.tiny', '고친 버전을 적고 수정 완료를 눌러요. 접수한 사람에게 알림이 가요.')),
            h('div.row.gr-vrow', h('span.gr-v', 'v'), vin,
              h('button.btn' + (going ? '.pri' : ''), { type: 'button', onclick: async () => {
                const v = G.cleanVer(vin.value); if (!G.okVer(v)) { toast('버전을 1.76.0처럼 적어 주세요'); vin.focus(); return; }
                if (!(await confirmBox(`${pick.length}건을 v${v}에서 고친 것으로 남길까요?`, '수정 완료'))) return;
                await saveBatch('반영됨'); await db.patch(r.id, { ver: v, fixedAt: new Date().toISOString() }); await G.markFixed(ids, v);
                toast(`v${v}에 ${ids.length}건 남겼어요`); drawGripes();
              } }, ic('check', 14), '수정 완료'))));
      }

      /* ③ 버전별 기록 */
      const batches = reqs.filter(r => r.kind === 'batch' && r.ver);
      const card3 = h('div.card.gr-card', h('div.card-h', h('h3', h('span.gr-n', '3'), ' 버전별로 고친 것'), h('span.faint.tiny', vers.length ? `${vers.reduce((n, b) => n + b.items.length, 0)}건` : '')));
      gbox.append(card3);
      if (!vers.length) card3.append(h('div.empty', '수정 완료를 누르면 버전별로 여기에 쌓여요'));
      else card3.append(h('div.gr-vers', vers.map((b, i) => {
        const bt = batches.filter(x => x.ver === b.ver).sort((a, c) => (c.fixedAt || '').localeCompare(a.fixedAt || ''))[0];
        return h('details.gr-ver' + (i === 0 ? '' : ''), { open: i === 0 },
          h('summary', h('b', b.ver ? 'v' + b.ver : '버전 모름'), h('span.faint.tiny', [b.at ? fmtDate(b.at) : '', `${b.items.length}건`].filter(Boolean).join(' · '))),
          h('div.list', b.items.map(g => h('div.li.gr-li', h('div.grow', h('div.t.small', g.text), h('div.faint.tiny', [g.by, g.route, fmtDate(g.createdAt)].filter(Boolean).join(' · ')), ctxOf(g)),
            h('button.btn.sm.ghost', { type: 'button', title: '아직 안 고쳐졌으면 다시 열어요', onclick: async () => { if (!(await confirmBox('이 불편을 다시 열까요? 새로 들어온 불편으로 돌아가요.', '다시 열기'))) return; await G.reopen(g.id); drawGripes(); } }, '다시 열기')))),
          bt ? h('div.row', { style: { marginTop: '6px' } }, h('button.btn.sm.ghost', { type: 'button', onclick: () => { show(bt); out.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, ic('file', 14), '그때 요청서 보기')) : null);
      })));
    }
    const drawGripes = () => (me.admin ? drawAdmin() : drawMine());

    /* 직접 적어 요청서 만들기 (관리자), 멤버는 접수로 */
    const ta = h('textarea.in', { rows: 4, placeholder: '예: 메신저에서 사진도 보낼 수 있게 해줘\n예: 폰에서 캘린더 글씨가 너무 작아', 'aria-label': '바꾸고 싶은 것' });
    const out = h('div'); const hist = h('div');
    const make = async () => {
      const text = ta.value.trim(); if (!text) return toast('바꾸고 싶은 걸 적어 주세요');
      if (!me.admin) { await G.file({ text, kind: 'write', route: '앱 개선 요청' }); ta.value = ''; toast('관리자에게 접수했어요. 고쳐지면 알려 드릴게요'); drawGripes(); return; }   /* 멤버는 접수로 보냄: 관리자 화면에 바로 모임 */
      const r = await C.build(text, { route: document.referrer ? '' : (sessionStorage.getItem('lastRoute') || '') }); await C.save(text, r); show(r); drawHist();
    };
    const show = r => {
      clear(out);
      const pre = h('textarea.in.dev-out', { rows: 14, 'aria-label': '요청서' }); pre.value = r.body;
      out.append(h('div.card', h('div.card-h', h('h3', ic('file', 15), ' 요청서'), h('span.chip.acc', r.kind === 'batch' ? (r.ver ? 'v' + r.ver : '불편 모음') : (r.kind || '요청'))),
        r.areas?.length ? h('div.chips', { style: { marginBottom: '8px' } }, r.areas.map(a => h('span.chip', a))) : null, pre,
        h('div.row', { style: { gap: '8px', marginTop: '10px', flexWrap: 'wrap' } },
          h('button.btn.pri', { type: 'button', onclick: () => copy(pre.value, pre, '복사했어요. Codex에 붙여 넣으세요') }, ic('copy', 14), '요청서 복사'),
          h('a.btn', { href: 'https://chatgpt.com/codex', target: '_blank', rel: 'noopener' }, ic('link', 14), 'Codex 열기'),
          h('a.btn.ghost', { href: C.issueUrl({ ...r, body: pre.value }), target: '_blank', rel: 'noopener', title: '저장소에 기록으로 남겨요' }, ic('flag', 14), 'GitHub 이슈로 남기기')),
        h('p.faint.tiny', { style: { marginTop: '8px' } }, 'Codex에서 저장소 ' + C.REPO + '를 고르고 붙여 넣으면 돼요. 고친 내용이 main에 합쳐지면 1분쯤 뒤 앱이 스스로 새 버전을 받아요.')));
    };
    const drawHist = async () => {
      clear(hist); const xs = (await db.list('devreqs')).filter(x => x.kind !== 'batch').sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)).filter((x, i, all) => all.findIndex(y => C.sameReq(y.text, x.text)) === i).slice(0, 12); if (!xs.length) return;   /* 예전에 여러 번 쌓인 같은 요청은 한 줄로 */
      hist.append(h('div.card', h('div.card-h', h('h3', '직접 만든 요청서')), h('div.list', xs.map(x => h('div.li', h('button.dev-st' + (x.status === '반영됨' ? '.done' : ''), { type: 'button', title: '눌러서 상태 바꾸기', onclick: async () => { await db.patch(x.id, { status: x.status === '반영됨' ? '요청 전' : x.status === '요청함' ? '반영됨' : '요청함' }); drawHist(); } }, x.status || '요청 전'),
        h('div.grow.click', { onclick: () => { ta.value = x.text; show(x); scrollTo({ top: 0, behavior: 'smooth' }); } }, h('div.t.small', x.title), h('div.faint.tiny', fmtDate(x.createdAt))),
        h('button.btn.sm.ghost.icon', { type: 'button', 'aria-label': '지우기', onclick: async () => { if (await confirmBox('이 요청 기록을 지울까요?', '지우기')) { await db.remove(x.id); drawHist(); } } }, ic('trash', 14)))))));
    };
    root.append(gbox, out, me.admin ? h('details.card.dev-own', h('summary', h('b', '직접 적어 요청서 만들기'), h('span.faint.tiny', ' 불편 접수 없이 바로')),
      h('p.faint.tiny', { style: { margin: '8px 0' } }, '바꾸고 싶은 걸 평소 말로 적으면 코딩 AI에 그대로 붙여 넣을 요청서로 바꿔 드려요.'), ta,
      h('div.row', { style: { marginTop: '10px', gap: '8px' } }, h('button.btn', { type: 'button', onclick: make }, ic('sparkles', 14), '요청서 만들기'), h('span.faint.tiny', '소머AI 채팅에서 "앱 고쳐줘: …"라고 해도 돼요'))) : null, hist,
      h('details.card.dev-lim', h('summary', h('b', '이 앱에서 안 되는 것과 대신 쓰는 방법'), h('span.faint.tiny', ` ${C.LIMITS.length}가지`)),
        h('div.dev-lims', C.LIMITS.map(([t, why, alt]) => h('div.dev-l', h('b', t), h('p', why), h('p.alt', ic('check', 13), alt))))));
    if (me.admin) drawHist(); drawGripes(); G.applyFixed().then(n => { if (n) drawGripes(); }).catch(() => { });
  },
};

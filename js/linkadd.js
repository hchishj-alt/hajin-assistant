// 링크로 추가: 지원사업 화면과 대외활동 화면이 같이 쓰는 창 하나
// 주소(나 공고 글)를 넣으면 읽어 와서 지원사업인지 공모전·서포터즈인지 읽을거리인지 알아보고, 고칠 수 있는 창으로 먼저 보여 줘요. 바로 저장하지 않아요.
import { h, ic, clear, toast, modal, busy, seg } from './ui.js';
import * as db from './db.js';
import * as A from './acts.js';
import * as O from './ours.js';

let waiting = null;                                   /* 다른 화면에서 읽은 공모전·서포터즈를 대외활동 화면이 열리면 이어서 보여 줌 */
export function takePending() { const p = waiting; waiting = null; return p; }
export function setPending(pre) { waiting = pre; }
const teamOf = async () => ((await db.get('team-main')) ? 'team-main' : '');

/* onAct(pre): 공모전·서포터즈로 읽었을 때 그 화면의 고치는 창을 띄움. onDone(kind): 지원사업·읽을거리를 담은 뒤 */
export function linkAdd({ url0 = '', onAct, onDone } = {}) {
  return modal('링크로 추가', close => {
    const wrap = h('div.la'); step1(); return wrap;

    function step1() {
      const u = h('input.in', { type: 'url', inputmode: 'url', placeholder: 'https://… 공고 주소', value: url0, 'aria-label': '공고 주소' });
      const txt = h('textarea.in', { rows: 4, placeholder: '공고 글을 같이 붙이면 마감·조건을 더 정확히 읽어요 (안 붙여도 돼요)', 'aria-label': '공고 글' });
      const go = h('button.btn.pri', { type: 'submit' }, '읽어 오기');
      const paste = navigator.clipboard && navigator.clipboard.readText ? h('button.btn.la-paste', { type: 'button', onclick: async () => { try { const t = (await navigator.clipboard.readText() || '').trim(); if (!t) { toast('복사해 둔 것이 없어요'); return; } const m = t.match(/https?:\/\/\S+/); if (m) { u.value = m[0]; const rest = t.replace(m[0], '').trim(); if (rest.length > 20 && !txt.value) txt.value = rest; } else txt.value = t; } catch { toast('붙여넣기가 막혀 있어요. 칸을 길게 눌러 붙여 주세요'); u.focus(); } } }, ic('copy', 14), '붙여넣기') : null;
      clear(wrap);
      wrap.append(h('form.stack', { novalidate: '', onsubmit: async e => {
        e.preventDefault(); const url = u.value.trim(); const isUrl = /^https?:\/\/\S+\.\S+/.test(url);
        if (!isUrl && !txt.value.trim()) { toast('공고 주소나 글을 넣어 주세요'); u.focus(); return; }
        busy(go, true, '읽는 중'); let got = null;
        if (isUrl) { try { got = await A.fromLink(url, txt.value); } catch { got = null; } }
        if (!got) got = { ...A.parse(txt.value), title: A.titleOf(txt.value), link: isUrl ? url : '', body: txt.value.trim().slice(0, 600), posters: [] };
        const { read: ok, ...pre } = got; if (isUrl && !ok) toast('이 링크는 내용을 읽지 못했어요. 주소만 넣어 뒀으니 나머지를 적어 주세요');
        const kind = O.kindOf(`${pre.title || ''}\n${pre.body || ''}\n${txt.value}`, pre.link);
        if (kind === 'contest' || kind === 'supporters') { close(); onAct && onAct({ ...pre, type: kind }); return; }
        step2(pre, kind);
      } },
        h('label.f', '공고 주소', h('div.la-url', u, paste || '')),
        h('label.f', '공고 글 (선택)', txt),
        h('p.faint.small', '지원사업인지 공모전·서포터즈인지 알아서 가려요. 읽어 온 내용은 바로 저장하지 않고 먼저 보여 드려요.'),
        h('div.modal-f', go)));
    }

    /* 지원사업·읽을거리로 읽었을 때: 이름·마감만 확인하고 담기 */
    function step2(pre, kind0) {
      let kind = kind0 === 'grant' ? 'grant' : 'info';
      const title = h('input.in', { value: pre.title || '', 'aria-label': '이름', placeholder: '이름' });
      const due = h('input.in', { type: 'date', value: pre.due || '', 'aria-label': '마감일' });
      const org = h('input.in', { value: pre.host || '', 'aria-label': '주관 기관', placeholder: '예: 한국콘텐츠진흥원' });
      const memo = h('input.in', { value: '', 'aria-label': '한 줄 메모', placeholder: '왜 담았는지 한 줄 (선택)' });
      const save = h('button.btn.pri', { type: 'button', onclick: async () => {
        const t = title.value.trim() || pre.link; if (!t) { toast('이름을 적어 주세요'); title.focus(); return; }
        const team = await teamOf(); const me = await db.kvGet('name', '');
        if (kind === 'grant') {
          const have = (await db.list('grants')).find(g => O.sameLink(g.url, pre.link));
          if (have) { close(); toast('이미 우리가 할 것에 있어요'); onDone && onDone('grant'); return; }
          await A.syncGrant(await db.put('grants', { title: t, url: pre.link || '', deadline: due.value || '', org: org.value.trim(), status: '검토', memo: memo.value.trim(), team, by: me }));
          close(); toast(due.value ? '담았어요. 팀 캘린더에 마감을 넣었어요' : '우리가 할 것에 담았어요'); onDone && onDone('grant');
        } else {
          if (!/^https?:\/\//.test(pre.link || '')) { toast('읽을거리는 주소가 있어야 해요'); return; }
          await db.put('leads', { link: pre.link, title: t, type: 'news', deadline: due.value || '', desc: memo.value.trim() || (pre.body || '').slice(0, 200), date: new Date().toISOString(), source: '직접 넣음', by: me || '하진', team });
          close(); toast('랭킹에 넣었어요'); onDone && onDone('info');
        }
      } }, '담기');
      const paint = () => {
        clear(wrap);
        wrap.append(h('div.stack',
          h('p.la-read', kind === 'grant' ? '지원사업으로 읽었어요. 틀린 데가 있으면 고친 뒤 담아 주세요.' : '공고가 아니라 읽을거리로 보여요. 랭킹에 넣어 팀이 같이 봐요.'),
          h('div.la-kind', seg(O.KINDS, kind, v => { if (v === 'act') { close(); onAct && onAct({ ...pre, type: pre.type || 'contest' }); return; } kind = v; paint(); })),
          h('label.f', '이름', title),
          h('label.f', kind === 'grant' ? '마감일' : '마감일 (있으면)', due),
          kind === 'grant' ? h('label.f', '주관 기관', org) : '',
          h('label.f', '한 줄 메모', memo),
          pre.link ? h('a.faint.small.la-link', { href: pre.link, target: '_blank', rel: 'noopener' }, ic('link', 12), pre.link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)) : '',
          h('div.modal-f', h('button.btn', { type: 'button', onclick: () => step1() }, '다시 읽기'), save)));
      };
      paint();
    }
  });
}
/* 읽은 것이 공모전이 아니라 지원사업이었을 때: 대외활동 고치는 창에서 이쪽으로 넘어옴 */
export function asGrant(pre, onDone) {
  return modal('지원사업으로 담기', close => {
    const title = h('input.in', { value: pre.title || '', 'aria-label': '이름' }); const due = h('input.in', { type: 'date', value: pre.due || '', 'aria-label': '마감일' }); const org = h('input.in', { value: pre.host || '', 'aria-label': '주관 기관' });
    return h('div.stack', h('label.f', '이름', title), h('label.f', '마감일', due), h('label.f', '주관 기관', org),
      h('div.modal-f', h('button.btn.pri', { type: 'button', onclick: async () => { const t = title.value.trim(); if (!t) { toast('이름을 적어 주세요'); return; } await A.syncGrant(await db.put('grants', { title: t, url: pre.link || '', deadline: due.value || '', org: org.value.trim(), status: '검토', team: await teamOf(), by: await db.kvGet('name', '') })); close(); toast(due.value ? '담았어요. 팀 캘린더에 마감을 넣었어요' : '우리가 할 것에 담았어요'); onDone && onDone('grant'); } }, '담기')));
  });
}

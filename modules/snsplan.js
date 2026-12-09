import { h, ic, clear, toast, modal, confirmBox, download } from '../js/ui.js';
import * as db from '../js/db.js';
import * as P from '../js/snsplan.js';
import { go } from '../js/app.js';

/* SNS 스튜디오 › 기획실 (베타, 12/09 하진: "뜨는 릴스 분석 → 내 기획 → 스토리보드·대본 → 프롬프터 촬영 → 자막·효과음·편집")
   앱은 AI를 부르지 않아요. 분석은 Claude가 밖에서 하고, 그 답(기획 묶음)을 붙여넣으면 여기서 스토리보드로 펼쳐
   프롬프터 대본 · 편집실 자막과 효과음 · 편집 지시서로 넘겨요. 기획안은 이 기기에만 있어요(col: splans, 공유 안 함). */

let cur = '';
const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast(msg); } catch { modal('복사해서 쓰세요', () => h('textarea.in', { rows: 14, readOnly: true, value: text, style: { width: '100%' }, onfocus: e => e.target.select() })); } };
const field = (label, el) => h('label.lab', { style: { display: 'block', marginBottom: '10px' } }, h('span.small.muted', { style: { display: 'block', marginBottom: '4px' } }, label), el);
const input = (v, attrs = {}) => h('input.in', { value: v ?? '', style: { width: '100%' }, ...attrs });
const area = (v, rows = 3, attrs = {}) => h('textarea.in', { value: v ?? '', rows, style: { width: '100%' }, ...attrs });
const safeName = s => String(s || '기획안').replace(/[\\/:*?"<>|\n]/g, ' ').trim().slice(0, 40) || '기획안';

export async function planView(redraw) {
  const wrap = h('div');
  const plans = (await db.list('splans')).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  if (!plans.find(p => p.id === cur)) cur = plans[0]?.id || '';
  const plan = plans.find(p => p.id === cur);

  wrap.append(h('div.chips', { style: { marginBottom: '12px' } },
    plans.map(p => h('button.chip' + (p.id === cur ? '.acc' : ''), { type: 'button', onclick: () => { cur = p.id; redraw(); } }, p.title)),
    h('button.chip', { type: 'button', onclick: () => importBox(redraw) }, ic('download', 12), 'Claude 자료 넣기'),
    h('button.chip', { type: 'button', onclick: async () => { const p = await db.put('splans', P.blankPlan()); cur = p.id; redraw(); } }, ic('plus', 12), '빈 기획안')));

  if (!plan) {
    wrap.append(h('div.card', h('div.empty', ic('bulb', 28),
      h('p', '잘된 릴스를 Claude에게 보여 주고 받은 기획을 여기에 넣으면, 스토리보드 · 촬영 대본 · 자막 · 효과음 · 편집 지시서로 이어져요.'),
      h('div.row', { style: { justifyContent: 'center', gap: '8px', marginTop: '12px', flexWrap: 'wrap' } },
        h('button.btn', { type: 'button', onclick: () => copy(P.requestText(), 'Claude에게 보낼 요청문을 복사했어요') }, ic('copy', 14), '1. 요청문 복사'),
        h('button.btn.pri', { type: 'button', onclick: () => importBox(redraw) }, ic('download', 14), '2. 받은 답 넣기')))),
      howCard());
    return wrap;
  }

  const save = async patch => { await db.patch(plan.id, patch); redraw(); };
  const tl = P.timeline(plan), total = P.totalSec(plan);

  /* 머리: 이름 + 기획 요약 */
  wrap.append(h('div.card', { style: { marginBottom: '12px' } },
    h('div.card-h', h('h3', ic('bulb'), plan.title),
      h('div.row', h('button.btn.sm.ghost', { type: 'button', onclick: () => editHead(plan, save) }, ic('edit', 14), '고치기'),
        h('button.btn.sm.ghost', { type: 'button', 'aria-label': '기획안 지우기', onclick: async () => { if (await confirmBox(`'${plan.title}' 기획안을 지울까요?`, '지우기')) { await db.remove(plan.id); cur = ''; redraw(); } } }, ic('trash', 14)))),
    h('div.chips', { style: { marginBottom: '8px' } }, h('span.chip.acc', `${plan.cuts.length}컷`), h('span.chip', '약 ' + P.fmtSec(total)), plan.src === 'ai' ? h('span.chip', 'AI가 정리한 자료') : null),
    [['주제', plan.topic], ['얻으려는 것', plan.goal], ['첫 3초', plan.hook], ['마지막 행동', plan.cta]].filter(x => x[1]).map(([k, v]) => h('p.small', { style: { margin: '4px 0' } }, h('b', k + ' '), v))));

  /* 근거: 참고 영상 · 공통점 · 확인 못 한 것 */
  if (plan.refs?.length || plan.insights?.length || plan.limits?.length) {
    wrap.append(h('div.card', { style: { marginBottom: '12px' } }, h('div.card-h', h('h3', ic('search'), '분석 근거')),
      (plan.refs || []).map(r => h('div.li', { style: { alignItems: 'flex-start' } }, h('div.grow',
        h('div', { style: { fontWeight: 600 } }, r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.title || r.url) : r.title, r.views ? h('span.chip', { style: { marginLeft: '6px' } }, r.views) : null),
        r.pattern ? h('p.small.muted', { style: { margin: '3px 0 0' } }, '구성: ' + r.pattern) : null,
        r.why ? h('p.small.muted', { style: { margin: '3px 0 0' } }, '잘된 이유로 보이는 점: ' + r.why) : null))),
      plan.insights?.length ? h('div', { style: { marginTop: '10px' } }, h('p.small', h('b', '공통으로 본 점')), h('ul.small', { style: { margin: '4px 0 0 18px' } }, plan.insights.map(x => h('li', x)))) : null,
      plan.limits?.length ? h('div', { style: { marginTop: '10px' } }, h('p.small', h('b', '확인하지 못한 것')), h('ul.small.muted', { style: { margin: '4px 0 0 18px' } }, plan.limits.map(x => h('li', x)))) : null,
      h('p.faint.tiny', { style: { marginTop: '10px' } }, '참고 영상에서 본 것을 정리한 자료예요. 같은 결과가 나온다는 뜻은 아니에요.')));
  }

  /* 스토리보드 */
  const board = h('div.stack');
  tl.forEach((c, i) => board.append(h('div.card.click', { role: 'button', tabindex: '0', onclick: () => editCut(plan, i, save), onkeydown: e => { if (e.key === 'Enter') editCut(plan, i, save); } },
    h('div.row', { style: { gap: '8px', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap' } }, h('span.chip.acc', '컷 ' + c.n), h('span.chip', `${P.fmtSec(c.start)} ~ ${P.fmtSec(c.end)}`), c.sfx ? h('span.chip', ic('music', 12), P.SFX[c.sfx]) : c.sfxNote ? h('span.chip', ic('music', 12), c.sfxNote) : null),
    c.shot ? h('p.small', { style: { margin: '2px 0' } }, h('b', '화면 '), c.shot) : null,
    c.line ? h('p', { style: { margin: '4px 0', whiteSpace: 'pre-wrap' } }, c.line) : null,
    c.caption ? h('p.small.muted', { style: { margin: '2px 0' } }, h('b', '자막 '), c.caption) : null,
    c.note ? h('p.faint.tiny', { style: { margin: '4px 0 0' } }, c.note) : null)));
  wrap.append(h('div.card-h', { style: { margin: '4px 0 8px' } }, h('h3', ic('film'), '스토리보드'),
    h('button.btn.sm', { type: 'button', disabled: plan.cuts.length >= P.MAX.cuts, onclick: () => save({ cuts: [...plan.cuts, { sec: 3, shot: '새 컷', line: '', caption: '', sfx: '', note: '' }] }) }, ic('plus', 14), '컷 추가')), board);

  /* 다음 단계로 넘기기 */
  const hasLines = plan.cuts.some(c => c.line), subs = P.toSubs(plan);
  wrap.append(h('div.card', { style: { marginTop: '12px' } }, h('div.card-h', h('h3', ic('send'), '다음 단계로')),
    h('div.stack',
      step('camera', '촬영', '컷별 대사를 프롬프터 대본으로 보내요', hasLines ? h('button.btn.sm.pri', { type: 'button', onclick: () => toPrompter(plan, save) }, plan.scriptId ? '다시 보내기' : '프롬프터로 보내기') : h('span.faint.tiny', '대사가 있는 컷이 없어요')),
      step('type', '자막 · 효과음 · 편집', '편집실에 새 편집을 만들고 자막과 효과음을 미리 깔아 둬요', h('button.btn.sm.pri', { type: 'button', onclick: () => toEditor(plan, save) }, '편집실에 만들기')),
      step('download', '다른 편집 앱에서 쓸 파일', '자막 파일과 컷 순서 · 효과음을 적은 지시서', h('div.row', { style: { gap: '6px' } },
        h('button.btn.sm', { type: 'button', disabled: !subs.length, onclick: () => download(safeName(plan.title) + '.srt', P.toSrt(subs), 'text/plain;charset=utf-8') }, '자막(SRT)'),
        h('button.btn.sm', { type: 'button', onclick: () => download(safeName(plan.title) + ' 편집 지시서.md', P.toBrief(plan), 'text/markdown;charset=utf-8') }, '지시서'))),
      step('hash', '올릴 때 글', plan.caption ? plan.caption.slice(0, 60) + (plan.caption.length > 60 ? '…' : '') : '게시글 본문과 해시태그', h('button.btn.sm', { type: 'button', disabled: !(plan.caption || plan.hashtags), onclick: () => copy([plan.caption, plan.hashtags].filter(Boolean).join('\n\n'), '게시글을 복사했어요') }, '복사'))),
    h('p.faint.tiny', { style: { marginTop: '10px' } }, '자막 시간은 컷 길이에 맞춰 나눈 것이라, 찍은 영상의 말 빠르기에 맞게 편집실에서 한 번 맞춰 주세요.')));
  return wrap;
}

const step = (icon, title, sub, action) => h('div.li', h('span', ic(icon, 18)), h('div.grow', h('div', { style: { fontWeight: 600 } }, title), h('div.small.muted', sub)), action);

function howCard() {
  return h('div.card', { style: { marginTop: '12px' } }, h('div.card-h', h('h3', ic('book'), '쓰는 순서')),
    h('ol.small', { style: { margin: '0 0 0 18px', lineHeight: 1.7 } },
      h('li', '요청문을 복사해서 Claude에게 보내고, 잘된 릴스의 링크나 파일을 같이 줘요.'),
      h('li', 'Claude가 준 답(기획 묶음)을 통째로 복사해 "받은 답 넣기"에 붙여넣어요.'),
      h('li', '스토리보드에서 컷을 눌러 내 말투로 고쳐요.'),
      h('li', '프롬프터로 보내 촬영하고, 편집실에서 자막과 효과음을 맞춰요.')),
    h('p.faint.tiny', { style: { marginTop: '8px' } }, '앱이 릴스를 직접 찾거나 분석하지는 않아요. 분석은 Claude가 하고, 여기는 그 결과를 쓰기 좋게 펼쳐요.'));
}

/* Claude 답 붙여넣기 → 미리 보기 → 넣기 (AI가 만든 것은 확인하고 넣음) */
function importBox(redraw) {
  modal('Claude 자료 넣기', close => {
    const ta = area('', 9, { placeholder: 'Claude가 준 기획 묶음을 { 부터 } 까지 통째로 붙여넣어 주세요', maxLength: 60000 });
    const out = h('div', { style: { marginTop: '10px' } });
    let ready = null;
    const check = () => {
      clear(out); ready = null; add.disabled = true;
      if (!ta.value.trim()) return;
      const r = P.parsePlan(ta.value);
      if (!r.ok) { out.append(h('p.small', { style: { color: 'var(--bad)' } }, r.error)); return; }
      ready = r.plan; add.disabled = false;
      out.append(h('div.card', h('div', { style: { fontWeight: 700 } }, ready.title), h('div.chips', { style: { margin: '6px 0' } }, h('span.chip.acc', `${ready.cuts.length}컷`), h('span.chip', '약 ' + P.fmtSec(P.totalSec(ready))), ready.refs.length ? h('span.chip', `참고 영상 ${ready.refs.length}개`) : null),
        ready.hook ? h('p.small', h('b', '첫 3초 '), ready.hook) : null,
        ready.limits.length ? h('p.small.muted', `확인하지 못한 것 ${ready.limits.length}가지가 적혀 있어요. 넣은 뒤 "분석 근거"에서 볼 수 있어요.`) : null));
    };
    const add = h('button.btn.pri', { type: 'button', disabled: true, onclick: async () => { if (!ready) return; const p = await db.put('splans', { ...ready, src: 'ai' }); cur = p.id; close(); toast('기획안을 넣었어요'); redraw(); } }, '넣기');
    ta.addEventListener('input', check);
    return h('div', ta, out, h('div.modal-f', h('button.btn', { type: 'button', onclick: () => copy(P.requestText(), '요청문을 복사했어요') }, ic('copy', 14), '요청문 복사'), add));
  }, { wide: true });
}

function editHead(plan, save) {
  modal('기획안 고치기', close => {
    const f = { title: input(plan.title, { maxLength: 80 }), topic: input(plan.topic), goal: input(plan.goal), hook: area(plan.hook, 2), cta: input(plan.cta), caption: area(plan.caption, 5), hashtags: input(plan.hashtags) };
    return h('form', { onsubmit: async e => { e.preventDefault(); const v = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()])); if (!v.title) v.title = plan.title; close(); await save(v); } },
      field('이름', f.title), field('주제', f.topic), field('얻으려는 것', f.goal), field('첫 3초', f.hook), field('마지막 행동', f.cta), field('게시글 본문', f.caption), field('해시태그', f.hashtags),
      h('div.modal-f', h('button.btn.pri', { type: 'submit' }, '저장')));
  });
}

function editCut(plan, i, save) {
  const c = plan.cuts[i]; if (!c) return;
  modal('컷 ' + (i + 1), close => {
    const f = { sec: input(c.sec, { type: 'number', inputMode: 'decimal', min: .5, max: 120, step: .5 }), shot: area(c.shot, 2), line: area(c.line, 4), caption: area(c.caption, 2), note: area(c.note, 2) };
    const sfx = h('select.in', { style: { width: '100%' } }, h('option', { value: '' }, '없음'), Object.entries(P.SFX).map(([k, v]) => h('option', { value: k, selected: c.sfx === k }, v)));
    const put = cuts => { close(); return save({ cuts }); };
    const move = d => { const j = i + d; if (j < 0 || j >= plan.cuts.length) return; const cuts = [...plan.cuts];[cuts[i], cuts[j]] = [cuts[j], cuts[i]]; put(cuts); };
    return h('form', { onsubmit: e => { e.preventDefault(); const cuts = [...plan.cuts]; cuts[i] = { ...c, sec: Math.min(120, Math.max(.5, +f.sec.value || 3)), shot: f.shot.value.trim(), line: f.line.value.trim(), caption: f.caption.value.trim(), note: f.note.value.trim(), sfx: sfx.value, sfxNote: sfx.value ? '' : c.sfxNote || '' }; put(cuts); } },
      field('길이(초)', f.sec), field('화면에 보일 것', f.shot), field('대사', f.line), field('화면 자막 (비우면 대사를 자막으로)', f.caption), field('효과음 (컷 시작에)', sfx), c.sfxNote ? h('p.faint.tiny', `자료에 적힌 효과음: ${c.sfxNote} (앱에 없는 소리라 직접 넣어야 해요)`) : null, field('메모', f.note),
      h('div.modal-f',
        h('button.btn.ghost', { type: 'button', 'aria-label': '앞으로 옮기기', disabled: i === 0, onclick: () => move(-1) }, ic('up', 14)),
        h('button.btn.ghost', { type: 'button', 'aria-label': '뒤로 옮기기', disabled: i === plan.cuts.length - 1, onclick: () => move(1) }, ic('down', 14)),
        h('button.btn.danger', { type: 'button', disabled: plan.cuts.length < 2, onclick: () => put(plan.cuts.filter((_, k) => k !== i)) }, ic('trash', 14)),
        h('button.btn.pri', { type: 'submit' }, '저장')));
  });
}

/* 촬영: 프롬프터(프롬프리에딧과 같은 기기 저장소)에 대본으로 넣음. 이미 보낸 대본이 있으면 그 대본을 새 내용으로 바꿈 */
async function toPrompter(plan, save) {
  const { scripts, uid } = await import('../prompter/store.js');
  const body = P.toPrompterBody(plan);
  const old = plan.scriptId ? await scripts.get(plan.scriptId).catch(() => null) : null;
  if (old && old.body !== body && !(await confirmBox('프롬프터에 보낸 대본을 지금 스토리보드 내용으로 바꿀까요? 프롬프터에서 고친 글은 사라져요.', '바꾸기'))) return;
  const s = { ...(old || { id: uid(), project: '', sec: 0, createdAt: Date.now() }), title: plan.title, body, status: 'ready', updatedAt: Date.now() };
  await scripts.put(s);
  if (plan.scriptId !== s.id) await save({ scriptId: s.id });
  toast('프롬프터에 대본을 넣었어요', { label: '열기', fn: () => go('prompter/s/' + s.id) });
}

/* 편집: 편집실에 새 편집을 만들고 자막·효과음을 깔아 둠 (영상은 편집실에서 넣음) */
async function toEditor(plan) {
  const concepts = await db.list('concepts');
  const p = await db.put('studio', { title: plan.title, clips: [], subs: P.toSubs(plan), sfx: P.toSfx(plan), conceptId: concepts[0]?.id || null, planId: plan.id });
  await db.patch(plan.id, { editId: p.id });
  go('studio/edit/' + p.id);
}

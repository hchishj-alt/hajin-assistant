import { h, ic, clear, toast, modal, confirmBox, download } from '../js/ui.js';
import * as db from '../js/db.js';
import * as P from '../js/snsplan.js';
import { go } from '../js/app.js';

/* SNS 스튜디오 › 기획실 (베타, 12/09 하진: "뜨는 릴스 분석 → 내 기획 → 스토리보드·대본 → 프롬프터 촬영 → 자막·효과음·편집")
   영상으로 분석(v1.109.0, 하진: "클로드 통하지 않고 안에서 링크 몇 개 넣으면 분석"): 유튜브 링크나 저장한 영상 파일을 설정의 무료 AI 키(js/ai.js watch)로 보내 기획 묶음을 받아요.
   인스타 · 틱톡 링크는 서버 없이는 열 수 없어서 파일로 받아요. 다른 AI가 준 기획 묶음을 붙여넣는 길도 그대로 있어요.
   받은 기획은 스토리보드로 펼쳐 프롬프터 대본 · 편집실 자막과 효과음 · 편집 지시서로 넘겨요. 기획안은 이 기기에만 있어요(col: splans, 공유 안 함). */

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
    h('button.chip', { type: 'button', onclick: () => analyzeBox(redraw) }, ic('sparkles', 12), '영상으로 분석'),
    h('button.chip', { type: 'button', onclick: () => importBox(redraw) }, ic('download', 12), '받은 자료 넣기'),
    h('button.chip', { type: 'button', onclick: async () => { const p = await db.put('splans', P.blankPlan()); cur = p.id; redraw(); } }, ic('plus', 12), '빈 기획안')));

  if (!plan) {
    wrap.append(h('div.card', h('div.empty', ic('bulb', 28),
      h('p', '잘된 영상의 링크나 파일을 넣으면 AI가 보고 내 기획을 짜 줘요. 스토리보드 · 촬영 대본 · 자막 · 효과음 · 편집 지시서로 이어져요.'),
      h('div.row', { style: { justifyContent: 'center', gap: '8px', marginTop: '12px', flexWrap: 'wrap' } },
        h('button.btn.pri', { type: 'button', onclick: () => analyzeBox(redraw) }, ic('sparkles', 14), '영상으로 분석'),
        h('button.btn', { type: 'button', onclick: () => importBox(redraw) }, ic('download', 14), '받은 자료 넣기')))),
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
      h('li', '"영상으로 분석"에 유튜브 쇼츠 링크를 붙이거나, 인스타 릴스를 저장한 파일을 넣어요.'),
      h('li', 'AI가 영상을 보고 짠 기획을 확인하고 넣어요.'),
      h('li', '스토리보드에서 컷을 눌러 내 말투로 고쳐요.'),
      h('li', '프롬프터로 보내 촬영하고, 편집실에서 자막과 효과음을 맞춰요.')),
    h('p.faint.tiny', { style: { marginTop: '8px' } }, '뜨는 영상을 앱이 알아서 찾아 주지는 않아요. 인스타 · 틱톡 링크는 앱이 열 수 없어서 저장한 파일로 넣어야 해요. 다른 AI에게 받은 기획은 "받은 자료 넣기"로 넣을 수 있어요.'));
}

/* 앱 안에서 바로 분석: 유튜브 링크(AI가 직접 봄) + 저장한 영상 파일 → 설정의 무료 AI 키로 → 미리 보기 → 넣기
   영상은 분석하는 동안 구글 AI로 보내져요(화면에 알림). 앱 서버에는 아무것도 안 남아요. */
const b64 = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('파일을 읽지 못했어요')); r.readAsDataURL(file); });
const mbOf = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + 'MB';
async function analyzeBox(redraw) {
  const AI = await import('../js/ai.js'); const on = await AI.enabled();
  const about0 = await db.kvGet('sns:about', '');
  modal('영상으로 분석', close => {
    if (!on) return h('div', h('p', '분석에는 무료 AI 키가 필요해요. 설정의 소머AI에서 한 번만 넣으면 돼요.'), h('div.modal-f', h('button.btn.pri', { type: 'button', onclick: () => { close(); go('settings'); } }, '설정으로 가기')));
    const links = area('', 3, { placeholder: '유튜브 쇼츠 · 영상 링크를 한 줄에 하나씩 (3개까지)', maxLength: 1500 });
    const about = input(about0, { placeholder: '예: 20대 자취 요리, 말 없이 손만 나오는 영상', maxLength: 200 });
    const pick = h('input', { type: 'file', accept: 'video/*', multiple: true, hidden: true });
    const fileBox = h('div.stack', { style: { gap: '4px' } }), note = h('div'), out = h('div', { style: { marginTop: '10px' } });
    let files = [], ready = null, running = false;
    const total = () => files.reduce((s, f) => s + f.size, 0);
    const draw = () => {
      clear(fileBox); files.forEach((f, i) => fileBox.append(h('div.row', { style: { gap: '6px', alignItems: 'center' } }, h('span.chip', ic('film', 12), f.name.slice(0, 28), ' · ', mbOf(f.size)), h('button.btn.sm.ghost', { type: 'button', 'aria-label': '빼기', onclick: () => { files.splice(i, 1); draw(); } }, ic('trash', 14)))));
      const L = P.sortLinks(links.value); clear(note);
      const warn = [];
      if (L.file.length) warn.push('인스타 · 틱톡 링크는 앱이 열 수 없어요. 그 영상을 저장해서 아래 "파일 넣기"로 넣어 주세요.');
      if (L.bad.length) warn.push('유튜브가 아닌 링크는 못 읽어요.');
      if (L.yt.length > P.LIMIT.links) warn.push(`링크는 ${P.LIMIT.links}개까지만 봐요. 앞의 ${P.LIMIT.links}개만 써요.`);
      if (total() > P.LIMIT.bytes) warn.push(`파일은 합쳐서 ${mbOf(P.LIMIT.bytes)}까지예요. 지금 ${mbOf(total())}라서 줄여야 해요.`);
      warn.forEach(w => note.append(h('p.small', { style: { color: 'var(--warn,#b7791f)', margin: '4px 0' } }, w)));
      go1.disabled = running || (!L.yt.length && !files.length) || total() > P.LIMIT.bytes;
    };
    pick.onchange = () => { for (const f of pick.files) { if (files.length >= P.LIMIT.files) { toast(`파일은 ${P.LIMIT.files}개까지예요`); break; } if (!/^video\//.test(f.type)) { toast('영상 파일만 넣을 수 있어요'); continue; } files.push(f); } pick.value = ''; draw(); };
    const add = h('button.btn.pri', { type: 'button', style: { display: 'none' }, onclick: async () => { if (!ready) return; const p = await db.put('splans', { ...ready, src: 'ai' }); cur = p.id; close(); toast('기획안을 넣었어요'); redraw(); } }, '넣기');
    const go1 = h('button.btn.pri', { type: 'button', disabled: true, onclick: async () => {
      const L = P.sortLinks(links.value), yt = L.yt.slice(0, P.LIMIT.links); if (!yt.length && !files.length) return;
      running = true; ready = null; add.style.display = 'none'; draw(); clear(out); out.append(h('p.small.muted', h('span.spin'), ' AI가 영상을 보는 중이에요. 영상 길이에 따라 1~2분 걸릴 수 있어요.'));
      try {
        await db.kvSet('sns:about', about.value.trim());
        const sources = [...yt.map(y => ({ url: y.url })), ...files.map(f => ({ url: '', name: f.name.slice(0, 60) }))];
        const parts = [{ text: P.analyzeText(about.value.trim(), sources.length) }, ...yt.map(y => ({ file_data: { file_uri: y.url } }))];
        for (const f of files) parts.push({ inline_data: { mime_type: f.type || 'video/mp4', data: await b64(f) } });
        const r = P.fromAnalysis(await AI.watch(parts), sources);
        clear(out);
        if (!r.ok) { out.append(h('p.small', { style: { color: 'var(--bad)' } }, r.error)); }
        else {
          ready = r.plan; add.style.display = ''; go1.textContent = '다시 분석';
          out.append(h('div.card', h('div', { style: { fontWeight: 700 } }, ready.title), h('div.chips', { style: { margin: '6px 0' } }, h('span.chip.acc', `${ready.cuts.length}컷`), h('span.chip', '약 ' + P.fmtSec(P.totalSec(ready))), h('span.chip', `참고 영상 ${sources.length}개`)),
            ready.hook ? h('p.small', h('b', '첫 3초 '), ready.hook) : null,
            ready.insights.slice(0, 3).map(x => h('p.small.muted', { style: { margin: '2px 0' } }, '· ' + x)),
            ready.limits.length ? h('p.small', { style: { marginTop: '6px' } }, h('b', 'AI가 확인하지 못한 것 '), ready.limits.join(' / ')) : null,
            h('p.faint.tiny', { style: { marginTop: '6px' } }, 'AI가 영상을 보고 쓴 초안이에요. 틀린 곳이 있을 수 있으니 넣은 뒤 스토리보드에서 고쳐 주세요.')));
        }
      } catch (e) { clear(out); out.append(h('p.small', { style: { color: 'var(--bad)' } }, e.message || '분석하지 못했어요')); }
      running = false; draw();
    } }, '분석하기');
    links.addEventListener('input', draw);
    return h('div', field('영상 링크', links), field('인스타 릴스처럼 저장한 영상', h('div', fileBox, h('button.btn.sm', { type: 'button', style: { marginTop: '6px' }, onclick: () => pick.click() }, ic('upload', 14), '파일 넣기'), pick)), field('내 계정은 어떤 계정인가요 (비워도 돼요)', about), note,
      h('p.faint.tiny', '분석하는 동안 영상이 구글 AI로 보내져요. 공개된 영상만 넣어 주세요. 앱 서버에는 남지 않아요.'), out,
      h('div.modal-f', go1, add));
  }, { wide: true });
}

/* Claude 답 붙여넣기 → 미리 보기 → 넣기 (AI가 만든 것은 확인하고 넣음) */
function importBox(redraw) {
  modal('받은 자료 넣기', close => {
    const ta = area('', 9, { placeholder: 'Claude 같은 다른 AI가 준 기획 묶음을 { 부터 } 까지 통째로 붙여넣어 주세요', maxLength: 60000 });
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

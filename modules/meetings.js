import { h, ic, clear, toast, head, modal, form, todayStr, fmtDate, busy, download, confirmBox, pickFile, tile } from '../js/ui.js';
import * as db from '../js/db.js';
import * as store from '../js/store.js';
import * as brain from '../js/brain.js';
import { createRecorder, isMobile, waveEl, fmtSec } from '../js/voice.js';
import { draftCard, summaryView } from '../js/draftcard.js';
import { go, updateBadge } from '../js/app.js';
import * as STT from '../js/stt.js';

import * as LB from '../js/labels.js';
let labF = '';
/* 무료로 시작할 수 있는 AI 회의 기록 서비스 (12/05 확인: 요금·무료 분량은 바뀔 수 있어 숫자는 안 적음) */
export const SERVICES = [
  { name: '클로바노트', url: 'https://clovanote.naver.com/', use: '한국어 대면 회의·통화 녹음' },
  { name: '다글로', url: 'https://daglo.ai/', use: '한국어 받아쓰기·요약' },
  { name: 'tl;dv', url: 'https://tldv.io/', use: '구글 Meet·Zoom 화상 회의' },
  { name: 'Fathom', url: 'https://fathom.video/', use: 'Zoom·Meet·Teams 화상 회의' },
];
export default {
  async render(root, params) {
    if (params[0] === 'new') return newMeeting(root);
    if (params[0]) return detail(root, params[0]);
    const ms = (await db.list('meetings')).sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
    const unconfirmed = ms.filter(m => !m.summaryConfirmed).length;
    const totalMin = Math.round(ms.reduce((s, m) => s + (m.seconds || 0), 0) / 60);
    /* 12/05 하진: 회의록은 외부 서비스를 API로 끌어와 앱 안에서 바로 (22:56·22:58). 받아쓰기·말한 사람 나누기는 Deepgram(서버 함수 meet-stt), 정리는 앱의 AI.
       할 일·일정은 확인 대기함으로. 글로 받은 요약은 "붙여넣기"로도 넣을 수 있음 */
    const inf = await STT.info(), sttOn = inf.on;   /* 12/06 하진: Deepgram 먼저, 크레딧이 끝나면 Gemini·Cloudflare·기기로 알아서 (js/stt.js run) */
    root.append(head('회의록', null, h('button.btn.sm', { type: 'button', onclick: () => paste() }, ic('file', 14), '붙여넣기'), h('a.btn.sm.pri', { href: '#/meetings/new' }, ic('mic', 14), '녹음 시작')),
      h('div.card.mt-svc', h('div.card-h', h('h3', ic('mic'), '앱 안에서 녹음하고 받아쓰기'), h('span.chip' + (sttOn ? '.ok' : ''), inf.dg ? 'Deepgram 연결됨' : inf.cf ? 'Cloudflare 연결됨' : '연결 전')),
        h('p.small.muted', inf.dg ? '녹음하거나 녹음 파일을 올리면 Deepgram이 말한 사람별로 받아쓰고, 할 일과 일정은 확인 대기함으로 가요. 크레딧이 끝나면 무료 받아쓰기(Gemini 등)로 알아서 넘어가요.' : '받아쓰기 서비스(Deepgram)를 연결하기 전이라 지금은 AI·기기 받아쓰기로 해요. 연결하면 말한 사람별로 더 정확하게 나눠 받아써요.')),
      h('div.tiles', { style: { margin: '14px 0' } }, tile('mic', ms.length, '회의'), tile('sparkles', unconfirmed, '요약 확인 전', unconfirmed ? 'warn' : 'ok'), tile('check2', (await db.list('tasks')).filter(t => t.sourceRef && ms.some(m => m.id === t.sourceRef)).length, '회의에서 나온 할 일')));
    const c = h('div.card');
    if (!ms.length) c.append(h('div.empty', '아직 회의록이 없어요. "녹음 시작"을 누르거나 녹음 파일·요약을 넣어 보세요.'));
    c.append(h('div.labels', { style: { marginBottom: '6px' } }, [{ id: '', name: '전체', color: 'var(--line2)' }, ...LB.all()].map(l => h('button.lab' + (labF === l.id ? '.on' : ''), { style: { '--lc': l.color }, onclick: () => { labF = l.id; go('meetings'); } }, h('i'), l.name))));
    for (const m of ms.filter(m => !labF || m.label === labF)) c.append(h('div.li.click', { onclick: () => go('meetings/' + m.id) },
      h('div.ti', { style: { width: '34px', height: '34px', borderRadius: '10px', display: 'grid', placeItems: 'center', background: m.summaryConfirmed ? 'var(--ok-soft)' : 'var(--warn-soft)', color: m.summaryConfirmed ? 'var(--ok)' : 'var(--warn)' } }, ic(m.summaryConfirmed ? 'check' : 'sparkles', 16)),
      h('div.grow', h('div.t', LB.find(m.label) ? h('span.dot', { title: LB.find(m.label).name, style: { background: LB.colorOf(m.label), display: 'inline-block', marginRight: '6px' } }) : null, m.title), h('div.faint.tiny', [fmtDate(m.date || m.createdAt), LB.find(m.label)?.name, m.attendees, m.seconds ? fmtSec(m.seconds) : '', m.project].filter(Boolean).join(' · '))),
      h('div.chips', (m.keywords || []).slice(0, 3).map(k => h('span.chip', '#' + k)))));
    root.append(c);

    function paste() {
      modal('회의 요약 붙여넣기', close => form([{ k: 'title', label: '회의 이름', full: true }, { k: 'date', label: '날짜', type: 'date', default: todayStr() }, { k: 'attendees', label: '참석자 (쉼표로)' }, { k: 'from', label: '어디서 가져왔나요', type: 'select', options: [...SERVICES.map(x => x.name), '직접 적음'], default: SERVICES[0].name }, { k: 'transcript', label: '요약·받아쓴 내용', type: 'textarea', rows: 10, placeholder: '클로바노트, tl;dv 같은 서비스에서 복사한 요약을 그대로 붙여 넣어요' }], {}, async v => {
        if (!String(v.transcript || '').trim()) { toast('요약을 붙여 넣어 주세요'); return false; }
        const m = await db.put('meetings', { ...v, title: v.title || '회의', seconds: 0 });
        close(); const a = await analyze(m); const n = (a.actions || []).length + (a.dates || []).length;
        toast(n ? `할 일·일정 ${n}개를 확인 대기함에 넣었어요` : '요약을 저장했어요. 할 일·일정은 찾지 못했어요', { label: '대기함 보기', fn: () => go('inbox') }); go('meetings/' + m.id);
      }, { submitLabel: '저장하고 나누기' }));
    }
  },
};

async function newMeeting(root) {
  const people = (await db.list('contacts'));
  const title = h('input.in', { placeholder: '회의 이름 (예: 이터니아 회고)', value: '' });
  const att = h('input.in', { placeholder: '참석자 (쉼표로)', list: 'pp' });
  const proj = h('input.in', { placeholder: '프로젝트', list: 'pj' });
  const dl = h('datalist#pp', people.map(p => h('option', { value: p.name })));
  const pj = h('datalist#pj', (await store.projects()).map(p => h('option', { value: p })));
  const ta = h('textarea.in', { rows: 12, placeholder: '녹음을 시작하면 말한 내용이 여기에 글로 쌓여요. 실시간이 안 되는 기기는 녹음한 뒤 AI가 글로 바꿔요. 직접 적어도 돼요.' });
  const sttOn = await STT.on();   /* Deepgram이 켜져 있으면 녹음만 하고, 멈출 때마다 그 조각을 말한 사람별로 받아씀 */
  if (sttOn) ta.placeholder = '녹음을 멈출 때마다 Deepgram이 말한 사람별로 받아써서 여기에 쌓여요. 녹음 파일을 올려도 돼요. 직접 적어도 돼요.';
  const interim = h('div.faint.small', { style: { minHeight: '20px', marginTop: '4px' } });
  const wave = waveEl(40);
  const timer = h('span.mono', '0:00');
  const recBtn = h('button.btn.pri', { style: { minWidth: '130px' } }, ic('mic', 16), '녹음 시작');
  const markBtn = h('button.btn', { disabled: true, title: '지금 이 순간을 중요 표시' }, ic('star', 14), '중요');
  const doneBtn = h('button.btn', ic('check', 14), '끝내고 정리');
  let rec = null, sec = 0, iv = 0, blob = null, base = '';
  const viaDG = async (b, label = '받아쓰는 중이에요') => { interim.textContent = label + '…'; recBtn.disabled = true;
    try { const r = await STT.run(b, { onProgress: p => (interim.textContent = `${label}… ${Math.round(p * 100)}%`) }); const nt = STT.note(r); if (nt) toast(nt); if (r.text) { ta.value = (ta.value.trimEnd() ? ta.value.trimEnd() + '\n' : '') + r.text; ta.scrollTop = ta.scrollHeight; base = ta.value; } else toast('알아들은 말이 없어요.'); }
    catch (e) { toast(e.message); store.logError(e, 'stt-dg'); }
    interim.textContent = ''; recBtn.disabled = false; };

  recBtn.onclick = async () => {
    if (rec?.running) { await stopRec(); return; }
    base = ta.value ? ta.value.trimEnd() + '\n' : '';
    /* 폰은 마이크를 한 곳만 쓸 수 있어 실시간 받아쓰기를 먼저 하고, 안 되면 녹음으로 넘어감 */
    rec = createRecorder({ record: sttOn || !isMobile(), onLevel: v => wave.level(v), onInterim: t => (interim.textContent = t), onText: (full) => { ta.value = base + full; ta.scrollTop = ta.scrollHeight; },
      onState: (s, mode) => { if (s === 'recording' && sttOn) interim.textContent = '녹음하고 있어요. 멈추면 말한 사람별로 받아써요.'; else if (s === 'recording' && mode === 'rec' && isMobile()) interim.textContent = '녹음하고 있어요. 멈추면 글로 바꿔 드려요.'; else if (s === 'denied') toast('마이크가 막혀 있어요. 폰 설정에서 이 앱의 마이크를 허용해 주세요.'); } });
    try { await rec.start(); } catch (e) { toast(e.message); return; }
    recBtn.className = 'btn rec'; recBtn.innerHTML = ''; recBtn.append(ic('stop', 16), '일시정지');
    markBtn.disabled = false;
    iv = setInterval(() => (timer.textContent = fmtSec(++sec)), 1000);
  };
  async function stopRec() {
    const r = await rec.stop(); clearInterval(iv);
    if (r.blob) blob = blob ? new Blob([blob, r.blob], { type: r.blob.type }) : r.blob;
    recBtn.className = 'btn pri'; recBtn.innerHTML = ''; recBtn.append(ic('mic', 16), '이어서 녹음');
    markBtn.disabled = true; interim.textContent = '';
    if (sttOn && r.blob) { if (r.mode === 'live' && r.text) ta.value = base.trimEnd(); await viaDG(r.blob); return; }   /* 기기 실시간 글 대신 Deepgram 글(말한 사람 나눔) */
    if (r.text && r.mode === 'live' && !ta.value.includes(r.text)) { ta.value = base + r.text; }
    if (!r.text && r.blob && r.mode === 'rec') {   /* 실시간으로 못 받아쓴 녹음: 여기서 글로 바꿈 */
      if (r.seconds > 900) { toast('녹음이 길어요. 저장한 뒤 회의 화면에서 "녹음 받아쓰기"를 눌러 주세요.'); return; }
      interim.textContent = '글로 바꾸는 중이에요…'; recBtn.disabled = true;
      try { const t = (await STT.run(r.blob, { onProgress: p => (interim.textContent = `글로 바꾸는 중이에요… ${Math.round(p * 100)}%`) })).text; if (t) { ta.value = base + t; ta.scrollTop = ta.scrollHeight; } else toast('알아들은 말이 없어요.'); }
      catch (e) { toast(e.code === 'no-engine' ? '녹음은 됐어요. 글로 바꾸려면 이 기기에 AI를 연결해 주세요 (설정 › AI 연결).' : '글로 바꾸지 못했어요: ' + e.message); }
      interim.textContent = ''; recBtn.disabled = false;
    }
  }
  markBtn.onclick = () => { ta.value = ta.value.trimEnd() + ` ★[${fmtSec(sec)} 중요] `; base = ta.value; };
  let saved = false;
  doneBtn.onclick = async () => {
    if (rec?.running) await stopRec();
    if (!ta.value.trim() && !blob) { toast('녹음이나 메모가 없어요'); return; }
    busy(doneBtn, true, '정리 중');
    const audioKey = blob ? await db.putBlob(blob) : null;
    const m = await db.put('meetings', { title: title.value.trim() || `${fmtDate(new Date())} 회의`, date: todayStr(), attendees: att.value.trim(), project: proj.value.trim(), transcript: ta.value.trim(), audioKey, seconds: sec });
    saved = true;
    if (m.transcript) await analyze(m);
    go('meetings/' + m.id);
  };
  const upBtn = h('button.btn.sm.ghost', { onclick: async () => { const f = await pickFile('audio/*,video/*'); if (!f) return; blob = f; if (sttOn) { await viaDG(f, '올린 녹음을 받아쓰는 중이에요'); return; } toast('파일을 붙였어요. 저장 후 상세 화면에서 받아쓰기를 눌러 주세요.'); } }, ic('upload', 14), '녹음 파일 올리기');

  root.append(head('새 회의', sttOn ? '녹음을 멈출 때마다 말한 사람별로 받아써요. ★ 버튼으로 중요한 순간을 표시해요.' : '말하는 동안 받아쓰고, ★ 버튼으로 중요한 순간을 표시해요.', h('a.btn.sm.ghost', { href: '#/meetings' }, '목록')),
    h('div.grid.g3', { style: { marginBottom: '12px' } }, title, att, proj), dl, pj,
    h('div.card', h('div.row.between', { style: { marginBottom: '10px' } }, h('div.row', recBtn, markBtn, upBtn), h('div.row', wave, timer)), ta, interim, h('div.modal-f', doneBtn)));
  root.dataset.live = '1';
  // 저장을 안 누르고 화면을 떠나도 녹음과 메모가 사라지지 않게 회의록에 남김
  return () => { clearInterval(iv); delete root.dataset.live; const text = ta.value.trim(); const running = rec?.running;
    if (saved || (!text && !blob && !running)) { if (running) rec.stop(); return; }
    (async () => { try { let b = blob; if (running) { const r = await rec.stop(); if (r.blob) b = b ? new Blob([b, r.blob], { type: r.blob.type }) : r.blob; }
      const audioKey = b ? await db.putBlob(b) : null; await db.put('meetings', { title: (title.value.trim() || `${fmtDate(new Date())} 회의`) + ' (작성 중 저장)', date: todayStr(), attendees: att.value.trim(), project: proj.value.trim(), transcript: text, audioKey, seconds: sec });
      toast('작성 중이던 회의를 회의록에 저장해 뒀어요', { label: '보기', fn: () => go('meetings') }); } catch (e) { store.logError(e, 'meeting-autosave'); } })(); };
}

// 회의 분석 → 요약은 임시(확인 대기), 할 일·일정도 임시
export async function analyze(m) {
  const people = [...(m.attendees || '').split(/[,，\s]+/).filter(Boolean), ...(await db.list('contacts')).map(c => c.name), ...(await store.teammateNames())];
  const FB = await import('../js/feedback.js');
  /* 받아쓰기의 "사람1: "·"김하진: " 같은 말한 사람 머리는 규칙 읽기에서는 떼고 읽음(할 일 제목에 섞이지 않게). AI에는 그대로 줘서 누가 말했는지 참고 */
  const plain = String(m.transcript || '').replace(/^[^:\n]{1,12}:\s*/gm, '');
  const a = await FB.refine(brain.analyzeNotes(plain, { people, base: new Date(m.date || Date.now()) }), plain);
  a.byAI = await (await import('../js/ai.js')).enhance(a, m.transcript || '', { today: (m.date || db.dayOf(new Date())).slice(0, 10), people, meeting: true });
  const stars = [...(m.transcript || '').matchAll(/★\[([\d:]+) 중요\]\s*([^★]{0,120})/g)].map(x => `${x[1]} ${x[2].trim()}`);
  if (stars.length) a.summary = [...stars.map(s => '★ ' + s), ...a.summary];
  await db.patch(m.id, { keywords: a.keywords, summaryDraft: a, summaryConfirmed: false });
  // 이전 임시 항목 정리
  for (const d of await store.drafts()) if (d.sourceRef === m.id) await store.reject(d);
  await store.draft('summary', { title: `${m.title} 요약`, ...a }, { sourceRef: m.id, source: m.transcript, origin: 'meeting', confidence: 0.7 });
  for (const t of a.actions) await store.draft('task', { title: t.title, due: t.due || '', who: t.who || '', priority: 'normal', project: m.project || '', memo: `${m.title}: ${t.src}` }, { source: t.src, sourceRef: m.id, origin: 'meeting', confidence: t.who || t.due ? 0.8 : 0.65 });
  for (const d of a.dates) await store.draft('event', { title: d.title || '후속 일정', date: d.date, start: d.time || '', end: d.end || '', memo: `${m.title}: ${d.src}` }, { source: d.src, sourceRef: m.id, origin: 'meeting', confidence: d.time ? 0.75 : 0.55 });
  updateBadge();
  return a;
}

async function detail(root, id) {
  const m = await db.get(id);
  if (!m || m.deleted) { root.append(h('div.empty', '회의록을 찾을 수 없어요')); return; }
  const s = m.summaryConfirmed ? m.summary : m.summaryDraft;
  const drafts = (await store.drafts()).filter(d => d.sourceRef === id);
  const audio = m.audioKey ? await db.getBlob(m.audioKey) : null;
  const ta = h('textarea.in', { rows: 14 }, m.transcript || '');
  /* 창을 연 사이에 다른 기기에서 받아쓴 글을 고쳤으면 덮어쓰기 전에 물음 (둘 다 남기기가 기본) */
  let seenT = m.transcript || '';
  const keepT = async () => { const cur = await db.get(id); const theirs = (cur && cur.transcript) || '';
    if (cur && theirs !== seenT && theirs !== ta.value && ta.value !== seenT) { const both = await confirmBox('창을 연 사이에 다른 기기에서 이 회의록의 받아쓴 글을 고쳤어요. 둘 다 남길까요? (취소하면 지금 화면의 내용으로 저장해요)', '둘 다 남기기'); if (both) ta.value = ta.value.replace(/\s+$/, '') + '\n\n――― 다른 기기에서 고친 내용 ―――\n' + theirs; }
    else if (cur && theirs !== seenT && ta.value === seenT) ta.value = theirs;   /* 나는 안 고쳤으면 그쪽 내용을 따름 */
    await db.patch(id, { transcript: ta.value }); seenT = ta.value; };
  const saveBtn = h('button.btn.sm', { onclick: async () => { await keepT(); toast('저장했어요'); } }, '저장');
  /* 말한 사람 이름 붙이기: "사람1" → 참석자 이름 (받아쓴 글의 줄 맨 앞만 바꿈) */
  const whoRow = h('div.mt-who');
  const names = (m.attendees || '').split(/[,，]+/).map(x => x.trim()).filter(Boolean);
  function paintWho() {
    const sp = STT.speakers(ta.value); clear(whoRow); whoRow.hidden = !sp.length; if (!sp.length) return;
    whoRow.append(h('span.small.faint', '말한 사람'), ...sp.map(x => { const inp = h('input.in', { placeholder: x + ' 이름', 'aria-label': x + ' 이름', list: 'mt-names' });
      const ok = h('button.btn.sm', { type: 'button', onclick: async () => { const v = inp.value.trim(); if (!v) { inp.focus(); return; } ta.value = STT.rename(ta.value, x, v); await keepT(); toast(`${x}을 ${v}(으)로 바꿨어요`); paintWho(); } }, '바꾸기');
      return h('span.mt-who-i', h('b', x), inp, ok); }), h('datalist#mt-names', names.map(n => h('option', { value: n }))));
  }
  paintWho(); ta.addEventListener('change', paintWho);
  const reBtn = h('button.btn.sm', { onclick: async () => { busy(reBtn, true); await keepT(); await analyze({ ...m, transcript: ta.value }); go('meetings/' + id); } }, ic('refresh', 14), '다시 정리');
  const sttBtn = audio ? h('button.btn.sm', { onclick: async () => {
    busy(sttBtn, true, '받아쓰는 중');
    try { const r = await STT.run(audio, { onProgress: p => (sttBtn.lastChild.textContent = ` ${Math.round(p * 100)}%`) }); const t = r.text; if (t) { ta.value = t; await db.patch(id, { transcript: t }); toast(STT.note(r) || '받아쓰기 끝'); paintWho(); } else toast('알아들은 말이 없어요.'); }
    catch (e) { if (e.code === 'no-engine') toast('글로 바꾸려면 이 기기에 AI를 연결해 주세요 (설정 › AI 연결).'); else { toast('받아쓰기 실패: ' + e.message); store.logError(e, 'stt'); } }
    busy(sttBtn, false);
  } }, ic('wave', 14), '녹음 받아쓰기') : null;

  const sumCard = h('div.card', h('div.card-h', h('h3', ic('sparkles'), '정리', m.summaryConfirmed ? h('span.chip.ok', '확정') : h('span.chip.warn', '확인 전 · 임시')),
    h('div.row', !m.summaryConfirmed && s ? h('button.btn.sm.pri', { onclick: async () => { const d = drafts.find(x => x.kind === 'summary'); if (d) await store.approve(d); else await db.patch(id, { summary: s, summaryConfirmed: true }); updateBadge(); go('meetings/' + id); } }, ic('check', 14), '요약 확정') : null,
      s ? h('button.btn.sm', { onclick: () => editSummary() }, ic('edit', 14), '고치기') : null)),
    s ? summaryView(s) : h('div.empty', '받아쓴 내용이 있으면 정리가 여기 보여요'),
    s?.learnedUsed?.length ? h('div.learned-used', ic('sparkles', 12), '지난 피드백 반영:', s.learnedUsed.map(x => h('span.chip', x))) : null,
    s ? (await import('../js/feedback.js')).widget({ kind: 'summary', ref: id, source: (m.transcript || '').slice(0, 300), shared: !!m.team, onLearn: async () => { await analyze(await db.get(id)); toast('피드백을 반영해서 다시 정리했어요'); go('meetings/' + id); } }) : null);
  const dCard = drafts.filter(d => d.kind !== 'summary').length ? h('div.card', h('div.card-h', h('h3', ic('inbox'), '이 회의에서 나온 임시 항목'), h('span.chip.warn', drafts.filter(d => d.kind !== 'summary').length)), drafts.filter(d => d.kind !== 'summary').map(d => draftCard(d, () => updateBadge()))) : null;

  root.append(head(m.title, [fmtDate(m.date || m.createdAt), m.attendees, m.project, m.seconds ? fmtSec(m.seconds) : ''].filter(Boolean).join(' · '),
    h('button.btn.sm.ghost.fold', { onclick: () => modal('중요도 색', close => form([{ k: 'title', label: '회의 이름', full: true }, { k: 'label', label: '중요도 색', type: 'label', full: true }], m, async v => { await db.patch(id, v); close(); go('meetings/' + id); })) }, h('span.dot', { style: { background: LB.colorOf(m.label) || 'var(--line2)' } }), LB.find(m.label)?.name || '중요도'),
    m.boardId ? h('a.btn.sm', { href: '#/board/' + m.boardId }, ic('share', 14), '마인드맵 열기') : null,
    h('button.btn.sm.ghost.fold', { onclick: exportMd }, ic('download', 14), '내보내기'),
    h('button.btn.sm.ghost.fold', { onclick: copyShare }, ic('copy', 14), '공유용 복사'),
    (await db.get('team-main')) ? h('button.btn.sm' + (m.team ? '.pri' : '.ghost'), { title: '팀원도 이 회의록을 봐요 (녹음 원본은 기기에만)', onclick: async () => { if (m.team) await (await import('../js/sync.js')).unshare(m).catch(() => { }); await db.patch(id, { team: m.team ? '' : 'team-main', by: m.by || (await db.kvGet('name', '')) }); toast(m.team ? '나만 보기로 바꿨어요' : '팀에 공유했어요'); go('meetings/' + id); } }, ic('users', 14), m.team ? '팀 공유 중' : '팀에 공유') : null,
    h('button.btn.sm.ghost.danger', { onclick: async () => { if (await confirmBox('회의록을 지울까요?', '지우기')) { await db.remove(id); go('meetings'); } } }, ic('trash', 14))),
    h('div.grid.g2', h('div.stack', sumCard, dCard), h('div.card', whoRow, h('div.card-h', h('h3', ic('file'), '받아쓴 내용'), h('div.row', sttBtn, reBtn, saveBtn, h('button.btn.sm.ghost', { title: '이 회의 내용을 넣은 프롬프트를 만들어 Claude에 시킬 수 있어요', onclick: async () => { if ((ta.value || '').trim().length < 10) return toast('받아쓴 내용이 있어야 해요'); (await import('../js/helper.js')).toStudio('builtin:pm-minutes', { '회의 내용': ta.value.trim() }); } }, ic('type', 14), '프롬프트로'))), audio ? h('audio', { controls: true, src: URL.createObjectURL(audio), style: { width: '100%', marginBottom: '10px' } }) : null, ta)));

  function editSummary() {
    const cur = s;
    const f = [{ k: 'summary', label: '요약 (줄마다 하나)', type: 'textarea', rows: 5 }, { k: 'decisions', label: '결정사항', type: 'textarea', rows: 3 }, { k: 'questions', label: '질문·고민', type: 'textarea', rows: 3 }, { k: 'keywords', label: '키워드 (쉼표로)', full: true }];
    modal('정리 고치기', close => form(f, { summary: (cur.summary || []).join('\n'), decisions: (cur.decisions || []).join('\n'), questions: (cur.questions || []).join('\n'), keywords: (cur.keywords || []).join(', ') }, async v => {
      const ns = { ...cur, summary: v.summary.split('\n').filter(Boolean), decisions: v.decisions.split('\n').filter(Boolean), questions: v.questions.split('\n').filter(Boolean), keywords: v.keywords.split(/[,，]/).map(x => x.trim()).filter(Boolean) };
      await db.patch(id, { summary: ns, summaryDraft: ns, summaryConfirmed: true, keywords: ns.keywords });
      for (const d of drafts.filter(x => x.kind === 'summary')) await db.patch(d.id, { status: 'approved' });
      updateBadge(); close(); go('meetings/' + id);
    }, { submitLabel: '고쳐서 확정' }));
  }
  function toMd() {
    const L = [`# ${m.title}`, `- 날짜: ${m.date || ''}`, m.attendees ? `- 참석: ${m.attendees}` : '', m.project ? `- 프로젝트: ${m.project}` : '', ''];
    if (s) {
      if (s.keywords?.length) L.push('키워드: ' + s.keywords.map(k => '#' + k).join(' '), '');
      const sec = (t, a, f = x => x) => a?.length && L.push(`## ${t}`, ...a.map(x => '- ' + f(x)), '');
      sec('요약', s.summary); sec('결정사항', s.decisions); sec('할 일', s.actions, a => `${a.title}${a.who ? ' (' + a.who + ')' : ''}${a.due ? ' ~' + a.due : ''}`); sec('질문·고민', s.questions); sec('아이디어', s.ideas);
    }
    return L.filter(x => x !== '').join('\n').replace(/\n## /g, '\n\n## ');
  }
  function exportMd() { download(`${m.title}.md`, toMd() + '\n\n## 원문\n' + (m.transcript || ''), 'text/markdown'); }
  async function copyShare() { try { await navigator.clipboard.writeText(toMd()); toast('복사했어요. 카톡·슬랙에 붙여넣으세요.'); } catch { toast('복사 권한이 없어요'); } }
}

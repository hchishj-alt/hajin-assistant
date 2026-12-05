// 자가 점검 시나리오 — 앱 안(자가 점검 메뉴)과 개발용 node 테스트가 같이 씀.
// 기준일: 2026-11-19 (목) 오전 10시
import * as B from './brain.js';
import { isWhere } from './where.js';
import * as PS from './prompts.js';
import * as DM from './dm.js';
import * as CH from './chat.js';
import * as RM from './room.js';
import * as ES from './emoset.js';
import { dayOf, clockOf, whenShort } from './db.js';
import * as V from './video.js';
import * as SY from './sync.js';
import * as AC from './acts.js';
import * as GR from './gripe.js';
import * as SCK from './selfcheck.js';
import * as WK from './weekly.js';
import * as SCP from './scope.js';
import * as PF from './projform.js';
import * as TS from './toolsave.js';
export const BASE = new Date(2026, 10, 19, 10, 0, 0);

export const CASES = [
  // [입력, 기대 kind, 기대 필드 일부]
  ['내일 오후 3시 이터니아 팀 회의', 'event', { date: '2026-11-20', start: '15:00' }],
  ['다음주 화요일까지 협찬 초대장 보내기', 'task', { due: '2026-11-24' }],
  ['점심 김밥 8500원', 'expense', { amount: 8500, category: '식비' }],
  ['어도비 구독 3만7천원 결제', 'expense', { amount: 37000, category: '소프트웨어' }],
  ['택시 12,300원 법인카드', 'expense', { amount: 12300, category: '교통', pay: '법인카드' }],
  ['김민서 010-1234-5678 디자이너', 'contact', { name: '김민서', phone: '010-1234-5678' }],
  ['11/25 2시~4시 홍대 스튜디오 촬영', 'event', { date: '2026-11-25', start: '14:00', end: '16:00' }],
  ['금요일 7시 저녁 약속', 'event', { date: '2026-11-20', start: '19:00' }],
  ['모레 오전 10시 반 교수님 면담', 'event', { date: '2026-11-21', start: '10:30' }],
  ['12월 3일 포트폴리오 마감', 'task', { due: '2026-12-03' }],
  ['3일 후 인쇄소 연락하기', 'task', { due: '2026-11-22' }],
  ['https://behance.net/gallery/1 미니멀 포스터 레퍼런스', 'reference', { url: 'https://behance.net/gallery/1' }],
  ['피그마 정리 2시간 작업했음', 'timelog', { minutes: 120 }],
  ['릴스로 전시 비하인드 찍어서 올리기', 'sns', { platform: '인스타그램' }],
  ['도록 표지에 하늘색 그라데이션 넣으면 어떨까', 'idea', {}],
  ['예비창업패키지 지원사업 12/10 마감', 'grant', { deadline: '2026-12-10' }],
  ['링커리어 삼성 대학생 광고 공모전 12월 20일 마감 팀 4명까지', 'act', { title: '삼성 대학생 광고 공모전', due: '2026-12-20', part: 'both', teamMax: 4, who: 'univ' }],
  ['갤럭시 서포터즈 7기 모집 11/30까지', 'act', { type: 'supporters', due: '2026-11-30' }],
  ['공모전 기획서 금요일까지 써야함', 'task', { due: '2026-11-20' }],
  ['오늘 일정 보여줘', 'query', {}],
  ['이번 달 지출 얼마야', 'query', {}],
  ['다음 주 수요일 2시 반 줌 미팅', 'event', { date: '2026-11-25', start: '14:30' }],
  ['저녁 8시 운동', 'event', { date: '2026-11-19', start: '20:00' }],
];
export const MEETING = `음 일단 오늘 회의는 졸업전시 회고랑 다음 프로젝트 방향 정하는 거였는데 그 다음으로 창훈이가 발표자료 다음주 월요일까지 정리하기로 했고요 예진님이 협력사에 감사 메일 보내주세요 그리고 우리 다음 프로젝트는 모바일 게임으로 가기로 결정했습니다 예산은 아직 미정이라 고민이에요 민서가 레퍼런스 조사해서 금요일까지 공유하기로 했어요 다음 회의는 11월 26일 오후 2시에 하자`;
export const MEETING_EXPECT = { decisions: 1, actionsMin: 3, who: ['창훈', '예진', '민서'], dateOf26: '2026-11-26' };

export function run() {
  const results = [];
  for (const [input, kind, fields] of CASES) {
    const r = B.interpret(input, { base: BASE, people: ['최민서', '안서연'] })[0];
    const fails = [];
    if (!r) fails.push('해석 없음');
    else {
      if (r.kind !== kind) fails.push(`종류 ${r.kind} (기대 ${kind})`);
      for (const [k, v] of Object.entries(fields)) if (String(r.data?.[k]) !== String(v)) fails.push(`${k}=${r.data?.[k]} (기대 ${v})`);
    }
    results.push({ group: '한 줄 이해', name: input, ok: !fails.length, detail: fails.join(', ') || `${r.kind} ✓` });
  }
  const a = B.analyzeNotes(MEETING, { base: BASE, people: ['창훈', '예진', '민서'] });
  results.push({ group: '회의 정리', name: '결정사항 찾기', ok: a.decisions.length >= MEETING_EXPECT.decisions, detail: `${a.decisions.length}개` });
  results.push({ group: '회의 정리', name: '할 일 찾기', ok: a.actions.length >= MEETING_EXPECT.actionsMin, detail: `${a.actions.length}개: ${a.actions.map(x => x.title).join(' / ')}` });
  const whoFound = MEETING_EXPECT.who.filter(w => a.actions.some(x => x.who === w));
  results.push({ group: '회의 정리', name: '담당자 찾기', ok: whoFound.length === MEETING_EXPECT.who.length, detail: whoFound.join(', ') });
  results.push({ group: '회의 정리', name: '후속 일정 찾기', ok: a.dates.some(d => d.date === MEETING_EXPECT.dateOf26 && d.time === '14:00'), detail: a.dates.map(d => `${d.date} ${d.time || ''}`).join(', ') });
  results.push({ group: '회의 정리', name: '요약 길이', ok: a.summary.length >= 2 && a.summary.length <= 6, detail: `${a.summary.length}줄` });
  results.push({ group: '회의 정리', name: '키워드 품질', ok: a.keywords.every(k => !/(는데|어요|세요|했고)$/.test(k)) && a.keywords.length >= 4, detail: a.keywords.join(', ') });
  { const P = ['제일 성수 팝업', '아모레 쿠션 팝업', '아모레 프리오픈', '루미에 팝업'];
    const m = B.minutes('아모레 쿠션 킥오프 회의록\n- 예산 1억 2천, 기간 3주\n- 민서: 굿즈 후보 3개 다음주 금요일까지\n- 서연: 견적서 다음주 화요일까지\n- 하진: 예약 페이지 와이어프레임 11월 30일까지\n- 다음 회의 12월 1일 오후 2시', { base: BASE, people: ['최민서', '안서연'], projects: P, me: ['하진'] });
    const it = (m?.items || []).map(x => `${x.kind}:${x.data.title}:${x.data.who ?? ''}:${x.data.due || x.data.date || ''}`);
    results.push({ group: '회의록 붙여넣기', name: '담당·마감·프로젝트', ok: !!m && m.project === '아모레 쿠션 팝업' && it[0] === 'task:굿즈 후보 3개:민서:2026-11-27' && it[1] === 'task:견적서:서연:2026-11-24' && it[2] === 'task:예약 페이지 와이어프레임::2026-11-30' && m.items[3]?.kind === 'event' && m.notes.length === 1, detail: it.join(' / ') });
    const g = s2 => B.projectGuess(s2, P).name;
    results.push({ group: '프로젝트 묶기', name: '이름 일부만 말해도', ok: g('루미에 포스터') === '루미에 팝업' && g('제일기획 PT') === '제일 성수 팝업' && g('제일 급한 일') === '' && g('아모레 견적서') === '' && B.projectGuess('아모레 견적서', P, '아모레 프리오픈').name === '아모레 프리오픈', detail: [g('루미에 포스터'), g('제일기획 PT'), g('제일 급한 일') || '(없음)', g('아모레 견적서') || '(둘이라 안 정함)'].join(' / ') }); }
    { const yes = ['할일로 쓴거 왜 할일에 없는지?', '방금 적은 일정 어디 갔어', '아까 말한 거 왜 안 보여', '캘린더에 왜 안 떠', '확정했는데 할 일에 없어', '저장 됐어?', '메모 사라졌어'];
      const no = ['오늘 할 일 없어?', '금요일 약속 안 돼', '내일 일정 없지?', '할 일 없어서 심심해', '아까 말한 견적서 금요일까지 보내야 해', '영수증 못 찾겠어서 재발급 받아야 해', '저장해줘'];
      const bad = [...yes.filter(x => !isWhere(x)), ...no.filter(x => isWhere(x))];
      results.push({ group: '어디 갔는지 묻기', name: '“왜 할 일에 없어?”를 알아듣고, 평범한 말과 헷갈리지 않음', ok: !bad.length, detail: bad.length ? '틀림: ' + bad.join(' / ') : `${yes.length + no.length}문장` }); }
  const refs = B.recommendRefs('게임 UI 파스텔 미니멀 인벤토리 화면');
  { // 말로 화면 이동
    const nv = t => { const r = B.interpret(t, {}); return r.length === 1 && r[0].kind === 'nav' ? (r[0].data.q ? 'prompts?' + r[0].data.q : r[0].data.make ? 'prompts/make' : B.navTo(r[0].data.to)) : r.map(x => x.kind).join('+') || '-'; };
    const cases = [['회의록', 'meetings'], ['기획 보드', 'plan'], ['자가 점검', 'health'], ['메신저 열어줘', 'talk'], ['프롬프트 스튜디오 열어 줘', 'prompts'], ['지원사업 열어줘', 'radar'], ['설정으로 가줘', 'settings'], ['오늘 화면으로', 'today'], ['견적 프롬프트 보여줘', 'prompts?견적'], ['시안 피드백 프롬프트 쓸래', 'prompts?시안 피드백'], ['프롬프트 만들어줘', 'prompts/make'], ['설정 화면 보여줘', 'settings'], ['캘린더 화면 보여줘', 'calendar'], ['할 일 화면 보여줘', 'tasks'], ['회의록 화면으로 가줘', 'meetings'], ['꾸미기 화면 좀 열어줄래?', 'look'], ['메신저로 이동해줘', 'talk'], ['비용 화면을 보여줘', 'money']];
    const bad = cases.filter(([t, want]) => nv(t) !== want);
    results.push({ group: '화면 이동', name: '메뉴 이름을 말하면 그 화면으로 (예전엔 "회의록"이 오늘 화면으로 갔음)', ok: !bad.length, detail: bad.length ? '틀림: ' + bad.map(([t, w]) => `${t} → ${nv(t)} (기대 ${w})`).join(' / ') : `${cases.length}/${cases.length}` });
    const keep = [['오늘', 'nav'], ['구매', 'nav'], ['점심 9000원', 'nav'], ['내일 3시 회의', 'nav'], ['프롬프트 스튜디오에 견적 틀 저장', 'nav'], ['일정 보여줘', 'nav'], ['오늘 할 일 보여줘', 'nav'], ['민서 일정 보여줘', 'nav'], ['비용 보여줘', 'nav'], ['회의록 보여줘', 'nav']].filter(([t]) => B.interpret(t, {}).some(x => x.kind === 'nav'));
    results.push({ group: '화면 이동', name: '평범한 말을 이동으로 잘못 읽지 않음', ok: !keep.length, detail: keep.length ? '틀림: ' + keep.map(x => x[0]).join(' / ') : '10/10' });
    { // 자정 넘어 끝낸 일이 "오늘"로 세어지는지 (저장은 UTC 글자라 앞 10글자를 자르면 하루 어긋남)
      const late = new Date(2026, 10, 21, 0, 30).toISOString(), noon = new Date(2026, 10, 21, 12, 0).toISOString();
      const ok = dayOf(late) === '2026-11-21' && dayOf(noon) === '2026-11-21' && dayOf('2026-11-21') === '2026-11-21' && dayOf('') === '' && dayOf(new Date(2026, 0, 1, 0, 5)) === '2026-01-01';
      results.push({ group: '날짜', name: '저장된 시각을 이 기기 날짜로 읽음 (자정~아침에 하루 어긋나지 않음)', ok, detail: ok ? '5/5' : `${dayOf(late)} / ${dayOf(noon)}` }); }
    { // 쪽지·회의 말풍선의 시:분도 이 기기 시간으로 (UTC 글자의 11~16번째 글자를 자르면 9시간 어긋남)
      const t = new Date(2026, 10, 21, 0, 30), old = new Date(2026, 10, 18, 23, 50), now = new Date(2026, 10, 21, 9, 0);
      const got = [clockOf(t.toISOString()), whenShort(t.toISOString(), now), whenShort(old.toISOString(), now), clockOf(''), clockOf('x'), whenShort(null)];
      results.push({ group: '날짜', name: '저장된 시각의 시:분도 이 기기 시간으로 (오늘 것은 시:분, 지난 것은 월/일)', ok: got.join('|') === '00:30|00:30|11/18|||', detail: got.join(' | ') }); }
  }
  { // 곧 울릴 알림, 비워 둘 시간, 제목 군말
    const base = new Date(2026, 10, 20, 14, 0), cx = { base, people: ['김하진', '최민서', '안서연'], projects: ['가을 팝업', '루미에'] }; const one = t => B.interpret(t, cx)[0] || { data: {} };
    const a = one('10분 뒤에 알려줘'), b2 = one('30분 뒤에 전화하라고 알려줘'), c = one('1시간 반 뒤 회의 준비 알림'), d = one('10분 뒤 미팅');
    results.push({ group: '알림 말', name: '"10분 뒤에 알려줘"는 그때 울리는 일정으로', ok: a.kind === 'event' && a.data.start === '14:10' && a.data.remind === 0 && a.data.title === '알림' && b2.data.start === '14:30' && b2.data.title === '전화' && c.data.start === '15:30' && c.data.title === '회의 준비' && d.kind === 'event' && d.data.title === '미팅' && d.data.start === '14:10', detail: [a, b2, c, d].map(x => `${x.kind} ${x.data.start} ${x.data.title}`).join(' / ') });
    const e = one('수요일 오전은 비워둬'), f = one('책상 비워둬');
    results.push({ group: '알림 말', name: '"수요일 오전은 비워둬"는 그 시간을 잡아 두는 일정, "책상 비워둬"는 아님', ok: e.kind === 'event' && e.data.date === '2026-11-25' && e.data.start === '09:00' && e.data.end === '12:00' && f.kind !== 'event', detail: `${e.kind} ${e.data.date} ${e.data.start}~${e.data.end} / ${f.kind}` });
    const g = one('영수증 정리 금요일에 하자'), h2 = one('사무실 월세 80만원 매달 5일'), i = one('세금계산서 발행 루미에 550만원'), j = one('내일 아침 9시에 깨워줘'), k = one('오늘 뭐 했는지 정리');
    results.push({ group: '알림 말', name: '제목 군말 다듬기, 세금계산서 발행은 받을 돈, "뭐 했는지 정리"는 묻는 말', ok: g.data.title === '영수증 정리' && h2.data.title === '사무실 월세' && i.kind === 'income' && /루미에/.test(i.data.title) && j.data.title === '일어나기' && k.kind === 'query', detail: [g.data.title, h2.data.title, i.kind + ' ' + i.data.title, j.data.title, k.kind].join(' / ') });
  }
  { // 시각이 있는 약속, 낸 사람, 안 들어온 돈
    const cx = { base: new Date(2026, 10, 20, 14, 0), people: ['김하진', '최민서', '안서연'], projects: ['가을 팝업', '루미에'] }; const one = t => B.interpret(t, cx)[0] || { data: {} };
    const a = one('인쇄 감리 목요일 2시 파주'), b2 = one('포스터 인쇄 맡기기 목요일 2시까지'), c = one('목요일 2시까지 견적서 보내기');
    results.push({ group: '약속과 할 일', name: '"인쇄 감리 목요일 2시 파주"는 약속, "…2시까지 보내기"는 할 일', ok: a.kind === 'event' && a.data.start === '14:00' && b2.kind === 'task' && c.kind === 'task', detail: [a, b2, c].map(x => x.kind).join(' / ') });
    const d = one('굿즈 샘플비 15만원 서연이가 냄'), e = one('오로라 계약금 아직 안 들어왔어'), f = one('오로라 계약금 300만원 들어왔어');
    results.push({ group: '약속과 할 일', name: '낸 사람은 제목에서 빼 메모로, "아직 안 들어왔어"는 받을 돈을 보는 말', ok: d.kind === 'expense' && d.data.title === '굿즈 샘플비' && /안서연/.test(d.data.memo || '') && e.kind === 'query' && f.kind === 'income', detail: `${d.data.title} (${d.data.memo}) / ${e.kind} / ${f.kind}` });
    const g = one('루미에 촬영 다음 주 수요일 오전 10시 성수 스튜디오'), h2 = one('내일 2시 강남역 스타벅스 미팅');
    results.push({ group: '약속과 할 일', name: '맨 뒤에 온 곳("…성수 스튜디오", "…파주")과 가게 이름을 곳으로', ok: g.data.place === '성수 스튜디오' && g.data.title === '루미에 촬영' && a.data.area === '파주' && a.data.title === '인쇄 감리' && h2.data.place === '강남역 스타벅스', detail: `${g.data.title} @ ${g.data.place} / ${a.data.title} @ ${a.data.area} / ${h2.data.title} @ ${h2.data.place}` });
    const n1 = one('포스터 시안 B안으로 확정'), n2 = one('서연이한테 견적서 보내달라고 해줘');
    results.push({ group: '약속과 할 일', name: '정한 것은 "결정" 메모로, "○○한테 ~달라고 해줘"는 그 사람 할 일로', ok: n1.kind === 'note' && n1.data.title === '결정: 포스터 시안 B안' && (n1.data.tags || []).includes('결정') && n2.kind === 'task' && n2.data.title === '견적서 보내기' && /서연/.test(n2.data.who || ''), detail: `${n1.kind} ${n1.data.title} / ${n2.kind} ${n2.data.title} (${n2.data.who})` });
    { const all = t => B.interpret(t, cx); const m0 = all('점심 만이천원이랑 커피 오천원'), m1 = all('점심 9000원이랑 커피 4500원 서연이가 냄'), m2 = all('어제 택시 12000원 썼고 오늘 커피 4500원'), m3 = all('오로라 계약금 300만원, 잔금 200만원'), m4 = all('A3 포스터 100장 45000원, 명함 200장 12000원');
      results.push({ group: '묶어서 말하기', name: '금액 두 개는 두 건으로 (한글 금액도, 낸 사람·날짜·거래처는 같이 따라감), 가격표는 그대로 한 건', ok: m0.length === 2 && m0[0].data.amount === 12000 && m0[1].data.amount === 5000 && m1.length === 2 && m1[0].data.amount === 9000 && m1[1].data.amount === 4500 && /서연/.test(m1[0].data.memo || '') && m2.length === 2 && m2[0].data.date === '2026-11-19' && m2[1].data.date === '2026-11-20' && m3.length === 2 && m3[1].kind === 'income' && m3[1].data.title === '오로라 잔금' && m4.length === 1, detail: [m0, m1, m2, m3, m4].map(x => x.map(y => `${y.data.title} ${y.data.amount}`).join(' + ')).join(' / ') });
      { const n1 = all('이번 달 인건비 민서 80만원 서연 80만원'), n2 = all('촬영 소품 대여 5만원 보증금 10만원'), n3 = one('법카로 회의 다과 23,500원'), n4 = all('오전에 은행 가고 오후에 세무사 상담'), n5 = one('내일 3시 편집 회의'), n6 = one('수요일 3시 강남역 미팅');
        results.push({ group: '묶어서 말하기', name: '쉼표 없이 이어 쓴 금액, 머리말 따라가기, "오전에 … 오후에 …", "편집 회의"의 편집은 곳이 아님', ok: n1.length === 2 && /인건비 서연/.test(n1[1].data.title) && n2.length === 2 && n2[1].data.title === '촬영 소품 보증금' && n3.data.title === '회의 다과' && n3.data.pay === '법인카드' && n4.length === 2 && n4[1].kind === 'event' && n4[1].data.date === '2026-11-20' && n5.data.title === '편집 회의' && !n5.data.place && n6.data.place === '강남역', detail: `${n1.map(x => x.data.title).join(' + ')} / ${n2.map(x => x.data.title).join(' + ')} / ${n3.data.title} / ${n4.map(x => x.kind).join('+')} / ${n5.data.title} / ${n6.data.place}` }); }
      { const c1 = all('오늘 회의에서 로고는 B안으로 하고 포스터는 다음 주 금요일까지 민서가 하기로 했어'), c2 = all('회의실 예약하고 금요일까지 자료 준비'), c3 = all('내일 3시 미팅하고 회식');
        results.push({ group: '묶어서 말하기', name: '회의에서 정한 것과 맡은 일을 한 문장으로, "~하고 ~까지"는 할 일 둘, "미팅하고 회식"은 그대로 하나', ok: c1.length === 2 && c1[0].kind === 'note' && c1[0].data.title === '결정: 로고 → B안' && c1[1].kind === 'task' && c1[1].data.title === '포스터' && /민서/.test(c1[1].data.who) && c1[1].data.due === '2026-11-27' && c2.length === 2 && c2[0].data.title === '회의실 예약' && c2[1].data.due === '2026-11-27' && c3.length === 1, detail: [c1, c2, c3].map(x => x.map(y => `${y.kind} ${y.data.title}`).join(' + ')).join(' / ') }); }
      { const k1 = all('회의록: 로고 B안 확정, 포스터 민서 금요일까지'), k2 = one('세무사 상담 예약 전화하기 02-555-1234'), k3 = one('김대표 010-1234-5678');
        results.push({ group: '묶어서 말하기', name: '"회의록: A 확정, B 민서 금요일까지"는 결정 메모와 할 일로, 번호가 있어도 "전화하기"는 할 일', ok: k1.length === 2 && k1[0].kind === 'note' && k1[0].data.title === '결정: 로고 B안' && k1[1].kind === 'task' && k1[1].data.title === '포스터' && k2.kind === 'task' && k3.kind === 'contact', detail: `${k1.map(x => x.kind + ' ' + x.data.title).join(' + ')} / ${k2.kind} / ${k3.kind}` }); }
      { const b1 = one('통장 잔액 320만원'), b2 = one('어도비 구독 월 6만2천원 매달 3일 결제'), b3 = one('세금계산서 오로라 330만원 발행 완료'), b4 = one('담주수욜까지시안'), b5 = one('커피 4.5천원'), b6 = one('#FF5733 메인 컬러로 확정');
        results.push({ group: '약속과 할 일', name: '잔액은 쓴 돈이 아님, "구독 월 6만2천원", 세금계산서 발행은 받을 돈, 붙여 쓴 말, 소수 금액, 결정에는 늘 #결정', ok: b1.kind === 'note' && b2.kind === 'expense' && b2.data.title === '어도비 구독' && b2.data.amount === 62000 && b3.kind === 'income' && b3.data.from === '오로라' && b4.kind === 'task' && b4.data.title === '시안' && b5.data.amount === 4500 && (b6.data.tags || []).includes('결정'), detail: `${b1.kind} / ${b2.data.title} ${b2.data.amount} / ${b3.kind} ${b3.data.from} / ${b4.data.title} / ${b5.data.amount} / ${(b6.data.tags || []).join(',')}` }); }
      { const v1 = one('민서야 내일까지 시안 좀 부탁해'), v2 = one('서연아 회의록 정리해줘 금요일까지'), v3 = one('하진이 내일 3시 오로라 미팅 감'), v4 = one('우리 다음 주에 회식하자'), v5 = one('내일 비 온대'), v6 = one('민서가 내일 2시 치과');
        results.push({ group: '약속과 할 일', name: '"민서야 … 부탁해"는 민서 할 일, "하진이 … 미팅 감"·"우리 … 회식하자" 제목 다듬기, "내일 비 온대"는 그냥 하는 말', ok: v1.kind === 'task' && /민서/.test(v1.data.who) && v1.data.title === '시안' && v2.kind === 'task' && /서연/.test(v2.data.who) && v2.data.title === '회의록 정리' && v2.data.due === '2026-11-27' && v3.data.title === '오로라 미팅' && /하진/.test(v3.data.who || '') && v4.data.title === '회식' && v5.kind === 'talk' && v6.data.place === '치과', detail: `${v1.data.who} ${v1.data.title} / ${v2.data.who} ${v2.data.title} / ${v3.data.title} (${v3.data.who}) / ${v4.data.title} / ${v5.kind} / ${v6.data.place}` }); }
      { const t1 = one('다음 달 첫째 주 월요일 킥오프'), t2 = one('이번 달 말일까지 정산'), t3 = one('크리스마스에 팝업 오픈'), t4 = one('크리스마스 선물 사기'), t5 = one('12/24 크리스마스 파티'), t6 = one('내년 1월 2일 시무식 10시'), t7 = one('한글날에 전시 보러 가기');
        results.push({ group: '약속과 할 일', name: '"다음 달 첫째 주", "말일까지", 때로 쓴 "크리스마스에"만 날짜로, "내년 1월 2일", 지난 기념일은 내년', ok: (t1.data.due || t1.data.date) === '2026-12-07' && t2.data.due === '2026-11-30' && t2.data.title === '정산' && t3.data.date === '2026-12-25' && t3.data.title === '팝업 오픈' && t4.data.title === '크리스마스 선물 사기' && !t4.data.due && t5.data.date === '2026-12-24' && t6.data.date === '2027-01-02' && t6.data.title === '시무식' && t7.data.date === '2027-10-09', detail: `${t1.data.due || t1.data.date} / ${t2.data.title} ${t2.data.due} / ${t3.data.date} / ${t4.data.title} / ${t5.data.date} / ${t6.data.title} ${t6.data.date} / ${t7.data.date}` }); }
      { const w1 = all('평일 오전 9시 출근'), w2 = all('주말마다 팝업 지원'), w3 = one('내일부터 모레까지 워크숍'), w4 = one('다음 주 내내 촬영'), w5 = one('이번 주말 촬영');
        results.push({ group: '약속과 할 일', name: '"평일 9시"는 월~금 되풀이, "주말마다"는 토·일, "내일부터 모레까지"·"다음 주 내내"는 기간', ok: w1.length === 5 && w1.every(x => x.data.repeat === 'weekly' && x.data.title === '출근') && w2.length === 2 && w2[0].data.title === '팝업 지원' && w3.kind === 'event' && w3.data.date === '2026-11-21' && w3.data.endDate === '2026-11-22' && w4.data.date === '2026-11-23' && w4.data.endDate === '2026-11-27' && w4.data.title === '촬영' && w5.data.date === '2026-11-21' && !w5.data.repeat, detail: `${w1.length}건 / ${w2.length}건 / ${w3.data.date}~${w3.data.endDate} / ${w4.data.date}~${w4.data.endDate} / ${w5.data.date}` }); }
      { const l1 = all('할 일: 로고 수정, 포스터 인쇄, 견적서 발송'), l2 = all('내일 할 일 로고 수정이랑 포스터 인쇄'), l3 = all('1. 로고 수정 2. 포스터 인쇄 3. 견적서 발송'), l4 = all('로고 수정 → 포스터 인쇄 → 납품'), l5 = all('할 일: 포스터 수정, 금요일까지'), l6 = all('할 일: 민서랑 미팅 준비'), l7 = one('할 일 뭐 있어?');
        results.push({ group: '묶어서 말하기', name: '늘어놓은 할 일은 하나씩 (쉼표, 이랑, 번호, 화살표), 마감만 따로 쓴 것·사람 이름은 안 나눔', ok: l1.length === 3 && l1.every(x => x.kind === 'task') && l2.length === 2 && l2.every(x => x.data.due === '2026-11-21') && l2[0].data.title === '로고 수정' && l3.length === 3 && l3[0].data.title === '로고 수정' && l4.length === 3 && l4[2].data.title === '납품' && l5.length === 1 && l5[0].data.due === '2026-11-27' && l6.length === 1 && l7.kind === 'query', detail: [l1, l2, l3, l4, l5, l6].map(x => x.length).join(' / ') + ' / ' + l7.kind }); }
      { const o1 = all('민서 할 일: 포스터, 리플렛'), o2 = one('할 일 추가: 견적서'), o3 = all('내일 10시 치과 가고 2시 오로라 미팅'), o4 = one('오늘 할 일 다 했어'), o5 = one('해야 할 일이 너무 많아');
        results.push({ group: '묶어서 말하기', name: '"민서 할 일: A, B"는 민서 할 일 둘, "10시 … 가고 2시 …"는 일정 둘, "할 일 다 했어"·"너무 많아"는 적지 않고 답함', ok: o1.length === 2 && o1.every(x => /민서/.test(x.data.who)) && o2.data.title === '견적서' && o3.length === 2 && o3[0].data.start === '10:00' && o3[1].data.start === '14:00' && o3[1].data.date === '2026-11-21' && o4.kind === 'query' && o5.kind === 'query', detail: `${o1.map(x => x.data.who + ' ' + x.data.title).join(' + ')} / ${o2.data.title} / ${o3.map(x => x.data.start).join('+')} / ${o4.kind} / ${o5.kind}` }); }
      { const w1 = all('화요일 목요일 2시 수업'), w2 = all('월요일 화요일 출장'), w3 = one('내일 휴가'), w4 = one('민서 내일 휴가'), w5 = one('민서 휴가'), w6 = one('내일 휴가자'), w7 = one('매주 화요일 요가'), w8 = all('월 수 금 9시 스탠드업'), w9 = all('화요일, 목요일 요가'); const late = new Date('2026-11-20T19:50:00+09:00'), lt = q => B.interpret(q, { base: late, people: [], projects: [] })[0], t1 = lt('3시 미팅'), t2 = lt('오늘 3시 미팅'), t3 = lt('3시에 미팅했어'), t4 = lt('이따 9시 통화'), t5 = lt('밤 10시 통화');
        results.push({ group: '묶어서 말하기', name: '띄어 쓴 요일(쉼표·낱자 셋 포함)은 요일마다 하나씩, "매주 화요일 요가"는 시간이 없어도 되풀이 일정, 날 없이 말한 지난 시각은 내일(지난 일을 적는 말은 오늘), 이어진 날의 출장은 되풀이 없이 한 줄, "내일 휴가"는 묻는 말이 아니라 쉬는 날', ok: w1.length === 2 && w1[0].data.date === '2026-11-24' && w1[1].data.date === '2026-11-26' && w1[0].data.title === '수업' && w2.length === 1 && w2[0].data.endDate === '2026-11-24' && !w2[0].data.repeat && w3.kind === 'event' && w4.kind === 'event' && /민서/.test(w4.data.who || '') && w5.kind === 'query' && w6.kind === 'query' && w7.kind === 'event' && w7.data.repeat === 'weekly' && w7.data.title === '요가' && w8.length === 3 && w8[0].data.title === '스탠드업' && w9.length === 2 && w9[1].data.title === '요가' && t1.data.date === '2026-11-21' && t2.data.date === '2026-11-20' && t3.data.date === '2026-11-20' && t4.data.date === '2026-11-20' && t4.data.start === '21:00' && t4.data.title === '통화' && t5.data.date === '2026-11-20', detail: `${w1.map(x => x.data.date).join('+')} / ${w2.map(x => x.data.date + '~' + x.data.endDate + ' ' + (x.data.repeat || '한 번')).join('+')} / ${[w3, w4, w5, w6].map(x => x.kind).join(' ')}` }); }
      const p1 = all('민서는 포스터, 서연이는 견적서 금요일까지'), e1 = one('모레 오전 10시에 성수에서 루미에 대표님이랑 굿즈 샘플 보면서 미팅하기로 했어');
      results.push({ group: '묶어서 말하기', name: '"민서는 A, 서연이는 B 금요일까지"는 두 사람 할 일에 같은 마감, "…하기로 했어"는 제목에서 뗌', ok: p1.length === 2 && p1[0].data.title === '포스터' && p1[1].data.title === '견적서' && p1[0].data.due === '2026-11-27' && p1[1].data.due === '2026-11-27' && e1.kind === 'event' && e1.data.title === '굿즈 샘플 보면서 미팅', detail: p1.map(x => `${x.data.who} ${x.data.title} ${x.data.due}`).join(' + ') + ' / ' + e1.data.title });
      /* 대외활동 (v1.54.0) */
      { const P = AC.PROFILE, d0 = '2026-11-19';
        const a1 = { ...AC.parse('서울시 청년 영상 공모전 접수기간: 2026.11.01 ~ 2026.12.15 서울 거주 만 19세~39세 청년 개인 또는 팀(최대 3인) 총상금 1,000만원', BASE) }, a2 = AC.parse('충주시 로고 디자인 공모전 충주시민 누구나 1/10까지 개인만', BASE), a3 = AC.parse('부산 거주 대학생 3~5인 팀 필수 12월 31일 마감', BASE), a4 = AC.parse('전국 고등학생 수학 경시대회 12월 5일까지', BASE);
        results.push({ group: '대외활동', name: '공고 글에서 마감·인원·대상·지역을 읽음 (팀 가능 3명, 개인만, 팀 필수 3~5명, 청소년만)', ok: a1.due === '2026-12-15' && a1.start === '2026-11-01' && a1.part === 'both' && a1.teamMax === 3 && a1.who === 'youth' && a1.region === '서울' && a2.part === 'solo' && a2.who === 'anyone' && a2.region === '충주' && a2.due === '2027-01-10' && a3.part === 'team' && a3.teamMin === 3 && a3.teamMax === 5 && a3.region === '부산' && a4.who === 'teen', detail: JSON.stringify([a1, a2, a3, a4]).slice(0, 300) });
        const m1 = AC.rank({ title: '브랜드 디자인 공모전', ...a1 }, P, d0), m3 = AC.rank({ title: '영상 공모전', ...a3 }, P, d0), m2 = AC.rank({ title: '충주시 로고 디자인 공모전', ...a2 }, P, d0), m4 = AC.rank({ title: '수학 경시대회', ...a4 }, P, d0), far = AC.rank({ title: '독후감 공모전', due: '2026-11-21' }, P, d0), fit = AC.rank({ title: '브랜드 영상 공모전', due: '2027-02-20', part: 'both', teamMax: 4 }, P, d0);
        results.push({ group: '대외활동', name: '우리 지역(서울·대구·충주·평택)은 나갈 수 있고, 다른 지역·청소년 전용은 못 나감. 안 맞아도 마감이 코앞이면 위로', ok: m1.ok && m1.region.by === '서울' && m2.ok && m2.region.by === '충주' && !m3.ok && m3.pct <= 12 && !m4.ok && fit.pct >= 70 && far.pct < fit.pct && far.total > 0 && AC.partTag(a1) === '팀 가능 · 최대 3명' && AC.partTag(a3) === '팀 필수 · 3~5명' && AC.regionTag(a2) === '충주만', detail: `${m1.pct}/${m2.pct}/${m3.pct}/${m4.pct} fit ${fit.pct} far ${far.pct}(${Math.round(far.total)}) · ${m3.line}` });
        const act = { id: 'x1', title: '광고 공모전', type: 'contest', team: 'team-main', goal: true, due: '2026-12-20', status: 'prep', members: [], stages: [{ id: 'a', kind: 'r1', date: '2026-12-28' }, { id: 'b', kind: 'interview', date: '2027-01-05', time: '14:00' }, { id: 'c', kind: 'extra', date: '2027-01-08', endDate: '2027-01-10' }, { id: 'd', kind: 'ceremony', date: '2027-01-20' }] };
        const L = AC.linked(act, { roster: ['김하진', '최민서', '안서연'] }), L2 = AC.linked({ ...act, members: ['최민서', '안서연'] }, { roster: ['김하진', '최민서', '안서연'] }), L3 = AC.linked({ ...act, goal: false }), L4 = AC.linked({ ...act, status: 'sent' });
        results.push({ group: '대외활동', name: '팀 목표로 등록하면 제출·추가 서류는 할 일, 발표·면접은 일정으로. 발대식은 안 넣음. 나가는 사람이 일부면 그 사람들 것만', ok: L.length === 4 && L[0].col === 'tasks' && L[0].data.due === '2026-12-20' && L[0].data.who === '' && L.filter(x => x.col === 'events').length === 2 && L.find(x => x.id === 'act-x1-sb').data.start === '14:00' && L.find(x => x.id === 'act-x1-sc').data.due === '2027-01-10' && !L.some(x => /발대식/.test(x.data.title)) && L2.filter(x => x.col === 'tasks').length === 4 && L2.find(x => x.col === 'events').data.who === '최민서, 안서연' && L3.length === 0 && L4[0].done === true, detail: L.map(x => `${x.col}:${x.data.title}`).join(' / ') });
        const ring = d => AC.alarmText(AC.alarmsOn([act], d, '김하진')), want = { ...act, goal: false, status: 'want' };
        results.push({ group: '대외활동', name: '마감 알림은 2주 전·7일 전·3일 전부터 매일. 제출 완료·알림 끔·안 나가는 사람은 안 울림. 관심만 눌러 둔 것은 3일 전부터', ok: !!ring('2026-12-06') && !!ring('2026-12-13') && !ring('2026-12-10') && !!ring('2026-12-17') && !!ring('2026-12-18') && !!ring('2026-12-19') && !!ring('2026-12-20') && !AC.alarmsOn([{ ...act, status: 'sent', stages: [] }], '2026-12-19', '김하진').length && !AC.alarmsOn([{ ...act, mute: ['김하진'] }], '2026-12-19', '김하진').length && !AC.alarmsOn([{ ...act, members: ['최민서'] }], '2026-12-19', '김하진').length && AC.alarmsOn([{ ...act, members: ['최민서'] }], '2026-12-19', '민서').length === 1 && !AC.alarmsOn([want], '2026-12-13', '').length && AC.alarmsOn([want], '2026-12-17', '').length === 1, detail: JSON.stringify(ring('2026-12-17')) });
        const dd = { ...act, stages: [{ id: 'z', kind: 'docs', date: '2026-12-01', endDate: '2026-12-20' }, ...act.stages] }, on = (x, d) => AC.alarmsOn([x], d, '김하진').map(h => `${h.label}${h.n}`).join(',');
        results.push({ group: '대외활동', name: '서류 제출 단계가 있으면 마감과 겹쳐 두 번 울리지 않음. 제출 완료 뒤에는 면접(7일 전·3일 전)과 발표 당일만 알려 줌', ok: on(dd, '2026-12-13') === '서류 제출7' && on({ ...dd, status: 'sent' }, '2026-12-13') === '' && on({ ...dd, status: 'sent' }, '2026-12-28') === '1차 발표0' && on({ ...dd, status: 'sent' }, '2026-12-21') === '' && on({ ...dd, status: 'sent' }, '2026-12-29') === '면접7' && on({ ...dd, status: 'second' }, '2027-01-03') === '추가 서류 제출7' && on({ ...dd, status: 'won' }, '2026-12-29') === '', detail: [on(dd, '2026-12-13'), on({ ...dd, status: 'sent' }, '2026-12-28'), on({ ...dd, status: 'sent' }, '2026-12-29'), on({ ...dd, status: 'second' }, '2027-01-03')].join(' | ') }); }
      { const S = (x, y) => AC.sameAct(x, y);
        results.push({ group: '대외활동', name: '같은 공모전은 사이트가 달라도 하나로: 괄호·회차·연도·"모집"을 빼고 견주고, 흔한 이름은 주최가 다르면 따로, 회차가 다르면(마감이 한 달 반 넘게 차이) 따로', ok:
          S({ title: '2026 비 마이 에이전트(Be My Agent) 공모전', host: '과학기술정보통신부', due: '2026-12-11' }, { title: '「2026 비 마이 에이전트(Be My Agent) 공모전」', host: '과학기술정보통신부, NIA', due: '2026-12-11' })
          && S({ title: '[제3회] 매경 AI 광고 공모전 대한민국 AI 광고대상', host: '매경미디어', due: '2026-11-30' }, { title: '제3회 매경 AI 광고 공모전', host: '매일경제', due: '2026-11-30' })
          && S({ title: '갤럭시 대학생 서포터즈 7기 모집', host: '삼성전자', due: '2026-12-01' }, { title: '갤럭시 대학생 서포터즈 7기', host: '삼성전자', due: '2026-12-01' })
          && !S({ title: '갤럭시 대학생 서포터즈 7기', host: '삼성전자', due: '2026-12-01' }, { title: '갤럭시 대학생 서포터즈 6기', host: '삼성전자', due: '2026-06-01' })
          && !S({ title: '서울시 숏폼 공모전', host: '서울시' }, { title: '부여군 숏폼 공모전', host: '부여군' })
          && !S({ title: '제10회 대학생 아이디어 공모전', host: '영림원소프트랩', due: '2027-01-05' }, { title: '2026 대학생 아이디어 공모전', host: '한국전력', due: '2027-01-05' })
          && S({ title: '비 마이 에이전트 공모전', host: '과기정통부', news: 1 }, { title: '2026 비 마이 에이전트(Be My Agent) 공모전', host: '과학기술정보통신부', due: '2026-12-11' })
          && S({ title: 'x', link: 'https://www.wevity.com/?c=find&s=1&gub=1&gbn=view&gp=1&ix=112589' }, { title: 'y', link: 'https://www.wevity.com/?c=find&s=1&gbn=view&ix=112589' })
          && !S({ title: 'x', link: 'https://linkareer.com/activity/367621' }, { title: 'y', link: 'https://linkareer.com/activity/367622' }), detail: AC.actKey('[제3회] 2026 매경 AI 광고 공모전 참가자 모집') }); }
      /* 불편 접수 (v1.56.0) */
      { const J = (t, recent = false) => GR.judge(t, { recent, people: ['최민서', '안서연'] });
        const yes = [['왜 이래'], ['이상하게 알아듣네'], ['알림이 안 와'], ['버튼이 안 눌려'], ['말귀를 못 알아먹네'], ['ㅡㅡ', true], ['안 돼', true], ['또 틀렸네', true], ['불편: 캘린더 글씨가 너무 작아요'], ['저장한 게 사라졌어']].filter(([t, r]) => !J(t, r)).map(x => x[0]);
        const no = [['내일 3시 회의'], ['클라이언트가 짜증냄'], ['민서 왜 이래'], ['오늘 컨디션 별로'], ['버그 수정 금요일까지'], ['이거 엑셀로는 안 돼?'], ['아 짜증나'], ['점심 9000원', true], ['교수님 피드백 엉망이라고 하심']].filter(([t, r]) => J(t, r)).map(x => x[0]);
        const q = J('아니 4시라고 ㅡㅡ', true);
        results.push({ group: '불편 접수', name: '소머AI에게 한 불평·짜증은 접수로, 남 이야기·일정·묻는 말은 아님. 고치는 말이 섞이면 접수만 조용히 하고 그대로 처리', ok: !yes.length && !no.length && !!q && q.quiet === true && B.navTo('우리 웹사이트') === 'site' && B.navPhrase('소머AI 열어줘') === 'assistant', detail: [yes.length ? '놓침: ' + yes.join(', ') : '', no.length ? '잘못 접수: ' + no.join(', ') : ''].filter(Boolean).join(' / ') || '통과' }); }
      /* 자가 점검·주간 업데이트 (v1.57.0) */
      { const o = x => SCP.of(x); const me = '김하진';
        const bad = [[o({ scope: 'work', team: 'team-main' }), 'work'], [o({ scope: 'personal', team: 'team-main' }), 'personal'], [o({ scope: 'personal', team: '' }), 'private'], [o({ scope: 'private', team: '' }), 'private'], [o({ scope: 'personal' }), 'personal'], [o({ team: 'team-main' }), 'work'], [o({ title: '엄마 생신 저녁' }), 'personal'], [o({ title: '클라이언트 미팅' }), 'work']].filter(([a, b]) => a !== b);
        results.push({ group: '누가 보나요', name: '팀 일정·개인 일정·나만 보기 세 가지로 읽음 (예전에 팀에 안 올린 개인은 나만 보기)', ok: !bad.length && SCP.CHOICES.map(c => c[1]).join() === '팀 일정,개인 일정,나만 보기' && !SCP.CHOICES.some(c => /알아서/.test(c[1])), detail: bad.length ? JSON.stringify(bad) : '8/8' });
        const pe = { scope: 'personal', team: 'team-main', by: '최민서', title: '치과' };
        results.push({ group: '누가 보나요', name: '팀원의 개인 일정은 내 것이 아님(알림·오늘에 안 들어감). 내 이름이 적혀 있으면 내 것, 팀 일정은 내가 낀 것', ok: !SCP.mine(pe, me) && SCP.others(pe, me) && SCP.mine({ ...pe, who: '하진' }, me) && SCP.mine({ ...pe, by: me }, me) && SCP.mine({ scope: 'work', team: 'team-main', by: '최민서' }, me) && !SCP.others({ scope: 'work', team: 'team-main', by: '최민서' }, me) && SCP.SENSITIVE.test('토요일 치과') && !SCP.SENSITIVE.test('엄마 생신'), detail: '' }); }
      { const c1 = SCK.clean('캝린더 화면에서 월별 보기를 누르면 돼요.'), c2 = SCK.clean('최민섴 님에게 넘겼어요', ['최민서 포스터']), rel = SCK.relevant(['오늘 일정 보여줘', '캘린더 열어줘'], '월별로 날짜 다나오게', '캘린더 화면에서 월별 보기를 누르면 돼요.');
        results.push({ group: '자가 점검', name: '답의 오타는 앱 낱말·사용자가 쓴 낱말에 견줘 스스로 고치고, 이야기와 상관없는 추천 말은 뺌. "월별로 날짜 다 나오게"는 설명 대신 캘린더 월 보기로', ok: c1.text.startsWith('캘린더 화면') && c1.fixes.length === 1 && c2.text.startsWith('최민서 님') && rel.join('|') === '캘린더 열어줘' && (B.viewPhrase('월별로 날짜 다나오게') || {}).to === 'calendar/month' && !B.viewPhrase('이번 달 일정 보여줘') && !B.viewPhrase('월간 회의 일정 잡아줘'), detail: [c1.text, c2.text, rel.join('|')].join(' / ') }); }
      { const mon = '2026-11-23', src = { screens: [{ id: 'plan', title: '기획 보드' }, { id: 'shop', title: '구매 목록' }, { id: 'today', title: '오늘', keep: true }],
          gripes: [{ id: 'g1', kind: 'say', text: '왜 이래', by: '민서', route: '소머AI 화면', status: '접수', createdAt: '2026-11-24T10:00:00+09:00', said: '내일 3시 미팅', bot: '일정 1개를 만들었어요' }, { id: 'g2', kind: 'say', text: '알림이 안 와', by: '서연', route: '소머AI 화면', status: '접수', createdAt: '2026-11-25T10:00:00+09:00' }, { id: 'g3', kind: 'self', what: '무슨 말인지 못 알아들음', n: 3, text: '무슨 말인지 못 알아들음', said: '월별로 날짜 다나오게', by: '민서', status: '접수', quiet: true, createdAt: '2026-11-25T11:00:00+09:00' }, { id: 'g4', kind: 'say', text: '옛날 것', by: '민서', route: '캘린더', status: '반영됨', fixedAt: '2026-11-26T09:00:00+09:00', createdAt: '2026-11-10T10:00:00+09:00' }],
          uselogs: [{ week: mon, by: '민서', c: { say: 20, miss: 4, fix: 3, kf: 1, 'd:event': 9, 's:plan': 5, 'dv:폰': 2, 'h:23': 2, 'e:assistant': 2 } }, { week: mon, by: '서연', c: { say: 10, 'd:task': 4, 's:plan': 2 } }, { week: '2026-11-16', by: '민서', c: { 's:plan': 1 } }, { week: '2026-11-09', by: '민서', c: { 's:plan': 1 } }], feedback: [], devreqs: [] };
        const r = WK.build(src, { kind: 'week', from: mon, to: '2026-11-30', label: '11/23 ~ 11/29' });
        results.push({ group: '주간 업데이트', name: '불편 접수(화면별로 묶음)가 맨 위, 스스로 찾은 것·오류·알아듣기 비율이 뒤따르고, 3주 넘게 아무도 안 연 화면은 숨길 후보로', ok: r.gripes.told === 2 && r.gripes.self === 1 && r.gripes.fixed === 1 && r.ai.say === 30 && r.ai.rate === 73 && r.todo[0].key === 'g:소머AI 화면' && r.todo.some(t => t.key === 's:무슨 말인지 못 알아들음') && r.todo.some(t => t.key === 'e:assistant') && r.todo.some(t => t.key === 'ai') && r.hide.map(x => x.id).join() === 'shop' && r.members[0].name === '민서' && r.members[0].when === '저녁·밤' && WK.rangeOf('week', new Date(2026, 10, 28)).from === mon, detail: r.head + ' | ' + r.todo.map(t => t.key).join(', ') }); }
      /* 길게 이어 쓴 말 (v1.53.0) */
      { const kk = t => all(t).map(x => x.kind).join(' ');
        const g1 = kk('내일 3시에 민서랑 홍대에서 미팅있고 택시비 12000원 썼고 서연이한테 견적서 금요일까지 보내라고 해야하고 아 그리고 삼각대 사야되는데 4만원쯤 하더라 쿠팡에서'), g2 = all('어제 택시 12300원 오늘 택시 9800원 커피 4500원 다 개인카드'), g7 = all('내일\n10시 회의\n점심 서연\n3시 촬영\n저녁 운동'), g8 = all('오늘 너무 힘들었다 클라이언트가 또 수정 요청해서 포스터를 처음부터 다시 해야될것 같다 민서한테 미안하네 내일 다시 얘기해봐야지');
        results.push({ group: '길게 이어 쓴 말', name: '쉼표 없이 쭉 쓴 말은 토막마다 종류를 따로 가림 (일정·지출·할 일·살 것), 날짜만 쓴 줄은 아래 줄들의 날짜, 푸념은 메모 하나', ok: g1 === 'event expense task buy' && g2.length === 3 && g2.every(x => x.kind === 'expense' && x.data.pay === '개인카드') && g2[0].data.date === '2026-11-19' && g7.length === 4 && g7.every(x => x.kind === 'event' && x.data.date === '2026-11-21') && g8[0].kind === 'note' && g8.length <= 2, detail: `${g1} / ${g2.map(x => x.data.amount).join('+')} / ${g7.map(x => x.data.title).join(', ')} / ${g8.map(x => x.kind).join(' ')}` });
        const h1 = one('아모레한테 디자인비 200만원 받아야함 12월 말까지'), h2 = one('민서한테 빌려준 3만원'), h3 = one('청년창업사관학교 1월 5일 마감 최대 1억'), h4 = one('지원사업 떴다 콘텐츠진흥원 창작지원 최대 3천만원 12월 20일 마감'), h5 = one('모델비 30만원 다음주에 줘야함'), h6 = one('인쇄비 한솔인쇄 15만원 계좌이체');
        results.push({ group: '길게 이어 쓴 말', name: '받아야 하는 돈·빌려준 돈은 받을 돈, 지원사업 금액은 쓴 돈이 아님, 줄 돈은 할 일', ok: h1.kind === 'income' && h1.data.status === 'due' && h1.data.amount === 2000000 && h2.kind === 'income' && h3.kind === 'grant' && h3.data.amount === 100000000 && h4.kind === 'grant' && h4.data.amount === 30000000 && h5.kind === 'task' && h6.kind === 'expense', detail: [h1, h2, h3, h4, h5, h6].map(x => x.kind).join(' / ') });
        const i1 = one('갑자기 생각난건데 팝업에 뽑기 기계 두면 어때'), i2 = one('💡 굿즈로 키링 어때?'), i3 = one('와이파이 비번 hajin1234'), i4 = one('ㅋㅋㅋㅋ 오늘 회의 개웃겼음'), i5 = one('주차는 건물 뒤편 2시간 무료라고 함'), i6 = one('인스타 릴스 금요일에 올리기 팝업 비하인드'), i7 = one('다음주 화요일이나 수요일 중에 회의 잡자');
        results.push({ group: '길게 이어 쓴 말', name: '아이디어·메모·잡담·SNS를 할 일로 뭉치지 않음, 날이 안 정해진 약속은 할 일', ok: i1.kind === 'idea' && i2.kind === 'idea' && i3.kind === 'note' && i4.kind === 'talk' && i5.kind === 'note' && i6.kind === 'sns' && !!i6.data.date && i7.kind === 'task' && /잡기/.test(i7.data.title), detail: [i1, i2, i3, i4, i5, i6, i7].map(x => x.kind).join(' / ') + ' / ' + i7.data.title });
        const j1 = all('쿠팡 장바구니: 삼각대, 조명'), j2 = all('폼보드 5개 마스킹테이프 3개 사야함'), j3 = one('잠옷 사기 쿠팡'), j4 = all('포스터 A2 100장 견적 프린트킹 18만원 한솔 16만5천원 대성 15만원 대성이 제일 쌈'), j5 = all('오늘 작업: 포스터 3시간, 영상편집 2시간'), j6 = all('아이패드 필름 사야함 그리고 애플펜슬 팁도 쿠팡 8900원');
        results.push({ group: '길게 이어 쓴 말', name: '살 것은 물건마다 하나씩(수량 따라감), 견적 비교는 업체마다 값 하나, 작업 시간은 일마다', ok: j1.length === 2 && j1.every(x => x.kind === 'buy') && j2.length === 2 && j2[0].data.qty === 5 && j2[1].data.qty === 3 && j3.kind === 'buy' && j4.filter(x => x.kind === 'vendor').length === 3 && j4[2].data.prices[0].price === '150000' && j5.length === 2 && j5[0].data.minutes === 180 && j5[1].data.minutes === 120 && j6.length === 2 && j6.every(x => x.kind === 'buy') && j6[1].data.price === 8900, detail: `${j1.map(x => x.data.title).join(', ')} / ${j2.map(x => x.data.title + '×' + x.data.qty).join(', ')} / ${j3.kind} / ${j4.map(x => x.kind).join(' ')} / ${j5.map(x => x.data.minutes).join('+')} / ${j6.map(x => x.kind).join(' ')}` }); }
      const r1 = one('회의록 정리해야되는데 까먹지 않게 내일 아침에 알려줘'), r2 = one('내일 9시에 약 먹으라고 알려줘'), r3 = one('내일 일정 알려줘');
      results.push({ group: '알림 말', name: '"까먹지 않게 내일 아침에 알려줘"는 그때 울리는 알림, "내일 일정 알려줘"는 묻는 말', ok: r1.kind === 'event' && r1.data.title === '회의록 정리' && r1.data.date === '2026-11-21' && r1.data.start === '09:00' && r1.data.remind === 0 && r2.kind === 'event' && r2.data.title === '약 먹기' && r3.kind === 'query', detail: `${r1.data.title} ${r1.data.date} ${r1.data.start} / ${r2.data.title} / ${r3.kind}` }); }
    { const q1 = one('이번 달 수입'), q2 = one('이번 달 얼마 벌었어?'), q3 = one('다음 회의는 다음 주 수요일 오후 2시');
      results.push({ group: '약속과 할 일', name: '"이번 달 수입"·"얼마 벌었어?"는 묻는 말, "다음 회의는 …" 제목에서 "는"을 뗌', ok: q1.kind === 'query' && q2.kind === 'query' && q3.kind === 'event' && q3.data.title === '다음 회의', detail: `${q1.kind} / ${q2.kind} / ${q3.data.title}` }); }
    { const q4 = one('이번 주에 끝낸 일'), q5 = one('금요일까지 끝낼 일 정리하기');
      results.push({ group: '약속과 할 일', name: '"이번 주에 끝낸 일"은 묻는 말 (할 일로 적지 않음)', ok: q4.kind === 'query' && q5.kind === 'task', detail: `${q4.kind} / ${q5.kind}` }); }
    { const rows = [{ id: 'r1', room: 'team', from: 'a', fromName: '옛이름', body: '첫 말', createdAt: '2026-11-29T01:00:00.000Z' }, { id: 'r2', room: 'team', from: 'me', body: '내 말', createdAt: '2026-11-29T01:01:00.000Z' }, { id: 'r3', room: 'team', from: 'b', body: '새 말', createdAt: '2026-11-29T01:02:00.000Z' }, { id: 'r4', room: 'team', from: 'a', body: '지운 말', deleted: true, createdAt: '2026-11-29T01:03:00.000Z' }, { id: 'r5', room: 'other', from: 'a', body: '다른 방', createdAt: '2026-11-29T01:04:00.000Z' }];
      const nm = { a: '최민서', b: '안서연' }, v1 = RM.pick(rows, 'me', { seen: '2026-11-29T01:00:30.000Z' }, nm), v2 = RM.pick(rows, 'me', { seen: '', cut: '2026-11-29T01:00:30.000Z', hid: ['r3'] }, nm);
      results.push({ group: '메신저', name: '팀 전체 방: 이름은 명단에서, 내 말·본 말은 읽은 것으로, 지운 말·숨긴 말·지운 대화 앞의 말은 빠짐', ok: v1.length === 3 && v1[0].who === '최민서' && v1[0].readAt && !v1[0].mine && v1[1].mine && !!v1[1].readAt && v1[2].who === '안서연' && !v1[2].readAt && v1.every(d => d.other === RM.ROOM.id && d.room) && v2.length === 1 && v2[0].id === 'r2', detail: `${v1.map(d => d.who + (d.readAt ? '' : '(새 말)')).join(', ')} / ${v2.map(d => d.id).join(',')}` }); }
    { const ro = [{ id: 'a', name: '최민서' }, { id: 'room-team', name: '팀 전체', room: true }], P = q => { const r = DM.parseSend(q, ro); return r ? (r.to.room ? '방:' : r.to.name + ':') + r.body : '-'; };
      const ts = [['팀 전체에 내일 10시 회의라고 전해줘', '방:내일 10시 회의'], ['모두에게 수고했다고 전해줘', '방:수고했다'], ['팀방에 오늘 회식 취소됐어요 올려줘', '방:오늘 회식 취소됐어요'], ['팀에 3시에 모이자고 공지해줘', '방:3시에 모이자'], ['민서한테 내일 보자고 전해줘', '최민서:내일 보자'],
        ['팀에 대해 알려줘', '-'], ['팀에 누가 있는지 알려줘', '-'], ['팀방에 시안 올려줘', '-'], ['팀에 견적서 보내줘', '-'], ['팀 일정 알려줘', '-'], ['모두 확정해줘', '-']].map(([q, w]) => [q, w, P(q)]); const bad = ts.filter(x => x[1] !== x[2]);
      const noRoom = DM.parseSend('팀 전체에 내일 10시 회의라고 전해줘', [{ id: 'a', name: '최민서' }]);
      results.push({ group: '메신저', name: '"팀 전체에 ~ 전해줘"는 팀 방으로(정식 멤버만), 묻는 말·내가 올릴 것은 아님', ok: !bad.length && noRoom === null, detail: bad.length ? bad.map(x => `${x[0]} → ${x[2]} (바람: ${x[1]})`).join(' / ') : `${ts.length}개 모두 맞음` }); }
      { const it = ES.BUILTIN.items, urls = new Set(it.map(e => e.url)); results.push({ group: '메신저', name: '기본 이모티콘 프로젝트 "소머 답장": 16개, 주소·이름이 겹치지 않고 모두 카드로 알아봄', ok: it.length === 16 && urls.size === 16 && new Set(it.map(e => e.label)).size === 16 && it.every(e => ES.isCard(e.url) && e.label && e.w === 240) && !ES.isCard('https://x.supabase.co/storage/v1/object/public/emo/a.webp') && ES.labelOf('emo/reply/yep.gif') === '넵!', detail: String(it.length) }); }
    { const ro = [{ id: 'a', name: '최민서' }, { id: 'b', name: '안서연' }]; const d1 = DM.parseSend('민서한테 회의 취소됐다고 전해줘', ro), d2 = DM.parseSend('민서한테 내일 보자고 전해줘', ro), d3 = DM.parseSend('서연이한테 시안 수정하라고 전해줘', ro), d4 = DM.parseSend('민서한테 파일 보내줘', ro), d5 = DM.parseSend('민서한테 수고했어 보내줘', ro);
      results.push({ group: '메신저', name: '옮기는 말의 끝을 살림("취소됐다고" → "취소됐다"), "파일 보내줘"는 전할 말이 아니라 내 할 일', ok: !!d1 && d1.body === '회의 취소됐다' && !!d2 && d2.body === '내일 보자' && !!d3 && d3.body === '시안 수정해 주세요' && d4 === null && !!d5 && d5.body === '수고했어', detail: [d1, d2, d3, d4, d5].map(x => (x ? x.body : '할 일로')).join(' / ') }); }
    { const base = new Date('2026-11-21T09:00:00+09:00'); const ts = [['내일 오후 3시에 루미에 미팅 가능해?', '루미에 미팅'], ['모레 오전 10시 촬영 답사 같이 갈 수 있어?', '촬영 답사 가기'], ['화요일 오후 3시 반에 통화 돼?', '통화'], ['금요일 2시에 회의 어때요?', '회의'], ['25일 3시에 시안 리뷰 가능하세요?', '시안 리뷰'], ['다음 주 화요일 3시에 미팅 잡아도 될까?', '미팅'], ['목요일 1시에 시간 돼?', ''], ['내일 5시에 만날까?', '']].map(([q, want]) => [q, want, B.askTitle(q, base)]); const bad = ts.filter(t => t[1] !== t[2]);
      results.push({ group: '메신저', name: '받은 물음에서 약속 이름만 남김 ("~ 가능해?"의 말끝이 제목에 안 남음)', ok: !bad.length, detail: bad.length ? bad.map(t => `${t[0]} → ${t[2]}`).join(' / ') : ts.map(t => t[2] || '(약속)').join(' / ') }); }
    { const base = new Date('2026-11-26T14:00:00+09:00'); const kinds = t => (CH.isTalk(t) ? 'talk' : B.interpret(t, { base, projects: [], people: ['최민서', '안서연'] }).map(x => x.kind).join('+'));
      const ts = [['오늘 점심은 민서가 쏨 ㅋㅋ', 'talk'], ['오전 10시 기상 ㅎㅎ', 'talk'], ['아 발표 망함 ㅠㅠ', 'talk'], ['3시 미팅 ㅋㅋ', 'event'], ['내일 발표함 ㅋㅋ', 'event'], ['택시 12300원 ㅠㅠ', 'expense'], ['금요일까지 시안 보내야 함 ㅠㅠ', 'task'],
        ['내일 3시 회의하고 금요일까지 시안 보내고 점심 8천원', 'event+task+expense'], ['금요일까지 시안 보내고 점심 8천원', 'task+expense'], ['커피하고 빵 8천원', 'expense'], ['민서하고 점심 8천원', 'expense'],
        ['이번주 토요일 오전 팝업 설치 / 일요일 철수', 'event+event'], ['일요일 철수', 'event'], ['12월 5일 반입', 'event'], ['토요일 이사', 'event'], ['일요일 철수 준비', 'task'], ['금요일까지 철수', 'task'], ['일요일 철수해야 함', 'task'], ['내일 포토샵 설치', 'task'], ['금요일 김이사 미팅', 'event'], ['내일 촬영하고 밥 3만원', 'event+expense'], ['어제 미팅하고 택시 9800원', 'expense'], ['내일 뭐함', 'talk'],
        ['토요일 팝업 설치 일요일 철수', 'event+event'], ['12월 5일 반입 12월 7일 반출', 'event+event'], ['월요일 3시 미팅 수요일 2시 촬영', 'event+event'], ['월요일 회의 금요일까지 자료 준비', 'event+task'], ['월요일 화요일 출장', 'event'], ['토요일부터 일요일까지 팝업', 'event'], ['토요일 팝업 일요일까지', 'event']].map(([q, want]) => [q, want, kinds(q)]); const bad = ts.filter(t => t[1] !== t[2]);
      const t1 = B.interpret('3시 미팅 ㅋㅋ', { base, projects: [], people: [] })[0], t2 = B.interpret('택시 12300원 ㅠㅠ', { base, projects: [], people: [] })[0];
      const two = B.interpret('다음주 월요일 회의 수요일 촬영', { base, projects: [], people: [] }), yd = B.interpret('어제 미팅하고 택시 9800원', { base, projects: [], people: [] })[0];
      { const sat = new Date('2026-11-28T12:00:00+09:00'), a1 = B.interpret('토요일 설치, 일요일 철수', { base: sat, projects: [], people: [] }), a2 = B.interpret('이번주 토요일 오전 팝업 설치 / 일요일 철수', { base, projects: [], people: [] });
        results.push({ group: '말 이해', name: '요일을 이어 쓰면 뒤 날짜가 앞보다 이르지 않고, 제목에 쉼표·빗금이 안 남음', ok: a1.length === 2 && a1[0].data.title === '설치' && a1[0].data.date === '2026-12-05' && a1[1].data.date === '2026-12-06' && a2.length === 2 && a2[0].data.title === '팝업 설치' && a2[1].data.title === '철수', detail: a1.concat(a2).map(x => `${x.data.title} ${x.data.date}`).join(' / ') }); }
      results.push({ group: '말 이해', name: '요일마다 따로 적을 때 뒤 요일도 같은 주로 읽고, 어제 쓴 돈은 어제 날짜로', ok: two.length === 2 && two[0].data.date === '2026-11-30' && two[1].data.date === '2026-12-02' && !!yd && yd.data.date === '2026-11-25', detail: `${two.map(x => x.data.date).join(', ')} / ${yd && yd.data.date}` });
      results.push({ group: '말 이해', name: '웃으며 한 지나간 이야기는 대화, 할 일 뒤에 붙은 돈은 따로, 현장 일(철수·반입·설치)은 일정', ok: !bad.length, detail: bad.length ? bad.map(t => `${t[0]} → ${t[2]} (바람: ${t[1]})`).join(' / ') : `${ts.length}개 모두 맞음` });
      { const I = q => B.interpret(q, { base, projects: ['루미에 팝업'], people: ['김하진', '최민서', '안서연'] }); const k2 = q => { const fw = B.fixWhen(q, base); return kinds(fw ? fw.plain : q); };
        const ts2 = [['2시부터 4시까지 촬영', 'event'], ['9시부터 6시까지 근무', 'event'], ['3시까지 시안 보내기', 'task'], ['12월 1일부터 5일까지 시안 보내야함', 'task'], ['토요일 시안 일요일까지', 'task'], ['미팅 3시 아니고 4시임', 'event'], ['민서 아니고 서연이야', 'talk'], ['시안 보내고 커피 4500원', 'task+expense'], ['밥 먹고 커피 4500원', 'expense'], ['메일 답장하기', 'task'], ['내일 3시 미팅 5시 회식', 'event+event'], ['2시부터 4시까지 회의하고 5시까지 보고서 제출', 'event+task'], ['토요일 촬영 장비 금요일 대여', 'event+task'], ['오전에 메일 답장하고 점심먹고 2시부터 4시까지 촬영 그리고 5시에 미팅 7시 퇴근', 'task+event+event+event']].map(([q, want]) => [q, want, k2(q)]); const bad2 = ts2.filter(t => t[1] !== t[2]);
        const r1 = I('내일 2시부터 4시까지 촬영')[0], r2 = I('팝업 12월 1일부터 25일까지')[0], r3 = I('미팅 4시야')[0], r4 = I('견적서 금요일까지 보내야됨 왜냐면 클라이언트가 월요일에 회의한대서'), r5 = I('금요일 루미에 팝업 다음주 화요일까지')[0], r6 = I('촬영 준비물 체크 카메라 배터리 충전 삼각대 조명 반사판')[0], fw = B.fixWhen('내일 미팅 3시 아니고 4시야', base), seq = I('5시 미팅 7시 저녁 9시 귀가'), day = I('아침 9시부터 저녁 6시까지 촬영')[0], bd = I('1일부터 3일까지 워크숍')[0];
        const late = B.interpret('2시부터 4시까지 촬영 그리고 5시에 미팅 7시 퇴근', { base: new Date('2026-11-26T15:30:00+09:00'), projects: [], people: [] });
        results.push({ group: '말 이해', name: '시간·날짜 범위는 일정, 바로잡는 말은 고친 때로, 까닭·챙길 것은 메모로, 하루 흐름은 한 날로', ok: !bad2.length && !!r1 && r1.data.start === '14:00' && r1.data.end === '16:00' && !!r2 && r2.kind === 'event' && r2.data.endDate === '2026-12-25' && !!r3 && r3.data.title === '미팅' && r4.length === 1 && /회의한대서$/.test(r4[0].data.memo || '') && !!r5 && r5.data.endDate === '2026-12-01' && !r5.data.place && !!r6 && r6.data.title === '촬영 준비물 체크' && /반사판$/.test(r6.data.memo || '') && !!fw && fw.say === '내일 미팅 4시로 바꿔줘' && late.length === 3 && new Set(late.map(x => x.data.date)).size === 1 && seq.length === 3 && seq[1].data.title === '저녁' && seq[2].data.start === '21:00' && !!day && day.data.date === '2026-11-26' && day.data.start === '09:00' && day.data.end === '18:00' && !!bd && bd.data.date === '2026-12-01' && bd.data.endDate === '2026-12-03', detail: bad2.length ? bad2.map(t => `${t[0]} → ${t[2]} (바람: ${t[1]})`).join(' / ') : `${ts2.length}개 모두 맞음 · ${r1 && r1.data.start}–${r1 && r1.data.end} · ${r2 && r2.data.endDate} · ${fw && fw.say} · ${late.map(x => x.data.date).join(',')}` }); }
      { const I = q => B.interpret(q, { base, projects: [], people: ['김하진', '최민서', '안서연'] }); const sig = q => I(q).map(x => `${x.kind}:${x.data.title || ''}:${x.data.date || x.data.due || ''}`).join(' + ');
        const ts3 = [['오전 메일 오후 미팅', 'task:메일:2026-11-27 + event:미팅:2026-11-27'], ['내일 오전 답사 오후 회의', 'event:답사:2026-11-27 + event:회의:2026-11-27'], ['오전엔 시안 수정 오후엔 민서랑 미팅', 'task:시안 수정:2026-11-27 + event:미팅:2026-11-27'], ['오후 미팅', 'event:미팅:2026-11-26'], ['오전 촬영', 'event:촬영:2026-11-27'], ['오늘 오후엔 민서랑 미팅', 'event:미팅:2026-11-26'], ['오후 좀 한가함', 'talk::'], ['오전에 너무 졸렸어', 'talk::']].map(([q, want]) => [q, want, sig(q)]); const bad3 = ts3.filter(t => t[1] !== t[2]); const pl = I('내일 오전 답사')[0];
        results.push({ group: '말 이해', name: '날 없이 쓴 오전·오후는 가장 가까운 그때로, 이어 쓰면 두 건, 오전이 장소로 안 들어감', ok: !bad3.length && !!pl && !pl.data.place, detail: bad3.length ? bad3.map(t => `${t[0]} → ${t[2]} (바람: ${t[1]})`).join(' / ') : `${ts3.length}개 모두 맞음` }); }
      results.push({ group: '말 이해', name: '제목에 웃음 표시(ㅋㅋ, ㅠㅠ)가 안 남음', ok: !!t1 && t1.data.title === '미팅' && !!t2 && t2.data.title === '택시', detail: `${t1 && t1.data.title} / ${t2 && t2.data.title}` }); }
    { const base = new Date('2026-11-29T03:30:00+09:00'); const one = t => { const r = B.interpret(t, { base, projects: [], people: [] }); return r.length === 1 ? `${r[0].kind}:${r[0].data.title || ''}` : r.map(x => x.kind).join('+'); };
      const ts = [['다음주 과제 일단', 'task:과제'], ['다음주 과제 일단 적어놔', 'task:과제'], ['다음주 사진이미지 과제 일단', 'task:사진이미지 과제'], ['내일 회의 일단', 'event:회의'], ['내일 3시 회의 일단 잡아둬', 'event:회의'], ['우선 순위 정리 내일까지', 'task:우선 순위 정리']].map(([q, want]) => [q, want, one(q)]); const bad = ts.filter(t => t[1] !== t[2]);
      const vg = ['과제', '제출', '할 것', '숙제'].every(x => B.vagueTask(x)) && !['사진이미지 과제', '과제 제출', '시안 보내기'].some(x => B.vagueTask(x));
      const bt = ['이번주 과제', '과제 일단', '이번주 숙제 우선'].map(x => B.bareTask(x, base)).every(x => x && x.kind === 'task') && !B.bareTask('이번주 시안 보내기', base) && !B.bareTask('과제 뭐였지 그 교수님이 말한 거', base);
      results.push({ group: '말 읽기', name: '버릇말 "일단"은 이름에서 빼고, 이름이 덜 된 할 일("과제")은 되물을 수 있게 가려냄', ok: !bad.length && vg && bt, detail: bad.length ? bad.map(t => `${t[0]} → ${t[2]}`).join(' / ') : `가려냄 ${vg}, 날짜 없는 말 ${bt}` }); }
      { /* 안내문·공고문 한 장: 줄마다 쪼개지 않고 일정 하나 + 딸린 할 일로 묶음 (지어낸 예문) */
        const base = new Date('2026-11-29T05:00:00+09:00');
        const nb = t => B.interpret(t, { base, projects: [], people: [] }).map(p => `${p.kind}:${p.data.title}|${p.data.date || p.data.due || p.data.deadline || ''}|${p.data.start || p.data.time || ''}`);
        const n1 = nb('[2026 겨울 팝업 참가 업체 안내]\n일시: 12월 12일(토) 11:00~20:00\n장소: 성수동 에스팩토리 B동 2층\n설치: 12월 11일(금) 14:00~18:00\n철수: 12월 13일(일) 10:00까지\n준비물: 사업자등록증 사본, 명찰\n참가 확정 회신: 12월 5일(금)까지\n담당: 홍길동 매니저 010-0000-0000');
        const n2 = nb('안녕하세요, 운영팀입니다.\n발대식 일정 안내드립니다.\n\n■ 일시 : 12월 20일 (일) 오후 2시 ~ 5시\n■ 장소 : 강남구 세미나실\n■ 참석 여부는 12/15(화)까지 구글폼으로 제출해 주세요.\n감사합니다.');
        const n3 = B.interpret('제5회 대학생 광고 공모전\n접수 기간: 12.01 ~ 1.15\n참가 자격: 전국 대학생\n시상: 대상 500만원\n제출: 기획서 PDF 10매 이내', { base, projects: [], people: [] });
        const n4 = nb('오늘 할 일\n- 메일 답장\n- 견적 확인\n- 영상 편집');
        const y = base.getFullYear(), ok1 = n1.length === 5 && n1[0] === `event:겨울 팝업|${y}-12-12|11:00` && n1[1] === `event:겨울 팝업 설치|${y}-12-11|14:00` && n1.includes(`task:겨울 팝업 참가 확정 회신|${y}-12-05|`) && n1.includes(`task:겨울 팝업 철수|${y}-12-13|10:00`) && n1.some(x => /^task:겨울 팝업 준비물 챙기기/.test(x));
        const ok2 = n2.length === 2 && /^event:발대식\|\d{4}-12-20\|14:00$/.test(n2[0]) && /^task:발대식 참석 여부 구글폼으로 제출\|\d{4}-12-15\|$/.test(n2[1]);
        const ok3 = n3.length === 1 && n3[0].kind === 'act' && n3[0].data.title === '제5회 대학생 광고 공모전' && /-01-15$/.test(n3[0].data.due);
        const ok4 = n4.length === 3 && n4.every(x => /^task:/.test(x));
        results.push({ group: '말 읽기', name: '안내문 한 장은 일정 하나 + 딸린 할 일로, 공모전 공고는 대외활동 한 건으로 묶음', ok: ok1 && ok2 && ok3 && ok4, detail: ok1 && ok2 && ok3 && ok4 ? '팝업 안내 5개 · 발대식 2개 · 공모전 1건 · 할 일 목록은 그대로' : [ok1 ? '' : n1.join(' / '), ok2 ? '' : n2.join(' / '), ok3 ? '' : JSON.stringify(n3.map(x => [x.kind, x.data.title, x.data.due])), ok4 ? '' : n4.join(' / ')].filter(Boolean).join(' ‖ ') }); }
    { const ro = [{ id: 'a', name: '최민서' }, { id: 'b', name: '안서연' }]; const s1 = DM.parseSend('서연이한테 견적서 보내달라고 해줘', ro), s2 = DM.parseSend('서연이한테 정산 끝났냐고 물어봐줘', ro);
      results.push({ group: '메신저', name: '"서연이한테 ~달라고 해줘"는 부탁하는 말로, "~냐고 물어봐줘"는 묻는 말로 전함', ok: !!s1 && s1.to.name === '안서연' && s1.body === '견적서 보내 주세요' && !!s2 && s2.body === '정산 끝났어?', detail: `${s1 && s1.body} / ${s2 && s2.body}` }); }
  }
  { /* 프로젝트 멤버: 고른 사람 다듬기(관리자가 아니면 나는 꼭 들어감, 전부 고르면 팀 전체, 단기 작업자·없는 사람은 뺌)와 짧게 적기 */
    const ro = [{ id: 'a', name: '김하진' }, { id: 'b', name: '최민서' }, { id: 'c', name: '안서연' }, { id: 'g', name: '박단기', kind: 'guest' }];
    const t1 = PF.tidyMembers(['c'], { roster: ro, meId: 'b' }), t2 = PF.tidyMembers(['a', 'b', 'c'], { roster: ro, meId: 'b' }), t3 = PF.tidyMembers(['c', 'g', 'zz'], { roster: ro, meId: 'a', admin: true }), t4 = PF.tidyMembers([], { roster: ro, meId: 'b' });
    results.push({ group: '프로젝트', name: '멤버 고르기: 나는 꼭 들어가고, 전부 고르면 팀 전체, 단기 작업자·없는 사람은 빠짐', ok: t1.join() === 'b,c' && t2.length === 0 && t3.join() === 'c' && t4.length === 0, detail: [t1, t2, t3, t4].map(x => x.join('+') || '전체').join(' / ') });
    const w = [PF.whoText({ members: ['b', 'c'] }, ro), PF.whoText({ members: [] }, ro), PF.whoText({}, ro), PF.whoSay(['b'], ro, 'b'), PF.whoSay(['b', 'c'], ro, 'a'), PF.periodText({ start: '2026-11-29', end: '2026-12-20' }), PF.periodText({ end: '2026-12-05' }), PF.periodText({})];
    results.push({ group: '프로젝트', name: '같이 보는 사람과 기간을 짧게 적음 (팀 전체·기간 없음이면 빈칸)', ok: w.join('|') === '최민서 · 안서연|||나만|최민서, 안서연 님만|11/29~12/20|12/5까지|', detail: w.join('|') });
  }
  { /* 툴 비용 줄이기: 가벼운 순 → 아끼는 금액 → 마감, 우리가 내는 툴과 맞추기, 금액 읽기 */
    const subs = [{ name: '피그마 프로', cost: 22000 }, { name: 'Adobe CC', cost: 87900 }, { name: 'Claude Max', cost: 150000 }];
    const r = TS.rank(TS.CATALOG, subs, { today: '2026-11-29' }), ranks = r.map(x => x.effort.rank), top = r.slice(0, 2).map(x => x.it.id);
    const fig = r.find(x => x.it.id === 'figma-edu'), ado = r.find(x => x.it.id === 'adobe-student'), late = TS.rank(TS.CATALOG, subs, { today: '2027-01-05' });
    results.push({ group: '툴 비용', name: '부담이 가벼운 것 먼저, 그 안에서는 아끼는 돈이 큰 순 (끝난 것은 맨 아래)', ok: ranks.every((v, i) => !i || ranks[i - 1] <= v) && top.join() === 'adobe-student,figma-edu' && late[late.length - 1].it.id === 'google-ai-plus' && late[late.length - 1].ended, detail: r.map(x => x.it.id).join(' > ') });
    results.push({ group: '툴 비용', name: '우리가 내는 툴과 맞춰 한 달에 줄어드는 돈을 셈 (무료가 되는 것은 내는 돈 전부, 할인은 확인된 차액)', ok: fig.save === 22000 && fig.mine.length === 1 && ado.save === 66900 && !r.some(x => x.mine.some(s => /Claude/.test(s.name))) && TS.rank(TS.CATALOG, subs, { today: '2026-11-29', only: 'mine' }).length === 2 && TS.monthly(subs) === 259900, detail: `${fig.save} / ${ado.save}` });
    const w = ['22000', '22,000원', '월 2만2천', '2.5만', '3천', '공짜'].map(TS.won);
    const cs = TS.canSave([{ name: '프리미어 프로', cost: 30000 }, { name: '포토샵', cost: 24000 }, { name: 'Figma', cost: 22000 }, { name: 'Claude', cost: 150000 }], TS.CATALOG, { today: '2026-11-29' });
    results.push({ group: '툴 비용', name: '줄일 수 있는 돈: 내는 툴마다 한 번만 세고, 어도비 앱 여러 개는 학생 요금 하나로 묶어 차액만, 안 내는 툴의 할인은 안 셈', ok: cs === 55000 && TS.canSave([{ name: '포토샵', cost: 11000 }], TS.CATALOG) === 0 && TS.canSave([], TS.CATALOG) === 0 && TS.canSave([{ name: 'Figma', cost: 22000 }], TS.CATALOG, { hide: ['figma-edu'] }) === 0, detail: String(cs) });
    results.push({ group: '툴 비용', name: '금액 읽기 ("2만2천", "22,000원", "2.5만")', ok: w.join() === '22000,22000,22000,25000,3000,0', detail: w.join() });
    results.push({ group: '툴 비용', name: '목록의 모든 항목에 부담·대상·방법·공식 주소가 있고, 확인 못 한 것은 확인 필요가 붙음', ok: TS.CATALOG.every(it => it.id && it.title && TS.EFFORT[it.effort] && TS.KIND[it.kind] && it.why && it.who && it.save && it.how && /^https:\/\//.test(it.url) && (it.checked || it.unsure)) && new Set(TS.CATALOG.map(it => it.id)).size === TS.CATALOG.length });
  }
  { // 프롬프트 스튜디오
    const body = '우리 팀: {{팀 소개}}\n팀원: {{팀}}\n\n{{고객사}}에 낼 제안서 목차를 잡아 줘.\n예산: {{예산}}';
    const vs = PS.vars(body), f1 = PS.fill(body, { '팀': '김하진(PM), 최민서(아트디렉터)', '고객사': '아모레' });
    results.push({ group: '프롬프트 스튜디오', name: '빈칸 찾고 채우기 (모르는 팀 소개 줄은 빼고, 안 채운 칸은 표시)', ok: vs.join() === '팀 소개,팀,고객사,예산' && !/팀 소개|우리 팀/.test(f1) && f1.startsWith('팀원: 김하진(PM), 최민서(아트디렉터)') && f1.includes('아모레에 낼') && f1.includes('예산: [예산]'), detail: f1.replace(/\n/g, ' / ') });
    const weak = PS.review('로고 만들어줘'), good = PS.review(PS.BUILTIN.find(t => t.id === 'builtin:pm-mail').body);
    results.push({ group: '프롬프트 스튜디오', name: '점검: 짧은 말은 낮게, 잘 짠 말은 높게', ok: weak.score < 40 && weak.missing.some(i => i.id === 'format') && good.score >= 80, detail: `${weak.score}점 / ${good.score}점` });
    const c = PS.compose({ role: '콘텐츠 기획사의 PM', goal: '팝업 제안서 목차를 잡아 줘', format: '표로', ask: true });
    results.push({ group: '프롬프트 스튜디오', name: '칸을 채우면 한 편으로 조립', ok: c.startsWith('너는 콘텐츠 기획사의 PM야.') && c.includes('해 줄 일: 팝업 제안서 목차를 잡아 줘') && c.includes('형식: 표로') && /먼저 질문/.test(c), detail: c.replace(/\n+/g, ' / ') });
  }
  { /* 영상 편집실: 못 여는 클립은 길이 0(건너뜀), 컷 길이 맞추기, 어디서나 열리는 형식 가리기 */
    const vid = (d, o = {}) => ({ type: 'video', el: { duration: d }, ...o });
    const clips = [vid(12), vid(8, { in: 2, out: 5 }), { type: 'image', dur: 3 }, { type: 'video', bad: true, el: { duration: NaN } }, vid(NaN), vid(Infinity)];
    const T = V.totalDuration(clips, {});
    const cut = [vid(10), { type: 'image', dur: 3 }, vid(1)]; const r = V.applyConcept(cut, { edit: { cut: 2, sfxCut: 'pop' } });
    results.push({ group: '영상 편집실', name: '못 여는 클립은 0초로 세고, 컷 길이를 맞추고, 아이폰·인스타에서 열리는 형식만 "어디서나"로 봄', ok: T === 18 && V.clipLen(clips[3]) === 0 && V.clipLen(clips[4]) === 0 && V.clipLen(clips[5]) === 0 && r.trimmed === 2 && cut[0].in === 4 && cut[0].out === 6 && cut[1].dur === 2 && r.sfx.length === 2 && V.plays('video/mp4;codecs=avc1.42E01E,mp4a.40.2') && !V.plays('video/mp4;codecs=avc1,opus') && !V.plays('video/webm;codecs=vp9,opus') && V.recType() === null, detail: `전체 ${T}초 / 컷 ${cut[0].in}~${cut[0].out} / 효과음 ${r.sfx.length}` });
    const cls = [['견적서 항목 뽑아줘', '돈·계약'], ['회의록 정리해줘', '회의·정리'], ['포스터 무드 세 가지', '디자인·이미지'], ['고객 메일 답장 써줘', '글쓰기'], ['팝업 제안서 목차', '기획'], ['경쟁사 사례 조사', '조사']].filter(([t, want]) => PS.classify(t) !== want);
    results.push({ group: '프롬프트 스튜디오', name: '분야 알아서 나누기', ok: !cls.length, detail: cls.length ? '틀림: ' + cls.map(x => x[0]).join(' / ') : '6/6' });
    const rk = [PS.roleKeys('리더·PM·UX/UI').join(), PS.roleKeys('아트디렉터').join(), PS.roleKeys('경영').join()];
    results.push({ group: '프롬프트 스튜디오', name: '역할 글에서 맡은 일 읽기', ok: rk[0] === 'pm,art' && rk[1] === 'art' && rk[2] === 'biz' && PS.byRole(['biz'])[0].role === 'biz', detail: rk.join(' | ') });
    { const mk = PS.MY_ROLES.map(r => PS.roleKeys(r).join()); results.push({ group: '프롬프트 스튜디오', name: '역할은 네 가지로 고정(PM·리더, 아트·디자인, 콘텐츠 제작, 경영·운영), 예전 역할 글도 같은 쪽으로 읽음', ok: mk.join('|') === 'pm|art|make|biz' && PS.roleKeys(PS.MY_ROLES.join(', ')).length === 4 && PS.roleKeys('리더·PM·UX/UI').join() === 'pm,art' && PS.roleKeys('아트디렉터').join() === 'art' && PS.roleKeys('경영').join() === 'biz' && PS.roleKeys('PM·기획').join() === 'pm', detail: mk.join(' | ') }); }
    { /* 새 파트: 관리자가 만든 파트는 닮았다고 고른 쪽을 따르고, 지우면 다시 모름. 단기 작업자는 맡은 프로젝트 것만 팀과 나눔 */
      PS.setParts([{ name: '3D', about: '모델링', keys: ['art', 'make'] }, { name: '개발', keys: ['pm', '없는쪽'] }]);
      const a = PS.roleKeys('3D').join(), b = PS.roleKeys('개발').join(), c = PS.roleKeys('아트·디자인, 3D').join(), names = PS.teamRoles().map(r => r.name).join();
      PS.setParts([]); const d = PS.roleKeys('3D').join();
      const g = { projects: ['루미에 팝업'] }, can = (col, project) => SY.guestCanShare({ col, project }, g);
      results.push({ group: '역할과 단기 작업자', name: '새 파트는 닮은 쪽 화면을 따르고, 단기 작업자는 맡은 프로젝트의 할 일·일정만 팀과 나눔(비용·다른 프로젝트는 나만)', ok: a === 'art,make' && b === 'pm' && c === 'art,make' && d === '' && /콘텐츠 제작,경영·운영,3D,개발$/.test(names) && can('tasks', '루미에 팝업') && can('events', '루미에 팝업') && !can('tasks', '다른 일') && !can('tasks', '') && !can('expenses', '루미에 팝업') && !can('contacts', '루미에 팝업') && SY.guestCanShare({ col: 'expenses' }, null), detail: `${a} / ${b} / ${c} / ${names}` });
    }
    const at = new Date().toISOString(), lg = (by, cat, len, sig) => ({ by, cat, tool: 'Claude', title: cat + ' 틀', len, sig, at });
    const st = PS.style([lg('최민서', '디자인·이미지', 420, { format: true, material: true, context: true }), lg('최민서', '디자인·이미지', 380, { format: true, material: true, context: true }), lg('최민서', '글쓰기', 350, { format: true, context: true }), lg('안서연', '돈·계약', 60, {})], [{ by: '안서연' }], ['김하진', '최민서', '안서연']);
    results.push({ group: '프롬프트 스튜디오', name: '팀원별 작업 방식 요약', ok: st[0].name === '최민서' && st[0].uses === 3 && st[0].cats[0][0] === '디자인·이미지' && st[0].habits.includes('길고 자세하게 시키는 편') && st[0].habits.includes('받을 모양을 꼭 정함') && st.find(x => x.name === '안서연').made === 1 && st.find(x => x.name === '김하진').uses === 0, detail: st.map(x => `${x.name} ${x.uses}번 [${x.habits.join(', ')}]`).join(' / ') });
    const bad = PS.BUILTIN.filter(t => !t.title || t.body.length < 60 || !PS.CATS.includes(t.cat) || !PS.ROLES[t.role] || PS.review(t.body).score < 60);
    results.push({ group: '프롬프트 스튜디오', name: `기본 틀 ${PS.BUILTIN.length}개가 모두 점검을 통과`, ok: !bad.length && PS.BUILTIN.length >= 20 && new Set(PS.BUILTIN.map(t => t.id)).size === PS.BUILTIN.length, detail: bad.length ? '모자람: ' + bad.map(t => `${t.title}(${PS.review(t.body).score})`).join(', ') : '역할별 ' + ['pm', 'art', 'biz', 'all'].map(r => PS.BUILTIN.filter(t => t.role === r).length).join('/') });
  }
  results.push({ group: '레퍼런스', name: '게임 UI 추천', ok: refs.links.length >= 3 && refs.moods.includes('pastel'), detail: refs.links.map(l => l.site).join(', ') });
  const sim = B.similar('협찬 초대장', [{ id: 1, text: '이터니아 협찬사 초대장 디자인' }, { id: 2, text: '점심 메뉴' }]);
  results.push({ group: '검색', name: '비슷한 기록 찾기', ok: sim[0]?.id === 1, detail: sim.map(s => s.id).join(',') });
  return results;
}
export const EXTRA = [
  ['금요일까지 포트폴리오 정리', 'task', { title: '포트폴리오 정리', due: '2026-11-20' }],
  ['오늘 빈 시간', 'query', {}],
  ['이번 주 할 일', 'query', {}],
  ['내일 일정', 'query', {}],
];
CASES.push(...EXTRA);
CASES.push(
  ['민서 금요일까지 전투 밸런스 수정', 'task', { who: '민서', title: '전투 밸런스 수정', due: '2026-11-20' }],
  ['서연님한테 포스터 시안 부탁', 'task', { who: '서연', title: '포스터 시안 부탁' }],
  ['매주 화요일 7시 스터디', 'event', { repeat: 'weekly', start: '19:00', title: '스터디' }],
  ['12/24 크리스마스 파티', 'event', { date: '2026-12-24' }],
  ['30분 동안 이메일 정리했음', 'timelog', { minutes: 30 }],
  ['2주 뒤 IR 피칭 준비', 'task', { due: '2026-12-03' }],
  ['현수막 출력비 8만원 법인카드 #이터니아', 'expense', { amount: 80000, pay: '법인카드' }],
  ['박예진 예진디자인 대표 01098765432', 'contact', { phone: '010-9876-5432' }],
  ['회의록', 'nav', {}],
  ['다음 달 초에 포트폴리오 업데이트', 'task', { due: '2026-12-01' }],
  ['수요일까지 아모레 견적서 보내기', 'task', { title: '아모레 견적서 보내기', due: '2026-11-25' }],
  ['사진과 이미지 아이디어 오늘까지 만들어야해', 'task', { title: '사진과 이미지 아이디어 만들기', due: '2026-11-19' }],
  ['이번주 일요일에 두시 서충주에서 하는 전시 수집오빠랑', 'event', { title: '수집오빠와 전시', date: '2026-11-22', start: '14:00', area: '서충주', who: '수집오빠' }],
  ['아이디어 정리해야 해', 'task', { title: '아이디어 정리하기' }],
  ['견적서 고쳐야 해', 'task', { title: '견적서 고치기' }],
  ['민서한테 시안 받아야 함', 'task', { title: '민서한테 시안 받기' }],
  ['예약 페이지 와이어프레임 11월 30일까지', 'task', { title: '예약 페이지 와이어프레임', due: '2026-11-30' }],
  ['공간제작소 시공비 2,800만원 중 선금 1,400만원 보냄', 'expense', { amount: 14000000 }],
  ['스태프 식대 하루 4만원 14일', 'expense', { amount: 560000 }],
  ['이번 주 금요일 6시 제일기획 수정본 컨펌 콜', 'event', { date: '2026-11-20', start: '18:00' }],
  ['루미에 팝업 12월 5일 토요일이랑 6일 일요일 연남동', 'event', { date: '2026-12-05', endDate: '2026-12-06' }],
  ['더현대 담당 이수민 대리 010-5555-0202', 'contact', { name: '이수민' }],
  ['현수막 3000x1200 유포지 2장 발주해야 해', 'task', {}],
);

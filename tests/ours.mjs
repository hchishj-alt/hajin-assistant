// 우리가 할 것(js/ours.js) 시험: node tests/ours.mjs
import * as O from '../js/ours.js';
let fail = 0; const ok = (name, pass, info = '') => { if (!pass) fail++; console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass || !info ? '' : '  · ' + JSON.stringify(info))); };
const T = '2026-12-05';
const grants = [
  { id: 'g1', title: '콘텐츠 제작 지원사업', deadline: '2026-12-20', status: '검토', org: '콘진원', url: 'https://www.kocca.kr/a/1' },
  { id: 'g2', title: '예비창업패키지', deadline: '2026-12-08', status: '준비' },
  { id: 'g3', title: '작년 사업', deadline: '2026-01-10', status: '탈락' },
  { id: 'g4', title: '지운 것', deadline: '2026-12-06', status: '검토', deleted: true },
  { id: 'g5', title: '마감 지난 것', deadline: '2026-12-01' },
  { id: 'g6', title: '제출한 것', deadline: '2026-11-30', status: '서류 합격' },
];
const acts = [
  { id: 'act-profile', kind: 'profile', regions: ['충북'] },
  { id: 'a1', title: '굿즈 디자인 공모전', due: '2026-12-10', status: 'want', type: 'contest', host: '로컬랩' },
  { id: 'a2', title: '갤럭시 서포터즈', due: '2026-12-06', status: 'prep', type: 'supporters', goal: true, owner: '하진' },
  { id: 'a3', title: '낸 공모전', due: '2026-11-20', status: 'sent' },
  { id: 'a4', title: '붙은 것', due: '2026-10-01', status: 'won' },
  { id: 'a5', title: '날짜 없는 것' },
];
const rows = O.collect(grants, acts, T);
ok('지운 것과 팀 조건 줄은 빠짐', rows.length === 10 && !rows.some(r => r.id === 'g4' || r.id === 'act-profile'), rows.map(r => r.id));
ok('챙길 것이 마감 가까운 순으로 먼저', rows.slice(0, 4).map(r => r.id).join() === 'a2,g2,a1,g1', rows.map(r => r.id));
ok('마감 없는 것, 마감 지난 것은 챙길 것 맨 뒤', rows.slice(4, 6).map(r => r.id).join() === 'a5,g5', rows.map(r => r.id));
ok('그다음 제출한 것, 맨 뒤 결과', rows.slice(6).map(r => r.step).join() === 'sent,sent,done,done', rows.slice(6).map(r => r.id + ':' + r.step));
ok('종류 이름', rows.find(r => r.id === 'a2').kind === '서포터즈' && rows.find(r => r.id === 'a1').kind === '공모전' && rows.find(r => r.id === 'g1').kind === '지원사업');
ok('상태 이름을 같은 말로 (검토·관심 → 할래요)', rows.find(r => r.id === 'g1').stateName === '할래요' && rows.find(r => r.id === 'a1').stateName === '할래요' && rows.find(r => r.id === 'g2').stateName === '준비 중' && rows.find(r => r.id === 'g6').stateName === '서류 합격');
ok('D-day', rows.find(r => r.id === 'a2').dday === 1 && rows.find(r => r.id === 'g5').dday === -4 && rows.find(r => r.id === 'a5').dday === null);
const s = O.summary(rows);
ok('머리말 숫자: 챙길 것 6, 제출 2, 결과 2, 7일 안 3', s.live === 6 && s.sent === 2 && s.done === 2 && s.soon === 3, s);
ok('가장 가까운 것은 마감이 안 지난 것 중에서', s.next && s.next.id === 'a2', s.next);
ok('아무것도 없을 때', O.summary(O.collect([], [], T)).live === 0 && O.summary(O.collect(null, null, T)).next === null);
ok('D-day 글', O.ddayText(0) === '오늘 마감' && O.ddayText(3) === 'D-3' && O.ddayText(-1) === '마감 지남' && O.ddayText(null) === '마감 없음');
/* 무엇인지 알아보기 */
const K = (t, u) => O.kindOf(t, u);
ok('지원사업 공고', K('2027년 콘텐츠 스타트업 창업 지원사업 참여기업 모집 공고') === 'grant' && K('예비창업패키지 모집 12월 20일까지') === 'grant' && K('입주기업 모집', 'https://example.com') === 'grant');
ok('지원사업 사이트 주소', K('공고', 'https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do?id=1') === 'grant' && K('', 'https://www.bizinfo.go.kr/x') === 'grant');
ok('공모전', K('2026 로컬 브랜드 굿즈 디자인 공모전') === 'contest' && K('아이디어 경진대회 참가자 모집') === 'contest' && K('무엇이든', 'https://www.wevity.com/?c=find&ix=1') === 'contest');
ok('서포터즈', K('갤럭시 대학생 서포터즈 7기 모집') === 'supporters' && K('대학생 기자단 모집', 'https://linkareer.com/activity/1') === 'supporters');
ok('공모전 사이트의 서포터즈 공모전은 공모전', K('서포터즈 영상 공모전', 'https://linkareer.com/activity/2') === 'contest');
ok('그냥 기사는 읽을거리', K('콘텐츠 스타트업 투자 동향 분석') === 'info' && K('지원사업 성과 보고회 열려') === 'info' && K('') === 'info');
ok('같은 링크', O.sameLink('https://www.kocca.kr/a/1/', 'http://kocca.kr/a/1#top') && !O.sameLink('', '') && !O.sameLink('https://a.kr/1', 'https://a.kr/2'));
console.log(fail ? `\n${fail}개 실패` : '\n모두 통과'); process.exit(fail ? 1 : 0);

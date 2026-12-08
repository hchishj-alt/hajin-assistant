// 지원사업 적합도(js/grantfit.js, 12/08 하진 지시서): 자격 판정·점수·정렬·거르기·AI 근거 다듬기
import * as G from '../js/grantfit.js';
let fail = 0; const ok = (n, c, info = '') => { if (!c) fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  · ' + JSON.stringify(info))); };
const T = '2026-12-08';
const g = (title, x = {}) => ({ type: 'grant', api: 'bizinfo', title, desc: x.desc || '', due: x.due || '2026-12-30', period: x.period || '', target: x.target || '', link: 'https://x/' + encodeURIComponent(title), date: x.date || '2026-12-01' });
const me = { age: 24, home: ['서울', '대구', '충주', '평택'], status: ['대학생'], bizReg: 'no', field: '애니메이션 캐릭터 콘텐츠', project: '캐릭터 게임', needs: ['장비', '소프트웨어', '재료비'], want: 500, selfPay: 'no' };
const rows = list => list.map(it => ({ it, f: G.fit(it, me, T) }));
const busan = g('[부산] 2027 콘텐츠 기업 제작 지원 최대 1억원', { desc: '애니메이션 캐릭터 콘텐츠 장비 구입 지원' });
const good = g('2027 청년 예비창업자 콘텐츠 시제품 제작 지원', { desc: '예비창업자 대상. 시제품 제작 재료비·장비 지원 최대 500만원. 자부담 없음' });
const old = g('2026 디자인 바우처', { due: '2026-11-30' });
const farm = g('[충북] 충주시 청년창업농 영농 지원 최대 3억원');
{ const r = rows([busan, good, old, farm]).sort(G.sorter('ai'));
  ok('자격 안 되는 공고(다른 지역 한정)는 지원금이 커도 위로 안 옴', r[0].it === good && G.fit(busan, me, T).group === 4, r.map(x => [x.it.title, x.f.group, x.f.total]));
  ok('모집 끝난 공고는 무리 4(기본 목록 제외)', G.fit(old, me, T).group === 4 && !G.pass(G.fit(old, me, T)));
  ok('농어업인 대상은 자격 불충족', G.fit(farm, me, T).el.verdict === 'no'); }
ok('같은 공고·같은 조건이면 점수가 같음(일관)', G.fit(good, me, T).total === G.fit(good, { ...me }, T).total);
{ const a = G.fit(good, me, T), b = G.fit(good, { ...me, bizReg: 'yes' }, T);
  ok('조건을 바꾸면 결과가 바뀜(사업자 생기면 예비창업 공고는 불충족)', a.el.verdict !== 'no' && b.el.verdict === 'no', [a.el, b.el]); }
{ const f = G.fit(g('[서울] 2027 영상 제작 지원', { desc: '만 39세 이하 청년' }), { ...G.EMPTY }, T);
  ok('조건이 비면 짐작하지 않고 확인 필요', f.el.items.every(i => i.st === 'check') && f.el.verdict === 'check', f.el); }
{ const f = G.fit(g('2027 청년 창업 지원', { desc: '만 19세 이상 ~ 만 39세 이하' }), { ...me, age: 41 }, T);
  ok('나이 범위 밖이면 불충족', f.el.items.some(i => i.k === '나이' && i.st === 'no'), f.el.items); }
{ const f = G.fit(g('2027 창업 지원', { desc: '창업 3년 이내 기업' }), { ...me, bizReg: 'yes', bizYears: 5 }, T);
  ok('업력 넘으면 불충족', f.el.verdict === 'no', f.el.items); }
{ const f = G.fit(g('2027 사업화 지원', { target: '중소기업' }), me, T);
  ok('기업마당 분류만 중소기업이면 확정 말고 확인 필요', f.el.items.some(i => i.st === 'check' && /분류/.test(i.why)) && f.el.verdict !== 'no', f.el.items); }
{ const f = G.fit(good, me, T);
  ok('규칙만으로는 명시적 허용을 주지 않음(조건부까지만)', Object.values(f.items).every(x => x.st !== 'yes'), f.items);
  ok('재료비와 장비는 따로 봄', f.items.재료비 && f.items.장비 && f.items.재료비.why !== f.items.장비.why); }
{ const f = G.fit(g('2027 제작 지원', { desc: '시제품 재료비 지원' }), me, T);
  ok('재료비만 있으면 장비 구입은 따로 확인하라고 함', f.checks.some(c => /장비 구입은 재료비와 별개/.test(c)), f.checks); }
{ const f = G.fit(g('2027 장비 지원', { desc: '장비 구입비는 지원 불가' }), me, T); ok('공고가 안 된다고 하면 명시적 불가', f.items.장비 && f.items.장비.st === 'no', f.items); }
ok('금액 읽기: 최대 30백만원 = 3,000만', G.amountOf(g('x', { desc: '최대 30백만원' })).man === 3000);
ok('금액 읽기: 3.5억원', G.amountOf(g('x', { desc: '최대 3.5억원 지원' })).man === 35000);
ok('자부담: "자부담 없음"', G.selfPayOf(g('x', { desc: '자부담 없음' })).v === 'none');
ok('자부담: 20%', G.selfPayOf(g('x', { desc: '자부담 20% 현금' })).pct === 20);
ok('모집 예정: 시작일이 뒤', G.statusOf(g('x', { period: '2026-12-20 ~ 2027-01-10', due: '2027-01-10' }), T).st === 'soon');
ok('기사만 있는 글은 모집 기간 확인 필요', G.statusOf({ type: 'grant', title: '청년 창업 지원 확대', due: '2026-12-20' }, T).st === 'unknown');
{ const a = { it: good, f: G.fit(good, me, T) }, b = { it: busan, f: G.fit(busan, me, T) };
  ok('거르기: 자부담 없는 사업', G.pass(a.f, { free: true }) && !G.pass(G.fit(g('y', { desc: '자부담 30%' }), me, T), { free: true }));
  ok('거르기: 자격 확인 필요 빼면 확인된 것만', !G.pass(G.fit(g('[서울] 2027 영상 제작 지원'), { ...G.EMPTY }, T), { check: false }));
  ok('제외(무리 4)는 어떤 거르기로도 안 나옴', !G.pass(b.f, {}) && !G.pass(b.f, { check: true })); }
{ const near = g('A 콘텐츠 제작 지원', { due: '2026-12-10' }), far = g('A 콘텐츠 제작 지원', { due: '2027-02-10' });
  const fn = G.fit(near, me, T), ff = G.fit(far, me, T);
  ok('마감이 멀다고 크게 깎지 않음(차이 2점 이하)', fn.total - ff.total <= 2, [fn.total, ff.total]); }
/* AI 답 다듬기: 원문에 없는 근거로는 확정 안 함 */
{ const page = '지원내용: 시제품 제작에 필요한 재료비를 지원합니다. 장비 구입비는 지원하지 않습니다.';
  const c = G.cleanAI({ items: { 재료비: { st: 'yes', quote: '시제품 제작에 필요한 재료비를 지원합니다' }, 장비: { st: 'no', quote: '장비 구입비는 지원하지 않습니다' }, 소프트웨어: { st: 'yes', quote: '소프트웨어 구독료 전액 지원' } }, rel: 14 }, page);
  ok('AI: 원문에 있는 근거면 명시적 허용 유지', c.items.재료비.st === 'yes');
  ok('AI: 원문에 있는 금지 문장이면 명시적 불가', c.items.장비.st === 'no');
  ok('AI: 원문에 없는 근거의 허용은 조건부로 낮춤', c.items.소프트웨어.st === 'cond' && !c.items.소프트웨어.quote, c.items.소프트웨어);
  ok('AI: 연관성 0~10으로 자름', c.rel === 10);
  const f = G.fit(good, me, T, c); ok('AI 결과가 있으면 점수에 반영·표시', f.ai && f.items.재료비.st === 'yes'); }
ok('AI가 이상한 답을 줘도 안 깨짐', !!G.cleanAI(null, '') && !!G.cleanAI({ items: 'x' }, ''));
if (fail) { console.log(fail + '개 실패'); process.exit(1); } else console.log('모두 통과');

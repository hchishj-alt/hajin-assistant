// 지원사업 거르기 (js/grantinfo.js): 공모전 빼기, 그림·애니·디자인·AI 먼저, 태그, 대학생·지역
import { ART, isGrant, isRefNews, posterOf, tagsOf, elig, inRegion, plain } from '../js/grantinfo.js';
let fail = 0; const ok = (n, c, info = '') => { if (!c) fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  · ' + JSON.stringify(info))); };
const g = (title, desc = '') => ({ type: 'grant', title, desc });
ok('공모전은 지원사업 아님', !isGrant(g('2027 청년 영상 공모전 참가자 모집')));
ok('서포터즈는 지원사업 아님', !isGrant(g('○○ 대학생 서포터즈 5기 모집')));
ok('수상 소식은 지원사업 아님', !isGrant(g('목포시, 시민 영상 공모전 수상작 7편 선정')));
ok('정보 글(news)은 지원사업 아님', !isGrant({ type: 'news', title: '창업 지원 늘린다' }));
ok('예비창업패키지 공식 공고는 지원사업', isGrant({ ...g('2027 예비창업패키지 예비창업자 모집 공고'), orig: { u: 'https://www.k-startup.go.kr/x', t: '예비창업패키지', host: 'www.k-startup.go.kr' } }));
ok('공식 공고를 못 찾은 기사는 랭킹 말고 소식 (12/06 하진)', !isGrant(g('2027 예비창업패키지 예비창업자 모집 공고')) && isRefNews(g('2027 예비창업패키지 예비창업자 모집 공고')));
ok('기업마당 API 공고는 지원사업', isGrant({ ...g('2027 콘텐츠 바우처 모집'), api: 'bizinfo' }));
ok('기사 대표 사진은 안 씀, 공식 공고 포스터만', posterOf({ ...g('x 모집'), img: 'a.jpg', aimg: 'b.jpg' }) === '' && posterOf({ ...g('x 모집'), orig: { u: 'u' }, img: 'p.jpg' }) === 'p.jpg');
ok('애니메이션 제작 지원은 맨 위 쪽', ART.test('2027 애니메이션 제작지원 사업 공고'));
ok('AI 콘텐츠 바우처도 맨 위 쪽', ART.test('생성형 AI 콘텐츠 제작 바우처 모집'));
ok('"MAIN"의 AI는 안 걸림', !ART.test('MAIN STAGE 입주기업 모집'));
ok('제조 지원은 맨 위 아님', !ART.test('스마트 제조 혁신 지원사업'));
{ const t = tagsOf(g('청년 창업 디자인 바우처 지원금 공고')); ok('태그: 청년·창업·디자인·지원금', ['청년', '창업', '디자인', '지원금'].every(x => t.includes(x)), t); }
{ const t = tagsOf(g('웹툰 작가 입주 공간 모집')); ok('태그: 그림·웹툰·입주·공간', t.includes('그림·웹툰') && t.includes('입주·공간'), t); }
ok('대학생 가능: 재학생 적힘', elig(g('콘텐츠 창업 아카데미', '지원 대상: 대학 재학생 및 휴학생')).uni);
ok('대학생 가능: 대학(원)생', elig(g('AI 해커톤', '대학(원)생 누구나')).uni);
ok('대학생 안 적힌 공고는 아님', !elig(g('소상공인 정책자금')).uni);
ok('지역: 제목의 서울', JSON.stringify(elig(g('서울시 청년 창업 지원')).regions) === '["서울"]');
ok('지역: 수원은 경기', elig(g('수원시 콘텐츠 기업 지원')).regions.includes('경기'));
ok('지역: 본문 주소엔 안 끌려감', !elig(g('콘텐츠 제작 지원', '주소: 부산광역시 해운대구')).regions.length);
ok('지역 거르기: 고른 지역 + 전국', inRegion(g('서울시 청년 창업'), '서울') && inRegion(g('전국 콘텐츠 바우처'), '서울') && !inRegion(g('부산 창업 지원'), '서울'));
ok('지역 안 고르면 다 보임', inRegion(g('부산 창업 지원'), ''));
ok('설명의 HTML은 글만', plain('<a href="x">제목</a> <font color="#6f6f6f">매체</font>') === '제목 매체');
console.log(fail ? `실패 ${fail}` : '모두 통과'); process.exit(fail ? 1 : 0);

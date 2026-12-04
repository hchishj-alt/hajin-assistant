// SNS 성과 계산 시험: node tests/snsstats.mjs
import * as S from '../js/snsstats.js';
let fail = 0; const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) { fail++; console.log('✗', name, '\n   받음', JSON.stringify(got), '\n   바람', JSON.stringify(want)); } else console.log('✓', name); };

eq('숫자 읽기', ['1.2만', '3,400', '1.5k', '2천', '870회', '', '-', 'abc', 12].map(S.num), [12000, 3400, 1500, 2000, 870, null, null, null, 12]);
eq('날짜 읽기', ['2026-11-03', '2026.11.3', '11/3', '11월 3일', '13/40', ''].map(x => S.dateOf(x, 2026)), ['2026-11-03', '2026-11-03', '2026-11-03', '2026-11-03', '', '']);
eq('시각 읽기', ['18:30', '오후 7시', '오전 12:10', '9시 5', '25:00', ''].map(S.timeOf), ['18:30', '19:00', '00:10', '09:05', '', '']);
eq('시간대', ['05:59', '06:00', '13:20', '19:00', '23:10', ''].map(S.slotOf), ['새벽', '아침', '점심', '저녁', '밤', '']);
eq('형식', ['릴스', 'Shorts', '캐러셀', '사진', '동영상', '?'].map(S.formatOf), ['릴스·숏폼', '릴스·숏폼', '카드뉴스', '사진', '영상', '']);

const posts = [
  { date: '2026-11-07', at: '19:00', format: '릴스·숏폼', views: 5000, likes: 300, comments: 20, saves: 80 },   // 토 저녁
  { date: '2026-11-14', at: '20:30', format: '릴스·숏폼', views: 4000, likes: 200, comments: 10 },              // 토 저녁
  { date: '2026-11-10', at: '08:00', format: '사진', views: 1000, likes: 50 },                                   // 화 아침
  { date: '2026-11-17', at: '09:10', format: '사진', views: 2000, likes: 70, comments: 5 },                      // 화 아침
  { date: '2026-10-06', at: '', format: '사진', likes: 40 },                                                     // 시각·조회 없음
  { date: '', views: 9999 }, { date: '2026-11-01', title: '숫자 없음' },                                          // 못 쓰는 글
];
eq('쓸 수 있는 글만', S.measured(posts).length, 5);
eq('견줄 기준', S.metricOf(posts), 'views');
const d = S.byDay(posts);
eq('요일별', d.map(g => [g.key, g.n, g.views]), [['화', 3, 1500], ['토', 2, 4500]]);
eq('가장 좋은 요일', S.best(d, 'views')?.key, '토');
const s = S.bySlot(posts);
eq('시간대별(시각 없는 글은 뺌)', s.map(g => [g.key, g.n, g.views]), [['아침', 2, 1500], ['저녁', 2, 4500]]);
eq('형식별', S.byFormat(posts).map(g => [g.key, g.n, g.views, g.react]), [['릴스·숏폼', 2, 4500, 305], ['사진', 3, 1500, 55]]);
eq('조회 안 적은 글은 0으로 안 침', S.byFormat([{ date: '2026-11-01', format: '사진', likes: 10 }, { date: '2026-11-02', format: '사진', views: 100, likes: 20 }])[0].views, 100);
eq('묶음이 하나면 고르지 않음', S.best(S.byDay(posts.slice(0, 2)), 'views'), null);
eq('글 하나짜리 묶음은 후보가 아님', S.best([{ key: '월', n: 1, views: 99999, react: 9 }, { key: '화', n: 2, views: 10, react: 1 }, { key: '수', n: 3, views: 20, react: 2 }], 'views').key, '수');
eq('달 추이', S.byMonth(posts).map(g => [g.key, g.n]), [['2026-10', 1], ['2026-11', 4]]);
eq('글 적은 달은 추이를 말하지 않음', S.trend(posts), null);
eq('추이 오름', S.trend([{ date: '2026-10-01', views: 100 }, { date: '2026-10-08', views: 100 }, { date: '2026-11-01', views: 150 }, { date: '2026-11-08', views: 170 }]), { from: '2026-10', to: '2026-11', pct: 60, dir: 'up' });
eq('전체', (o => [o.n, o.views, o.enough, o.metric])(S.overall(posts)), [5, 3000, false, 'views']);
eq('반응률', Math.round(S.overall(posts).rate * 1000), 61);

const t = S.parseTable('날짜\t시간\t형식\t조회수\t좋아요\t댓글\t제목\n2026-11-07\t오후 7시\t릴스\t1.2만\t300\t20\t가을 메이크업\n11/14\t20:30\tShorts\t4,000\t200\t\t\n이상한 줄\t\t\t\t\t\t\n2026-11-20\t\t\t\t\t\t숫자 없음', 2026);
eq('표 붙여넣기(제목 줄 있음)', t, { rows: [{ date: '2026-11-07', at: '19:00', format: '릴스·숏폼', title: '가을 메이크업', views: 12000, likes: 300, comments: 20 }, { date: '2026-11-14', at: '20:30', format: '릴스·숏폼', title: '', views: 4000, likes: 200 }], skipped: 2 });
eq('표 붙여넣기(쉼표, 제목 줄 없음)', S.parseTable('2026-11-07,19:00,사진,500,30,2,1,0,첫 글', 2026).rows, [{ date: '2026-11-07', at: '19:00', format: '사진', title: '첫 글', views: 500, likes: 30, comments: 2, saves: 1, shares: 0 }]);
eq('칸 순서가 달라도 이름으로', S.parseTable('좋아요,게시일,도달\n10,2026-11-07,900').rows, [{ date: '2026-11-07', at: '', format: '', title: '', views: 900, likes: 10 }]);
console.log(fail ? `\n${fail}개 실패` : '\n모두 통과'); process.exit(fail ? 1 : 0);

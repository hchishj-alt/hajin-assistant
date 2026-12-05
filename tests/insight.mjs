// js/insight.js 시험: node tests/insight.mjs
import { stats, srcName, fmtSec } from '../js/insight.js';
let fail = 0; const ok = (n, c, i = '') => { if (!c) fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  · ' + JSON.stringify(i))); };
const now = new Date('2026-12-06T15:00:00+09:00').getTime(), H = 36e5;
const at = h => new Date(now - h * H).toISOString();
const rows = [
  { id: 1, at: at(1), vid: 'a', sid: 's1', first: true, path: '/', ref: 'instagram.com', sec: 30, clicks: ['문의하기'], seen: ['work', 'contact'], dev: 'phone' },
  { id: 2, at: at(0.5), vid: 'a', sid: 's1', first: true, path: '/thanks.html', ref: '', sec: 10, clicks: [], seen: [], dev: 'phone' },
  { id: 3, at: at(30), vid: 'b', sid: 's2', first: false, path: '/', ref: 'search.naver.com', sec: 120, clicks: ['문의하기', '작업 보기'], seen: ['work'], dev: 'pc' },
  { id: 4, at: at(24 * 10), vid: 'c', sid: 's3', first: true, path: '/', ref: 'google.com', sec: 5, clicks: [], seen: [], dev: 'pc' },
  { id: 5, at: at(24 * 40), vid: 'd', sid: 's4', first: true, path: '/', ref: '', sec: 5, clicks: [], seen: [], dev: 'pc' },
].sort((x, y) => y.at.localeCompare(x.at));
const s = stats(rows, 30, now);
ok('오늘·7일·30일 방문자', s.today === 1 && s.week === 2 && s.month === 3, [s.today, s.week, s.month]);
ok('기간 안 페이지 수·방문 수', s.views === 4 && s.sessions === 3 && s.visitors === 3, [s.views, s.sessions]);
ok('평균 머문 시간은 들어온 번마다 합쳐서', s.avgSec === Math.round((40 + 120 + 5) / 3), s.avgSec);
ok('재방문 비율', s.returnRate === 33, s.returnRate);
ok('날마다 30칸, 오늘 1명', s.daily.length === 30 && s.daily[29].n === 1, s.daily.slice(-2));
ok('많이 누른 버튼', s.clicks[0][0] === '문의하기' && s.clicks[0][1] === 2, s.clicks);
ok('들어온 곳 이름', srcName('l.instagram.com') === '인스타그램' && srcName('') === '직접 방문' && srcName('search.naver.com') === '네이버');
ok('많이 본 구역', s.sections[0][0] === '작업' && s.sections[0][1] === 2, s.sections);
ok('기기', s.devices.find(d => d[0] === 'PC')[1] === 2);
ok('시간 표시', fmtSec(75) === '1분 15초' && fmtSec(8) === '8초');
ok('빈 기록도 괜찮음', stats([], 7, now).visitors === 0 && stats(null, 7, now).daily.length === 7);
console.log(fail ? `실패 ${fail}개` : '모두 통과');
process.exit(fail ? 1 : 0);

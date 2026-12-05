// 명절 인사 (js/holiday.js) · 팀 방 읽음 수 (js/room.js unreadOf)
import * as HD from '../js/holiday.js';
let fail = 0; const ok = (n, c, info = '') => { if (!c) fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  · ' + JSON.stringify(info))); };
ok('설날 연휴 첫날(2/6) 3일 전에 알림', HD.dueOn('2027-02-03')?.name === '설날');
ok('그 전날·다음날은 알림 없음', !HD.dueOn('2027-02-02') && !HD.dueOn('2027-02-04'));
ok('추석 2027 알림 9/11', HD.dueOn('2027-09-11')?.name === '추석');
ok('다가오는 명절: 12/05엔 크리스마스', HD.next('2026-12-05', 30)?.name === '크리스마스');
ok('연휴 중에도 그 명절', HD.next('2027-02-07', 30)?.name === '설날');
ok('날짜는 모두 차례대로', HD.HOLIDAYS.every((x, i, a) => !i || a[i - 1].day <= x.day) && HD.HOLIDAYS.every(x => x.from <= x.day));
const L = HD.greetList([{ id: 1, name: '하', phone: '010' , group: '친구' }, { id: 2, name: '가', phone: '011', group: '팀' }, { id: 3, name: '나' }, { id: 4, name: '다', phone: '012', group: '클라이언트', deleted: true }, { id: 5, name: '라', phone: '013', group: '클라이언트' }]);
ok('번호 없는 사람·지운 사람 빼고 팀 → 거래처 → 나머지', L.map(c => c.name).join('') === '가라하', L.map(c => c.name));
ok('복사 글은 이름 탭 번호', HD.copyText([{ name: '가', phone: '010', org: 'A' }]) === '가\t010\tA');
const { unreadOf } = await import('../js/room.js').catch(() => ({}));
if (unreadOf) {
  const msgs = [{ id: 'a', from: 'm1', createdAt: '2026-12-05T10:00:00Z' }, { id: 'b', from: 'm2', createdAt: '2026-12-05T11:00:00Z' }];
  const r = unreadOf(msgs, ['m1', 'm2', 'm3'], { m1: '2026-12-05T10:00:00Z', m2: '2026-12-05T11:00:00Z' });
  ok('읽음 수: 보낸 사람 빼고 아직 안 본 사람 수', r.a === 2 - 1 && r.b === 2, r);
  ok('모두 봤으면 숫자 없음', !Object.keys(unreadOf(msgs, ['m1', 'm2'], { m1: '2026-12-05T12:00:00Z', m2: '2026-12-05T12:00:00Z' })).length);
} else ok('room.js 불러오기', false);
console.log(fail ? `실패 ${fail}` : '모두 통과'); process.exit(fail ? 1 : 0);

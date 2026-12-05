// 연휴·명절 연락 (12/05 하진: 인맥에서 연락 주기는 빼고, 연휴·명절에 연락처 목록을 한 번에 뽑아 알림)
// 날짜는 정부 발표 공휴일(음력 명절은 해마다 다름). 해가 바뀌면 아래 목록에 다음 해를 더해요.
export const HOLIDAYS = [
  { name: '크리스마스', day: '2026-12-25', from: '2026-12-25' },
  { name: '새해', day: '2027-01-01', from: '2027-01-01' },
  { name: '설날', day: '2027-02-07', from: '2027-02-06' },
  { name: '추석', day: '2027-09-15', from: '2027-09-14' },
  { name: '크리스마스', day: '2027-12-25', from: '2027-12-25' },
  { name: '새해', day: '2028-01-01', from: '2028-01-01' },
  { name: '설날', day: '2028-01-27', from: '2028-01-26' },
  { name: '추석', day: '2028-10-03', from: '2028-10-02' },
  { name: '크리스마스', day: '2028-12-25', from: '2028-12-25' },
];
const ymdAdd = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const LEAD = 3;   /* 연휴 첫날 3일 전 아침에 한 번 */
// 오늘(ymd) 알릴 명절: 연휴 첫날 LEAD일 전이 오늘이면 그 명절
export const dueOn = today => HOLIDAYS.find(x => ymdAdd(x.from, -LEAD) === today) || null;
// 다가오는 명절(오늘부터 days일 안, 연휴가 끝나기 전까지)
export const next = (today, days = 30) => HOLIDAYS.find(x => x.day >= today && x.from <= ymdAdd(today, days)) || null;
// 인사 보낼 목록: 전화번호가 있는 사람, 팀(우리 팀) 먼저 → 이름 순
export function greetList(contacts) {
  const ok = (contacts || []).filter(c => c && !c.deleted && c.name && c.phone);
  const rank = c => (c.group === '팀' ? 0 : c.group === '클라이언트' || c.group === '협력사' || c.group === '투자·지원' ? 1 : 2);
  return ok.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ko'));
}
export const copyText = list => list.map(c => `${c.name}\t${c.phone}${c.org ? '\t' + c.org : ''}`).join('\n');

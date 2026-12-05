// 오늘 화면 인사말 (12/05 하진: "기본도 가능하고 고칠 수도 있게, 좌우명이나 교훈으로"): 안부(시간 인사, 기본) · 교훈(속담·명언, 날마다 바뀜) · 직접 쓰기(내 좌우명, 날마다 돌아가거나 하나 고정)
// kv 'greet' = { mode: 'hi'|'lesson'|'mine', list: [문구...], pick: 'day'|'fixed' }. 내 기기끼리 맞춤(db.SYNC_KV)
import * as db from './db.js';

export const MODES = [['hi', '안부', '시간에 맞춘 인사 (기본)'], ['lesson', '교훈', '속담·명언이 날마다 바뀌어요'], ['mine', '직접 쓰기', '내 좌우명·다짐을 적어요']];
export const LESSONS = [
  ['천 리 길도 한 걸음부터', '속담'], ['시작이 반이다', '속담'], ['티끌 모아 태산', '속담'], ['낙숫물이 댓돌을 뚫는다', '속담'],
  ['급할수록 돌아가라', '속담'], ['백지장도 맞들면 낫다', '속담'], ['공든 탑이 무너지랴', '속담'], ['우물을 파도 한 우물을 파라', '속담'],
  ['뜻이 있는 곳에 길이 있다', '속담'], ['고생 끝에 낙이 온다', '속담'], ['말 한마디로 천 냥 빚을 갚는다', '속담'], ['가는 말이 고와야 오는 말이 곱다', '속담'],
  ['구슬이 서 말이라도 꿰어야 보배', '속담'], ['돌다리도 두들겨 보고 건너라', '속담'], ['실패는 성공의 어머니', '속담'], ['오늘 할 일을 내일로 미루지 말자', '속담'],
  ['배우고 때때로 익히면 또한 기쁘지 아니한가', '논어'], ['세 사람이 길을 가면 그중에 반드시 내 스승이 있다', '논어'], ['아는 것을 안다 하고 모르는 것을 모른다 하는 것이 아는 것이다', '논어'],
  ['멈추지 않는 한 얼마나 천천히 가는지는 문제가 되지 않는다', '공자'], ['아는 것이 힘이다', '프랜시스 베이컨'], ['적을수록 많다 (Less is more)', '미스 반 데어 로에'],
  ['좋은 디자인은 가능한 한 적게 디자인한 것이다', '디터 람스'], ['단순함은 궁극의 정교함이다', '레오나르도 다빈치'], ['영감은 일하는 중에 찾아온다', '파블로 피카소'],
  ['완벽보다 완성이 먼저다', '격언'], ['잘하려 하기보다 꾸준히 하자', '격언'], ['작은 것이 모여 큰 것을 이룬다', '격언'], ['쉬는 것도 일의 일부다', '격언'], ['오늘의 나는 어제의 나보다 한 걸음 더', '격언'],
];
const DEF = { mode: 'hi', list: [], pick: 'day' };
export async function get() { const g = await db.kvGet('greet', null); return { ...DEF, ...(g && typeof g === 'object' ? g : {}) }; }
export async function save(patch) { const next = { ...(await get()), ...patch }; next.list = (next.list || []).map(s => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 30); await db.kvSet('greet', next); return next; }
export const hiAt = (hour = new Date().getHours()) => hour < 6 ? '늦은 밤이에요' : hour < 12 ? '좋은 아침이에요' : hour < 18 ? '좋은 오후예요' : '오늘도 수고했어요';
const dayNo = d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
// 오늘 보일 문구: { t, by } 또는 null(안부 방식이거나 적은 게 없을 때)
export function line(g, d = new Date()) {
  if (!g || g.mode === 'hi') return null;
  if (g.mode === 'lesson') { const [t, by] = LESSONS[dayNo(d) % LESSONS.length]; return { t, by }; }
  const xs = (g.list || []).map(s => String(s).trim()).filter(Boolean); if (!xs.length) return null;
  return { t: g.pick === 'fixed' ? xs[0] : xs[dayNo(d) % xs.length], by: '' };
}

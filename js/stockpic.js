// 지원사업 카드 사진이 없을 때 쓰는 Unsplash 사진 (12/06 하진: 원문 포스터 → 기사 사진 → 분야에 맞는 Unsplash → 기본 배경)
// 분야(태그)마다 한 장만 골라 이 기기에 7일 기억 → Unsplash 무료 한도(시간당 50번)를 거의 안 씀. 서버 함수 somer-api가 키를 갖고 있음
import * as db from './db.js';
const Q = { 디자인: 'graphic design studio', 애니메이션: 'animation storyboard', '그림·웹툰': 'illustration drawing', AI: 'artificial intelligence technology', '영상·콘텐츠': 'video production camera', 게임: 'video game', 창업: 'startup team office', 청년: 'young creative team', 지원금: 'business planning desk', '교육·멘토링': 'mentoring workshop', '입주·공간': 'coworking space' };
const DAY = 864e5, mem = new Map(), taken = new Set(), given = new Map();
export const queryOf = tags => Q[(tags || []).find(t => Q[t])] || 'creative workspace';
/* 태그 → 사진 목록 [{ url, by, byUrl, page }] (없으면 []). 같은 분야는 여러 카드가 같이 기다림 */
function listFor(q) {
  if (mem.has(q)) return mem.get(q);
  const p = (async () => {
    const k = 'stock3:' + q; const c = await db.kvGet(k, null); if (c && Date.now() - c.at < 7 * DAY && c.pics.length) return c.pics;
    const SA = await import('./somerapi.js'); const inf = await SA.info().catch(() => ({}));
    const r = inf.unsplash ? await SA.ref(q, 'unsplash', 1).catch(() => null) : null;
    let pics = ((r && r.items) || []).slice(0, 24).map(it => ({ url: it.thumb || it.full, by: it.by || 'Unsplash', byUrl: it.byUrl || '', page: it.page || '', src: 'Unsplash' })).filter(x => x.url);
    /* 12/06 하진 "지원사업에 그림 없는 게 어디 있어": Unsplash 연결이 안 되거나 비면 키 없는 Openverse(CC 사진)로 */
    if (!pics.length) { const RS = await import('./refsearch.js'); const o = await RS.search('openverse', q, 1).catch(() => null); pics = ((o && o.items) || []).slice(0, 20).map(it => ({ url: it.thumb, by: it.by, byUrl: it.byUrl, page: it.page, src: 'Openverse ' + (it.license || '') })).filter(x => x.url); }
    if (pics.length) await db.kvSet(k, { at: Date.now(), pics }); return pics;
  })().catch(() => []);
  mem.set(q, p); return p;
}
/* 카드마다 다른 사진: 제목으로 고름 (같은 분야 카드가 다 같은 사진이 되지 않게) */
export async function forTags(tags, key = '') {
  const pics = await listFor(queryOf(tags)); if (!pics.length) return null;
  let h = 7; for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  /* 12/06: 한 화면에 같은 사진이 겹치지 않게, 이미 쓴 사진은 건너뜀(다 쓰면 다시 씀) */
  const prev = given.get(key); if (prev) return prev;
  for (let i = 0; i < pics.length; i++) { const p = pics[(h + i) % pics.length]; if (!taken.has(p.url)) { taken.add(p.url); given.set(key, p); return p; } }
  return pics[h % pics.length];
}

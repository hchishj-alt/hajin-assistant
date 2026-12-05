// 일정 종류 · 색: 일정·회의에 붙이는 분류 (팀이 같은 뜻으로 쓰게 팀에 공유, 관리는 관리자)
// 12/06 하진: 긴급·중요·보통·여유·아이디어는 기준이 애매함 → 기본은 전부 '일반'(한 색), 자주 쓰는 일정 종류만 색을 따로.
// 라벨을 안 고른 일정은 제목 말로 종류를 짐작하고, 안 맞으면 일반. (예전처럼 제목마다 다른 임의 색은 없음)
import * as db from './db.js';
export const GENERAL = { id: 'general', name: '일반', color: '#8b95a1' };   /* 직접 '일반'을 고르면 label = 'general' (제목 짐작보다 우선) */
export const DEFAULTS = [
  { id: 'due', name: '마감', color: '#e5484d', kw: '마감|제출|접수|기한|데드라인|납품|까지' },
  { id: 'meet', name: '회의', color: '#2f6fdd', kw: '회의|미팅|콜|통화|줌|zoom|킥오프|면담|상담|인터뷰|발표|보고' },
  { id: 'shoot', name: '촬영', color: '#8b5cf6', kw: '촬영|로케|녹화|녹음|라이브|편집|업로드' },
  { id: 'meal', name: '식사', color: '#f08c00', kw: '점심|저녁|아침|식사|밥|회식|브런치|커피|카페|술' },
  { id: 'trip', name: '해외·출장', color: '#0fa3a3', kw: '해외|출국|입국|비행기|항공|공항|출장|여행|숙소|호텔|CES|라스베이거스' },
  { id: 'show', name: '행사·전시', color: '#12976b', kw: '행사|전시|박람회|팝업|페어|컨퍼런스|세미나|시상식|공연|오픈' },
  { id: 'me', name: '개인', color: '#e64980', kw: '병원|치과|약속|생일|기념일|운동|헬스|필라테스|요가|미용실|가족|데이트|휴가|수업|시험' }];
const OLD = { urgent: 'due' };   /* 예전 라벨 → 새 종류. 나머지(중요·보통·여유·아이디어)는 일반 */
const OLD_IDS = new Set(['urgent', 'important', 'normal', 'easy', 'idea']);
let cache = DEFAULTS;
export async function load() { const d = await db.get('labels-main'); const l = d && !d.deleted && d.list?.length ? d.list : null;
  cache = !l || l.some(x => OLD_IDS.has(x.id)) ? DEFAULTS : l.map(x => ({ ...x, kw: x.kw ?? DEFAULTS.find(y => y.id === x.id)?.kw ?? '' })); return cache; }
export const all = () => cache;
export const find = id => cache.find(l => l.id === (OLD[id] || id)) || null;
/* 제목·장소·메모로 종류 짐작: 키워드(없으면 이름)가 맞는 첫 종류, 없으면 '' = 일반 */
export function guess(text) { const t = String(text || ''); if (!t.trim()) return '';
  for (const l of cache) { const kw = (l.kw || l.name || '').split('|').map(x => x.trim()).filter(Boolean); if (kw.some(k => /^[A-Za-z]+$/.test(k) ? new RegExp(`(^|[^A-Za-z])${k}([^A-Za-z]|$)`, 'i').test(t) : t.includes(k))) return l.id; }
  return ''; }
/* 이 일정의 종류: 고른 라벨(예전 라벨은 새 종류로) → 없으면 짐작 → 없으면 일반 */
export const of = e => { const l = e && e.label; if (l === 'general') return 'general'; if (l && find(l)) return find(l).id; if (l && OLD_IDS.has(l)) return OLD[l] || 'general'; return guess([e?.title, e?.place].filter(Boolean).join(' ')) || 'general'; };
export const colorOf = id => find(id)?.color || '';
export const colorOfItem = e => colorOf(of(e)) || GENERAL.color;
export async function save(list) { cache = list; await db.put('labelsets', { id: 'labels-main', list, team: (await db.get('team-main')) ? 'team-main' : '' }); }
db.onChange?.((col) => { if (col === 'labelsets') load(); });

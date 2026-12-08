// 종류별 입력 항목 정의 — 확인 대기함 편집과 각 페이지 직접 편집이 같은 정의를 씀
import { EXP_CATS } from './brain.js';
import * as ACT from './acts.js';
import * as SC from './scope.js';
// '누구랑' 기본값 (12/06 하진 "팀일정하면 누구랑에 멤버 다, 개인일정하면 입력한 본인"): 팀 일정 = 나 + 팀원 전원(단기 작업자 빼고), 개인·나만 보기 = 나
async function whoAuto(v) {
  const db = await import('./db.js'), S = await import('./store.js');
  const meM = await db.kvGet('me:member', null), me = meM?.name || await db.kvGet('name', '');
  if (v.scope !== 'work') return [me];
  const team = (await db.kvGet('sync:roster', [])).filter(r => r && r.name && !r.room && r.kind !== 'guest').map(r => r.name).filter(n => !me || !S.sameName(n, me));
  return [me, ...team];
}
// 누가 보는지: 팀 일정 / 개인 일정(팀도 봄) / 나만 보기. 제목 바로 아래에 두어 한 번에 고름 (11/29 하진: "알아서"는 빼고 위로)
const SCOPE = { k: 'scope', label: '누가 보나요', type: 'seg', options: SC.CHOICES, hint: '개인 일정은 팀원도 볼 수 있어요. 나만 보기는 팀에 안 보여요.', init: v => SC.of(v), live: v => SC.guess(`${v.title || ''} ${v.place || ''} ${v.memo || ''}`, { who: v.who || '' }) };
export const EXP_CAT_LIST = [...Object.keys(EXP_CATS), '기타'];
export const FIELDS = {
  event: [
    { k: 'title', label: '제목', full: true },
    SCOPE,
    { k: 'date', label: '날짜', type: 'date', req: true },
    { k: 'start', label: '시작', type: 'time' },
    { k: 'end', label: '끝', type: 'time', more: true },
    { k: 'place', label: '장소' },
    { k: 'who', label: '누구랑', type: 'people', auto: whoAuto },
    { k: 'endDate', label: '끝나는 날 (여러 날일 때)', type: 'date', more: true },
    { k: 'addr', label: '주소 (자동으로 찾음)', full: true, more: true },
    { k: 'repeat', label: '반복', type: 'select', options: [['', '안 함'], ['daily', '매일'], ['weekdays', '평일'], ['weekly', '매주'], ['biweekly', '격주'], ['monthly', '매월']], more: true },
    { k: 'remind', label: '알림 (분 전, 비우면 기본값)', type: 'number', more: true },
    { k: 'label', label: '종류', type: 'label', full: true, more: true },
    { k: 'memo', label: '메모', type: 'textarea', rows: 2, more: true },
  ],
  task: [
    { k: 'title', label: '할 일', full: true },
    { ...SCOPE, options: [['work', '팀 할 일'], ['personal', '개인 할 일'], ['private', '나만 보기']], hint: '개인 할 일은 팀원도 볼 수 있어요. 나만 보기는 팀에 안 보여요.' },
    { k: 'due', label: '마감일', type: 'date', clearable: '마감 없음' },
    { k: 'time', label: '시간', type: 'time', more: true },
    { k: 'priority', label: '중요도', type: 'select', options: [['high', '높음'], ['normal', '보통'], ['low', '낮음']], default: 'normal', more: true },
    { k: 'project', label: '프로젝트' },
    { k: 'who', label: '담당', type: 'people', single: true, placeholder: '멤버 이름으로 찾기' },   /* 12/06 08:37 하진: 할 일 담당도 멤버 이름 검색 */
    { k: 'memo', label: '메모', type: 'textarea', rows: 2, more: true },
  ],
  expense: [
    { k: 'title', label: '내용', full: true },
    { k: 'amount', label: '금액(원)', type: 'number', inputmode: 'numeric' },
    { k: 'date', label: '날짜', type: 'date' },
    { k: 'category', label: '분류', type: 'select', options: EXP_CAT_LIST },
    { k: 'pay', label: '결제 수단', type: 'select', options: ['개인카드', '법인카드', '현금', '계좌이체'] },
    { k: 'project', label: '프로젝트', more: true },
    { k: 'status', label: '처리 상태', type: 'select', options: [['todo', '정산 전'], ['submitted', '결재 요청'], ['approved', '승인됨'], ['done', '정산 완료']], default: 'todo', more: true },
    { k: 'team', label: '공유', type: 'select', options: [['auto', '알아서 (내용 보고 정함)'], ['', '나만 보기'], ['team-main', '팀에 공유']], default: 'auto', more: true },
    { k: 'memo', label: '메모', type: 'textarea', rows: 2, more: true },
  ],
  income: [
    { k: 'title', label: '내용', full: true },
    { k: 'amount', label: '금액(원)', type: 'number', inputmode: 'numeric' },
    { k: 'date', label: '받는 날 (받기로 한 날)', type: 'date' },
    { k: 'from', label: '누구에게서' },
    { k: 'project', label: '프로젝트', more: true },
    { k: 'status', label: '상태', type: 'select', options: [['due', '받을 예정'], ['got', '받음']], default: 'due', more: true },
    { k: 'team', label: '공유', type: 'select', options: [['auto', '알아서 (내용 보고 정함)'], ['', '나만 보기'], ['team-main', '팀에 공유']], default: 'auto', more: true },
    { k: 'memo', label: '메모', type: 'textarea', rows: 2, more: true },
  ],
  vendor: [
    { k: 'name', label: '업체 이름' },
    { k: 'cat', label: '분야' },
    { k: 'phone', label: '전화', type: 'tel' },
    { k: 'kakao', label: '카톡·담당자' },
    { k: 'link', label: '링크', full: true },
    { k: 'memo', label: '메모', full: true },
  ],
  buy: [
    { k: 'title', label: '상품명', full: true },
    { k: 'url', label: '링크', type: 'url', full: true },
    { k: 'price', label: '가격', type: 'number' },
    { k: 'qty', label: '수량', type: 'number' },
  ],
  contact: [
    { k: 'name', label: '이름' },
    { k: 'phone', label: '전화', type: 'tel' },
    { k: 'email', label: '이메일', type: 'email', more: true },
    { k: 'org', label: '소속' },
    { k: 'role', label: '직함·역할' },
    { k: 'group', label: '그룹', type: 'select', options: ['팀', '학교', '협력사', '클라이언트', '투자·지원', '친구', '가족', '기타'], default: '기타' },
    { k: 'birthday', label: '생일', type: 'date', more: true },
    { k: 'mbti', label: 'MBTI', type: 'select', options: [['', '모름'], ...['ISTJ', 'ISFJ', 'INFJ', 'INTJ', 'ISTP', 'ISFP', 'INFP', 'INTP', 'ESTP', 'ESFP', 'ENFP', 'ENTP', 'ESTJ', 'ESFJ', 'ENFJ', 'ENTJ'].map(x => [x, x])], default: '', more: true },
    { k: 'team', label: '누가 보나요', type: 'select', options: [['', '나만 보기'], ['team-main', '인맥에 올리기 (팀이 같이 봄)']], default: '' },
    { k: 'sns', label: 'SNS·포트폴리오', full: true, more: true },
    { k: 'memo', label: '메모', type: 'textarea', rows: 3, more: true },
  ],
  note: [
    { k: 'title', label: '제목', full: true, req: false },
    { k: 'body', label: '내용', type: 'textarea', rows: 8 },
    { k: 'project', label: '프로젝트' },
  ],
  feedback: [
    { k: 'title', label: '한 줄 요약', full: true },
    { k: 'body', label: '고칠 점 (어느 화면에서 무엇을)', type: 'textarea', rows: 5 },
  ],
  idea: [
    { k: 'title', label: '아이디어', full: true },
    { k: 'body', label: '설명', type: 'textarea', rows: 5 },
    { k: 'project', label: '프로젝트' },
  ],
  reference: [
    { k: 'title', label: '제목', full: true },
    { k: 'url', label: '링크', type: 'url', full: true },
    { k: 'project', label: '프로젝트' },
    { k: 'memo', label: '왜 좋은지', type: 'textarea', rows: 3 },
  ],
  timelog: [
    { k: 'title', label: '무엇을', full: true },
    { k: 'minutes', label: '시간(분)', type: 'number' },
    { k: 'date', label: '날짜', type: 'date' },
    { k: 'project', label: '프로젝트' },
  ],
  sns: [
    { k: 'title', label: '콘텐츠', full: true },
    { k: 'platform', label: '플랫폼', type: 'select', options: ['인스타그램', '유튜브', '틱톡', '블로그', 'X', '링크드인'] },
    { k: 'status', label: '상태', type: 'select', options: ['아이디어', '촬영', '편집', '예약', '게시'] },
    { k: 'date', label: '게시 예정일', type: 'date' },
    { k: 'caption', label: '캡션', type: 'textarea', rows: 3 },
  ],
  okr: [
    { k: 'title', label: '목표(Objective)', full: true },
    { k: 'quarter', label: '분기' },
    { k: 'owner', label: '책임자' },
  ],
  act: [
    { k: 'title', label: '이름', full: true },
    { k: 'type', label: '종류', type: 'select', options: ACT.TYPES, default: 'contest' },
    { k: 'due', label: '마감', type: 'date' },
    { k: 'link', label: '공고 링크', type: 'url', full: true },
    { k: 'body', label: '내용', type: 'textarea', rows: 3 },
    { k: 'part', label: '참가 (개인·팀)', type: 'select', options: ACT.PART, default: '', more: true },
    { k: 'teamMax', label: '팀 최대 인원', type: 'number', inputmode: 'numeric', more: true },
    { k: 'who', label: '대상', type: 'select', options: ACT.WHO, default: '', more: true },
    { k: 'region', label: '지역 제한 (없으면 비워 두기)', more: true },
    { k: 'host', label: '주최', more: true },
    { k: 'prize', label: '상금·혜택', more: true },
  ],
  grant: [
    { k: 'title', label: '사업·공모 이름', full: true },
    { k: 'org', label: '주관 기관' },
    { k: 'deadline', label: '마감일', type: 'date' },
    { k: 'amount', label: '지원 금액(원)', type: 'number' },
    { k: 'status', label: '상태', type: 'select', options: ['검토', '준비', '제출', '서류 합격', '발표', '선정', '탈락'] },
    { k: 'url', label: '공고 링크', type: 'url', full: true },
    { k: 'memo', label: '메모', type: 'textarea', rows: 3 },
  ],
};
// 보기용 한 줄 요약
export function describe(kind, d) {
  const p = [];
  if ((kind === 'event' || kind === 'task') && d.scope) { const sc = SC.of(d); p.push(kind === 'task' ? (sc === 'work' ? '팀 할 일' : sc === 'private' ? '나만 보기' : '개인 할 일') : SC.LABEL[sc]); }
  if (kind === 'event') { if (d.date) p.push(d.date.slice(5).replace('-', '/') + (d.endDate && d.endDate > d.date ? '–' + d.endDate.slice(5).replace('-', '/') : '')); if (d.start) p.push(d.start + (d.end ? '–' + d.end : '')); if (d.place) p.push(d.area && !d.place.includes(d.area) ? `${d.place} (${d.area})` : d.place); else if (d.area) p.push(d.area); if (d.project) p.push(d.project); if (d.who) p.push((w => w + (((w.charCodeAt(w.length - 1) - 0xAC00) % 28) > 0 && /[가-힣]$/.test(w) ? '과' : '와') + ' 함께')(d.who)); if (d.addr) p.push(d.addr); }
  if (kind === 'task') { if (d.due) p.push('마감 ' + d.due.slice(5).replace('-', '/')); if (d.who) p.push('담당 ' + d.who); if (d.priority === 'high') p.push('중요'); if (d.project) p.push(d.project); if (d.memo) p.push(String(d.memo).slice(0, 40)); }
  if (kind === 'expense') { p.push((Number(d.amount) || 0).toLocaleString() + '원'); if (d.category) p.push(d.category); if (d.pay) p.push(d.pay); if (d.project) p.push(d.project); if (d.memo) p.push(String(d.memo).slice(0, 40)); }
  if (kind === 'income') { p.push((Number(d.amount) || 0).toLocaleString() + '원'); p.push(d.status === 'got' ? '받음' : '받을 예정'); if (d.date) p.push(d.date.slice(5).replace('-', '/')); if (d.from) p.push(d.from); if (d.project) p.push(d.project); if (d.memo) p.push(String(d.memo).slice(0, 40)); }
  if (kind === 'contact') { if (d.phone) p.push(d.phone); if (d.org) p.push(d.org); if (d.email) p.push(d.email); }
  if (kind === 'vendor') { if (d.cat) p.push(d.cat); if (d.phone) p.push(d.phone); if (d.kakao) p.push(d.kakao); if (d.link) p.push(d.link.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]); for (const x of (d.prices || []).slice(0, 3)) p.push(`${x.item} ${Number(x.price).toLocaleString()}원${x.note ? ' (' + x.note + ')' : ''}`); if (d.memo) p.push(d.memo); }
  if (kind === 'buy') { if (d.price) p.push(Number(d.price).toLocaleString() + '원'); if (d.url) { try { p.push(new URL(d.url).hostname.replace(/^www\./, '')); } catch { } } }
  if (kind === 'timelog') { p.push(`${d.minutes}분`); if (d.project) p.push(d.project); }
  if (kind === 'reference' && d.url) { try { p.push(new URL(d.url).hostname); } catch { } }
  if (kind === 'grant' && d.deadline) p.push('마감 ' + d.deadline);
  if (kind === 'act') { p.push(ACT.typeName(d.type)); if (d.due) p.push('마감 ' + d.due.slice(5).replace('-', '/')); for (const x of [ACT.partTag(d), ACT.whoTag(d), ACT.regionTag(d), d.host, d.prize]) if (x) p.push(x); }
  if (kind === 'sns') p.push(d.platform);
  if ((kind === 'note' || kind === 'idea') && d.tags?.length) p.push(d.tags.slice(0, 4).map(t => '#' + t).join(' '));
  return p.join(' · ');
}

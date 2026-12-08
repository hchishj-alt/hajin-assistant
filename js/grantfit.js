// 지원사업 적합도(12/08 하진 지시서): 자격 판정과 점수 계산을 나눔. 날짜·금액·나이·지역·업력처럼 분명한 것은 규칙으로,
// 지원 항목의 뜻 풀이·근거는 AI(2단계, js/grantai.js)가 보탬. 모르는 것은 짐작하지 않고 '확인 필요'.
// 화면은 modules/radar.js, 시험 tests/grantfit.mjs
import { REGIONS, plain, elig, formsOf, official } from './grantinfo.js';

/* 팀 조건(설정은 지원사업 › 우리 팀 조건). 빈 값 = 모름 → 그 조건은 '확인 필요' */
export const STATUSES = ['대학생', '휴학생', '재직자', '프리랜서', '예비창업자', '사업자'];
export const NEEDS = ['장비', '재료비', '소프트웨어', '사업화자금', '마케팅·홍보', '인건비·외주', '연구개발', '공간', '교육·멘토링'];
export const EMPTY = { age: '', home: [], biz: '', status: [], bizReg: '', bizYears: '', field: '', project: '', needs: [], want: '', selfPay: '', uses: '' };
const PROV = { 충주: '충북', 청주: '충북', 평택: '경기', 수원: '경기', 성남: '경기', 춘천: '강원', 원주: '강원', 강릉: '강원', 포항: '경북', 창원: '경남', 전주: '전북', 천안: '충남' };
export const provOf = r => PROV[r] || (REGIONS.includes(r) ? r : REGIONS.find(x => String(r || '').startsWith(x)) || '');
const arr = v => Array.isArray(v) ? v : v ? [v] : [];
export const norm = p => ({ ...EMPTY, ...(p || {}), home: arr(p && p.home).map(provOf).filter(Boolean), status: [...((p && p.status) || [])], needs: [...((p && p.needs) || [])] });
export const profKey = p => { const n = norm(p); return JSON.stringify([n.age, n.home, n.biz, n.status, n.bizReg, n.bizYears, n.field, n.project, n.needs, n.want, n.selfPay, n.uses]); };
/* 프로필 해시: AI 결과를 같은 공고·같은 조건이면 다시 씀 */
export const hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);

const textOf = it => `${it.orig && it.orig.t || ''} ${it.title || ''} ${plain(it.desc)} ${it.target ? '지원대상 ' + it.target : ''}`;
const titleOf = it => it.orig && it.orig.t && it.orig.t.length > 6 ? it.orig.t : (it.title || '');
const day = d => d ? new Date(d + 'T00:00:00+09:00') : null;
const diff = (a, b) => Math.round((day(a) - day(b)) / 864e5);

/* 모집 상태: open 모집 중 · soon 모집 예정 · closed 끝남 · unknown 날짜 못 읽음 */
export function statusOf(it, today) {
  if (!official(it)) return { st: 'unknown', due: '', start: '', why: '공식 공고를 아직 못 찾은 기사' };   /* 기사에서 읽은 날짜는 믿지 않음 */
  const due = it.due || it.deadline || (it.orig && it.orig.due) || '';
  const m = String(it.period || '').match(/(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})?/);
  const start = m ? m[1] : '';
  if (/취소|철회|연기\s*공고/.test(titleOf(it))) return { st: 'closed', due, start, why: '취소·연기 공고' };
  if (due && diff(due, today) < 0) return { st: 'closed', due, start };
  if (start && diff(start, today) > 0) return { st: 'soon', due, start };
  if (!due) return { st: /예정|사전\s*안내|예고/.test(titleOf(it)) ? 'soon' : 'unknown', due, start };
  return { st: 'open', due, start, dday: diff(due, today) };
}
export const ST_LABEL = { open: '모집 중', soon: '모집 예정', closed: '모집 끝', unknown: '모집 기간 확인 필요' };

/* 금액: '최대 3.5억원', '최대 30백만원', '최대 600만원' → 만 원 */
export function amountOf(it) {
  const t = textOf(it); let best = 0, raw = '';
  for (const m of t.matchAll(/(?:최대|최고|한도|이내|까지|당|별)?\s*([\d,]+(?:\.\d+)?)\s*(억|천만|백만|만)\s*원/g)) {
    const n = parseFloat(m[1].replace(/,/g, '')); const v = n * { 억: 10000, 천만: 1000, 백만: 100, 만: 1 }[m[2]];
    if (v > best && v < 1e7) { best = v; raw = m[0].trim(); }
  }
  return best ? { man: Math.round(best), raw } : null;
}
export const won = man => man >= 10000 ? `${+(man / 10000).toFixed(2)}억 원` : `${man.toLocaleString('ko-KR')}만 원`;

/* 자부담: none 없음 · yes 있음 · '' 공고에 안 적힘 */
export function selfPayOf(it) {
  const t = textOf(it);
  if (/자부담\s*(?:금\s*)?(?:없|0\s*%|면제)|전액\s*(?:무상\s*)?지원|무료\s*(?:지원|제공|교육|참여)|본인\s*부담\s*없/.test(t)) return { v: 'none' };
  const m = t.match(/(?:자부담|자기\s*부담|본인\s*부담|대응\s*자금|민간\s*부담)[^.☞]{0,24}/);
  if (m) { const p = m[0].match(/(\d{1,2})\s*%/); return { v: 'yes', raw: m[0].trim(), pct: p ? +p[1] : null }; }
  return { v: '' };
}

/* 지원 항목(규칙): 공고 문구에 나오면 '조건부 가능'(집행 기준은 공고문·지침 확인), 금지 문구면 '명시적 불가'. '명시적 허용'은 AI가 근거 문장을 찾았을 때만 */
const ITEM_RE = {
  장비: [/장비|기계\s*장치|기자재|비품|하드웨어|컴퓨터|노트북|\bPC\b|GPU|그래픽\s*카드|촬영\s*장비|장비\s*구입/i],
  재료비: [/재료비|시제품|원\s*부자재|부자재|원료|소모품/],
  소프트웨어: [/소프트웨어|\bSW\b|라이선스|라이센스|구독|클라우드|솔루션\s*도입|툴\s*(?:비용|지원)/i],
  사업화자금: [/사업화\s*자금|사업화|창업\s*자금|지원금|보조금|바우처|정책\s*자금|사업비/],
  '마케팅·홍보': [/마케팅|홍보|광고|판로|전시회|박람회|브랜딩|홍보물/],
  '인건비·외주': [/인건비|외주|용역|채용|고용|인력/],
  연구개발: [/연구\s*개발|R\s*&\s*D|기술\s*개발|과제/i],
  공간: [/입주|공간|사무실|작업실|오피스|스튜디오\s*(?:제공|지원)/],
  '교육·멘토링': [/교육|멘토링|컨설팅|아카데미|코칭|특강|캠프/],
};
const NO_RE = { 장비: /(?:장비|기계\s*장치|비품|기자재|자산)[^.]{0,20}(?:구입|구매|취득)[^.]{0,14}(?:불가|제외|불인정|안\s*됨|지원\s*하지\s*않)/, 재료비: /재료비[^.]{0,16}(?:불가|제외|불인정)/, 인건비·외주: /인건비[^.]{0,16}(?:불가|제외|불인정)/ };
export function itemsOf(it) {
  const t = textOf(it); const out = {};
  for (const n of NEEDS) {
    if (NO_RE[n] && NO_RE[n].test(t)) { out[n] = { st: 'no', by: 'rule', why: (t.match(NO_RE[n]) || [''])[0].trim() }; continue; }
    const m = ITEM_RE[n].map(re => t.match(re)).find(Boolean);
    if (m) out[n] = { st: 'cond', by: 'rule', why: `공고에 '${m[0].trim()}' 언급 (실제 집행 가능 여부는 공고문·집행 지침 확인)` };
  }
  return out;
}
export const ITEM_ST = { yes: '명시적 허용', cond: '조건부 가능', check: '확인 필요', no: '명시적 불가' };

/* 대상이 아닌 모집(규칙으로 분명한 것만): 농어업인·어르신·주거·돌봄 등 */
const NOT_US = [[/농업인|어업인|축산인|임업인|재배\s*농가|농가|농업\s*법인|어업\s*경영|수산업\s*경영|귀농|귀어|귀촌|해녀|어촌|창업농|청년농|후계농|영농|어선/, '농어업인 대상'], [/(?:이용|수혜)\s*가구|가구\s*모집/, '가구(가정) 대상'], [/노인|어르신|시니어|신중년|중장년/, '중장년·어르신 대상'], [/임대\s*주택|행복\s*주택|공공\s*주택|입주자\s*모집/, '주택 입주자 모집'], [/장애인\s*(?:기업|일자리)|자활|돌봄\s*(?:인력|종사)|요양|보육\s*교사|어린이집/, '복지·돌봄 종사자 대상'], [/초등|중학생|고등학생|청소년\s*(?:대상|만)/, '청소년 대상']];

/* 자격 판정: 항목마다 ok · check(확인 필요) · no(불충족) */
export function eligOf(it, prof) {
  const p = norm(prof), t = textOf(it), T = titleOf(it), items = [];
  for (const [re, why] of NOT_US) if (re.test(T) || re.test(it.target || '')) items.push({ k: '대상', st: 'no', why });
  /* 나이: '만 18세 이상 ~ 만 39세 이하', '만 39세 이하', '만 40세 미만' */
  const a = t.match(/만\s*(\d{2})\s*세\s*(?:이상)?\s*(?:~|∼|-|부터)\s*(?:만\s*)?(\d{2})\s*세\s*(이하|미만)?/) || t.match(/만\s*(\d{2})\s*세\s*(이하|미만)/);
  if (a) {
    const lo = a[3] !== undefined || /~|∼|-|부터/.test(a[0]) ? +a[1] : 0, hi = a[3] !== undefined || /~|∼|-|부터/.test(a[0]) ? +a[2] : +a[1], lt = /미만/.test(a[0]);
    const lim = `만 ${lo ? lo + '~' : ''}${hi}세 ${lt ? '미만' : '이하'}`;
    if (p.age === '' || p.age == null) items.push({ k: '나이', st: 'check', why: `${lim} (대표 나이 모름)` });
    else { const g = +p.age; items.push({ k: '나이', st: g >= lo && (lt ? g < hi : g <= hi) ? 'ok' : 'no', why: lim }); }
  } else if (/청년/.test(T)) items.push({ k: '나이', st: p.age === '' ? 'check' : +p.age <= 34 ? 'ok' : 'check', why: '청년 대상(나이 기준은 공고문 확인)' });
  /* 지역: 제목에 적힌 지역만 제한으로 봄 */
  const regs = elig({ ...it, title: T }).regions;
  if (regs.length) {
    const mine = [...p.home, provOf(p.biz)].filter(Boolean);
    if (!mine.length) items.push({ k: '지역', st: 'check', why: `${regs.join('·')} 한정 (팀 지역 모름)` });
    else items.push({ k: '지역', st: regs.some(r => mine.includes(r)) ? 'ok' : 'no', why: `${regs.join('·')} 한정` });
    const loc = T.match(/^\s*\[[^\]]+\]\s*([가-힣]{1,5}(?:시|군|구))\s/);
    if (loc && items[items.length - 1].st === 'ok') items.push({ k: '지역', st: 'check', why: `${loc[1]} 주민·사업장만일 수 있음` });
  }
  /* 사업자 여부·업력 */
  const pre = /예비\s*창업자?\s*(?:대상|만|모집|\(|를)|사업자\s*등록\s*(?:전|이\s*없|하지\s*않은)|창업\s*(?:희망|준비)\s*(?:자|청년)/.test(t);
  const yrs = t.match(/(?:창업|업력)\s*(\d{1,2})\s*년\s*(이내|이하|미만)/);
  const sure = !pre && (yrs || /(?:중소|창업|벤처|스타트업|제조|수출)\s*기업\s*(?:대상|모집)|참가\s*(?:기업|업체)\s*모집|입주\s*기업\s*모집|소상공인\s*(?:대상|모집)|사업자\s*(?:등록\s*)?(?:필수|보유)|법인\s*(?:사업자\s*)?대상/.test(T + ' ' + t));
  const byCat = !pre && !sure && /^(?:중소기업|소상공인|중견기업)$/.test(it.target || '');
  if (pre) items.push({ k: '사업자', st: p.bizReg === '' ? 'check' : p.bizReg === 'no' ? 'ok' : 'no', why: '예비창업자(사업자 등록 전) 대상' });
  else if (sure) items.push({ k: '사업자', st: p.bizReg === '' ? 'check' : p.bizReg === 'yes' ? 'ok' : 'no', why: '기업·사업자 대상' });
  else if (byCat) items.push({ k: '사업자', st: p.bizReg === 'yes' ? 'ok' : 'check', why: `기업마당 분류상 ${it.target} 대상(공고문 확인)` });
  if (yrs && !pre) { const lim = +yrs[1], lt = yrs[2] === '미만';
    if (p.bizReg === 'no') { /* 사업자 없음이면 위에서 이미 no */ }
    else if (p.bizYears === '' || p.bizYears == null) items.push({ k: '업력', st: 'check', why: `창업 ${lim}년 ${yrs[2]} (업력 모름)` });
    else items.push({ k: '업력', st: (lt ? +p.bizYears < lim : +p.bizYears <= lim) ? 'ok' : 'no', why: `창업 ${lim}년 ${yrs[2]}` }); }
  /* 대학생 한정 */
  if (/대학생\s*(?:대상|만)|재학생\s*(?:대상|만)|대학\s*재학\s*중/.test(t)) items.push({ k: '신분', st: !p.status.length ? 'check' : p.status.some(s => /대학생|휴학생/.test(s)) ? 'ok' : 'no', why: '대학생 대상' });
  const verdict = items.some(x => x.st === 'no') ? 'no' : items.some(x => x.st === 'check') || !items.length ? 'check' : 'ok';
  return { verdict, items, none: !items.length };
}

const tokens = s => String(s || '').split(/[\s,·/()]+/).map(w => w.replace(/(을|를|이|가|은|는|의|에|와|과|으로|로)$/, '')).filter(w => w.length >= 2);
const ART = /그림|일러스트|웹툰|만화|애니|캐릭터|디자인|\bAI\b|인공지능|생성형|모션|영상|콘텐츠|미디어|크리에이|게임|브랜딩|숏폼|유튜브/i;
const OFF = /제조|농업|농식품|농촌|원예|수산|축산|식품|바이오|의료|헬스케어|반도체|이차전지|배터리|소재|부품|화학|조선|선박|쇄빙|해양|항만|물류|건설|원전|방산|에너지|전력|수소|자동차|모빌리티|스마트\s*공장|여행사|석사|박사|대학원/;

/* 100점: 자격 30 · 지원 내용 25 · 금액 15 · 자부담 10 · 시기 10 · 연관성 10. ai = 2단계 결과(있으면 지원 항목·연관성에 씀) */
export function fit(it, prof, today, ai = null) {
  const p = norm(prof), t = textOf(it), checks = [], why = [];
  const st = statusOf(it, today), el = eligOf(it, p), amt = amountOf(it), sp = selfPayOf(it);
  const items = itemsOf(it);
  for (const [n, x] of Object.entries((ai && ai.items) || {})) if (x.st !== 'check' || !items[n]) items[n] = x;   /* AI가 '확인 필요'라고만 하면 규칙이 찾은 언급을 남김 */
  /* A 자격 30 */
  let A = el.verdict === 'no' ? 0 : 30 - el.items.filter(x => x.st === 'check').length * 6 - (el.none ? 12 : 0); A = Math.max(el.verdict === 'no' ? 0 : 10, A);
  for (const x of el.items) if (x.st === 'check') checks.push(x.why);
  if (el.none) checks.push('신청 자격(공고문 확인)');
  /* B 지원 내용·사용 목적 25: 팀이 필요한 항목과 공고 지원 항목이 겹치는지. 명시적 허용 > 조건부 > 언급 없음 */
  let B;
  if (!p.needs.length) { B = 12; checks.push('우리가 필요한 지원(팀 조건에 적으면 정확해져요)'); }
  else {
    const hit = p.needs.map(n => items[n]).filter(Boolean), yes = hit.filter(x => x.st === 'yes').length, cond = hit.filter(x => x.st === 'cond').length, no = p.needs.filter(n => items[n] && items[n].st === 'no');
    B = Math.min(25, yes * 13 + cond * 8 + (yes + cond ? 4 : 0)); if (!yes && !cond) B = formsOf(it).includes('돈') ? 6 : 2;
    const both = p.needs.includes('장비') && p.needs.includes('재료비');
    for (const n of p.needs) { const x = items[n]; if (!x) checks.push(`${n} 지원 여부`); else if (x.st === 'cond') checks.push(`${n}: 조건부(집행 기준 확인)`); }
    if (both && items.재료비 && !items.장비) checks.push('장비 구입은 재료비와 별개라 따로 확인');
    if (no.length) why.push(`${no.join('·')}은 공고에서 안 된다고 함`);
    const good = p.needs.filter(n => items[n] && (items[n].st === 'yes' || items[n].st === 'cond'));
    if (good.length) why.push(`필요한 ${good.join('·')} 관련 지원이 있음${good.every(n => items[n].st === 'yes') ? '' : '(조건 확인)'}`);
  }
  /* C 금액·실질 혜택 15: 목적에 못 쓰면 크더라도 낮게 */
  let C = amt ? (p.want ? (amt.man >= +p.want ? 15 : amt.man >= +p.want / 2 ? 11 : 7) : 10) : 6;
  if (!amt) checks.push('지원 금액');
  if (p.needs.length && B <= 6) C = Math.min(C, 5);
  /* D 자부담·참여 부담 10 */
  let D = sp.v === 'none' ? 10 : sp.v === 'yes' ? (p.selfPay === 'yes' ? 6 : p.selfPay === 'no' ? 1 : 4) : 6;
  if (sp.v === '') checks.push('자부담 여부');
  if (sp.v === 'yes' && p.selfPay === '') checks.push('자부담 낼 수 있는지');
  if (/교육\s*(?:이수|참여)\s*(?:필수|의무)|의무\s*(?:교육|참여)|정산|결과\s*보고/.test(t)) D = Math.max(0, D - 1);
  /* E 시기 10: 마감이 멀다고 크게 깎지 않음 */
  const E = st.st === 'closed' ? 0 : st.st === 'soon' ? 5 : st.st === 'unknown' ? 5 : st.dday <= 7 ? 10 : st.dday <= 30 ? 9 : 8;
  if (st.st === 'unknown') checks.push(official(it) ? '모집 기간' : '공식 공고(기사만 있음)');
  /* F 프로젝트 연관성 10 */
  const mineW = tokens(`${p.field} ${p.project} ${p.uses}`).filter(w => !/지원|사업|프로젝트|제작|개발|진행/.test(w));
  const hitW = mineW.filter(w => t.includes(w));
  let F = hitW.length ? Math.min(10, 5 + hitW.length * 2) : ART.test(t) ? 6 : 3; const off = OFF.test(titleOf(it)) && !hitW.length; if (off) F = 0;
  if (ai && typeof ai.rel === 'number') F = Math.max(0, Math.min(10, Math.round(ai.rel)));
  if (off) checks.push('우리 분야와 달라 보임'); if (hitW.length) why.unshift(`우리 분야(${[...new Set(hitW)].slice(0, 3).join('·')})와 맞음`); else if (ART.test(t) && !mineW.length) why.unshift('콘텐츠·디자인 쪽 공고');
  if (ai && ai.why) why.unshift(ai.why);
  const total = Math.round(A + B + C + D + E + F);
  /* 정렬 무리: 1 신청 가능+자격 충족 · 2 신청 가능(또는 기간 모름)+일부 확인 · 3 모집 예정 · 4 불충족·끝남(기본 목록에서 뺌) */
  const group = el.verdict === 'no' || st.st === 'closed' ? 4 : st.st === 'soon' ? 3 : el.verdict === 'ok' && st.st === 'open' ? 1 : 2;
  return { total, parts: { A, B, C, D, E, F }, group, st, el, amt, sp, items, checks: [...new Set(checks)], why: [...new Set(why)].slice(0, 3), ai: !!ai };
}

/* 같은 무리 안에서 점수 ↓, 같으면 마감 가까운 순 */
export function cmp(a, b) {
  return a.group - b.group || b.total - a.total || ((a.st.due || '9999') < (b.st.due || '9999') ? -1 : (a.st.due || '9999') > (b.st.due || '9999') ? 1 : 0);
}
export const SORTS = [['ai', 'AI 추천순'], ['new', '최신순'], ['due', '마감 임박순'], ['amt', '지원금 높은순']];
export function sorter(k) {
  if (k === 'new') return (a, b) => String(b.it.date || '').localeCompare(String(a.it.date || ''));
  if (k === 'due') return (a, b) => (a.f.st.due || '9999').localeCompare(b.f.st.due || '9999');
  if (k === 'amt') return (a, b) => ((b.f.amt && b.f.amt.man) || 0) - ((a.f.amt && a.f.amt.man) || 0) || cmp(a.f, b.f);
  return (a, b) => cmp(a.f, b.f);
}
/* 거르기: free 자부담 없는 것만 · gear 장비·재료비 · open 신청 가능만 · check 자격 확인 필요 포함(끄면 자격 충족만) */
export function pass(f, o = {}) {
  if (f.group === 4) return false;
  if (o.free && f.sp.v !== 'none') return false;
  if (o.gear && !['장비', '재료비'].some(n => f.items[n] && f.items[n].st !== 'no')) return false;
  if (o.open && f.st.st !== 'open') return false;
  if (o.check === false && f.el.verdict !== 'ok') return false;
  return true;
}
const ST4 = ['yes', 'cond', 'check', 'no'];
const squash = s => String(s || '').replace(/\s+/g, '').replace(/[·ㆍ・]/g, '');
const ST = ST4;
/* AI 답 다듬기(순수 함수, 시험 tests/grantfit.mjs): 근거 문장이 원문에 없으면 확정 표시를 낮춤 */
export function cleanAI(out, page) {
  const P = squash(page); const items = {};
  for (const n of NEEDS) {
    const x = out && out.items && out.items[n]; if (!x || !ST.includes(x.st)) continue;
    const q = String(x.quote || '').slice(0, 200).trim(), found = q.length >= 6 && P.includes(squash(q));
    let st = x.st; if ((st === 'yes' || st === 'no') && !found) st = st === 'yes' ? 'cond' : 'check';
    if (st === 'cond' && !found && !q) st = 'check';
    items[n] = { st, by: 'ai', why: String(x.why || '').slice(0, 120), quote: found ? q : '', src: found ? String(x.where || '공고문').slice(0, 40) : '' };
  }
  const list = (a, k = 5) => (Array.isArray(a) ? a : []).map(s => String(s || '').trim()).filter(s => s && s.length < 160).slice(0, k);
  const rel = Number(out && out.rel);
  return {
    items, rel: Number.isFinite(rel) ? Math.max(0, Math.min(10, Math.round(rel))) : null,
    why: String(out && out.why || '').slice(0, 90), summary: String(out && out.summary || '').slice(0, 300),
    excl: list(out && out.excluded), duty: list(out && out.duties), uses: list(out && out.uses, 3), before: list(out && out.before),
    docs: list(out && out.docs, 4),
  };
}

export { REGIONS };

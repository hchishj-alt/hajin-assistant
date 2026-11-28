// 툴 비용 줄이기 (지원사업 화면의 한 칸). 하진이 정한 순서(11/29): 참여 부담이 가벼운 것 먼저 → 아끼는 금액 → 마감.
// 목록은 공식 페이지를 읽고 적은 것만 넣고, 읽은 날(checked)과 아직 분명하지 않은 점(unsure)을 같이 적는다. 화면 없이 도는 순수 함수만 둔다.

export const EFFORT = { light: { label: '가볍게', rank: 0, chip: 'ok' }, mid: { label: '보통', rank: 1, chip: 'warn' }, heavy: { label: '빡셈', rank: 2, chip: 'bad' } };
export const KIND = { student: '학생 할인', place: '공간·장비', credit: '회사 크레딧', gov: '정부 지원', swap: '무료로 바꾸기' };
export const CHECKED = '2026-11-28';

// tools: 이 항목이 줄여 주는 툴 이름(우리가 내는 툴과 맞춰 봄). free: 맞는 툴 요금을 통째로 아낌. payWon: 바꾸면 한 달에 내게 되는 돈. saveWon: 정가 기준으로 한 달에 아끼는 돈(확인된 숫자만, 우리가 그 툴을 안 낼 때 순서를 정하는 데 씀)
export const CATALOG = [
  { id: 'figma-edu', kind: 'student', effort: 'light', title: 'Figma 학생·교육자 요금제', tools: ['figma', '피그마'], free: true,
    why: '학교 이메일로 신청서 한 장', who: '대학생·고등학생·교육자 (학교 이메일)', save: '유료 Professional 요금제를 무료로',
    how: 'figma.com/education/apply 에서 학교 이메일로 신청해요. 대학생은 재학 확인을 한 번 거치고, 1년마다 다시 신청해요.',
    unsure: '공식 안내에 "일부 지역"이라고만 적혀 있어요. 우리 학교가 되는지는 신청해 봐야 알아요.', url: 'https://help.figma.com/hc/en-us/articles/360041061214', checked: CHECKED },
  { id: 'autodesk-edu', kind: 'student', effort: 'light', title: 'Autodesk 교육용 (Maya 등)', tools: ['maya', '마야', '3ds max', 'autodesk', '오토데스크'], free: true,
    why: '재학 확인만 하면 됨', who: '재학 중인 학생·교육자', save: 'Maya를 포함한 프로그램을 1년 무료로, 재학 중이면 해마다 다시',
    how: '오토데스크 교육 페이지에서 재학 확인을 하고 받아요. 끝나기 30일 전부터 다시 신청할 수 있어요.', unsure: '', url: 'https://www.autodesk.com/education/edu-software/overview', checked: CHECKED },
  { id: 'adobe-student', kind: 'student', effort: 'light', title: 'Adobe Creative Cloud 학생 요금', tools: ['adobe', '어도비', 'creative cloud', '포토샵', 'photoshop', '프리미어', 'premiere', '일러스트', 'illustrator', '애프터 이펙트', 'after effects', '에펙'], saveWon: 66900, payWon: 21000,
    why: '학교 이메일로 결제만', who: '만 13세 이상 재학생', save: '모든 앱 첫해 월 21,000원 (정가 월 87,900원). 둘째 해부터 월 53,100원',
    how: '학교 이메일로 결제해요. 안 되면 결제 뒤에 재학 서류를 낼 수 있어요. 1년 약정이에요.',
    unsure: '첫해 21,000원 행사는 11월 27일까지라고 적혀 있었어요. 지금 가격은 페이지에서 확인해 주세요.', url: 'https://www.adobe.com/kr/education/students/creativecloud', checked: CHECKED },
  { id: 'google-ai-plus', kind: 'student', effort: 'light', title: 'Google AI Plus 학생 1년 무료 (Gemini)', tools: ['gemini', '제미나이', 'google ai', '구글 ai', 'google one'], free: true, saveWon: 7500, deadline: '2026-12-31',
    why: '재학 확인과 결제 수단 등록', who: '만 18세 이상 대학(원)생', save: '1년 무료 (저장 공간 400GB 포함). 끝나면 월 7,500원이 자동으로 결제돼요',
    how: 'gemini.google/kr/students 에서 신청해요. 결제 수단을 넣어야 하니, 1년이 끝나기 전에 해지 알림을 걸어 두세요.',
    unsure: '약관의 12월 31일이 신청 마감인지 쓰는 기한인지 분명하지 않아요. 서두르는 편이 안전해요.', url: 'https://gemini.google/kr/students/?hl=ko', checked: CHECKED },
  { id: 'notion-edu', kind: 'student', effort: 'light', title: 'Notion 교육 요금제', tools: ['notion', '노션'],
    why: '학교 이메일로 버튼 한 번', who: '대학의 학생·교사 (학교 이메일, 학생증은 안 받음)', save: '교육 요금제 무료 (혼자 쓰는 공간, 손님 100명, 10GB)',
    how: '설정 › 요금제 업그레이드 › 무료 교육 요금제 받기. 1년마다 다시 확인해요.', unsure: '한 사람용이라 팀 공간 요금은 그대로예요.', url: 'https://www.notion.com/en-us/help/notion-for-education', checked: CHECKED },
  { id: 'github-copilot', kind: 'student', effort: 'light', title: 'GitHub Copilot 학생 요금제', tools: ['copilot', '코파일럿', 'github'], free: true,
    why: '학생 인증 신청 한 번', who: 'GitHub Education 인증을 받은 학생', save: 'Copilot 학생 요금제 무료 (달마다 자격을 다시 봄)',
    how: 'github.com/settings/education/benefits 에서 신청해요.', unsure: '', url: 'https://docs.github.com/en/copilot/how-tos/copilot-on-github/set-up-copilot/enable-copilot/set-up-for-students', checked: CHECKED },
  { id: 'media-center', kind: 'place', effort: 'light', title: '시청자미디어센터 장비·편집실·녹음실', tools: ['카메라', '조명', '마이크', '스튜디오', '편집실', '녹음', '장비'], region: '서울',
    why: '회원 가입 뒤 짧은 교육을 받으면 정회원', who: '누구나 (돈 받고 만드는 것이 아닌 콘텐츠)', save: '캠코더·카메라·조명·무선 마이크 대여, 편집실, 녹음실, 1인 미디어 제작실이 무료',
    how: '회원 가입 뒤 센터 교육을 받으면 장비와 시설을 빌릴 수 있어요.',
    unsure: '2021~2022년 서울시 안내 글 기준이에요. 외주처럼 돈 받는 작업에는 못 쓸 수 있고, 대구·충북 센터의 조건은 따로 물어봐야 해요.', url: 'https://mediahub.seoul.go.kr/archives/2004841', checked: CHECKED },
  { id: 'daegu-ckl', kind: 'place', effort: 'mid', title: '대구콘텐츠코리아랩', tools: ['스튜디오', '편집실', '장비', '작업 공간'], region: '대구',
    why: '쓰는 조건을 아직 몰라서 먼저 물어봐야 함', who: '콘텐츠 창작자·기업', save: '시설 이용 신청을 받는 곳 (대구 동구 동대구로 471 대구콘텐츠센터 9·10층)',
    how: '전화 053-215-4900 으로 시설·장비 이용 조건을 물어보세요.', unsure: '무료인지, 누가 쓸 수 있는지는 공식 페이지에 적혀 있지 않았어요.', url: 'https://www.kocca.kr/kocca/subPage.do?menuNo=204991', checked: CHECKED },
  { id: 'ms-startups', kind: 'credit', effort: 'mid', title: 'Microsoft for Startups (Azure 크레딧)', tools: ['azure', '애저'],
    why: '가입은 쉽지만 사업자 확인을 거쳐야 더 받음', who: 'Azure를 처음 쓰는 스타트업 (투자를 안 받았어도 됨)', save: '처음 1,000달러(90일), 사업자 확인 뒤 4,000달러 더(180일)',
    how: 'startups.microsoft.com 에서 신청해요. 보통 3영업일 안에 검토돼요.', unsure: '구독료가 아니라 Azure 서버·AI 사용료에만 써요. 공식 안내 두 곳의 금액 설명이 서로 달랐어요.', url: 'https://learn.microsoft.com/en-us/startups/changes-microsoft-for-startups', checked: CHECKED },
  { id: 'swap-video', kind: 'swap', effort: 'light', title: '영상 편집을 무료 프로그램으로', tools: ['프리미어', 'premiere', '영상 편집', 'davinci', '다빈치', '캡컷', 'capcut'],
    why: '설치만 하면 됨', who: '누구나', save: 'DaVinci Resolve 무료판으로 바꾸면 편집 프로그램 구독료가 안 들어요',
    how: '지금 하는 작업이 무료판으로 되는지 한 편만 먼저 만들어 보세요.', unsure: '공식 페이지로 확인하지 못했어요. 무료판에서 빠지는 기능을 먼저 봐 주세요.', url: 'https://www.blackmagicdesign.com/products/davinciresolve', checked: '' },
  { id: 'cloud-voucher', kind: 'gov', effort: 'heavy', biz: true, title: 'AI 통합 바우처 (클라우드 바우처)', tools: ['클라우드', 'aws', '서버', 'saas'],
    why: '사업자가 있어야 하고 신청서를 내서 뽑혀야 함', who: '국내 중소기업', save: '클라우드 서비스 이용료의 최대 80% (기업당 최대 6,910만 원, 우리 부담 20%)',
    how: '클라우드 서비스 지원 포털에서 신청해요. 2026년에는 4월 3일~21일에 받았어요.', unsure: '2026년 접수는 끝났어요. 2027년 공고는 아직 안 나왔어요.', url: 'https://www.nipa.kr/home/2-2/16518', checked: CHECKED },
  { id: 'data-voucher', kind: 'gov', effort: 'heavy', biz: true, title: '데이터 바우처·AI 바우처', tools: ['데이터', 'ai 개발'],
    why: '사업계획서와 평가가 있는 큰 사업', who: '데이터 바우처는 예비 창업자·스타트업·중소기업, AI 바우처는 소상공인·중소기업 등', save: '2026년 기준 데이터 바우처 120개 과제 72억 원, AI 바우처 130개 과제(과제당 2억 원 안팎)',
    how: '해마다 초에 공고가 나와요. 기업마당이나 NIPA 공고를 봐 주세요.', unsure: '신청 시기와 낼 서류는 기사에 없었어요. 구독료를 줄이는 용도와는 거리가 있어요.', url: 'https://m.etnews.com/20260319000418', checked: CHECKED },
];
// 학생 할인이 없다고 알려진 것 (찾아 헤매지 않게). 공식 페이지가 아니라 다른 글에서 본 것이라 전부 확인 필요
export const NONE = [
  ['Claude', '개인 학생 할인은 없고, 학교가 계약한 교육 요금제만 있다고 해요.'],
  ['ChatGPT', '학생 무료 행사는 미국 학생만 대상이었다고 해요.'],
  ['Canva', '대학생 요금은 없고 초·중·고만 무료라고 해요.'],
  ['Cursor · Grok', '학생 할인이 없다고 해요.'],
];

const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
// 우리가 내는 툴 가운데 이 항목과 맞는 것
export function matchSubs(item, subs = []) {
  const al = (item.tools || []).map(norm).filter(Boolean);
  return subs.filter(s => { const n = norm(s.name); return n.length >= 2 && al.some(a => n.includes(a) || (n.length >= 3 && a.includes(n))); });
}
export const monthly = (subs = []) => subs.reduce((t, s) => t + (Number(s.cost) || 0), 0);
// 한 달에 얼마나 아끼는지: 우리가 내는 툴이면 내는 돈에서 바꾼 뒤 낼 돈을 뺀 만큼(무료가 되면 전부), 안 내는 툴이면 정가 기준 숫자
export function saving(item, subs = []) {
  const paid = monthly(matchSubs(item, subs));
  if (!paid) return item.saveWon || 0;
  return item.free ? paid : item.payWon != null ? Math.max(0, paid - item.payWon) : 0;
}
// 우리가 내는 돈 가운데 줄일 수 있는 돈: 툴마다 가장 많이 줄여 주는 길 하나에만 묶어서 셈 (같은 툴을 두 번 세지 않게, 끝난 것·숨긴 것은 빼고)
export function canSave(subs = [], items = CATALOG, { today = '', hide = [] } = {}) {
  const live = items.filter(it => !hide.includes(it.id) && !(it.deadline && today && it.deadline < today)), groups = new Map();
  for (const s of subs) { if (!(Number(s.cost) > 0)) continue; let best = null, top = 0;
    for (const it of live) { const v = matchSubs(it, [s]).length ? saving(it, [s]) : 0; if (v > top) { top = v; best = it; } }
    if (best) groups.set(best, [...(groups.get(best) || []), s]); }
  let t = 0; for (const [it, mine] of groups) t += saving(it, mine);
  return t;
}
// 보여 줄 순서: 끝난 것은 맨 아래 → 가벼운 순 → 아끼는 금액 큰 순 → 마감 가까운 순 → 이름
export function rank(items = CATALOG, subs = [], { today = '', hide = [], only = 'all' } = {}) {
  const out = items.filter(it => !hide.includes(it.id)).map(it => { const mine = matchSubs(it, subs); const ended = !!(it.deadline && today && it.deadline < today);
    const dday = it.deadline && today ? Math.round((new Date(it.deadline + 'T00:00') - new Date(today + 'T00:00')) / 864e5) : null;
    return { it, mine, ended, dday, save: saving(it, subs), effort: EFFORT[it.effort] || EFFORT.mid }; })
    .filter(x => only === 'light' ? x.it.effort === 'light' : only === 'mine' ? x.mine.length > 0 : true);
  return out.sort((a, b) => (a.ended - b.ended) || (a.effort.rank - b.effort.rank) || (b.save - a.save) || ((a.dday ?? 9999) - (b.dday ?? 9999)) || a.it.title.localeCompare(b.it.title, 'ko'));
}
// "월 2만원", "20,000", "2.5만" → 숫자(원). 못 읽으면 0
// 말로 툴 적기: "피그마 월 2만2천원 내고 있어", "미드저니 연 12만원" → { name, cost(한 달), note }.
// 달마다(해마다) 나가는 돈이라는 표시와 툴 이름(또는 구독·요금제 같은 말)이 둘 다 있어야 함. 월세·적금·넷플릭스 같은 달돈은 툴이 아님
const TOOLW = /(피그마|figma|어도비|adobe|포토샵|photoshop|프리미어|premiere|에펙|애프터\s*이펙트|일러스트|illustrator|라이트룸|클로드|claude|챗\s*gpt|chatgpt|gpt|지피티|미드저니|midjourney|캡컷|capcut|노션|notion|캔바|canva|슬랙|slack|드롭박스|dropbox|런웨이|runway|일레븐랩스|elevenlabs|수노|suno|커서|cursor|제미나이|gemini|코파일럿|copilot|퍼플렉시티|perplexity|다빈치|davinci|파이널\s*컷|final\s*cut|스케치|sketch|프레이머|framer|웹플로우|webflow|미리캔버스|망고보드|브루|vrew|클링|kling|소라|sora|피카|pika|루마|luma|힉스필드|드리미나|dreamina|깃허브|github|아이클라우드|icloud|엔바토|envato|모션\s*어레이|아트리스트|artlist|에픽사운드|오토캐드|블렌더|blender|마야|maya|시네마\s*4d|c4d|지브러시|zbrush|섭스턴스|유니티|unity|줌|zoom|도메인|호스팅|클라우드|구글\s*원|워크스페이스)/i;
const NOT_TOOL = /(월세|적금|보험|용돈|월급|관리비|통신비|휴대폰|핸드폰|대출|이자|회비|넷플릭스|유튜브\s*프리미엄|멜론|스포티파이|쿠팡|왓챠|티빙|웨이브|디즈니|헬스|필라테스|요가|학원|수업료|교통|정기권|렌탈|정수기|인터넷|전기|가스|수도|식비|점심|저녁|커피)/;
export function readSub(text, parseMoney = won) {
  const t = String(text || '').trim().replace(/[.!~]+$/, ''); if (t.length < 5 || t.length > 60 || /\n|[?？]|까지|해야|보여|알려|얼마|해지|취소|끊/.test(t) || NOT_TOOL.test(t)) return null;
  const m = t.match(/^(.*?)\s*(\d[\d,.]*\s*(?:만\s*\d*\s*천?|천)?\s*원)\s*(.*)$/); if (!m || !m[1].trim()) return null;
  const amt = Number(parseMoney(m[2])) || 0; if (amt < 100 || amt > 50000000) return null;
  const per = m[1].match(/\s*(매달|매월|다달이|달마다|한\s*달에?|한달|월|연간|매년|해마다|일\s*년에?|1\s*년에?|연)\s*$/), sub = /(구독|요금제|플랜|결제\s*중|내고\s*있|씩\s*나가|나가고\s*있|라이선스|라이센스)/.test(t);
  if (!per && !sub) return null;
  let name = (per ? m[1].slice(0, per.index) : m[1]).replace(/\s*(구독료|구독|요금제|요금|결제|비용|이용료|사용료)\s*(은|는|이|가)?\s*$/, '').replace(/(은|는)$/, '').trim();
  if (name.length < 2 || name.length > 24 || /\d\s*(시|일|월)/.test(name)) return null;
  if (!TOOLW.test(name) && !/(구독|요금제|플랜|툴|프로그램|소프트웨어|라이선스|라이센스)/.test(t)) return null;
  const yearly = !!per && /(연|년|해마다)/.test(per[1]);
  return { name, cost: yearly ? Math.round(amt / 12 / 100) * 100 : amt, note: yearly ? `연 ${amt.toLocaleString()}원` : '' };
}
export const sameTool = (a, b) => norm(a) === norm(b);
export function won(text) {
  const s = String(text || '').replace(/[,\s원월한달매]/g, ''); let m;
  if ((m = s.match(/^(\d+(?:\.\d+)?)만(\d+)?천?$/))) return Math.round(parseFloat(m[1]) * 10000 + (m[2] ? +m[2] * (/천$/.test(s) ? 1000 : 1) : 0));
  if ((m = s.match(/^(\d+)천$/))) return +m[1] * 1000;
  return /^\d+$/.test(s) ? +s : 0;
}

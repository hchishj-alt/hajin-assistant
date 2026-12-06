// 지원사업 글 거르기 (12/05 하진): 공모전·서포터즈 빼기, 그림·애니·디자인·AI 먼저, 낱말 태그, 대학생 가능·지역. 화면은 modules/radar.js, 시험 tests/grants.mjs
export const ART = /그림|일러스트|웹툰|만화|애니|캐릭터|디자인|\bAI\b|인공지능|생성형|모션|아트|예술/i;
export const NOT_GRANT = /공모전|서포터즈|기자단|홍보\s*대사|앰배서더|대학생\s*기자|체험단|챌린지|시상|수상|수상작|성료|선정됐|선정되|개최했|마쳤/;
export const TAGS = [['디자인', /디자인/], ['애니메이션', /애니/], ['그림·웹툰', /그림|일러스트|웹툰|만화|캐릭터/], ['AI', /\bAI\b|인공지능|생성형/i], ['영상·콘텐츠', /영상|콘텐츠|미디어|유튜브|숏폼|크리에이터/], ['게임', /게임/], ['창업', /창업|스타트업/], ['청년', /청년/], ['지원금', /지원금|보조금|바우처|사업비|자금/], ['교육·멘토링', /교육|아카데미|멘토링|캠프/], ['입주·공간', /입주|공간|센터\s*입주|오피스/]];
export const REGIONS = ['서울', '경기', '인천', '부산', '대구', '광주', '대전', '울산', '세종', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
const REGION_RE = { 서울: /서울/, 경기: /경기|수원|성남|고양|용인|부천|안산|안양|화성|평택|시흥|파주|김포|의정부|광명|하남/, 인천: /인천/, 부산: /부산/, 대구: /대구/, 광주: /광주(?!시청년)/, 대전: /대전/, 울산: /울산/, 세종: /세종/, 강원: /강원|춘천|원주|강릉/, 충북: /충북|충청북도|청주|충주/, 충남: /충남|충청남도|천안|아산/, 전북: /전북|전라북도|전주|익산|군산/, 전남: /전남|전라남도|목포|여수|순천/, 경북: /경북|경상북도|포항|구미|경주|안동/, 경남: /경남|경상남도|창원|김해|진주/, 제주: /제주/ };
export const plain = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&amp;|&quot;|&#39;/g, ' ').replace(/\s+/g, ' ').trim();
export const tagsOf = it => { const t = `${it.title} ${plain(it.desc)}`; return TAGS.filter(([, re]) => re.test(t)).map(([n]) => n); };
export function elig(it) {
  const t = `${it.title} ${plain(it.desc)}`;
  const uni = /대학생|재학생|대학\s*\(?원\)?\s*생|대학원생|휴학생|졸업\s*예정/.test(t);
  const regions = REGIONS.filter(r => REGION_RE[r].test(it.title));   /* 지역은 제목에서만 (본문의 기관 주소에 끌려가지 않게) */
  return { uni, regions };
}
/* 지역 거르기: 지역이 안 적힌 것(전국)과 고른 지역 것만 */
export const inRegion = (it, r) => !r || !elig(it).regions.length || elig(it).regions.includes(r);
/* 12/06 07:15 하진 "지원사업 글이 명확하게 떠야 하는데 기사에서 퍼오니까 문제": 랭킹엔 공식 공고만.
   공식 = 기업마당·K-Startup API 공고(api), 기사에서 원문 공고를 찾은 것(orig), 직접 링크로 넣은 것(manual).
   원문을 못 찾은 기사는 "소식"으로 따로(공고처럼 섞지 않음), 사진도 공식 공고 포스터만(기사 대표 사진 aimg는 안 씀) */
export const official = it => !!(it && (it.orig || it.api || it.manual));
export const isRefNews = it => it.type === 'grant' && !official(it) && !NOT_GRANT.test(it.title || '');
export const isGrant = it => it.type === 'grant' && !NOT_GRANT.test(it.title || '') && official(it);
export const posterOf = it => official(it) ? (it.img || '') : '';
/* 원문을 못 찾은 기사: 공식 누리집에서 찾아보는 검색 주소 */
export const findOfficial = it => 'https://www.google.com/search?q=' + encodeURIComponent(`${String(it.title || '').replace(/^\[[^\]]*\]\s*/, '').split(/…|\.\.\./)[0].slice(0, 60)} 공고 (site:go.kr OR site:or.kr OR site:bizinfo.go.kr OR site:k-startup.go.kr)`);
const HOSTS = [[/bizinfo/, '기업마당'], [/k-startup/, 'K-Startup'], [/kocca/, '한국콘텐츠진흥원'], [/kised/, '창업진흥원'], [/nipa/, '정보통신산업진흥원'], [/kosmes/, '중소벤처기업진흥공단'], [/sba\.seoul|sba\.kr/, '서울경제진흥원'], [/seoul\.go/, '서울시'], [/gg\.go/, '경기도'], [/busan\.go/, '부산시'], [/ckl\.or|kocca/, '콘진원'], [/kofic/, '영화진흥위원회'], [/arko/, '예술위원회']];
export const hostName = host => { const x = HOSTS.find(([re]) => re.test(host || '')); return x ? x[1] : String(host || '').replace(/^www\./, ''); };

/* 12/07 02:05 하진 "지원사업은 지역 / 국가 / 사기업처럼 분류, 지원 형태에 따라" → 카드에서 고른 것: 주관 + 지원 형태 + 대상 세 줄.
   제목·기관 이름(기업마당은 source "기업마당 · 기관", target·area)으로 자동으로 붙이고, 틀리면 팀이 고침(leadmarks.cls, 팀 공유) */
export const ORGS = ['국가', '지역', '민간'];
export const FORMS = ['돈', '공간', '교육·멘토링', '판로·홍보', '대출·보증'];
export const WHOS = ['예비창업', '창업 후', '누구나'];
const PLACE = /서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주|[가-힣]{1,4}(?:특별시|광역시|특별자치|도청|시청|군청|구청)|[가-힣]{1,3}(?:시|군|구)(?=\s|,|·|$|의|에서|가|는|청)/;
const LOCAL_ORG = /테크노파크|창조경제혁신센터|경제진흥원|정보산업진흥원|콘텐츠코리아랩|[가-힣]{2,4}(?:콘텐츠|문화|산업|경제|일자리)(?:진흥원|재단)|창업지원센터|창업센터|청년센터|청년허브|도시재생/;
const NATION = /^한국|^국립|중소벤처기업부|중기부|과학기술정보통신부|과기정통부|문화체육관광부|문체부|산업통상|고용노동부|기후에너지|행정안전부|교육부|농림|해양수산|보건복지|국토교통|외교부|통일부|여성가족부|법무부|[가-힣]+부$|[가-힣]+처$|[가-힣]+청$|위원회$|창업진흥원|정보통신산업진흥원|콘텐츠진흥원|무역협회|KOTRA|코트라|소상공인시장진흥공단|중소벤처기업진흥공단|신용보증기금|기술보증기금|K-?Startup|정부|국가/i;
const PRIVATE = /주식회사|㈜|\(주\)|그룹|롯데|삼성|LG|SK(?!T)|현대|카카오|네이버|NAVER|CJ|신한|KB|하나은행|우리은행|은행|금융지주|구글|Google|메타|아마존|AWS|마이크로소프트|애플|어도비|Adobe|넥슨|엔씨|스마일게이트|크래프톤|하이브|[가-힣A-Za-z]+재단(?!.*진흥)|대학교|대학\b|기업\s*후원/;
export function orgOf(it) {
  const src = String(it.source || '').replace(/^기업마당\s*·\s*/, '').replace(/^K-?Startup\s*·\s*/i, '');
  const host = it.orig && it.orig.host || '';
  const title = it.orig && it.orig.t && it.orig.t.length > 6 ? it.orig.t : (it.title || '');
  if (/^\s*\[[^\]]*(?:서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주|시|군|구)[^\]]*\]/.test(title)) return '지역';
  if (it.api && src) { if (LOCAL_ORG.test(src) || (PLACE.test(src) && !NATION.test(src))) return '지역'; if (PRIVATE.test(src)) return '민간'; return '국가'; }
  if (/\.(seoul|busan|incheon|daegu|gwangju|daejeon|ulsan|sejong|gg|gwd|chungbuk|chungnam|jeonbuk|jeonnam|gb|gyeongnam|jeju)\.(go|kr)|\.(?:[a-z]+)\.go\.kr/.test(host) && !/(?:^|\.)(?:mss|msit|mcst|motie|moel|k-startup|bizinfo|kocca|kised|nipa)\.(?:go|or)\.kr/.test(host)) return '지역';
  const t = `${title} ${it.source || ''}`;
  if (LOCAL_ORG.test(t) || /^(?:\[[^\]]*\]\s*)?[가-힣]{1,4}(?:시|군|구|도)(?:,|\s|가|는|청|의)/.test(title)) return '지역';
  if (PRIVATE.test(title)) return '민간';
  if (NATION.test(t) || /(?:k-startup|bizinfo|kocca|kised|nipa|mss|msit|mcst)\./i.test(host)) return '국가';
  if (PLACE.test(title)) return '지역';
  return '';
}
const FORM_RE = [
  ['대출·보증', /대출|융자|보증|정책\s*자금|이차\s*보전|특례\s*보증/],
  ['돈', /지원금|사업화\s*자금|보조금|바우처|상금|장려금|수당|급여|지원비|제작비|제작\s*지원|사업비|개발비|자금\s*지원|비용\s*지원|수수료\s*지원|최대\s*[\d,.]+\s*(?:만|억|천)|[\d,.]+\s*(?:만|억)\s*원|사업화|R&D|과제/],
  ['공간', /입주|공간|사무실|오피스|대관|보육\s*센터|창업\s*센터|스튜디오\s*(?:지원|제공)|작업실|레지던시/],
  ['교육·멘토링', /교육|멘토링|컨설팅|아카데미|강좌|캠프|워크숍|코칭|역량\s*강화|부트\s*캠프|특강|클래스/],
  ['판로·홍보', /판로|박람회|전시회|공동관|마켓|수출|해외\s*진출|홍보|입점|팝업|쇼케이스|\bIR\b|투자\s*유치|바이어|데모\s*데이|마케팅\s*지원|온라인\s*몰|라이브\s*커머스/],
];
export function formsOf(it) {
  const t = `${it.title} ${it.orig && it.orig.t || ''} ${plain(it.desc).slice(0, 300)}`;
  const out = FORM_RE.filter(([, re]) => re.test(t)).map(([n]) => n);
  if (it.area === '금융' && !out.includes('대출·보증')) out.push('대출·보증');
  if ((it.area === '수출' || it.area === '내수') && !out.includes('판로·홍보')) out.push('판로·홍보');
  return FORMS.filter(f => out.includes(f));
}
export function whoOf(it) {
  const t = `${it.title} ${it.orig && it.orig.t || ''} ${plain(it.desc).slice(0, 300)} ${it.target || ''}`;
  const out = [];
  if (/예비\s*창업|창업\s*(?:희망|준비|예정)|아이디어\s*(?:보유|만\s*있)|(?:창업|사업자\s*등록)\s*전/.test(t)) out.push('예비창업');
  if (/(?:초기|도약|재)\s*창업|창업\s*\d+\s*년|기업|소상공인|법인|사업자|스타트업|벤처|자영업|업체|사업체|입주\s*기업/.test(t)) out.push('창업 후');
  if (/누구나|일반인|시민|주민|도민|대학생|청년(?!\s*(?:기업|창업|사업))|개인|국민|제한\s*없/.test(t) && !out.length) out.push('누구나');
  return out;
}
/* 팀이 고친 값(leadmarks.cls)이 있으면 그걸 씀 */
export function clsOf(it, fix) { const f = fix || {}; return { org: f.org != null ? f.org : orgOf(it), forms: Array.isArray(f.forms) ? f.forms : formsOf(it), who: Array.isArray(f.who) ? f.who : whoOf(it), fixed: !!(fix && (fix.org != null || fix.forms || fix.who)) }; }

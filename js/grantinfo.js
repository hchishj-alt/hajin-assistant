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

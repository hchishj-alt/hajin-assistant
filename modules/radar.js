// 지원사업·창업 정보 랭킹: 매일 모인 글 + 우리가 직접 넣은 링크를 시급성·유익성·우선순위로 점수 매김
import { h, ic, clear, toast, head, modal, form, tile, seg, rel, todayStr, debounce } from '../js/ui.js';
import * as db from '../js/db.js';
import { go } from '../js/app.js';
import * as taste from '../js/taste.js';
import * as O from '../js/ours.js';
import { syncGrant } from '../js/acts.js';
import * as G from '../js/grantfit.js';
import * as GA from '../js/grantai.js';
import { ART, TAGS, REGIONS, plain, tagsOf, elig, inRegion, isGrant, isRefNews, hostName, official, posterOf, findOfficial, ORGS, FORMS, WHOS, clsOf } from '../js/grantinfo.js';

let tab = 'rank', q = '', shown = 30, lastMarks = {}, lastProf = {};
const TYPE = { grant: ['지원사업', 'target'], news: ['정보', 'book'], community: ['커뮤니티', 'users'], help: ['도움말', 'bulb'] };
// 우리 회사(친구들끼리 시작한 작은 콘텐츠 기획·제작 외주사)에 맞는 말일수록 점수
const FIT = [[/콘텐츠|영상|디자인|미디어|크리에이|브랜딩|모션|애니|게임|웹툰|광고|마케팅|홍보|sns|숏폼|유튜브/i, 9], [/예비\s*창업|초기\s*창업|청년|1인|소규모|소기업|스타트업|창업\s*[37]년|신생/, 8], [/지원금|사업화\s*자금|바우처|보조금|무상|최대\s*[\d,.]+\s*(억|천만|백만|만)\s*원/, 7], [/입주|공간|사무실|멘토링|컨설팅|교육|네트워킹|판로|수주|외주|프리랜서|계약|세금|부가세|종합소득|4대\s*보험/, 4], [/모집|공고|접수|신청|공모/, 3]];
const MISFIT = [/제조|농업|농식품|수산|축산|바이오|반도체|이차전지|조선|건설|수출\s*중견|대기업|상장|원전|방산/, /부고|인사\]|포토\]|주가|증시|속보/,
  /* 우리(20대 콘텐츠 팀)가 대상이 아닌 모집: 어르신·농어촌 정착·집 구하기·돌봄 */
  /노인|어르신|시니어|신중년|중장년|경력\s*단절|어촌|귀농|귀어|귀촌|농촌|농어촌|어업인|농업인|(?:^|[^게])임업|축산인|해녀/, /임대\s*주택|행복\s*주택|청년\s*주택|공공\s*주택|전세(?!계)|월세|기숙사|주거\s*(?:지원|급여|안정)|입주자\s*모집|입주\s*청년/, /장애인\s*일자리|공공\s*근로|희망\s*근로|자활|돌봄|보육\s*교사|요양|간병|어린이집|유치원|초등|중학생|고등학생|청소년\s*(?:수련|동아리)/];
export function score(it, marks = {}, base = new Date(), prof = null, me = '') {
  const text = `${it.title} ${it.desc || ''}`;
  const today = db.dayOf(base);
  let due = it.deadline || it.due || (it.orig && it.orig.due) || '';
  if (!due) { const m = text.match(/(?:~|까지|마감|접수\s*기간)[^.\d]{0,12}(\d{1,2})[.\/월]\s*(\d{1,2})|(\d{1,2})[.\/월]\s*(\d{1,2})일?\s*(?:까지|마감)/); if (m) { const mo = +(m[1] || m[3]), d = +(m[2] || m[4]); let y = base.getFullYear(); if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) { if (mo < base.getMonth() + 1 - 6) y++; due = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; } } }
  const dday = due ? Math.round((new Date(due) - new Date(today)) / 864e5) : null;
  const age = Math.max(0, Math.round((base - new Date(it.date || base)) / 864e5));
  let urg = dday == null ? Math.max(2, 14 - age) : dday < 0 ? -100 : dday <= 3 ? 40 : dday <= 7 ? 33 : dday <= 14 ? 26 : dday <= 30 ? 17 : 8;
  if (it.type !== 'grant' && dday == null) urg = Math.max(1, 10 - age);
  let fit = 0; const why = [];
  for (const [re, w] of FIT) { const m = text.match(re); if (m) { fit += w; why.push(m[0]); } }
  let off = false; for (const re of MISFIT) if (re.test(text)) { fit -= 12; off = true; }
  // 지금 신청할 수 있는 공고인지, 이미 끝난 소식인지
  if (it.type === 'grant' && !it.manual) { if (!off && /모집|공고|접수|신청|참가자|지원\s*대상|선착순|참여\s*기업/.test(text)) { fit += 8; why.push('모집 중'); } if (/시상|수상|성료|협약|개최했|마쳤|선정됐|선정했|발표했|마무리|성과\s*공유|수료/.test(text)) fit -= 16; }
  // 12/06 하진 "랭킹 피드백 없애줘": 관심(하트)·숨기기는 그 글에만 쓰고, 순위를 배워서 바꾸지 않음 (취향 점수·관심 수 가산 뺌)
  const learn = { up: [], delta: 0 }; const lk = prof?.links[it.link] || { up: 0, down: 0, by: {} };
  fit = Math.max(0, Math.min(40, Math.round(fit * 1.25)));
  const tst = 0; if (off && !it.manual) { urg = Math.min(urg, 8); if (!fit) why.length = 0; }
  const mk = marks[it.link] || {};
  const stars = Object.keys(mk.stars || {}).length;
  const pri = Math.min(20, ({ grant: 10, help: 6, community: 5, news: 3 }[it.type] || 3) + stars * 5 + (it.manual ? 4 : 0));
  return { total: urg + fit + pri + tst, tst, urg: Math.max(0, urg), fit, pri, dday, due, why: [...new Set(why)].slice(0, 4), stars, learn, liked: lk.by[me] === 'up', ups: lk.up, off, hidden: !!mk.hidden || urg < 0 || lk.down >= 2 || lk.by[me] === 'down' };
}

// 늘 쓰는 곳 (주소가 바뀌지 않는 공식·대표 사이트)
export const PORTALS = [
  ['help', 'K-Startup 창업지원포털', 'https://www.k-startup.go.kr', '정부 창업 지원사업 공고가 전부 모이는 곳. 예비·초기창업패키지 공고는 여기.'],
  ['help', '기업마당', 'https://www.bizinfo.go.kr', '중소기업·소상공인 지원사업 통합 검색. 지역·분야로 걸러 보기.'],
  ['help', '한국콘텐츠진흥원', 'https://www.kocca.kr', '콘텐츠 제작 지원, 입주, 교육. 우리 업종에 가장 맞는 기관.'],
  ['help', '소상공인24', 'https://www.sbiz24.kr', '소상공인 정책자금·지원사업 신청.'],
  ['help', '온통청년', 'https://www.youthcenter.go.kr', '청년 정책·지원금 모음.'],
  ['help', '홈택스', 'https://www.hometax.go.kr', '사업자등록, 세금계산서, 부가세·종소세 신고.'],
  ['help', '정부24', 'https://www.gov.kr', '각종 증명서, 보조금24.'],
  ['community', '디스콰이엇', 'https://disquiet.io', '초기 팀·메이커들이 만든 것 공유하고 피드백 받는 곳.'],
  ['community', 'EO 플래닛', 'https://eopla.net', '창업자 글·인터뷰. 초기 운영 팁.'],
  ['community', '노트폴리오', 'https://notefolio.net', '국내 디자인·콘텐츠 포트폴리오. 수주·레퍼런스.'],
  ['community', '크몽', 'https://kmong.com', '외주 수주 채널. 단가 감 잡기에도.'],
  ['community', '라우드소싱', 'https://www.loud.kr', '디자인·콘텐츠 공모전 형태 외주.'],
  ['community', '원티드 긱스', 'https://www.wanted.co.kr/gigs', '프로젝트 단위 외주 매칭.'],
  ['community', '더브이씨', 'https://thevc.kr', '스타트업·투자 데이터.'],
];

async function loadFeed() {
  try { const r = await fetch('data/feed.json', { cache: 'no-store' }); if (r.ok) return await r.json(); } catch { }
  return { updatedAt: null, items: [], log: [] };
}

// 12/05 하진: 탭은 랭킹·관심·진행중·종료 넷. 공모전·서포터즈는 대외활동으로(여기선 지원사업만), 툴 비용·정보·커뮤니티·랭킹 소머AI는 뺌.
// 그림·애니메이션·디자인·AI 쪽이 맨 위. 글마다 낱말 태그로 거르고, 대학생 가능·지역으로 거름 (계산은 아래 tagsOf·elig, 시험 tests/grants.mjs)
export default {
  async render(root, params) {
    tab = ['ours', 'doing'].includes(params && params[0]) ? 'doing' : params && params[0] === 'done' ? 'done' : params && params[0] === 'like' ? 'like' : 'rank';
    const want = params && params[0] === 'ours' && params[1] ? ['g', params[1]] : params && params[0] === 'i' ? ['i', params[1] || ''] : null;   /* 메신저 카드: #/radar/ours/번호 · #/radar/i/글 주소 */
    const body = h('div'); let feed = { items: [] }, have = [], lastAll = [];
    const F = { org: await db.kvGet('radar:org', ''), form: await db.kvGet('radar:form', ''), who: await db.kvGet('radar:who', ''), tag: await db.kvGet('radar:tag', ''), uni: await db.kvGet('radar:uni', false), region: await db.kvGet('radar:region', ''), view: await db.kvGet('radar:view', 'grid'), sort: await db.kvGet('radar:sort', 'ai'), free: await db.kvGet('radar:free', false), gear: await db.kvGet('radar:gear', false), open: await db.kvGet('radar:open', false), chk: await db.kvGet('radar:chk', true), out: false };   /* sort·free·gear·open·chk: 12/08 하진 AI 추천순·거르기 */   /* view: 12/06 하진 "대외활동처럼 갤러리가 기본, 목록으로도. 마지막 고른 걸로 고정" */
    root.append(head('지원사업', '하루 3번(아침·점심·저녁) 새 공고를 모아 우리 팀에 맞는 순으로 줄 세워요. 그림·애니메이션·디자인·AI 쪽이 맨 위예요.',
      h('button.btn.sm.ghost', { type: 'button', 'aria-label': '랭킹 매기는 법', onclick: howto }, ic('book', 14), '?'),
      h('button.btn.sm.pri', { type: 'button', onclick: () => add() }, ic('link', 14), '링크로 추가')), body);
    feed = await loadFeed();
    await draw();
    if (want && want[1]) {
      const SH = await import('../js/share.js');
      if (want[0] === 'g') { const ok = await (await import('../js/oursui.js')).openGrant(want[1], () => draw()); if (!ok) SH.missing('지원사업'); }
      else { const x = lastAll.find(y => y.it.link === want[1]); if (x) detail(x); else SH.missing('글'); }
    }

    async function draw() {
      clear(body);
      const [leads, markRows, grants, fbs] = await Promise.all([db.list('leads'), db.list('leadmarks'), db.list('grants'), db.list('leadfb')]); have = grants;
      const marks = {}; markRows.forEach(m => (marks[m.link] = m));
      const me = await db.kvGet('name', '하진'); const prof = await taste.load(); const today = todayStr();
      const all = [...leads.map(l => ({ ...l, type: l.type || 'grant', manual: true })), ...feed.items.filter(i => !leads.some(l => l.link === i.link))];
      const scored = all.map(it => ({ it, s: score(it, marks, new Date(), prof, me) }));
      lastAll = scored;
      const { doing } = (await import('../js/oursui.js')).splitGrants(O.collect(grants, [], today));
      const likeRows = likes(fbs, scored);
      body.append(h('div.rd-top', h('div.rd-seg', seg([['rank', '랭킹'], ['like', `관심${likeRows.length ? ' ' + likeRows.length : ''}`], ['doing', `진행중${doing.length ? ' ' + doing.length : ''}`], ['done', '종료']], tab, v => { tab = v; draw(); }))));
      if (tab === 'doing' || tab === 'done') { await (await import('../js/oursui.js')).drawGrants(body.appendChild(h('div')), tab, { onAdd: () => add() }); return; }
      if (tab === 'like') { drawLikes(likeRows); return; }
      /* 랭킹: 지원사업만, 숨긴 것·마감 지난 것 빼고, 그림·애니·디자인·AI 먼저 */
      const live = scored.filter(x => !x.s.hidden && (isGrant(x.it) || isRefNews(x.it)));   /* 12/06 07:46 하진 "목록 하나도 안 불러와짐": 공식 공고를 아직 못 찾은 기사도 랭킹에 두되 공식 공고 뒤에, '기사' 표시 */
      const grams = t => { const n = String(t || '').replace(/[^가-힣a-zA-Z0-9]/g, ''); const g = new Set(); for (let i = 0; i < n.length - 1; i++) g.add(n.slice(i, i + 2)); return g; };
      /* 12/08 하진 지시서: 팀 조건으로 자격·모집 상태를 먼저 가르고(규칙), 100점 적합도로 줄 세움. AI 결과(leadmarks.fit)는 같은 조건일 때만 씀 */
      const gp = await gprof(); lastProf = gp;
      for (const x of live) { const m = marks[x.it.link]; x.f = G.fit(x.it, gp, today, m && m.fit && m.fit.k === GA.keyOf(x.it, gp) ? m.fit : null); x.ai = m && m.fit && m.fit.k === GA.keyOf(x.it, gp) ? m.fit : null; }
      const srt = F.sort === 'ai' || !F.sort ? (a, b) => a.f.group - b.f.group || official(b.it) - official(a.it) || G.cmp(a.f, b.f) : G.sorter(F.sort);
      const rank = []; for (const x of [...live].sort(srt)) { const g = grams(x.it.title); const dup = rank.find(y => { let c = 0; for (const k of g) if (y.g.has(k)) c++; return c / Math.max(1, Math.min(g.size, y.g.size)) > .55; }); if (dup) dup.more = (dup.more || 0) + 1; else rank.push(Object.assign(x, { g, tags: tagsOf(x.it), el: elig(x.it) })); }
      for (const x of rank) x.cls = clsOf(x.it, marks[x.it.link] && marks[x.it.link].cls);   /* 12/07 하진: 주관·지원 형태·대상 (팀이 고친 값 먼저) */
      lastMarks = marks;
      const counts = {}; for (const x of rank) for (const t of x.tags) counts[t] = (counts[t] || 0) + 1;
      const setF = async (k, v) => { F[k] = v; await db.kvSet('radar:' + k, v); draw(); };
      const search = h('input.in.rd-q', { type: 'search', placeholder: '찾기 (예: 애니, 청년, 입주)', 'aria-label': '지원사업 찾기', value: q, oninput: debounce(e => { q = e.target.value; draw().then(() => { const i = body.querySelector('.rd-q'); if (i) { i.focus(); i.setSelectionRange(q.length, q.length); } }); }, 250) });
      /* 분류 세 줄: 주관 · 지원 형태 · 대상 (다른 거르기를 다 건 상태에서 몇 개인지) */
      const base = x => (!q || `${x.it.title} ${plain(x.it.desc)} ${x.it.source || ''}`.toLowerCase().includes(q.toLowerCase())) && (!F.tag || x.tags.includes(F.tag)) && (!F.uni || x.el.uni) && inRegion(x.it, F.region);
      const okC = (x, skip) => (skip === 'org' || !F.org || x.cls.org === F.org) && (skip === 'form' || !F.form || x.cls.forms.includes(F.form)) && (skip === 'who' || !F.who || x.cls.who.includes(F.who));
      const clsRow = (k, label, list, get) => { const n = {}; for (const x of rank) if (base(x) && okC(x, k)) for (const v of get(x)) n[v] = (n[v] || 0) + 1;
        return h('div.rd-crow', h('span.rd-clbl', label), h('div.rd-tags.rd-cls', { role: 'group', 'aria-label': label + '로 거르기' }, h('button.chip' + (!F[k] ? '.on' : ''), { type: 'button', 'aria-pressed': String(!F[k]), onclick: () => setF(k, '') }, '전체'),
          list.filter(v => n[v] || F[k] === v).map(v => h('button.chip' + (F[k] === v ? '.on' : ''), { type: 'button', 'aria-pressed': String(F[k] === v), onclick: () => setF(k, F[k] === v ? '' : v) }, v, h('span.faint', ' ' + (n[v] || 0)))))); };
      body.append(h('div.rd-filters',
        h('div.rd-clsbox', clsRow('org', '주관', ORGS, x => x.cls.org ? [x.cls.org] : []), clsRow('form', '지원 형태', FORMS, x => x.cls.forms), clsRow('who', '대상', WHOS, x => x.cls.who)),
        h('div.rd-tags', { role: 'group', 'aria-label': '키워드로 거르기' }, h('button.chip' + (!F.tag ? '.on' : ''), { type: 'button', 'aria-pressed': String(!F.tag), onclick: () => setF('tag', '') }, '전체'),
          TAGS.filter(([n]) => counts[n] || F.tag === n).map(([n]) => h('button.chip' + (F.tag === n ? '.on' : ''), { type: 'button', 'aria-pressed': String(F.tag === n), onclick: () => setF('tag', F.tag === n ? '' : n) }, `#${n}`, h('span.faint', ' ' + (counts[n] || 0))))),
        h('div.rd-elig', h('label.chk', h('input', { type: 'checkbox', checked: !!F.uni, onchange: e => setF('uni', e.target.checked) }), '대학생 가능만'),
          h('select.in.rd-region', { 'aria-label': '지역', onchange: e => setF('region', e.target.value) }, h('option', { value: '' }, '지역 전체'), REGIONS.map(r => h('option', { value: r, selected: F.region === r }, r + ' + 전국'))),
          search)));
      const gopt = { free: F.free, gear: F.gear, open: F.open, check: F.chk };
      const match = x => base(x) && okC(x) && (F.out ? x.f.group === 4 : G.pass(x.f, gopt));
      const outN = rank.filter(x => base(x) && okC(x) && x.f.group === 4).length;
      const filled = Object.entries(G.norm(gp)).filter(([k, v]) => k !== 'uses' && (Array.isArray(v) ? v.length : v !== '' && v != null)).length;
      const tog = (k, label, tip) => h('button.chip' + (F[k] ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!F[k]), title: tip || '', onclick: () => setF(k, !F[k]) }, label);
      body.append(h('div.gf-bar',
        h('div.rd-tags.gf-sort', { role: 'group', 'aria-label': '정렬' }, G.SORTS.map(([k, l]) => h('button.chip' + ((F.sort || 'ai') === k ? '.on' : ''), { type: 'button', 'aria-pressed': String((F.sort || 'ai') === k), onclick: () => setF('sort', k) }, l))),
        h('div.rd-tags.gf-opt', { role: 'group', 'aria-label': '추천 거르기' }, tog('open', '신청 가능만'), tog('free', '자부담 없는 사업'), tog('gear', '장비·재료비 지원'), tog('chk', '자격 확인 필요 포함', '끄면 자격이 확인된 공고만'),
          outN || F.out ? h('button.chip.gf-out' + (F.out ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!F.out), title: '자격이 안 되거나 모집이 끝나 빠진 공고', onclick: () => { F.out = !F.out; draw(); } }, `제외된 ${outN}개`) : null),
        h('button.btn.sm.gf-prof', { type: 'button', onclick: () => editProf(gp, () => draw()) }, ic('user', 14), `우리 팀 조건 ${filled}/11`, filled < 6 ? h('small.faint', ' · 채우면 더 정확해요') : null)));
      const hits = rank.filter(match), top = hits.slice(0, shown);   /* 12/06 하진 "진짜 30개만 있는 거야?" → 30개씩 더 보기 */
      const vBtn = (v, icon, label) => h('button' + (F.view === v ? '.on' : ''), { type: 'button', 'aria-label': label, 'aria-pressed': String(F.view === v), onclick: () => setF('view', v) }, ic(icon, 16));
      const card = h('div.card.rd-list.rd-cards', h('div.card-h', h('h3', ic('trend'), '우리 팀 랭킹'), h('span.faint.tiny.grow', feed.updatedAt ? `${F.out ? '제외된 공고' : '전체'} ${hits.length}개 · ${rel(db.dayOf(feed.updatedAt))} 새로 받음` : '아직 자동 수집 전'), h('div.seg.ac-view', vBtn('grid', 'grid', '포스터로 보기'), vBtn('list', 'menu', '목록으로 보기'))));
      if (!top.length) card.append(h('div.empty', F.tag || F.uni || F.region || F.org || F.form || F.who || q ? '조건에 맞는 공고가 없어요. 거르기를 풀어 보세요.' : feed.updatedAt ? '아직 공식 공고를 못 모았어요. 기업마당·K-Startup 공고와 원문을 찾은 공고만 여기 올라와요. 아래 "소식"에서 기사를 보고 [공식 공고 찾기]를 눌러 보세요.' : '하루 3번(아침·점심·저녁) 자동으로 채워져요. 지금은 “링크로 추가”로 직접 넣을 수 있어요.'));
      const grid = h('div.rd-grid' + (F.view === 'list' ? '.rd-rows' : '')); top.forEach((x, i) => grid.append(row(x, i + 1))); if (top.length) card.append(grid);
      if (hits.length > top.length) card.append(h('button.btn.ghost.rd-more', { type: 'button', style: { width: '100%', minHeight: '44px', marginTop: '10px' }, onclick: () => { shown += 30; draw(); } }, `더 보기 (${hits.length - top.length}개 더)`));
      body.append(card);
      /* 위쪽 추천 몇 개는 AI가 공고문을 천천히 읽어 둠(무료 키가 있을 때만, 하루 한도). 다 읽으면 다시 그림 */
      if (tab === 'rank' && (F.sort || 'ai') === 'ai' && !F.out) GA.warm(hits.slice(0, 8), gp, () => { if (body.isConnected && tab === 'rank') draw(); });
    }
    /* 관심: 팀원이 하트를 누른 공고(누가 눌렀는지), 지금 랭킹에 없더라도 남음 */
    function likes(fbs, scored) {
      const by = new Map();
      for (const f of fbs) { if (f.deleted || f.kind !== 'up' || !f.link) continue; const r = by.get(f.link) || { link: f.link, title: f.title || f.link, who: [], at: '' }; if (f.by && !r.who.includes(f.by)) r.who.push(f.by); if ((f.updatedAt || '') > r.at) r.at = f.updatedAt || ''; by.set(f.link, r); }
      return [...by.values()].map(r => ({ ...r, x: scored.find(y => y.it.link === r.link) })).filter(r => !r.x || isGrant(r.x.it) || isRefNews(r.x.it)).sort((a, b) => b.at.localeCompare(a.at));
    }
    function drawLikes(rows) {
      const card = h('div.card.rd-list', h('div.card-h', h('h3', ic('heart'), '관심 있는 공고'), h('span.faint.tiny', rows.length + '개')));
      if (!rows.length) card.append(h('div.empty', '랭킹에서 하트를 누르면 여기 모여요. 팀원이 누른 것도 같이 보여요.'));
      for (const r of rows) {
        const s = r.x && r.x.s, got = kept({ link: r.link });
        card.append(h('div.rd-like', h('button.rd-like-t', { type: 'button', onclick: () => r.x ? detail(r.x) : window.open(r.link, '_blank', 'noopener') }, h('b', r.title), h('small.faint', [r.who.join('·') + ' 관심', s && s.dday != null ? (s.dday === 0 ? '오늘 마감' : `D-${s.dday}`) : '', got ? '진행중에 담음' : ''].filter(Boolean).join(' · '))),
          h('button.btn.sm.ghost.rank-b', { type: 'button', 'aria-label': '관심 빼기', title: '관심 빼기', onclick: async () => { for (const f of (await db.list('leadfb')).filter(f => f.kind === 'up' && f.link === r.link)) await db.remove(f.id).catch(() => { }); toast('관심에서 뺐어요'); draw(); } }, ic('heart', 14), '빼기')));
      }
      body.append(card);
    }

    // 앱 안에서 바로 읽기: 요약·마감·태그, 필요할 때만 원문으로
    function detail(x) {
      const { it, s } = x, tg = tagsOf(it), el = elig(it), d = plain(it.desc);
      const src = posterOf(it), off = official(it);
      modal('지원사업', close => h('div',
        src ? h('img.rd-dimg', { src, alt: '', referrerPolicy: 'no-referrer', onerror: e => e.target.remove() }) : null,
        h('h3', { style: { lineHeight: 1.4 } }, it.orig && it.orig.t && it.orig.t.length > 6 ? it.orig.t : it.title),
        it.orig && it.orig.t && it.orig.t !== it.title ? h('p.faint.tiny', '기사 제목: ' + it.title) : null,
        (() => { const c = x.cls || clsOf(it, lastMarks[it.link] && lastMarks[it.link].cls); const v = (l, t) => h('span.rd-cv', h('small.faint', l), h('b', t || '모름'));
          return h('div.rd-clsline', v('주관', c.org), v('지원 형태', c.forms.join(' · ')), v('대상', c.who.join(' · ')),
            h('button.btn.sm.ghost.rd-cfix', { type: 'button', title: '분류가 틀렸으면 고쳐요. 팀 모두에게 같이 바뀌어요.', onclick: () => fixCls(it, c, () => { close(); draw(); }) }, ic('edit', 14), c.fixed ? '고침' : '고치기')); })(),
        x.f ? fitBox(x.f, it, x.ai, close) : null,
        h('div.chips', { style: { margin: '8px 0' } }, s.dday != null ? h('span.chip' + (s.dday <= 3 ? '.bad' : s.dday <= 7 ? '.warn' : ''), s.dday === 0 ? '오늘 마감' : `D-${s.dday} (${s.due})`) : h('span.chip', '마감일 못 찾음'), el.uni ? h('span.chip.ok', '대학생 가능') : null, ...el.regions.map(r => h('span.chip', r)), ...tg.map(t => h('span.chip.acc', '#' + t))),
        !off ? h('div.guest-strip', { style: { margin: '6px 0' } }, ic('search', 16), h('div', h('b', '아직 공식 공고를 못 찾은 기사예요'), h('span', '[공식 공고 찾기]로 기관 누리집·기업마당에서 찾아볼 수 있어요. 찾으면 다음 수집 때 저절로 공고로 올라와요.'))) : null,
        h('p.small', { style: { lineHeight: 1.7, whiteSpace: 'pre-wrap' } }, d && d.replace(it.title, '').trim().length > 20 ? d : '이 글은 제목만 모였어요. 자세한 조건은 원문에서 확인해 주세요.'),
        h('p.faint.tiny', [it.source, it.date && new Date(it.date).toLocaleDateString('ko-KR'), s.ups ? `팀 관심 ${s.ups}` : ''].filter(Boolean).join(' · ')),
        h('div.modal-f', { style: { flexWrap: 'wrap' } },
          it.orig ? h('a.btn.pri', { href: it.orig.u, target: '_blank', rel: 'noopener' }, ic('link', 14), '공식 공고 보기') : null,
          !off ? h('a.btn.pri', { href: findOfficial(it), target: '_blank', rel: 'noopener' }, ic('search', 14), '공식 공고 찾기') : null,
          it.api ? null : h('a.btn.ghost', { href: it.art || it.link, target: '_blank', rel: 'noopener' }, ic('link', 14), '관련 기사'),   /* 기업마당·K-Startup 공고는 원문 하나뿐 */
          h('button.btn.ghost', { type: 'button', onclick: async () => (await import('../js/share.js')).open('news', { ...it, due: s.due }) }, ic('send', 14), '공유'),
          h('button.btn.ghost', { type: 'button', title: '이 글을 숨겨요', onclick: async () => { close(); await nope(it); } }, '관심 없어요'),
          h('button.btn' + (s.liked ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!s.liked), onclick: async () => { await taste.markItem(it, 'up'); close(); draw(); } }, ic('heart', 14), s.liked ? '관심 빼기' : '관심'),
          kept(it) ? h('button.btn', { type: 'button', onclick: () => { close(); tab = 'doing'; draw(); } }, ic('check2', 14), '진행중 · 보기') : h('button.btn.pri', { type: 'button', onclick: async () => { await keep(it, s); close(); } }, ic('plus', 14), '할래요'))));
    }
    /* 카드 한 줄: 적합도·상태·금액·자부담·이유·확인할 것 */
    function fitLine(f) {
      const st = f.st.st, tone = f.group === 1 ? '.ok' : f.group === 4 ? '.bad' : '';
      return h('div.gf-card',
        h('div.gf-top', h('b.gf-sc' + tone, { title: '적합도 (100점 만점)' }, `${f.total}점`), h('span.gf-st.' + st, G.ST_LABEL[st]), f.el.verdict === 'check' && f.group !== 4 ? h('span.gf-ck', '자격 확인 필요') : null),
        h('div.gf-facts', [f.amt ? '최대 ' + G.won(f.amt.man) : '금액 확인 필요', f.sp.v === 'none' ? '자부담 없음' : f.sp.v === 'yes' ? '자부담 있음' : '자부담 확인 필요'].join(' · ')),
        f.why.length ? h('div.gf-why', f.why[0]) : null,
        f.group === 4 ? h('div.gf-why.bad', f.el.items.filter(i => i.st === 'no').map(i => i.why).join(' · ') || G.ST_LABEL[st]) : f.checks.length ? h('div.gf-chk', '확인: ' + f.checks.slice(0, 2).join(', ') + (f.checks.length > 2 ? ` 외 ${f.checks.length - 2}` : '')) : null);
    }
    /* 자세히 창의 적합도 칸: 점수 근거 · 신청 자격 · 지원 항목(4단계) · 자부담 · 신청 전 확인할 것 */
    function fitBox(f, it, ai, closeD) {
      const P = [['신청 자격', f.parts.A, 30], ['지원 내용·사용 목적', f.parts.B, 25], ['금액·실질 혜택', f.parts.C, 15], ['자부담·참여 부담', f.parts.D, 10], ['신청 시기', f.parts.E, 10], ['분야·프로젝트 연관', f.parts.F, 10]];
      const EL = { ok: '충족', check: '확인 필요', no: '불충족' };
      const items = Object.entries(f.items);
      return h('div.gf-box',
        h('div.gf-head', h('b.gf-big', f.total), h('span', '점 / 100'), h('span.gf-st.' + f.st.st, G.ST_LABEL[f.st.st] + (f.st.due ? ` · ${f.st.due} 마감` : '')), f.ai ? h('span.chip', 'AI 근거 반영') : h('span.chip', '규칙으로 계산')),
        ai && ai.summary ? h('p.small.gf-p', h('b', '핵심 요약 '), ai.summary, h('small.faint', ' (AI가 공고문을 읽고 정리, 확인 필요)')) : null,
        f.why.length ? h('p.small.gf-p', '추천 이유: ' + f.why.join(' · ')) : null,
        h('div.gf-ai', h('button.btn.sm' + (ai ? '.ghost' : ''), { type: 'button', onclick: async e => { const b = e.currentTarget; b.disabled = true; b.textContent = '공고문 읽는 중…'; try { await GA.analyze(it, lastProf, { force: true }); toast('공고문을 읽고 근거를 정리했어요'); closeD(); await draw(); const y = lastAll.find(z => z.it.link === it.link); if (y) detail(y); } catch (er) { b.disabled = false; b.textContent = ai ? 'AI로 다시 읽기' : 'AI로 공고문 읽기'; toast(er.message || 'AI가 읽지 못했어요. 규칙 점수는 그대로예요'); } } }, ai ? 'AI로 다시 읽기' : 'AI로 공고문 읽기'),
          h('small.faint', ai ? `${new Date(ai.at).toLocaleDateString('ko-KR')} 읽음${ai.read === 'page' ? '' : ' · 원문을 못 열어 요약만 봄'}` : '무료 AI로 공고문을 읽어 지원 항목 근거를 찾아요')),
        h('div.gf-parts', P.map(([l, v, m]) => h('div.gf-pt', h('span', l), h('span.gf-barw', h('i', { style: { width: Math.round(v / m * 100) + '%' } })), h('b', `${Math.round(v)}/${m}`)))),
        h('h4.gf-h', '신청 자격'),
        f.el.items.length ? h('ul.gf-ul', f.el.items.map(i => h('li', h('span.gf-tag.' + i.st, EL[i.st]), `${i.k}: ${i.why}`))) : h('p.small.faint', '공고에 적힌 자격 조건을 아직 못 읽었어요. 공고문에서 확인해 주세요.'),
        h('h4.gf-h', '지원 항목'),
        items.length ? h('ul.gf-ul', items.map(([n, v]) => h('li', h('span.gf-tag.' + v.st, G.ITEM_ST[v.st]), `${n}: ${v.why || ''}`, v.quote ? h('q.gf-q', v.quote) : null, v.src ? h('small.faint', ` (${v.src})`) : null))) : h('p.small.faint', '공고 요약에 지원 항목이 안 적혀 있어요(확인 필요).'),
        ai && ai.excl.length ? h('p.small.gf-p', h('b', '지원하지 않는 것: '), ai.excl.join(' · ')) : null,
        h('p.tiny.faint.gf-p', "'조건부 가능'은 공고에 관련 말이 있다는 뜻이에요. 실제로 쓸 수 있는지는 공고문·사업비 집행 지침에서 확인해야 해요. 장비 구입과 재료비는 따로 봐요."),
        h('h4.gf-h', '자부담·의무'),
        h('p.small.gf-p', f.sp.v === 'none' ? '자부담 없음(공고 문구)' : f.sp.v === 'yes' ? `자부담 있음${f.sp.pct ? ` ${f.sp.pct}%` : ''}: ${f.sp.raw || ''}` : '공고 요약에 자부담 이야기가 없어요(확인 필요).'),
        ai && ai.duty.length ? h('ul.gf-ul', ai.duty.map(c => h('li', c))) : null,
        ai && ai.uses.length ? [h('h4.gf-h', '우리 팀 활용 예시'), h('ul.gf-ul', ai.uses.map(c => h('li', c))), h('p.tiny.faint.gf-p', '예시예요. 실제로 쓸 수 있는지는 공고문 기준으로 확인해요.')] : null,
        f.checks.length || (ai && ai.before.length) ? [h('h4.gf-h', '신청 전 확인할 것'), h('ul.gf-ul', [...new Set([...(ai ? ai.before : []), ...f.checks])].map(c => h('li', c)))] : null,
        ai && ai.docs.length ? h('p.small.gf-p', h('b', '근거 자료: '), ai.docs.join(' · ')) : null);
    }
    /* 우리 팀 조건(지원사업): act-profile 줄의 grant. 빈 칸은 '확인 필요'로 계산, 짐작으로 채우지 않음.
       사는 지역이 비어 있으면 대외활동 팀 조건의 지역을 씀(팀이 이미 적어 둔 값) */
    async function gprof() { const A = await import('../js/acts.js'); const p = await A.profile(); const g = p.grant || {}; return { ...g, home: g.home && g.home.length ? g.home : (p.regions || []) }; }
    function editProf(cur, done) {
      const v = G.norm(cur); const box = h('div.stack.gf-form');
      const multi = (label, list, key) => h('div.f', h('div.small.gf-l', label), h('div.chips.rd-cpick', list.map(o => { const b = h('button.chip' + (v[key].includes(o) ? '.on' : ''), { type: 'button', 'aria-pressed': String(v[key].includes(o)), onclick: () => { const i = v[key].indexOf(o); if (i >= 0) v[key].splice(i, 1); else v[key].push(o); b.classList.toggle('on'); b.setAttribute('aria-pressed', String(v[key].includes(o))); } }, o); return b; })));
      const one = (label, opts, key) => h('div.f', h('div.small.gf-l', label), h('div.chips.rd-cpick', opts.map(([val, l]) => { const b = h('button.chip' + (v[key] === val ? '.on' : ''), { type: 'button', 'aria-pressed': String(v[key] === val), onclick: () => { v[key] = val; for (const c of b.parentNode.children) { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); } } }, l); return b; })));
      const inp = (label, key, opt = {}) => h('label.f', h('span.small.gf-l', label), h('input.in', { type: opt.type || 'text', inputmode: opt.type === 'number' ? 'numeric' : undefined, placeholder: opt.ph || '', value: v[key] === '' ? '' : v[key], oninput: e => { v[key] = opt.type === 'number' ? (e.target.value === '' ? '' : +e.target.value) : e.target.value; } }));
      box.append(
        h('p.small.faint', { style: { margin: 0 } }, '팀 모두가 같이 봐요. 모르는 칸은 비워 두세요. 빈 칸은 짐작하지 않고 공고마다 "확인 필요"로 보여요.'),
        inp('대표 나이 (만)', 'age', { type: 'number', ph: '예: 24' }),
        multi('사는 지역 (팀원 모두)', G.REGIONS, 'home'),
        one('사업장 소재지', [['', '없음·모름'], ...G.REGIONS.map(r => [r, r])], 'biz'),
        multi('지금 신분', G.STATUSES, 'status'),
        one('사업자 등록', [['', '모름'], ['yes', '있음'], ['no', '없음(예비창업)']], 'bizReg'),
        inp('창업 연차 (사업자 있으면, 년)', 'bizYears', { type: 'number', ph: '예: 1' }),
        inp('활동 분야', 'field', { ph: '예: 애니메이션, 캐릭터 디자인, 영상 콘텐츠' }),
        inp('진행 중인 프로젝트·아이템', 'project', { ph: '예: 캐릭터 IP 게임, 숏폼 채널' }),
        multi('필요한 지원', G.NEEDS, 'needs'),
        inp('바라는 지원금 (만 원)', 'want', { type: 'number', ph: '예: 500' }),
        one('자부담 낼 수 있나요', [['', '모름'], ['yes', '낼 수 있음'], ['no', '어려움']], 'selfPay'),
        inp('구체적으로 쓸 곳', 'uses', { ph: '예: 작업용 GPU·RAM, 어도비 구독, 시제품 재료' }));
      modal('우리 팀 조건', close => h('div', box, h('div.modal-f',
        h('button.btn', { type: 'button', onclick: close }, '취소'),
        h('button.btn.pri', { type: 'button', onclick: async () => { const A = await import('../js/acts.js'); await A.saveProfile({ grant: { ...v, by: await db.kvGet('name', ''), at: new Date().toISOString() } }); close(); toast('팀 조건을 저장했어요. 추천을 다시 계산했어요'); done(); } }, '저장'))));
    }
    /* 분류 고치기: 팀이 같이 쓰는 leadmarks에 저장(글 주소 하나에 하나) */
    function fixCls(it, c, done) {
      const st = { org: c.org || '', forms: [...c.forms], who: [...c.who] };
      modal('분류 고치기', close => { const box = h('div.stack');
        const paint = () => { clear(box);
          const grp = (label, list, isOn, flip) => h('div', h('div.small', { style: { fontWeight: 600, margin: '0 0 6px' } }, label), h('div.chips.rd-cpick', list.map(v => h('button.chip' + (isOn(v) ? '.on' : ''), { type: 'button', 'aria-pressed': String(isOn(v)), onclick: () => { flip(v); paint(); } }, v))));
          const tog = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); };
          box.append(grp('주관 (하나)', ORGS, v => st.org === v, v => { st.org = st.org === v ? '' : v; }), grp('지원 형태 (여러 개)', FORMS, v => st.forms.includes(v), v => tog(st.forms, v)), grp('대상 (여러 개)', WHOS, v => st.who.includes(v), v => tog(st.who, v)),
            h('p.faint.tiny', { style: { margin: 0 } }, '고친 분류는 팀 모두에게 같이 보여요.')); };
        paint();
        return h('div', box, h('div.modal-f',
          c.fixed ? h('button.btn.ghost', { type: 'button', onclick: async () => { await saveCls(it, null); close(); toast('자동 분류로 되돌렸어요'); done(); } }, '자동으로 되돌리기') : null,
          h('button.btn', { type: 'button', onclick: close }, '취소'),
          h('button.btn.pri', { type: 'button', onclick: async () => { await saveCls(it, { org: st.org, forms: FORMS.filter(f => st.forms.includes(f)), who: WHOS.filter(f => st.who.includes(f)) }); close(); toast('분류를 고쳤어요'); done(); } }, '저장'))); });
    }
    async function saveCls(it, cls) {
      const id = 'lm-' + [...String(it.link)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36);
      const cur = (await db.list('leadmarks')).find(m => m.link === it.link) || (await db.get(id)) || { id, link: it.link };
      await db.put('leadmarks', { ...cur, link: it.link, title: it.title, cls: cls || null, by: await db.kvGet('name', ''), team: cur.team || ((await db.get('team-main')) ? 'team-main' : '') });
    }
    /* 할래요 → 진행중에 담김 (팀이 같이 봄) */
    function kept(it) { return have.some(g => O.sameLink(g.url, it.link)); }
    async function keep(it, s) {
      if (!kept(it)) await syncGrant(await db.put('grants', { title: it.title, url: it.link, deadline: s.due || '', status: '검토', org: it.source || '', team: (await db.get('team-main')) ? 'team-main' : '', by: await db.kvGet('name', '') }));
      if (!s.liked) await taste.markItem(it, 'up');
      await draw(); toast('담았어요. 팀 캘린더에 마감을 넣었어요', { label: '보기', fn: () => { tab = 'doing'; draw(); } });
    }
    async function nope(it) { await taste.markItem(it, 'down'); draw(); toast('숨겼어요', { label: '되돌리기', fn: async () => { await taste.markItem(it, 'down'); draw(); } }); }
    function row(x, n) {
      const { it, s } = x; const got = kept(it); const src = posterOf(it);
      const ph = () => h('div.rd-ph', h('small', (it.orig && it.orig.host ? hostName(it.orig.host) : '') || '지원사업'), h('b', (x.tags && x.tags.length ? x.tags.slice(0, 2).map(t => '#' + t).join(' ') : '지원사업')));
      /* 사진 순서: 공식 공고 포스터(img) → 분야에 맞는 Unsplash(찍은 사람 표시) → 기본 배경. 기사 사진(aimg)은 안 씀(12/06 하진: 엉뚱한 사진) */
      const stock = el => import('../js/stockpic.js').then(SP => SP.forTags(x.tags, it.title || it.link || '')).then(pic => { if (!pic || !el.isConnected) return; const i2 = h('img', { src: pic.url, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }); i2.onerror = () => i2.replaceWith(ph());
        el.replaceWith(h('div.rd-stock', i2, h('small.rd-credit', `${pic.by} · ${(pic.src || 'Unsplash').trim()}`))); }).catch(() => { });
      const phS = () => { const el = ph(); stock(el); return el; };
      const im = src ? h('img', { src, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : null; if (im) im.onerror = () => im.replaceWith(phS());
      return h('div.rank.rd-card',
        h('button.rd-poster', { type: 'button', tabindex: -1, 'aria-hidden': 'true', onclick: () => detail(x) }, im || phS(), h('span.rank-n' + (n <= 3 ? '.top' : ''), n), s.dday != null ? h('span.rd-dd' + (s.dday <= 3 ? '.hot' : s.dday <= 7 ? '.warm' : ''), s.dday === 0 ? '오늘 마감' : `D-${s.dday}`) : null),
        h('div.rd-cb',
          h('button.rank-t', { type: 'button', onclick: () => detail(x) }, it.orig && it.orig.t && it.orig.t.length > 6 ? it.orig.t : it.title),
          h('div.rd-sub', [it.orig ? '원문 ' + hostName(it.orig.host) : official(it) ? it.source : '기사 · ' + (it.source || ''), s.due ? `${+s.due.slice(5, 7)}/${+s.due.slice(8, 10)} 마감` : ''].filter(Boolean).join(' · ')),
          x.f ? fitLine(x.f) : null,
          h('div.chips', official(it) ? null : h('span.chip.rd-news', { title: '공식 공고를 아직 못 찾은 기사예요. 누르면 [공식 공고 찾기]' }, '기사'), got ? h('span.chip.ok', '진행중') : null, x.cls && x.cls.org ? h('span.chip.rd-org', x.cls.org) : null, ...(x.cls ? x.cls.forms.slice(0, 1).map(f => h('span.chip.rd-form', f)) : []), x.el.uni ? h('span.chip.ok', '대학생') : null, ...x.tags.slice(0, 1).map(t => h('span.chip', '#' + t))),
          h('div.rank-a',
            h('button.btn.sm.ghost.rank-b' + (s.liked ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!s.liked), 'aria-label': s.liked ? '관심 빼기' : '관심', title: '관심', onclick: async () => { await taste.markItem(it, 'up'); draw(); } }, ic('heart', 14)),
            got ? h('button.btn.sm.ghost.rank-b', { type: 'button', onclick: () => { tab = 'doing'; draw(); } }, ic('check2', 14), '담음') : h('button.btn.sm.rank-b', { type: 'button', title: '진행중에 담아요', onclick: () => keep(it, s) }, ic('plus', 14), '할래요'))));
    }

    /* 링크로 추가: 공모전·서포터즈로 읽히면 대외활동 화면의 고치는 창으로 넘겨요 */
    async function add(url0 = '') {
      const L = await import('../js/linkadd.js');
      L.linkAdd({ url0: typeof url0 === 'string' ? url0 : '', onAct: pre => { L.setPending(pre); go('acts'); }, onDone: kind => { if (kind === 'grant') tab = 'doing'; draw(); } });
    }
    function howto() {
      modal('랭킹은 이렇게 매겨요', close => h('div',
        h('div.list', [['AI 추천순(기본)', '우리 팀 조건으로 신청 자격·모집 상태를 먼저 가르고, 100점 적합도(자격 30 · 지원 내용 25 · 금액 15 · 자부담 10 · 시기 10 · 분야 10) 순이에요. 자격이 안 되거나 끝난 공고는 빠져요(제외 N개로 볼 수 있음).'], ['정렬 바꾸기', '최신순·마감 임박순·지원금 높은순도 고를 수 있어요.'], ['마감', '마감이 가까울수록 위로. 마감 지난 공고는 자동으로 빠져요.'], ['우리와 맞는 정도', '콘텐츠·영상·디자인, 예비·초기 창업, 청년·소규모, 지원금·바우처 같은 말이 있으면 높아요. 제조·농업처럼 먼 분야와 우리가 대상이 아닌 모집은 내려가요.'], ['관심', '하트를 누르면 관심 탭에 모여요. "관심 없어요"를 누르면 그 글만 숨겨요. 순위는 바뀌지 않아요.'], ['거르기', '#태그는 제목·내용 낱말로 붙여요. "대학생 가능만"은 대학생·재학생이 적힌 공고만, 지역은 그 지역과 지역이 안 적힌(전국) 공고만 보여요.'], ['공모전·서포터즈', '여기엔 지원사업만 있어요. 공모전과 서포터즈는 대외활동 · 공모전 화면에서 봐요.']].map(([t, d]) => h('div.li', { style: { alignItems: 'flex-start' } }, h('div.grow', h('div.t.small', t), h('div.faint.small', d))))),
        h('p.small.muted', { style: { marginTop: '10px' } }, '공고는 하루 3번(아침·점심·저녁) 자동으로 모여요. 링크로 직접 넣은 공고도 같이 줄 세워요.'),
        h('div.modal-f', h('button.btn.pri', { type: 'button', onclick: close }, '알겠어요'))));
    }
  },
};

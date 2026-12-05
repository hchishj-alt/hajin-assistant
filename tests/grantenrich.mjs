/* 지원사업 원문 찾기 조각 시험(12/06 하진 PC 조사 모양 그대로) */
import { bizRows, bizURL, mailSites, gnuBoards, gnuRows, imgDims, bodyImgs, overlap, nameOf, fit } from '../scripts/grant-enrich.mjs';
let bad = 0; const ok = (n, c, info = '') => { if (!c) { bad++; console.log('실패:', n, info); } };
const biz = `<td class="txt_l"><a href="/sii/siia/selectSIIA200Detail.do?hashCode=&amp;rowsSel=&amp;rows=15&amp;cpage=&amp;keyword=&amp;pblancId=PBLN_000000000128272" title="[전남광주] 광산구 2026년 임차 소상공인 카드수수료 지원사업 공고 새창 열림">[전남광주] 광산구 2026년 임차 소상공인 카드수수료 지원사업 공고</a></td>
<a href="/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000121231" title="2026 디지털콘텐츠 기업 성장 지원 모집">2026 디지털콘텐츠 기업 성장 지원 모집</a>`;
const rows = bizRows(biz);
ok('기업마당 결과 2건', rows.length === 2, rows);
ok('기업마당 상세 주소', rows[0].u === 'https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=PBLN_000000000128272', rows[0]);
ok('기업마당 제목에서 새창 열림 뺌', rows[0].t === '[전남광주] 광산구 2026년 임차 소상공인 카드수수료 지원사업 공고', rows[0].t);
ok('기업마당 검색 주소는 빈 값까지 전부', /condition1=AND/.test(bizURL('입주')) && /schEndAt=N/.test(bizURL('입주')) && /keyword=%EC%9E%85%EC%A3%BC$/.test(bizURL('입주')));
const art = `<div id="article-view-content-div"><p>신청은 이메일(dcc@ncia.kr)로만 받는다. 문의 차세대융합기술산업협회(070-8676-3854, dcc@ncia.kr) 기자 hong@issueon.co.kr, abc@naver.com</p>
<figure><img src="/news/photo/202611/14501_12939_1635.jpg"></figure><figure><img src="/news/photo/202611/14501_12940_1636.jpg"></figure></div><div class="byline">x</div>`;
ok('기사 속 기관 이메일 → ncia.kr만', mailSites(art, 'https://www.issueon.co.kr/news/articleView.html?idxno=14501').join() === 'ncia.kr', mailSites(art, 'https://www.issueon.co.kr/news/articleView.html?idxno=14501'));
ok('기사 본문 그림 2장(대표 사진 말고 본문)', bodyImgs(art, 'https://www.issueon.co.kr/news/articleView.html?idxno=14501').length === 2);
const home = `<a href="https://www.ncia.kr/bbs/board.php?bo_table=notice">공지사항</a><a href="/bbs/board.php?bo_table=gallery">갤러리</a><a href="/bbs/board.php?bo_table=biz">사업공고</a>`;
ok('그누보드 공지·공고 게시판', gnuBoards(home).join() === 'notice,biz', gnuBoards(home));
const list = `<td class="td_subject"><div class="bo_tit"><a href="https://www.ncia.kr/bbs/board.php?bo_table=notice&amp;wr_id=233&amp;sfl=wr_subject&amp;stx=%EC%9E%85%EC%A3%BC"> 디지털콘텐츠기업 성장지원센터 입주기업 모집(2026-2차) 공고 </a></div></td>
<a href="https://www.ncia.kr/bbs/board.php?bo_table=notice&amp;wr_id=225&amp;sfl=wr_subject">디지털콘텐츠기업 성장지원센터 입주기업 모집(2026-1차) 공고</a><a href="board.php?bo_table=notice&amp;wr_id=233&amp;page=1">2</a>`;
const g = gnuRows(list, 'https://www.ncia.kr/bbs/board.php?bo_table=notice&sfl=wr_subject&stx=x');
ok('그누보드 목록 2건, 주소 &amp; 풀림', g.length === 2 && g[0].u === 'https://www.ncia.kr/bbs/board.php?bo_table=notice&wr_id=233&sfl=wr_subject&stx=%EC%9E%85%EC%A3%BC', g);
const nm = nameOf('XR·AI 디지털콘텐츠 기업에 안양 사무실 임대료 전액 지원…디지털콘텐츠기업 성장지원센터, 12월 7일까지 입주기업 모집');
const T = 'XR·AI 디지털콘텐츠 기업에 안양 사무실 임대료 전액 지원…디지털콘텐츠기업 성장지원센터, 12월 7일까지 입주기업 모집';
ok('하진 예시 기사 ↔ NCIA 공고 제목이 맞음(0.6 이상)', fit(nm, T, g[0].t) >= .6, { nm, s: fit(nm, T, g[0].t) });
ok('엉뚱한 공고는 안 맞음', fit(nm, T, '콘텐츠 기업 모집 공고') < .6 && fit(nm, T, '2026 소상공인 카드수수료 지원사업 공고') < .6 && fit(nm, T, '[전남광주] 광산구 임차 소상공인 공고') < .6);
const png = new Uint8Array(24); png.set([0x89, 0x50, 0x4e, 0x47], 0); png.set([0, 0, 2, 0x58], 16); png.set([0, 0, 3, 0x66], 20);
ok('PNG 크기', JSON.stringify(imgDims(png)) === '{"w":600,"h":870}', imgDims(png));
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 3, 0x66, 2, 0x58, 3, 0, 0, 0, 0]);
ok('JPEG 크기', JSON.stringify(imgDims(jpg)) === '{"w":600,"h":870}', imgDims(jpg));
console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0);

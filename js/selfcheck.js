// 소머AI 자가 점검: 답을 내보내기 전에 스스로 걸러 보고(오타·엉뚱한 추천), 걸린 것은 조용히 적어 주간 업데이트로 보냄
// · clean / relevant 는 순수 함수라 자가 점검 화면에서 그대로 시험함
// · note 는 "스스로 찾은 것"을 불편 접수 모음(gripes, kind 'self')에 남김. 같은 것은 하루에 한 줄로 세기만 함

/* 흔히 쓰는 한글 2,350자(KS X 1001). 여기 없는 글자("캝")가 답에 나오면 오타로 의심 */
let common = null;
function commonSet() {
  if (common !== null) return common;
  try { const dec = new TextDecoder('euc-kr'); const set = new Set(); for (let a = 0xB0; a <= 0xC8; a++) { const buf = new Uint8Array(188); for (let b = 0; b < 94; b++) { buf[b * 2] = a; buf[b * 2 + 1] = 0xA1 + b; } for (const ch of dec.decode(buf)) set.add(ch); } common = set.size > 2000 ? set : false; }
  catch { common = false; }
  return common;
}
const isHangul = ch => ch >= '가' && ch <= '힣';
export const oddChars = text => { const set = commonSet(); if (!set) return []; return [...new Set([...String(text || '')].filter(ch => isHangul(ch) && !set.has(ch)))]; };
const jamo = ch => { const c = ch.charCodeAt(0) - 0xAC00; return [Math.floor(c / 588), Math.floor((c % 588) / 28), c % 28]; };
const dist = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) { if (a[i] === b[i]) continue; if (!isHangul(a[i]) || !isHangul(b[i])) return 99; const x = jamo(a[i]), y = jamo(b[i]); d += (x[0] !== y[0]) + (x[1] !== y[1]) + (x[2] !== y[2]); } return d; };

const APP_WORDS = ['캘린더', '일정', '대기함', '확인', '확정', '임시', '메신저', '프로젝트', '마인드맵', '레퍼런스', '스튜디오', '프롬프트', '회의록', '기획', '설정', '메뉴', '버튼', '단추', '화면', '알림', '동기화', '로그인', '날짜', '월별', '주별', '보기', '목록', '담당자', '마감', '오늘', '내일', '이번', '다음', '지출', '비용', '연락처', '인맥', '피그마', '대외활동', '공모전', '지원사업', '소머', '링크', '저장', '삭제', '수정', '취소', '완료', '예정', '전체', '눌러', '누르면', '있어요', '없어요', '돼요', '해요', '주세요', '할게요', '했어요', '드릴게요', '클라이언트', '미팅', '회의', '팀원', '관리자', '웹사이트', '불편', '접수'];
const wordsOf = t => String(t || '').match(/[가-힣]{2,}/g) || [];

// 답에서 오타로 보이는 낱말을 앱 낱말·사용자가 쓴 낱말·기록 속 낱말에 견줘 고침
// 돌려주는 것: { text, fixes: [{ from, to }], odd: [못 고친 이상한 글자] }
export function clean(text, extra = []) {
  let out = String(text || ''); const fixes = []; const odd = oddChars(out); if (!odd.length) return { text: out, fixes, odd: [] };
  const vocab = [...new Set([...APP_WORDS, ...extra.flatMap(wordsOf)])].filter(w => !oddChars(w).length).sort((a, b) => b.length - a.length);
  const left = [];
  for (const ch of odd) {
    let fixed = false;
    for (const tok of new Set(wordsOf(out).filter(w => w.includes(ch)))) {
      let best = null;
      for (const w of vocab) { const n = w.length; if (n > tok.length) continue; for (let i = 0; i + n <= tok.length; i++) { const part = tok.slice(i, i + n); if (!part.includes(ch)) continue; const d = dist(part, w); if (d >= 1 && d <= (n >= 4 ? 2 : 1) && (!best || d < best.d || (d === best.d && n > best.w.length))) best = { d, w, part }; } }
      if (best) { const to = tok.replace(best.part, best.w); out = out.split(tok).join(to); fixes.push({ from: tok, to }); fixed = true; }
    }
    if (!fixed) left.push(ch);
  }
  return { text: out, fixes, odd: left };
}

// 답 아래에 붙일 "이어서 할 말"이 지금 이야기와 상관있는지: 사용자의 말이나 답과 낱말이 하나도 안 겹치면 뺌
const STOP = new Set(['보여줘', '알려줘', '해줘', '주세요', '그거', '이거', '오늘', '내일']);
const stems = t => wordsOf(t).map(w => w.replace(/(으로|에서|에게|한테|까지|부터|이랑|하고|은|는|이|가|을|를|의|에|로|도|만|랑|와|과)$/, '')).filter(w => w.length >= 2 && !STOP.has(w));
export function relevant(next, text, say) {
  const base = new Set([...stems(text), ...stems(say)]);
  return (next || []).filter(s => /(그거|이거|그건|이건|방금)/.test(s) || stems(s).some(w => base.has(w) || [...base].some(b => b.length >= 2 && (b.includes(w) || w.includes(b)))));
}

// 스스로 찾은 것을 적어 둠. what: 무슨 문제인지(짧게), text: 사용자가 한 말, bot: 내가 낸 답, detail: 덧붙일 말
const PRIVATE = /(병원|치과|약국|진료|검진|가족|엄마|아빠|부모님|남친|여친|애인|데이트|소개팅|월세|대출|통장|계좌|비밀번호|주민|카드\s*번호|연봉|월급)/;
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
export async function note({ what, text = '', bot = '', detail = '', route = '', ai = false } = {}) {
  try {
    const db = await import('./db.js'); const G = await import('./gripe.js'); const U = await import('./uselog.js'); U.bump('self');
    const said = PRIVATE.test(text) ? `(개인 내용이라 가림, ${String(text).length}자)` : cut(text, 160);
    const day = db.dayOf(new Date()); const name = await db.kvGet('name', '');
    const same = (await db.list('gripes')).find(g => g.kind === 'self' && g.what === what && g.by === name && g.said === said && db.dayOf(g.createdAt) === day);
    if (same) { await db.patch(same.id, { n: (same.n || 1) + 1 }); return same; }
    const g = await G.file({ text: `${what}${detail ? ': ' + cut(detail, 120) : ''}`, kind: 'self', route, before: { said, bot: cut(bot, 220), made: [], ai }, quiet: true });
    await db.patch(g.id, { what, n: 1 });
    return g;
  } catch { return null; }
}

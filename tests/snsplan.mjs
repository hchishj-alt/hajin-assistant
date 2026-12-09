// SNS 기획실 계산 시험: node tests/snsplan.mjs
import * as P from '../js/snsplan.js';
let fail = 0; const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) { fail++; console.log('✗', name, '\n   받음', JSON.stringify(got), '\n   바람', JSON.stringify(want)); } else console.log('✓', name); };

const bundle = { format: 'somer-sns-plan', v: 1, title: '아침 루틴', hook: '5시에 일어나면 생기는 일', refs: [{ title: '참고', url: 'https://example.com/a', why: '첫 컷이 빠름' }, { title: '나쁜 주소', url: 'javascript:alert(1)' }, { title: 'http', url: 'http://example.com' }],
  insights: ['첫 2초 안에 결과를 먼저 보여 줌'], limits: ['조회수는 화면에 보인 숫자'],
  cuts: [{ sec: 2, shot: '알람 끄는 손', line: '5시예요.', caption: '새벽 5시', sfx: '뿅' }, { sec: 4, shot: '물 마시기', line: '물부터 마셔요. 그리고 창문을 열어요.', sfx: 'thunder' }, { sec: 3, shot: '풍경만', sfx: 'whoosh' }, {}],
  caption: '아침이 바뀌면', hashtags: ['#루틴', '#아침'] };
const text = '여기 있어요\n```json\n' + JSON.stringify(bundle) + '\n```\n끝';
const r = P.parsePlan(text);
eq('묶음 읽기', [r.ok, r.plan.title, r.plan.cuts.length, r.plan.hashtags], [true, '아침 루틴', 3, '#루틴 #아침']);
eq('https 아닌 주소는 버림', r.plan.refs.map(x => x.url), ['https://example.com/a', '', '']);
eq('효과음 이름 맞추기', r.plan.cuts.map(c => [c.sfx, c.sfxNote]), [['pop', ''], ['', 'thunder'], ['whoosh', '']]);
eq('효과음 낱말(통째로 맞을 때만)', ['pop', 'Whoosh', '뿅', '딩 (알림)', '천둥', '빗소리', ''].map(P.sfxKind), ['pop', 'whoosh', 'pop', 'ding', '', '', '']);
eq('울타리 없이도 읽기', P.parsePlan('답: ' + JSON.stringify(bundle)).ok, true);
eq('틀린 글', [P.parsePlan('안녕').ok, P.parsePlan('{ "cuts": [').ok, P.parsePlan('{"title":"x"}').ok, P.parsePlan('[1,2]').ok], [false, false, false, false]);
eq('틀린 글은 이유를 말함', !!P.parsePlan('{"title":"x"}').error, true);
eq('컷 수 제한', P.parsePlan(JSON.stringify({ cuts: Array.from({ length: 80 }, (_, i) => ({ line: '말 ' + i })) })).plan.cuts.length, P.MAX.cuts);
eq('길이 제한', P.parsePlan(JSON.stringify({ cuts: [{ line: 'a', sec: 9999 }, { line: 'b', sec: -3 }, { line: 'c', sec: 'x' }] })).plan.cuts.map(c => c.sec), [120, 0.5, 3]);

const plan = r.plan;
eq('전체 길이', P.totalSec(plan), 9);
eq('컷 시각', P.timeline(plan).map(c => [c.n, c.start, c.end]), [[1, 0, 2], [2, 2, 6], [3, 6, 9]]);
eq('프롬프터 대본(말 없는 컷은 뺌)', P.toPrompterBody(plan), '[[컷 1 · 알람 끄는 손]]\n5시예요.\n\n[[컷 2 · 물 마시기]]\n물부터 마셔요. 그리고 창문을 열어요.');
eq('자막(자막 없으면 대사, 문장으로 나눔)', P.toSubs(plan).map(s => [s.start, s.end, s.text]), [[0, 2, '새벽 5시'], [2, 3.6, '물부터 마셔요.'], [3.6, 6, '그리고 창문을 열어요.']]);
eq('효과음(앱에 있는 소리만)', P.toSfx(plan), [{ t: 0, kind: 'pop', vol: .6 }, { t: 6, kind: 'whoosh', vol: .6 }]);
eq('SRT', P.toSrt([{ start: 0, end: 2, text: '가' }, { start: 62.5, end: 3661.25, text: '나' }]), '1\n00:00:00,000 --> 00:00:02,000\n가\n\n2\n00:01:02,500 --> 01:01:01,250\n나\n');
const brief = P.toBrief(plan);
eq('지시서에 컷·효과음·확인 못 한 것', [/컷 2 {2}0:02 ~ 0:06/.test(brief), /효과음: 뿅/.test(brief), /효과음: thunder/.test(brief), /확인하지 못한 것\n- 조회수/.test(brief)], [true, true, true, true]);
eq('시간 글', [0, 9, 65, 2.5].map(P.fmtSec), ['0:00', '0:09', '1:05', '0:02.5']);
eq('빈 기획안도 다시 읽힘', P.parsePlan(JSON.stringify({ ...P.blankPlan(), cuts: [{ shot: '화면' }] })).ok, true);
eq('요청문에 묶음 이름과 솔직 규칙', [P.requestText('뷰티').includes(P.FORMAT), P.requestText().includes('limits'), P.requestText('뷰티').includes('내 계정: 뷰티')], [true, true, true]);

eq('유튜브 주소', ['https://www.youtube.com/shorts/abcdefghijk?feature=share', 'https://youtu.be/abcdefghijk', 'https://m.youtube.com/watch?v=abcdefghijk&t=3', 'https://www.youtube.com/watch?v=short', 'https://www.instagram.com/reel/abcdefghijk/', 'javascript:alert(1)', ''].map(P.ytId), ['abcdefghijk', 'abcdefghijk', 'abcdefghijk', '', '', '', '']);
const L = P.sortLinks('https://youtu.be/abcdefghijk\nhttps://www.youtube.com/shorts/abcdefghijk  https://www.instagram.com/reel/XyZ/ https://www.tiktok.com/@a/video/1 https://example.com/v 그냥글');
eq('주소 나누기(같은 영상은 한 번)', [L.yt.map(x => x.url), L.file.length, L.bad.length], [['https://www.youtube.com/watch?v=abcdefghijk'], 2, 1]);
const fa = P.fromAnalysis(JSON.stringify({ title: 't', refs: [{ title: 'AI가 붙인 이름', url: 'https://evil.example/x', why: '훅' }], cuts: [{ line: '말' }] }), [{ url: 'https://www.youtube.com/watch?v=abcdefghijk' }, { url: '', name: '릴스.mp4' }]);
eq('참고 영상 주소는 넣은 것으로만', fa.plan.refs.map(r => [r.title, r.url, r.why]), [['AI가 붙인 이름', 'https://www.youtube.com/watch?v=abcdefghijk', '훅'], ['릴스.mp4', '', '']]);
eq('AI 답이 깨지면 이유', P.fromAnalysis('죄송해요', []).ok, false);
eq('AI에게 주는 말', [P.analyzeText('요리', 2).includes('영상 2개'), P.analyzeText('요리', 2).includes('내 계정: 요리'), P.analyzeText('', 1).includes('limits')], [true, true, true]);

console.log(fail ? `\n${fail}개 실패` : '\n모두 통과'); process.exit(fail ? 1 : 0);

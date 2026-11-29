// 기본 이모티콘 프로젝트 "소머 답장": 자주 쓰는 답 16개를 상황에 맞는 글꼴과 움직임으로 만든 GIF (11/29 하진: "늘상 쉽게쓰는 답같은걸 상황에 맞는 폰트와 그래픽화 한거 gif 로 해서 모션그래픽 다 해서")
// 앱에 들어 있는 파일(emo/reply/)이라 서버 용량을 안 쓰고, 로그인 전이나 단기 작업자도 쓸 수 있음. 팀이 만든 프로젝트와 달리 고치거나 지울 수 없음
// 그림은 240×240 네모 카드라서 보여 줄 때 모서리를 둥글게 함(isCard). 만드는 법은 AGENTS.md "v1.71.0"
const SET = [['yep', '넵!'], ['check', '확인했어요'], ['okay', '오케이'], ['like', '좋아요'], ['best', '최고!'], ['thanks', '감사합니다'], ['gj', '수고했어요'], ['fighting', '화이팅!'],
  ['congrats', '축하해요!'], ['lol', 'ㅋㅋㅋ'], ['sorry', '죄송해요'], ['wait', '잠시만요'], ['omw', '가는 중!'], ['meeting', '회의 중'], ['meal', '밥 먹어요'], ['off', '퇴근!']];
export const BUILTIN = { id: 'pack-somer-reply', name: '소머 답장', builtin: true, items: SET.map(([k, label]) => ({ id: 'emo-reply-' + k, pack: 'pack-somer-reply', url: `emo/reply/${k}.gif`, w: 240, h: 240, label })) };
export const isCard = url => /^emo\/reply\/[a-z]+\.gif$/.test(String(url || ''));
export const labelOf = url => (BUILTIN.items.find(e => e.url === url) || {}).label || '';

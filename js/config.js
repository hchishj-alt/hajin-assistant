// Supabase 프로젝트 주소와 공개(publishable) 키. 공개해도 되는 값이에요 (접근 규칙은 서버 RLS가 지킴).
// 비워 두면 설정 → 동기화에서 직접 넣을 수 있어요.
export const SUPABASE = {
  url: 'https://wuvqtfvvouweqxbydlqa.supabase.co',
  key: 'sb_publishable_dpHWxB26toO96sIiv4XlqA_lBmzrGGp',
};

// 구글 캘린더 양쪽 맞추기(js/gsync.js)용 OAuth 웹 클라이언트 ID. 공개값(비밀 아님). 비어 있으면 그 기능은 숨음.
export const GOOGLE_CLIENT_ID = '42101176510-ojvf7lne6t1pngi63rmiibgc8559l2cf.apps.googleusercontent.com';

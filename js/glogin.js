// 구글(지메일)로 가입·로그인·계정 연결 (v1.101.0, 12/06 하진 "지메일로 가입 안됨? 바로 연동해서")
// 구글 Identity Services 버튼 → 구글이 주는 ID 토큰 → Supabase signInWithIdToken. 비밀 키 없이 브라우저에서만(클라이언트 ID는 공개값, config.js).
// 매번 새 nonce: 구글에는 SHA-256 값, Supabase에는 원래 값을 줘서 남이 토큰을 다시 못 씀.
import { GOOGLE_CLIENT_ID, GOOGLE_LOGIN } from './config.js';

export const ready = () => !!(GOOGLE_LOGIN && GOOGLE_CLIENT_ID) || !!window.__glogin;   /* __glogin: 시험용 */
let gis = null;
function load() {
  if (window.google?.accounts?.id) return Promise.resolve();
  return gis ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => ok(); s.onerror = () => { gis = null; no(new Error('구글 로그인을 불러오지 못했어요. 인터넷을 확인해 주세요.')); }; document.head.append(s); });
}
async function nonce() {
  const a = new Uint8Array(24); crypto.getRandomValues(a);
  const raw = [...a].map(b => b.toString(16).padStart(2, '0')).join('');
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return { raw, hashed: [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('') };
}
/* 토큰 안의 이름·메일 (화면에 보여 주기용. 진짜 확인은 Supabase가 함) */
export function peek(token) {
  try { const p = JSON.parse(decodeURIComponent(escape(atob(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); return { email: p.email || '', name: p.name || '' }; } catch { return { email: '', name: '' }; }
}

/* el 안에 구글 버튼을 그림. 누르면 onToken(token, rawNonce). 한 번 쓰면 새 nonce로 다시 그림 */
export async function button(el, onToken, { text = 'continue_with' } = {}) {
  if (!ready()) { el.hidden = true; return false; }
  try { await load(); } catch { return false; }   /* 구글을 못 부르면(인터넷·차단) 버튼 칸을 빼고 원래 방법만 보여 줌 */
  const n = await nonce();
  window.google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID, nonce: n.hashed, auto_select: false, cancel_on_tap_outside: true, itp_support: true, ux_mode: 'popup',
    callback: r => { if (!r || !r.credential) return; Promise.resolve(onToken(r.credential, n.raw)).finally(() => { if (el.isConnected) button(el, onToken, { text }); }); },
  });
  const w = Math.max(200, Math.min(400, Math.round(el.getBoundingClientRect().width || 300)));
  el.replaceChildren();
  window.google.accounts.id.renderButton(el, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text, logo_alignment: 'center', locale: 'ko', width: w });
  return true;
}

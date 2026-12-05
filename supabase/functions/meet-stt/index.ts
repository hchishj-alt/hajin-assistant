// 소머스튜디오 회의록 받아쓰기 (Deepgram + Cloudflare Whisper) — Supabase Edge Function
// 12/05 하진: 회의록은 직접 만들지 말고 외부 서비스를 API로 끌어와 앱 안에서 바로 쓰게. 서비스는 Deepgram(한국어·말한 사람 나누기).
// 12/06 하진: "Deepgram 먼저, 끝나면 무료로". 앱이 Deepgram → Gemini(앱 AI 키) → Cloudflare Whisper(?engine=cf) → 기기 순으로 넘어감.
// 하는 일: 로그인한 멤버가 보낸 녹음(파일 알맹이)을 그대로 넘기고, 받아쓴 글만 돌려준다. 녹음은 여기 남지 않는다.
//
// 배포: 대시보드 › Edge Functions › Deploy a new function › Via Editor 에 이 파일을 붙여 넣고 이름을 meet-stt 로.
// 비밀(대시보드 › Edge Functions › Secrets. 채팅·저장소에 절대 쓰지 않음, 하진이 직접 붙여 넣음):
//   DEEPGRAM_API_KEY   Deepgram 콘솔에서 만든 API 키
//   CF_ACCOUNT_ID      (선택) Cloudflare 계정 ID. 아래 토큰과 같이 넣으면 Cloudflare Whisper(하루 무료 한도)가 켜짐
//   CF_AI_TOKEN        (선택) Cloudflare API 토큰 (권한: Workers AI Read)
//   SITE_ORIGINS       (선택) 앱을 여는 주소들, 쉼표로. 비우면 기본 목록
//
// 보안 원칙(docs/SECURITY.md): 서버 비밀 키(service_role)를 안 씀. 부른 사람의 로그인 표로 DB에 "지금 멤버인지"(my_application)만 묻는다.
// 키는 Deepgram으로 가는 요청 머리에만 실리고 앱·응답에는 안 나간다. 실패 응답에 내부 오류 내용을 싣지 않는다.

const env = (k: string) => Deno.env.get(k) ?? '';
const ORIGINS = (env('SITE_ORIGINS') || 'https://hchishj-alt.github.io,https://somer-studio.com,https://www.somer-studio.com').split(',').map(s => s.trim()).filter(Boolean);
const MAX = 2 * 1024 ** 3;   // Deepgram이 받는 한 파일 크기 한도
const DG = 'https://api.deepgram.com/v1/listen?model=nova-2&language=ko&diarize=true&smart_format=true&punctuate=true&utterances=true';
const CF_MAX = 25 * 1024 ** 2;   // Cloudflare로는 앱이 4분씩 잘라 보냄(약 8MB)
const CF_MODEL = '@cf/openai/whisper-large-v3-turbo';

const corsFor = (req: Request) => {
  const o = req.headers.get('origin') || '';
  const ok = ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return { 'Access-Control-Allow-Origin': ok ? o : ORIGINS[0], 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
};
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsFor(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function pubKey(req: Request) {
  try { const k = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}'); if (k && k.default) return String(k.default); } catch { /* 옛 프로젝트에는 없음 */ }
  return env('SUPABASE_ANON_KEY') || req.headers.get('apikey') || '';
}
/* 부른 사람이 지금 멤버(승인됐고 기간 안)인지 */
async function member(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+\.\S+\.\S+$/.test(auth)) return false;
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/my_application`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: pubKey(req), Authorization: auth }, body: '{}' });
  if (!r.ok) return false;
  const j = await r.json().catch(() => null);
  return !!(j && j.live && j.status !== 'pending' && j.status !== 'rejected');
}

/* Deepgram 남은 크레딧(달러). 키 권한이 없으면 null. 10분 기억 */
let bal: { at: number; v: number | null } | null = null;
async function left(key: string) {
  if (bal && Date.now() - bal.at < 6e5) return bal.v;
  let v: number | null = null;
  try {
    const h = { Authorization: 'Token ' + key };
    const p = await (await fetch('https://api.deepgram.com/v1/projects', { headers: h })).json();
    const id = p && p.projects && p.projects[0] && p.projects[0].project_id;
    if (id) { const b = await (await fetch(`https://api.deepgram.com/v1/projects/${id}/balances`, { headers: h })).json();
      const xs = (b && b.balances) || []; if (xs.length) v = Math.round(xs.reduce((n: number, x: { amount?: number }) => n + (+(x.amount || 0)), 0) * 100) / 100; }
  } catch { /* 모르면 null */ }
  bal = { at: Date.now(), v }; return v;
}
const b64 = (u8: Uint8Array) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
/* Cloudflare Workers AI Whisper (말한 사람은 못 나눔) */
async function viaCF(req: Request) {
  const acc = env('CF_ACCOUNT_ID'), tok = env('CF_AI_TOKEN');
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length > CF_MAX) return json(req, { error: 'big' }, 413);
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run/${CF_MODEL}`, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: b64(buf), language: 'ko' }) });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d || d.success === false) {
    const msg = JSON.stringify((d && d.errors) || '');
    return json(req, { error: r.status === 429 || /4006|daily free|neurons/i.test(msg) ? 'limit' : r.status === 401 || r.status === 403 ? 'key' : r.status === 400 ? 'format' : 'server', engine: 'cf' }, 502);
  }
  const res = d.result || {};
  return json(req, { engine: 'cf', seconds: Math.round((res.transcription_info && res.transcription_info.duration) || 0), parts: [], text: String(res.text || '').trim() });
}

type U = { speaker?: number; start?: number; end?: number; transcript?: string };
async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsFor(req) });
  const key = env('DEEPGRAM_API_KEY'), cf = !!(env('CF_ACCOUNT_ID') && env('CF_AI_TOKEN'));
  if (req.method === 'GET') {   // 앱이 "어느 받아쓰기가 켜졌는지"와 남은 크레딧을 알아보는 용도 (크레딧은 멤버에게만)
    const m = key ? await member(req).catch(() => false) : false;
    return json(req, { on: !!key || cf, dg: !!key, cf, left: m ? await left(key) : null });
  }
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  const engine = new URL(req.url).searchParams.get('engine') === 'cf' ? 'cf' : 'dg';
  if (engine === 'cf' ? !cf : !key) return json(req, { error: 'off', engine }, 503);
  try {
    if (!(await member(req))) return json(req, { error: 'member' }, 401);
    if (engine === 'cf') return await viaCF(req);
    const size = +(req.headers.get('content-length') || 0);
    if (size > MAX) return json(req, { error: 'big' }, 413);
    const type = /^(audio|video)\/[\w.+-]+(;[\w=.+-]+)?$/.test(req.headers.get('content-type') || '') ? req.headers.get('content-type')! : 'audio/webm';
    const r = await fetch(DG, { method: 'POST', headers: { Authorization: 'Token ' + key, 'Content-Type': type }, body: req.body, // @ts-ignore 흘려보내기
      duplex: 'half' });
    if (!r.ok) { bal = null; const t = await r.text().catch(() => '');   // 크레딧이 끝나면 402, 또는 403에 "credit"/"balance"가 실려 옴
      return json(req, { error: r.status === 402 || /credit|balance|insufficient/i.test(t) ? 'credit' : r.status === 401 || r.status === 403 ? 'key' : r.status === 400 ? 'format' : r.status === 429 ? 'busy' : 'server', engine }, 502); }
    const d = await r.json();
    const us: U[] = (d && d.results && d.results.utterances) || [];
    const alt = d && d.results && d.results.channels && d.results.channels[0] && d.results.channels[0].alternatives && d.results.channels[0].alternatives[0];
    return json(req, {
      engine,
      seconds: Math.round((d && d.metadata && d.metadata.duration) || 0),
      parts: us.map(u => ({ s: (u.speaker ?? 0) + 1, a: Math.round((u.start || 0) * 10) / 10, b: Math.round((u.end || 0) * 10) / 10, t: String(u.transcript || '').trim() })).filter(u => u.t),
      text: String((alt && alt.transcript) || '').trim(),
    });
  } catch { return json(req, { error: 'server' }, 500); }
}
Deno.serve(handler);

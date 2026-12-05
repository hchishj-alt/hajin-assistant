// 소머스튜디오 회의록 받아쓰기 (Deepgram) — Supabase Edge Function
// 12/05 하진: 회의록은 직접 만들지 말고 외부 서비스를 API로 끌어와 앱 안에서 바로 쓰게. 서비스는 Deepgram(한국어·말한 사람 나누기).
// 하는 일: 로그인한 멤버가 보낸 녹음(파일 알맹이)을 그대로 Deepgram에 넘기고, 말한 사람별로 나눈 글만 돌려준다. 녹음은 여기 남지 않는다.
//
// 배포: 대시보드 › Edge Functions › Deploy a new function › Via Editor 에 이 파일을 붙여 넣고 이름을 meet-stt 로.
// 비밀(대시보드 › Edge Functions › Secrets. 채팅·저장소에 절대 쓰지 않음, 하진이 직접 붙여 넣음):
//   DEEPGRAM_API_KEY   Deepgram 콘솔에서 만든 API 키
//   SITE_ORIGINS       (선택) 앱을 여는 주소들, 쉼표로. 비우면 기본 목록
//
// 보안 원칙(docs/SECURITY.md): 서버 비밀 키(service_role)를 안 씀. 부른 사람의 로그인 표로 DB에 "지금 멤버인지"(my_application)만 묻는다.
// 키는 Deepgram으로 가는 요청 머리에만 실리고 앱·응답에는 안 나간다. 실패 응답에 내부 오류 내용을 싣지 않는다.

const env = (k: string) => Deno.env.get(k) ?? '';
const ORIGINS = (env('SITE_ORIGINS') || 'https://hchishj-alt.github.io,https://somer-studio.com,https://www.somer-studio.com').split(',').map(s => s.trim()).filter(Boolean);
const MAX = 2 * 1024 ** 3;   // Deepgram이 받는 한 파일 크기 한도
const DG = 'https://api.deepgram.com/v1/listen?model=nova-2&language=ko&diarize=true&smart_format=true&punctuate=true&utterances=true';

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

type U = { speaker?: number; start?: number; end?: number; transcript?: string };
async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsFor(req) });
  const key = env('DEEPGRAM_API_KEY');
  if (req.method === 'GET') return json(req, { on: !!key });   // 앱이 "받아쓰기 켜짐"을 알아보는 용도
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  if (!key) return json(req, { error: 'off' }, 503);
  try {
    if (!(await member(req))) return json(req, { error: 'member' }, 401);
    const size = +(req.headers.get('content-length') || 0);
    if (size > MAX) return json(req, { error: 'big' }, 413);
    const type = /^(audio|video)\/[\w.+-]+(;[\w=.+-]+)?$/.test(req.headers.get('content-type') || '') ? req.headers.get('content-type')! : 'audio/webm';
    const r = await fetch(DG, { method: 'POST', headers: { Authorization: 'Token ' + key, 'Content-Type': type }, body: req.body, // @ts-ignore 흘려보내기
      duplex: 'half' });
    if (!r.ok) return json(req, { error: r.status === 401 || r.status === 403 ? 'key' : r.status === 402 ? 'credit' : r.status === 400 ? 'format' : r.status === 429 ? 'busy' : 'server' }, 502);
    const d = await r.json();
    const us: U[] = (d && d.results && d.results.utterances) || [];
    const alt = d && d.results && d.results.channels && d.results.channels[0] && d.results.channels[0].alternatives && d.results.channels[0].alternatives[0];
    return json(req, {
      seconds: Math.round((d && d.metadata && d.metadata.duration) || 0),
      parts: us.map(u => ({ s: (u.speaker ?? 0) + 1, a: Math.round((u.start || 0) * 10) / 10, b: Math.round((u.end || 0) * 10) / 10, t: String(u.transcript || '').trim() })).filter(u => u.t),
      text: String((alt && alt.transcript) || '').trim(),
    });
  } catch { return json(req, { error: 'server' }, 500); }
}
Deno.serve(handler);

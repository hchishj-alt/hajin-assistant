// 소머스튜디오 바깥 서비스 연결 (레퍼런스 사진 검색 · 예비 AI · 연결 상태) — Supabase Edge Function
// 12/06 하진: 키가 필요한 것들은 하진이 키를 넣기만 하면 바로 쓰게. 키는 여기(Edge Function 비밀)에만, 앱·저장소·채팅에는 절대 없음.
//
// 배포: 대시보드 › Edge Functions › Deploy a new function › Via Editor 에 이 파일을 붙여 넣고 이름을 somer-api 로. Verify JWT는 끔(멤버 확인은 안에서 함).
// 비밀(대시보드 › Edge Functions › Secrets, 하진이 직접 붙여 넣음):
//   PEXELS_API_KEY       Pexels 사진·영상 검색 (무료)
//   UNSPLASH_ACCESS_KEY  Unsplash 사진 검색 (무료, Access Key만. Secret Key는 안 씀)
//   GROQ_API_KEY         Gemini 한도가 찼을 때 쓰는 예비 AI (무료 한도)
//   ONESIGNAL_REST_API_KEY  알림 보내기(나중에 씀, 지금은 연결 상태만)
//   SITE_ORIGINS         (선택) 앱을 여는 주소들, 쉼표로
//
// 하는 일
//   GET                         → 어떤 키가 들어 있는지 참/거짓만 (키 값은 절대 안 내보냄)
//   POST { op:'ref', src:'pexels'|'unsplash', q, page, kind:'photo'|'video' } → 사진 목록 (멤버만)
//   POST { op:'track', id }     → Unsplash 규칙: 사진을 저장할 때 내려받기 알림 (멤버만)
//   POST { op:'ai', system, prompt, json } → Groq 예비 AI 답 (멤버만)
// 보안: service_role 안 씀. 부른 사람의 로그인 표로 my_application(지금 멤버인지)만 묻는다. 실패 응답에 내부 오류를 싣지 않는다.

const env = (k: string) => Deno.env.get(k) ?? '';
const ORIGINS = (env('SITE_ORIGINS') || 'https://hchishj-alt.github.io,https://somer-studio.com,https://www.somer-studio.com').split(',').map(s => s.trim()).filter(Boolean);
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
async function member(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+\.\S+\.\S+$/.test(auth)) return false;
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/my_application`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: pubKey(req), Authorization: auth }, body: '{}' });
  if (!r.ok) return false;
  const j = await r.json().catch(() => null);
  return !!(j && j.live && j.status !== 'pending' && j.status !== 'rejected');
}

type Pic = { id: string; src: 'pexels' | 'unsplash'; kind: 'photo' | 'video'; thumb: string; full: string; w: number; h: number; alt: string; by: string; byUrl: string; page: string; video?: string };

async function pexels(q: string, page: number, kind: string): Promise<{ items: Pic[]; more: boolean } | null> {
  const key = env('PEXELS_API_KEY'); if (!key) return null;
  const vid = kind === 'video';
  const u = `https://api.pexels.com/${vid ? 'videos' : 'v1'}/search?query=${encodeURIComponent(q)}&per_page=24&page=${page}&locale=ko-KR`;
  const r = await fetch(u, { headers: { Authorization: key } }); if (!r.ok) throw new Error('pexels ' + r.status);
  const j = await r.json();
  const items: Pic[] = vid
    ? (j.videos || []).map((v: any) => { const f = (v.video_files || []).filter((x: any) => x.file_type === 'video/mp4').sort((a: any, b: any) => (a.width || 0) - (b.width || 0)); const mid = f.find((x: any) => (x.width || 0) >= 960) || f[f.length - 1] || {};
        return { id: 'pv' + v.id, src: 'pexels', kind: 'video', thumb: v.image, full: v.image, w: v.width, h: v.height, alt: '', by: v.user?.name || 'Pexels', byUrl: v.user?.url || 'https://www.pexels.com', page: v.url, video: mid.link || '' }; })
    : (j.photos || []).map((p: any) => ({ id: 'px' + p.id, src: 'pexels', kind: 'photo', thumb: p.src?.medium, full: p.src?.large2x || p.src?.original, w: p.width, h: p.height, alt: p.alt || '', by: p.photographer || 'Pexels', byUrl: p.photographer_url || 'https://www.pexels.com', page: p.url }));
  return { items, more: !!j.next_page };
}
async function unsplash(q: string, page: number): Promise<{ items: Pic[]; more: boolean } | null> {
  const key = env('UNSPLASH_ACCESS_KEY'); if (!key) return null;
  const r = await fetch(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&per_page=24&page=${page}`, { headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' } });
  if (!r.ok) throw new Error('unsplash ' + r.status);
  const j = await r.json();
  const utm = '?utm_source=somer_studio&utm_medium=referral';
  const items: Pic[] = (j.results || []).map((p: any) => ({ id: 'us' + p.id, src: 'unsplash', kind: 'photo', thumb: p.urls?.small, full: p.urls?.regular, w: p.width, h: p.height, alt: p.alt_description || p.description || '', by: p.user?.name || 'Unsplash', byUrl: (p.user?.links?.html || 'https://unsplash.com') + utm, page: (p.links?.html || 'https://unsplash.com') + utm }));
  return { items, more: page < (j.total_pages || 0) };
}
/* Unsplash 규칙: 사진을 가져다 쓸 때 download_location을 한 번 불러 줌 */
async function track(id: string) {
  const key = env('UNSPLASH_ACCESS_KEY'); if (!key || !/^[\w-]{5,20}$/.test(id)) return false;
  const r = await fetch(`https://api.unsplash.com/photos/${id}/download`, { headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' } });
  return r.ok;
}
/* Groq 예비 AI (OpenAI 모양 API, 무료 한도) */
async function groq(system: string, prompt: string, asJson: boolean) {
  const key = env('GROQ_API_KEY'); if (!key) return null;
  const body: Record<string, unknown> = { model: 'llama-3.3-70b-versatile', temperature: 0.3, max_tokens: 2048, messages: [...(system ? [{ role: 'system', content: system.slice(0, 8000) }] : []), { role: 'user', content: prompt.slice(0, 24000) }] };
  if (asJson) body.response_format = { type: 'json_object' };
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 429) return { error: 'limit' };
  if (!r.ok) throw new Error('groq ' + r.status);
  const j = await r.json();
  return { text: j.choices?.[0]?.message?.content || '' };
}

async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsFor(req) });
  if (req.method === 'GET') return json(req, { on: true, pexels: !!env('PEXELS_API_KEY'), unsplash: !!env('UNSPLASH_ACCESS_KEY'), groq: !!env('GROQ_API_KEY'), onesignal: !!env('ONESIGNAL_REST_API_KEY') });
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  if (!(await member(req).catch(() => false))) return json(req, { error: 'member' }, 401);
  let b: any = {}; try { b = await req.json(); } catch { return json(req, { error: 'bad' }, 400); }
  try {
    if (b.op === 'ref') {
      const q = String(b.q || '').trim().slice(0, 80); if (!q) return json(req, { error: 'bad' }, 400);
      const page = Math.max(1, Math.min(50, +b.page || 1));
      const out = b.src === 'unsplash' ? await unsplash(q, page) : await pexels(q, page, b.kind === 'video' ? 'video' : 'photo');
      return out ? json(req, out) : json(req, { error: 'nokey' }, 503);
    }
    if (b.op === 'track') return json(req, { ok: await track(String(b.id || '').replace(/^us/, '')) });
    if (b.op === 'ai') { const out = await groq(String(b.system || ''), String(b.prompt || ''), !!b.json); return out ? json(req, out, (out as any).error ? 429 : 200) : json(req, { error: 'nokey' }, 503); }
    return json(req, { error: 'op' }, 400);
  } catch (e) { console.error(e); return json(req, { error: 'fail' }, 502); }
}
Deno.serve(handler);

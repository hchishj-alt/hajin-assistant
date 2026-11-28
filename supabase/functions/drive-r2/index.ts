// 소머스튜디오 공유 드라이브의 큰 저장소 (Cloudflare R2) — Supabase Edge Function
// 하는 일은 하나: "이 사람이 이 파일을 올려도/받아도/지워도 되는지"를 DB에 물어본 뒤, R2로 바로 가는 잠깐짜리 주소에 서명해 준다.
// 파일 알맹이는 이 함수를 지나가지 않는다(브라우저 ↔ R2 직접). 누가 되는지는 전부 DB 함수(setup.sql 21번)가 정한다.
//
// 배포: 대시보드 › Edge Functions › Deploy a new function › Via Editor 에 이 파일을 붙여 넣고 이름을 drive-r2 로.
// 비밀(대시보드 › Edge Functions › Secrets. 채팅·저장소에 절대 쓰지 않음, 하진이 직접 붙여 넣음):
//   R2_ACCOUNT_ID         Cloudflare 계정 ID (R2 화면의 S3 주소 https://<이 값>.r2.cloudflarestorage.com)
//   R2_ACCESS_KEY_ID      R2 API 토큰의 Access Key ID  (권한: Object Read & Write, 이 버킷만)
//   R2_SECRET_ACCESS_KEY  R2 API 토큰의 Secret Access Key
//   R2_BUCKET             버킷 이름 (예: somer-drive)
//   SITE_ORIGINS          (선택) 앱을 여는 주소들, 쉼표로. 비우면 기본 목록
//
// 보안 원칙(docs/SECURITY.md):
// - 이 함수는 서버 비밀 키(service_role)를 쓰지 않는다. 부른 사람의 로그인 표를 그대로 DB에 넘겨서, DB의 읽기 규칙(RLS)이 볼 수 있는 파일만 서명한다.
// - 화면이 보낸 저장 자리(path)는 믿지 않는다. 올릴 자리는 여기서 만들고, 받을·지울 자리는 DB 기록에서 읽는다.
// - 바깥 공유 링크는 링크 기록의 번호와 긴 열쇠가 둘 다 맞고 기한이 안 지났을 때만(DB 함수 drive_link) 10분짜리 주소를 내준다.
// - 실패 응답에 내부 오류 내용을 싣지 않는다.

const env = (k: string) => Deno.env.get(k) ?? '';
const ORIGINS = (env('SITE_ORIGINS') || 'https://hchishj-alt.github.io,https://somer-studio.com,https://www.somer-studio.com').split(',').map(s => s.trim()).filter(Boolean);
const PUT_SECS = 7200, GET_SECS = 3600, OPEN_SECS = 600;

const cfg = () => ({ account: env('R2_ACCOUNT_ID'), key: env('R2_ACCESS_KEY_ID'), secret: env('R2_SECRET_ACCESS_KEY'), bucket: env('R2_BUCKET') });
const ready = (c: ReturnType<typeof cfg>) => !!(c.account && c.key && c.secret && c.bucket);

const corsFor = (req: Request) => {
  const o = req.headers.get('origin') || '';
  const ok = ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return { 'Access-Control-Allow-Origin': ok ? o : ORIGINS[0], 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '3600' };
};
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsFor(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// ── AWS 서명 v4 (주소에 서명을 싣는 방식). R2의 S3 주소에 그대로 통함 ──
const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const hmac = async (key: ArrayBuffer | Uint8Array, s: string) => crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(s));
// RFC 3986: 글자·숫자·-_.~ 만 그대로. 경로는 / 를 남김
const uri = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const uriPath = (p: string) => p.split('/').map(uri).join('/');

export type SignIn = { method: string; host: string; path: string; region: string; accessKey: string; secret: string; expires: number; now?: Date; query?: Record<string, string>; headers?: Record<string, string> };
export async function presign(i: SignIn): Promise<string> {
  const t = (i.now || new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''), day = t.slice(0, 8);
  const scope = `${day}/${i.region}/s3/aws4_request`;
  const heads: Record<string, string> = { host: i.host };
  for (const [k, v] of Object.entries(i.headers || {})) heads[k.toLowerCase()] = String(v).trim().replace(/\s+/g, ' ');
  const signed = Object.keys(heads).sort();
  const q: Record<string, string> = { ...(i.query || {}), 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${i.accessKey}/${scope}`, 'X-Amz-Date': t, 'X-Amz-Expires': String(i.expires), 'X-Amz-SignedHeaders': signed.join(';') };
  const qs = Object.keys(q).sort().map(k => `${uri(k)}=${uri(q[k])}`).join('&');
  const canon = [i.method, uriPath(i.path), qs, signed.map(k => `${k}:${heads[k]}\n`).join(''), signed.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', t, scope, await sha256(canon)].join('\n');
  let k: ArrayBuffer = await hmac(enc.encode('AWS4' + i.secret), day);
  for (const part of [i.region, 's3', 'aws4_request']) k = await hmac(k, part);
  return `https://${i.host}${uriPath(i.path)}?${qs}&X-Amz-Signature=${hex(await hmac(k, toSign))}`;
}
const r2url = (c: ReturnType<typeof cfg>, method: string, path: string, expires: number, extra: { query?: Record<string, string>; headers?: Record<string, string> } = {}) =>
  presign({ method, host: `${c.account}.r2.cloudflarestorage.com`, path: `/${c.bucket}/${path}`, region: 'auto', accessKey: c.key, secret: c.secret, expires, ...extra });

// 내려받는 이름: 한글 이름이 깨지지 않게 RFC 5987 꼴로. 따옴표 안의 이름은 영문·숫자만 남긴 대비용
const disp = (kind: 'inline' | 'attachment', name: string) => {
  const clean = String(name || 'file').replace(/[\r\n"\\\/]/g, '_').slice(0, 180), ascii = clean.replace(/[^\x20-\x7E]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${uri(clean)}`;
};
const extOf = (name: string) => ((String(name).match(/\.([A-Za-z0-9]{1,8})$/) || [])[1] || 'bin').toLowerCase();
const okType = (t: string) => /^[\w.+-]+\/[\w.+-]+$/.test(t) ? t : 'application/octet-stream';

// ── DB에 묻기: 부른 사람의 로그인 표를 그대로 넘김(anon이면 공개 키만) ──
function pubKey(req: Request) {
  try { const k = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}'); if (k && k.default) return String(k.default); } catch { /* 옛 프로젝트에는 없음 */ }
  return env('SUPABASE_ANON_KEY') || req.headers.get('apikey') || '';
}
async function rpc(req: Request, name: string, args: Record<string, unknown>, asUser: boolean) {
  const apikey = pubKey(req), auth = req.headers.get('authorization') || '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey };
  if (asUser) { if (!/^Bearer\s+\S+\.\S+\.\S+$/.test(auth)) return { status: 401, data: null }; headers.Authorization = auth; }
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!r.ok) return { status: r.status === 401 || r.status === 403 ? 401 : r.status === 404 ? 501 : 500, data: null };
  return { status: 200, data: await r.json().catch(() => null) };
}

async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsFor(req) });
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json(req, { error: 'body' }, 400); }
  const a = String(b.a || ''), c = cfg();
  try {
    if (a === 'status') return json(req, { on: ready(c) });
    if (!ready(c)) return json(req, { error: 'off' }, 503);

    if (a === 'put') {   // 올릴 자리와 2시간짜리 올리기 주소. 용량·자격은 DB가 봄
      const size = Math.floor(Number(b.size) || 0), name = String(b.name || '');
      if (!(size > 0)) return json(req, { error: 'size' }, 400);
      const room = await rpc(req, 'drive_r2_room', { p_size: size }, true);
      if (room.status !== 200) return json(req, { error: room.status === 501 ? 'setup' : 'auth' }, room.status === 501 ? 501 : 401);
      const d = (room.data || {}) as Record<string, unknown>;
      if (!d.ok) return json(req, { error: String(d.why || 'no'), used: d.used ?? null, cap: d.cap ?? null, max: d.max ?? null }, 403);
      const path = `f/${crypto.randomUUID()}.${extOf(name)}`;
      const headers = { 'content-type': okType(String(b.type || '')), 'content-disposition': disp('inline', name) };
      return json(req, { path, headers, url: await r2url(c, 'PUT', path, PUT_SECS, { headers }), undo: await r2url(c, 'DELETE', path, PUT_SECS) });
    }
    if (a === 'get' || a === 'del') {   // 파일 기록 번호로만 받음. 볼 수 있는 기록인지는 DB의 읽기 규칙이 가름
      const id = String(b.id || ''); if (!id || id.length > 80) return json(req, { error: 'id' }, 400);
      const f = await rpc(req, 'drive_r2_file', { p_id: id, p_del: a === 'del' }, true);
      if (f.status !== 200) return json(req, { error: f.status === 501 ? 'setup' : 'auth' }, f.status === 501 ? 501 : 401);
      const d = f.data as Record<string, string> | null;
      if (!d || !d.path || !/^f\/[\w.-]+$/.test(d.path)) return json(req, { error: 'gone' }, 404);
      if (a === 'get') return json(req, { url: await r2url(c, 'GET', d.path, GET_SECS, b.dl ? { query: { 'response-content-disposition': disp('attachment', d.name) } } : {}) });
      const r = await fetch(await r2url(c, 'DELETE', d.path, 60), { method: 'DELETE' });
      return json(req, { ok: r.ok || r.status === 404 });
    }
    if (a === 'open') {   // 바깥 공유 링크: 번호와 열쇠가 맞고 기한이 안 지났을 때만 10분짜리 주소
      const id = String(b.id || ''), key = String(b.key || '');
      if (!id || id.length > 80 || key.length < 24 || key.length > 80) return json(req, { error: 'gone' }, 404);
      const f = await rpc(req, 'drive_link', { p_id: id, p_key: key }, false);
      if (f.status === 501) return json(req, { error: 'setup' }, 501);
      const d = f.data as Record<string, string> | null;
      if (f.status !== 200 || !d || !d.path || !/^f\/[\w.-]+$/.test(d.path)) return json(req, { error: 'gone' }, 404);
      return json(req, { name: d.name || '', size: Number(d.size) || 0, type: d.type || '', exp: d.exp || '',
        url: b.info ? '' : await r2url(c, 'GET', d.path, OPEN_SECS, { query: { 'response-content-disposition': disp('attachment', d.name) } }) });
    }
    return json(req, { error: 'action' }, 400);
  } catch (_e) {
    return json(req, { error: 'server' }, 500);
  }
}

Deno.serve(handler);

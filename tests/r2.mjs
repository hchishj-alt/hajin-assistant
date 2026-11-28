// 드라이브 큰 저장소 함수(supabase/functions/drive-r2) 시험: 서명이 AWS 문서의 예와 같은지, 누가 무엇을 받는지.
// 실행: node tests/r2.mjs   (Deno 없이 Node로 돌림. 실제 서버·Cloudflare로는 아무것도 안 나감. 열쇠는 전부 지어낸 것)
import { createHmac, createHash } from 'node:crypto';

const ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEYS: '{"default":"pub-key"}' };
let handler = null; const calls = [];
globalThis.Deno = { env: { get: k => ENV[k] }, serve: h => { handler = h; } };
const { presign } = await import('../supabase/functions/drive-r2/index.ts');

let fail = 0; const ok = (name, pass, info = '') => { if (!pass) fail++; console.log((pass ? '✓ ' : '✗ ') + name + (pass || !info ? '' : '  · ' + JSON.stringify(info).slice(0, 400))); };

// 1. AWS 문서의 예 (Authenticating Requests: Using Query Parameters, GET /test.txt)
const u1 = await presign({ method: 'GET', host: 'examplebucket.s3.amazonaws.com', path: '/test.txt', region: 'us-east-1', accessKey: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', expires: 86400, now: new Date('2013-05-24T00:00:00Z') });
ok('서명이 AWS 문서의 예와 같음', /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/.test(u1), u1);

// 2. 따로 짠 확인기(node:crypto)로 받는 쪽처럼 다시 계산: 한글 이름, 서명한 머리말, 덧붙인 물음
const rfc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
export function verify(url, method, headers, secret) {
  const u = new URL(url), q = [...u.searchParams.entries()].filter(([k]) => k !== 'X-Amz-Signature');
  const signed = u.searchParams.get('X-Amz-SignedHeaders').split(';'), [, day, region] = u.searchParams.get('X-Amz-Credential').split('/');
  const h = { host: u.host, ...Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), v])) };
  if (signed.some(k => h[k] == null)) return false;
  const canon = [method, u.pathname.split('/').map(p => rfc(decodeURIComponent(p))).join('/'), q.map(([k, v]) => rfc(k) + '=' + rfc(v)).sort().join('&'), signed.map(k => `${k}:${String(h[k]).trim()}\n`).join(''), signed.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
  const t = u.searchParams.get('X-Amz-Date'), toSign = ['AWS4-HMAC-SHA256', t, `${day}/${region}/s3/aws4_request`, createHash('sha256').update(canon).digest('hex')].join('\n');
  let k = 'AWS4' + secret; for (const p of [day, region, 's3', 'aws4_request']) k = createHmac('sha256', k).update(p).digest();
  return createHmac('sha256', k).update(toSign).digest('hex') === u.searchParams.get('X-Amz-Signature');
}
const hd = { 'content-type': 'video/mp4', 'content-disposition': `inline; filename="_____ (1).mp4"; filename*=UTF-8''${rfc('촬영 원본 (1).mp4')}` };
const u2 = await presign({ method: 'PUT', host: 'acct1.r2.cloudflarestorage.com', path: '/somer-drive/f/한글 이름 (1).mp4', region: 'auto', accessKey: 'AK', secret: 'SK', expires: 7200, headers: hd, query: { 'response-content-disposition': 'attachment; filename="a b.mp4"' } });
ok('한글 경로·서명한 머리말·덧붙인 물음이 있어도 받는 쪽 계산과 같음', verify(u2, 'PUT', hd, 'SK') && !verify(u2, 'PUT', { ...hd, 'content-type': 'text/html' }, 'SK') && !verify(u2, 'GET', hd, 'SK') && !verify(u2, 'PUT', hd, 'other'), u2);

// 3. 함수 전체: DB 답을 흉내 내고(누가 되는지는 DB가 정함) 함수가 무엇을 돌려주는지
const DB = { room: { ok: true, used: 0, cap: 9e9, max: 2e9 }, file: { path: 'f/abc.mp4', name: '촬영 원본.mp4' }, link: { path: 'f/abc.mp4', name: '촬영 원본.mp4', size: '1234', type: 'video/mp4', exp: '2099-01-01T00:00:00.000Z' }, status: 200 };
globalThis.fetch = async (url, init = {}) => { const u = String(url); calls.push({ u, auth: (init.headers || {}).Authorization || '', apikey: (init.headers || {}).apikey || '', method: init.method, body: init.body });
  if (u.startsWith('https://db.test/rest/v1/rpc/')) { if (DB.status !== 200) return new Response('{"message":"secret detail"}', { status: DB.status }); const n = u.split('/').pop(); return Response.json(n === 'drive_r2_room' ? DB.room : n === 'drive_r2_file' ? DB.file : DB.link); }
  if (/r2\.cloudflarestorage\.com/.test(u)) return new Response(null, { status: 204 });
  return new Response('no', { status: 500 }); };
const JWT = 'Bearer aaa.bbb.ccc';
const call = async (body, auth = JWT, origin = 'https://hchishj-alt.github.io') => { calls.length = 0; const r = await handler(new Request('https://fn.test/drive-r2', { method: 'POST', headers: { 'content-type': 'application/json', origin, ...(auth ? { authorization: auth } : {}), apikey: 'pub-key' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json(), cors: r.headers.get('access-control-allow-origin') }; };

let r = await call({ a: 'status' }); ok('열쇠가 없으면 꺼짐으로 답하고 다른 일은 거절', r.body.on === false && (await call({ a: 'put', name: 'a.mp4', size: 10 })).status === 503);
Object.assign(ENV, { R2_ACCOUNT_ID: 'acct1', R2_ACCESS_KEY_ID: 'AKTEST', R2_SECRET_ACCESS_KEY: 'SKTEST-do-not-leak', R2_BUCKET: 'somer-drive' });
r = await call({ a: 'status' }); ok('열쇠가 있으면 켜짐', r.body.on === true && r.cors === 'https://hchishj-alt.github.io' && (await call({ a: 'status' }, JWT, 'https://evil.example')).cors !== 'https://evil.example');

r = await call({ a: 'put', name: '촬영 원본.MP4', type: 'video/mp4', size: 5000, path: 'f/../../hack' });
ok('올리기: 자리는 함수가 새로 만들고(화면이 보낸 자리는 안 씀), 올리기 주소는 그 머리말로만 통함', r.status === 200 && /^f\/[0-9a-f-]{36}\.mp4$/.test(r.body.path) && verify(r.body.url, 'PUT', r.body.headers, 'SKTEST-do-not-leak') && r.body.url.includes('/somer-drive/' + r.body.path + '?') && verify(r.body.undo, 'DELETE', {}, 'SKTEST-do-not-leak') && /X-Amz-Expires=7200/.test(r.body.url) && calls[0].auth === JWT && calls[0].apikey === 'pub-key' && JSON.parse(calls[0].body).p_size === 5000, r.body);
ok('응답에 비밀 열쇠가 실리지 않음', !JSON.stringify(r.body).includes('SKTEST'));
r = await call({ a: 'put', name: 'a.mp4', size: 5000 }, ''); ok('로그인 표 없이 올리기는 거절(DB에도 안 물음)', r.status === 401 && calls.length === 0, r);
r = await call({ a: 'put', name: 'a.mp4', size: 5000 }, 'Bearer pub-key'); ok('공개 키만으로 올리기는 거절', r.status === 401 && calls.length === 0, r);
DB.room = { ok: false, why: 'full', used: 8.9e9, cap: 9e9, max: 2e9 }; r = await call({ a: 'put', name: 'a.mp4', size: 5e8 }); ok('DB가 자리 없다고 하면 올리기 주소를 안 줌', r.status === 403 && r.body.error === 'full' && !r.body.url, r);
DB.room = { ok: true };

r = await call({ a: 'get', id: 'file1' }); ok('받기: 파일 번호로만, 1시간짜리 주소', r.status === 200 && verify(r.body.url, 'GET', {}, 'SKTEST-do-not-leak') && r.body.url.includes('/somer-drive/f/abc.mp4?') && /X-Amz-Expires=3600/.test(r.body.url) && JSON.parse(calls[0].body).p_id === 'file1' && JSON.parse(calls[0].body).p_del === false, r);
r = await call({ a: 'get', id: 'file1', dl: true }); ok('내려받기: 한글 이름을 붙임', r.status === 200 && verify(r.body.url, 'GET', {}, 'SKTEST-do-not-leak') && decodeURIComponent(new URL(r.body.url).searchParams.get('response-content-disposition')).includes('촬영 원본.mp4'), r);
DB.file = null; r = await call({ a: 'get', id: 'hidden' }); ok('DB가 못 보는 파일이라고 하면 없다고 답함', r.status === 404 && !r.body.url, r);
DB.file = { path: '../other/x', name: 'x' }; r = await call({ a: 'get', id: 'weird' }); ok('기록의 자리가 이상하면 서명하지 않음', r.status === 404, r);
DB.file = { path: 'f/abc.mp4', name: 'a.mp4' };
r = await call({ a: 'del', id: 'file1' }); ok('지우기: DB에 지워도 되는지 묻고(p_del) R2에 지우기를 보냄', r.status === 200 && r.body.ok === true && JSON.parse(calls[0].body).p_del === true && calls[1].method === 'DELETE' && verify(calls[1].u, 'DELETE', {}, 'SKTEST-do-not-leak'), calls.map(c => c.u.slice(0, 80)));

const KEY = 'k'.repeat(32);
r = await call({ a: 'open', id: 'link1', key: KEY }, ''); ok('바깥 링크: 로그인 없이, 공개 키로만 DB에 묻고 10분짜리 내려받기 주소', r.status === 200 && r.body.name === '촬영 원본.mp4' && r.body.size === 1234 && verify(r.body.url, 'GET', {}, 'SKTEST-do-not-leak') && /X-Amz-Expires=600/.test(r.body.url) && calls[0].auth === '' && calls[0].apikey === 'pub-key', r);
r = await call({ a: 'open', id: 'link1', key: KEY, info: true }, ''); ok('바깥 링크 정보만 물으면 주소는 안 만듦', r.status === 200 && r.body.url === '' && r.body.name === '촬영 원본.mp4');
r = await call({ a: 'open', id: 'link1', key: 'short' }, ''); ok('열쇠가 짧으면 DB에 묻지도 않고 거절', r.status === 404 && calls.length === 0);
DB.link = null; r = await call({ a: 'open', id: 'link1', key: KEY }, ''); ok('끊겼거나 기한이 지난 링크는 없다고 답함', r.status === 404 && !r.body.url);
DB.status = 500; r = await call({ a: 'get', id: 'file1' }); ok('DB 오류 내용을 응답에 싣지 않음', r.status === 401 || r.status === 500 ? !JSON.stringify(r.body).includes('secret detail') : false, r);
DB.status = 404; r = await call({ a: 'get', id: 'file1' }); ok('DB 함수가 아직 없으면(서버 설정 전) 설정이 필요하다고 답함', r.status === 501 && r.body.error === 'setup', r);
r = await call({ a: 'nope' }); ok('모르는 일은 거절', r.status === 400);

console.log(fail ? `\n${fail}개 실패` : '\n드라이브 큰 저장소 함수 시험 통과');
process.exit(fail ? 1 : 0);

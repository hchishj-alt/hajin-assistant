// 파일 다루기: 보내기 전에 사진 줄이기, 이모티콘 크기로 줄이기, 받은 파일을 기기에 넣어 두기(다시 안 받게)
const CACHE = 'somer-files';
const URLS = new Map();   /* 경로 → 화면에 쓰는 주소. 다시 그릴 때 깜빡이지 않게 한 번 만든 것을 계속 씀 */
export const MAX_FILE = 10 * 1024 * 1024;
export const fmtSize = n => n >= 1048576 ? (n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + 'MB' : n >= 1024 ? Math.round(n / 1024) + 'KB' : (n || 0) + 'B';

async function bitmap(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { }
  return new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(file); im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(u), 2000); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('그림을 읽지 못했어요')); }; im.src = u; });
}
const toBlob = (cv, type, q) => new Promise(r => cv.toBlob(b => r(b && b.type === type ? b : null), type, q));
// 사진: 긴 쪽을 max로 줄여 webp(안 되는 기기는 jpeg). 줄인 게 더 크면 원본 그대로. 그림이 아니면 null
export async function shrink(file, { max = 1600, q = .82 } = {}) {
  if (!/^image\/(jpeg|png|webp|bmp|heic|heif)$/.test(file.type || '')) return null;
  let bm; try { bm = await bitmap(file); } catch { return null; }
  const w0 = bm.width, h0 = bm.height; if (!w0 || !h0) return null;
  const k = Math.min(1, max / Math.max(w0, h0)), w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bm, 0, 0, w, h);
  const blob = (await toBlob(cv, 'image/webp', q)) || (await toBlob(cv, 'image/jpeg', q));
  if (!blob) return null;
  if (k === 1 && file.size <= blob.size && /jpeg|png|webp/.test(file.type)) return { blob: file, w, h };
  return { blob, w, h };
}
// 이모티콘: 정사각형 안에 맞춰 투명 바탕으로, 한 장 limit(50KB) 안으로 들어올 때까지 줄임. 움직이는 gif는 300KB까지 그대로
export async function emoShrink(file, { limit = 50 * 1024 } = {}) {
  if (!/^image\//.test(file.type || '')) throw new Error('그림 파일만 올릴 수 있어요');
  if (file.type === 'image/gif' && file.size <= 300 * 1024) return { blob: file, w: 160, h: 160, anim: true };
  let bm; try { bm = await bitmap(file); } catch { throw new Error('그림을 읽지 못했어요'); }
  let best = null, webp = false;   /* 아이폰 사파리는 webp로 못 줄여서 png가 됨: 그때는 150KB까지 봐줌(너무 작아져 흐려지지 않게) */
  for (const size of [240, 200, 160, 128, 96]) {
    const k = Math.min(1, size / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bm, 0, 0, w, h);
    for (const [type, q] of [['image/webp', .9], ['image/webp', .75], ['image/png', 1]]) {
      const b = await toBlob(cv, type, q); if (!b) continue;
      if (type === 'image/webp') webp = true;
      if (!best || b.size < best.blob.size) best = { blob: b, w, h };
      if (b.size <= (webp ? limit : 150 * 1024)) return { blob: b, w, h, still: file.type === 'image/gif' };
    }
  }
  if (!best) throw new Error('그림을 줄이지 못했어요');
  return { ...best, still: file.type === 'image/gif' };
}

// 메신저 파일 보관 기간(날): 관리자가 팀 설정에서 고름. 글과 이모티콘은 안 지우고 사진·파일만 (11/29 하진: "시간지나면 만료되게해서 서버내의 용량을 잘 지켜야")
export const KEEP = [7, 14, 30, 90];
export async function keepDays() { const db = await import('./db.js'); const t = await db.get('team-main'); const n = +((t && t.chatKeep) || 0); return KEEP.includes(n) ? n : 30; }
export async function setKeepDays(n) { const db = await import('./db.js'); if (!KEEP.includes(n)) return; const t = await db.get('team-main'); if (!t) throw new Error('팀에 로그인한 뒤에 바꿀 수 있어요'); await db.patch('team-main', { chatKeep: n }); }
export const expiry = (createdAt, days) => new Date((Date.parse(createdAt || '') || Date.now()) + days * 86400000);
export const expired = (createdAt, days) => expiry(createdAt, days).getTime() <= Date.now();
export const untilText = (createdAt, days) => { const d = expiry(createdAt, days); return `${d.getMonth() + 1}/${d.getDate()}까지`; };
// 기간이 지난 파일을 서버에서 치움. 기기마다 하루에 한 번만 (force면 바로)
export async function sweep(force = false) {
  try {
    const db = await import('./db.js'); const day = new Date().toISOString().slice(0, 10);
    if (!force && (await db.kvGet('chat:swept', '')) === day) return 0;
    const sync = await import('./sync.js'); const my = await sync.me(); if (!my) return 0;
    const others = (await db.kvGet('sync:roster', [])).filter(r => r.id && r.id !== my.id).map(r => r.id);
    if (my.kind !== 'guest') others.push('room-team');   /* 팀 전체 방의 파일도 같이 치움 */
    const n = await sync.chatSweep(await keepDays(), others); await db.kvSetRaw('chat:swept', day);
    if (n) { try { const c = await caches.open(CACHE); for (const k of await c.keys()) await c.delete(k); } catch { } }   /* 기기에 넣어 둔 것도 비움 (남은 것은 볼 때 다시 받음) */
    return n;
  } catch { return 0; }
}

// 메신저 파일을 화면에 쓸 주소로. 한 번 받은 것은 기기에 넣어 두고 다음에는 거기서 꺼냄
export async function chatBlob(path) {
  const key = '/__files/' + path;
  try { const c = await caches.open(CACHE); const hit = await c.match(key); if (hit) return await hit.blob(); } catch { }
  const blob = await (await import('./sync.js')).chatGet(path);
  try { const c = await caches.open(CACHE); await c.put(key, new Response(blob, { headers: { 'content-type': blob.type || 'application/octet-stream' } })); const ks = await c.keys(); if (ks.length > 400) for (const k of ks.slice(0, 80)) await c.delete(k); } catch { }
  return blob;
}
export async function chatUrl(path) { if (URLS.has(path)) return URLS.get(path); const u = URL.createObjectURL(await chatBlob(path)); URLS.set(path, u); return u; }
export const knownUrl = path => URLS.get(path) || '';
export function remember(path, blob) { if (!URLS.has(path)) URLS.set(path, URL.createObjectURL(blob)); caches.open(CACHE).then(c => c.put('/__files/' + path, new Response(blob, { headers: { 'content-type': blob.type || 'application/octet-stream' } }))).catch(() => { }); }

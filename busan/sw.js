// 부산 여행 앱: 오프라인에서도 열리게. 파일을 바꾸면 VERSION을 올릴 것
const VERSION = '1.0.0';
const CACHE = 'busan-' + VERSION;
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'img/bg_cover.webp','img/bg_night.webp','img/board.webp','img/car.webp','img/cloud2.webp','img/cloud3.webp','img/d1.webp','img/d2.webp','img/d3.webp','img/d3b.webp','img/date.webp','img/duo.webp','img/f_cry.webp','img/f_sleep.webp','img/f_smile.webp','img/f_wow.webp','img/i_bed.webp','img/i_grill.webp','img/i_lighthouse.webp','img/i_makgeolli.webp','img/i_shop.webp','img/i_soup.webp','img/i_sun.webp','img/k_bread.webp','img/k_calendar.webp','img/k_cheers.webp','img/k_drive.webp','img/k_eat.webp','img/k_pack.webp','img/k_sing.webp','img/k_stamp.webp','img/k_sunrise.webp','img/k_taxi.webp','img/s_cable.webp','img/s_cake.webp','img/s_coffee.webp','img/s_fish.webp','img/s_minicar.webp','img/stamp_empty.webp','img/stamp_on.webp','img/title.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('busan-') && k !== CACHE) await caches.delete(k); await self.clients.claim(); })()); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.href.startsWith(self.registration.scope)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      if (e.request.mode === 'navigate') { try { const r = await fetch(e.request, { cache: 'no-cache' }); if (r.ok) c.put('index.html', r.clone()); return r; } catch { return (await c.match('index.html')) || Response.error(); } }
      const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit;
      try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; } catch { return Response.error(); }
    })());
  } else if (/fonts\.(googleapis|gstatic)\.com/.test(url.host)) {
    e.respondWith((async () => { const c = await caches.open('busan-fonts'); const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; })());
  }
});

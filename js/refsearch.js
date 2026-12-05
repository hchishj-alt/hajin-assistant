// 레퍼런스 한 번에 찾기 (12/06 하진 "앱 안에서 바로 레퍼런스 검색이나 서핑"): 키 없이 브라우저에서 바로 부르는 무료 공개 API.
// Openverse(CC 이미지, 작가·라이선스 표시), 시카고 미술관(Art Institute of Chicago, 퍼블릭 도메인 IIIF 이미지), 메트로폴리탄 미술관(Open Access).
// 핀터레스트·비핸스·인스타 등은 다른 앱 안에 자기 화면을 띄우지 못하게 막아 둬서, 같은 검색어로 새 창을 여는 바로가기만 둠(JUMPS).
// 돌려주는 모양: { items: [{ id, src, kind:'image', thumb, full, page, alt, by, byUrl, license, w, h }], more }

const J = async (url, ms = 12000) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
};
const N = 20;

async function openverse(q, page) {
  const j = await J(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${N}&page=${page}&mature=false`);
  const items = (j.results || []).filter(x => x.url).map(x => ({
    id: 'ov' + x.id, src: 'openverse', kind: 'image', thumb: x.thumbnail || x.url, full: x.url, page: x.foreign_landing_url || x.url,
    alt: x.title || '', by: x.creator || '작가 미상', byUrl: x.creator_url || x.foreign_landing_url || '', license: [String(x.license || '').toUpperCase(), x.license_version].filter(Boolean).join(' '), w: x.width, h: x.height,
  }));
  return { items, more: page < (j.page_count || 0) };
}

async function aic(q, page) {
  const j = await J(`https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(q)}&page=${page}&limit=${N}&fields=id,title,image_id,artist_title,is_public_domain,thumbnail&query[term][is_public_domain]=true`);
  const base = (j.config && j.config.iiif_url) || 'https://www.artic.edu/iiif/2';
  const items = (j.data || []).filter(x => x.image_id).map(x => ({
    id: 'aic' + x.id, src: 'aic', kind: 'image', thumb: `${base}/${x.image_id}/full/400,/0/default.jpg`, full: `${base}/${x.image_id}/full/843,/0/default.jpg`, page: `https://www.artic.edu/artworks/${x.id}`,
    alt: x.title || '', by: x.artist_title || '작가 미상', byUrl: `https://www.artic.edu/artworks/${x.id}`, license: '퍼블릭 도메인', w: x.thumbnail && x.thumbnail.width, h: x.thumbnail && x.thumbnail.height,
  }));
  return { items, more: page < ((j.pagination && j.pagination.total_pages) || 0) };
}

/* 메트로폴리탄: 검색은 번호만 주고, 그림은 하나씩 다시 물어야 함 → 한 번에 12개씩 */
const metIds = new Map();
async function met(q, page) {
  if (!metIds.has(q)) { const j = await J(`https://collectionapi.metmuseum.org/public/collection/v1/search?hasImages=true&isPublicDomain=true&q=${encodeURIComponent(q)}`); metIds.set(q, j.objectIDs || []); }
  const ids = metIds.get(q), M = 12, part = ids.slice((page - 1) * M, page * M);
  const objs = await Promise.all(part.map(id => J(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`, 10000).catch(() => null)));
  const items = objs.filter(o => o && o.primaryImageSmall).map(o => ({
    id: 'met' + o.objectID, src: 'met', kind: 'image', thumb: o.primaryImageSmall, full: o.primaryImage || o.primaryImageSmall, page: o.objectURL || `https://www.metmuseum.org/art/collection/search/${o.objectID}`,
    alt: o.title || '', by: o.artistDisplayName || '작가 미상', byUrl: o.objectURL || '', license: o.isPublicDomain ? '퍼블릭 도메인' : '',
  }));
  return { items, more: page * M < ids.length };
}

export const FREE = [['openverse', '무료 이미지'], ['aic', '시카고 미술관'], ['met', '메트 미술관']];
export const NAME = { openverse: 'Openverse', aic: '시카고 미술관', met: '메트로폴리탄 미술관', unsplash: 'Unsplash', pexels: 'Pexels' };
export const NOTE = {
  openverse: 'Openverse: 여러 사이트의 CC 이미지예요. 쓰기 전에 라이선스를 확인하고, 작가 이름과 원본 링크를 같이 남겨요.',
  aic: '시카고 미술관: 퍼블릭 도메인 작품만 보여요. 작가 이름과 원본 링크를 같이 남겨요.',
  met: '메트로폴리탄 미술관: 퍼블릭 도메인 작품만 보여요. 작가 이름과 원본 링크를 같이 남겨요.',
};
export function search(src, q, page = 1) { return ({ openverse, aic, met })[src](q, page); }

/* 앱 안에 못 띄우는 사이트: 같은 검색어로 새 창 (폰에서는 설치된 앱으로 열리기도 함) */
export const JUMPS = [
  ['Pinterest', q => 'https://www.pinterest.com/search/pins/?q=' + encodeURIComponent(q)],
  ['Behance', q => 'https://www.behance.net/search/projects?search=' + encodeURIComponent(q)],
  ['Dribbble', q => 'https://dribbble.com/search/' + encodeURIComponent(q)],
  ['Instagram', q => 'https://www.instagram.com/explore/tags/' + encodeURIComponent(q.replace(/[\s#]+/g, '')) + '/'],
  ['Google 이미지', q => 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(q)],
  ['YouTube', q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q)],
];

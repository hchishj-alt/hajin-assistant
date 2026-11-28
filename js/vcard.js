// 연락처 카드(.vcf) 읽고 쓰기: 아이폰·안드로이드·구글에서 내보낸 파일을 읽고, 앱의 연락처를 폰 연락처에 넣을 수 있는 카드로 만듦.
// 화면 없이 돌아가는 순수 함수만 둠(자가 점검에서 그대로 부름).

// 전화번호를 비교용 숫자로: +82 10… → 010…
export const digits = p => { let d = String(p || '').replace(/[^\d+]/g, ''); if (d.startsWith('+82')) d = '0' + d.slice(3); return d.replace(/\D/g, ''); };
// 보기 좋은 꼴: 010-1234-5678, 02-123-4567. 모르는 꼴은 그대로
export function pretty(p) {
  const raw = String(p || '').trim(), d = digits(raw);
  if (/^01\d{8,9}$/.test(d)) return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (/^02\d{7,8}$/.test(d)) return `02-${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
  if (/^0[3-6]\d{8,9}$/.test(d)) return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
  return raw;
}
const unesc = s => String(s || '').replace(/\\n/gi, '\n').replace(/\\([,;:\\])/g, '$1');
const esc = s => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
function qp(s) {
  const bytes = []; const t = String(s || '').replace(/=\r?\n/g, '');
  for (let i = 0; i < t.length; i++) { if (t[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(t.slice(i + 1, i + 3))) { bytes.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; } else bytes.push(...new TextEncoder().encode(t[i])); }
  try { return new TextDecoder('utf-8').decode(new Uint8Array(bytes)); } catch { return t; }
}
const isHangul = s => /^[가-힣\s]+$/.test(s);
/* ";"로 나누되 "\;"는 글자로 둠 (옛 사파리에는 뒤돌아보기 정규식이 없어서 손으로 나눔) */
function semi(s) { const out = ['']; s = String(s || ''); for (let i = 0; i < s.length; i++) { if (s[i] === '\\' && i + 1 < s.length) { out[out.length - 1] += s[i] + s[i + 1]; i++; } else if (s[i] === ';') out.push(''); else out[out.length - 1] += s[i]; } return out; }

// 파일 글 → [{ name, phone, phones, email, org, role, birthday, memo }]
export function parse(text) {
  /* 옛 안드로이드(2.1)는 줄 끝 "="로 잇고, 그 밖은 다음 줄 첫 칸이 빈칸이면 이어짐 */
  const src = String(text || '').replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '');
  const out = [];
  for (const block of src.split(/BEGIN:VCARD/i).slice(1)) {
    const body = block.split(/END:VCARD/i)[0]; const lines = []; let hold = '';
    for (const ln of body.split(/\r?\n/)) { if (hold) { hold += ln; if (!/=$/.test(ln)) { lines.push(hold); hold = ''; } else hold = hold.slice(0, -1); continue; }
      if (/ENCODING=QUOTED-PRINTABLE/i.test(ln.split(':')[0] || '') && /=$/.test(ln)) { hold = ln.slice(0, -1); continue; } if (ln.trim()) lines.push(ln); }
    if (hold) lines.push(hold);
    const props = lines.map(ln => { const m = ln.match(/^(?:[A-Za-z0-9-]+\.)?([A-Za-z-]+)((?:;[^:]*)?):(.*)$/); if (!m) return null; const par = m[2] || ''; const val = /QUOTED-PRINTABLE/i.test(par) ? qp(m[3]) : m[3]; return { k: m[1].toUpperCase(), par: par.toUpperCase(), v: val.trim() }; }).filter(Boolean);
    const all = k => props.filter(p => p.k === k), one = k => (all(k)[0] || {}).v || '';
    let name = unesc(one('FN')).trim();
    if (!name) { const n = semi(one('N')).map(x => unesc(x).trim()); const fam = n[0] || '', giv = [n[1], n[2]].filter(Boolean).join(' '); name = isHangul(fam + giv) ? (fam + giv).replace(/\s+/g, '') : [giv, fam].filter(Boolean).join(' '); }
    const org = semi(one('ORG')).map(x => unesc(x).trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (!name) name = org;
    if (!name) continue;
    const tels = all('TEL').map(p => ({ v: p.v.replace(/^tel:/i, '').trim(), cell: /CELL|MOBILE|IPHONE/.test(p.par), pref: /PREF/.test(p.par) })).filter(t => digits(t.v).length >= 7);
    tels.sort((a, b) => (b.cell - a.cell) || (b.pref - a.pref));
    const phones = [...new Set(tels.map(t => pretty(t.v)))];
    const mails = all('EMAIL').map(p => p.v.trim()).filter(v => /@/.test(v));
    const b = one('BDAY').replace(/[^\d-]/g, ''); const bm = b.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
    out.push({ name: name.slice(0, 60), phone: phones[0] || '', phones, email: mails[0] || '', org: org.slice(0, 60), role: unesc(one('TITLE')).trim().slice(0, 60), birthday: bm && +bm[1] > 1900 ? `${bm[1]}-${bm[2]}-${bm[3]}` : '', memo: unesc(one('NOTE')).trim().slice(0, 600) });
  }
  return out;
}

// 연락처 → 카드 글. 아이폰·안드로이드 연락처 앱이 그대로 읽음
export function build(list) {
  return (Array.isArray(list) ? list : [list]).filter(c => c && c.name).map(c => ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(c.name)};;;;`, `FN:${esc(c.name)}`,
    c.org && `ORG:${esc(c.org)}`, c.role && `TITLE:${esc(c.role)}`, c.phone && `TEL;TYPE=CELL:${String(c.phone).replace(/[^\d+\-() ]/g, '')}`, c.email && `EMAIL;TYPE=INTERNET:${String(c.email).trim()}`,
    c.birthday && /^\d{4}-\d{2}-\d{2}$/.test(c.birthday) && `BDAY:${c.birthday}`, c.sns && /^https?:/.test(c.sns) && `URL:${c.sns}`, c.memo && `NOTE:${esc(c.memo)}`, 'END:VCARD'].filter(Boolean).join('\r\n')).join('\r\n') + '\r\n';
}

// 가져올 카드와 이미 있는 연락처를 견줌: 새로 넣을 것, 빈 칸만 채워 합칠 것, 그대로 둘 것
// 같은 사람으로 보는 때: 전화번호가 같음, 또는 이름이 같고 한쪽에 전화번호가 없음
export function plan(cards, existing) {
  const add = [], merge = [], seen = []; let same = 0;
  const pool = existing.map(c => ({ c, d: digits(c.phone) }));
  for (const card of cards) {
    const ds = (card.phones && card.phones.length ? card.phones : [card.phone]).map(digits).filter(d => d.length >= 7);
    if (seen.some(s => s.name === card.name && (s.ds.some(d => ds.includes(d)) || (!s.ds.length && !ds.length)))) { same++; continue; }
    seen.push({ name: card.name, ds });
    const hit = pool.find(p => p.d && ds.includes(p.d)) || pool.find(p => p.c.name === card.name && (!p.d || !ds.length));
    if (!hit) { add.push(card); continue; }
    const patch = {}; for (const k of ['phone', 'email', 'org', 'role', 'birthday', 'memo']) if (!hit.c[k] && card[k]) patch[k] = card[k];
    if (Object.keys(patch).length) merge.push({ id: hit.c.id, name: hit.c.name, patch }); else same++;
  }
  return { add, merge, same };
}

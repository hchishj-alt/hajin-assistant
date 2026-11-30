// 공유 드라이브의 공유 범위 (v1.73.0). 폴더와 파일마다 누가 보는지.
// 값: vis = { k: 'team' | 'project' | 'members' | 'me', p: 프로젝트 이름(project일 때), m: [멤버 id](members일 때) }
// own: 직접 고른 것이면 true. false(또는 없음)면 폴더를 따라감. 서버(setup.sql 24번)는 적힌 vis만 보고 상속을 계산하지 않으므로,
//      폴더 범위를 바꾸면 따라가는 것의 vis를 같이 바꿔 적어 둠. 화면 없이 도는 순수 함수만 둠.
export const KINDS = [['team', '팀 전체'], ['project', '프로젝트 멤버만'], ['members', '특정 멤버만'], ['me', '나만 보기']];
export const TEAM = { k: 'team' };

// 기록의 범위 (예전 기록에 없으면 팀 전체)
export function visOf(rec) { const v = rec && rec.vis; return v && KINDS.some(([k]) => k === v.k) ? v : TEAM; }

// 고른 값을 저장할 모양으로 다듬음: 프로젝트는 이름이, 특정 멤버는 한 명 이상이 있어야 함
export function cleanVis(v) {
  const k = KINDS.some(([x]) => x === (v && v.k)) ? v.k : 'team';
  if (k === 'project') return { k, p: String((v && v.p) || '') };
  if (k === 'members') return { k, m: [...new Set([].concat((v && v.m) || []).filter(Boolean))] };
  return { k };
}
export function sameVis(a, b) {
  const x = visOf({ vis: a }), y = visOf({ vis: b });
  if (x.k !== y.k) return false;
  if (x.k === 'project') return (x.p || '') === (y.p || '');
  if (x.k === 'members') { const s = new Set(x.m || []), t = new Set(y.m || []); return s.size === t.size && [...s].every(id => t.has(id)); }
  return true;
}

// 사람이 읽는 이름: "팀 전체", "이터니아 멤버만", "최민서만", "최민서 외 2명", "나만 보기"
export function label(vis, roster = []) {
  const v = visOf({ vis });
  if (v.k === 'project') return `${v.p || '프로젝트'} 멤버만`;
  if (v.k === 'members') {
    const names = (v.m || []).map(id => (roster.find(r => r.id === id) || {}).name).filter(Boolean);
    if (!names.length) return '고른 멤버만';
    return names.length === 1 ? `${names[0]}만` : `${names[0]} 외 ${names.length - 1}명`;
  }
  if (v.k === 'me') return '나만 보기';
  return '팀 전체';
}
// 목록 줄에 붙이는 짧은 표시: "팀", 프로젝트 이름, "특정 2명", "나만"
export function badge(vis) {
  const v = visOf({ vis });
  if (v.k === 'project') return v.p || '프로젝트';
  if (v.k === 'members') return `특정 ${(v.m || []).length || 0}명`;
  if (v.k === 'me') return '나만';
  return '팀';
}
export function scopeNote(k) {
  if (k === 'project') return '그 프로젝트 멤버와 올린 사람만 봐요.';
  if (k === 'members') return '고른 멤버와 올린 사람만 봐요.';
  if (k === 'me') return '올린 사람만 봐요. 관리자는 볼 수 있어요.';
  return '팀 모두가 봐요.';
}

// 폴더 범위를 바꿀 때 안의 것 중 따라가는 것(own이 아닌 것)을 찾음. 따로 지정한 폴더 밑은 그 폴더 것을 따르므로 건너뜀.
// 돌려주는 것: [{ col: 'dfolders' | 'dfiles', id }] 
export function followers(folderId, folders = [], files = []) {
  const out = [];
  const walk = id => {
    for (const f of files) if ((f.parent || '') === id && !f.own) out.push({ col: 'dfiles', id: f.id });
    for (const d of folders) if ((d.parent || '') === id && !d.own) { out.push({ col: 'dfolders', id: d.id }); walk(d.id); }
  };
  walk(folderId);
  return out;
}

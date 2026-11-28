// 프로젝트 만들기·고치기. 크든 작든 누구나 만들고, 기간은 정해도 되고 안 정해도 됨.
// 멤버를 고르면 그 멤버끼리만 이 프로젝트와 안의 것(일정·할 일·문서·파일 …)을 같이 봄. 안 고르면 팀 전체. 관리자는 항상 봄 (서버 규칙: setup.sql 20번)
import * as db from './db.js';
import { h, modal, form, toast, clear, ic, colorFor, confirmBox } from './ui.js';
import * as store from './store.js';

export const memberIds = p => (Array.isArray(p && p.members) ? p.members.filter(Boolean) : []);
const md = s => (s ? `${+s.slice(5, 7)}/${+s.slice(8, 10)}` : '');
// 기간을 짧게: "11/29~12/20", "11/29부터", "12/20까지". 없으면 ''
export const periodText = p => (p && p.start && p.end ? `${md(p.start)}~${md(p.end)}` : p && p.start ? `${md(p.start)}부터` : p && p.end ? `${md(p.end)}까지` : '');
// 누가 보는지 짧게. 팀 전체면 ''. 명단에 없는 사람(나간 멤버)은 빼고 셈
export function whoText(p, roster = []) {
  const ids = memberIds(p); if (!ids.length) return '';
  const names = ids.map(id => (roster.find(r => r.id === id) || {}).name).filter(Boolean);
  if (!names.length) return '고른 멤버만';
  return names.length === 1 ? `${names[0]}만` : names.length <= 3 ? names.join(' · ') : `${names.slice(0, 2).join(' · ')} 외 ${names.length - 2}명`;
}
// 문장에 넣는 꼴: "나만", "최민서 님만", "최민서, 안서연 님만"
export function whoSay(members, roster = [], meId = '') {
  const ids = memberIds({ members }); if (ids.length === 1 && ids[0] === meId) return '나만';
  const names = ids.map(id => (roster.find(r => r.id === id) || {}).name).filter(Boolean); return names.length ? `${names.join(', ')} 님만` : '고른 멤버만';
}
// 말로 멤버를 정할 때도 같이 씀: 고른 사람 id 목록을 규칙에 맞게 다듬음 (관리자가 아니면 나는 꼭 들어감, 명단에 없는 id는 뺌)
export function tidyMembers(ids, { roster = [], meId = '', admin = false } = {}) {
  const ok = new Set(roster.filter(r => r.kind !== 'guest').map(r => r.id)); let out = [...new Set((ids || []).filter(id => ok.has(id)))];
  if (out.length && !admin && meId && !out.includes(meId)) out.unshift(meId);
  if (out.length && out.length === ok.size) out = [];   /* 전부 골랐으면 팀 전체와 같음 (나중에 들어오는 멤버도 보게) */
  return out;
}

export async function editProject(p = {}, { onDone } = {}) {
  const roster = (await db.kvGet('sync:roster', [])).filter(r => r && r.id && r.kind !== 'guest'), guests = (await db.kvGet('sync:roster', [])).filter(r => r && r.kind === 'guest' && p.name && (r.projects || []).includes(p.name));
  const meM = await db.kvGet('me:member', null), A = await import('./admin.js'), me = await A.who();
  const hasTeam = !!(await db.get('team-main')), pick = hasTeam && !!meM && roster.length > 1 && !me.guest;
  let picked = new Set(memberIds(p).filter(id => roster.some(r => r.id === id))), only = picked.size > 0;
  const box = h('div.pm'), fix = id => !me.admin && meM && id === meM.id;
  function paint() {
    clear(box);
    box.append(h('div.pm-h', '같이 보는 사람'),
      h('div.seg.seg-f', { role: 'group', 'aria-label': '같이 보는 사람' },
        h('button' + (only ? '' : '.on'), { type: 'button', 'aria-pressed': only ? 'false' : 'true', onclick: () => { only = false; paint(); } }, '팀 전체'),
        h('button' + (only ? '.on' : ''), { type: 'button', 'aria-pressed': only ? 'true' : 'false', onclick: () => { only = true; if (!picked.size && meM) picked.add(meM.id); paint(); } }, '멤버 고르기')));
    if (only) box.append(h('div.pm-list', roster.map(r => { const on = picked.has(r.id) || fix(r.id);
      return h('button.pm-m' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': on ? 'true' : 'false', disabled: fix(r.id), onclick: () => { picked.has(r.id) ? picked.delete(r.id) : picked.add(r.id); paint(); } },
        h('span.pm-dot', { style: { background: colorFor(r.name) } }), h('span.pm-n', r.name + (meM && r.id === meM.id ? ' (나)' : '')), r.role ? h('small', r.role) : null, on ? ic('check', 14) : null); })));
    box.append(h('p.faint.small.pm-hint', only ? '고른 멤버끼리만 이 프로젝트와 안의 일정·할 일·문서·파일을 같이 봐요. 관리자는 항상 볼 수 있어요.' : '팀 멤버 모두가 같이 봐요.',
      guests.length ? ` 단기 작업자 ${guests.map(g => g.name).join(', ')} 님은 맡은 프로젝트라 같이 봐요.` : ''));
  }
  if (pick) paint();
  modal(p.id ? '프로젝트 고치기' : '새 프로젝트', close => form([
    { k: 'name', label: '이름' }, { k: 'status', label: '상태', type: 'select', options: ['진행', '준비', '보류', '완료'] },
    { k: 'start', label: '시작하는 날 (안 정해도 돼요)', type: 'date' }, { k: 'end', label: '끝나는 날 (안 정해도 돼요)', type: 'date' },
    { k: 'color', label: '색', type: 'color', default: '#2f6fdd', more: true }, { k: 'desc', label: '설명', type: 'textarea', rows: 2, more: true }], p, async v => {
    const nm = String(v.name || '').trim().slice(0, 40); if (!nm) { toast('프로젝트 이름을 적어 주세요'); return; }
    if (v.start && v.end && v.end < v.start) { toast('끝나는 날이 시작하는 날보다 앞이에요'); return; }
    if ((await db.list('projects')).some(x => x.id !== p.id && x.name === nm)) { toast(`“${nm}” 프로젝트는 이미 있어요`); return; }
    if (nm !== p.name && hasTeam && !(await (await import('./sync.js')).projectNameFree(nm))) { toast(`“${nm}”은 다른 프로젝트가 쓰고 있는 이름이에요. 다른 이름으로 지어 주세요.`); return; }
    const members = pick ? (only ? tidyMembers([...picked], { roster, meId: meM.id, admin: me.admin }) : []) : memberIds(p);
    const was = memberIds(p), narrowed = !!p.id && members.length > 0 && (!was.length || was.some(id => !members.includes(id)));
    if (narrowed && !(await confirmBox(`이제 ${whoSay(members, roster, meM.id)} 볼 수 있어요. 빠진 멤버 기기에서는 이 프로젝트와 안의 것이 사라져요. 바꿀까요?`, '바꾸기'))) return;
    const patch = { ...v, name: nm, members, ...(hasTeam ? { team: 'team-main' } : {}) }; let msg = p.id ? '프로젝트를 고쳤어요' : '프로젝트를 만들었어요', r = null;
    try {
      if (p.id && p.name && p.name !== nm) { r = await store.renameProject(p.id, nm); await db.put('projects', { ...(await db.get(p.id)), ...patch });
        const g = r.guests || [], todo = Array.isArray(g) ? [] : (g.todo || []); msg = todo.length ? `이름을 바꿨어요. 단기 작업자 ${todo.join(', ')} 님에게 맡긴 프로젝트는 관리자 › 멤버에서 다시 골라 주세요.` : r.n ? `이름을 바꾸고, 묶여 있던 ${r.n}개도 옮겼어요` : '이름을 바꿨어요'; }
      else await db.put('projects', { ...(p.id ? await db.get(p.id) : { status: '진행' }), ...patch });
    } catch (e) { toast(e.message || '저장하지 못했어요'); return; }
    if (!r && members.length && JSON.stringify(members) !== JSON.stringify(was)) msg = `${whoSay(members, roster, meM.id)} 보는 프로젝트예요`;
    close(); toast(msg); if (onDone) onDone({ name: nm, old: r ? r.old : p.name || '' });
  }, { extra: pick ? box : null }));
}

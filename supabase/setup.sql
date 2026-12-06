-- 소머스튜디오 동기화 설정
-- Supabase 대시보드 → SQL Editor → New query → 이 파일 전체를 붙여넣고 Run.
-- 여러 번 실행해도 안전해요.

-- 1) 내 기록 (나만 보임)
create table if not exists public.items (
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  col text not null,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null,
  server_at timestamptz not null default now(),
  primary key (owner, id)
);
create index if not exists items_owner_server on public.items (owner, server_at);

-- 2) 팀 공간 (참여 코드로 들어온 사람끼리 공유)
create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)),
  created_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.space_members (
  space uuid not null references public.spaces on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null default '',
  joined_at timestamptz not null default now(),
  primary key (space, user_id)
);
create table if not exists public.space_items (
  space uuid not null references public.spaces on delete cascade,
  id text not null,
  col text not null,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null,
  server_at timestamptz not null default now(),
  by uuid default auth.uid(),
  primary key (space, id)
);
create index if not exists space_items_server on public.space_items (space, server_at);

-- 서버 시각은 항상 서버가 찍음 (동기화 기준점)
create or replace function public.touch_server_at() returns trigger language plpgsql as $$
begin new.server_at := clock_timestamp(); return new; end $$;
drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items for each row execute function public.touch_server_at();
drop trigger if exists space_items_touch on public.space_items;
create trigger space_items_touch before insert or update on public.space_items for each row execute function public.touch_server_at();

create or replace function public.is_member(s uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.space_members where space = s and user_id = auth.uid())
$$;

-- 3) 접근 규칙
alter table public.items enable row level security;
alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.space_items enable row level security;

drop policy if exists items_own on public.items;
create policy items_own on public.items for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

drop policy if exists spaces_read on public.spaces;
create policy spaces_read on public.spaces for select to authenticated using (public.is_member(id));

drop policy if exists members_read on public.space_members;
create policy members_read on public.space_members for select to authenticated using (public.is_member(space));
drop policy if exists members_self_update on public.space_members;   -- (v1.36.0) 이름을 스스로 고치는 길을 없앰
drop policy if exists members_leave on public.space_members;
create policy members_leave on public.space_members for delete to authenticated using (user_id = auth.uid());

drop policy if exists sitems_rw on public.space_items;
create policy sitems_rw on public.space_items for all to authenticated
  using (public.is_member(space)) with check (public.is_member(space));

-- 4) 팀 공간 만들기 / 코드로 참여
create or replace function public.create_space(p_name text, p_my_name text)
returns public.spaces language plpgsql security definer set search_path = public as $$
declare s public.spaces;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  insert into public.spaces (name) values (p_name) returning * into s;
  insert into public.space_members (space, user_id, name) values (s.id, auth.uid(), coalesce((select name from public.members where user_id = auth.uid()), p_my_name, ''));
  return s;
end $$;

create or replace function public.join_space(p_code text, p_my_name text)
returns public.spaces language plpgsql security definer set search_path = public as $$
declare s public.spaces;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select * into s from public.spaces where code = upper(trim(p_code)) and not coalesce(is_main, false);
  if s.id is null then raise exception '참여 코드가 맞지 않아요'; end if;
  insert into public.space_members (space, user_id, name) values (s.id, auth.uid(), coalesce((select name from public.members where user_id = auth.uid()), p_my_name, ''))
    on conflict (space, user_id) do update set name = excluded.name;
  return s;
end $$;

grant execute on function public.create_space(text, text) to authenticated;
grant execute on function public.join_space(text, text) to authenticated;
grant execute on function public.is_member(uuid) to authenticated;

-- 5) 실시간 알림 (다른 기기·팀원이 바꾸면 바로 반영)
do $$ begin
  begin alter publication supabase_realtime add table public.items; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.space_items; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.space_members; exception when duplicate_object then null; end;
end $$;

-- ─────────────────────────────────────────────
-- 6) 멤버 코드 로그인 (관리자가 멤버를 등록하고 5자리 코드를 발급)
--    로그인 계정은 코드에서 자동으로 만들어짐 (이메일 확인 끄기 필요)
create extension if not exists pgcrypto with schema extensions;
alter table public.spaces add column if not exists is_main boolean not null default false;
alter table public.spaces alter column created_by drop not null;

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,5}$'),
  name text not null,
  role text not null default '',
  gmail text not null default '',
  is_admin boolean not null default false,
  active boolean not null default true,
  user_id uuid unique references auth.users on delete set null,
  created_at timestamptz not null default now()
);
alter table public.members enable row level security; -- 직접 읽기 금지, 아래 함수로만

create or replace function public.is_admin() returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.members where user_id = auth.uid() and is_admin and active)
$$;

-- 로그인 전: 코드가 맞는지 (이름과 로그인 id만 돌려줌)
create or replace function public.check_code(p_code text) returns json
language sql security definer set search_path = public stable as $$
  select json_build_object('id', id, 'name', name) from public.members where code = upper(trim(p_code)) and active
$$;

-- 로그인 직후: 이 계정을 멤버에 연결하고 기본 팀 공간에 넣음
create or replace function public.claim_member(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare m public.members; s record;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select * into m from public.members where code = upper(trim(p_code)) and active;
  if m.id is null then raise exception '멤버 코드가 맞지 않아요'; end if;
  if m.user_id is not null and m.user_id <> auth.uid() then raise exception '이미 다른 계정에 연결된 코드예요'; end if;
  update public.members set user_id = auth.uid() where id = m.id;
  for s in select id from public.spaces where is_main loop
    insert into public.space_members (space, user_id, name) values (s.id, auth.uid(), m.name)
      on conflict (space, user_id) do update set name = excluded.name;
  end loop;
  return json_build_object('id', m.id, 'name', m.name, 'role', m.role, 'is_admin', m.is_admin, 'gmail', m.gmail);
end $$;

-- 멤버 목록: 관리자에게만 코드가 보임
-- 멤버가 직접 정하는 색·사진 (15번 참고). list_members가 읽으므로 칸은 여기서 먼저 만듦
alter table public.members add column if not exists color text not null default '';
alter table public.members add column if not exists avatar text not null default '';
create or replace function public.list_members() returns setof json
language sql security definer set search_path = public stable as $$
  select json_build_object('id', id, 'name', name, 'role', role, 'gmail', gmail, 'is_admin', is_admin, 'active', active,
    'joined', user_id is not null, 'user_id', user_id, 'code', case when public.is_admin() then code else null end,
    'color', color, 'avatar', avatar)
  from public.members
  where exists (select 1 from public.members me where me.user_id = auth.uid() and me.active)
  order by is_admin desc, created_at
$$;

-- 관리자: 멤버 추가·수정·코드 바꾸기·비활성
create or replace function public.admin_save_member(p_id uuid, p_code text, p_name text, p_role text, p_gmail text, p_is_admin boolean, p_active boolean)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare m public.members; c text := upper(trim(p_code));
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있어요'; end if;
  if p_id is null then
    insert into public.members (code, name, role, gmail, is_admin, active) values (c, p_name, coalesce(p_role,''), coalesce(p_gmail,''), coalesce(p_is_admin,false), coalesce(p_active,true)) returning * into m;
  else
    update public.members set code = c, name = p_name, role = coalesce(p_role,''), gmail = coalesce(p_gmail,''), is_admin = coalesce(p_is_admin,false), active = coalesce(p_active,true)
      where id = p_id returning * into m;
    -- 코드가 바뀌면 로그인 비밀번호도 같이 바꿈
    if m.user_id is not null then
      update auth.users set encrypted_password = extensions.crypt('hj-' || m.code || '-' || substr(m.id::text, 1, 8), extensions.gen_salt('bf')) where id = m.user_id;
      update public.space_members set name = m.name where user_id = m.user_id;
    end if;
    if not m.active and m.user_id is not null then delete from public.space_members where user_id = m.user_id; end if;
  end if;
  return json_build_object('id', m.id, 'code', m.code, 'name', m.name);
end $$;

create or replace function public.is_active() returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.members where user_id = auth.uid() and active)
$$;
grant execute on function public.is_active() to authenticated;
-- 등록된 멤버만 저장소를 씀
drop policy if exists items_own on public.items;
create policy items_own on public.items for all to authenticated
  using (owner = auth.uid() and public.is_active()) with check (owner = auth.uid() and public.is_active());

grant execute on function public.check_code(text) to anon, authenticated;
grant execute on function public.claim_member(text) to authenticated;
grant execute on function public.list_members() to authenticated;
grant execute on function public.admin_save_member(uuid, text, text, text, text, boolean, boolean) to authenticated;
grant execute on function public.is_admin() to authenticated;

-- 기본 팀 공간 하나 (멤버는 로그인하면 자동 참여)
insert into public.spaces (name, is_main)
  select '우리 팀', true where not exists (select 1 from public.spaces where is_main);
insert into public.space_items (space, id, col, data, updated_at)
  select s.id, 'team-main', 'teams', json_build_object('id', 'team-main', 'col', 'teams', 'name', s.name, 'color', '#4b5bff', 'members', json_build_array(), 'main', true, 'createdAt', now(), 'updatedAt', now())::jsonb, now()
  from public.spaces s where s.is_main and not exists (select 1 from public.space_items where id = 'team-main');

-- ─────────────────────────────────────────────
-- 7) 레퍼런스 이미지 저장 (무료 1GB, 이미지는 앱이 webp로 줄여서 올림 → 수천 장)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('refs', 'refs', true, 3145728, array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
  on conflict (id) do nothing;
drop policy if exists refs_upload on storage.objects;
create policy refs_upload on storage.objects for insert to authenticated with check (bucket_id = 'refs' and public.is_active());
drop policy if exists refs_delete on storage.objects;
create policy refs_delete on storage.objects for delete to authenticated using (bucket_id = 'refs' and owner = auth.uid());


-- ─────────────────────────────────────────────
-- 8) 개인 메신저 (두 사람만 보는 메시지. 비서를 통해 주고받음)
create table if not exists public.dms (
  id uuid primary key default gen_random_uuid(),
  from_member uuid not null references public.members(id) on delete cascade,
  to_member uuid not null references public.members(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  meta jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists dms_to_idx on public.dms (to_member, created_at);
create index if not exists dms_from_idx on public.dms (from_member, created_at);
alter table public.dms enable row level security;

create or replace function public.my_member() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.members where user_id = auth.uid() and active limit 1
$$;
grant execute on function public.my_member() to authenticated;

drop policy if exists dms_read on public.dms;
create policy dms_read on public.dms for select to authenticated
  using (from_member = public.my_member() or to_member = public.my_member());
drop policy if exists dms_send on public.dms;
create policy dms_send on public.dms for insert to authenticated
  with check (from_member = public.my_member());
drop policy if exists dms_mark on public.dms;
create policy dms_mark on public.dms for update to authenticated
  using (to_member = public.my_member()) with check (to_member = public.my_member());

do $$ begin
  begin alter publication supabase_realtime add table public.dms; exception when duplicate_object then null; end;
end $$;

-- ─────────────────────────────────────────────
-- 9) 구글 캘린더 구독용 일정 파일 (.ics). 본인 폴더에만 올리고 고칠 수 있음
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('cal', 'cal', true, 1048576, array['text/calendar'])
  on conflict (id) do nothing;
drop policy if exists cal_insert on storage.objects;
create policy cal_insert on storage.objects for insert to authenticated with check (bucket_id = 'cal' and public.is_active() and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists cal_update on storage.objects;
create policy cal_update on storage.objects for update to authenticated using (bucket_id = 'cal' and owner = auth.uid()) with check (bucket_id = 'cal' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists cal_select on storage.objects;
create policy cal_select on storage.objects for select to authenticated using (bucket_id = 'cal' and owner = auth.uid());
drop policy if exists cal_delete on storage.objects;
create policy cal_delete on storage.objects for delete to authenticated using (bucket_id = 'cal' and owner = auth.uid());


-- ─────────────────────────────────────────────
-- 10) 보안 보강 (2026-11 점검에서 나온 것. 다시 실행해도 안전)
-- 팀 공간은 활동 중인 멤버만 읽고 씀. 팀·프로젝트·폴더·중요도 색은 관리자만 고침. 완전 삭제는 관리자만(앱은 지움 표시만 함)
drop policy if exists sitems_rw on public.space_items;
drop policy if exists sitems_read on public.space_items;
create policy sitems_read on public.space_items for select to authenticated
  using (public.is_member(space) and public.is_active());
drop policy if exists sitems_ins on public.space_items;
create policy sitems_ins on public.space_items for insert to authenticated
  with check (public.is_member(space) and public.is_active() and col <> '_kv'
    and (col not in ('teams', 'projects', 'reffolders', 'labelsets') or public.is_admin()));
drop policy if exists sitems_upd on public.space_items;
create policy sitems_upd on public.space_items for update to authenticated
  using (public.is_member(space) and public.is_active()
    and (col not in ('teams', 'projects', 'reffolders', 'labelsets') or public.is_admin()))
  with check (public.is_member(space) and public.is_active() and col <> '_kv'
    and (col not in ('teams', 'projects', 'reffolders', 'labelsets') or public.is_admin()));
drop policy if exists sitems_del on public.space_items;
create policy sitems_del on public.space_items for delete to authenticated
  using (public.is_member(space) and public.is_admin());

-- 올린 사람은 서버가 찍고, 수정 기록(audit)은 한 번 올라가면 바뀌지 않음
create or replace function public.space_items_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then new."by" := auth.uid(); return new; end if;
  if old.col = 'audit' then return old; end if;
  new."by" := old."by"; new.col := old.col;   -- by는 이 언어의 예약어라 꼭 따옴표로. 안 그러면 고칠 때마다 'record "old" has no field "by"' 오류가 남 (16번 참고)
  return new;
end $$;
drop trigger if exists space_items_guard on public.space_items;
create trigger space_items_guard before insert or update on public.space_items for each row execute function public.space_items_guard();

-- 팀 공간 만들기·참여도 활동 중인 멤버만
create or replace function public.create_space(p_name text, p_my_name text)
returns public.spaces language plpgsql security definer set search_path = public as $$
declare s public.spaces;
begin
  if auth.uid() is null or not public.is_active() then raise exception '로그인이 필요해요'; end if;
  insert into public.spaces (name) values (p_name) returning * into s;
  insert into public.space_members (space, user_id, name) values (s.id, auth.uid(), coalesce((select name from public.members where user_id = auth.uid()), p_my_name, ''));
  return s;
end $$;
create or replace function public.join_space(p_code text, p_my_name text)
returns public.spaces language plpgsql security definer set search_path = public as $$
declare s public.spaces;
begin
  if auth.uid() is null or not public.is_active() then raise exception '로그인이 필요해요'; end if;
  select * into s from public.spaces where code = upper(trim(p_code)) and not coalesce(is_main, false);
  if s.id is null then raise exception '참여 코드가 맞지 않아요'; end if;
  insert into public.space_members (space, user_id, name) values (s.id, auth.uid(), coalesce((select name from public.members where user_id = auth.uid()), p_my_name, ''))
    on conflict (space, user_id) do update set name = excluded.name;
  return s;
end $$;
-- 내 참여 정보는 직접 고칠 수 없음 (이름은 관리자가 정한 것만)
revoke update on public.space_members from authenticated;
-- (v1.36.0) 이름은 관리자만 정하므로 멤버에게는 고칠 권한을 주지 않음
-- 받은 메시지는 '읽음'만 바꿀 수 있음 (내용은 못 고침)
revoke update on public.dms from authenticated;
grant update (read_at) on public.dms to authenticated;

-- 멤버 코드 맞히기 막기: 같은 곳에서 10분에 10번, 전체로 10분에 80번 넘게 틀리면 잠시 막음
create table if not exists public.code_tries (
  at timestamptz not null default now(),
  ip text not null default '',
  ok boolean not null default false
);
create index if not exists code_tries_at on public.code_tries (at);
alter table public.code_tries enable row level security; -- 직접 읽기·쓰기 금지, 아래 함수로만
create or replace function public.check_code(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare v_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true), '{}')::json ->> 'x-forwarded-for', ',', 1), '');
  r json; n_ip int; n_all int;
begin
  delete from public.code_tries where at < now() - interval '1 day';
  select count(*) filter (where ip = v_ip), count(*) into n_ip, n_all from public.code_tries where at > now() - interval '10 minutes' and not ok;
  if n_ip >= 10 or n_all >= 80 then raise exception '코드를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요'; end if;
  select json_build_object('id', id, 'name', name) into r from public.members where code = upper(trim(p_code)) and active;
  insert into public.code_tries (ip, ok) values (v_ip, r is not null);
  if r is null then perform pg_sleep(0.4); end if;
  return r;
end $$;
grant execute on function public.check_code(text) to anon, authenticated;

-- ─────────────────────────────────────────────
-- 11) 팀 공용 AI 키 (관리자 기기의 키를 여기 두면, 로그인한 멤버 기기가 받아 씀. 기기마다 넣을 필요 없음)
--     표는 직접 읽기·쓰기 금지. 활성 멤버만 함수로 읽고, 관리자만 바꿈. 다시 실행해도 안전
create table if not exists public.team_secrets (
  k text primary key,
  v text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.team_secrets enable row level security;

create or replace function public.team_secret(p_k text) returns text
language sql security definer set search_path = public stable as $$
  select v from public.team_secrets where k = p_k and public.is_active()
$$;

create or replace function public.admin_set_team_secret(p_k text, p_v text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있어요'; end if;
  if p_k is null or p_k !~ '^[a-z0-9_]{2,30}$' then raise exception '이름을 확인해 주세요'; end if;
  if coalesce(p_v, '') = '' then delete from public.team_secrets where k = p_k;
  else
    if length(p_v) > 300 then raise exception '값이 너무 길어요'; end if;
    insert into public.team_secrets (k, v, updated_by) values (p_k, p_v, auth.uid())
      on conflict (k) do update set v = excluded.v, updated_at = now(), updated_by = auth.uid();
  end if;
  return true;
end $$;

revoke all on function public.team_secret(text) from public, anon;
revoke all on function public.admin_set_team_secret(text, text) from public, anon;
grant execute on function public.team_secret(text) to authenticated;
grant execute on function public.admin_set_team_secret(text, text) to authenticated;

-- ── 12) 표 권한 ──
-- 새 Supabase 프로젝트는 SQL로 만든 표를 로그인한 사용자에게 자동으로 열어 주지 않음.
-- 이게 없으면 로그인은 되는데 동기화에서 "permission denied for table items"가 남.
-- 누가 어떤 줄을 볼 수 있는지는 위의 RLS 정책이 그대로 지킴. 여기서는 표에 닿을 수 있게만 함.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant select, insert, update, delete on public.space_items to authenticated;
grant select on public.spaces to authenticated;
grant select, delete on public.space_members to authenticated;
-- (v1.36.0) 이름은 관리자만 정하므로 멤버에게는 고칠 권한을 주지 않음
grant select, insert on public.dms to authenticated;
grant update (read_at) on public.dms to authenticated;
-- 함수로만 다루는 표(members, code_tries, team_secrets)는 열지 않음. 쓸 일 없는 권한은 거둠
revoke truncate, references, trigger on public.items, public.space_items, public.spaces, public.space_members, public.dms, public.members, public.code_tries, public.team_secrets from anon, authenticated;


-- ─────────────────────────────────────────────
-- 13) 앱을 닫아도 울리는 알림 (웹 푸시). 따로 돌리는 서버 없이 이 DB가 3초마다 보냄(v1.85.0, 예전엔 1분). 다시 실행해도 안전
--     · 기기가 자기 서명 키를 만들어 기기 안에만 둠. 여기에는 공개 키와, 미리 만들어 둔 "보내도 됨" 서명(8일 치)만 올라옴
--     · 앱이 앞으로 울릴 알림 목록을 alarms에 올려 둠
--     · push_tick()이 때가 된 알림이 있는 사람의 기기로 내용 없는 신호를 보냄. 알림 글은 기기가 push_due()로 가져감
create extension if not exists http with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pub text not null,
  tokens jsonb not null default '[]'::jsonb,
  ua text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_status integer,
  last_at timestamptz,
  -- 애플·구글·모질라·윈도우의 푸시 주소만 받음 (DB가 아무 주소로나 요청을 보내지 않게)
  constraint push_subs_host check (endpoint ~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' and length(endpoint) < 1200),
  constraint push_subs_size check (length(pub) between 80 and 100 and pg_column_size(tokens) < 20000)
);
create index if not exists push_subs_user on public.push_subs (user_id);

create table if not exists public.alarms (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  at timestamptz not null,
  until timestamptz not null,
  title text not null default '',
  body text not null default '',
  url text not null default '',
  sent_at timestamptz,
  primary key (user_id, id)
);
create index if not exists alarms_due on public.alarms (at) where sent_at is null;

alter table public.push_subs enable row level security;
alter table public.alarms enable row level security;
drop policy if exists push_subs_own on public.push_subs;
create policy push_subs_own on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists alarms_own on public.alarms;
create policy alarms_own on public.alarms for select to authenticated using (user_id = auth.uid());
grant select on public.push_subs to authenticated;   -- 쓰기는 아래 함수로만
grant select on public.alarms to authenticated;
revoke truncate, references, trigger on public.push_subs, public.alarms from anon, authenticated;

drop trigger if exists push_subs_touch on public.push_subs;
drop function if exists public.push_subs_touch();

-- 이 기기를 등록(또는 서명을 새로 채움). 같은 기기에서 다른 멤버가 로그인하면 그 멤버 것으로 넘어감
create or replace function public.push_register(p_endpoint text, p_pub text, p_tokens jsonb, p_ua text default '') returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not public.is_active() then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_tokens) <> 'array' or jsonb_array_length(p_tokens) > 40 then raise exception 'bad tokens'; end if;
  if (select count(*) from public.push_subs where user_id = uid and endpoint <> p_endpoint) >= 12 then   -- 한 사람 기기는 12대까지: 가장 오래된 것부터 지움
    delete from public.push_subs where endpoint in (select endpoint from public.push_subs where user_id = uid and endpoint <> p_endpoint order by updated_at limit 1);
  end if;
  insert into public.push_subs (endpoint, user_id, pub, tokens, ua) values (p_endpoint, uid, p_pub, p_tokens, left(coalesce(p_ua, ''), 180))
  on conflict (endpoint) do update set user_id = uid, pub = excluded.pub, tokens = excluded.tokens, ua = excluded.ua, updated_at = now();
  return true;
end $$;
revoke all on function public.push_register(text, text, jsonb, text) from public, anon;
grant execute on function public.push_register(text, text, jsonb, text) to authenticated;

create or replace function public.push_unregister(p_endpoint text) returns boolean
language sql security definer set search_path = public as $$
  with d as (delete from public.push_subs where endpoint = p_endpoint and user_id = auth.uid() returning 1) select exists (select 1 from d)
$$;
revoke all on function public.push_unregister(text) from public, anon;
grant execute on function public.push_unregister(text) to authenticated;

-- 앱이 올리는 알림 목록: 아직 안 보낸 것은 통째로 바꿔 끼움. 이미 보낸 것은 시간이 뒤로 옮겨졌을 때만 다시 울림
create or replace function public.set_alarms(p jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n integer;
begin
  if uid is null or not public.is_active() then raise exception 'not allowed'; end if;
  if jsonb_typeof(p) <> 'array' then raise exception 'bad list'; end if;
  delete from public.alarms where user_id = uid and id not like 'dm|%' and (sent_at is null or until < now() - interval '1 day');   -- 메시지 알림(dm|…)은 14번이 넣은 것이라 지우지 않음
  insert into public.alarms (user_id, id, at, until, title, body, url)
  select uid, left(x->>'id', 200), (x->>'at')::timestamptz, (x->>'until')::timestamptz,
         left(coalesce(x->>'title', ''), 120), left(coalesce(x->>'body', ''), 300), left(coalesce(x->>'url', ''), 200)
  from (select x from jsonb_array_elements(p) x limit 300) q
  where coalesce(x->>'id', '') <> '' and (x->>'until')::timestamptz > now() and (x->>'at')::timestamptz < now() + interval '9 days'
  on conflict (user_id, id) do update
    set title = excluded.title, body = excluded.body, url = excluded.url, until = excluded.until,
        sent_at = case when excluded.at > alarms.at + interval '1 minute' and excluded.at > now() then null else alarms.sent_at end,
        at = case when excluded.at > alarms.at + interval '1 minute' and excluded.at > now() then excluded.at else alarms.at end;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.set_alarms(jsonb) from public, anon;
grant execute on function public.set_alarms(jsonb) to authenticated;

-- 닫힌 앱 알림 시험: p_delay초 뒤에 울릴 알림 하나를 넣음 (3초 주기에 나감)
create or replace function public.push_test(p_delay integer default 15) returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not public.is_active() then raise exception 'not allowed'; end if;
  delete from public.alarms where user_id = uid and id like 'test|%' and at < now() - interval '2 minutes';
  if (select count(*) from public.alarms where user_id = uid and id like 'test|%') >= 5 then return false; end if;
  insert into public.alarms (user_id, id, at, until, title, body, url)
  values (uid, 'test|' || floor(extract(epoch from clock_timestamp()))::text, now() + make_interval(secs => least(greatest(coalesce(p_delay, 15), 0), 300)),
          now() + interval '15 minutes', '시험 알림', '앱을 닫아도 이렇게 와요.', '#/settings')
  on conflict do nothing;
  return true;
end $$;
revoke all on function public.push_test(integer) from public, anon;
grant execute on function public.push_test(integer) to authenticated;

-- 기기의 서비스 워커가 신호를 받고 알림 글을 가져감. 로그인 없이 부르므로, 그 기기만 아는 푸시 주소가 열쇠
create or replace function public.push_due(p_endpoint text) returns json
language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('id', a.id, 'title', a.title, 'body', a.body, 'url', a.url) order by a.at), '[]'::json)
  from public.alarms a join public.push_subs s on s.user_id = a.user_id
  where s.endpoint = p_endpoint and length(p_endpoint) > 60
    and a.sent_at > now() - interval '10 minutes' and a.until > now() - interval '10 minutes'
$$;
revoke all on function public.push_due(text) from public;
grant execute on function public.push_due(text) to anon, authenticated;

-- 3초마다: 때가 된 알림을 보낸 것으로 찍고, 그 사람의 기기마다 신호 하나씩
create or replace function public.push_tick() returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare users uuid[]; s record; tok text; res extensions.http_response; n integer := 0; ep bigint := extract(epoch from now())::bigint;
begin
  with due as (update public.alarms set sent_at = now() where sent_at is null and at <= now() returning user_id, until)
  select array_agg(distinct user_id) into users from due where until >= now();
  delete from public.alarms where until < now() - interval '2 days';
  if users is null then return 0; end if;
  for s in select * from public.push_subs where user_id = any(users) loop
    -- 만료가 5분 넘게 남았고 24시간 안쪽인 서명 가운데 가장 이른 것
    select t->>'t' into tok from jsonb_array_elements(s.tokens) t
      where (t->>'exp')::bigint > ep + 300 and (t->>'exp')::bigint < ep + 86000 order by (t->>'exp')::bigint limit 1;
    if tok is null then update public.push_subs set last_status = 0, last_at = now() where endpoint = s.endpoint; continue; end if;   -- 서명이 떨어짐: 앱을 열면 다시 채워짐
    begin
      res := extensions.http(('POST', s.endpoint, array[
        extensions.http_header('Authorization', 'vapid t=' || tok || ', k=' || s.pub),
        extensions.http_header('TTL', '1800'), extensions.http_header('Urgency', 'high')],
        'application/octet-stream', '')::extensions.http_request);
      if res.status in (404, 410) then delete from public.push_subs where endpoint = s.endpoint;   -- 폰이 없앤 주소
      else update public.push_subs set last_status = res.status, last_at = now() where endpoint = s.endpoint; if res.status between 200 and 299 then n := n + 1; end if;
      end if;
    exception when others then
      update public.push_subs set last_status = -1, last_at = now() where endpoint = s.endpoint;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.push_tick() from public, anon, authenticated;

-- v1.85.0 (12/05 하진 "알림 딜레이 너무 심해"): 1분마다 → 3초마다. 보낼 게 없으면 update 한 번으로 끝남. 같은 이름이라 다시 돌려도 바꿔 끼움
select cron.schedule('hajin-push-tick', '3 seconds', $$select public.push_tick()$$);
-- 3초마다 돌면 실행 기록(cron.job_run_details)이 하루 3만 줄씩 쌓이므로 하루 한 번 이틀 지난 것을 지움
select cron.schedule('hajin-cron-clean', '17 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);

-- ───────────────────────────────────────────────────────────────
-- 14. 메신저 알림: 메시지가 오면 받는 사람에게 닫힌 앱 알림 (v1.36.0)
--     · dms에 한 줄이 들어가면 받는 사람의 alarms에 제목은 보낸 사람 이름, 내용은 메시지로 넣음(v1.57.1: 이름과 내용만). 3초 안에(push_tick, v1.85.0) 폰으로 나감
--     · 받는 사람이 아직 로그인한 적이 없으면(user_id 없음) 아무것도 안 함
create or replace function public.dm_alarm() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid; nm text;
begin
  select user_id into u from public.members where id = new.to_member and active;
  if u is null then return new; end if;
  select name into nm from public.members where id = new.from_member;
  delete from public.alarms where user_id = u and id like 'dm|%' and until < now() - interval '1 day';
  insert into public.alarms (user_id, id, at, until, title, body, url)
  values (u, 'dm|' || new.id::text, now(), now() + interval '12 hours',
          coalesce(nm, '팀원'), left(new.body, 120), '#/talk/' || new.from_member::text)
  on conflict do nothing;
  return new;
exception when others then return new;   -- 알림을 못 넣어도 메시지는 보내짐
end $$;
revoke all on function public.dm_alarm() from public, anon, authenticated;
drop trigger if exists dms_alarm on public.dms;
create trigger dms_alarm after insert on public.dms for each row execute function public.dm_alarm();

-- ============================================================
-- 15. 내 프로필 (v1.36.0): 색과 사진은 멤버가 직접, 이름은 관리자만
-- ============================================================
-- 사진은 앱이 128px로 줄인 작은 그림을 글자로 넣음(저장 공간 요금 없음). 색은 #rrggbb.
do $$ begin
  alter table public.members add constraint members_color_ok check (color ~ '^(#[0-9a-fA-F]{6})?$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.members add constraint members_avatar_ok check (avatar = '' or (char_length(avatar) <= 40000 and avatar ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'));
exception when duplicate_object then null; end $$;

-- 내 줄의 색·사진만 바꿈. null은 그대로, ''는 지움. 이름·역할은 여기서 못 바꿈
create or replace function public.set_my_profile(p_color text, p_avatar text) returns json
language plpgsql security definer set search_path = public as $$
declare m public.members;
begin
  update public.members set color = coalesce(p_color, color), avatar = coalesce(p_avatar, avatar)
    where user_id = auth.uid() and active returning * into m;
  if m.id is null then raise exception '로그인한 멤버만 바꿀 수 있어요'; end if;
  update public.space_members set name = m.name where user_id = auth.uid();   -- 같은 팀 기기들이 바로 다시 받아 가게 건드림
  return json_build_object('id', m.id, 'color', m.color, 'avatar', m.avatar);
end $$;
revoke all on function public.set_my_profile(text, text) from public, anon;
grant execute on function public.set_my_profile(text, text) to authenticated;

-- 이름을 스스로 고치는 길을 막음 (관리자의 멤버 수정만 이름을 바꿈)
drop policy if exists members_self_update on public.space_members;
revoke update on public.space_members from authenticated;

-- ============================================================
-- 16. 단기 작업자와 기간 (v1.39.0). 다시 실행해도 안전
-- ============================================================
-- 멤버 종류: member(정식) / guest(단기 작업자). until = 이 날까지만 쓸 수 있음(비우면 끝 없음, 한국 날짜 기준).
-- projects = 단기 작업자가 볼 프로젝트 이름들. 단기 작업자는 그 프로젝트의 할 일·일정·회의록·메모·문서·레퍼런스만 보고 씀.
-- 돈(비용·받을 돈), 업체, 연락처, 지원사업, 구매 목록, 수정 기록, 팀 공용 AI 키는 단기 작업자에게 내려가지 않음.
alter table public.members add column if not exists kind text not null default 'member';
alter table public.members add column if not exists until date;
alter table public.members add column if not exists projects text[] not null default '{}';
do $$ begin
  alter table public.members add constraint members_kind_ok check (kind in ('member', 'guest'));
exception when duplicate_object then null; end $$;

-- 지금 쓸 수 있는 멤버인지: 사용 중이고 기간이 안 지났는지
create or replace function public.member_live(p_active boolean, p_until date) returns boolean
language sql stable as $$
  select coalesce(p_active, false) and (p_until is null or p_until >= (now() at time zone 'Asia/Seoul')::date)
$$;

create or replace function public.is_active() returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.members where user_id = auth.uid() and public.member_live(active, until))
$$;
create or replace function public.is_admin() returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.members where user_id = auth.uid() and is_admin and kind = 'member' and public.member_live(active, until))
$$;
create or replace function public.my_member() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.members where user_id = auth.uid() and public.member_live(active, until) limit 1
$$;
create or replace function public.is_guest() returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.members where user_id = auth.uid() and kind = 'guest')
$$;
-- 단기 작업자가 이 줄을 볼 수 있는지 (맡은 프로젝트의 것만)
create or replace function public.guest_sees(p_col text, p_data jsonb) returns boolean
language sql security definer set search_path = public stable as $$
  select case
    when p_col in ('teams', 'labelsets') then true
    when p_col = 'projects' then coalesce(p_data->>'name', '') = any (coalesce((select projects from public.members where user_id = auth.uid()), '{}'))
    when p_col in ('tasks', 'events', 'meetings', 'notes', 'docs', 'refs', 'reffolders', 'figmafiles')
      then coalesce(p_data->>'project', '') <> '' and (p_data->>'project') = any (coalesce((select projects from public.members where user_id = auth.uid()), '{}'))
    else false end
$$;
revoke all on function public.is_guest() from public, anon;
revoke all on function public.guest_sees(text, jsonb) from public, anon;
grant execute on function public.is_guest() to authenticated;
grant execute on function public.guest_sees(text, jsonb) to authenticated;
grant execute on function public.member_live(boolean, date) to anon, authenticated;

-- 팀 기록: 정식 멤버는 그대로, 단기 작업자는 맡은 프로젝트 것만
drop policy if exists sitems_read on public.space_items;
create policy sitems_read on public.space_items for select to authenticated
  using (public.is_member(space) and public.is_active() and (not public.is_guest() or public.guest_sees(col, data)));
drop policy if exists sitems_ins on public.space_items;
create policy sitems_ins on public.space_items for insert to authenticated
  with check (public.is_member(space) and public.is_active() and col <> '_kv'
    and (col not in ('teams', 'projects', 'reffolders', 'labelsets') or public.is_admin())
    and (not public.is_guest() or public.guest_sees(col, data)));
drop policy if exists sitems_upd on public.space_items;
create policy sitems_upd on public.space_items for update to authenticated
  using (public.is_member(space) and public.is_active()
    and (col not in ('teams', 'projects', 'reffolders', 'labelsets') or public.is_admin())
    and (not public.is_guest() or public.guest_sees(col, data)))
  with check (public.is_member(space) and public.is_active() and col <> '_kv'
    and (col not in ('teams', 'projects', 'reffolders', 'labelsets') or public.is_admin())
    and (not public.is_guest() or public.guest_sees(col, data)));

-- 팀 공용 AI 키는 정식 멤버에게만
create or replace function public.team_secret(p_k text) returns text
language sql security definer set search_path = public stable as $$
  select v from public.team_secrets where k = p_k and public.is_active() and not public.is_guest()
$$;

-- 로그인 전 코드 확인: 기간이 지난 코드는 안 됨
create or replace function public.check_code(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare v_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true), '{}')::json ->> 'x-forwarded-for', ',', 1), '');
  r json; n_ip int; n_all int; ended boolean;
begin
  delete from public.code_tries where at < now() - interval '1 day';
  select count(*) filter (where ip = v_ip), count(*) into n_ip, n_all from public.code_tries where at > now() - interval '10 minutes' and not ok;
  if n_ip >= 10 or n_all >= 80 then raise exception '코드를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요'; end if;
  select json_build_object('id', id, 'name', name) into r from public.members where code = upper(trim(p_code)) and public.member_live(active, until);
  if r is null then select true into ended from public.members where code = upper(trim(p_code)) and active and until is not null; end if;
  insert into public.code_tries (ip, ok) values (v_ip, r is not null or coalesce(ended, false));
  if coalesce(ended, false) then raise exception '이 코드는 쓸 수 있는 기간이 끝났어요. 관리자에게 물어봐 주세요'; end if;
  if r is null then perform pg_sleep(0.4); end if;
  return r;
end $$;
grant execute on function public.check_code(text) to anon, authenticated;

create or replace function public.claim_member(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare m public.members; s record;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select * into m from public.members where code = upper(trim(p_code)) and public.member_live(active, until);
  if m.id is null then raise exception '멤버 코드가 맞지 않아요'; end if;
  if m.user_id is not null and m.user_id <> auth.uid() then raise exception '이미 다른 계정에 연결된 코드예요'; end if;
  update public.members set user_id = auth.uid() where id = m.id;
  for s in select id from public.spaces where is_main loop
    insert into public.space_members (space, user_id, name) values (s.id, auth.uid(), m.name)
      on conflict (space, user_id) do update set name = excluded.name;
  end loop;
  return json_build_object('id', m.id, 'name', m.name, 'role', m.role, 'is_admin', m.is_admin and m.kind = 'member', 'gmail', m.gmail,
    'kind', m.kind, 'until', m.until, 'projects', to_json(m.projects));
end $$;

-- 명단: 종류·기간·맡은 프로젝트를 같이. 코드는 관리자에게만, 지메일은 단기 작업자에게 안 보임
create or replace function public.list_members() returns setof json
language sql security definer set search_path = public stable as $$
  select json_build_object('id', id, 'name', name, 'role', role, 'gmail', case when public.is_guest() then '' else gmail end,
    'is_admin', is_admin and kind = 'member', 'active', active,
    'joined', user_id is not null, 'user_id', user_id, 'code', case when public.is_admin() then code else null end,
    'color', color, 'avatar', avatar, 'kind', kind, 'until', until, 'projects', to_json(projects),
    'ended', not public.member_live(active, until))
  from public.members
  where public.is_active()
  order by is_admin desc, kind desc, created_at
$$;

-- 관리자: 멤버 추가·수정 (종류·기간·맡길 프로젝트까지). 예전 7칸짜리는 없애고 이것만 씀(뒤의 세 칸은 비워도 됨)
drop function if exists public.admin_save_member(uuid, text, text, text, text, boolean, boolean);
drop function if exists public.admin_save_member(uuid, text, text, text, text, boolean, boolean, text, date, text[], boolean);
create or replace function public.admin_save_member(p_id uuid, p_code text, p_name text, p_role text, p_gmail text, p_is_admin boolean, p_active boolean,
  p_kind text default null, p_until date default null, p_projects text[] default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare m public.members; c text := upper(trim(p_code)); k text;
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있어요'; end if;
  if p_id is null then
    k := coalesce(p_kind, 'member');
    insert into public.members (code, name, role, gmail, is_admin, active, kind, until, projects)
      values (c, p_name, coalesce(p_role,''), coalesce(p_gmail,''), coalesce(p_is_admin,false) and k = 'member', coalesce(p_active,true), k, p_until, coalesce(p_projects, '{}')) returning * into m;
  else
    select kind into k from public.members where id = p_id; k := coalesce(p_kind, k, 'member');
    update public.members set code = c, name = p_name, role = coalesce(p_role,''), gmail = coalesce(p_gmail,''),
        is_admin = coalesce(p_is_admin,false) and k = 'member', active = coalesce(p_active,true), kind = k,
        until = case when p_kind is null then until else p_until end,   -- 예전 앱(종류를 안 보냄)이 고치면 기간은 그대로
        projects = coalesce(p_projects, projects)
      where id = p_id returning * into m;
    -- 코드가 바뀌면 로그인 비밀번호도 같이 바꿈
    if m.user_id is not null then
      update auth.users set encrypted_password = extensions.crypt('hj-' || m.code || '-' || substr(m.id::text, 1, 8), extensions.gen_salt('bf')) where id = m.user_id;
      update public.space_members set name = m.name where user_id = m.user_id;
    end if;
    if not m.active and m.user_id is not null then delete from public.space_members where user_id = m.user_id; end if;
  end if;
  return json_build_object('id', m.id, 'code', m.code, 'name', m.name);
end $$;
revoke all on function public.admin_save_member(uuid, text, text, text, text, boolean, boolean, text, date, text[]) from public, anon;
grant execute on function public.admin_save_member(uuid, text, text, text, text, boolean, boolean, text, date, text[]) to authenticated;

-- (v1.39.0) 팀 기록을 고칠 때마다 서버가 'record "old" has no field "by"'로 막던 것을 고침.
-- 올린 사람 칸 이름(by)이 예약어라 따옴표 없이 쓰면 새로 넣기는 되는데 고치기가 전부 실패했음 (할 일 끝내기, 일정 옮기기 등이 팀에 안 올라감).
create or replace function public.space_items_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then new."by" := auth.uid(); return new; end if;
  if old.col = 'audit' then return old; end if;
  new."by" := old."by"; new.col := old.col;
  return new;
end $$;

-- 보안 점검(11/25 Security Advisor): search_path가 고정 안 된 함수 고정 (다시 실행해도 안전)
alter function public.touch_server_at() set search_path = public;
alter function public.space_items_guard() set search_path = public;
alter function public.member_live(boolean, date) set search_path = public;

-- ─────────────────────────────────────────────
-- 17) 메신저: 메시지 지우기·대화 지우기·반응, 주고받는 파일, 팀 이모티콘 (v1.59.0, 다시 실행해도 안전)
-- gone_at: 보낸 사람이 지움(두 사람 모두에게서 사라짐, 내용도 비움) / hid_from·hid_to: 그 사람 화면에서만 숨김 / changed_at: 다른 기기가 따라잡는 기준
alter table public.dms add column if not exists gone_at timestamptz;
alter table public.dms add column if not exists hid_from boolean not null default false;
alter table public.dms add column if not exists hid_to boolean not null default false;
alter table public.dms add column if not exists changed_at timestamptz not null default now();
create index if not exists dms_changed_idx on public.dms (changed_at);

-- 받은 사람이 직접 고칠 수 있는 것은 읽음 시각뿐. 내용·보낸 사람·지움 표시는 아래 함수로만 바뀜
create or replace function public.dms_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('app.dm_rpc', true), '') = '1' then new.changed_at := now(); return new; end if;
  new.id := old.id; new.from_member := old.from_member; new.to_member := old.to_member; new.body := old.body; new.meta := old.meta;
  new.created_at := old.created_at; new.gone_at := old.gone_at; new.hid_from := old.hid_from; new.hid_to := old.hid_to; new.changed_at := old.changed_at;
  if old.read_at is not null then new.read_at := old.read_at; elsif new.read_at is not null then new.changed_at := now(); end if;
  return new;
end $$;
drop trigger if exists dms_guard on public.dms;
create trigger dms_guard before update on public.dms for each row execute function public.dms_guard();

-- 메시지 지우기. p_all이 참이면 내가 보낸 말을 두 사람 모두에게서, 아니면 내 화면에서만
create or replace function public.dm_delete(p_ids uuid[], p_all boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_member(); n int := 0; k int;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform set_config('app.dm_rpc', '1', true);
  if p_all then
    delete from public.alarms a using public.dms d where d.id = any(p_ids) and d.from_member = me and d.gone_at is null and a.id = 'dm|' || d.id::text;
    update public.dms set gone_at = now(), body = '.', meta = '{}'::jsonb where id = any(p_ids) and from_member = me and gone_at is null;
    get diagnostics n = row_count;
  else
    update public.dms set hid_from = true where id = any(p_ids) and from_member = me and not hid_from;
    get diagnostics k = row_count; n := n + k;
    update public.dms set hid_to = true, read_at = coalesce(read_at, now()) where id = any(p_ids) and to_member = me and not hid_to;
    get diagnostics k = row_count; n := n + k;
  end if;
  perform set_config('app.dm_rpc', '', true);
  return n;
end $$;

-- 대화 지우기: 그 사람과 주고받은 말을 내 화면에서만 모두 숨김 (상대 화면은 그대로)
create or replace function public.dm_clear(p_other uuid) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_member(); n int := 0; k int;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform set_config('app.dm_rpc', '1', true);
  update public.dms set hid_from = true where from_member = me and to_member = p_other and not hid_from;
  get diagnostics k = row_count; n := n + k;
  update public.dms set hid_to = true, read_at = coalesce(read_at, now()) where to_member = me and from_member = p_other and not hid_to;
  get diagnostics k = row_count; n := n + k;
  perform set_config('app.dm_rpc', '', true);
  return n;
end $$;

-- 반응(공감): 두 사람 중 누구나 한 메시지에 하나씩. 같은 것을 다시 누르거나 빈 값이면 뺌
create or replace function public.dm_react(p_id uuid, p_emoji text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_member(); m jsonb; rx jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  if char_length(coalesce(p_emoji, '')) > 16 then raise exception '반응이 너무 길어요'; end if;
  select meta into m from public.dms where id = p_id and (from_member = me or to_member = me) and gone_at is null for update;
  if not found then return null; end if;
  rx := case when jsonb_typeof(m->'rx') = 'object' then m->'rx' else '{}'::jsonb end;
  if coalesce(p_emoji, '') = '' or rx->>(me::text) = p_emoji then rx := rx - me::text; else rx := rx || jsonb_build_object(me::text, p_emoji); end if;
  perform set_config('app.dm_rpc', '1', true);
  update public.dms set meta = jsonb_set(coalesce(m, '{}'::jsonb), '{rx}', rx) where id = p_id;
  perform set_config('app.dm_rpc', '', true);
  return rx;
end $$;
revoke all on function public.dm_delete(uuid[], boolean) from public, anon;
revoke all on function public.dm_clear(uuid) from public, anon;
revoke all on function public.dm_react(uuid, text) from public, anon;
grant execute on function public.dm_delete(uuid[], boolean) to authenticated;
grant execute on function public.dm_clear(uuid) to authenticated;
grant execute on function public.dm_react(uuid, text) to authenticated;

-- 메신저로 주고받는 파일: 두 사람만 읽음. 폴더 이름이 두 사람 멤버 id를 이은 것이라 그 안에 내 id가 있어야 올리고 읽음. 한 파일 10MB까지
insert into storage.buckets (id, name, public, file_size_limit)
  values ('chat', 'chat', false, 10485760)
  on conflict (id) do nothing;
drop policy if exists chat_insert on storage.objects;
create policy chat_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and public.is_active() and position(public.my_member()::text in (storage.foldername(name))[1]) > 0);
drop policy if exists chat_select on storage.objects;
create policy chat_select on storage.objects for select to authenticated
  using (bucket_id = 'chat' and position(public.my_member()::text in (storage.foldername(name))[1]) > 0);
drop policy if exists chat_delete on storage.objects;
create policy chat_delete on storage.objects for delete to authenticated using (bucket_id = 'chat' and owner = auth.uid());

-- 팀 이모티콘: 앱이 작게 줄여서 올림(한 장 300KB까지). 멤버만 올리고, 올린 사람이나 관리자가 지움
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('emo', 'emo', true, 307200, array['image/webp', 'image/png', 'image/gif', 'image/jpeg'])
  on conflict (id) do nothing;
drop policy if exists emo_upload on storage.objects;
create policy emo_upload on storage.objects for insert to authenticated with check (bucket_id = 'emo' and public.is_active());
drop policy if exists emo_delete on storage.objects;
create policy emo_delete on storage.objects for delete to authenticated using (bucket_id = 'emo' and (owner = auth.uid() or public.is_admin()));

-- ============================================================
-- 18) 메신저 파일 보관 기간과 저장소 사용량
--     기간이 지난 파일은 올린 사람뿐 아니라 그 대화에 낀 사람의 기기도 치울 수 있게 함
--     (올린 사람이 앱을 안 열어도 서버 용량이 쌓이지 않게. 앱이 하루 한 번 오래된 것부터 지움)
-- ============================================================
drop policy if exists chat_delete on storage.objects;
create policy chat_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and (owner = auth.uid() or (public.is_active() and position(public.my_member()::text in (storage.foldername(name))[1]) > 0)));

-- 관리자가 보는 저장소 사용량: 칸마다 파일 수와 크기만 (파일 이름·내용은 안 돌려줌)
create or replace function public.storage_use() returns table (bucket text, files bigint, bytes bigint)
language sql stable security definer set search_path = public, storage as $$
  select o.bucket_id::text, count(*)::bigint, coalesce(sum((o.metadata->>'size')::bigint), 0)::bigint
  from storage.objects o where public.is_admin() group by o.bucket_id;
$$;
revoke all on function public.storage_use() from public, anon;
grant execute on function public.storage_use() to authenticated;

-- ============================================================
-- 19) 공유 드라이브: 팀 멤버가 같이 쓰는 파일 칸 (단기 작업자는 못 봄). 한 파일 50MB까지
--     폴더·파일 목록은 팀 공유 기록(dfolders, dfiles)으로 맞추고, 파일 알맹이만 여기에 둠
--     올린 사람이나 관리자만 지우고 옮김. 바깥 공유는 기한 있는 주소(앱이 만듦)로만
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit)
  values ('drive', 'drive', false, 52428800)
  on conflict (id) do nothing;
drop policy if exists drive_select on storage.objects;
create policy drive_select on storage.objects for select to authenticated
  using (bucket_id = 'drive' and public.is_active() and not public.is_guest());
drop policy if exists drive_insert on storage.objects;
create policy drive_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'drive' and public.is_active() and not public.is_guest());
drop policy if exists drive_update on storage.objects;
create policy drive_update on storage.objects for update to authenticated
  using (bucket_id = 'drive' and (owner = auth.uid() or public.is_admin()))
  with check (bucket_id = 'drive');
drop policy if exists drive_delete on storage.objects;
create policy drive_delete on storage.objects for delete to authenticated
  using (bucket_id = 'drive' and (owner = auth.uid() or public.is_admin()));

-- ─────────────────────────────────────────────
-- 20) 프로젝트 멤버끼리만 보기 (v1.65.0, 다시 실행해도 안전)
-- 프로젝트 줄의 members(멤버 id 목록)가 비어 있으면 팀 전체가 보고, 들어 있으면 그 멤버와 관리자만 그 프로젝트와 그 이름으로 묶인 것을 봄.
-- 프로젝트·하위 폴더는 이제 누구나 만듦. 불편 접수·쓰임 기록은 쓴 사람과 관리자만 읽음. 단기 작업자도 불편 접수를 보낼 수 있음.
create or replace function public.project_of(p_col text, p_data jsonb) returns text
language sql immutable set search_path = public as $$
  select case when p_col = 'projects' then p_data->>'name'
    when p_col = 'buys' then coalesce(nullif(p_data->>'project', ''), p_data->>'folder')
    else p_data->>'project' end
$$;
create or replace function public.proj_members(p_data jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when jsonb_typeof(p_data->'members') = 'array' then p_data->'members' else '[]'::jsonb end
$$;
-- 이 줄이 묶인 프로젝트를 내가 볼 수 있는지 (관리자·단기 작업자는 sitem_sees에서 따로 가름)
create or replace function public.project_ok(p_space uuid, p_col text, p_data jsonb) returns boolean
language sql security definer set search_path = public stable as $$
  select case
    when p_col = 'projects' then jsonb_array_length(public.proj_members(p_data)) = 0 or public.proj_members(p_data) ? coalesce(public.my_member()::text, '')
    else not exists (
      select 1 from public.space_items p
      where p.space = p_space and p.col = 'projects' and not p.deleted
        and p.data->>'name' = (case when p_col in ('audit', 'dlinks') and coalesce(p_data->>'project', '') = ''
            then (select public.project_of(i.col, i.data) from public.space_items i where i.space = p_space and i.id = (case when p_col = 'audit' then p_data->>'ref' else p_data->>'file' end))
            else public.project_of(p_col, p_data) end)   -- 수정 기록·공유 링크는 가리키는 줄의 프로젝트를 따름
        and jsonb_array_length(public.proj_members(p.data)) > 0
        and not (public.proj_members(p.data) ? coalesce(public.my_member()::text, ''))) end
$$;
-- 팀 기록 한 줄을 내가 볼 수 있는지: 읽기 규칙과 hidden_ids가 같이 씀
create or replace function public.sitem_sees(p_space uuid, p_col text, p_data jsonb, p_by uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select case
    when public.is_guest() then public.guest_sees(p_col, p_data) or (p_col = 'gripes' and p_by = auth.uid())
    when public.is_admin() then true
    when p_col in ('gripes', 'uselogs') then p_by = auth.uid()
    else public.project_ok(p_space, p_col, p_data) end
$$;
-- 내가 못 보는 프로젝트와 이름이 겹치지 않는지 (겹치면 그 이름으로 묶은 것이 서로 섞임)
create or replace function public.project_name_ok(p_space uuid, p_id text, p_data jsonb) returns boolean
language sql security definer set search_path = public stable as $$
  select public.is_admin() or not exists (
    select 1 from public.space_items p
    where p.space = p_space and p.col = 'projects' and not p.deleted and p.id <> p_id
      and p.data->>'name' = p_data->>'name' and not public.project_ok(p_space, 'projects', p.data))
$$;
create or replace function public.project_name_free(p_name text) returns boolean
language sql security definer set search_path = public stable as $$
  select public.is_active() and (public.is_admin() or not exists (
    select 1 from public.space_items p
    where public.is_member(p.space) and p.col = 'projects' and not p.deleted
      and p.data->>'name' = trim(p_name) and not public.project_ok(p.space, 'projects', p.data)))
$$;
-- 내 팀 공간에서 내가 못 보는 줄의 번호. 멤버에서 빠진 기기가 받아 둔 것을 치우고, 새로 보이게 된 것을 다시 받는 데 씀 (내용은 안 나감)
create or replace function public.hidden_ids(p_have text default '') returns json
language plpgsql security definer set search_path = public stable as $$
declare ids text[]; h text;
begin
  if not public.is_active() or public.is_guest() or public.is_admin() then return json_build_object('h', '', 'ids', '[]'::json); end if;
  select coalesce(array_agg(i.id order by i.id), '{}') into ids from public.space_items i
    where public.is_member(i.space) and not public.sitem_sees(i.space, i.col, i.data, i."by");
  h := case when cardinality(ids) = 0 then '' else md5(array_to_string(ids, ',')) end;
  if h = coalesce(p_have, '') then return json_build_object('h', h); end if;
  return json_build_object('h', h, 'ids', to_json(ids));
end $$;
revoke all on function public.project_ok(uuid, text, jsonb) from public, anon;
revoke all on function public.sitem_sees(uuid, text, jsonb, uuid) from public, anon;
revoke all on function public.project_name_ok(uuid, text, jsonb) from public, anon;
revoke all on function public.project_name_free(text) from public, anon;
revoke all on function public.hidden_ids(text) from public, anon;
grant execute on function public.project_of(text, jsonb) to authenticated;
grant execute on function public.proj_members(jsonb) to authenticated;
grant execute on function public.project_ok(uuid, text, jsonb) to authenticated;
grant execute on function public.sitem_sees(uuid, text, jsonb, uuid) to authenticated;
grant execute on function public.project_name_ok(uuid, text, jsonb) to authenticated;
grant execute on function public.project_name_free(text) to authenticated;
grant execute on function public.hidden_ids(text) to authenticated;
create index if not exists space_items_projects on public.space_items (space, (data->>'name')) where col = 'projects';

drop policy if exists sitems_read on public.space_items;
create policy sitems_read on public.space_items for select to authenticated
  using (public.is_member(space) and public.is_active() and public.sitem_sees(space, col, data, "by"));
drop policy if exists sitems_ins on public.space_items;
create policy sitems_ins on public.space_items for insert to authenticated
  with check (public.is_member(space) and public.is_active() and col <> '_kv'
    and (col not in ('teams', 'labelsets') or public.is_admin())
    and (col not in ('projects', 'reffolders') or not public.is_guest())
    and public.sitem_sees(space, col, data, "by")
    and (col <> 'projects' or deleted or public.project_name_ok(space, id, data)));
drop policy if exists sitems_upd on public.space_items;
create policy sitems_upd on public.space_items for update to authenticated
  using (public.is_member(space) and public.is_active()
    and (col not in ('teams', 'labelsets') or public.is_admin())
    and (col not in ('projects', 'reffolders') or not public.is_guest())
    and public.sitem_sees(space, col, data, "by"))
  with check (public.is_member(space) and public.is_active() and col <> '_kv'
    and (col not in ('teams', 'labelsets') or public.is_admin())
    and (col not in ('projects', 'reffolders') or not public.is_guest())
    and public.sitem_sees(space, col, data, "by")
    and (col <> 'projects' or deleted or public.project_name_ok(space, id, data)));

-- 21) 공유 드라이브 큰 저장소 (Cloudflare R2, v1.67.0, 다시 실행해도 안전)
-- 파일 알맹이는 R2에 두고(파일 기록 dfiles의 store = 'r2'), 서버 함수 drive-r2가 잠깐짜리 주소에 서명함.
-- 그 함수는 비밀 키 없이 부른 사람의 로그인 표로 아래 함수들을 불러서, 누가 올리고·받고·지울 수 있는지는 여기서 정함.
-- 무료 범위(10GB)를 넘지 않게 9GB에서 올리기를 막음. 한 파일은 5GB까지(v1.72.5, 한 번에 올리는 주소로 가능한 최대).
create or replace function public.drive_r2_used() returns bigint
language sql security definer set search_path = public stable as $$
  select coalesce(sum(case when i.data->>'size' ~ '^\d{1,15}$' then (i.data->>'size')::bigint else 0 end), 0)::bigint
  from public.space_items i where public.is_member(i.space) and i.col = 'dfiles' and not i.deleted and i.data->>'store' = 'r2'
$$;
-- 올려도 되는지: 살아 있는 정식 멤버이고, 자리가 남았는지 (못 보는 프로젝트의 파일도 합계에 들어가게 definer)
create or replace function public.drive_r2_room(p_size bigint default 0) returns json
language plpgsql security definer set search_path = public stable as $$
declare used bigint; cap constant bigint := 9000000000; mx constant bigint := 5000000000;
begin
  if auth.uid() is null or not public.is_active() or public.is_guest() or public.my_member() is null then
    return json_build_object('ok', false, 'why', 'member'); end if;
  used := public.drive_r2_used();
  if coalesce(p_size, 0) > mx then return json_build_object('ok', false, 'why', 'big', 'used', used, 'cap', cap, 'max', mx); end if;
  if used + greatest(coalesce(p_size, 0), 0) > cap then return json_build_object('ok', false, 'why', 'full', 'used', used, 'cap', cap, 'max', mx); end if;
  return json_build_object('ok', true, 'used', used, 'cap', cap, 'max', mx);
end $$;
-- 파일 기록 하나의 저장 자리: 내가 볼 수 있는 기록만(읽기 규칙이 그대로 걸리게 invoker). 지울 때는 올린 사람과 관리자만
create or replace function public.drive_r2_file(p_id text, p_del boolean default false) returns json
language sql security invoker set search_path = public stable as $$
  select json_build_object('path', i.data->>'path', 'name', i.data->>'name', 'type', i.data->>'type', 'size', i.data->>'size')
  from public.space_items i
  where i.id = p_id and i.col = 'dfiles' and i.data->>'store' = 'r2' and public.is_active() and not public.is_guest()
    and (case when coalesce(p_del, false) then (i."by" = auth.uid() or public.is_admin()) else not i.deleted end)
  limit 1
$$;
-- 바깥 공유 링크: 링크 기록의 번호와 긴 열쇠가 둘 다 맞고, 안 끊겼고, 기한이 안 지났을 때만 파일 자리를 알려 줌 (로그인 없이 부름)
create or replace function public.drive_link(p_id text, p_key text) returns json
language sql security definer set search_path = public stable as $$
  select json_build_object('path', f.data->>'path', 'name', f.data->>'name', 'type', f.data->>'type', 'size', f.data->>'size', 'exp', l.data->>'exp')
  from public.space_items l join public.space_items f on f.space = l.space and f.id = l.data->>'file'
  where l.id = p_id and l.col = 'dlinks' and not l.deleted
    and length(coalesce(p_key, '')) >= 24 and l.data->>'key' = p_key
    and l.data->>'exp' > to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS')
    and f.col = 'dfiles' and not f.deleted and f.data->>'store' = 'r2'
  limit 1
$$;
revoke all on function public.drive_r2_used() from public, anon;
revoke all on function public.drive_r2_room(bigint) from public, anon;
revoke all on function public.drive_r2_file(text, boolean) from public, anon;
revoke all on function public.drive_link(text, text) from public;
grant execute on function public.drive_r2_used() to authenticated;
grant execute on function public.drive_r2_room(bigint) to authenticated;
grant execute on function public.drive_r2_file(text, boolean) to authenticated;
grant execute on function public.drive_link(text, text) to anon, authenticated;

-- ============================================================
-- 22. 메신저 "팀 전체" 방 알림 (v1.69.0). 다시 실행해도 안전
--     · 방의 말은 팀 공유 기록(space_items, col = 'rmsgs') 한 줄씩. 볼 수 있는 사람은 기존 규칙(sitem_sees)대로 정식 멤버 전부, 단기 작업자는 못 봄
--     · 새 말이 들어오면 보낸 사람을 뺀 정식 멤버의 alarms에 넣어 닫힌 앱에도 알림이 감(제목은 "팀 전체 · 보낸 사람", 내용은 말)
--     · 말을 모두에게서 지우면 그 말의 알림도 지움
--     · 지운 말, 빈 말, 아직 로그인한 적 없는 멤버, 멈췄거나 기간이 끝난 멤버에게는 넣지 않음
create or replace function public.room_alarm() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text; txt text; r record;
begin
  if new.col <> 'rmsgs' then return new; end if;
  if tg_op = 'UPDATE' then   -- 모두에게서 지운 말은 아직 안 나간 알림도 거둠
    if new.deleted and not old.deleted then delete from public.alarms where id = 'rm|' || new.id; end if;
    return new;
  end if;
  if new.deleted then return new; end if;
  txt := left(coalesce(new.data->>'body', ''), 120);
  if txt = '' then return new; end if;
  select name into nm from public.members where user_id = new."by";
  for r in
    select m.user_id from public.members m join public.space_members sm on sm.user_id = m.user_id and sm.space = new.space
    where m.user_id <> new."by" and public.member_live(m.active, m.until) and coalesce(m.kind, 'member') <> 'guest'
  loop
    delete from public.alarms where user_id = r.user_id and id like 'rm|%' and until < now() - interval '1 day';
    insert into public.alarms (user_id, id, at, until, title, body, url)
    values (r.user_id, 'rm|' || new.id, now(), now() + interval '12 hours', '팀 전체 · ' || coalesce(nm, '팀원'), txt, '#/talk/room-team')
    on conflict do nothing;
  end loop;
  return new;
exception when others then return new;   -- 알림을 못 넣어도 말은 올라감
end $$;
revoke all on function public.room_alarm() from public, anon, authenticated;
drop trigger if exists space_items_room_alarm on public.space_items;
create trigger space_items_room_alarm after insert or update on public.space_items for each row execute function public.room_alarm();

-- ============================================================
-- 23) 메신저 "팀 전체" 방의 사진·파일 (v1.70.0, 다시 실행해도 안전)
--     두 사람 대화 파일과 같은 칸(chat)에 두되 폴더는 room-team 하나. 정식 멤버만 올리고 읽음, 단기 작업자는 못 함
--     보관 기간이 지난 것은 정식 멤버 누구의 기기든 치울 수 있음(올린 사람이 앱을 안 열어도 용량이 쌓이지 않게)
--     두 사람 대화 폴더 규칙(이름에 내 멤버 id)은 그대로: room-team에는 id가 없으니 서로 섞이지 않음
-- ============================================================
drop policy if exists chat_room_insert on storage.objects;
create policy chat_room_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and (storage.foldername(name))[1] = 'room-team' and public.is_active() and not public.is_guest());
drop policy if exists chat_room_select on storage.objects;
create policy chat_room_select on storage.objects for select to authenticated
  using (bucket_id = 'chat' and (storage.foldername(name))[1] = 'room-team' and public.is_active() and not public.is_guest());
drop policy if exists chat_room_delete on storage.objects;
create policy chat_room_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and (storage.foldername(name))[1] = 'room-team' and public.is_active() and not public.is_guest());

-- ============================================================
-- 24) 공유 드라이브: 폴더·파일별 공유 범위 (v1.73.0, 다시 실행해도 안전)
--     · 드라이브 기록(dfolders·dfiles)의 vis = { "k": "team" | "project" | "members" | "me", "p": 프로젝트 이름, "m": [멤버 id들] }
--       vis가 없으면 팀 전체(v1.72.9 이전 기록). 앱이 폴더 범위를 바꿀 때 "따로 지정"이 아닌 안의 것도 같은 값으로 적어 둠
--       (서버는 상속을 따로 계산하지 않음).
--     · 나만: 올린 사람만. 특정 멤버: 그 멤버들과 올린 사람. 프로젝트 멤버만: 그 프로젝트의 멤버(멤버가 비었으면 팀 전체)와 올린 사람.
--     · 관리자는 전부 봄(예전과 같음). 단기 작업자는 드라이브를 못 봄(예전과 같음).
--     · 작은 파일 알맹이(저장소 drive)도 같은 규칙: 기록을 볼 수 있는 사람만 받음. 기록이 없는 옛 알맹이는 예전처럼 정식 멤버 누구나.
--     · 바깥 공유 링크는 팀 전체 파일만 만들고 열 수 있음(drive_link).
-- ============================================================
create or replace function public.drive_vis_ok(p_space uuid, p_col text, p_data jsonb, p_by uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select case
    when p_col not in ('dfiles', 'dfolders') then true
    when p_by = auth.uid() then true
    when coalesce(p_data->'vis'->>'k', 'team') = 'me' then false
    when p_data->'vis'->>'k' = 'members' then coalesce((public.my_member())::text, '') in (select jsonb_array_elements_text(coalesce(p_data->'vis'->'m', '[]'::jsonb)))
    when p_data->'vis'->>'k' = 'project' then exists (
      select 1 from public.space_items pr
      where pr.space = p_space and pr.col = 'projects' and not pr.deleted and pr.data->>'name' = p_data->'vis'->>'p'
        and (jsonb_array_length(public.proj_members(pr.data)) = 0 or public.proj_members(pr.data) ? coalesce((public.my_member())::text, '')))
    else true end
$$;
revoke all on function public.drive_vis_ok(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.drive_vis_ok(uuid, text, jsonb, uuid) to authenticated;

-- 기존 읽기 규칙에 드라이브 범위를 더함 (관리자·단기 작업자 분기는 그대로)
create or replace function public.sitem_sees(p_space uuid, p_col text, p_data jsonb, p_by uuid) returns boolean
language sql security definer set search_path = public stable as $$
  select case
    when public.is_guest() then public.guest_sees(p_col, p_data) or (p_col = 'gripes' and p_by = auth.uid())
    when public.is_admin() then true
    when p_col in ('gripes', 'uselogs') then p_by = auth.uid()
    else public.project_ok(p_space, p_col, p_data) and public.drive_vis_ok(p_space, p_col, p_data, p_by) end
$$;

-- 바깥 공유 링크는 팀 전체 파일만 (나만·특정 멤버·프로젝트 파일은 링크를 열어도 안 줌)
create or replace function public.drive_link(p_id text, p_key text) returns json
language sql security definer set search_path = public stable as $$
  select json_build_object('path', f.data->>'path', 'name', f.data->>'name', 'type', f.data->>'type', 'size', f.data->>'size', 'exp', l.data->>'exp')
  from public.space_items l join public.space_items f on f.space = l.space and f.id = l.data->>'file'
  where l.id = p_id and l.col = 'dlinks' and not l.deleted
    and length(coalesce(p_key, '')) >= 24 and l.data->>'key' = p_key
    and l.data->>'exp' > to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS')
    and f.col = 'dfiles' and not f.deleted and f.data->>'store' = 'r2'
    and coalesce(f.data->'vis'->>'k', 'team') = 'team'
  limit 1
$$;
grant execute on function public.drive_link(text, text) to anon, authenticated;

-- 이 알맹이의 기록이 있는지 (정의자 권한: 정책 안에서 읽기 규칙에 걸러져 '없음'으로 보이는 일을 막음)
create or replace function public.drive_path_known(p_name text) returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.space_items i where i.col = 'dfiles' and i.data->>'path' = p_name)
$$;
revoke all on function public.drive_path_known(text) from public, anon;
grant execute on function public.drive_path_known(text) to authenticated;
-- 작은 파일 알맹이 읽기: 그 파일 기록을 내가 볼 수 있을 때만 (기록이 전혀 없는 옛 알맹이는 예전처럼)
drop policy if exists drive_select on storage.objects;
create policy drive_select on storage.objects for select to authenticated
  using (bucket_id = 'drive' and public.is_active() and not public.is_guest() and (
    public.is_admin()
    or exists (
      select 1 from public.space_items i
      where i.col = 'dfiles' and not i.deleted and i.data->>'path' = storage.objects.name
        and public.is_member(i.space) and public.sitem_sees(i.space, i.col, i.data, i."by"))
    or not public.drive_path_known(storage.objects.name)));

-- ─────────────────────────────────────────────
-- 25) 아이디·비밀번호 회원가입 + PM 입사 승인 (v1.85.0, 다시 실행해도 안전)
--
-- 가입하는 사람
--   앱에서 아이디·비밀번호·이름·영어 이름·연락처·메일·주소를 적고 "입사 신청" → 로그인 계정이 만들어지고 지원서가 PM에게 감.
--   승인 전에는 아무 기록도 못 봄(지금의 멤버 확인 규칙 is_active가 그대로 막음). "PM 승인을 기다리고 있어요" 화면만 보임.
-- PM
--   앱 관리 › 입사 신청에서 승인(역할 고름) 또는 거절. 승인하면 팀 공간에 들어가고, 인맥·연락처에 "우리 팀"으로 보임.
-- 보이는 범위
--   이름·영어 이름·연락처·메일은 멤버끼리 보임. 집 주소는 본인과 PM만.
-- 지금 멤버(하진·민서·서연)
--   로그인한 채로 설정에서 아이디·비밀번호를 한 번 정하면, 그다음부터 아이디로 들어옴. 그때 멤버 코드는 지워져서 코드로는 못 들어옴.
--   기록은 그대로(같은 로그인 계정을 계속 씀).
-- 아이디로 로그인
--   로그인 계정의 메일 칸은 사람이 보지 않는 주소(u-아이디@members.hajin.example.com)를 씀. 진짜 메일은 members.email에만.
--   비밀번호는 Supabase 로그인이 직접 들고 있음(이 표에는 안 남음). 틀린 비밀번호를 여러 번 넣으면 Supabase가 막음.

-- 표에 칸 더하기
alter table public.members alter column code drop not null;   -- 아이디로 들어오는 사람은 멤버 코드가 없음
alter table public.members add column if not exists login_id text;
alter table public.members add column if not exists name_en text not null default '';
alter table public.members add column if not exists phone text not null default '';
alter table public.members add column if not exists email text not null default '';
alter table public.members add column if not exists address text not null default '';
alter table public.members add column if not exists status text not null default 'active';
alter table public.members add column if not exists applied_at timestamptz;
alter table public.members add column if not exists decided_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'members_login_id_key') then
    alter table public.members add constraint members_login_id_key unique (login_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'members_login_id_chk') then
    alter table public.members add constraint members_login_id_chk check (login_id is null or login_id ~ '^[a-z0-9_]{4,20}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'members_status_chk') then
    alter table public.members add constraint members_status_chk check (status in ('pending', 'active', 'rejected'));
  end if;
end $$;

-- 아이디 → 로그인 메일 주소. 로그인 화면이 씀(로그인 전이라 anon도 부름)
-- 없는 아이디여도 같은 모양의 주소를 돌려줘서 "있는 아이디인지"를 알려 주지 않음
create or replace function public.login_email(p_login text) returns text
language sql security definer set search_path = public stable as $$
  select coalesce(
    (select u.email from public.members m join auth.users u on u.id = m.user_id where m.login_id = lower(trim(p_login)) limit 1),
    'u-' || lower(trim(p_login)) || '@members.hajin.example.com')
$$;
revoke all on function public.login_email(text) from public;
grant execute on function public.login_email(text) to anon, authenticated;

-- 입사 신청: 방금 만든 로그인 계정으로 지원서를 냄. 승인 전까지는 active = false
create or replace function public.apply_member(p_login text, p_name text, p_name_en text, p_phone text, p_email text, p_address text) returns json
language plpgsql security definer set search_path = public as $$
declare m public.members; l text := lower(trim(p_login)); n int;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if l !~ '^[a-z0-9_]{4,20}$' then raise exception '아이디는 영어 소문자·숫자·_로 4~20자예요'; end if;
  if (select email from auth.users where id = auth.uid()) <> 'u-' || l || '@members.hajin.example.com' then raise exception '아이디가 로그인 계정과 달라요'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception '이름을 적어 주세요'; end if;
  if char_length(coalesce(p_name,'') || coalesce(p_name_en,'') || coalesce(p_phone,'') || coalesce(p_email,'') || coalesce(p_address,'')) > 400 then raise exception '너무 길어요'; end if;
  select * into m from public.members where user_id = auth.uid();
  if m.id is not null and m.status <> 'pending' then raise exception '이미 처리된 신청이에요'; end if;
  select count(*) into n from public.members where status = 'pending';
  if m.id is null and n >= 30 then raise exception '입사 신청이 많이 밀려 있어요. PM에게 먼저 말해 주세요'; end if;
  if m.id is null then
    insert into public.members (login_id, name, name_en, phone, email, address, role, active, status, applied_at, user_id, kind)
      values (l, trim(p_name), trim(coalesce(p_name_en,'')), trim(coalesce(p_phone,'')), trim(coalesce(p_email,'')), trim(coalesce(p_address,'')), '', false, 'pending', now(), auth.uid(), 'member')
      returning * into m;
  else
    update public.members set name = trim(p_name), name_en = trim(coalesce(p_name_en,'')), phone = trim(coalesce(p_phone,'')), email = trim(coalesce(p_email,'')), address = trim(coalesce(p_address,'')), applied_at = now()
      where id = m.id returning * into m;
  end if;
  return json_build_object('id', m.id, 'status', m.status);
end $$;
revoke all on function public.apply_member(text, text, text, text, text, text) from public, anon;
grant execute on function public.apply_member(text, text, text, text, text, text) to authenticated;

-- 내 상태: 아이디로 로그인한 뒤 앱이 부름. 승인됐으면 멤버 정보(코드 로그인의 claim_member와 같은 모양), 아니면 신청 상태만
create or replace function public.my_application() returns json
language sql security definer set search_path = public stable as $$
  select json_build_object('id', id, 'status', status, 'name', name, 'applied_at', applied_at, 'login_id', login_id,
    'role', role, 'is_admin', is_admin and kind = 'member', 'gmail', gmail, 'kind', kind, 'until', until, 'projects', to_json(projects),
    'live', public.member_live(active, until))
  from public.members where user_id = auth.uid() limit 1
$$;
revoke all on function public.my_application() from public, anon;
grant execute on function public.my_application() to authenticated;

-- PM: 입사 신청 목록 (주소까지 보임)
create or replace function public.list_applicants() returns setof json
language sql security definer set search_path = public stable as $$
  select json_build_object('id', id, 'login_id', login_id, 'name', name, 'name_en', name_en, 'phone', phone, 'email', email, 'address', address, 'applied_at', applied_at)
  from public.members where status = 'pending' and public.is_admin() order by applied_at
$$;
revoke all on function public.list_applicants() from public, anon;
grant execute on function public.list_applicants() to authenticated;

-- PM: 승인(역할을 정함) 또는 거절. 승인하면 기본 팀 공간에 넣음
create or replace function public.decide_member(p_id uuid, p_ok boolean, p_role text default '') returns json
language plpgsql security definer set search_path = public as $$
declare m public.members; s record;
begin
  if not public.is_admin() then raise exception 'PM만 할 수 있어요'; end if;
  update public.members set status = case when p_ok then 'active' else 'rejected' end, active = p_ok, role = case when p_ok then coalesce(p_role, '') else role end, decided_at = now()
    where id = p_id and status = 'pending' returning * into m;
  if m.id is null then raise exception '이미 처리했거나 없는 신청이에요'; end if;
  if p_ok and m.user_id is not null then
    for s in select id from public.spaces where is_main loop
      insert into public.space_members (space, user_id, name) values (s.id, m.user_id, m.name)
        on conflict (space, user_id) do update set name = excluded.name;
    end loop;
  end if;
  return json_build_object('id', m.id, 'status', m.status, 'name', m.name);
end $$;
revoke all on function public.decide_member(uuid, boolean, text) from public, anon;
grant execute on function public.decide_member(uuid, boolean, text) to authenticated;

-- 지금 멤버가 아이디로 바꾸기: 아이디를 정하고(비밀번호는 앱이 Supabase 로그인에 바로 바꿈), 멤버 코드는 지움
create or replace function public.set_my_login(p_login text) returns json
language plpgsql security definer set search_path = public as $$
declare m public.members; l text := lower(trim(p_login));
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if l !~ '^[a-z0-9_]{4,20}$' then raise exception '아이디는 영어 소문자·숫자·_로 4~20자예요'; end if;
  if exists (select 1 from public.members where login_id = l and user_id is distinct from auth.uid()) then raise exception '이미 쓰는 아이디예요'; end if;
  update public.members set login_id = l, code = null where user_id = auth.uid() and public.member_live(active, until) returning * into m;
  if m.id is null then raise exception '멤버만 할 수 있어요'; end if;
  return json_build_object('id', m.id, 'login_id', m.login_id);
end $$;
revoke all on function public.set_my_login(text) from public, anon;
grant execute on function public.set_my_login(text) to authenticated;

-- 내 연락처 고치기 (이름은 PM이 정함)
create or replace function public.save_my_profile(p_name_en text, p_phone text, p_email text, p_address text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if char_length(coalesce(p_name_en,'') || coalesce(p_phone,'') || coalesce(p_email,'') || coalesce(p_address,'')) > 400 then raise exception '너무 길어요'; end if;
  update public.members set name_en = trim(coalesce(p_name_en,'')), phone = trim(coalesce(p_phone,'')), email = trim(coalesce(p_email,'')), address = trim(coalesce(p_address,''))
    where user_id = auth.uid() and public.member_live(active, until);
  return found;
end $$;
revoke all on function public.save_my_profile(text, text, text, text) from public, anon;
grant execute on function public.save_my_profile(text, text, text, text) to authenticated;

-- 명단: 영어 이름·연락처·메일을 더함(단기 작업자에게는 안 보임). 집 주소는 본인과 PM만. 승인 전·거절된 사람은 명단에 안 나옴
create or replace function public.list_members() returns setof json
language sql security definer set search_path = public stable as $$
  select json_build_object('id', id, 'name', name, 'role', role, 'gmail', case when public.is_guest() then '' else gmail end,
    'is_admin', is_admin and kind = 'member', 'active', active,
    'joined', user_id is not null, 'user_id', user_id, 'code', case when public.is_admin() then code else null end,
    'color', color, 'avatar', avatar, 'kind', kind, 'until', until, 'projects', to_json(projects),
    'ended', not public.member_live(active, until),
    'login_id', case when public.is_admin() or user_id = auth.uid() then login_id else null end,
    'name_en', name_en,
    'phone', case when public.is_guest() then '' else phone end,
    'email', case when public.is_guest() then '' else email end,
    'address', case when public.is_admin() or user_id = auth.uid() then address else null end)
  from public.members
  where public.is_active() and status = 'active'
  order by is_admin desc, kind desc, created_at
$$;

-- PM이 멤버를 고칠 때: 아이디로 들어오는 사람은 비밀번호를 건드리지 않음(예전에는 저장할 때마다 코드로 비밀번호를 다시 만들었음)
create or replace function public.admin_save_member(p_id uuid, p_code text, p_name text, p_role text, p_gmail text, p_is_admin boolean, p_active boolean,
  p_kind text default null, p_until date default null, p_projects text[] default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare m public.members; c text := nullif(upper(trim(coalesce(p_code, ''))), ''); k text;
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있어요'; end if;
  if p_id is null then
    if c is null then raise exception '멤버 코드를 적어 주세요 (아이디로 들어올 사람은 앱에서 입사 신청을 하면 돼요)'; end if;
    k := coalesce(p_kind, 'member');
    insert into public.members (code, name, role, gmail, is_admin, active, kind, until, projects)
      values (c, p_name, coalesce(p_role,''), coalesce(p_gmail,''), coalesce(p_is_admin,false) and k = 'member', coalesce(p_active,true), k, p_until, coalesce(p_projects, '{}')) returning * into m;
  else
    select kind into k from public.members where id = p_id; k := coalesce(p_kind, k, 'member');
    update public.members set code = case when login_id is not null then null else c end, name = p_name, role = coalesce(p_role,''), gmail = coalesce(p_gmail,''),
        is_admin = coalesce(p_is_admin,false) and k = 'member', active = coalesce(p_active,true), kind = k,
        until = case when p_kind is null then until else p_until end,
        projects = coalesce(p_projects, projects)
      where id = p_id returning * into m;
    if m.user_id is not null then
      if m.login_id is null and m.code is not null then   -- 아직 코드로 들어오는 사람만
        update auth.users set encrypted_password = extensions.crypt('hj-' || m.code || '-' || substr(m.id::text, 1, 8), extensions.gen_salt('bf')) where id = m.user_id;
      end if;
      update public.space_members set name = m.name where user_id = m.user_id;
    end if;
    if not m.active and m.user_id is not null then delete from public.space_members where user_id = m.user_id; end if;
  end if;
  return json_build_object('id', m.id, 'code', m.code, 'name', m.name);
end $$;
revoke all on function public.admin_save_member(uuid, text, text, text, text, boolean, boolean, text, date, text[]) from public, anon;
grant execute on function public.admin_save_member(uuid, text, text, text, text, boolean, boolean, text, date, text[]) to authenticated;

-- ============================================================
-- 26) 웹사이트(somer-studio.com) 방문 통계 → 앱 관리 › 인사이트 (v1.94.0, 다시 실행해도 안전)
--   사이트가 페이지를 떠날 때 한 줄을 보냄(site_hit). 표는 아무도 직접 못 읽고 못 씀.
--   읽기는 관리자만 site_visits_list(일 수)로. IP·이름은 모으지 않음(누군지 모르는 방문 번호만). 1년 지난 줄은 매일 지움.
-- ============================================================
create table if not exists public.site_visits (
  id bigserial primary key,
  at timestamptz not null default now(),
  vid text not null,          -- 기기마다 무작위 번호(사이트 localStorage)
  sid text not null,          -- 한 번 들어와서 나갈 때까지
  first boolean not null default false,
  path text not null,
  ref text not null default '',
  sec int not null default 0,
  clicks text[] not null default '{}',
  seen text[] not null default '{}', -- 한 쪽짜리 사이트라 본 구역(section id)
  dev text not null default '',
  lang text not null default ''
);
alter table public.site_visits add column if not exists seen text[] not null default '{}';
create index if not exists site_visits_at on public.site_visits (at desc);
alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;
/* 브라우저 sendBeacon이 text/plain 글 하나로 부름(미리 묻기 없이 가는 요청). 길이·값을 잘라서만 넣음 */
create or replace function public.site_hit(text) returns void
language plpgsql security definer set search_path = public as $$
declare d jsonb; c text[]; sn text[];
begin
  if length($1) > 4000 then return; end if;
  begin d := $1::jsonb; exception when others then return; end;
  if jsonb_typeof(d) <> 'object' or coalesce(d->>'vid','') = '' or coalesce(d->>'path','') = '' then return; end if;
  select coalesce(array_agg(left(x, 60)), '{}') into c from (select jsonb_array_elements_text(case when jsonb_typeof(d->'clicks') = 'array' then d->'clicks' else '[]'::jsonb end) x limit 30) t;
  select coalesce(array_agg(left(x, 40)), '{}') into sn from (select jsonb_array_elements_text(case when jsonb_typeof(d->'seen') = 'array' then d->'seen' else '[]'::jsonb end) x limit 20) t;
  insert into public.site_visits (vid, sid, first, path, ref, sec, clicks, seen, dev, lang)
  values (left(d->>'vid', 40), left(coalesce(d->>'sid',''), 40), coalesce((d->>'first')::boolean, false), left(d->>'path', 200), left(coalesce(d->>'ref',''), 200),
          greatest(0, least(86400, coalesce((d->>'sec')::numeric, 0)::int)), c, sn, left(coalesce(d->>'dev',''), 20), left(coalesce(d->>'lang',''), 10));
exception when others then return;
end $$;
revoke all on function public.site_hit(text) from public;
grant execute on function public.site_hit(text) to anon, authenticated;
create or replace function public.site_visits_list(p_days int default 30) returns setof public.site_visits
language sql security definer set search_path = public stable as $$
  select * from public.site_visits where public.is_admin() and at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 400)) order by at desc limit 50000
$$;
revoke all on function public.site_visits_list(int) from public, anon;
grant execute on function public.site_visits_list(int) to authenticated;
select cron.unschedule('somer-site-clean') where exists (select 1 from cron.job where jobname = 'somer-site-clean');
select cron.schedule('somer-site-clean', '23 4 * * *', $$delete from public.site_visits where at < now() - interval '365 days'$$);

-- ============================================================
-- 27) 구글(지메일)로 가입·로그인 (v1.101.0, 다시 실행해도 안전)
--   앱 첫 화면 [구글로 계속하기] → 처음 온 사람은 신청서(이름·영어 이름·연락처·메일·주소)를 적어 입사 신청 → PM 승인 뒤 들어옴. 멤버는 바로 들어옴.
--   지금 멤버는 원래 방법으로 들어와 설정 › 동기화에서 [구글 계정 연결]을 한 번 누르면, 다음부터 구글 버튼으로 같은 기록에 들어옴.
--   이 SQL 말고 Supabase 화면에서 켤 것(PM이 직접):
--     Authentication › Sign In / Providers › Google 켜기, Client IDs에 앱의 구글 클라이언트 ID(js/config.js GOOGLE_CLIENT_ID)
--     Authentication › Sign In / Providers › Allow manual linking 켜기 (지금 멤버의 [구글 계정 연결]에 필요)
--   구글 클라우드 › OAuth 동의 화면이 '테스트'면 테스트 사용자로 넣은 지메일만 들어옴. 팀원 누구나 쓰려면 '앱 게시'.
-- ============================================================
drop function if exists public.apply_member_google(text);
create or replace function public.apply_member_google(p_name text default '', p_name_en text default '', p_phone text default '', p_email text default '', p_address text default '') returns json
language plpgsql security definer set search_path = public as $$
declare m public.members; mail text; nm text; n int;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select lower(coalesce(i.identity_data->>'email', '')) into mail from auth.identities i where i.user_id = auth.uid() and i.provider = 'google' limit 1;
  if coalesce(mail, '') = '' then raise exception '구글로 들어온 계정만 할 수 있어요'; end if;
  select * into m from public.members where user_id = auth.uid();
  if m.id is not null then return json_build_object('id', m.id, 'status', m.status); end if;
  if exists (select 1 from public.members where status = 'active' and user_id is not null and lower(trim(gmail)) = mail) then
    return json_build_object('status', 'member_gmail');   -- 지금 멤버의 지메일: 신청하지 않음(앱이 drop_google_signup으로 방금 생긴 로그인을 지움)
  end if;
  if char_length(coalesce(p_name,'') || coalesce(p_name_en,'') || coalesce(p_phone,'') || coalesce(p_email,'') || coalesce(p_address,'')) > 400 then raise exception '너무 길어요'; end if;
  select count(*) into n from public.members where status = 'pending';
  if n >= 30 then raise exception '입사 신청이 많이 밀려 있어요. PM에게 먼저 말해 주세요'; end if;
  nm := left(coalesce(nullif(trim(p_name), ''), nullif(trim((select raw_user_meta_data->>'full_name' from auth.users where id = auth.uid())), ''), split_part(mail, '@', 1)), 40);
  insert into public.members (login_id, name, name_en, phone, email, address, gmail, role, active, status, applied_at, user_id, kind)
    values (null, nm, trim(coalesce(p_name_en,'')), trim(coalesce(p_phone,'')), coalesce(nullif(trim(p_email), ''), mail), trim(coalesce(p_address,'')), mail, '', false, 'pending', now(), auth.uid(), 'member')
    returning * into m;
  return json_build_object('id', m.id, 'status', m.status);
end $$;
revoke all on function public.apply_member_google(text, text, text, text, text) from public, anon;
grant execute on function public.apply_member_google(text, text, text, text, text) to authenticated;

-- 구글로 처음 들어왔다가 "이미 멤버예요"를 고르거나 창을 닫으면: 방금 생긴 빈 로그인을 지움(그래야 나중에 [구글 계정 연결]이 됨).
-- 멤버 줄이 있거나 구글 말고 다른 로그인이 붙어 있으면 아무것도 안 지움
create or replace function public.drop_google_signup() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then return false; end if;
  if not exists (select 1 from auth.identities where user_id = auth.uid() and provider = 'google') then return false; end if;
  if exists (select 1 from auth.identities where user_id = auth.uid() and provider <> 'google') then return false; end if;
  delete from auth.users where id = auth.uid();
  return true;
end $$;
revoke all on function public.drop_google_signup() from public, anon;
grant execute on function public.drop_google_signup() to authenticated;

-- ============================================================
-- 28) 이메일·비밀번호로 가입·로그인 + 비밀번호 찾기 메일 (v1.102.0, 다시 실행해도 안전)
--   12/06 하진: "이메일로 가입하자, 비번 찾기 메일로 해야 하니까", "지금 멤버는 내가 정해 줄게, 입력하면 바로 로그인되게".
--   새 사람: 이메일·비밀번호·이름·영어 이름·연락처·주소로 입사 신청 → PM 승인 → 이메일로 들어옴.
--   지금 멤버: PM이 앱 관리 › 멤버 › [이메일·비번]으로 정해 주면 바로 들어옴. 이미 들어온 적 있는 멤버는 같은 로그인 계정의
--     메일·비밀번호만 바꿔서 기록이 그대로임(멤버 코드는 지워짐). 한 번도 안 들어온 멤버는 로그인 계정을 새로 만들어 붙임.
--   비밀번호 찾기: 앱 첫 화면 [비밀번호를 잊었어요] → Supabase가 메일을 보냄 → reset.html에서 새 비밀번호.
--   Supabase 화면에서 할 것(PM이 직접):
--     Authentication › URL Configuration › Redirect URLs에 https://hchishj-alt.github.io/hajin-assistant/reset.html 추가
--     Authentication › Emails › SMTP Settings: 기본 메일은 Supabase 팀원 주소로만 가서, 멤버에게 메일이 가려면 SMTP(예: 지메일 앱 비밀번호)를 넣어야 함
-- ============================================================
drop function if exists public.admin_set_login(uuid, text, text);
create or replace function public.admin_set_login(p_id uuid, p_email text, p_password text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare m public.members; e text := lower(trim(p_email)); uid uuid; s record;
begin
  if not public.is_admin() then raise exception 'PM만 할 수 있어요'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 120 then raise exception '이메일 주소를 확인해 주세요'; end if;
  if e like '%@members.hajin.example.com' then raise exception '이메일 주소를 확인해 주세요'; end if;
  if char_length(coalesce(p_password, '')) < 6 or char_length(p_password) > 72 then raise exception '비밀번호는 6자 이상으로 정해 주세요'; end if;
  select * into m from public.members where id = p_id;
  if m.id is null then raise exception '없는 멤버예요'; end if;
  uid := m.user_id;
  if uid is not null and not exists (select 1 from auth.users where id = uid) then uid := null; end if;
  if exists (select 1 from auth.users where lower(email) = e and id is distinct from uid) then raise exception '이미 다른 계정이 쓰는 이메일이에요'; end if;
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', e, extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', e, 'email_verified', true), 'email', now(), now(), now());
    update public.members set user_id = uid where id = m.id;
    if m.active then
      for s in select id from public.spaces where is_main loop
        insert into public.space_members (space, user_id, name) values (s.id, uid, m.name) on conflict (space, user_id) do update set name = excluded.name;
      end loop;
    end if;
  else
    update auth.users set email = e, email_confirmed_at = coalesce(email_confirmed_at, now()), encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = uid;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', e) where user_id = uid and provider = 'email';
  end if;
  update public.members set code = null, email = case when coalesce(email, '') = '' then e else email end where id = m.id returning * into m;
  return json_build_object('id', m.id, 'email', e);
end $$;
revoke all on function public.admin_set_login(uuid, text, text) from public, anon;
grant execute on function public.admin_set_login(uuid, text, text) to authenticated;

-- 새 사람: 방금 이메일로 만든 로그인 계정으로 지원서를 냄 (아이디 없음, 메일이 곧 로그인)
create or replace function public.apply_member_email(p_name text, p_name_en text, p_phone text, p_address text) returns json
language plpgsql security definer set search_path = public as $$
declare m public.members; e text; n int;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select lower(email) into e from auth.users where id = auth.uid();
  if coalesce(e, '') = '' or e like '%@members.hajin.example.com' then raise exception '이메일로 만든 계정만 할 수 있어요'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception '이름을 적어 주세요'; end if;
  if char_length(coalesce(p_name,'') || coalesce(p_name_en,'') || coalesce(p_phone,'') || coalesce(p_address,'')) > 400 then raise exception '너무 길어요'; end if;
  select * into m from public.members where user_id = auth.uid();
  if m.id is not null and m.status <> 'pending' then raise exception '이미 처리된 신청이에요'; end if;
  select count(*) into n from public.members where status = 'pending';
  if m.id is null and n >= 30 then raise exception '입사 신청이 많이 밀려 있어요. PM에게 먼저 말해 주세요'; end if;
  if m.id is null then
    insert into public.members (login_id, name, name_en, phone, email, address, role, active, status, applied_at, user_id, kind)
      values (null, trim(p_name), trim(coalesce(p_name_en,'')), trim(coalesce(p_phone,'')), e, trim(coalesce(p_address,'')), '', false, 'pending', now(), auth.uid(), 'member')
      returning * into m;
  else
    update public.members set name = trim(p_name), name_en = trim(coalesce(p_name_en,'')), phone = trim(coalesce(p_phone,'')), email = e, address = trim(coalesce(p_address,'')), applied_at = now()
      where id = m.id returning * into m;
  end if;
  return json_build_object('id', m.id, 'status', m.status);
end $$;
revoke all on function public.apply_member_email(text, text, text, text) from public, anon;
grant execute on function public.apply_member_email(text, text, text, text) to authenticated;

-- 지금 멤버가 스스로 이메일로 바꾸기(비밀번호는 앱이 Supabase 로그인에 바로 바꿈). 멤버 코드는 지움
create or replace function public.set_my_email(p_email text) returns json
language plpgsql security definer set search_path = public as $$
declare m public.members; e text := lower(trim(p_email));
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 120 or e like '%@members.hajin.example.com' then raise exception '이메일 주소를 확인해 주세요'; end if;
  if exists (select 1 from auth.users where lower(email) = e and id <> auth.uid()) then raise exception '이미 다른 계정이 쓰는 이메일이에요'; end if;
  select * into m from public.members where user_id = auth.uid() and public.member_live(active, until);
  if m.id is null then raise exception '멤버만 할 수 있어요'; end if;
  update auth.users set email = e, email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = auth.uid();
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', e) where user_id = auth.uid() and provider = 'email';
  update public.members set code = null, email = case when coalesce(email, '') = '' then e else email end where id = m.id;
  return json_build_object('id', m.id, 'email', e);
end $$;
revoke all on function public.set_my_email(text) from public, anon;
grant execute on function public.set_my_email(text) to authenticated;

-- 드라이브 공유 범위 시험 (v1.73.0). 실행: 빈 데이터베이스에 stub.sql → setup.sql → 이 파일
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
\set D '00000000-0000-0000-0000-00000000000d'
insert into auth.users (id, email) values (:'A','a'),(:'B','b'),(:'C','c'),(:'D','d');
insert into public.members (code, name, role, is_admin, user_id) values ('ADM11','관리자','PM',true,:'A'), ('MEM22','둘째','아트',false,:'B'), ('YY8YY','셋째','서기',false,:'C');
insert into public.members (code, name, role, user_id, kind, until, projects) values ('GST33','단기','제작',:'D','guest',(now() at time zone 'Asia/Seoul')::date + 5, '{비밀 일}');
insert into public.space_members (space, user_id, name) select s.id, u.id, 'x' from public.spaces s, auth.users u where s.is_main;
select set_config('t.sp', (select id::text from public.spaces where is_main), false);
select set_config('t.b', (select id::text from public.members where name = '둘째'), false);
select set_config('t.c', (select id::text from public.members where name = '셋째'), false);

-- 기록 (올린 사람 B로 넣음: 서버가 by를 로그인한 사람으로 적음)
select set_config('request.jwt.claim.sub', :'B', false);
insert into public.space_items (space, id, col, data, "by", updated_at) values
  ((select id from public.spaces where is_main), 'pjP', 'projects', jsonb_build_object('name', 'P', 'members', jsonb_build_array(current_setting('t.b'))), :'B', now()),
  ((select id from public.spaces where is_main), 'f1', 'dfiles', '{"name":"나만.pdf","path":"p/f1","size":10,"vis":{"k":"me"}}', :'B', now()),
  ((select id from public.spaces where is_main), 'f2', 'dfiles', jsonb_build_object('name','특정.pdf','path','p/f2','size',10,'vis', jsonb_build_object('k','members','m', jsonb_build_array(current_setting('t.c')))), :'B', now()),
  ((select id from public.spaces where is_main), 'f3', 'dfiles', '{"name":"팀.pdf","path":"p/f3","size":10,"vis":{"k":"team"}}', :'B', now()),
  ((select id from public.spaces where is_main), 'f4', 'dfiles', '{"name":"프로젝트.pdf","path":"p/f4","size":10,"vis":{"k":"project","p":"P"}}', :'B', now()),
  ((select id from public.spaces where is_main), 'f5', 'dfiles', '{"name":"큰.mp4","path":"r/f5","size":100,"store":"r2","vis":{"k":"team"}}', :'B', now()),
  ((select id from public.spaces where is_main), 'f6', 'dfiles', '{"name":"큰나만.mp4","path":"r/f6","size":100,"store":"r2","vis":{"k":"me"}}', :'B', now()),
  ((select id from public.spaces where is_main), 'l5', 'dlinks', '{"file":"f5","key":"0123456789abcdef0123456789abcdef","exp":"2099-01-01T00:00:00"}', :'B', now()),
  ((select id from public.spaces where is_main), 'l6', 'dlinks', '{"file":"f6","key":"fedcba9876543210fedcba9876543210","exp":"2099-01-01T00:00:00"}', :'B', now());
grant usage on schema storage to authenticated; grant select on storage.objects to authenticated;
insert into storage.objects (bucket_id, name, owner) values ('drive','p/f1',:'B'),('drive','p/f2',:'B'),('drive','p/f3',:'B'),('drive','p/f4',:'B'),('drive','orphan/x',:'B');

set role authenticated;
select set_config('request.jwt.claim.sub', :'B', false);
select 'B 올린사람 f1 f2 f3 f4 (기대 1 1 1 1)', string_agg(case when exists (select 1 from public.space_items i where i.id=x and public.sitem_sees(i.space,i.col,i.data,i."by")) then '1' else '0' end, ' ') from unnest(array['f1','f2','f3','f4']) x;
select set_config('request.jwt.claim.sub', :'C', false);
select 'C 셋째 f1 f2 f3 f4 (기대 0 1 1 0)', string_agg(case when exists (select 1 from public.space_items i where i.id=x and public.sitem_sees(i.space,i.col,i.data,i."by")) then '1' else '0' end, ' ') from unnest(array['f1','f2','f3','f4']) x;
select 'C 셋째 바깥 링크 f5 f6 (기대 1 0)', (select (drive_link('l5','0123456789abcdef0123456789abcdef') is not null)::int), (select (drive_link('l6','fedcba9876543210fedcba9876543210') is not null)::int);
select 'C 셋째 storage p/f1 p/f2 p/f3 p/f4 orphan (기대 0 1 1 0 1)', string_agg(case when exists (select 1 from storage.objects o where o.name = x) then '1' else '0' end, ' ') from unnest(array['p/f1','p/f2','p/f3','p/f4','orphan/x']) x;
select set_config('request.jwt.claim.sub', :'A', false);
select 'A 관리자 f1 f2 f3 f4 (기대 1 1 1 1)', string_agg(case when exists (select 1 from public.space_items i where i.id=x and public.sitem_sees(i.space,i.col,i.data,i."by")) then '1' else '0' end, ' ') from unnest(array['f1','f2','f3','f4']) x;
select set_config('request.jwt.claim.sub', :'D', false);
select 'D 단기 f1 f3 (기대 0 0)', string_agg(case when exists (select 1 from public.space_items i where i.id=x and public.sitem_sees(i.space,i.col,i.data,i."by")) then '1' else '0' end, ' ') from unnest(array['f1','f3']) x;

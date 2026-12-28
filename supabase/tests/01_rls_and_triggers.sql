\set ON_ERROR_STOP 0
grant select,insert,update,delete on public.collections, public.items to authenticated;
grant usage on sequence public.change_rev to authenticated;
insert into auth.users values ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222');
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into collections(id,name) values ('aaaaaaaa-0000-0000-0000-000000000001','A');
insert into collections(id,name,parent_id) values ('aaaaaaaa-0000-0000-0000-000000000002','A child','aaaaaaaa-0000-0000-0000-000000000001');
insert into items(type,url,title,collection_id,media_path) values ('link','https://x.com','x','aaaaaaaa-0000-0000-0000-000000000001',null);
select 'T1 rev set', rev>0 from items;
insert into items(type,title) values ('link','no url');                                   -- expect fail
insert into items(type,url,title) values ('link','javascript:alert(1)','x');               -- expect fail
insert into items(type,title,media_path) values ('image','img','22222222-2222-2222-2222-222222222222/x.jpg'); -- expect fail: path not own
select max(rev) as r0 from items \gset
update items set title='y';
select 'T2 rev bumped', rev > :r0 from items;
update collections set deleted_at=now() where name='A';
select 'T3 item released', collection_id is null from items;
select 'T3 child released', parent_id is null from collections where name='A child';
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select 'T4 user2 sees', count(*) from items;
update items set title='hacked'; 
select 'T4 user2 updated rows (0 ok)';
insert into items(type,url,title,collection_id) values ('link','https://y.com','y','aaaaaaaa-0000-0000-0000-000000000002'); -- expect fail: foreign collection
insert into items(user_id,type,url,title) values ('11111111-1111-1111-1111-111111111111','link','https://y.com','spoof'); -- expect fail
insert into collections(name,parent_id) values ('B','aaaaaaaa-0000-0000-0000-000000000002'); -- expect fail
insert into items(type,url,title) values ('link','https://y.com','mine');
update items set user_id='11111111-1111-1111-1111-111111111111';
select 'T5 owner immutable', user_id='22222222-2222-2222-2222-222222222222' from items;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select 'T6 user1 count', count(*), bool_and(title='y') from items;
update items set note='progress dots feel light';
select 'T7 note saved', bool_and(note='progress dots feel light') from items;
update items set note=repeat('x', 2001); -- expect fail: note too long
update items set patterns='{onboarding}', platform='mobile', colors='{teal,white}';
select 'T8 find columns saved', bool_and(patterns='{onboarding}' and platform='mobile' and colors='{teal,white}') from items;
update items set platform='none';
select 'T8 platform can be none', bool_and(platform='none') from items;
update items set platform='tv'; -- expect fail: unknown platform
update items set colors='{red,orange,yellow,green,teal}'; -- expect fail: too many colors
-- Project board
insert into projects(id,name,question) values ('bbbbbbbb-0000-0000-0000-000000000001','Billing','How might we?');
insert into project_items(project_id,item_id,verdict,position) select 'bbbbbbbb-0000-0000-0000-000000000001', id, 'steal', 1 from items;
select 'T9 on board', count(*)=1 and bool_and(rev>0) from project_items;
insert into project_items(project_id,item_id,verdict) select 'bbbbbbbb-0000-0000-0000-000000000001', id, 'maybe' from items; -- expect fail: unknown verdict
insert into project_items(project_id,item_id,verdict) select 'bbbbbbbb-0000-0000-0000-000000000001', id, 'avoid' from items; -- expect fail: already on board
update project_items set deleted_at=now();
insert into project_items(project_id,item_id,verdict) select 'bbbbbbbb-0000-0000-0000-000000000001', id, 'avoid' from items
  on conflict (project_id,item_id) do update set verdict=excluded.verdict, deleted_at=null;
select 'T9 re-added', count(*)=1 and bool_and(verdict='avoid' and deleted_at is null) from project_items;
insert into projects(name) values (''); -- expect fail: empty name
select id as item1 from items \gset
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select 'T10 user2 sees no board', (select count(*) from projects)=0 and (select count(*) from project_items)=0;
insert into projects(id,name) values ('bbbbbbbb-0000-0000-0000-000000000002','Mine');
insert into project_items(project_id,item_id,verdict) values ('bbbbbbbb-0000-0000-0000-000000000002', :'item1', 'steal'); -- expect fail: foreign item
insert into project_items(project_id,item_id,verdict) select 'bbbbbbbb-0000-0000-0000-000000000001', id, 'steal' from items; -- expect fail: foreign project

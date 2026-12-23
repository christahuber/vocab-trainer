\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
create function pg_temp.fails(q text, state text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlstate = state then return; end if;
    raise exception 'expected % but got % (%) for: %', state, sqlstate, sqlerrm, q;
  end;
  raise exception 'expected % but it worked: %', state, q;
end $$;
create function pg_temp.eq(a anyelement, b anyelement, what text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception '%: got %, wanted %', what, a, b; end if; end $$;

set role authenticated; select set_config('request.jwt.claim.sub', :'A', false) \g /dev/null
insert into decks (id,name,created_at,updated_at) values ('10000000-0000-0000-0000-000000000001','Base',now(),'2026-01-02');
insert into cards (id,deck_id,italian,english,created_at,updated_at) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','il cane','the dog',now(),'2026-01-02');
insert into reviews (id,card_id,reviewed_at,local_day,direction,correct) values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',now(),current_date,'it-en',true);

-- a late, older edit is ignored; a newer one wins; an upsert behaves the same
update decks set name='older', updated_at='2026-01-01';
select pg_temp.eq((select name from decks),'Base'::text,'older edit ignored') \g /dev/null
insert into decks (id,name,created_at,updated_at) values ('10000000-0000-0000-0000-000000000001','stale',now(),'2026-01-01')
 on conflict (user_id,id) do update set name=excluded.name, updated_at=excluded.updated_at;
select pg_temp.eq((select name from decks),'Base'::text,'older upsert ignored') \g /dev/null
update decks set name='newer', updated_at='2026-01-03';
select pg_temp.eq((select name from decks),'newer'::text,'newer edit wins') \g /dev/null

-- nothing can be erased, and answers cannot be rewritten
select pg_temp.fails('delete from decks','42501') \g /dev/null
select pg_temp.fails('delete from cards','42501') \g /dev/null
select pg_temp.fails('delete from reviews','42501') \g /dev/null
select pg_temp.fails('update reviews set correct=false','42501') \g /dev/null

-- a second account sees nothing, changes nothing and cannot write as the first
select set_config('request.jwt.claim.sub', :'B', false) \g /dev/null
select pg_temp.eq((select count(*) from decks)+(select count(*) from cards)+(select count(*) from reviews),0::bigint,'second account sees nothing') \g /dev/null
update decks set name='stolen', updated_at=now();
select pg_temp.fails(format('insert into decks (user_id,id,name,created_at,updated_at) values (%L,gen_random_uuid(),''x'',now(),now())',:'A'),'42501') \g /dev/null
select pg_temp.fails('insert into cards (id,deck_id,italian,english,created_at,updated_at) values (gen_random_uuid(),''10000000-0000-0000-0000-000000000001'',''a'',''b'',now(),now())','23503') \g /dev/null

-- a signed-out visitor is refused outright
reset role; set role anon; select set_config('request.jwt.claim.sub','',false) \g /dev/null
select pg_temp.fails('select * from decks','42501') \g /dev/null
select pg_temp.fails('select * from cards','42501') \g /dev/null
select pg_temp.fails('select * from reviews','42501') \g /dev/null
select pg_temp.fails('insert into decks (id,name,created_at,updated_at) values (gen_random_uuid(),''x'',now(),now())','42501') \g /dev/null

reset role;
select pg_temp.eq((select name from decks),'newer'::text,'first account untouched') \g /dev/null
\echo 'All database checks passed'

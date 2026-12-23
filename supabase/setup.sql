-- Vocab trainer: database setup for Supabase.
-- Paste the whole file into the SQL Editor and click Run. It is safe to run again.
--
-- Every row belongs to one account. Row level security makes sure an account
-- can only see and change its own rows, and signed-out visitors see nothing.
-- Rows are never removed by the app: deleting marks them as deleted, so the
-- deletion can reach your other device.

begin;

create table if not exists public.decks (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id         uuid        not null,
  name       text        not null check (char_length(name) between 1 and 200),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted    boolean     not null default false,
  synced_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.cards (
  user_id          uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id               uuid        not null,
  deck_id          uuid        not null,
  italian          text        not null check (char_length(italian) between 1 and 500),
  english          text        not null check (char_length(english) between 1 and 500),
  german           text        not null default '',
  accepted_italian text[]      not null default '{}',
  accepted_english text[]      not null default '{}',
  conjugation      jsonb,
  example_it       text        not null default '',
  example_en       text        not null default '',
  note             text        not null default '',
  -- Empty when there is no good one, null when Claude hasn't been asked yet.
  mnemonic         text,
  created_at       timestamptz not null,
  updated_at       timestamptz not null,
  deleted          boolean     not null default false,
  synced_at        timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, deck_id) references public.decks (user_id, id) on delete cascade
);

alter table public.cards add column if not exists mnemonic text;

-- One row per answer. Answers are only ever added, so practice from two
-- devices combines without conflicts.
create table if not exists public.reviews (
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id          uuid        not null,
  card_id     uuid        not null,
  reviewed_at timestamptz not null,
  local_day   date        not null,
  direction   text        not null check (direction in ('it-en', 'en-it')),
  correct     boolean     not null,
  synced_at   timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  foreign key (user_id, card_id) references public.cards (user_id, id) on delete cascade
);

create index if not exists decks_sync_idx   on public.decks   (user_id, synced_at, id);
create index if not exists cards_sync_idx   on public.cards   (user_id, synced_at, id);
create index if not exists cards_deck_idx   on public.cards   (user_id, deck_id);
create index if not exists reviews_sync_idx on public.reviews (user_id, synced_at, id);
create index if not exists reviews_card_idx on public.reviews (user_id, card_id);

-- Stamp every write with the server's time, and keep the later of two edits.
create or replace function public.vocab_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null; -- an older edit arrived late: keep the newer one
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

create or replace function public.vocab_stamp_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

revoke all on function public.vocab_before_write() from public, anon, authenticated;
revoke all on function public.vocab_stamp_review() from public, anon, authenticated;

drop trigger if exists decks_before_write on public.decks;
create trigger decks_before_write before insert or update on public.decks
  for each row execute function public.vocab_before_write();

drop trigger if exists cards_before_write on public.cards;
create trigger cards_before_write before insert or update on public.cards
  for each row execute function public.vocab_before_write();

drop trigger if exists reviews_stamp on public.reviews;
create trigger reviews_stamp before insert on public.reviews
  for each row execute function public.vocab_stamp_review();

alter table public.decks   enable row level security;
alter table public.cards   enable row level security;
alter table public.reviews enable row level security;

revoke all on public.decks, public.cards, public.reviews from public, anon, authenticated;
grant select, insert, update on public.decks, public.cards to authenticated;
grant select, insert on public.reviews to authenticated;

drop policy if exists "own decks: read"   on public.decks;
drop policy if exists "own decks: add"    on public.decks;
drop policy if exists "own decks: change" on public.decks;
create policy "own decks: read"   on public.decks for select to authenticated using ((select auth.uid()) = user_id);
create policy "own decks: add"    on public.decks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own decks: change" on public.decks for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own cards: read"   on public.cards;
drop policy if exists "own cards: add"    on public.cards;
drop policy if exists "own cards: change" on public.cards;
create policy "own cards: read"   on public.cards for select to authenticated using ((select auth.uid()) = user_id);
create policy "own cards: add"    on public.cards for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own cards: change" on public.cards for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "own reviews: read" on public.reviews;
drop policy if exists "own reviews: add"  on public.reviews;
create policy "own reviews: read" on public.reviews for select to authenticated using ((select auth.uid()) = user_id);
create policy "own reviews: add"  on public.reviews for insert to authenticated with check ((select auth.uid()) = user_id);

commit;

select 'Vocab trainer database is ready' as result;

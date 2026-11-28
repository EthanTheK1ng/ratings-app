-- Ratings app (books, movies, plays). Each person sees only their own rows.
create table public.ratings_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('book', 'movie', 'play')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  creator text check (char_length(creator) <= 200),
  year integer check (year between 1 and 3000),
  status text not null default 'done' check (status in ('done', 'want')),
  rating numeric(2,1) check (rating between 0.5 and 5 and rating * 2 = floor(rating * 2)),
  review text check (char_length(review) <= 5000),
  finished_on date,
  venue text check (char_length(venue) <= 200),
  cover_url text check (cover_url is null or (cover_url ~ '^https://' and char_length(cover_url) <= 1000)),
  favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.ratings_items is 'Ratings app: one row per book, movie or play a person rated or wants to see.';
create index ratings_items_user_kind on public.ratings_items (user_id, kind, created_at desc);

create table public.ratings_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  theme text not null default 'system' check (char_length(theme) <= 40),
  updated_at timestamptz not null default now()
);
comment on table public.ratings_settings is 'Ratings app: per-person look settings.';

create or replace function public.ratings_touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger ratings_items_touch before update on public.ratings_items
  for each row execute function public.ratings_touch_updated_at();
create trigger ratings_settings_touch before update on public.ratings_settings
  for each row execute function public.ratings_touch_updated_at();

alter table public.ratings_items enable row level security;
alter table public.ratings_settings enable row level security;

revoke all on public.ratings_items, public.ratings_settings from anon;
grant select, insert, update, delete on public.ratings_items, public.ratings_settings to authenticated;

create policy "ratings_items own select" on public.ratings_items for select to authenticated using ((select auth.uid()) = user_id);
create policy "ratings_items own insert" on public.ratings_items for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "ratings_items own update" on public.ratings_items for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "ratings_items own delete" on public.ratings_items for delete to authenticated using ((select auth.uid()) = user_id);

create policy "ratings_settings own select" on public.ratings_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "ratings_settings own insert" on public.ratings_settings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "ratings_settings own update" on public.ratings_settings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

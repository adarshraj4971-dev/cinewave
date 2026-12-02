create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.titles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (char_length(name) between 1 and 120),
  synopsis text not null default '',
  genre text not null check (char_length(genre) between 1 and 40),
  content_type text not null check (content_type in ('film', 'series')),
  release_year integer not null check (release_year between 1888 and 2100),
  rating numeric(3, 1) check (rating between 0 and 10),
  poster_url text not null,
  hero_url text,
  maturity_rating text not null default '13+',
  is_featured boolean not null default false,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists titles_published_created_idx
  on public.titles (created_at desc) where is_published = true;
create index if not exists titles_genre_idx on public.titles (genre);
create index if not exists titles_type_idx on public.titles (content_type);

create table if not exists public.watchlist (
  user_id uuid not null references auth.users (id) on delete cascade,
  title_id uuid not null references public.titles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, title_id)
);

create index if not exists watchlist_user_created_idx
  on public.watchlist (user_id, created_at desc);

create or replace function public.set_cinewave_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_cinewave_title_updated_at on public.titles;
create trigger set_cinewave_title_updated_at
  before update on public.titles
  for each row execute procedure public.set_cinewave_updated_at();

create or replace function public.is_cinewave_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

create or replace function public.handle_new_cinewave_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

drop trigger if exists on_cinewave_auth_user_created on auth.users;
create trigger on_cinewave_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_cinewave_user();

alter table public.profiles enable row level security;
alter table public.titles enable row level security;
alter table public.watchlist enable row level security;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Published titles are public" on public.titles;
create policy "Published titles are public"
  on public.titles for select to anon, authenticated
  using (is_published or (select public.is_cinewave_admin()));

drop policy if exists "Admins can insert titles" on public.titles;
create policy "Admins can insert titles"
  on public.titles for insert to authenticated
  with check ((select public.is_cinewave_admin()));

drop policy if exists "Admins can update titles" on public.titles;
create policy "Admins can update titles"
  on public.titles for update to authenticated
  using ((select public.is_cinewave_admin()))
  with check ((select public.is_cinewave_admin()));

drop policy if exists "Admins can delete titles" on public.titles;
create policy "Admins can delete titles"
  on public.titles for delete to authenticated
  using ((select public.is_cinewave_admin()));

drop policy if exists "Users can read their watchlist" on public.watchlist;
create policy "Users can read their watchlist"
  on public.watchlist for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add to their watchlist" on public.watchlist;
create policy "Users can add to their watchlist"
  on public.watchlist for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.titles
      where public.titles.id = watchlist.title_id
        and (public.titles.is_published or (select public.is_cinewave_admin()))
    )
  );

drop policy if exists "Users can remove from their watchlist" on public.watchlist;
create policy "Users can remove from their watchlist"
  on public.watchlist for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select on public.titles to anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, delete on public.watchlist to authenticated;
grant insert, update, delete on public.titles to authenticated;

insert into public.titles
  (slug, name, synopsis, genre, content_type, release_year, rating, poster_url, hero_url, maturity_rating, is_featured, is_published)
values
  ('beyond-the-ordinary', 'Beyond the Ordinary', 'Somewhere between who we are and who we might become, the real story begins.', 'Adventure', 'series', 2025, 9.2, 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=700&q=82', 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=2200&q=88', '16+', true, true),
  ('the-blue-hour', 'The Blue Hour', 'A quiet drama about the moments that change everything.', 'Drama', 'series', 2025, 8.9, 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=700&q=82', null, '13+', false, true),
  ('echoes-of-tomorrow', 'Echoes of Tomorrow', 'A signal from the future asks one question: what would you change?', 'Sci-Fi', 'series', 2025, 9.1, 'https://images.unsplash.com/photo-1534796636912-3b95b3ab5986?auto=format&fit=crop&w=700&q=82', null, '13+', false, true),
  ('a-quiet-storm', 'A Quiet Storm', 'A remote coastal town keeps its most dangerous secret beneath the waves.', 'Thriller', 'film', 2024, 8.4, 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=700&q=82', null, '16+', false, true),
  ('wild-country', 'Wild Country', 'Two strangers cross a vast wilderness in search of a place to call home.', 'Adventure', 'series', 2025, 8.7, 'https://images.unsplash.com/photo-1472396961693-142e6e269027?auto=format&fit=crop&w=700&q=82', null, '13+', false, true),
  ('the-last-light', 'The Last Light', 'A family reunites in the countryside to decide what comes next.', 'Drama', 'film', 2024, 8.6, 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=700&q=82', null, '13+', false, true),
  ('orbit-9', 'Orbit 9', 'The crew of a research station receives a message no one can explain.', 'Sci-Fi', 'series', 2025, 9.0, 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=700&q=82', null, '13+', false, true),
  ('deep-water', 'Deep Water', 'A diver discovers that the truth is harder to surface than anyone expected.', 'Thriller', 'film', 2023, 8.2, 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=700&q=82', null, '16+', false, true),
  ('northbound', 'Northbound', 'An unexpected journey turns a group of strangers into a found family.', 'Adventure', 'series', 2024, 8.8, 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=700&q=82', null, '13+', false, true),
  ('paper-moons', 'Paper Moons', 'A heartfelt story about old friends, small towns, and second chances.', 'Drama', 'film', 2024, 8.3, 'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=700&q=82', null, '13+', false, true),
  ('after-the-signal', 'After the Signal', 'A remote team tries to understand what remains after every screen goes dark.', 'Sci-Fi', 'series', 2025, 8.5, 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=700&q=82', null, '13+', false, true)
on conflict (slug) do nothing;

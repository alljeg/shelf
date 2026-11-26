-- Shelf: run this once in Supabase → SQL Editor → New query → Run.
-- One table. Each row is one book or movie; the entry itself lives in `data` (JSON).
-- Row Level Security means a signed-in user can only ever see and change their own rows.

create table if not exists public.items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists items_user_id_idx on public.items (user_id);

alter table public.items enable row level security;

drop policy if exists "Read own items"   on public.items;
drop policy if exists "Add own items"    on public.items;
drop policy if exists "Change own items" on public.items;
drop policy if exists "Delete own items" on public.items;

create policy "Read own items"   on public.items for select to authenticated using (user_id = auth.uid());
create policy "Add own items"    on public.items for insert to authenticated with check (user_id = auth.uid());
create policy "Change own items" on public.items for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Delete own items" on public.items for delete to authenticated using (user_id = auth.uid());

-- Nobody who isn't signed in gets anything.
revoke all on public.items from anon;
grant select, insert, update, delete on public.items to authenticated;

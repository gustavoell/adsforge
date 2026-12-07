-- Blacklist de páginas e Pools de Páginas para organização e distribuição determinística na criação em massa.

alter table pages
  add column if not exists blacklisted boolean not null default false,
  add column if not exists blacklisted_at timestamptz;

create index if not exists pages_blacklisted_idx on pages (blacklisted) where blacklisted = true;

-- Membros não-visualizadores (dono/gestor) podem atualizar apenas os campos de blacklist em pages.
drop policy if exists pages_blacklist_update on pages;
create policy pages_blacklist_update on pages
  for update using (can_write()) with check (can_write());

revoke update on pages from anon, authenticated;
grant update (blacklisted, blacklisted_at) on pages to authenticated;

create table if not exists page_pools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text check (description is null or char_length(btrim(description)) <= 400),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists page_pools_name_idx on page_pools (name);

alter table page_pools enable row level security;
create policy page_pools_read on page_pools for select using (is_member());
create policy page_pools_insert on page_pools for insert with check (can_write());
create policy page_pools_update on page_pools for update using (can_write()) with check (can_write());
create policy page_pools_delete on page_pools for delete using (can_write());

revoke all on page_pools from anon, authenticated;
grant select, insert, update, delete on page_pools to authenticated;

create table if not exists page_pool_items (
  pool_id uuid not null references page_pools(id) on delete cascade,
  page_id uuid not null references pages(id) on delete cascade,
  position integer not null default 0 check (position >= 0),
  primary key (pool_id, page_id)
);

create index if not exists page_pool_items_pool_pos_idx on page_pool_items (pool_id, position, page_id);

alter table page_pool_items enable row level security;
create policy page_pool_items_read on page_pool_items for select using (is_member());
create policy page_pool_items_insert on page_pool_items for insert with check (can_write());
create policy page_pool_items_update on page_pool_items for update using (can_write()) with check (can_write());
create policy page_pool_items_delete on page_pool_items for delete using (can_write());

revoke all on page_pool_items from anon, authenticated;
grant select, insert, update, delete on page_pool_items to authenticated;

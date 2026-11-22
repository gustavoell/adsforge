-- AdsForge: schema inicial, RLS e permissões

create table members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role text not null check (role in ('dono','gestor','visualizador'))
);

create table connections (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('profile','system_user')),
  name text not null,
  fb_user_id text,
  fb_business_id text,
  token_enc text not null,
  token_expires_at timestamptz,
  status text not null default 'ok' check (status in ('ok','expired','error')),
  last_error text,
  last_sync_at timestamptz,
  created_by uuid references auth.users(id)
);

create table businesses (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references connections(id) on delete cascade,
  fb_business_id text not null,
  name text not null
);

create table ad_accounts (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid references connections(id) on delete set null,
  fb_account_id text not null unique,
  name text not null,
  nickname text,
  currency text,
  timezone text,
  status text,
  amount_spent numeric,
  balance numeric,
  payment_state text,
  ownership text not null default 'indefinida' check (ownership in ('propria','cliente','indefinida')),
  archived boolean not null default false,
  last_sync_at timestamptz
);

create table member_accounts (
  user_id uuid not null references members(user_id) on delete cascade,
  ad_account_id uuid not null references ad_accounts(id) on delete cascade,
  primary key (user_id, ad_account_id)
);

create table pages (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references connections(id) on delete cascade,
  fb_page_id text not null,
  name text not null,
  picture_url text,
  ig_account_id text,
  ig_username text,
  can_advertise boolean not null default true
);

create table pixels (
  id uuid primary key default gen_random_uuid(),
  ad_account_id uuid not null references ad_accounts(id) on delete cascade,
  fb_pixel_id text not null,
  name text not null
);

create table media_folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references media_folders(id) on delete cascade,
  name text not null
);

create table media (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references media_folders(id) on delete set null,
  name text not null,
  kind text not null check (kind in ('image','video')),
  storage_path text not null,
  size_bytes bigint,
  width int,
  height int,
  status text not null default 'processing' check (status in ('processing','ready','error')),
  error text
);

create table media_uploads (
  media_id uuid not null references media(id) on delete cascade,
  ad_account_id uuid not null references ad_accounts(id) on delete cascade,
  fb_hash text,
  fb_video_id text,
  primary key (media_id, ad_account_id)
);

create table presets (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('campaign','naming','text','targeting')),
  name text not null,
  data jsonb not null default '{}',
  created_by uuid default auth.uid() references auth.users(id)
);

create table bulk_jobs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  config jsonb not null default '{}',
  status text not null default 'draft'
    check (status in ('draft','queued','running','done','partial','failed','canceled')),
  total int not null default 0,
  done int not null default 0,
  failed int not null default 0,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create table bulk_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references bulk_jobs(id) on delete cascade,
  ad_account_id uuid not null references ad_accounts(id) on delete cascade,
  level text not null check (level in ('campaign','adset','ad')),
  parent_id uuid references bulk_items(id) on delete cascade,
  seq int not null default 0,
  name text not null,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','running','done','failed','canceled')),
  fb_id text,
  error text,
  attempts int not null default 0,
  next_attempt_at timestamptz
);
create index on bulk_items (job_id, seq);
create index on bulk_items (status, next_attempt_at);

create table activity_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  action text not null,
  target_type text,
  target_id text,
  result text not null check (result in ('ok','erro')),
  detail jsonb,
  created_at timestamptz not null default now()
);

-- helpers (security definer para não recursar nas policies de members/member_accounts)
create function member_role() returns text
  language sql stable security definer set search_path = public as
  $$ select role from members where user_id = auth.uid() $$;

create function is_dono() returns boolean
  language sql stable security definer set search_path = public as
  $$ select coalesce(member_role() = 'dono', false) $$;

create function can_see_account(acc uuid) returns boolean
  language sql stable security definer set search_path = public as
  $$ select is_dono() or exists (
       select 1 from member_accounts where user_id = auth.uid() and ad_account_id = acc) $$;

-- dono/gestor escrevem; visualizador não
create function can_write() returns boolean
  language sql stable security definer set search_path = public as
  $$ select coalesce(member_role() in ('dono','gestor'), false) $$;

create function is_member() returns boolean
  language sql stable security definer set search_path = public as
  $$ select member_role() is not null $$;

-- RLS
alter table members enable row level security;
alter table connections enable row level security;
alter table businesses enable row level security;
alter table ad_accounts enable row level security;
alter table member_accounts enable row level security;
alter table pages enable row level security;
alter table pixels enable row level security;
alter table media_folders enable row level security;
alter table media enable row level security;
alter table media_uploads enable row level security;
alter table presets enable row level security;
alter table bulk_jobs enable row level security;
alter table bulk_items enable row level security;
alter table activity_log enable row level security;

create policy members_read on members for select using (user_id = auth.uid() or is_dono());
create policy members_write on members for all using (is_dono()) with check (is_dono());

create policy connections_read on connections for select using (is_member());
create policy connections_write on connections for all using (is_dono()) with check (is_dono());

create policy businesses_read on businesses for select using (is_member());
create policy pages_read on pages for select using (is_member());

create policy ad_accounts_read on ad_accounts for select using (can_see_account(id));
create policy ad_accounts_write on ad_accounts for update using (is_dono()) with check (is_dono());

create policy member_accounts_read on member_accounts for select using (user_id = auth.uid() or is_dono());
create policy member_accounts_write on member_accounts for all using (is_dono()) with check (is_dono());

create policy pixels_read on pixels for select using (can_see_account(ad_account_id));
create policy media_uploads_read on media_uploads for select using (can_see_account(ad_account_id));

create policy media_folders_read on media_folders for select using (is_member());
create policy media_folders_write on media_folders for all using (can_write()) with check (can_write());
create policy media_read on media for select using (is_member());
create policy media_write on media for all using (can_write()) with check (can_write());

create policy presets_read on presets for select using (is_member());
create policy presets_write on presets for all using (can_write()) with check (can_write());

create policy bulk_jobs_read on bulk_jobs for select using (
  is_dono() or created_by = auth.uid()
  or exists (select 1 from bulk_items i where i.job_id = bulk_jobs.id and can_see_account(i.ad_account_id)));
create policy bulk_jobs_write on bulk_jobs for all
  using (can_write() and (is_dono() or created_by = auth.uid()))
  with check (can_write() and (is_dono() or created_by = auth.uid()));

create policy bulk_items_read on bulk_items for select using (can_see_account(ad_account_id));
create policy bulk_items_write on bulk_items for all
  using (can_write() and can_see_account(ad_account_id))
  with check (can_write() and can_see_account(ad_account_id));

create policy activity_log_read on activity_log for select using (is_dono() or user_id = auth.uid());
create policy activity_log_insert on activity_log for insert with check (is_member() and user_id = auth.uid());

-- grants: nada para anon; token_enc fora do select de authenticated
-- (service_role ignora RLS e grants de coluna no Supabase)
revoke all on all tables in schema public from anon;
revoke select on connections from authenticated;
grant select (id, kind, name, fb_user_id, fb_business_id, token_expires_at, status,
              last_error, last_sync_at, created_by) on connections to authenticated;

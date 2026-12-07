-- Suporte a múltiplos Facebook Apps por conexão (rodízio de cota e fallback).
-- Segredos (token_enc, app_secret_enc) nunca são expostos a anon ou authenticated.

create table if not exists connection_apps (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references connections(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  app_id text,
  app_secret_enc text,
  token_enc text not null,
  is_default boolean not null default false,
  active boolean not null default true,
  status text not null default 'ok' check (status in ('ok','expired','error')),
  last_error text,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists connection_apps_one_default
  on connection_apps (connection_id)
  where is_default = true;

create index if not exists connection_apps_conn_rotation
  on connection_apps (connection_id, active, status, last_used_at nulls first, created_at);

alter table connection_apps enable row level security;
create policy connection_apps_read on connection_apps for select using (is_dono());
create policy connection_apps_write on connection_apps for all using (is_dono()) with check (is_dono());

revoke all on connection_apps from anon, authenticated;
grant select (
  id, connection_id, label, app_id, is_default, active, status, last_error, last_used_at, created_at
) on connection_apps to authenticated;

-- Backfill dos apps/credenciais existentes em connections
insert into connection_apps (
  connection_id, label, app_id, app_secret_enc, token_enc,
  is_default, active, status, last_error, created_at
)
select
  c.id,
  coalesce(nullif(left(btrim(c.name), 72), ''), 'Perfil') || ' - APP 1',
  c.app_id,
  c.app_secret_enc,
  c.token_enc,
  true,
  true,
  c.status,
  c.last_error,
  now()
from connections c
where not exists (
  select 1 from connection_apps ca where ca.connection_id = c.id
);

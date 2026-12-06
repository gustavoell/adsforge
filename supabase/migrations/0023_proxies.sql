-- Proxies próprios por organização e por conexão, com bloqueio anti-vazamento de IP.
-- Credenciais cifradas (username_enc, password_enc, custom_proxy_*) nunca saem para o papel authenticated.

create table if not exists proxies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  protocol text not null check (protocol in ('http','https','socks4','socks5')),
  host text not null check (char_length(btrim(host)) between 1 and 255),
  port integer not null check (port between 1 and 65535),
  username_enc text,
  password_enc text,
  has_auth boolean not null default false,
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  active boolean not null default true,
  last_ip text,
  last_country text check (last_country is null or last_country ~ '^[A-Z]{2}$'),
  last_latency_ms integer check (last_latency_ms is null or last_latency_ms >= 0),
  last_checked_at timestamptz,
  last_error text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists proxies_active_name on proxies (active, name);

alter table proxies enable row level security;
create policy proxies_read on proxies for select using (is_dono());
create policy proxies_write on proxies for all using (is_dono()) with check (is_dono());

revoke all on proxies from anon, authenticated;
grant select (
  id, name, protocol, host, port, has_auth, country, active,
  last_ip, last_country, last_latency_ms, last_checked_at, last_error,
  created_by, created_at
) on proxies to authenticated;

create table if not exists proxy_settings (
  id smallint primary key default 1 check (id = 1),
  block_ip_leak boolean not null default false,
  require_remote_dns boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into proxy_settings (id, block_ip_leak, require_remote_dns)
values (1, false, true)
on conflict (id) do nothing;

alter table proxy_settings enable row level security;
create policy proxy_settings_read on proxy_settings for select using (is_member());
create policy proxy_settings_write on proxy_settings for all using (is_dono()) with check (is_dono());

revoke all on proxy_settings from anon, authenticated;
grant select (id, block_ip_leak, require_remote_dns, updated_at) on proxy_settings to authenticated;

alter table connections
  add column if not exists proxy_mode text not null default 'none' check (proxy_mode in ('none','pool','custom')),
  add column if not exists proxy_id uuid references proxies(id) on delete set null,
  add column if not exists custom_proxy_protocol text check (custom_proxy_protocol is null or custom_proxy_protocol in ('http','https','socks4','socks5')),
  add column if not exists custom_proxy_host text,
  add column if not exists custom_proxy_port integer check (custom_proxy_port is null or (custom_proxy_port between 1 and 65535)),
  add column if not exists custom_proxy_username_enc text,
  add column if not exists custom_proxy_password_enc text,
  add column if not exists custom_proxy_has_auth boolean not null default false,
  add column if not exists custom_proxy_country text check (custom_proxy_country is null or custom_proxy_country ~ '^[A-Z]{2}$'),
  add column if not exists block_ip_leak boolean not null default true;

create index if not exists connections_proxy_id on connections (proxy_id) where proxy_id is not null;

grant select (
  proxy_mode, proxy_id, custom_proxy_protocol, custom_proxy_country,
  custom_proxy_has_auth, block_ip_leak
) on connections to authenticated;

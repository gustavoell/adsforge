-- Integrações/MCP: chaves de acesso do AdsForge para assistentes de IA e a atividade de cada uma.
-- Guarda só o sha256 da chave. Cada membro vê e mexe nas suas; o dono vê todas.
-- O servidor MCP (/api/mcp) valida a chave e grava a atividade com o cliente admin (service_role).
create table if not exists api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  prefix text not null check (char_length(prefix) between 4 and 16),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists api_keys_dono_data on api_keys (user_id, created_at desc);
alter table api_keys enable row level security;
create policy api_keys_read on api_keys for select using (is_member() and (is_dono() or user_id = auth.uid()));
create policy api_keys_insert on api_keys for insert with check (is_member() and user_id = auth.uid() and revoked_at is null and last_used_at is null);
-- revogada não volta: só a chave ainda ativa aceita mudança (nome ou revogar)
create policy api_keys_update on api_keys for update using (is_member() and user_id = auth.uid() and revoked_at is null) with check (is_member() and user_id = auth.uid());
revoke all on api_keys from anon, authenticated;
grant select, insert on api_keys to authenticated;
grant update (name, revoked_at) on api_keys to authenticated;

create table if not exists api_key_activity (
  id uuid primary key default gen_random_uuid(),
  key_id uuid not null references api_keys(id) on delete cascade,
  tool text not null check (char_length(tool) between 1 and 80),
  result text not null check (result in ('ok','erro')),
  created_at timestamptz not null default now()
);
create index if not exists api_key_activity_chave_data on api_key_activity (key_id, created_at desc);
alter table api_key_activity enable row level security;
-- a subconsulta passa pelo RLS de api_keys: vê a atividade de quem vê a chave
create policy api_key_activity_read on api_key_activity for select using (is_member() and exists (select 1 from api_keys k where k.id = key_id));
revoke all on api_key_activity from anon, authenticated;
grant select on api_key_activity to authenticated;

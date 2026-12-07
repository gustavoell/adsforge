-- Perfis de proteção Anti-Clone e Anti-Spy para páginas de destino próprias
-- e registro agregado de alertas enviados pelo script instalado na landing page.

create table if not exists landing_protections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  token text not null unique check (token ~ '^[a-f0-9]{24,64}$'),
  allowed_domains text[] not null check (cardinality(allowed_domains) between 1 and 20),
  redirect_url text not null check (redirect_url ~ '^https?://\S+$' and char_length(redirect_url) <= 2048),
  anti_clone boolean not null default true,
  anti_spy boolean not null default true,
  block_copy boolean not null default false,
  block_iframe boolean not null default true,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists landing_protections_active_name on landing_protections (active, name);

alter table landing_protections enable row level security;
create policy landing_protections_read on landing_protections for select using (is_member());
create policy landing_protections_insert on landing_protections for insert with check (can_write());
create policy landing_protections_update on landing_protections for update using (can_write()) with check (can_write());
create policy landing_protections_delete on landing_protections for delete using (can_write());

revoke all on landing_protections from anon, authenticated;
grant select, insert, update, delete on landing_protections to authenticated;

create table if not exists landing_clone_events (
  id uuid primary key default gen_random_uuid(),
  protection_id uuid not null references landing_protections(id) on delete cascade,
  detected_host text not null check (char_length(btrim(detected_host)) between 1 and 255),
  detected_url text check (detected_url is null or char_length(detected_url) <= 2048),
  kind text not null check (kind in ('clone', 'iframe', 'spy')),
  hits integer not null default 1 check (hits >= 1),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (protection_id, detected_host, kind)
);

create index if not exists landing_clone_events_protection_last
  on landing_clone_events (protection_id, last_seen_at desc);

alter table landing_clone_events enable row level security;
create policy landing_clone_events_read on landing_clone_events for select using (is_member());
create policy landing_clone_events_delete on landing_clone_events for delete using (can_write());

revoke all on landing_clone_events from anon, authenticated;
grant select, delete on landing_clone_events to authenticated;

-- Upsert atômico usado apenas pelo endpoint público de alerta (service_role):
-- ignora token inativo/inexistente, ignora hosts permitidos e limita 200 chaves por perfil.
create or replace function record_clone_event(
  p_token text,
  p_host text,
  p_url text,
  p_kind text
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_domains text[];
  v_anti_clone boolean;
  v_anti_spy boolean;
  v_block_iframe boolean;
  v_host text := rtrim(lower(btrim(coalesce(p_host, ''))), '.');
  v_url text := nullif(left(btrim(coalesce(p_url, '')), 2048), '');
  v_count integer;
begin
  if v_host = ''
     or char_length(v_host) > 255
     or position('..' in v_host) > 0
     or v_host !~ '^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$'
     or p_kind not in ('clone', 'iframe', 'spy') then
    return false;
  end if;

  select id, allowed_domains, anti_clone, anti_spy, block_iframe
    into v_id, v_domains, v_anti_clone, v_anti_spy, v_block_iframe
  from landing_protections
  where token = p_token and active = true;

  if v_id is null then
    return false;
  end if;

  if (p_kind = 'clone' and not v_anti_clone)
     or (p_kind = 'iframe' and (not v_anti_clone or not v_block_iframe))
     or (p_kind = 'spy' and not v_anti_spy) then
    return false;
  end if;

  if p_kind = 'clone' and exists (
    select 1
    from unnest(v_domains) as d
    where v_host = rtrim(lower(d), '.')
       or right(v_host, char_length(rtrim(lower(d), '.')) + 1) = '.' || rtrim(lower(d), '.')
  ) then
    return false;
  end if;

  update landing_clone_events
  set hits = hits + 1,
      detected_url = coalesce(v_url, detected_url),
      last_seen_at = now()
  where protection_id = v_id
    and detected_host = v_host
    and kind = p_kind;

  if found then
    return true;
  end if;

  select count(*) into v_count
  from landing_clone_events
  where protection_id = v_id;

  if v_count >= 200 then
    return false;
  end if;

  insert into landing_clone_events (protection_id, detected_host, detected_url, kind)
  values (v_id, v_host, v_url, p_kind)
  on conflict (protection_id, detected_host, kind) do update
    set hits = landing_clone_events.hits + 1,
        detected_url = coalesce(excluded.detected_url, landing_clone_events.detected_url),
        last_seen_at = now();

  return true;
end;
$$;

revoke all on function record_clone_event(text, text, text, text) from public, anon, authenticated;
grant execute on function record_clone_event(text, text, text, text) to service_role;

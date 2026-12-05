-- Configurações › Conta › Sessões Ativas: cada pessoa vê e encerra só as próprias sessões de login.
-- auth.sessions é do Supabase Auth (id, user_id, created_at, updated_at, refreshed_at sem fuso e em UTC, user_agent, ip, not_after);
-- apagar a sessão apaga os refresh tokens dela (FK com cascade), então aquele aparelho não renova mais o login.
-- "Esta sessão" é a do claim session_id do JWT de quem chama.

create or replace function minhas_sessoes()
returns table(id uuid, user_agent text, ip text, criada_em timestamptz, ultimo_uso timestamptz, atual boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.user_agent, host(s.ip), s.created_at,
         greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC'),
         s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
    from auth.sessions s
   where s.user_id = auth.uid()
     and (s.not_after is null or s.not_after > now())
   order by 6 desc, 5 desc
$$;

-- encerra uma sessão da própria pessoa; a atual fica de fora (para ela existe o botão Sair)
create or replace function encerrar_sessao(p_id uuid) returns boolean
language sql volatile security definer set search_path = '' as $$
  with apagada as (
    delete from auth.sessions s
     where s.id = p_id
       and s.user_id = auth.uid()
       and s.id is distinct from nullif(auth.jwt() ->> 'session_id', '')::uuid
    returning 1
  )
  select exists (select 1 from apagada)
$$;

revoke all on function minhas_sessoes() from public, anon;
revoke all on function encerrar_sessao(uuid) from public, anon;
grant execute on function minhas_sessoes() to authenticated;
grant execute on function encerrar_sessao(uuid) to authenticated;

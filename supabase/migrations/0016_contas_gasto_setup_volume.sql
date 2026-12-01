-- Contas de Anúncio: colunas Gasto Hoje/Gasto Ontem e Setup, e o Histórico de volume da conta.
-- ad_accounts já tem RLS (ad_accounts_read = can_see_account) e select de tabela para authenticated:
-- as colunas novas seguem a mesma regra. Quem grava é o servidor (service role) na sincronização e no "Verificar setup".

-- Gasto de hoje e de ontem (insights date_preset today/yesterday, no fuso da conta), em unidades menores da moeda
-- como amount_spent. spend_read_at = quando foi lido; a tela mostra "—" se não for do dia de hoje no fuso da conta.
alter table ad_accounts add column if not exists spend_today numeric;
alter table ad_accounts add column if not exists spend_yesterday numeric;
alter table ad_accounts add column if not exists spend_read_at timestamptz;

-- Resultado guardado do último "Verificar setup" (null em setup_checked_at = "Não verificada").
alter table ad_accounts add column if not exists setup_status text
  check (setup_status in ('ok', 'atencao', 'indeterminado'));
alter table ad_accounts add column if not exists setup_checked_at timestamptz;
alter table ad_accounts add column if not exists setup_pages int check (setup_pages >= 0);
alter table ad_accounts add column if not exists setup_pixels int check (setup_pixels >= 0);

-- BM dona da conta (business{id} da Meta) e a data de criação dela (created_time), para a "Idade da BM".
alter table ad_accounts add column if not exists fb_business_id text;
alter table ad_accounts add column if not exists bm_created_at timestamptz;

-- Histórico de volume: pico de anúncios publicados num dia (fuso de São Paulo, como o gráfico do Dashboard),
-- o dia do pico (o mais recente, em empate) e o último upload. Conta anúncios publicados mesmo de lotes na lixeira:
-- eles foram ao ar. security invoker: o RLS de bulk_items (can_see_account) vale para quem chama.
create index if not exists bulk_items_volume_idx on bulk_items (ad_account_id, started_at)
  where level = 'ad' and status = 'done';

create or replace function account_volume(p_account uuid)
  returns table(pico int, pico_dia date, ultimo_upload timestamptz)
  language sql stable security invoker set search_path = public as $$
  with ads as (
    select started_at from bulk_items
     where ad_account_id = p_account and level = 'ad' and status = 'done' and started_at is not null
  ), dias as (
    select (started_at at time zone 'America/Sao_Paulo')::date as dia, count(*)::int as n from ads group by 1
  )
  select coalesce((select max(n) from dias), 0),
         (select dia from dias order by n desc, dia desc limit 1),
         (select max(started_at) from ads)
$$;
revoke all on function account_volume(uuid) from public, anon;
grant execute on function account_volume(uuid) to authenticated;

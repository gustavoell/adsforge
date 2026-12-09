-- Índices para as consultas do worker e da Mídia, falha em massa por conexão filtrada no banco
-- (lista de contas na URL do PostgREST quebra com centenas de contas) e versão da conexão para o cache do worker.
-- Sem CONCURRENTLY: as migrações rodam dentro de transação.

-- fbIdsTaken (worker/db.ts): quais fb_id já foram usados por algum item
create index if not exists bulk_items_fb_id_idx on bulk_items (fb_id) where fb_id is not null;
-- failDescendants e o on delete cascade de parent_id
create index if not exists bulk_items_parent_id_idx on bulk_items (parent_id) where parent_id is not null;
-- failPendingByAccount, contagem de `running` por conta no claim e fail_pending_by_connection
create index if not exists bulk_items_account_status_idx on bulk_items (ad_account_id, status);
-- claim_bulk_item (0011): só itens pendentes ou em execução, na ordem do lote
create index if not exists bulk_items_claim_idx on bulk_items (job_id, seq) where status in ('pending', 'running');
-- uso de cada criativo nos anúncios publicados (src/app/(app)/midia/uso.ts)
create index if not exists bulk_items_creative_uso_idx on bulk_items ((payload->>'creativeId'))
  where level = 'ad' and status = 'done';
-- contas de uma conexão (fail_pending_by_connection, sincronização) e o on delete set null de connection_id
create index if not exists ad_accounts_connection_id_idx on ad_accounts (connection_id);

-- Falha os itens pendentes de todas as contas da conexão; devolve os lotes afetados.
-- security invoker: só o worker chama, com a service role.
create or replace function fail_pending_by_connection(p_connection uuid, p_error text, p_error_kind text)
  returns table(job_id uuid) language sql security invoker set search_path = public as $$
  with falhou as (
    update bulk_items i
       set status = 'failed', error = p_error, error_kind = p_error_kind,
           error_code = null, error_subcode = null, error_user_title = null, error_user_msg = null, error_raw = null
      from ad_accounts a
     where a.id = i.ad_account_id and a.connection_id = p_connection and i.status = 'pending'
    returning i.job_id
  )
  select distinct f.job_id from falhou f;
$$;

revoke all on function fail_pending_by_connection(uuid, text, text) from public, anon, authenticated;
grant execute on function fail_pending_by_connection(uuid, text, text) to service_role;

-- Conta do item e a versão de tudo o que o worker lê da conexão dela (conexão, apps, proxies e
-- configuração anti-vazamento): o cache do worker só vale enquanto a versão não muda, então uma
-- reconexão, um app desativado ou o bloqueio de IP ligado no web valem já no próximo item.
-- last_used_at e last_error dos apps ficam fora: mudam a cada uso e só afetam a ordem do rodízio.
create or replace function worker_conta(p_account uuid)
  returns table(fb_account_id text, connection_id uuid, versao text)
  language sql stable security invoker set search_path = public as $$
  select a.fb_account_id, a.connection_id,
         case when a.connection_id is not null then md5(concat_ws('|',
           (select to_jsonb(c)::text from connections c where c.id = a.connection_id),
           (select string_agg((to_jsonb(x) - 'last_used_at' - 'last_error')::text, ',' order by x.id)
              from connection_apps x where x.connection_id = a.connection_id),
           (select string_agg(to_jsonb(s)::text, ',' order by s.id) from proxy_settings s),
           (select string_agg(to_jsonb(p)::text, ',' order by p.id) from proxies p)))
         end
    from ad_accounts a
   where a.id = p_account;
$$;

revoke all on function worker_conta(uuid) from public, anon, authenticated;
grant execute on function worker_conta(uuid) to service_role;

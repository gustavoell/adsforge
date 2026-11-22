-- Worker da fila: quando o item foi pego e se precisa conferir na Meta antes de criar
-- (escrita com falha temporária ou item `running` abandonado: pode já existir lá).
alter table bulk_items add column started_at timestamptz;
alter table bulk_items add column needs_check boolean not null default false;

-- dono da execução: cada claim gera um token novo; o worker só grava se o token ainda for o seu
alter table bulk_items add column claim_token uuid;

-- Pega 1 item de forma atômica: pendente e vencido (ou `running` parado há mais de 10 min),
-- pai já `done`, job ativo, fora das contas excluídas e com menos de 2 `running` recentes na conta.
-- O advisory lock serializa os claims para a contagem por conta valer entre vários workers.
create function claim_bulk_item(p_exclude uuid[] default '{}') returns setof bulk_items
  language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('claim_bulk_item'));
  return query
  update bulk_items b
     set status = 'running', started_at = now(), claim_token = gen_random_uuid(),
         needs_check = b.needs_check or b.status = 'running'
   where b.id = (
     select i.id from bulk_items i
       join bulk_jobs j on j.id = i.job_id
       left join bulk_items p on p.id = i.parent_id
      where j.status not in ('canceled', 'draft')
        and not (i.ad_account_id = any(p_exclude))
        and (i.parent_id is null or p.status = 'done')
        and ((i.status = 'pending' and (i.next_attempt_at is null or i.next_attempt_at <= now()))
          or (i.status = 'running' and i.started_at < now() - interval '10 minutes'))
        and (select count(*) from bulk_items r
              where r.ad_account_id = i.ad_account_id and r.status = 'running'
                and r.started_at >= now() - interval '10 minutes') < 2
      order by j.created_at, i.seq
      limit 1
      for update of i skip locked)
  returning b.*;
end $$;

-- Recalcula contadores e status do job (cancelado continua cancelado).
create function recompute_bulk_job(p_job uuid) returns setof bulk_jobs
  language sql security definer set search_path = public as $$
  update bulk_jobs j
     set done = c.done, failed = c.failed,
         status = case when j.status = 'canceled' then 'canceled'
                       when c.open > 0 then 'running'
                       when c.failed = 0 then 'done'
                       when c.done = 0 then 'failed'
                       else 'partial' end
    from (select count(*) filter (where status = 'done') as done,
                 count(*) filter (where status = 'failed') as failed,
                 count(*) filter (where status in ('pending', 'running')) as open
            from bulk_items where job_id = p_job) c
   where j.id = p_job
  returning j.*;
$$;

-- heartbeat do dono: renova started_at no relógio do banco (o mesmo da janela de 10 min)
create function touch_bulk_item(p_id uuid, p_token uuid) returns boolean
  language sql security definer set search_path = public as $$
  with u as (update bulk_items set started_at = now()
              where id = p_id and claim_token = p_token and status = 'running' returning 1)
  select exists (select 1 from u);
$$;

revoke all on function touch_bulk_item(uuid, uuid) from public, anon, authenticated;
grant execute on function touch_bulk_item(uuid, uuid) to service_role;
revoke all on function claim_bulk_item(uuid[]) from public, anon, authenticated;
revoke all on function recompute_bulk_job(uuid) from public, anon, authenticated;
grant execute on function claim_bulk_item(uuid[]) to service_role;
grant execute on function recompute_bulk_job(uuid) to service_role;

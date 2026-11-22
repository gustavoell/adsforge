-- Worker da fila: quando o item foi pego e se precisa conferir na Meta antes de criar
-- (escrita com falha temporária ou item `running` abandonado: pode já existir lá).
alter table bulk_items add column started_at timestamptz;
alter table bulk_items add column needs_check boolean not null default false;

-- Pega 1 item de forma atômica: pendente e vencido (ou `running` parado há mais de 10 min),
-- pai já `done`, job ativo, fora das contas excluídas (limite de paralelismo do worker).
create function claim_bulk_item(p_exclude uuid[] default '{}') returns setof bulk_items
  language sql security definer set search_path = public as $$
  update bulk_items b
     set status = 'running', started_at = now(),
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
      order by j.created_at, i.seq
      limit 1
      for update of i skip locked)
  returning b.*;
$$;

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

revoke all on function claim_bulk_item(uuid[]) from public, anon, authenticated;
revoke all on function recompute_bulk_job(uuid) from public, anon, authenticated;
grant execute on function claim_bulk_item(uuid[]) to service_role;
grant execute on function recompute_bulk_job(uuid) to service_role;

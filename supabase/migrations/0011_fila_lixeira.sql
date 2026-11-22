-- Fila: lixeira de lotes e classe de erro dos itens.
alter table bulk_jobs add column if not exists deleted_at timestamptz;
alter table bulk_items add column if not exists error_kind text;

-- igual à 0006, só excluindo também lote na lixeira
create or replace function claim_bulk_item(p_exclude uuid[] default '{}') returns setof bulk_items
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
      where j.status not in ('canceled', 'draft', 'publishing')
        and j.deleted_at is null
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

revoke all on function claim_bulk_item(uuid[]) from public, anon, authenticated;
grant execute on function claim_bulk_item(uuid[]) to service_role;

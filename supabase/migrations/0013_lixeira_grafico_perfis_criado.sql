-- Dashboard: as barras de "criados por dia" ignoram lotes na lixeira, como os KPIs e as falhas por dia.
create or replace function created_per_day(p_days int) returns table(day date, level text, n bigint)
  language sql stable security invoker set search_path = public as $$
  select (i.started_at at time zone 'America/Sao_Paulo')::date, i.level, count(*)
    from bulk_items i
    join bulk_jobs j on j.id = i.job_id
   where j.deleted_at is null
     and i.status = 'done' and i.started_at >= now() - make_interval(days => p_days)
   group by 1, 2
$$;
revoke all on function created_per_day(int) from public, anon;
grant execute on function created_per_day(int) to authenticated;

-- Perfis: coluna "Criado em" da lista (perfis antigos ficam com a data desta migração).
alter table connections add column if not exists created_at timestamptz not null default now();
grant select (created_at) on connections to authenticated;

-- Quando o lote entrou em 'publishing' (a Fila oferece "Voltar a rascunho" após 5 min parado).
alter table bulk_jobs add column publishing_at timestamptz;

-- Itens criados (done) por dia e nível; security invoker: o RLS de bulk_items vale para quem chama.
-- started_at é renovado pelo heartbeat, então fica perto do momento da conclusão.
create function created_per_day(p_days int) returns table(day date, level text, n bigint)
  language sql stable security invoker set search_path = public as $$
  select (started_at at time zone 'America/Sao_Paulo')::date, level, count(*)
    from bulk_items
   where status = 'done' and started_at >= now() - make_interval(days => p_days)
   group by 1, 2
$$;
revoke all on function created_per_day(int) from public, anon;
grant execute on function created_per_day(int) to authenticated;

-- Slots por página: limite oficial de anúncios ativos ou em análise que a Meta informa em
-- /act_{id}/ads_volume?show_breakdown_by_actor=true. Só o servidor grava (cliente admin); authenticated lê
-- pela RLS de pages e segue sem update nessas colunas (a 0026 deixou update só em blacklisted/blacklisted_at).

alter table pages
  add column if not exists ads_limit integer check (ads_limit is null or ads_limit >= 0),
  add column if not exists ads_running integer check (ads_running is null or ads_running >= 0),
  add column if not exists ads_volume_synced_at timestamptz;

-- Contas de Anúncio: controle legítimo de contas Testada/Aquecida e filtro na Fila de Processamento.
-- ad_accounts mantém RLS (ad_accounts_read = can_see_account, ad_accounts_write = is_dono):
-- atualização por gestor com canAct passa pelas Server Actions autorizadas (service role).
-- bulk_jobs mantém RLS (bulk_jobs_read / bulk_jobs_write); anon segue sem acesso pelo revoke da 0001.

alter table ad_accounts add column if not exists tested_at timestamptz;
alter table ad_accounts add column if not exists tested_note text
  constraint ad_accounts_tested_note_check check (char_length(tested_note) <= 280 and btrim(tested_note) <> '');
alter table ad_accounts add column if not exists warmed_at timestamptz;
alter table ad_accounts add column if not exists warmed_note text
  constraint ad_accounts_warmed_note_check check (char_length(warmed_note) <= 280 and btrim(warmed_note) <> '');

alter table bulk_jobs add column if not exists is_warmup_test boolean not null default false;
create index if not exists bulk_jobs_warmup_test_idx on bulk_jobs (is_warmup_test) where is_warmup_test;

-- Públicos salvos (presets 'targeting') mostram "criado em" e "último criado".
-- Presets antigos ficam com a data desta migração.
alter table presets add column if not exists created_at timestamptz not null default now();

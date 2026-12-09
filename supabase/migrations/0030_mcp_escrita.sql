-- MCP com escrita controlada: escopos da chave. Toda chave lê; "escrita" (pausar, ativar com confirmação e
-- alterar orçamento) só o dono concede, na criação. Chaves existentes ficam só com leitura.
-- O escopo não muda depois (o grant de update de 0022 continua só em name e revoked_at): para mudar, crie outra chave.
alter table api_keys add column if not exists scopes text[] not null default '{leitura}'
  check (scopes <@ array['leitura','escrita']::text[] and 'leitura' = any(scopes));

drop policy if exists api_keys_insert on api_keys;
create policy api_keys_insert on api_keys for insert with check (
  is_member() and user_id = auth.uid() and revoked_at is null and last_used_at is null
  and (is_dono() or not ('escrita' = any(scopes)))
);

-- as ferramentas de escrita acham a conta do objeto pelo id do Facebook
create index if not exists bulk_items_fb_id on bulk_items (fb_id) where fb_id is not null;

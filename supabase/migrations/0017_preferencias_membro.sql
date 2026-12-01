-- Configurações > Conta: Moeda Padrão, Fuso Horário e Imagem Padrão do Catálogo, como na referência.
-- Uma linha por membro; sem linha (ou coluna null) = comportamento de hoje: orçamento digitado na moeda da conta
-- (sem conversão), fuso America/Sao_Paulo e nenhuma imagem padrão.
-- Cada membro lê e grava só a própria linha pela API (qualquer papel: são preferências pessoais).
create table if not exists member_settings (
  user_id uuid primary key references members(user_id) on delete cascade,
  -- moedas da lista da referência; o assistente converte o orçamento para a moeda de cada conta ao enviar o lote
  currency text constraint member_settings_currency_check check (currency in ('BRL', 'EUR', 'USD')),
  -- nome IANA (ex.: America/Sao_Paulo); "at time zone" com nome desconhecido falha, então o banco recusa fuso inválido
  timezone text constraint member_settings_timezone_check
    check (timezone is null or (char_length(timezone) between 1 and 64 and ('2000-01-01'::timestamp at time zone timezone) is not null)),
  -- imagem da Biblioteca de Mídia; apagar a mídia limpa a escolha
  catalog_image_id uuid references media(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table member_settings enable row level security;
create policy member_settings_own on member_settings for all
  using (user_id = auth.uid() and is_member())
  with check (user_id = auth.uid() and is_member());

revoke all on member_settings from anon;
grant select, insert, update, delete on member_settings to authenticated;

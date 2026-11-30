-- Fila: detalhe do erro da Meta em cada item (código, subcódigo, título e mensagem ao usuário, mensagem original),
-- para a janela do erro da árvore e a aba Erros do painel.
alter table bulk_items add column if not exists error_code int;
alter table bulk_items add column if not exists error_subcode int;
alter table bulk_items add column if not exists error_user_title text;
alter table bulk_items add column if not exists error_user_msg text;
alter table bulk_items add column if not exists error_raw text;

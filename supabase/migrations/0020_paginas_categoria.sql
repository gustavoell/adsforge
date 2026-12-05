-- Páginas: categoria da página no Facebook (campo category de /me/accounts), para a coluna "Categoria".
-- pages não usa grant por coluna (select vem do grant da tabela + RLS pages_read); páginas antigas ficam
-- sem categoria até a próxima sincronização.
alter table pages add column if not exists category text;

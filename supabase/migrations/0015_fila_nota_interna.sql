-- Fila e Dashboard: "Adicionar nota interna" no cartão do lote, como na referência (rótulo livre de até 280
-- caracteres; aparece no cartão e entra na busca da Fila). Vazio vira null no servidor: o banco recusa texto em branco.
-- Quem grava é o próprio membro pela API: a RLS bulk_jobs_write (0001) já limita a criador ou dono com can_write(),
-- e bulk_jobs não tem grant por coluna (anon segue sem acesso pelo revoke da 0001).
alter table bulk_jobs add column if not exists internal_note text
  constraint bulk_jobs_internal_note_check check (char_length(internal_note) <= 280 and btrim(internal_note) <> '');

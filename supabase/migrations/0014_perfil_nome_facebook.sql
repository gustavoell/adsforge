-- Perfis: nome da conta do Facebook à parte do apelido. O cartão e "Editar perfil" mostram;
-- apelido em branco volta para ele. Perfis antigos ficam sem o nome até a próxima conexão.
alter table connections add column if not exists fb_name text;
grant select (fb_name) on connections to authenticated;

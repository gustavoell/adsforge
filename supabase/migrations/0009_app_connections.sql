-- conexão "App do Facebook": token + App ID + App Secret do próprio dono do app
alter table connections drop constraint connections_kind_check;
alter table connections add constraint connections_kind_check check (kind in ('profile','system_user','app'));
alter table connections add column app_id text, add column app_secret_enc text,
  add column permissions text[] not null default '{}';
-- app_secret_enc fica fora do select de authenticated, como token_enc (grant por coluna da 0001)
grant select (app_id, permissions) on connections to authenticated;

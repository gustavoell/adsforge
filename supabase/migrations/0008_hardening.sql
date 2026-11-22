-- 1) A fila só é escrita pelo servidor (service role) e pelo worker: gestor não grava bulk_items pela API.
drop policy bulk_items_write on bulk_items;
revoke insert, update, delete on bulk_items from authenticated, anon;

-- 2) Remover um membro não pode ser barrado pelo histórico dele: as FKs viram "set null"
--    e o nome fica gravado no próprio registro (actor_name).
alter table activity_log add column actor_name text;
update activity_log a set actor_name = m.name from members m where m.user_id = a.user_id;

alter table activity_log drop constraint activity_log_user_id_fkey,
  add constraint activity_log_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;
alter table bulk_jobs drop constraint bulk_jobs_created_by_fkey,
  add constraint bulk_jobs_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;
alter table presets drop constraint presets_created_by_fkey,
  add constraint presets_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;
alter table connections drop constraint connections_created_by_fkey,
  add constraint connections_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

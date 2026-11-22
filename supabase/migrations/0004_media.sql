-- biblioteca de mídia: metadados extras + bucket privado `media`
alter table media add column mime_type text;
alter table media add column duration_sec numeric;
create index media_folder_idx on media(folder_id, name);

-- guardado: em ambiente sem Supabase Storage (testes pglite) não há storage.buckets
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media', 'media', false, 4294967296, array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime'])
    on conflict (id) do nothing;
  end if;
end $$;

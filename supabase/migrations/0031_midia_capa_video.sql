-- Capa personalizada do vídeo: uma imagem da Biblioteca de Mídia que o worker envia como image_hash no criativo.
-- Apagar a imagem limpa a capa (o vídeo volta a usar a miniatura gerada pela Meta).
-- Quem pode definir é quem pode editar a mídia: a política media_write (0001, can_write) já cobre a coluna nova.
alter table media add column if not exists thumbnail_media_id uuid references media(id) on delete set null;
-- o on delete set null procura os vídeos que usam a imagem apagada
create index if not exists media_thumbnail_media_id_idx on media (thumbnail_media_id) where thumbnail_media_id is not null;

-- check não lê outra linha: o tipo da capa é conferido por gatilho, nos dois sentidos (definir a capa e mudar o tipo da imagem)
create or replace function media_capa_valida() returns trigger
  language plpgsql set search_path = public as $$
begin
  if new.thumbnail_media_id is not null and (new.kind <> 'video'
     or (select kind from media where id = new.thumbnail_media_id) is distinct from 'image') then
    raise exception 'A capa precisa ser uma imagem e só vale para vídeo.' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.kind <> 'image' and exists (select 1 from media where thumbnail_media_id = new.id) then
    raise exception 'Esta mídia é capa de um vídeo e precisa continuar imagem.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function media_capa_valida() from public, anon, authenticated;
drop trigger if exists media_capa_valida on media;
create trigger media_capa_valida before insert or update of thumbnail_media_id, kind on media
  for each row execute function media_capa_valida();

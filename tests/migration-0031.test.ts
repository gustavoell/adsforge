import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const GESTOR = "31000000-0000-0000-0000-000000000001";
const VISUALIZADOR = "31000000-0000-0000-0000-000000000002";
const VIDEO = "31000000-0000-0000-0000-000000000011";
const OUTRO_VIDEO = "31000000-0000-0000-0000-000000000012";
const IMG = "31000000-0000-0000-0000-000000000021";
const IMG_2 = "31000000-0000-0000-0000-000000000022";
let db: PGlite;

async function como<T>(uid: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  }
}

const capaDe = async (id: string) =>
  (await db.query<{ thumbnail_media_id: string | null }>("select thumbnail_media_id from media where id = $1", [id])).rows[0].thumbnail_media_id;
const definir = (uid: string, video: string, capa: string | null) =>
  como<{ id: string }>(uid, "update media set thumbnail_media_id = $2 where id = $1 returning id", [video, capa]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create role authenticated; create role anon; create role service_role;
    grant usage on schema auth to authenticated, anon, service_role;
    grant usage on schema public to authenticated, anon, service_role;
    alter default privileges in schema public grant all on tables to authenticated, anon, service_role;
  `);
  await db.exec(readFileSync("supabase/migrations/0001_init.sql", "utf8"));
  await db.exec(`
    insert into auth.users(id) values ('${GESTOR}'), ('${VISUALIZADOR}');
    insert into members(user_id,name,role) values ('${GESTOR}','g','gestor'), ('${VISUALIZADOR}','v','visualizador');
    insert into media(id,name,kind,storage_path) values
      ('${VIDEO}','v.mp4','video','v/v.mp4'), ('${OUTRO_VIDEO}','w.mp4','video','w/w.mp4'),
      ('${IMG}','capa.jpg','image','i/capa.jpg'), ('${IMG_2}','outra.jpg','image','i/outra.jpg');
  `);
  await db.exec(readFileSync("supabase/migrations/0031_midia_capa_video.sql", "utf8"));
});

describe("0031 media.thumbnail_media_id", () => {
  it("mídia existente fica sem capa (o worker segue com a miniatura da Meta)", async () => {
    expect(await capaDe(VIDEO)).toBeNull();
  });

  it("quem edita a mídia define uma imagem como capa do vídeo; o visualizador não", async () => {
    expect(await definir(GESTOR, VIDEO, IMG)).toEqual([{ id: VIDEO }]);
    expect(await capaDe(VIDEO)).toBe(IMG);
    // RLS media_write: a linha nem aparece para o update do visualizador
    expect(await definir(VISUALIZADOR, VIDEO, IMG_2)).toEqual([]);
    expect(await capaDe(VIDEO)).toBe(IMG);
  });

  it("recusa capa que aponta para um vídeo (inclusive o próprio)", async () => {
    await expect(definir(GESTOR, VIDEO, OUTRO_VIDEO)).rejects.toThrow(/capa precisa ser uma imagem/);
    await expect(definir(GESTOR, VIDEO, VIDEO)).rejects.toThrow(/capa precisa ser uma imagem/);
    expect(await capaDe(VIDEO)).toBe(IMG);
  });

  it("recusa capa em imagem e mídia nova com capa de vídeo", async () => {
    await expect(definir(GESTOR, IMG_2, IMG)).rejects.toThrow(/só vale para vídeo/);
    await expect(db.query(`insert into media(name,kind,storage_path,thumbnail_media_id) values ('x','video','x/x.mp4','${OUTRO_VIDEO}')`)).rejects.toThrow(/capa precisa ser uma imagem/);
  });

  it("a imagem que é capa não vira vídeo", async () => {
    await expect(db.query(`update media set kind = 'video' where id = '${IMG}'`)).rejects.toThrow(/precisa continuar imagem/);
  });

  it("remover a capa volta a null", async () => {
    await definir(GESTOR, OUTRO_VIDEO, IMG_2);
    expect(await definir(GESTOR, OUTRO_VIDEO, null)).toEqual([{ id: OUTRO_VIDEO }]);
    expect(await capaDe(OUTRO_VIDEO)).toBeNull();
  });

  it("apagar a imagem da capa zera a coluna e mantém o vídeo", async () => {
    await db.query(`delete from media where id = '${IMG}'`);
    expect(await capaDe(VIDEO)).toBeNull();
  });
});

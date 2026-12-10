import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const MANAGER = "31000000-0000-0000-0000-000000000001";
const VIEWER = "31000000-0000-0000-0000-000000000002";
const VIDEO = "31000000-0000-0000-0000-000000000011";
const OTHER_VIDEO = "31000000-0000-0000-0000-000000000012";
const IMG = "31000000-0000-0000-0000-000000000021";
const IMG_2 = "31000000-0000-0000-0000-000000000022";
let db: PGlite;

async function asUser<T>(uid: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  }
}

const thumbnailOf = async (id: string) =>
  (await db.query<{ thumbnail_media_id: string | null }>("select thumbnail_media_id from media where id = $1", [id])).rows[0].thumbnail_media_id;
const setThumbnail = (uid: string, video: string, thumbnail: string | null) =>
  asUser<{ id: string }>(uid, "update media set thumbnail_media_id = $2 where id = $1 returning id", [video, thumbnail]);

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
    insert into auth.users(id) values ('${MANAGER}'), ('${VIEWER}');
    insert into members(user_id,name,role) values ('${MANAGER}','g','gestor'), ('${VIEWER}','v','visualizador');
    insert into media(id,name,kind,storage_path) values
      ('${VIDEO}','v.mp4','video','v/v.mp4'), ('${OTHER_VIDEO}','w.mp4','video','w/w.mp4'),
      ('${IMG}','capa.jpg','image','i/capa.jpg'), ('${IMG_2}','outra.jpg','image','i/outra.jpg');
  `);
  await db.exec(readFileSync("supabase/migrations/0031_midia_capa_video.sql", "utf8"));
});

describe("0031 media.thumbnail_media_id", () => {
  it("existing media has no thumbnail (the worker keeps Meta's picture)", async () => {
    expect(await thumbnailOf(VIDEO)).toBeNull();
  });

  it("whoever edits media sets an image as the video thumbnail; the viewer cannot", async () => {
    expect(await setThumbnail(MANAGER, VIDEO, IMG)).toEqual([{ id: VIDEO }]);
    expect(await thumbnailOf(VIDEO)).toBe(IMG);
    // RLS media_write: the row does not even show up for the viewer's update
    expect(await setThumbnail(VIEWER, VIDEO, IMG_2)).toEqual([]);
    expect(await thumbnailOf(VIDEO)).toBe(IMG);
  });

  it("rejects a thumbnail pointing to a video (including itself)", async () => {
    await expect(setThumbnail(MANAGER, VIDEO, OTHER_VIDEO)).rejects.toThrow(/capa precisa ser uma imagem/);
    await expect(setThumbnail(MANAGER, VIDEO, VIDEO)).rejects.toThrow(/capa precisa ser uma imagem/);
    expect(await thumbnailOf(VIDEO)).toBe(IMG);
  });

  it("rejects a thumbnail on an image and new media with a video thumbnail", async () => {
    await expect(setThumbnail(MANAGER, IMG_2, IMG)).rejects.toThrow(/só vale para vídeo/);
    await expect(db.query(`insert into media(name,kind,storage_path,thumbnail_media_id) values ('x','video','x/x.mp4','${OTHER_VIDEO}')`)).rejects.toThrow(/capa precisa ser uma imagem/);
  });

  it("an image used as a thumbnail cannot become a video", async () => {
    await expect(db.query(`update media set kind = 'video' where id = '${IMG}'`)).rejects.toThrow(/precisa continuar imagem/);
  });

  it("removing the thumbnail sets it back to null", async () => {
    await setThumbnail(MANAGER, OTHER_VIDEO, IMG_2);
    expect(await setThumbnail(MANAGER, OTHER_VIDEO, null)).toEqual([{ id: OTHER_VIDEO }]);
    expect(await thumbnailOf(OTHER_VIDEO)).toBeNull();
  });

  it("deleting the thumbnail image clears the column and keeps the video", async () => {
    await db.query(`delete from media where id = '${IMG}'`);
    expect(await thumbnailOf(VIDEO)).toBeNull();
  });
});

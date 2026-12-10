import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const OWNER = "20000000-0000-0000-0000-000000000001";
const MANAGER = "20000000-0000-0000-0000-000000000002";
const VIEWER = "20000000-0000-0000-0000-000000000003";
const OUTSIDER = "20000000-0000-0000-0000-000000000004"; // logged in, but not a member
let db: PGlite;

// runs the SQL as a logged-in user (authenticated RLS) and switches back to the superuser
async function asUser<T>(uid: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  }
}

const rate = (uid: string, slug: string, stars: number) =>
  asUser(uid, "insert into tutorial_ratings(slug, stars) values ($1, $2) on conflict (slug, user_id) do update set stars = excluded.stars, updated_at = now()", [slug, stars]);
const vote = (uid: string, slug: string, helpful: boolean) =>
  asUser(uid, "insert into help_article_feedback(slug, helpful) values ($1, $2) on conflict (slug, user_id) do update set helpful = excluded.helpful, updated_at = now()", [slug, helpful]);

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
  for (const f of ["0001_init", "0018_tutoriais_avaliacoes_ajuda_feedback"]) {
    await db.exec(readFileSync(`supabase/migrations/${f}.sql`, "utf8"));
  }
  await db.exec(`
    insert into auth.users(id) values ('${OWNER}'), ('${MANAGER}'), ('${VIEWER}'), ('${OUTSIDER}');
    insert into members(user_id,name,role) values ('${OWNER}','Dona','dono'), ('${MANAGER}','Gil','gestor'), ('${VIEWER}','Vera','visualizador');
  `);
});

describe("0018 tutorial_ratings", () => {
  it("each member has one rating per video: rating again replaces it, and everyone sees the average and count", async () => {
    await rate(MANAGER, "visao-geral", 3);
    await rate(MANAGER, "visao-geral", 5);
    await rate(VIEWER, "visao-geral", 4);
    const [r] = await asUser<{ n: number; media: string }>(OWNER, "select count(*)::int as n, round(avg(stars), 1)::text as media from tutorial_ratings where slug = 'visao-geral'");
    expect(r).toEqual({ n: 2, media: "4.5" });
    await expect(asUser(MANAGER, "insert into tutorial_ratings(slug, stars) values ('visao-geral', 2)")).rejects.toThrow();
  });

  it("a rating outside 1..5 and an invalid slug are rejected", async () => {
    await expect(rate(MANAGER, "outro", 0)).rejects.toThrow();
    await expect(rate(MANAGER, "outro", 6)).rejects.toThrow();
    await expect(rate(MANAGER, "../x", 3)).rejects.toThrow();
  });

  it("a non-member cannot rate, nobody saves a rating on behalf of someone else and nobody deletes ratings", async () => {
    await expect(rate(OUTSIDER, "visao-geral", 5)).rejects.toThrow();
    await expect(asUser(MANAGER, `insert into tutorial_ratings(slug, user_id, stars) values ('x', '${VIEWER}', 1)`)).rejects.toThrow();
    await asUser(MANAGER, `update tutorial_ratings set stars = 1 where user_id = '${VIEWER}'`);
    await expect(asUser(MANAGER, "delete from tutorial_ratings")).rejects.toThrow();
    const [v] = (await db.query<{ stars: number }>(`select stars from tutorial_ratings where user_id = '${VIEWER}'`)).rows;
    expect(v.stars).toBe(4);
  });
});

describe("0018 tutorial_comments", () => {
  it("author and name come from the logged-in user (the browser does not choose) and the text is saved trimmed", async () => {
    const [c] = await asUser<{ user_id: string; author_name: string; body: string; lang: string }>(MANAGER,
      `insert into tutorial_comments(slug, body, user_id, author_name) values ('visao-geral', '  Muito bom  ', '${OWNER}', 'Fingido') returning user_id, author_name, body, lang`);
    expect(c).toEqual({ user_id: MANAGER, author_name: "Gil", body: "Muito bom", lang: "pt" });
  });

  it("a comment shorter than 2 or longer than 1,000 characters, or in an unknown language, is rejected", async () => {
    await expect(asUser(MANAGER, "insert into tutorial_comments(slug, body) values ('visao-geral', '  a ')")).rejects.toThrow();
    await expect(asUser(MANAGER, "insert into tutorial_comments(slug, body) values ('visao-geral', $1)", ["x".repeat(1001)])).rejects.toThrow();
    await expect(asUser(MANAGER, "insert into tutorial_comments(slug, body, lang) values ('visao-geral', 'oi oi', 'es')")).rejects.toThrow();
    await asUser(MANAGER, "insert into tutorial_comments(slug, body, lang) values ('visao-geral', $1, 'en')", ["x".repeat(1000)]);
  });

  it("all members read; a non-member can neither read nor post", async () => {
    expect((await asUser(VIEWER, "select 1 from tutorial_comments where slug = 'visao-geral'")).length).toBe(2);
    expect((await asUser(OUTSIDER, "select 1 from tutorial_comments")).length).toBe(0);
    await expect(asUser(OUTSIDER, "insert into tutorial_comments(slug, body) values ('visao-geral', 'oi oi')")).rejects.toThrow();
  });

  it("each user deletes only their own comments, and nobody edits", async () => {
    await asUser(VIEWER, "insert into tutorial_comments(slug, body) values ('visao-geral', 'da Vera')");
    await asUser(OWNER, "delete from tutorial_comments where author_name = 'Vera'"); // not even the owner deletes other people's comments
    await asUser(MANAGER, "delete from tutorial_comments where author_name = 'Vera'");
    expect((await db.query("select 1 from tutorial_comments where author_name = 'Vera'")).rows.length).toBe(1);
    await expect(asUser(VIEWER, "update tutorial_comments set body = 'editado' where author_name = 'Vera'")).rejects.toThrow();
    await asUser(VIEWER, "delete from tutorial_comments where author_name = 'Vera'");
    expect((await db.query("select 1 from tutorial_comments where author_name = 'Vera'")).rows.length).toBe(0);
  });

  it("the comment keeps the author's name when their account is removed", async () => {
    await db.exec(`insert into auth.users(id) values ('20000000-0000-0000-0000-000000000005');
      insert into members(user_id,name,role) values ('20000000-0000-0000-0000-000000000005','Saiu','gestor');`);
    await asUser("20000000-0000-0000-0000-000000000005", "insert into tutorial_comments(slug, body) values ('visao-geral', 'tchau')");
    await db.exec("delete from auth.users where id = '20000000-0000-0000-0000-000000000005'");
    const [c] = (await db.query<{ user_id: string | null; author_name: string }>("select user_id, author_name from tutorial_comments where body = 'tchau'")).rows;
    expect(c).toEqual({ user_id: null, author_name: "Saiu" });
  });
});

describe("0018 help_article_feedback", () => {
  it("one vote per member and article; voting again replaces the vote", async () => {
    await vote(MANAGER, "visao-geral", true);
    await vote(MANAGER, "visao-geral", false);
    expect(await asUser(MANAGER, "select helpful from help_article_feedback")).toEqual([{ helpful: false }]);
    await expect(asUser(MANAGER, "insert into help_article_feedback(slug, helpful) values ('visao-geral', true)")).rejects.toThrow();
  });

  it("each member sees only their own vote; the owner sees all; a non-member cannot vote", async () => {
    await vote(VIEWER, "visao-geral", true);
    expect((await asUser(MANAGER, "select 1 from help_article_feedback")).length).toBe(1);
    expect((await asUser(OWNER, "select 1 from help_article_feedback")).length).toBe(2);
    await expect(vote(OUTSIDER, "visao-geral", true)).rejects.toThrow();
    await expect(asUser(MANAGER, "delete from help_article_feedback")).rejects.toThrow();
  });
});

describe("0018 grants", () => {
  it("anon has no permission at all on the new tables", async () => {
    await db.exec("set role anon");
    try {
      for (const t of ["tutorial_ratings", "tutorial_comments", "help_article_feedback"]) {
        await expect(db.query(`select 1 from ${t}`)).rejects.toThrow();
      }
    } finally {
      await db.exec("reset role");
    }
  });
});

import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "fs";
import { beforeAll, describe, expect, it } from "vitest";

const DONO = "20000000-0000-0000-0000-000000000001";
const GESTOR = "20000000-0000-0000-0000-000000000002";
const VISU = "20000000-0000-0000-0000-000000000003";
const FORA = "20000000-0000-0000-0000-000000000004"; // logado, mas não é membro
let db: PGlite;

// roda o SQL como um usuário logado (RLS de authenticated) e volta ao superusuário
async function como<T>(uid: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
  }
}

const notar = (uid: string, slug: string, stars: number) =>
  como(uid, "insert into tutorial_ratings(slug, stars) values ($1, $2) on conflict (slug, user_id) do update set stars = excluded.stars, updated_at = now()", [slug, stars]);
const votar = (uid: string, slug: string, helpful: boolean) =>
  como(uid, "insert into help_article_feedback(slug, helpful) values ($1, $2) on conflict (slug, user_id) do update set helpful = excluded.helpful, updated_at = now()", [slug, helpful]);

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
    insert into auth.users(id) values ('${DONO}'), ('${GESTOR}'), ('${VISU}'), ('${FORA}');
    insert into members(user_id,name,role) values ('${DONO}','Dona','dono'), ('${GESTOR}','Gil','gestor'), ('${VISU}','Vera','visualizador');
  `);
});

describe("0018 tutorial_ratings", () => {
  it("cada membro tem uma nota por vídeo: votar de novo troca a nota, e todos veem média e contagem", async () => {
    await notar(GESTOR, "visao-geral", 3);
    await notar(GESTOR, "visao-geral", 5);
    await notar(VISU, "visao-geral", 4);
    const [r] = await como<{ n: number; media: string }>(DONO, "select count(*)::int as n, round(avg(stars), 1)::text as media from tutorial_ratings where slug = 'visao-geral'");
    expect(r).toEqual({ n: 2, media: "4.5" });
    await expect(como(GESTOR, "insert into tutorial_ratings(slug, stars) values ('visao-geral', 2)")).rejects.toThrow();
  });

  it("nota fora de 1..5 e slug inválido são recusados", async () => {
    await expect(notar(GESTOR, "outro", 0)).rejects.toThrow();
    await expect(notar(GESTOR, "outro", 6)).rejects.toThrow();
    await expect(notar(GESTOR, "../x", 3)).rejects.toThrow();
  });

  it("não-membro não avalia, ninguém grava nota em nome de outro e ninguém apaga notas", async () => {
    await expect(notar(FORA, "visao-geral", 5)).rejects.toThrow();
    await expect(como(GESTOR, `insert into tutorial_ratings(slug, user_id, stars) values ('x', '${VISU}', 1)`)).rejects.toThrow();
    await como(GESTOR, `update tutorial_ratings set stars = 1 where user_id = '${VISU}'`);
    await expect(como(GESTOR, "delete from tutorial_ratings")).rejects.toThrow();
    const [v] = (await db.query<{ stars: number }>(`select stars from tutorial_ratings where user_id = '${VISU}'`)).rows;
    expect(v.stars).toBe(4);
  });
});

describe("0018 tutorial_comments", () => {
  it("autor e nome vêm de quem está logado (o navegador não escolhe) e o texto é gravado sem espaços nas pontas", async () => {
    const [c] = await como<{ user_id: string; author_name: string; body: string; lang: string }>(GESTOR,
      `insert into tutorial_comments(slug, body, user_id, author_name) values ('visao-geral', '  Muito bom  ', '${DONO}', 'Fingido') returning user_id, author_name, body, lang`);
    expect(c).toEqual({ user_id: GESTOR, author_name: "Gil", body: "Muito bom", lang: "pt" });
  });

  it("comentário com menos de 2 ou mais de 1.000 caracteres, ou idioma desconhecido, é recusado", async () => {
    await expect(como(GESTOR, "insert into tutorial_comments(slug, body) values ('visao-geral', '  a ')")).rejects.toThrow();
    await expect(como(GESTOR, "insert into tutorial_comments(slug, body) values ('visao-geral', $1)", ["x".repeat(1001)])).rejects.toThrow();
    await expect(como(GESTOR, "insert into tutorial_comments(slug, body, lang) values ('visao-geral', 'oi oi', 'es')")).rejects.toThrow();
    await como(GESTOR, "insert into tutorial_comments(slug, body, lang) values ('visao-geral', $1, 'en')", ["x".repeat(1000)]);
  });

  it("todos os membros leem; não-membro não lê nem publica", async () => {
    expect((await como(VISU, "select 1 from tutorial_comments where slug = 'visao-geral'")).length).toBe(2);
    expect((await como(FORA, "select 1 from tutorial_comments")).length).toBe(0);
    await expect(como(FORA, "insert into tutorial_comments(slug, body) values ('visao-geral', 'oi oi')")).rejects.toThrow();
  });

  it("cada um apaga só os próprios comentários, e ninguém edita", async () => {
    await como(VISU, "insert into tutorial_comments(slug, body) values ('visao-geral', 'da Vera')");
    await como(DONO, "delete from tutorial_comments where author_name = 'Vera'"); // nem o dono apaga o dos outros
    await como(GESTOR, "delete from tutorial_comments where author_name = 'Vera'");
    expect((await db.query("select 1 from tutorial_comments where author_name = 'Vera'")).rows.length).toBe(1);
    await expect(como(VISU, "update tutorial_comments set body = 'editado' where author_name = 'Vera'")).rejects.toThrow();
    await como(VISU, "delete from tutorial_comments where author_name = 'Vera'");
    expect((await db.query("select 1 from tutorial_comments where author_name = 'Vera'")).rows.length).toBe(0);
  });

  it("o comentário fica com o nome do autor quando a conta dele é removida", async () => {
    await db.exec(`insert into auth.users(id) values ('20000000-0000-0000-0000-000000000005');
      insert into members(user_id,name,role) values ('20000000-0000-0000-0000-000000000005','Saiu','gestor');`);
    await como("20000000-0000-0000-0000-000000000005", "insert into tutorial_comments(slug, body) values ('visao-geral', 'tchau')");
    await db.exec("delete from auth.users where id = '20000000-0000-0000-0000-000000000005'");
    const [c] = (await db.query<{ user_id: string | null; author_name: string }>("select user_id, author_name from tutorial_comments where body = 'tchau'")).rows;
    expect(c).toEqual({ user_id: null, author_name: "Saiu" });
  });
});

describe("0018 help_article_feedback", () => {
  it("um voto por membro e artigo; votar de novo troca o voto", async () => {
    await votar(GESTOR, "visao-geral", true);
    await votar(GESTOR, "visao-geral", false);
    expect(await como(GESTOR, "select helpful from help_article_feedback")).toEqual([{ helpful: false }]);
    await expect(como(GESTOR, "insert into help_article_feedback(slug, helpful) values ('visao-geral', true)")).rejects.toThrow();
  });

  it("cada membro vê só o próprio voto; o dono vê todos; não-membro não vota", async () => {
    await votar(VISU, "visao-geral", true);
    expect((await como(GESTOR, "select 1 from help_article_feedback")).length).toBe(1);
    expect((await como(DONO, "select 1 from help_article_feedback")).length).toBe(2);
    await expect(votar(FORA, "visao-geral", true)).rejects.toThrow();
    await expect(como(GESTOR, "delete from help_article_feedback")).rejects.toThrow();
  });
});

describe("0018 grants", () => {
  it("anon não tem permissão nenhuma nas tabelas novas", async () => {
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

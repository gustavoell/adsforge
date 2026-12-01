-- Tutoriais: nota de 1 a 5 e comentários de cada vídeo; Central de Ajuda: "Isso ajudou?" de cada artigo, como na referência.
-- slug = o slug do artigo/vídeo de src/app/(app)/ajuda/conteudo.ts (conteúdo estático no código, por isso sem FK).

-- Uma nota por membro e vídeo (chave primária); clicar outra estrela troca a nota, como na referência (PUT /rating).
-- Todos os membros leem as notas para a média e a contagem; cada um grava só a própria. Não há apagar.
create table if not exists tutorial_ratings (
  slug text not null constraint tutorial_ratings_slug_check check (slug ~ '^[a-z0-9-]{1,120}$'),
  user_id uuid not null default auth.uid() references members(user_id) on delete cascade,
  stars smallint not null constraint tutorial_ratings_stars_check check (stars between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (slug, user_id)
);

alter table tutorial_ratings enable row level security;
create policy tutorial_ratings_read on tutorial_ratings for select using (is_member());
create policy tutorial_ratings_insert on tutorial_ratings for insert with check (is_member() and user_id = auth.uid());
create policy tutorial_ratings_update on tutorial_ratings for update
  using (user_id = auth.uid()) with check (is_member() and user_id = auth.uid());

revoke all on tutorial_ratings from anon;
revoke delete on tutorial_ratings from authenticated;
grant select, insert, update on tutorial_ratings to authenticated;

-- Comentários por vídeo e idioma ("Seu comentário aparece para quem assiste em português"), de 2 a 1.000 caracteres.
-- Todos os membros leem; cada um publica em seu nome e apaga só os próprios (botão Apagar da referência). Não há editar.
-- author_name é gravado no comentário: members só deixa o gestor ler a própria linha, e o nome fica se o membro sair.
create table if not exists tutorial_comments (
  id uuid primary key default gen_random_uuid(),
  slug text not null constraint tutorial_comments_slug_check check (slug ~ '^[a-z0-9-]{1,120}$'),
  lang text not null default 'pt' constraint tutorial_comments_lang_check check (lang in ('pt', 'en')),
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  author_name text not null,
  body text not null constraint tutorial_comments_body_check check (char_length(btrim(body)) between 2 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists tutorial_comments_slug_idx on tutorial_comments (slug, lang, created_at desc);

-- autor = quem está logado e o nome vem de members: o navegador não escolhe autor nem nome
create or replace function tutorial_comments_author() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  new.user_id := coalesce(auth.uid(), new.user_id);
  new.author_name := (select name from members where user_id = new.user_id);
  new.body := btrim(new.body);
  return new;
end $$;
revoke all on function tutorial_comments_author() from public, anon, authenticated;
drop trigger if exists tutorial_comments_author on tutorial_comments;
create trigger tutorial_comments_author before insert on tutorial_comments
  for each row execute function tutorial_comments_author();

alter table tutorial_comments enable row level security;
create policy tutorial_comments_read on tutorial_comments for select using (is_member());
create policy tutorial_comments_insert on tutorial_comments for insert with check (is_member() and user_id = auth.uid());
create policy tutorial_comments_delete on tutorial_comments for delete using (is_member() and user_id = auth.uid());

revoke all on tutorial_comments from anon;
revoke update on tutorial_comments from authenticated;
grant select, insert, delete on tutorial_comments to authenticated;

-- "Isso ajudou?" Sim/Não: um voto por membro e artigo; votar de novo troca o voto.
-- Cada membro lê o próprio; o dono lê todos (para saber quais artigos precisam melhorar).
create table if not exists help_article_feedback (
  slug text not null constraint help_article_feedback_slug_check check (slug ~ '^[a-z0-9-]{1,120}$'),
  user_id uuid not null default auth.uid() references members(user_id) on delete cascade,
  helpful boolean not null,
  updated_at timestamptz not null default now(),
  primary key (slug, user_id)
);

alter table help_article_feedback enable row level security;
create policy help_article_feedback_read on help_article_feedback for select using (user_id = auth.uid() or is_dono());
create policy help_article_feedback_insert on help_article_feedback for insert with check (is_member() and user_id = auth.uid());
create policy help_article_feedback_update on help_article_feedback for update
  using (user_id = auth.uid()) with check (is_member() and user_id = auth.uid());

revoke all on help_article_feedback from anon;
revoke delete on help_article_feedback from authenticated;
grant select, insert, update on help_article_feedback to authenticated;

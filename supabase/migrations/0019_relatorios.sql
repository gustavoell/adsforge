-- Relatórios: instantâneo gerado pela tela /relatorios (sem a tabela, a tela cai na prévia ao vivo).
-- Cada membro vê e mexe nos seus; o dono vê e apaga os de todos.
create table if not exists relatorios (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  tipo text not null check (tipo in ('mensal','semanal','campanha','personalizado')),
  status text not null default 'processando' check (status in ('processando','pronto','erro')),
  desde date not null,
  ate date not null check (ate >= desde and ate - desde <= 92),
  contas uuid[] not null default '{}' check (cardinality(contas) <= 15),
  metricas text[] not null default '{}',
  dados jsonb check (dados is null or pg_column_size(dados) < 1048576),
  erro text check (erro is null or char_length(erro) <= 2000),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists relatorios_autor_data on relatorios (created_by, created_at desc);
alter table relatorios enable row level security;
create policy relatorios_read on relatorios for select using (is_member() and (is_dono() or created_by = auth.uid()));
create policy relatorios_insert on relatorios for insert with check (is_member() and created_by = auth.uid());
create policy relatorios_update on relatorios for update using (is_member() and created_by = auth.uid()) with check (is_member() and created_by = auth.uid());
create policy relatorios_delete on relatorios for delete using (is_member() and (is_dono() or created_by = auth.uid()));
revoke all on relatorios from anon;
grant select, insert, update, delete on relatorios to authenticated;

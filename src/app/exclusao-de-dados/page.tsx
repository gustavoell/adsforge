import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { admin } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Exclusão de dados · AdsForge" };

type Busca = Promise<{ codigo?: string | string[] }>;
const caixa = "space-y-1 rounded-xl border bg-card p-4";

// status do pedido que a Meta enviou para /api/meta/data-deletion (o link com ?codigo= vem dela)
async function Pedido({ searchParams }: { searchParams: Busca }) {
  const { codigo } = await searchParams;
  if (codigo === undefined) return null;
  if (typeof codigo !== "string" || !/^[0-9a-f]{16}$/.test(codigo)) {
    return <div role="status" className={caixa}>Código de confirmação inválido. Confira o link que o Facebook mostrou.</div>;
  }
  const { data, error } = await admin()
    .from("activity_log")
    .select("result,created_at")
    .eq("action", "meta.exclusao_dados")
    .eq("detail->>codigo", codigo)
    .maybeSingle();
  if (error) return <div role="status" className={caixa}>Não foi possível consultar o pedido agora. Tente de novo em alguns minutos.</div>;
  if (!data) return <div role="status" className={caixa}>Não encontramos o código {codigo}. Confira o link que o Facebook mostrou ou fale com o administrador da sua equipe.</div>;
  const quando = new Date(data.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return (
    <div role="status" className={caixa}>
      <p className="font-medium text-foreground">Pedido recebido. Código de confirmação: <span className="font-mono">{codigo}</span></p>
      <p>
        {data.result === "ok"
          ? `Status: concluído em ${quando}. O nome, o ID e o token de acesso do seu perfil do Facebook foram apagados do AdsForge.`
          : `Status: recebido em ${quando}, mas a exclusão automática não terminou. O pedido ficou registrado e o administrador da equipe vai concluí-la.`}
      </p>
    </div>
  );
}

// Pública (lista PUBLIC do proxy): é a página de instruções e de acompanhamento que a Meta mostra à pessoa.
export default function ExclusaoDeDadosPage({ searchParams }: { searchParams: Busca }) {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-6 py-10 text-sm leading-relaxed text-muted-foreground">
      <Logo />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-foreground">Exclusão de dados</h1>
        <p>
          O AdsForge guarda o nome e o ID do seu perfil do Facebook e um token de acesso criptografado, usados para gerenciar as campanhas da empresa. Você
          pode apagar esses dados de duas formas.
        </p>
      </header>

      {/* cacheComponents: searchParams é dado da requisição, então fica dentro de Suspense */}
      <Suspense fallback={null}>
        <Pedido searchParams={searchParams} />
      </Suspense>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-foreground">Pelo AdsForge</h2>
        <p>
          Em <strong>Perfis Facebook</strong>, clique em <strong>Remover</strong> no seu perfil. O token de acesso e os dados do perfil (nome, ID,
          permissões e os portfólios e páginas sincronizados por ele) são apagados na hora. Só o dono da equipe pode remover perfis: se não for você, fale
          com o administrador da sua equipe.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-foreground">Pelo Facebook</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>No Facebook, abra <strong>Configurações e privacidade › Configurações › Apps e sites</strong>.</li>
          <li>Encontre o app do AdsForge e clique em <strong>Remover</strong>. O token deixa de funcionar na hora e o perfil aparece como expirado no AdsForge.</li>
          <li>Peça também a exclusão dos dados que o app recebeu (o Facebook mostra essa opção ao remover o app ou na lista de apps removidos).</li>
        </ol>
        <p>
          Com o pedido de exclusão, o Facebook avisa o AdsForge, que apaga automaticamente o nome, o ID e o token do seu perfil. Você recebe um link para esta
          página com um código de confirmação para acompanhar o pedido.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-foreground">O que continua guardado</h2>
        <p>
          As contas de anúncio, os pixels, as campanhas criadas e o histórico de ações são registros da empresa e continuam no AdsForge, sem vínculo com o
          seu perfil. Para apagá-los também, fale com o administrador da sua equipe.
        </p>
      </section>

      <p>
        Mais detalhes na <Link href="/privacidade" className="text-primary hover:underline">política de privacidade</Link>.
      </p>
    </main>
  );
}

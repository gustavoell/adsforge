import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { admin } from "@/lib/supabase/admin";
import { Cartao, Moldura, destaque, linkTexto, numerada } from "../privacidade/moldura-legal";

export const metadata: Metadata = { title: "Exclusão de dados" };

type Busca = Promise<{ codigo?: string | string[] }>;
// as caixas do topo da referência (.info-box) têm 32px embaixo
const caixa = `${destaque} mt-6 mb-8 space-y-1`;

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
      <p className="font-medium">Pedido recebido. Código de confirmação: <span className="font-mono">{codigo}</span></p>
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
    <Moldura titulo="Exclusão de Dados" subtitulo="Como apagar os dados do seu perfil do Facebook" atualizacao="27 de novembro de 2026">
      <div className={caixa}>
        <p>
          O AdsForge guarda o nome e o ID do seu perfil do Facebook e um token de acesso criptografado, usados para gerenciar as campanhas da empresa. Você
          pode apagar esses dados de duas formas.
        </p>
      </div>

      {/* cacheComponents: searchParams é dado da requisição, então fica dentro de Suspense */}
      <Suspense fallback={null}>
        <Pedido searchParams={searchParams} />
      </Suspense>

      <Cartao titulo="Pelo AdsForge">
        <p>
          Em <strong>Perfis Facebook</strong>, clique em <strong>Remover</strong> no seu perfil. O token de acesso e os dados do perfil (nome, ID,
          permissões e os portfólios e páginas sincronizados por ele) são apagados na hora. Só o dono da equipe pode remover perfis: se não for você, fale
          com o administrador da sua equipe.
        </p>
      </Cartao>

      <Cartao titulo="Pelo Facebook">
        <ol className={numerada}>
          <li>No Facebook, abra <strong>Configurações e privacidade › Configurações › Apps e sites</strong>.</li>
          <li>Encontre o app do AdsForge e clique em <strong>Remover</strong>. O token deixa de funcionar na hora e o perfil aparece como expirado no AdsForge.</li>
          <li>Peça também a exclusão dos dados que o app recebeu (o Facebook mostra essa opção ao remover o app ou na lista de apps removidos).</li>
        </ol>
        <p>
          Com o pedido de exclusão, o Facebook avisa o AdsForge, que apaga automaticamente o nome, o ID e o token do seu perfil. Você recebe um link para esta
          página com um código de confirmação para acompanhar o pedido.
        </p>
      </Cartao>

      <Cartao titulo="O que continua guardado">
        <p>
          As contas de anúncio, os pixels, as campanhas criadas e o histórico de ações são registros da empresa e continuam no AdsForge, sem vínculo com o
          seu perfil. Para apagá-los também, fale com o administrador da sua equipe.
        </p>
        <p>
          Mais detalhes na <Link href="/privacidade" className={linkTexto}>política de privacidade</Link>.
        </p>
      </Cartao>
    </Moldura>
  );
}

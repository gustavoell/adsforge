import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { admin } from "@/lib/supabase/admin";
import { LegalCard, LegalFrame, infoBoxClass, textLinkClass, numberedListClass } from "../privacidade/legal-frame";

export const metadata: Metadata = { title: "Exclusão de dados" };

type DataDeletionSearch = Promise<{ codigo?: string | string[] }>;
// the reference boxes at the top (.info-box) have 32px below
const boxClass = `${infoBoxClass} mt-6 mb-8 space-y-1`;

// status of the request Meta sent to /api/meta/data-deletion (the link with ?codigo= comes from Meta)
async function RequestStatus({ searchParams }: { searchParams: DataDeletionSearch }) {
  const { codigo: code } = await searchParams;
  if (code === undefined) return null;
  if (typeof code !== "string" || !/^[0-9a-f]{16}$/.test(code)) {
    return <div role="status" className={boxClass}>Código de confirmação inválido. Confira o link que o Facebook mostrou.</div>;
  }
  const { data, error } = await admin()
    .from("activity_log")
    .select("result,created_at")
    .eq("action", "meta.exclusao_dados")
    .eq("detail->>codigo", code)
    .maybeSingle();
  if (error) return <div role="status" className={boxClass}>Não foi possível consultar o pedido agora. Tente de novo em alguns minutos.</div>;
  if (!data) return <div role="status" className={boxClass}>Não encontramos o código {code}. Confira o link que o Facebook mostrou ou fale com o administrador da sua equipe.</div>;
  const receivedAt = new Date(data.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return (
    <div role="status" className={boxClass}>
      <p className="font-medium">Pedido recebido. Código de confirmação: <span className="font-mono">{code}</span></p>
      <p>
        {data.result === "ok"
          ? `Status: concluído em ${receivedAt}. O nome, o ID e o token de acesso do seu perfil do Facebook foram apagados do AdsForge.`
          : `Status: recebido em ${receivedAt}, mas a exclusão automática não terminou. O pedido ficou registrado e o administrador da equipe vai concluí-la.`}
      </p>
    </div>
  );
}

// Public (proxy PUBLIC list): this is the instructions and tracking page Meta shows the person.
export default function DataDeletionPage({ searchParams }: { searchParams: DataDeletionSearch }) {
  return (
    <LegalFrame title="Exclusão de Dados" subtitle="Como apagar os dados do seu perfil do Facebook" lastUpdated="27 de novembro de 2026">
      <div className={boxClass}>
        <p>
          O AdsForge guarda o nome e o ID do seu perfil do Facebook e um token de acesso criptografado, usados para gerenciar as campanhas da empresa. Você
          pode apagar esses dados de duas formas.
        </p>
      </div>

      {/* cacheComponents: searchParams is request data, so it stays inside Suspense */}
      <Suspense fallback={null}>
        <RequestStatus searchParams={searchParams} />
      </Suspense>

      <LegalCard title="Pelo AdsForge">
        <p>
          Em <strong>Perfis Facebook</strong>, clique em <strong>Remover</strong> no seu perfil. O token de acesso e os dados do perfil (nome, ID,
          permissões e os portfólios e páginas sincronizados por ele) são apagados na hora. Só o dono da equipe pode remover perfis: se não for você, fale
          com o administrador da sua equipe.
        </p>
      </LegalCard>

      <LegalCard title="Pelo Facebook">
        <ol className={numberedListClass}>
          <li>No Facebook, abra <strong>Configurações e privacidade › Configurações › Apps e sites</strong>.</li>
          <li>Encontre o app do AdsForge e clique em <strong>Remover</strong>. O token deixa de funcionar na hora e o perfil aparece como expirado no AdsForge.</li>
          <li>Peça também a exclusão dos dados que o app recebeu (o Facebook mostra essa opção ao remover o app ou na lista de apps removidos).</li>
        </ol>
        <p>
          Com o pedido de exclusão, o Facebook avisa o AdsForge, que apaga automaticamente o nome, o ID e o token do seu perfil. Você recebe um link para esta
          página com um código de confirmação para acompanhar o pedido.
        </p>
      </LegalCard>

      <LegalCard title="O que continua guardado">
        <p>
          As contas de anúncio, os pixels, as campanhas criadas e o histórico de ações são registros da empresa e continuam no AdsForge, sem vínculo com o
          seu perfil. Para apagá-los também, fale com o administrador da sua equipe.
        </p>
        <p>
          Mais detalhes na <Link href="/privacidade" className={textLinkClass}>política de privacidade</Link>.
        </p>
      </LegalCard>
    </LegalFrame>
  );
}

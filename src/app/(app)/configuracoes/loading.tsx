import Loading from "../loading";

// limite de Suspense abaixo da faixa de abas: ao trocar de aba a faixa fica e só o conteúdo vira esqueleto
export default function ConfiguracoesLoading() {
  return <div className="mx-auto w-full max-w-4xl px-4 py-6 lg:px-8"><Loading /></div>;
}

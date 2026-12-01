import { PublicosView } from "./publicos-view";

// carregamento da referência: a tela já desenhada (0 público salvo, KPIs 0/-/-) com o loader no lugar da lista
export default function Loading() {
  return <PublicosView rows={[]} canWrite={false} contas={[]} carregando />;
}

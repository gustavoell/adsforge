// aparece na hora do clique enquanto a próxima tela carrega: o topo já está desenhado e a área mostra linhas-esqueleto, como na referência
export default function Loading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-2">
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-16 w-full animate-pulse rounded-lg bg-accent" />)}
    </div>
  );
}

// aparece na hora do clique enquanto a próxima tela carrega: círculo azul girando no centro, como no painel de referência
export default function Loading() {
  return (
    <div className="flex h-[60vh] items-center justify-center" role="status" aria-label="Carregando">
      <span className="size-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
    </div>
  );
}

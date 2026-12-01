// carregamento de Páginas na referência: dois blocos pulsando (barra 256x48 e o cartão de 600px), não o círculo geral
export default function Loading() {
  return (
    <div className="flex flex-col" role="status" aria-label="Carregando">
      <div className="mb-6 h-12 w-64 animate-pulse rounded-md bg-accent" />
      <div className="h-[600px] animate-pulse rounded-[16px] bg-accent" />
    </div>
  );
}

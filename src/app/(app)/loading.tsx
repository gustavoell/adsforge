// aparece na hora do clique enquanto a próxima tela carrega
export default function Loading() {
  return (
    <div className="animate-in fade-in-0 space-y-4 duration-150" aria-busy="true" aria-label="Carregando">
      <div className="rounded-[14px] border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="size-9 animate-pulse rounded-[10px] bg-secondary" />
          <div className="space-y-2">
            <div className="h-3.5 w-40 animate-pulse rounded bg-secondary" />
            <div className="h-2.5 w-24 animate-pulse rounded bg-secondary/70" />
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[74px] animate-pulse rounded-xl bg-secondary/70" />)}
        </div>
        <div className="mt-4 space-y-2">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-secondary/50" />)}
        </div>
      </div>
    </div>
  );
}

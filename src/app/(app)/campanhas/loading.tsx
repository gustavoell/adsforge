// skeletons from the reference while the Campaigns screen fetches from Meta
export default function Loading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-1 flex-col">
      <div className="mb-6 h-12 w-64 animate-pulse rounded-md bg-accent" />
      <div className="h-[600px] animate-pulse rounded-2xl bg-accent" />
    </div>
  );
}

// Pages loading state in the reference: two pulsing blocks (256x48 bar and the 600px card), not the generic spinner
export default function Loading() {
  return (
    <div className="flex flex-col" role="status" aria-label="Carregando">
      <div className="mb-6 h-12 w-64 animate-pulse rounded-md bg-accent" />
      <div className="h-[600px] animate-pulse rounded-[16px] bg-accent" />
    </div>
  );
}

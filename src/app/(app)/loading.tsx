// shows on click while the next screen loads: the header is already drawn and the area shows skeleton rows, as in the reference
export default function Loading() {
  return (
    <div role="status" aria-label="Carregando" className="flex flex-col gap-2">
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-16 w-full animate-pulse rounded-lg bg-accent" />)}
    </div>
  );
}

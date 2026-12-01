import type { Moeda } from "./preferencias-schema";

// bandeiras da lista Moeda da referência (1.2em, cantos de 2px)
const estrelas = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6; // de 30 em 30 graus a partir do topo
  return <circle key={i} cx={(10 + 3.6 * Math.sin(a)).toFixed(2)} cy={(7 - 3.6 * Math.cos(a)).toFixed(2)} r=".55" fill="#ffcc00" />;
});

export function Bandeira({ moeda }: { moeda: Moeda }) {
  const cls = "h-[1.2em] w-auto shrink-0 rounded-[2px]";
  if (moeda === "USD") {
    return (
      <svg viewBox="0 0 19 10" aria-hidden className={cls}>
        <rect width="19" height="10" fill="#fff" />
        <g fill="#b22234">{[0, 1.54, 3.08, 4.62, 6.15, 7.69, 9.23].map((y) => <rect key={y} y={y} width="19" height=".77" />)}</g>
        <rect width="7.6" height="5.38" fill="#3c3b6e" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 14" aria-hidden className={cls}>
      {moeda === "BRL" ? (
        <><rect width="20" height="14" fill="#009c3b" /><polygon points="10,1.5 18.5,7 10,12.5 1.5,7" fill="#ffdf00" /><circle cx="10" cy="7" r="3" fill="#002776" /></>
      ) : (
        <><rect width="20" height="14" fill="#003399" />{estrelas}</>
      )}
    </svg>
  );
}

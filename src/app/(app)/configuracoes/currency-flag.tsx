import type { Currency } from "./preferences-schema";

// flags of the reference's Moeda list (1.2em, 2px corners)
const stars = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6; // every 30 degrees starting from the top
  return <circle key={i} cx={(10 + 3.6 * Math.sin(a)).toFixed(2)} cy={(7 - 3.6 * Math.cos(a)).toFixed(2)} r=".55" fill="#ffcc00" />;
});

export function CurrencyFlag({ currency: currency }: { currency: Currency }) {
  const cls = "h-[1.2em] w-auto shrink-0 rounded-[2px]";
  if (currency === "USD") {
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
      {currency === "BRL" ? (
        <><rect width="20" height="14" fill="#009c3b" /><polygon points="10,1.5 18.5,7 10,12.5 1.5,7" fill="#ffdf00" /><circle cx="10" cy="7" r="3" fill="#002776" /></>
      ) : (
        <><rect width="20" height="14" fill="#003399" />{stars}</>
      )}
    </svg>
  );
}

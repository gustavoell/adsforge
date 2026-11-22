// seleção com Shift+clique (testada em tests/selection.test.ts)
// order = chaves na ordem exibida; anchor = último item clicado; devolve a nova seleção
export function rangeSelect(order: readonly string[], selected: readonly string[], anchor: string | null, key: string, shift: boolean): string[] {
  const on = !selected.includes(key);
  const a = anchor ? order.indexOf(anchor) : -1;
  const b = order.indexOf(key);
  const keys = shift && a >= 0 && b >= 0 ? order.slice(Math.min(a, b), Math.max(a, b) + 1) : [key];
  return on ? [...new Set([...selected, ...keys])] : selected.filter((k) => !keys.includes(k));
}

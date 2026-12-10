// cartão "Slots de página" do Dashboard (tests/dashboard-slots.test.ts): o mesmo volume que a tela Páginas mostra
import type { Page } from "@/lib/db-types";
import { slotsDaPagina, type Slots } from "../paginas/logica";

export type LinhaSlots = Pick<Page, "fb_page_id" | "blacklisted" | "ads_limit" | "ads_running" | "ads_volume_synced_at">;
export type SomaSlots = { livres: number; limite: number; paginas: number; semLimite: number };

// só páginas sincronizadas e fora da blacklist; página sem limite informado pela Meta não restringe,
// então conta entre as páginas mas não entra em livres/limite. null = nenhuma página sincronizada.
// pages tem uma linha por conexão e a sincronização grava o mesmo volume em todas: cada fb_page_id conta uma vez,
// pela linha que deixa menos livres (mesma regra de agregarVolume: nunca mais do que alguma conta consegue publicar)
export function somarSlots(paginas: readonly LinhaSlots[]): SomaSlots | null {
  const porPagina = new Map<string, Slots>();
  for (const p of paginas) {
    if (p.blacklisted) continue;
    const s = slotsDaPagina(p);
    if (!s) continue;
    const atual = porPagina.get(p.fb_page_id);
    if (!atual || (s.livres ?? Infinity) < (atual.livres ?? Infinity)) porPagina.set(p.fb_page_id, s);
  }
  if (!porPagina.size) return null;
  const soma: SomaSlots = { livres: 0, limite: 0, paginas: porPagina.size, semLimite: 0 };
  for (const s of porPagina.values()) {
    if (s.limite === null) soma.semLimite++;
    else { soma.limite += s.limite; soma.livres += s.livres ?? 0; }
  }
  return soma;
}

const n = (x: number) => x.toLocaleString("pt-BR");

export function cartaoSlots(s: SomaSlots | null): { value: string; sub?: string; trend?: string } {
  if (!s) return { value: "—", trend: "Não sincronizado" };
  return {
    value: s.semLimite === s.paginas ? "Sem limite" : `${n(s.livres)} / ${n(s.limite)}`,
    sub: s.paginas === 1 ? "1 página" : `${n(s.paginas)} páginas`,
    trend: s.semLimite && s.semLimite < s.paginas ? `${n(s.semLimite)} sem limite` : undefined,
  };
}

"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { IconAlertCircle, IconArrowLeft, IconRefresh } from "@/components/icons/tabler";
import { IconPalette } from "@/components/icons/tabler-midia-criar";
import { INDISPONIVEL } from "@/components/indisponivel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { anunciosRejeitados, type AdRejeitado } from "../../ferramentas-actions";

type R = Awaited<ReturnType<typeof anunciosRejeitados>>;
const data = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

export function RejeitadosView({ id }: { id: string }) {
  const router = useRouter();
  const [r, setR] = useState<R | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, start] = useTransition();
  const carregar = useCallback(() => start(async () => {
    const res = await anunciosRejeitados(id).catch((): R => ({ ok: false, error: "" }));
    setR(res); setSel(new Set());
  }), [id]);
  useEffect(() => { carregar(); }, [carregar]);

  const ads: AdRejeitado[] = r?.ok ? r.ads : [];
  const todos = ads.length > 0 && ads.every((a) => sel.has(a.id));
  const marcar = (k: string) => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const th = "h-10 px-3 text-left font-medium text-muted-foreground";

  return (
    // o layout já dá o recuo lateral (o px-4 lg:px-6 da referência)
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" aria-label="Voltar" title="Voltar" onClick={() => (history.length > 1 ? router.back() : router.push("/contas"))}><IconArrowLeft className="size-4" /></Button>
          <span className="flex size-10 items-center justify-center rounded-lg bg-destructive/10"><IconAlertCircle className="size-5 text-destructive" /></span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Anúncios rejeitados</h1>
            <p className="text-sm text-muted-foreground">{r?.ok ? `${ads.length} DISAPPROVED encontrados` : " "}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="h-8 gap-1.5 rounded-md px-2.5 text-sm" disabled={busy} onClick={carregar}><IconRefresh className={cn("mr-2 size-4", busy && "animate-spin")} /> Atualizar</Button>
          {/* trocar reprovados por "white" serve para driblar a revisão da Meta: só visual */}
          {/* focusableWhenDisabled: sem o atributo disabled o botão recebe o mouse, então a dica e o cursor aparecem (o Base UI continua bloqueando o clique) */}
          <Button className="h-8 cursor-not-allowed gap-1.5 rounded-md px-2.5 text-sm opacity-50 hover:bg-primary" disabled focusableWhenDisabled title={INDISPONIVEL}>
            <IconPalette className="mr-2 size-4" /> Substituir por white ({sel.size})
          </Button>
        </div>
      </div>
      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="space-y-1.5 p-6 pb-4">
          <h3 className="font-semibold leading-none">Lista</h3>
          <p className="text-sm text-muted-foreground">Anúncios reprovados na revisão da Meta. Abra no Gerenciador para ver e corrigir.</p>
        </div>
        <div className="px-6 pb-6">
          {!r ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-muted/40" />)}</div>
          ) : !r.ok ? (
            <p role="alert" className="py-10 text-center text-sm text-destructive">Falha ao carregar anúncios rejeitados. Tente atualizar.{r.error ? ` ${r.error}` : ""}</p>
          ) : !ads.length ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nenhum anúncio rejeitado nesta conta.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border">
                  <tr>
                    <th className="w-10 px-3"><input type="checkbox" aria-label="Selecionar todos" checked={todos} onChange={() => setSel(todos ? new Set() : new Set(ads.map((a) => a.id)))} /></th>
                    <th className={th}>Anúncio</th><th className={th}>Motivo</th><th className={th}>Atualizado</th><th className={th}>Tipo</th>
                  </tr>
                </thead>
                <tbody>
                  {ads.map((a) => (
                    <tr key={a.id} className="border-b border-border last:border-0 hover:bg-muted/50">
                      <td className="px-3 py-3"><input type="checkbox" aria-label={`Selecionar ${a.name}`} checked={sel.has(a.id)} onChange={() => marcar(a.id)} /></td>
                      <td className="max-w-72 px-3 py-3">
                        <a className="block truncate font-medium hover:underline" target="_blank" rel="noopener noreferrer" title="Abrir no Gerenciador"
                          href={`https://adsmanager.facebook.com/adsmanager/manage/ads?act=${r.act}&selected_ad_ids=${a.id}`}>{a.name}</a>
                        <span className="block truncate text-xs text-muted-foreground">{a.campanha} › {a.conjunto}</span>
                      </td>
                      <td className="max-w-96 px-3 py-3 text-xs">{a.motivos.length ? a.motivos.join(" • ") : <span className="text-muted-foreground">A Meta não informou o motivo.</span>}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{data(a.updated)}</td>
                      <td className="px-3 py-3">
                        <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap", a.catalogo ? "border-primary/20 bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground")}>{a.catalogo ? "Catálogo" : "Não-catálogo"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

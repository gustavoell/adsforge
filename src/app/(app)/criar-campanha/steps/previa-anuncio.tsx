"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Tabs } from "@base-ui/react/tabs";
import { AlertTriangle, Eye, Loader2, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { urlPreviaValida } from "../previa";
import { previaAnuncio, type PreviaAnuncio } from "../preview-actions";
import type { Draft } from "../types";

const aba = "inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-[8px] border border-transparent px-2 py-1 text-sm font-medium outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

// prévia oficial da Meta (generatepreviews) do 1º anúncio do plano; o iframe é da Meta, isolado por sandbox
export function PreviaAnuncio({ config, disabled }: { config: () => Draft; disabled?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [res, setRes] = useState<PreviaAnuncio | null>(null);
  const [tab, setTab] = useState<string>("");

  async function abrir() {
    setAberto(true);
    setCarregando(true);
    setRes(null);
    try {
      const r = await previaAnuncio(config());
      setRes(r);
      if (r.ok) setTab(r.formatos[0]?.formato ?? "");
    } catch {
      setRes({ ok: false, error: "Não foi possível gerar a pré-visualização." });
    } finally {
      setCarregando(false);
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={disabled || carregando} onClick={() => void abrir()}><Eye /> Pré-visualizar</Button>
      <Dialog.Root open={aberto} onOpenChange={setAberto}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50" />
          <Dialog.Popup className="fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[min(480px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-[14px] border border-border bg-background p-5 shadow-lg outline-none">
            <div className="pr-8">
              <Dialog.Title className="text-lg font-semibold leading-none">Pré-visualização do anúncio</Dialog.Title>
              <Dialog.Description className="mt-2 text-sm text-muted-foreground">
                {res?.ok ? `Primeiro anúncio do plano: ${res.anuncio}` : "Prévia gerada pela Meta para o primeiro anúncio do plano. A mídia vai para a biblioteca da conta (e é reaproveitada ao publicar); nenhum anúncio é criado."}
              </Dialog.Description>
            </div>
            {carregando && <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Gerando a prévia na Meta…</p>}
            {res && !res.ok && <p role="alert" className="flex gap-2 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{res.error}</p>}
            {res?.ok && (
              <Tabs.Root value={tab} onValueChange={(v) => setTab(String(v))} className="flex min-h-0 flex-1 flex-col gap-3">
                <Tabs.List activateOnFocus className="grid h-9 shrink-0 grid-cols-3 items-center rounded-[10px] bg-muted p-[3px] text-muted-foreground">
                  {res.formatos.map((f) => (
                    <Tabs.Tab key={f.formato} value={f.formato} className={cn(aba, tab === f.formato ? "border-input bg-input/30 text-foreground shadow-sm" : "text-muted-foreground")}>{f.rotulo}</Tabs.Tab>
                  ))}
                </Tabs.List>
                {res.formatos.map((f) => (
                  <Tabs.Panel key={f.formato} value={f.formato} className="flex min-h-0 flex-1 justify-center overflow-auto outline-none">
                    {f.ok && urlPreviaValida(f.iframe.src)
                      ? <iframe
                          title={`Prévia: ${f.rotulo}`}
                          src={f.iframe.src}
                          width={f.iframe.width ?? 320}
                          height={f.iframe.height ?? 560}
                          sandbox="allow-scripts allow-same-origin allow-popups"
                          referrerPolicy="no-referrer"
                          className="max-w-full shrink-0 rounded-md border-0 bg-white"
                        />
                      : <p role="alert" className="flex gap-2 py-6 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{f.ok ? "Prévia inválida." : f.error}</p>}
                  </Tabs.Panel>
                ))}
              </Tabs.Root>
            )}
            <Dialog.Close aria-label="Fechar" className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

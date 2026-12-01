"use client";
import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { Check, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { IconBookmark, IconChevronDown, IconDeviceFloppy } from "@/components/icons/tabler";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PresetOpt } from "../types";
import { salvarPresetCampanha } from "./preset-actions";
import { Caixa } from "./publico-ui";
import { area, field } from "./ui";

const item = "flex min-h-8 cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm font-medium outline-none select-none data-[highlighted]:bg-accent";
const descricaoDe = (p: PresetOpt) => (typeof p.data.description === "string" ? p.data.description : "");

// menu "Selecionar preset" da referência: presets (✓ no aplicado), "Nenhum preset salvo" e "Salvar Preset" no fim
export function PresetMenu({ presets, aplicado, onAplicar, onLimpar, dados, onSalvo }: {
  presets: PresetOpt[]; aplicado: string | null; onAplicar: (id: string) => void; onLimpar: () => void; dados: () => Record<string, unknown>; onSalvo: (id: string) => void;
}) {
  const [aberta, setAberta] = useState(false);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [padrao, setPadrao] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const atual = presets.find((p) => p.id === aplicado);

  // como na referência, o que foi digitado continua lá ao reabrir (limpa só depois de salvar)
  const abrir = () => { setErro(null); setAberta(true); };
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim() || busy) return;
    setBusy(true);
    setErro(null);
    // descrição e "padrão" vão junto dos dados; aplicar o preset só copia os campos de campanha
    const r = await salvarPresetCampanha({ name: nome, data: { ...dados(), ...(descricao.trim() ? { description: descricao.trim() } : {}), ...(padrao ? { isDefault: true } : {}) } });
    setBusy(false);
    if (!r.ok) { toast.error("Erro ao salvar preset"); return setErro(r.error); }
    onSalvo(r.id);
    setAberta(false);
    setNome("");
    setDescricao("");
    setPadrao(false);
    toast.success("Preset salvo com sucesso");
  }

  return (
    <>
      <Menu.Root>
        {/* aberto sem hover, como na referência (clicar de novo fecha pelo clique fora) */}
        <Menu.Trigger className={cn(buttonVariants({ variant: "outline" }), "h-8 w-[180px] justify-between gap-2 px-2.5 data-[popup-open]:pointer-events-none")}>
          <span className="flex min-w-0 items-center gap-2"><IconBookmark className="size-4 text-muted-foreground" /><span className="truncate">{atual?.name ?? "Selecionar preset"}</span></span>
          <IconChevronDown className="size-4 text-muted-foreground" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="start" sideOffset={4} className="z-50 outline-none">
            <Menu.Popup className="w-[320px] origin-[var(--transform-origin)] rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
              {presets.length === 0 ? <p className="px-3 py-4 text-center text-sm text-muted-foreground">Nenhum preset salvo</p> : (
                <>
                  {atual && <Menu.Item onClick={onLimpar} className={item}><span className="size-4 shrink-0" />Nenhum</Menu.Item>}
                  {presets.map((p) => (
                    <Menu.Item key={p.id} onClick={() => onAplicar(p.id)} className={item}>
                      {p.id === aplicado ? <Check className="size-4 shrink-0 text-primary" /> : <span className="size-4 shrink-0" />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{p.name}</span>
                        {descricaoDe(p) && <span className="block truncate text-xs font-normal text-muted-foreground">{descricaoDe(p)}</span>}
                      </span>
                    </Menu.Item>
                  ))}
                </>
              )}
              <Menu.Separator className="-mx-1 my-1 h-px bg-border" />
              <Menu.Item onClick={abrir} className={item}><IconDeviceFloppy className="size-4 text-muted-foreground" />Salvar Preset</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>

      <Dialog.Root open={aberta} onOpenChange={(o) => { if (!busy) setAberta(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 ease-[ease] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup initialFocus={nomeRef} className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 ease-[ease] data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <form onSubmit={salvar} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2 pr-6">
                <Dialog.Title className="text-lg font-semibold leading-none">Salvar Preset de Campanha</Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">Salve as configurações atuais como um preset reutilizável.</Dialog.Description>
              </div>
              {/* campos num bloco py-2, rótulos 14/500 de entrelinha 14 e 8px até o campo */}
              <div className="flex flex-col gap-4 py-2">
                <label className="flex flex-col gap-2 text-sm font-medium"><span className="leading-none">Nome do Preset</span>
                  <input ref={nomeRef} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder="Digite aqui" className={cn(field, "w-full font-normal")} />
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium"><span className="leading-none">Descrição (opcional)</span>
                  <textarea rows={2} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Descreva este preset..." className={cn(area, "font-normal")} />
                </label>
                {/* margem negativa: a caixa sai da área do rótulo e o vão de 8px não marca, como na referência; o input segue dentro do label (nome acessível) */}
                <label className="ml-6 flex w-fit cursor-pointer select-none items-center text-sm font-normal"><span className="-ml-6 mr-2 flex"><Caixa checked={padrao} onChange={setPadrao} /></span>Definir como padrão para novas campanhas</label>
              </div>
              {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Dialog.Close disabled={busy} className={cn(buttonVariants({ variant: "outline" }), "px-4")}>Cancelar</Dialog.Close>
                <Button type="submit" disabled={!nome.trim() || busy}>{busy ? <Loader2 className="mr-2 animate-spin" /> : <IconDeviceFloppy className="mr-2" />}Salvar Preset</Button>
              </div>
            </form>
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 cursor-pointer rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

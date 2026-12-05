"use client";
import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Select } from "@/components/app/select";
import { IconCheck, IconChevronDown, IconCurrencyDollar, IconPhoto, IconSearch } from "@/components/icons/tabler";
import { IconWorld } from "@/components/icons/tabler-conexoes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { caixa } from "../catalogo/coluna-filtro";
import { salvarPreferencias } from "./actions";
import { Bandeira } from "./bandeiras";
import { FUSO_PADRAO, listaFusos, rotuloFuso, type Fuso } from "./fusos";
import { MOEDAS, type Moeda, type Preferencias as Prefs } from "./preferencias-schema";
import { btn, rotulo, SettingsCard } from "./settings-card";

export type ImagemCatalogo = { id: string; name: string; url: string | null };

// salva um campo e avisa por toast, como a referência
function useSalvar() {
  const [busy, setBusy] = useState<string | null>(null);
  async function salvar(qual: string, dados: Prefs, ok: string): Promise<boolean> {
    setBusy(qual);
    const r = await salvarPreferencias(dados).catch(() => ({ ok: false as const, error: "" }));
    setBusy(null);
    if (r.ok) toast.success(ok);
    else toast.error(r.error || "Não foi possível salvar.");
    return r.ok;
  }
  return { busy, salvar };
}

const Opcao = ({ m }: { m: Moeda }) => <span className="flex items-center gap-2"><Bandeira moeda={m} />{MOEDAS.find((x) => x.id === m)?.nome}</span>;

export function Preferencias({ moeda: moedaSalva, fuso: fusoSalvo, imagem: imagemSalva, imagens }: {
  moeda: Moeda | null; fuso: string | null; imagem: string | null; imagens: ImagemCatalogo[];
}) {
  const { busy, salvar } = useSalvar();
  const [salvo, setSalvo] = useState({ moeda: moedaSalva ?? "", fuso: fusoSalvo ?? FUSO_PADRAO });
  const [moeda, setMoeda] = useState<string>(salvo.moeda);
  const [fuso, setFuso] = useState(salvo.fuso);
  const [imagem, setImagem] = useState(imagemSalva);

  return (
    <>
      <SettingsCard icon={IconCurrencyDollar} title="Moeda Padrão" text="Defina a moeda usada para inserir e exibir orçamentos de campanhas">
        <div className="space-y-3">
          <label htmlFor="moeda" className={rotulo}>Moeda</label>
          <Select
            id="moeda" value={moeda} onChange={(e) => setMoeda(e.target.value)}
            className="h-9 w-full max-w-xs rounded-md border border-input bg-transparent px-3 text-sm dark:bg-input/30"
            valor={(v) => (v ? <Opcao m={v as Moeda} /> : <span className="text-muted-foreground">{salvo.moeda ? "Sem moeda padrão" : "Selecione a moeda"}</span>)}
          >
            {/* "" volta a null: orçamento digitado na moeda de cada conta */}
            <option value="">Sem moeda padrão</option>
            {MOEDAS.map((m) => <option key={m.id} value={m.id} className="flex items-center gap-2"><Opcao m={m.id} /></option>)}
          </Select>
          <p className="text-sm text-muted-foreground">
            {moeda ? "Os orçamentos serão convertidos automaticamente para a moeda da conta de anúncio ao criar campanhas." : "Sem moeda padrão, o orçamento é digitado na moeda de cada conta."}
          </p>
        </div>
        <Button className={btn} disabled={busy !== null || moeda === salvo.moeda}
          onClick={async () => { if (await salvar("moeda", { currency: (moeda || null) as Moeda | null }, moeda ? "Moeda padrão salva." : "Moeda padrão removida.")) setSalvo((s) => ({ ...s, moeda })); }}>
          {busy === "moeda" ? "Salvando..." : "Salvar Moeda"}
        </Button>
      </SettingsCard>

      <SettingsCard icon={IconWorld} title="Fuso Horário" text="Defina o fuso horário usado para exibir datas e na nomenclatura de campanhas">
        <div className="space-y-3">
          <p id="fuso-rotulo" className={rotulo}>Fuso horário</p>
          <EscolherFuso valor={fuso} onEscolher={setFuso} />
        </div>
        <Button className={btn} disabled={busy !== null || fuso === salvo.fuso}
          onClick={async () => { if (await salvar("fuso", { timezone: fuso }, "Fuso horário salvo.")) setSalvo((s) => ({ ...s, fuso })); }}>
          {busy === "fuso" ? "Salvando..." : "Salvar Fuso Horário"}
        </Button>
      </SettingsCard>

      <SettingsCard icon={IconPhoto} title="Imagem Padrão do Catálogo" text="Imagem que será usada por padrão em campanhas de catálogo">
        <div className="grid grid-cols-4 gap-2 rounded-lg border p-2 sm:grid-cols-6 md:grid-cols-8">
          {imagens.length === 0 && (
            <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
              Nenhuma imagem na Biblioteca de Mídia. <Link href="/midia" className="text-primary hover:underline">Enviar imagens</Link>
            </p>
          )}
          {imagens.map((m) => {
            const sel = m.id === imagem;
            return (
              <button key={m.id} type="button" aria-pressed={sel} title={m.name} onClick={() => setImagem(sel ? null : m.id)}
                className={cn("relative aspect-square cursor-pointer overflow-hidden rounded-lg border-2 transition-all", sel ? "border-primary ring-2 ring-primary/20" : "border-transparent hover:border-muted-foreground/30")}>
                {m.url ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.url} alt={m.name} loading="lazy" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center bg-muted"><IconPhoto className="size-5 text-muted-foreground" /></span>}
                {sel && <span className="absolute inset-0 flex items-center justify-center bg-primary/20"><IconCheck className="size-6 text-primary" /></span>}
              </button>
            );
          })}
        </div>
        {/* como na referência, fica habilitado mesmo sem mudança */}
        <Button className={btn} disabled={busy !== null} onClick={() => void salvar("imagem", { catalogImageId: imagem }, "Imagem padrão salva.")}>
          {busy === "imagem" ? "Salvando..." : "Salvar Imagem"}
        </Button>
      </SettingsCard>
    </>
  );
}

// popover com busca da referência (cmdk): grupos Populares e Todos os fusos, ✓ no escolhido, ↑/↓/Enter
function EscolherFuso({ valor, onEscolher }: { valor: string; onEscolher: (tz: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [ativo, setAtivo] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const fusos = useMemo(() => listaFusos(), []);
  const t = q.trim().toLowerCase();
  const filtra = (l: Fuso[]) => l.filter((f) => !t || f.rotulo.toLowerCase().includes(t));
  const grupos = [["Populares", filtra(fusos.populares)], ["Todos os fusos", filtra(fusos.todos)]] as const;
  const planos = grupos.flatMap(([, l]) => l);
  const escolher = (tz: string) => { setOpen(false); setQ(""); onEscolher(tz); };
  const mover = (i: number) => { setAtivo(i); lista.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" }); };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setAtivo(0); if (!o) setQ(""); }}>
      <Popover.Trigger role="combobox" aria-labelledby="fuso-rotulo"
        className="inline-flex h-9 w-full max-w-md cursor-pointer items-center justify-between rounded-md border bg-background px-4 py-2 text-sm font-normal shadow-xs outline-none transition-[color,box-shadow] hover:bg-muted focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border-input dark:bg-input/30 dark:hover:bg-input/50">
        <span className="text-left break-words whitespace-normal">{rotuloFuso(valor)}</span>
        <IconChevronDown className="ml-2 size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={4} className="z-50">
          <Popover.Popup initialFocus={campo} className={cn(caixa, "w-[var(--anchor-width)] rounded-md p-0")}>
            <div className="flex h-9 items-center gap-2 border-b px-3">
              <IconSearch className="size-4 shrink-0 opacity-50" />
              <input
                ref={campo} value={q} placeholder="Buscar fuso horário..." aria-label="Buscar fuso horário"
                onChange={(e) => { setQ(e.target.value); setAtivo(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (planos.length) mover(Math.min(Math.max(ativo + (e.key === "ArrowDown" ? 1 : -1), 0), planos.length - 1)); }
                  else if (e.key === "Enter" && planos[ativo]) { e.preventDefault(); escolher(planos[ativo].tz); }
                }}
                className="h-10 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground" />
            </div>
            <div ref={lista} role="listbox" className="max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto">
              {!planos.length ? <p className="py-6 text-center text-sm">Nenhum fuso horário encontrado</p> : grupos.map(([nome, l], g) => l.length > 0 && (
                <div key={nome} role="group" aria-label={nome} className="p-1">
                  <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">{nome}</p>
                  {l.map((f, j) => {
                    const n = (g ? grupos[0][1].length : 0) + j;
                    return (
                      <button key={f.tz} type="button" role="option" data-i={n} aria-selected={n === ativo} onMouseEnter={() => setAtivo(n)} onClick={() => escolher(f.tz)}
                        className={cn("relative flex w-full cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none", n === ativo && "bg-accent text-accent-foreground")}>
                        <IconCheck className={cn("mr-2 size-4", f.tz === valor ? "opacity-100" : "opacity-0")} />{f.rotulo}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

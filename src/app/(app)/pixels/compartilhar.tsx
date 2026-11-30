"use client";
import { CircleCheck, CircleX, Loader2, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/app/modal";
import { selectClass } from "@/components/app/filter-bar";
import type { Catalogo } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import { catalogosDoPixel, compartilharComBm, compartilharComCatalogos, compartilharComContas, type ResultadoPixel } from "./actions";
import { filtrarContas, idDeBm, SEM_BM, resumoResultado, type ContaAlvo } from "./pixel-rules";
import { Select } from "@/components/app/select";

export type Tipo = "contas" | "bm" | "catalogos";
export type Alvo = { tipo: Tipo; pixelId: string | null; marcadas: string[] };
type PixelInfo = { id: string; name: string; contas: { id: string }[] };

const STEPS = [{ title: "Escolher" }, { title: "Conferir" }, { title: "Andamento" }];
const TITULO: Record<Tipo, string> = { contas: "com contas", bm: "com outra BM", catalogos: "com catálogos" };

export function CompartilharPixel({ alvo, onClose, pixels, contas, bms }: {
  alvo: Alvo; onClose: () => void; pixels: PixelInfo[]; contas: ContaAlvo[]; bms: [string, string][];
}) {
  const { tipo } = alvo;
  const [pixelId, setPixelId] = useState(alvo.pixelId ?? "");
  const [step, setStep] = useState(0);
  const [marcadas, setMarcadas] = useState(new Set(alvo.marcadas));
  const [q, setQ] = useState("");
  const [bm, setBm] = useState("");
  const [soAtivas, setSoAtivas] = useState(true);
  const [esconder, setEsconder] = useState(true);
  const [bmParceira, setBmParceira] = useState("");
  const [cats, setCats] = useState<{ lista: Catalogo[]; avisos: string[]; erro?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<ResultadoPixel | null>(null);

  const pixel = pixels.find((p) => p.id === pixelId);
  const jaTem = useMemo(() => new Set(pixel?.contas.map((c) => c.id) ?? []), [pixel]);
  // a conta pedida pela aba Contas fica visível mesmo com os filtros padrão
  const visiveis = useMemo(() => {
    const v = filtrarContas(contas, { q, bm, soAtivas, esconder, jaTem });
    return [...contas.filter((c) => alvo.marcadas.includes(c.fb) && !v.includes(c)), ...v];
  }, [contas, q, bm, soAtivas, esconder, jaTem, alvo.marcadas]);

  useEffect(() => {
    if (tipo !== "catalogos" || !pixelId) return;
    let vivo = true;
    catalogosDoPixel(pixelId).then(
      (r) => vivo && setCats(r.ok ? { lista: r.catalogos, avisos: r.avisos } : { lista: [], avisos: [], erro: r.error }),
      () => vivo && setCats({ lista: [], avisos: [], erro: "Falha ao carregar os catálogos." }),
    );
    return () => { vivo = false; };
  }, [tipo, pixelId]);

  const nomeAlvo = (id: string) =>
    tipo === "contas" ? contas.find((c) => c.fb === id)?.name ?? `act_${id}` : tipo === "catalogos" ? cats?.lista.find((c) => c.id === id)?.name ?? id : `BM ${id}`;
  const escolhidos = tipo === "bm" ? (idDeBm(bmParceira) ? [idDeBm(bmParceira)!] : []) : [...marcadas];
  const toggle = (id: string) => setMarcadas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const executar = async () => {
    setStep(2); setBusy(true); setRes(null);
    try {
      setRes(tipo === "contas" ? await compartilharComContas({ pixelId, contas: escolhidos })
        : tipo === "bm" ? await compartilharComBm({ pixelId, bmId: escolhidos[0] })
          : await compartilharComCatalogos({ pixelId, catalogos: escolhidos }));
    } catch {
      setRes({ ok: false, error: "Falha inesperada ao compartilhar." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open onClose={onClose} className="max-w-4xl" title={`Compartilhar ${pixel?.name ?? "pixel"} ${TITULO[tipo]}`} steps={STEPS} step={step} busy={busy}
      // depois de executar, "Voltar" só fecha (não repete)
      onBack={() => (res ? onClose() : setStep(step - 1))}
      onNext={() => (step === 0 ? setStep(1) : void executar())} nextDisabled={!pixel || !escolhidos.length}
      finishLabel="Concluir" onFinish={onClose}
    >
      {step === 0 && (
        <div className="space-y-3">
          {!alvo.pixelId && (
            <label className="block space-y-1.5">
              <span className="text-[14px] font-medium">Pixel</span>
              <Select data-autofocus aria-label="Pixel" className={cn(selectClass, "w-full")} value={pixelId} onChange={(e) => { setPixelId(e.target.value); setCats(null); setMarcadas(new Set(alvo.marcadas)); }}>
                <option value="">Escolha o pixel</option>
                {pixels.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}
              </Select>
            </label>
          )}

          {tipo === "contas" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative min-w-56 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
                  <input data-autofocus={alvo.pixelId ? true : undefined} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Conta ou BM" aria-label="Buscar conta" className={cn(selectClass, "w-full pl-9")} />
                </label>
                <FiltroBm bms={bms} value={bm} onChange={setBm} />
                <Select aria-label="Situação da conta" className={selectClass} value={soAtivas ? "ativas" : ""} onChange={(e) => setSoAtivas(e.target.value === "ativas")}>
                  <option value="ativas">Ativas</option>
                  <option value="">Todas</option>
                </Select>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px]">
                <input type="checkbox" checked={esconder} onChange={(e) => setEsconder(e.target.checked)} className="accent-primary" />
                Esconder as que já têm
              </label>
              <div className="max-h-72 overflow-y-auto rounded-xl border border-border">
                <div className="sticky top-0 grid grid-cols-[32px_minmax(0,1fr)_minmax(0,220px)] border-b border-border bg-card px-3 py-2 text-[12px] font-medium text-muted-foreground"><span /><span>Conta</span><span>BM</span></div>
                {visiveis.map((c) => (
                  <label key={c.fb} className="grid cursor-pointer grid-cols-[32px_minmax(0,1fr)_minmax(0,220px)] items-center border-b border-border px-3 py-2 last:border-0 hover:bg-secondary">
                    <input type="checkbox" checked={marcadas.has(c.fb)} onChange={() => toggle(c.fb)} className="accent-primary" aria-label={c.name} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium">{c.name}{jaTem.has(c.fb) && <span className="ml-2 text-[11px] font-normal text-emerald-400">já tem</span>}</span>
                      <span className="block font-mono text-[11px] text-subtle-foreground">act_{c.fb}</span>
                    </span>
                    <span className="truncate text-[12px] text-muted-foreground">{c.bmName ?? "Sem BM"}</span>
                  </label>
                ))}
                {!visiveis.length && <p className="py-6 text-center text-[13px] text-muted-foreground">Nenhuma conta encontrada.</p>}
              </div>
              <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                <span>{marcadas.size ? `${marcadas.size} ${marcadas.size === 1 ? "marcada" : "marcadas"}` : "Nenhuma marcada"}</span>
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => setMarcadas(new Set([...marcadas, ...visiveis.map((c) => c.fb)]))}>Marcar todas ({visiveis.length})</button>
              </div>
            </>
          )}

          {tipo === "bm" && (
            <label className="block space-y-1.5">
              <span className="text-[14px] font-medium">ID da BM parceira <span className="text-destructive">*</span></span>
              <input data-autofocus={alvo.pixelId ? true : undefined} inputMode="numeric" value={bmParceira} onChange={(e) => setBmParceira(e.target.value)} placeholder="Ex.: 123456789012345" className={cn(selectClass, "w-full font-mono")} />
              <span className="block text-[12px] text-muted-foreground">{bmParceira && !idDeBm(bmParceira) ? "Use só os números do ID da BM." : "A BM parceira passa a poder usar o pixel nas contas dela."}</span>
            </label>
          )}

          {tipo === "catalogos" && pixelId && (
            !cats ? <p className="flex items-center gap-2 py-6 text-[13px] text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando catálogos...</p> : (
              <div className="space-y-2">
                {cats.erro && <p className="rounded-lg bg-amber-500/10 p-3 text-[13px] text-amber-400">{cats.erro}</p>}
                {cats.avisos.map((a) => <p key={a} className="rounded-lg bg-amber-500/10 p-2 text-[12px] text-amber-400">{a}</p>)}
                <div className="max-h-72 overflow-y-auto rounded-xl border border-border">
                  {cats.lista.map((c) => {
                    const ja = !!c.pixels?.some((p) => p.id === pixelId);
                    return (
                      <label key={c.id} className={cn("flex items-center gap-3 border-b border-border px-3 py-2 last:border-0", ja ? "opacity-60" : "cursor-pointer hover:bg-secondary")}>
                        <input type="checkbox" disabled={ja} checked={ja || marcadas.has(c.id)} onChange={() => toggle(c.id)} className="accent-primary" aria-label={c.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">{c.name}</span>
                          <span className="block text-[11px] text-subtle-foreground">{c.bmName} · <span className="font-mono">{c.id}</span></span>
                        </span>
                        {ja && <span className="text-[11px] text-emerald-400">já conectado</span>}
                      </label>
                    );
                  })}
                  {!cats.lista.length && !cats.erro && <p className="py-6 text-center text-[13px] text-muted-foreground">Nenhum catálogo nas BMs deste perfil.</p>}
                </div>
              </div>
            )
          )}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3 text-[14px]">
          <p>Pixel <b>{pixel?.name}</b> <span className="font-mono text-[12px] text-subtle-foreground">{pixelId}</span> será compartilhado {TITULO[tipo]}:</p>
          <ul className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-border p-3">
            {escolhidos.map((id) => <li key={id} className="flex justify-between gap-3 text-[13px]"><span className="truncate">{nomeAlvo(id)}</span><span className="font-mono text-[11px] text-subtle-foreground">{id}</span></li>)}
          </ul>
          <p className="text-[12px] text-muted-foreground">{escolhidos.length} {escolhidos.length === 1 ? "item" : "itens"}. Clique em Próximo para executar.</p>
        </div>
      )}

      {step === 2 && (
        <div role="status" className="space-y-3">
          {busy && <p className="flex items-center gap-2 text-[14px]"><Loader2 className="size-5 animate-spin text-primary" /> Compartilhando, um por vez...</p>}
          {res && !res.ok && <p className="rounded-lg bg-destructive/10 p-3 text-[13px] text-destructive">{res.error}</p>}
          {res?.ok && <p className="text-[14px] font-medium">{resumoResultado(res.itens)}</p>}
          {!(res && !res.ok) && <ul className="space-y-1.5">
            {escolhidos.map((id) => {
              const it = res?.ok ? res.itens.find((i) => i.alvo === id) : undefined;
              return (
                <li key={id} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-[13px]">
                  {it ? (it.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" />)
                    : <Loader2 className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground", busy && "animate-spin")} />}
                  <span className="min-w-0">
                    <span className="block truncate">{nomeAlvo(id)}</span>
                    {it?.erro && <span className="block text-[12px] text-destructive">{it.erro}</span>}
                  </span>
                </li>
              );
            })}
          </ul>}
        </div>
      )}
    </Modal>
  );
}

export function FiltroBm({ bms, value, onChange }: { bms: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <Select aria-label="BM" className={cn(selectClass, "h-8")} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Todas as BMs</option>
      {bms.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      <option value={SEM_BM}>Sem BM</option>
    </Select>
  );
}

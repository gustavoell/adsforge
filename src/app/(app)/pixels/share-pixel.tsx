"use client";
import { CircleCheck, CircleX, Loader2, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/app/modal";
import { selectClass } from "@/components/app/filter-bar";
import type { CatalogListItem } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import { pixelCatalogs, shareWithBm, shareWithCatalogs, shareWithAccounts, type PixelResult } from "./actions";
import { filterAccounts, parseBmId, NO_BM, summarizeResults, type TargetAccount } from "./pixel-rules";
import { Select } from "@/components/app/select";

export type ShareKind = "contas" | "bm" | "catalogos";
export type ShareTarget = { kind: ShareKind; pixelId: string | null; checked: string[] };
type PixelInfo = { id: string; name: string; accounts: { id: string }[] };

const STEPS = [{ title: "Escolher" }, { title: "Conferir" }, { title: "Andamento" }];
const TITLE_SUFFIX: Record<ShareKind, string> = { contas: "com contas", bm: "com outra BM", catalogos: "com catálogos" };

export function SharePixel({ target, onClose, pixels, accounts, bms }: {
  target: ShareTarget; onClose: () => void; pixels: PixelInfo[]; accounts: TargetAccount[]; bms: [string, string][];
}) {
  const { kind } = target;
  const [pixelId, setPixelId] = useState(target.pixelId ?? "");
  const [step, setStep] = useState(0);
  const [checked, setChecked] = useState(new Set(target.checked));
  const [q, setQ] = useState("");
  const [bm, setBm] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);
  const [hideExisting, setHideExisting] = useState(true);
  const [partnerBm, setPartnerBm] = useState("");
  const [cats, setCats] = useState<{ list: CatalogListItem[]; warnings: string[]; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<PixelResult | null>(null);

  const pixel = pixels.find((p) => p.id === pixelId);
  const alreadyHas = useMemo(() => new Set(pixel?.accounts.map((c) => c.id) ?? []), [pixel]);
  // the account requested by the Accounts tab stays visible even with the default filters
  const visible = useMemo(() => {
    const v = filterAccounts(accounts, { q, bm, activeOnly, hideExisting, existing: alreadyHas });
    return [...accounts.filter((c) => target.checked.includes(c.fb) && !v.includes(c)), ...v];
  }, [accounts, q, bm, activeOnly, hideExisting, alreadyHas, target.checked]);

  useEffect(() => {
    if (kind !== "catalogos" || !pixelId) return;
    let alive = true;
    pixelCatalogs(pixelId).then(
      (r) => alive && setCats(r.ok ? { list: r.catalogs, warnings: r.warnings } : { list: [], warnings: [], error: r.error }),
      () => alive && setCats({ list: [], warnings: [], error: "Falha ao carregar os catálogos." }),
    );
    return () => { alive = false; };
  }, [kind, pixelId]);

  const targetName = (id: string) =>
    kind === "contas" ? accounts.find((c) => c.fb === id)?.name ?? `act_${id}` : kind === "catalogos" ? cats?.list.find((c) => c.id === id)?.name ?? id : `BM ${id}`;
  const chosen = kind === "bm" ? (parseBmId(partnerBm) ? [parseBmId(partnerBm)!] : []) : [...checked];
  const toggle = (id: string) => setChecked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const run = async () => {
    setStep(2); setBusy(true); setRes(null);
    try {
      setRes(kind === "contas" ? await shareWithAccounts({ pixelId, accounts: chosen })
        : kind === "bm" ? await shareWithBm({ pixelId, bmId: chosen[0] })
          : await shareWithCatalogs({ pixelId, catalogs: chosen }));
    } catch {
      setRes({ ok: false, error: "Falha inesperada ao compartilhar." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open onClose={onClose} className="max-w-4xl" title={`Compartilhar ${pixel?.name ?? "pixel"} ${TITLE_SUFFIX[kind]}`} steps={STEPS} step={step} busy={busy}
      // after running, "Voltar" only closes (doesn't repeat)
      onBack={() => (res ? onClose() : setStep(step - 1))}
      onNext={() => (step === 0 ? setStep(1) : void run())} nextDisabled={!pixel || !chosen.length}
      finishLabel="Concluir" onFinish={onClose}
    >
      {step === 0 && (
        <div className="space-y-3">
          {!target.pixelId && (
            <label className="block space-y-1.5">
              <span className="text-[14px] font-medium">Pixel</span>
              <Select data-autofocus aria-label="Pixel" className={cn(selectClass, "w-full")} value={pixelId} onChange={(e) => { setPixelId(e.target.value); setCats(null); setChecked(new Set(target.checked)); }}>
                <option value="">Escolha o pixel</option>
                {pixels.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.id}</option>)}
              </Select>
            </label>
          )}

          {kind === "contas" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative min-w-56 flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
                  <input data-autofocus={target.pixelId ? true : undefined} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Conta ou BM" aria-label="Buscar conta" className={cn(selectClass, "w-full pl-9")} />
                </label>
                <BmFilter bms={bms} value={bm} onChange={setBm} />
                <Select aria-label="Situação da conta" className={selectClass} value={activeOnly ? "ativas" : ""} onChange={(e) => setActiveOnly(e.target.value === "ativas")}>
                  <option value="ativas">Ativas</option>
                  <option value="">Todas</option>
                </Select>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13px]">
                <input type="checkbox" checked={hideExisting} onChange={(e) => setHideExisting(e.target.checked)} className="accent-primary" />
                Esconder as que já têm
              </label>
              <div className="max-h-72 overflow-y-auto rounded-xl border border-border">
                <div className="sticky top-0 grid grid-cols-[32px_minmax(0,1fr)_minmax(0,220px)] border-b border-border bg-card px-3 py-2 text-[12px] font-medium text-muted-foreground"><span /><span>Conta</span><span>BM</span></div>
                {visible.map((c) => (
                  <label key={c.fb} className="grid cursor-pointer grid-cols-[32px_minmax(0,1fr)_minmax(0,220px)] items-center border-b border-border px-3 py-2 last:border-0 hover:bg-secondary">
                    <input type="checkbox" checked={checked.has(c.fb)} onChange={() => toggle(c.fb)} className="accent-primary" aria-label={c.name} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium">{c.name}{alreadyHas.has(c.fb) && <span className="ml-2 text-[11px] font-normal text-success">já tem</span>}</span>
                      <span className="block font-mono text-[11px] text-subtle-foreground">act_{c.fb}</span>
                    </span>
                    <span className="truncate text-[12px] text-muted-foreground">{c.bmName ?? "Sem BM"}</span>
                  </label>
                ))}
                {!visible.length && <p className="py-6 text-center text-[13px] text-muted-foreground">Nenhuma conta encontrada.</p>}
              </div>
              <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                <span>{checked.size ? `${checked.size} ${checked.size === 1 ? "marcada" : "marcadas"}` : "Nenhuma marcada"}</span>
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => setChecked(new Set([...checked, ...visible.map((c) => c.fb)]))}>Marcar todas ({visible.length})</button>
              </div>
            </>
          )}

          {kind === "bm" && (
            <label className="block space-y-1.5">
              <span className="text-[14px] font-medium">ID da BM parceira <span className="text-destructive">*</span></span>
              <input data-autofocus={target.pixelId ? true : undefined} inputMode="numeric" value={partnerBm} onChange={(e) => setPartnerBm(e.target.value)} placeholder="Ex.: 123456789012345" className={cn(selectClass, "w-full font-mono")} />
              <span className="block text-[12px] text-muted-foreground">{partnerBm && !parseBmId(partnerBm) ? "Use só os números do ID da BM." : "A BM parceira passa a poder usar o pixel nas contas dela."}</span>
            </label>
          )}

          {kind === "catalogos" && pixelId && (
            !cats ? <p className="flex items-center gap-2 py-6 text-[13px] text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando catálogos...</p> : (
              <div className="space-y-2">
                {cats.error && <p className="rounded-lg bg-warning/10 p-3 text-[13px] text-warning">{cats.error}</p>}
                {cats.warnings.map((a) => <p key={a} className="rounded-lg bg-warning/10 p-2 text-[12px] text-warning">{a}</p>)}
                <div className="max-h-72 overflow-y-auto rounded-xl border border-border">
                  {cats.list.map((c) => {
                    const connected = !!c.pixels?.some((p) => p.id === pixelId);
                    return (
                      <label key={c.id} className={cn("flex items-center gap-3 border-b border-border px-3 py-2 last:border-0", connected ? "opacity-60" : "cursor-pointer hover:bg-secondary")}>
                        <input type="checkbox" disabled={connected} checked={connected || checked.has(c.id)} onChange={() => toggle(c.id)} className="accent-primary" aria-label={c.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">{c.name}</span>
                          <span className="block text-[11px] text-subtle-foreground">{c.bmName} · <span className="font-mono">{c.id}</span></span>
                        </span>
                        {connected && <span className="text-[11px] text-success">já conectado</span>}
                      </label>
                    );
                  })}
                  {!cats.list.length && !cats.error && <p className="py-6 text-center text-[13px] text-muted-foreground">Nenhum catálogo nas BMs deste perfil.</p>}
                </div>
              </div>
            )
          )}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3 text-[14px]">
          <p>Pixel <b>{pixel?.name}</b> <span className="font-mono text-[12px] text-subtle-foreground">{pixelId}</span> será compartilhado {TITLE_SUFFIX[kind]}:</p>
          <ul className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-border p-3">
            {chosen.map((id) => <li key={id} className="flex justify-between gap-3 text-[13px]"><span className="truncate">{targetName(id)}</span><span className="font-mono text-[11px] text-subtle-foreground">{id}</span></li>)}
          </ul>
          <p className="text-[12px] text-muted-foreground">{chosen.length} {chosen.length === 1 ? "item" : "itens"}. Clique em Próximo para executar.</p>
        </div>
      )}

      {step === 2 && (
        <div role="status" className="space-y-3">
          {busy && <p className="flex items-center gap-2 text-[14px]"><Loader2 className="size-5 animate-spin text-primary" /> Compartilhando, um por vez...</p>}
          {res && !res.ok && <p className="rounded-lg bg-destructive/10 p-3 text-[13px] text-destructive">{res.error}</p>}
          {res?.ok && <p className="text-[14px] font-medium">{summarizeResults(res.items)}</p>}
          {!(res && !res.ok) && <ul className="space-y-1.5">
            {chosen.map((id) => {
              const it = res?.ok ? res.items.find((i) => i.alvo === id) : undefined;
              return (
                <li key={id} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-[13px]">
                  {it ? (it.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" />)
                    : <Loader2 className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground", busy && "animate-spin")} />}
                  <span className="min-w-0">
                    <span className="block truncate">{targetName(id)}</span>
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

export function BmFilter({ bms, value, onChange }: { bms: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <Select aria-label="BM" className={cn(selectClass, "h-8")} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Todas as BMs</option>
      {bms.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      <option value={NO_BM}>Sem BM</option>
    </Select>
  );
}

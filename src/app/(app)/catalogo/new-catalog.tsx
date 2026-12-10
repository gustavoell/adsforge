"use client";
import { IconCircleCheck, IconLoader2, IconSearch, IconUser } from "@/components/icons/tabler";
import { useState } from "react";
import { Modal } from "@/components/app/modal";
import { selectClass } from "@/components/app/filter-bar";
import { MAX_CATALOG_NAME, validateCatalogName } from "@/lib/meta/catalog-rules";
import { cn } from "@/lib/utils";
import { createCatalogAction, type CatalogResult } from "./actions";
import { CopyId } from "./catalog-view";

// reference: "1. BM" / "2. Catálogo" / "3. Andamento"; the number already comes in the Modal's step dot
const STEPS = [{ title: "BM" }, { title: "Catálogo" }, { title: "Andamento" }];

export function NewCatalogDialog({ open, onClose, profile, bms, onCreated }: {
  open: boolean; onClose: () => void; profile: { id: string; name: string }; bms: { id: string; name: string }[]; onCreated: () => void;
}) {
  const [step, setStep] = useState(0);
  const [q, setQ] = useState("");
  const [bm, setBm] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<CatalogResult | null>(null);
  const t = q.trim().toLowerCase();
  const visible = bms.filter((b) => !t || b.name.toLowerCase().includes(t) || b.id.includes(t));
  const nameError = validateCatalogName(name);

  const close = () => {
    if (res?.ok) onCreated();
    setStep(0); setQ(""); setBm(""); setName(""); setRes(null);
    onClose();
  };
  const create = async () => {
    setStep(2); setBusy(true); setRes(null);
    try {
      setRes(await createCatalogAction({ connectionId: profile.id, businessId: bm, name }));
    } catch {
      setRes({ ok: false, error: "Falha inesperada ao criar o catálogo." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open} onClose={close} title="Novo catálogo" steps={STEPS} step={step} busy={busy}
      // once created, "Voltar" only closes (does not create again)
      onBack={() => (res?.ok ? close() : setStep(step - 1))}
      onNext={() => (step === 0 ? setStep(1) : void create())} nextDisabled={step === 0 ? !bm : !!nameError}
      finishLabel={res?.ok ? "Concluir" : "Fechar"} onFinish={close}
    >
      {/* the reference dialog's description (the shared Modal has no description field) */}
      <p className="mb-3 text-sm text-muted-foreground">Escolha a BM, dê nome ao catálogo e acompanhe a criação.</p>
      <p className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[12px]"><IconUser className="size-3.5 text-muted-foreground" /> Perfil: <b>{profile.name}</b></p>

      {step === 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-[14px] font-medium">BM onde criar</legend>
          <label className="relative block">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" />
            <input data-autofocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou ID da BM" aria-label="Buscar BM" className={cn(selectClass, "w-full pl-9")} />
          </label>
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {visible.map((b) => (
              <label key={b.id} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors", bm === b.id ? "border-primary bg-primary/10" : "border-border hover:bg-secondary")}>
                <input type="radio" name="bm" value={b.id} checked={bm === b.id} onChange={() => setBm(b.id)} className="accent-primary" />
                <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{b.name}</span>
                <span className="font-mono text-[11px] text-subtle-foreground">{b.id}</span>
              </label>
            ))}
            {!visible.length && <p className="py-4 text-center text-[13px] text-muted-foreground">Nenhuma BM encontrada.</p>}
          </div>
        </fieldset>
      )}

      {step === 1 && (
        <label className="block space-y-1.5">
          <span className="text-[14px] font-medium">Nome do catálogo <span className="text-destructive">*</span></span>
          <input
            data-autofocus value={name} maxLength={MAX_CATALOG_NAME} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Loja principal"
            onKeyDown={(e) => { if (e.key === "Enter" && !nameError) void create(); }}
            className={cn(selectClass, "w-full")}
          />
          <span className="flex justify-between text-[12px] text-muted-foreground">
            <span>BM: {bms.find((b) => b.id === bm)?.name}</span>
            <span className="tabular-nums">{name.trim().length}/{MAX_CATALOG_NAME}</span>
          </span>
        </label>
      )}

      {step === 2 && (
        <div role="status" className="flex flex-col items-center gap-3 py-6 text-center">
          {busy && <><IconLoader2 className="size-8 animate-spin text-primary" /><p className="text-[14px]">Criando o catálogo na Meta...</p></>}
          {res?.ok && (
            <>
              <IconCircleCheck className="size-10 text-success" />
              <p className="text-[14px] font-medium">Catálogo &quot;{name.trim()}&quot; criado.</p>
              <CopyId id={res.id} />
            </>
          )}
          {res && !res.ok && <p className="w-full rounded-lg bg-destructive/10 p-3 text-left text-[13px] text-destructive">{res.error}</p>}
        </div>
      )}
    </Modal>
  );
}

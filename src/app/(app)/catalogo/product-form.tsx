"use client";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { Tip } from "@/components/tip";
import { IconInfoCircle, IconPlus, IconX } from "@/components/icons/tabler";
import type { ProductLanguage } from "@/lib/meta/catalogs";
import { cn } from "@/lib/utils";
import { createProductAction, updateProductAction, readLanguagesAction, saveLanguagesAction, type CatalogProduct } from "./actions";
import {
  CONDITION_OPTIONS, AVAILABILITY_OPTIONS, EMPTY_PRODUCT_FORM, productToForm, PRODUCT_LANGUAGES, emptyLanguage, languageChanges, languageName, productParams, validateLanguages, validateProduct, type ProductFormValues,
} from "./detail-logic";
import { Field, fieldClass, type Ctx } from "./dialogs";

const CURRENCIES = ["BRL", "USD", "EUR", "GBP", "MXN", "ARS", "CLP", "COP", "PEN"];
const segmentClass = "inline-flex h-8 cursor-pointer items-center justify-center border border-input px-3 text-sm font-medium first:rounded-l-md last:rounded-r-md not-first:border-l-0 hover:bg-accent aria-checked:bg-accent aria-checked:text-accent-foreground";

function Section({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t pt-4 first:border-t-0 first:pt-0">
      <h3 className="flex items-center gap-2 text-sm font-semibold">{title}{extra}</h3>
      {children}
    </section>
  );
}

function SegmentedToggle<T extends string>({ aria, value, options, onChange }: { aria: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={aria} className="flex w-fit">
      {options.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={segmentClass}>{l}</button>)}
    </div>
  );
}

// New product (without `produto`) and Edit product (only the changed fields go to Meta)
export function ProductForm({ ctx, catalog: catalogName, product: product, onClose, onDone: onDone }: { ctx: Ctx; catalog: string; product?: CatalogProduct; onClose: () => void; onDone: () => void }) {
  const [base] = useState(() => (product ? productToForm(product) : null));
  const [f, setF] = useState<ProductFormValues>(() => base ?? EMPTY_PRODUCT_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof ProductFormValues) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  // languages: read from Meta on open (edit); base = as they are there
  const [baseLanguages, setBaseLanguages] = useState<ProductLanguage[]>([]);
  const [languages, setLanguages] = useState<ProductLanguage[]>([]);
  const [loadingLanguages, setLoadingLanguages] = useState(!!product);
  const [languagesError, setLanguagesError] = useState<string | null>(null);
  const [tab, setTab] = useState<string | null>(null); // null = Padrão (default)
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (!product) return;
    let alive = true;
    void readLanguagesAction({ ...ctx, productId: product.id }).then(
      (r) => { if (!alive) return; if (r.ok) { setBaseLanguages(r.items); setLanguages(r.items); } else setLanguagesError(r.error); },
      () => { if (alive) setLanguagesError("Não deu para ler os idiomas agora."); },
    ).finally(() => { if (alive) setLoadingLanguages(false); });
    return () => { alive = false; };
    // reads once when the product opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setLanguageField = (k: keyof ProductLanguage) => (e: { target: { value: string } }) => setLanguages((l) => l.map((i) => (i.code === tab ? { ...i, [k]: e.target.value } : i)));
  const current = languages.find((i) => i.code === tab);
  const changes = languageChanges(languages, baseLanguages);
  const hasLanguageChanges = changes.salvar.length + changes.remover.length > 0;

  const missing = validateProduct(f, !base) ?? validateLanguages(languages);
  const params = productParams(f, base ?? undefined);
  const nothingChanged = !!base && !Object.keys(params).length && !hasLanguageChanges;

  const save = async () => {
    setBusy(true); setError(null);
    try {
      const languagesOnly = !!base && !Object.keys(params).length;
      if (!languagesOnly) {
        const r = base ? await updateProductAction({ ...ctx, productId: product!.id, fields: params }) : await createProductAction({ ...ctx, fields: params });
        if (!r.ok) { setError(r.error); return; }
      }
      if (hasLanguageChanges) {
        const retailerId = base ? base.retailerId : String(params.retailer_id);
        const r = await saveLanguagesAction({ ...ctx, codigo: retailerId, ...changes });
        if (!r.ok) {
          if (languagesOnly) { setError(r.error); return; }
          // the product was already saved: close so it is not created again
          toast.error(`Produto salvo, mas os idiomas não: ${r.error}`);
          onDone(); onClose(); return;
        }
      }
      toast.success(base ? "Produto atualizado" : `Produto criado em ${catalogName}`);
      onDone(); onClose();
    } catch {
      setError("Falha inesperada ao falar com o servidor.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal bare open onClose={onClose} title={base ? `Editar ${product!.name ?? product!.id}` : `Novo produto em ${catalogName}`} className="sm:max-w-2xl"
      finishLabel={base ? "Salvar" : "Criar produto"} onFinish={() => void save()} finishDisabled={!!missing || nothingChanged} busy={busy} error={error}>
      <div className="flex flex-col gap-6">
        <Section title="Produto">
          <Field label="Nome *"><input data-autofocus value={f.name} maxLength={200} onChange={set("name")} className={fieldClass} /></Field>
          <Field label="Link da página *"><input value={f.link} onChange={set("link")} placeholder="https://" className={fieldClass} /></Field>
          <Field label="Descrição"><textarea value={f.description} maxLength={9999} onChange={set("description")} rows={3} className={cn(fieldClass, "h-auto py-2")} /></Field>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem]">
            <Field label="Preço *"><input value={f.price} inputMode="decimal" onChange={set("price")} placeholder="0,00" className={fieldClass} /></Field>
            <Field label="Moeda"><Select aria-label="Moeda" className={fieldClass} value={f.currency} onChange={set("currency")}>{[...new Set([f.currency, ...CURRENCIES])].map((m) => <option key={m} value={m}>{m}</option>)}</Select></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Marca"><input value={f.brand} maxLength={100} onChange={set("brand")} className={fieldClass} /></Field>
            <Field label="Preço promocional"><input value={f.promo} inputMode="decimal" onChange={set("promo")} placeholder="0,00" className={fieldClass} /></Field>
          </div>
          <Field
            label={<span className="inline-flex items-center gap-1.5">Código do produto
              <Tip text="Código que o pixel do site envia para este produto."><button type="button" aria-label="Sobre o código do produto" className="cursor-help text-muted-foreground"><IconInfoCircle className="size-3.5" /></button></Tip>
            </span>}
            hint={base ? "Para trocar o código, use Trocar código do produto no menu do produto." : "Vazio: o AdsForge gera um."}
          >
            <input value={f.retailerId} maxLength={100} readOnly={!!base} onChange={set("retailerId")} className={cn(fieldClass, "font-mono", base && "opacity-70")} />
          </Field>
        </Section>

        <Section title="Mídia">
          <SegmentedToggle aria="Tipo de mídia" value={f.mediaType} options={[["imagem", "Imagem"], ["video", "Vídeo"]]} onChange={(mediaType) => setF((x) => ({ ...x, mediaType }))} />
          {f.mediaType === "video" && <Field label="Link do vídeo"><input value={f.video} onChange={set("video")} placeholder="https://" className={fieldClass} /></Field>}
          <Field label="Link da imagem *" hint={f.mediaType === "video" ? "O Facebook exige imagem no produto, mesmo com vídeo." : undefined}>
            <input value={f.image} onChange={set("image")} placeholder="https://" className={fieldClass} />
          </Field>
        </Section>

        {/* Idiomas: product versions in Meta's catalog (Localized Catalog); Padrão = the fields above */}
        <Section title="Idiomas">
          <div role="tablist" aria-label="Idiomas" className="flex flex-wrap items-center gap-2">
            <button type="button" role="tab" aria-selected={tab === null} onClick={() => setTab(null)} className={cn(tab === null && "bg-accent", "inline-flex h-8 items-center rounded-md border border-input px-3 text-sm font-medium hover:bg-accent")}>Padrão</button>
            {languages.map((i) => (
              <span key={i.code} className={cn(tab === i.code && "bg-accent", "inline-flex h-8 items-center rounded-md border border-input text-sm font-medium")}>
                <button type="button" role="tab" aria-selected={tab === i.code} onClick={() => setTab(i.code)} className="h-full pr-1 pl-3">{languageName(i.code)}</button>
                <button type="button" aria-label={`Remover ${languageName(i.code)}`} onClick={() => { setLanguages((l) => l.filter((x) => x.code !== i.code)); if (tab === i.code) setTab(null); }} className="grid size-7 place-items-center rounded-md hover:bg-accent"><IconX className="size-3.5" /></button>
              </span>
            ))}
            {picking ? (
              <Select aria-label="Escolher idioma" className={cn(fieldClass, "h-8 w-56")} value="" onChange={(e) => { const c = e.target.value; if (!c) return; setLanguages((l) => [...l, emptyLanguage(c)]); setTab(c); setPicking(false); }}>
                <option value="">Escolha o idioma</option>
                {PRODUCT_LANGUAGES.filter(([c]) => !languages.some((i) => i.code === c)).map(([c, l]) => <option key={c} value={c}>{l}</option>)}
              </Select>
            ) : (
              <button type="button" disabled={loadingLanguages} onClick={() => setPicking(true)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input px-3 text-sm font-medium hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"><IconPlus className="size-4" />Idioma</button>
            )}
          </div>
          {loadingLanguages && <p className="text-xs text-muted-foreground">Lendo idiomas no Facebook</p>}
          {languagesError && <p role="alert" className="text-xs text-destructive">{languagesError}</p>}
          {current && (
            <div className="flex flex-col gap-4">
              <Field label={`Título em ${languageName(current.code)}`}><input value={current.title} maxLength={200} onChange={setLanguageField("title")} placeholder={f.name} className={fieldClass} /></Field>
              <Field label="Link da página"><input value={current.link} onChange={setLanguageField("link")} placeholder="https://" className={fieldClass} /></Field>
              <Field label="Descrição"><textarea value={current.description} maxLength={9999} onChange={setLanguageField("description")} rows={3} className={cn(fieldClass, "h-auto py-2")} /></Field>
              <Field label="Marca" hint="Preço e estoque não mudam por idioma (a Meta só aceita isso por país)."><input value={current.brand} maxLength={100} onChange={setLanguageField("brand")} className={fieldClass} /></Field>
            </div>
          )}
        </Section>

        <Section title="Mais">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Estoque"><Select aria-label="Estoque" className={fieldClass} value={f.availability} onChange={set("availability")}>{AVAILABILITY_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <Field label="Condição"><Select aria-label="Condição" className={fieldClass} value={f.condition} onChange={set("condition")}>{CONDITION_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-medium">Imagens adicionais</span>
            {f.extras.map((u, i) => (
              <div key={i} className="flex items-center gap-2">
                <input value={u} aria-label={`Imagem adicional ${i + 1}`} placeholder="https://" onChange={(e) => setF((x) => ({ ...x, extras: x.extras.map((v, j) => (j === i ? e.target.value : v)) }))} className={fieldClass} />
                <button type="button" aria-label="Tirar esta imagem" onClick={() => setF((x) => ({ ...x, extras: x.extras.filter((_, j) => j !== i) }))} className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-accent"><IconX className="size-4" /></button>
              </div>
            ))}
            {f.extras.length < 20 && <button type="button" onClick={() => setF((x) => ({ ...x, extras: [...x.extras, ""] }))} className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline"><IconPlus className="size-4" />Adicionar</button>}
          </div>
        </Section>

        <p className="text-xs text-muted-foreground">
          {busy ? "Salvando no Facebook" : missing ?? (nothingChanged ? "Nada mudou" : base ? "Deixar vazio não apaga o valor que já está no Facebook." : "")}
        </p>
      </div>
    </Modal>
  );
}

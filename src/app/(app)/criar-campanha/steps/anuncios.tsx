"use client";
import { Film, Plus, ThumbsUp, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Draft, StepProps } from "../types";
import { field, Field, Section } from "./ui";

const CTAS: Record<string, string> = {
  LEARN_MORE: "Saiba mais", SHOP_NOW: "Comprar agora", SIGN_UP: "Cadastre-se", CONTACT_US: "Fale conosco", GET_OFFER: "Obter oferta",
  BOOK_TRAVEL: "Reservar", DOWNLOAD: "Baixar", SUBSCRIBE: "Inscrever-se", WATCH_MORE: "Assistir mais", NO_BUTTON: "Sem botão",
};

// lista de textos com adicionar/remover; linhas vazias ficam só na tela (o rascunho guarda só as preenchidas)
function ListField({ label, hint, items, onChange }: { label: string; hint?: string; items: string[]; onChange: (v: string[]) => void }) {
  const [rows, setRows] = useState(items.length ? items : [""]);
  const push = (next: string[]) => { setRows(next); onChange(next.filter((s) => s.trim())); };
  return (
    <div className="space-y-1.5">
      <span className="text-xs font-medium">{label}</span>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <textarea rows={2} aria-label={`${label} ${i + 1}`} value={r} onChange={(e) => push(rows.map((x, j) => (j === i ? e.target.value : x)))} className="min-h-12 w-full rounded-lg border border-white/10 bg-background px-2 py-1 text-[13px]" />
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remover ${label} ${i + 1}`} disabled={rows.length === 1 && !r} onClick={() => push(rows.length === 1 ? [""] : rows.filter((_, j) => j !== i))}><X /></Button>
        </div>
      ))}
      <Button type="button" size="xs" variant="outline" onClick={() => push([...rows, ""])}><Plus /> Adicionar</Button>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Anuncios({ cfg, set, lk }: StepProps) {
  const t = cfg.texts ?? { primaryTexts: [], headlines: [], descriptions: [], url: "", cta: "LEARN_MORE" };
  const setT = (p: Partial<typeof t>) => set({ texts: { ...t, ...p } });
  const [ver, setVer] = useState(0); // remonta as listas quando um preset as substitui
  const accounts = cfg.accounts ?? [];
  const patchAcc = (id: string, p: Partial<NonNullable<Draft["accounts"]>[number]>) => set({ accounts: accounts.map((a) => (a.adAccountId === id ? { ...a, ...p } : a)) });

  const a0 = accounts[0];
  const info0 = lk.accounts.find((x) => x.id === a0?.adAccountId);
  const page0 = lk.pages.find((p) => p.fbPageId === a0?.pageId && p.connectionId === info0?.connectionId);
  const media0 = lk.media.find((m) => m.id === cfg.creatives?.[0]);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-3">
        <Section title="Página e Instagram por conta">
          {accounts.length === 0 && <p className="text-[13px] text-muted-foreground">Nenhuma conta selecionada.</p>}
          <ul className="space-y-2">
            {accounts.map((a) => {
              const info = lk.accounts.find((x) => x.id === a.adAccountId);
              const pages = lk.pages.filter((p) => p.connectionId === info?.connectionId);
              return (
                <li key={a.adAccountId} className="space-y-2 rounded-lg border border-white/10 p-3">
                  <div className="text-[13px] font-medium">{info?.name ?? a.adAccountId}</div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Field label="Página">
                      <select className={`${field} w-full`} value={a.pageId} onChange={(e) => { const p = pages.find((x) => x.fbPageId === e.target.value); patchAcc(a.adAccountId, { pageId: e.target.value, instagramId: p?.igId ?? undefined }); }}>
                        <option value="">Selecione…</option>
                        {pages.map((p) => <option key={p.id} value={p.fbPageId}>{p.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Instagram">
                      <select className={`${field} w-full`} value={a.instagramId ?? ""} onChange={(e) => patchAcc(a.adAccountId, { instagramId: e.target.value || undefined })}>
                        <option value="">Nenhum</option>
                        {pages.filter((p) => p.igId).map((p) => <option key={p.id} value={p.igId!}>{p.igUser ?? p.igId}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Field label="URL de destino desta conta (opcional)" hint="Vazio = usa a URL padrão abaixo">
                    <input type="url" placeholder="Usar a URL padrão" className={`${field} w-full`} value={a.url ?? ""} onChange={(e) => patchAcc(a.adAccountId, { url: e.target.value })} />
                  </Field>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Textos do anúncio" hint="Adicione mais de uma opção; a Meta testa as combinações.">
          <select aria-label="Preset de textos" className={`${field} w-full sm:w-72`} value="" onChange={(e) => { const p = lk.presets.find((x) => x.id === e.target.value); if (p) { set({ texts: p.data as Draft["texts"] }); setVer(ver + 1); } }}>
            <option value="">Aplicar preset de textos…</option>
            {lk.presets.filter((p) => p.kind === "text").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <ListField key={`p${ver}`} label="Texto principal" items={t.primaryTexts} onChange={(primaryTexts) => setT({ primaryTexts })} />
          <ListField key={`h${ver}`} label="Título" items={t.headlines} onChange={(headlines) => setT({ headlines })} />
          <ListField key={`d${ver}`} label="Descrição" items={t.descriptions} onChange={(descriptions) => setT({ descriptions })} />
        </Section>

        <Section title="Destino">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="URL de destino (padrão)"><input type="url" className={`${field} w-full`} value={t.url} onChange={(e) => setT({ url: e.target.value })} placeholder="https://" /></Field>
            <Field label="Link de exibição (opcional)"><input className={`${field} w-full`} value={t.displayLink ?? ""} onChange={(e) => setT({ displayLink: e.target.value || undefined })} placeholder="seusite.com.br" /></Field>
            <Field label="Botão (CTA)">
              <select className={`${field} w-full`} value={t.cta} onChange={(e) => setT({ cta: e.target.value })}>{Object.entries(CTAS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </Field>
          </div>
        </Section>
      </div>

      <aside aria-label="Prévia do anúncio" className="lg:sticky lg:top-4 lg:self-start">
        <div className="overflow-hidden rounded-xl border border-white/10 bg-card">
          <div className="flex items-center gap-2 p-3">
            <span className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground"><ThumbsUp className="size-4" /></span>
            <div className="min-w-0">
              <div className="truncate text-[13px] font-medium">{page0?.name ?? "Nome da página"}</div>
              <div className="text-[11px] text-muted-foreground">Patrocinado</div>
            </div>
          </div>
          <p className="whitespace-pre-wrap px-3 pb-2 text-[13px]">{t.primaryTexts[0] ?? "O texto principal aparece aqui."}</p>
          <div className="flex aspect-square items-center justify-center bg-muted text-muted-foreground">
            {media0?.thumb ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={media0.thumb} alt={media0.name} className="size-full object-cover" /> : <Film className="size-8" />}
          </div>
          <div className="flex items-center justify-between gap-2 bg-muted/30 p-3">
            <div className="min-w-0">
              <div className="truncate text-xs uppercase text-muted-foreground">{t.displayLink || (t.url ? t.url.replace(/^https?:\/\//, "").split("/")[0] : "seusite.com.br")}</div>
              <div className="truncate text-[13px] font-medium">{t.headlines[0] ?? "Título do anúncio"}</div>
              {t.descriptions[0] && <div className="truncate text-[11px] text-muted-foreground">{t.descriptions[0]}</div>}
            </div>
            {t.cta !== "NO_BUTTON" && <span className="shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-xs font-medium">{CTAS[t.cta] ?? t.cta}</span>}
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Prévia ilustrativa com o primeiro criativo e os primeiros textos.</p>
      </aside>
    </div>
  );
}

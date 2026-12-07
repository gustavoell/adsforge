"use client";
import { Film, ImageIcon, PencilLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { IconAlertCircle, IconArrowLeft, IconRefresh } from "@/components/icons/tabler";
import { Button } from "@/components/ui/button";
import { AD_CTA_LABELS, type AdCtaCode } from "@/lib/meta/rejeitados";
import { cn } from "@/lib/utils";
import { anunciosRejeitados, corrigirERepublicarAnuncio, type AdRejeitado } from "../../ferramentas-actions";

export type RejeitadosMediaOpt = { id: string; name: string; kind: "image" | "video"; thumb: string | null };
export type RejeitadosPageOpt = { fbPageId: string; name: string };

type R = Awaited<ReturnType<typeof anunciosRejeitados>>;
const data = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

const inputCls =
  "h-9 w-full rounded-[8px] border border-input bg-input/30 px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] duration-150 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const textareaCls =
  "block min-h-20 w-full resize-y rounded-[8px] border border-input bg-input/30 px-3 py-2 text-sm leading-5 shadow-xs outline-none transition-[color,box-shadow] duration-150 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export function RejeitadosView({
  id,
  canEdit = false,
  media = [],
  pages = [],
}: {
  id: string;
  canEdit?: boolean;
  media?: RejeitadosMediaOpt[];
  pages?: RejeitadosPageOpt[];
}) {
  const router = useRouter();
  const [r, setR] = useState<R | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, start] = useTransition();
  const [editing, setEditing] = useState<AdRejeitado | null>(null);

  const carregar = useCallback(() => {
    start(async () => {
      const res = await anunciosRejeitados(id).catch((): R => ({ ok: false, error: "" }));
      setR(res);
      setSel(new Set());
    });
  }, [id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const ads: AdRejeitado[] = r?.ok ? r.ads : [];
  const todos = ads.length > 0 && ads.every((a) => sel.has(a.id));
  const marcar = (k: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const selectedAd = sel.size === 1 ? ads.find((a) => sel.has(a.id)) ?? null : null;
  const headerCanOpen = canEdit && !!selectedAd && !selectedAd.catalogo;
  const headerTitle = !canEdit
    ? "Seu papel é somente leitura nesta conta."
    : sel.size !== 1
      ? "Selecione exatamente 1 anúncio para corrigir e republicar."
      : selectedAd?.catalogo
        ? "Anúncios dinâmicos de catálogo devem ser ajustados no Catálogo ou no Gerenciador."
        : "Corrigir cópia/mídia e criar novo anúncio pausado (PAUSED) para revisão da Meta";

  const th = "h-10 px-3 text-left font-medium text-muted-foreground";

  return (
    // o layout já dá o recuo lateral (o px-4 lg:px-6 da referência)
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Voltar"
            title="Voltar"
            onClick={() => (history.length > 1 ? router.back() : router.push("/contas"))}
          >
            <IconArrowLeft className="size-4" />
          </Button>
          <span className="flex size-10 items-center justify-center rounded-lg bg-destructive/10">
            <IconAlertCircle className="size-5 text-destructive" />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Anúncios rejeitados</h1>
            <p className="text-sm text-muted-foreground">{r?.ok ? `${ads.length} DISAPPROVED encontrados` : " "}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="h-8 gap-1.5 rounded-md px-2.5 text-sm" disabled={busy} onClick={carregar}>
            <IconRefresh className={cn("mr-2 size-4", busy && "animate-spin")} /> Atualizar
          </Button>
          {canEdit && (
            <Button
              className="h-8 gap-1.5 rounded-md px-2.5 text-sm"
              disabled={!headerCanOpen}
              focusableWhenDisabled
              title={headerTitle}
              onClick={() => selectedAd && setEditing(selectedAd)}
            >
              <PencilLine className="mr-1.5 size-4" /> Corrigir e republicar{sel.size > 0 ? ` (${sel.size})` : ""}
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card shadow-sm">
        <div className="space-y-1.5 p-6 pb-4">
          <h3 className="font-semibold leading-none">Lista</h3>
          <p className="text-sm text-muted-foreground">
            Anúncios reprovados na revisão da Meta. Edite os campos manualmente e republique em PAUSED para passar pela revisão normal da Meta.
          </p>
        </div>
        <div className="px-6 pb-6">
          {!r ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded bg-muted/40" />)}</div>
          ) : !r.ok ? (
            <p role="alert" className="py-10 text-center text-sm text-destructive">
              Falha ao carregar anúncios rejeitados. Tente atualizar.{r.error ? ` ${r.error}` : ""}
            </p>
          ) : !ads.length ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nenhum anúncio rejeitado nesta conta.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border">
                  <tr>
                    <th className="w-10 px-3">
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos"
                        checked={todos}
                        onChange={() => setSel(todos ? new Set() : new Set(ads.map((a) => a.id)))}
                      />
                    </th>
                    <th className={th}>Anúncio</th>
                    <th className={th}>Motivo</th>
                    <th className={th}>Atualizado</th>
                    <th className={th}>Tipo</th>
                    {canEdit && <th className={cn(th, "text-right")}>Ação</th>}
                  </tr>
                </thead>
                <tbody>
                  {ads.map((a) => (
                    <tr key={a.id} className="border-b border-border last:border-0 hover:bg-muted/50">
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${a.name}`}
                          checked={sel.has(a.id)}
                          onChange={() => marcar(a.id)}
                        />
                      </td>
                      <td className="max-w-72 px-3 py-3">
                        <a
                          className="block truncate font-medium hover:underline"
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Abrir no Gerenciador"
                          href={`https://adsmanager.facebook.com/adsmanager/manage/ads?act=${r.act}&selected_ad_ids=${a.id}`}
                        >
                          {a.name}
                        </a>
                        <span className="block truncate text-xs text-muted-foreground">
                          {a.campanha} › {a.conjunto}
                        </span>
                      </td>
                      <td className="max-w-96 px-3 py-3 text-xs">
                        {a.motivos.length ? a.motivos.join(" • ") : <span className="text-muted-foreground">A Meta não informou o motivo.</span>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{data(a.updated)}</td>
                      <td className="px-3 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                            a.catalogo ? "border-primary/20 bg-primary/10 text-primary" : "border-border bg-muted text-muted-foreground",
                          )}
                        >
                          {a.catalogo ? "Catálogo" : "Não-catálogo"}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1.5 px-2.5 text-xs"
                            disabled={a.catalogo}
                            title={
                              a.catalogo
                                ? "Anúncios dinâmicos de catálogo devem ser ajustados no Catálogo ou no Gerenciador."
                                : "Editar cópia/mídia e criar novo anúncio pausado (PAUSED)"
                            }
                            onClick={() => setEditing(a)}
                          >
                            <PencilLine className="size-3.5" /> Corrigir e republicar
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {editing && (
        <CorrigirAnuncioModal
          key={editing.id}
          accountId={id}
          ad={editing}
          media={media}
          pages={pages}
          onClose={() => setEditing(null)}
          onSuccess={() => {
            setEditing(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}

function CorrigirAnuncioModal({
  accountId,
  ad,
  media,
  pages,
  onClose,
  onSuccess,
}: {
  accountId: string;
  ad: AdRejeitado;
  media: RejeitadosMediaOpt[];
  pages: RejeitadosPageOpt[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [name, setName] = useState(ad.draft.name);
  const [primaryText, setPrimaryText] = useState(ad.draft.primaryText);
  const [headline, setHeadline] = useState(ad.draft.headline);
  const [description, setDescription] = useState(ad.draft.description);
  const [url, setUrl] = useState(ad.draft.url);
  const [cta, setCta] = useState<AdCtaCode>(ad.draft.cta);
  const [mediaId, setMediaId] = useState<string>("");
  const [mediaSearch, setMediaSearch] = useState("");
  const [pageId, setPageId] = useState<string>(ad.draft.pageId ?? pages[0]?.fbPageId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasOriginalMedia = !!(ad.draft.originalImageHash || ad.draft.originalVideoId);
  const filteredMedia = mediaSearch.trim()
    ? media.filter((m) => m.name.toLowerCase().includes(mediaSearch.trim().toLowerCase()))
    : media;
  const chosenMedia = mediaId ? media.find((m) => m.id === mediaId) ?? null : null;

  async function enviar() {
    if (saving) return;
    setError(null);
    setSaving(true);
    const res = await corrigirERepublicarAnuncio({
      accountId,
      adId: ad.id,
      name,
      primaryText,
      headline,
      description,
      url,
      cta,
      mediaId: mediaId || null,
      pageId: ad.draft.pageId ? null : pageId || null,
    }).catch(() => ({ ok: false as const, error: "Falha ao republicar o anúncio." }));
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success("Novo anúncio criado em PAUSED para revisão da Meta.", {
      description: `Anúncio #${res.adId} adicionado no conjunto ${ad.conjunto}.`,
    });
    onSuccess();
  }

  return (
    <Modal
      open
      bare
      onClose={onClose}
      className="max-w-2xl"
      title={
        <span className="flex items-center gap-2">
          <PencilLine className="size-4 text-primary" /> Corrigir e republicar anúncio
        </span>
      }
      finishLabel="Criar anúncio pausado (PAUSED)"
      onFinish={enviar}
      busy={saving}
      finishDisabled={!name.trim() || !primaryText.trim() || !url.trim() || (!hasOriginalMedia && !mediaId)}
      error={error}
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
          <p className="font-medium text-foreground">
            {ad.campanha} › {ad.conjunto}
          </p>
          <p className="mt-1 text-muted-foreground">
            Motivo da reprovação:{" "}
            <span className="text-foreground">
              {ad.motivos.length ? ad.motivos.join(" • ") : "A Meta não informou o motivo."}
            </span>
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="fix-ad-name" className="block text-xs font-medium">
            Nome do novo anúncio *
          </label>
          <input
            id="fix-ad-name"
            data-autofocus
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome do anúncio corrigido"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="fix-ad-primary" className="block text-xs font-medium">
            Texto principal *
          </label>
          <textarea
            id="fix-ad-primary"
            rows={3}
            className={textareaCls}
            value={primaryText}
            onChange={(e) => setPrimaryText(e.target.value)}
            placeholder="Texto principal corrigido conforme as políticas da Meta..."
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="fix-ad-headline" className="block text-xs font-medium">
              Título
            </label>
            <input
              id="fix-ad-headline"
              className={inputCls}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Título abaixo da mídia"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="fix-ad-desc" className="block text-xs font-medium">
              Descrição
            </label>
            <input
              id="fix-ad-desc"
              className={inputCls}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descrição opcional"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="fix-ad-url" className="block text-xs font-medium">
              URL de destino *
            </label>
            <input
              id="fix-ad-url"
              type="url"
              className={inputCls}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://seusite.com/pagina"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="fix-ad-cta" className="block text-xs font-medium">
              Botão de ação (CTA) *
            </label>
            <Select
              id="fix-ad-cta"
              aria-label="Botão de ação (CTA)"
              className={inputCls}
              value={cta}
              onChange={(e) => setCta(e.target.value as AdCtaCode)}
            >
              {Object.entries(AD_CTA_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {!ad.draft.pageId && pages.length > 0 && (
          <div className="space-y-1.5">
            <label htmlFor="fix-ad-page" className="block text-xs font-medium">
              Página do Facebook *
            </label>
            <Select
              id="fix-ad-page"
              aria-label="Página do Facebook"
              className={inputCls}
              value={pageId}
              onChange={(e) => setPageId(e.target.value)}
            >
              {pages.map((p) => (
                <option key={p.fbPageId} value={p.fbPageId}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div className="space-y-2 rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium">
              Mídia do anúncio {hasOriginalMedia ? "(opcional — padrão mantém a mídia atual)" : "*"}
            </span>
            {mediaId && (
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => setMediaId("")}
              >
                {hasOriginalMedia ? "Voltar para mídia atual" : "Limpar seleção"}
              </button>
            )}
          </div>

          {chosenMedia ? (
            <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 p-2">
              {chosenMedia.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={chosenMedia.thumb} alt="" className="size-10 rounded object-cover" />
              ) : (
                <span className="flex size-10 items-center justify-center rounded bg-muted">
                  {chosenMedia.kind === "video" ? <Film className="size-4" /> : <ImageIcon className="size-4" />}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{chosenMedia.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  Nova mídia selecionada da Biblioteca de Mídia ({chosenMedia.kind === "video" ? "Vídeo" : "Imagem"})
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {hasOriginalMedia
                ? `Mantendo a mídia original do anúncio (${ad.draft.originalVideoId ? "Vídeo" : "Imagem"}). Para trocar, selecione abaixo:`
                : "Este anúncio não tem mídia reutilizável. Selecione uma mídia abaixo:"}
            </p>
          )}

          {media.length > 0 ? (
            <div className="space-y-2">
              <input
                type="search"
                aria-label="Buscar mídia na biblioteca"
                className={cn(inputCls, "h-8 text-xs")}
                placeholder="Buscar mídia na Biblioteca de Mídia..."
                value={mediaSearch}
                onChange={(e) => setMediaSearch(e.target.value)}
              />
              <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {filteredMedia.slice(0, 30).map((m) => {
                  const active = mediaId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMediaId(active ? "" : m.id)}
                      className={cn(
                        "flex items-center gap-2 rounded-md border p-1.5 text-left text-xs transition-colors",
                        active ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50",
                      )}
                    >
                      {m.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.thumb} alt="" className="size-8 shrink-0 rounded object-cover" />
                      ) : (
                        <span className="flex size-8 shrink-0 items-center justify-center rounded bg-muted">
                          {m.kind === "video" ? <Film className="size-3.5" /> : <ImageIcon className="size-3.5" />}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate">{m.name}</span>
                    </button>
                  );
                })}
                {!filteredMedia.length && (
                  <p className="col-span-full py-2 text-center text-xs text-muted-foreground">
                    Nenhuma mídia encontrada.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Nenhuma mídia pronta na Biblioteca de Mídia.</p>
          )}
        </div>

        <p className="text-[11px] text-muted-foreground">
          O novo anúncio será criado <strong>pausado (PAUSED)</strong> no mesmo conjunto para passar pela revisão normal da Meta. O anúncio reprovado original não é removido.
        </p>
      </div>
    </Modal>
  );
}

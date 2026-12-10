"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { IconAlertTriangle, IconCode, IconCopy, IconInfoCircle, IconPlus, IconTrash } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campaigns";
import { IconEyeOff, IconShield } from "@/components/icons/tabler-settings";
import { Button } from "@/components/ui/button";
import { generateProtectionSnippet, PROTECTION_PARAM, tokenPrefix } from "@/lib/protection";
import { cn } from "@/lib/utils";
import { btn } from "../settings-card";
import { toggleProtection, updateProtection, createProtection, deleteProtection, clearAlerts } from "./actions";

export type ProtectionRow = {
  id: string;
  name: string;
  token: string;
  domains: string[];
  redirectUrl: string;
  antiClone: boolean;
  antiSpy: boolean;
  blockCopy: boolean;
  blockIframe: boolean;
  active: boolean;
  createdAt: string;
};

export type AlertRow = {
  id: string;
  protectionId: string;
  profileName: string;
  host: string;
  url: string | null;
  kind: "clone" | "iframe" | "spy";
  hits: number;
  seenAt: string;
};

type FormState = {
  name: string;
  allowedDomains: string;
  redirectUrl: string;
  antiClone: boolean;
  antiSpy: boolean;
  blockCopy: boolean;
  blockIframe: boolean;
  active: boolean;
};

type Dialog =
  | { kind: "novo" }
  | { kind: "editar"; profile: ProtectionRow }
  | { kind: "snippet"; profile: ProtectionRow }
  | { kind: "excluir"; profile: ProtectionRow };

const cardClass = "flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground";
const fieldClass = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const area = "w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const badgeClass = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap";
const formatDate = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const KIND_LABEL: Record<AlertRow["kind"], string> = { clone: "Clone", iframe: "Iframe", spy: "Scraper/Spy" };

const EMPTY_FORM: FormState = {
  name: "",
  allowedDomains: "",
  redirectUrl: "",
  antiClone: true,
  antiSpy: true,
  blockCopy: false,
  blockIframe: true,
  active: true,
};

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copiado.`);
  } catch {
    toast.error("Não foi possível copiar.");
  }
}

export function ProtectionView({
  profiles,
  alerts,
  endpointUrl,
  canEdit,
  missingMigration,
  error,
}: {
  profiles: ProtectionRow[];
  alerts: AlertRow[];
  endpointUrl: string;
  canEdit: boolean;
  missingMigration: boolean;
  error: boolean;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const openDialog = (j: Dialog) => {
    setFormError(null);
    if (j.kind === "novo") {
      setForm(EMPTY_FORM);
    } else if (j.kind === "editar") {
      setForm({
        name: j.profile.name,
        allowedDomains: j.profile.domains.join("\n"),
        redirectUrl: j.profile.redirectUrl,
        antiClone: j.profile.antiClone,
        antiSpy: j.profile.antiSpy,
        blockCopy: j.profile.blockCopy,
        blockIframe: j.profile.blockIframe,
        active: j.profile.active,
      });
    }
    setDialog(j);
  };

  const closeDialog = () => !busy && setDialog(null);

  const submit = () =>
    start(async () => {
      if (!dialog) return;
      const r =
        dialog.kind === "novo"
          ? await createProtection(form)
          : dialog.kind === "editar"
            ? await updateProtection(dialog.profile.id, form)
            : dialog.kind === "excluir"
              ? await deleteProtection(dialog.profile.id)
              : null;
      if (!r) return setDialog(null);
      if (!r.ok) return setFormError(r.error);
      toast.success(
        dialog.kind === "novo"
          ? "Perfil de proteção criado."
          : dialog.kind === "editar"
            ? "Perfil atualizado."
            : "Perfil removido.",
      );
      setDialog(null);
      router.refresh();
    });

  const toggle = (p: ProtectionRow) =>
    start(async () => {
      const r = await toggleProtection(p.id, !p.active);
      if (!r.ok) return void toast.error(r.error);
      toast.success(p.active ? "Perfil pausado." : "Perfil ativado.");
      router.refresh();
    });

  const clearProfileAlerts = (protectionId: string) =>
    start(async () => {
      const r = await clearAlerts(protectionId);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Alertas limpos.");
      router.refresh();
    });

  const title =
    dialog?.kind === "novo"
      ? "Novo perfil de proteção"
      : dialog?.kind === "editar"
        ? `Editar: ${dialog.profile.name}`
        : dialog?.kind === "snippet"
          ? `Script de proteção: ${dialog.profile.name}`
          : dialog?.kind === "excluir"
            ? "Excluir perfil de proteção"
            : "";

  const currentSnippet =
    dialog?.kind === "snippet"
      ? generateProtectionSnippet({
          token: dialog.profile.token,
          allowedDomains: dialog.profile.domains,
          redirectUrl: dialog.profile.redirectUrl,
          antiClone: dialog.profile.antiClone,
          antiSpy: dialog.profile.antiSpy,
          blockCopy: dialog.profile.blockCopy,
          blockIframe: dialog.profile.blockIframe,
          endpointUrl,
        })
      : "";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <section className={cardClass}>
        <div className="flex flex-row items-start justify-between gap-4 px-6">
          <div className="grid gap-2">
            <h2 className="flex items-center gap-2 leading-none font-semibold">
              <IconShield className="size-5 text-muted-foreground" />
              Proteção Anti-Spy / Anti-Clone
            </h2>
            <p className="text-sm text-muted-foreground">
              Proteja suas páginas de destino contra clonagem de domínio, incorporação em iframe e scrapers de terceiros, e vincule o perfil diretamente no Criar Campanha.
            </p>
          </div>
          {canEdit && (
            <Button className={btn} disabled={missingMigration} onClick={() => openDialog({ kind: "novo" })}>
              Novo perfil <IconPlus className="size-4" />
            </Button>
          )}
        </div>

        <div className="space-y-4 px-6">
          <div role="note" className="grid grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 rounded-lg border border-blue-500/25 bg-blue-500/5 px-4 py-3 text-sm text-muted-foreground">
            <IconInfoCircle className="size-4 translate-y-0.5 text-blue-500" />
            <p>
              {missingMigration
                ? "Aplique a migração 0024 (supabase/migrations/0024_protecao.sql) para criar e gerenciar perfis de proteção."
                : "Transparência e conformidade: o script preserva explicitamente os crawlers oficiais da Meta (sem cloaking). Anúncios ativos continuam visíveis na Meta Ad Library por exigência da Meta."}
            </p>
          </div>

          <div className="relative w-full overflow-x-auto">
            <table className="w-full table-auto caption-bottom text-sm">
              <thead className="[&_tr]:border-b">
                <tr>
                  {["Perfil", "Domínios autorizados", "Proteções", "Status"].map((h) => (
                    <th key={h} className="h-10 px-2 text-left align-middle font-medium whitespace-nowrap">{h}</th>
                  ))}
                  <th className="h-10 px-2 text-right align-middle font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {!profiles.length ? (
                  <tr>
                    <td colSpan={5} className="h-24 text-center text-muted-foreground">
                      {missingMigration
                        ? "Aplique a migração 0024 para começar."
                        : error
                          ? "Não foi possível carregar os perfis de proteção."
                          : "Nenhum perfil de proteção cadastrado."}
                    </td>
                  </tr>
                ) : (
                  profiles.map((p) => (
                    <tr key={p.id} className="border-b">
                      <td className="p-2 align-middle">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-muted-foreground">
                          <code className="font-mono">{PROTECTION_PARAM}={tokenPrefix(p.token)}</code>
                        </div>
                      </td>
                      <td className="p-2 align-middle">
                        <div className="flex flex-wrap gap-1">
                          {p.domains.slice(0, 3).map((d) => (
                            <code key={d} className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{d}</code>
                          ))}
                          {p.domains.length > 3 && (
                            <span className="text-xs text-muted-foreground">+{p.domains.length - 3}</span>
                          )}
                        </div>
                      </td>
                      <td className="p-2 align-middle">
                        <div className="flex flex-wrap gap-1.5">
                          {p.antiClone && <span className={cn(badgeClass, "border-primary/30 bg-primary/10 text-primary")}>Anti-Clone</span>}
                          {p.antiSpy && <span className={cn(badgeClass, "border-purple-500/30 bg-purple-500/10 text-purple-400")}>Anti-Spy</span>}
                          {p.blockIframe && p.antiClone && <span className={cn(badgeClass, "border-border text-muted-foreground")}>Iframe</span>}
                          {p.blockCopy && p.antiClone && <span className={cn(badgeClass, "border-border text-muted-foreground")}>Cópia</span>}
                        </div>
                      </td>
                      <td className="p-2 align-middle">
                        <button
                          type="button"
                          disabled={!canEdit || busy}
                          onClick={() => toggle(p)}
                          className={cn(
                            badgeClass,
                            canEdit && "cursor-pointer hover:opacity-80",
                            p.active ? "border-success/30 bg-success/10 text-success" : "border-border bg-muted text-muted-foreground",
                          )}
                        >
                          {p.active ? "Ativo" : "Pausado"}
                        </button>
                      </td>
                      <td className="p-2 text-right align-middle whitespace-nowrap">
                        <Button variant="ghost" size="icon-sm" aria-label={`Ver script de ${p.name}`} title="Copiar script" onClick={() => openDialog({ kind: "snippet", profile: p })}>
                          <IconCode className="size-4" />
                        </Button>
                        {canEdit && (
                          <>
                            <Button variant="ghost" size="icon-sm" aria-label={`Editar ${p.name}`} title="Editar" onClick={() => openDialog({ kind: "editar", profile: p })}>
                              <IconPencil className="size-4" />
                            </Button>
                            <Button variant="ghost" size="icon-sm" aria-label={`Excluir ${p.name}`} title="Excluir" className="text-destructive" onClick={() => openDialog({ kind: "excluir", profile: p })}>
                              <IconTrash className="size-4" />
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className={cardClass}>
        <div className="flex flex-row items-start justify-between gap-4 px-6">
          <div className="grid gap-1.5">
            <h2 className="flex items-center gap-2 leading-none font-semibold">
              <IconEyeOff className="size-5 text-muted-foreground" />
              Alertas detectados nas landing pages
            </h2>
            <p className="text-sm text-muted-foreground">
              Domínios clonadores, tentativas de incorporação em iframe e acessos de scrapers registrados pelo script de proteção.
            </p>
          </div>
        </div>

        <div className="px-6">
          <div className="relative w-full overflow-x-auto">
            <table className="w-full table-auto caption-bottom text-sm">
              <thead className="[&_tr]:border-b">
                <tr>
                  {["Perfil", "Tipo", "Host detectado", "Ocorrências", "Última detecção"].map((h) => (
                    <th key={h} className="h-10 px-2 text-left align-middle font-medium whitespace-nowrap">{h}</th>
                  ))}
                  {canEdit && <th className="h-10 px-2 text-right align-middle font-medium">Ação</th>}
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {!alerts.length ? (
                  <tr>
                    <td colSpan={canEdit ? 6 : 5} className="h-20 text-center text-muted-foreground">
                      Nenhum alerta registrado até o momento.
                    </td>
                  </tr>
                ) : (
                  alerts.map((a) => (
                    <tr key={a.id} className="border-b">
                      <td className="p-2 align-middle font-medium">{a.profileName}</td>
                      <td className="p-2 align-middle">
                        <span className={cn(badgeClass, a.kind === "clone" ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-warning/30 bg-warning/10 text-warning")}>
                          {KIND_LABEL[a.kind]}
                        </span>
                      </td>
                      <td className="p-2 align-middle">
                        <code className="font-mono text-xs">{a.host}</code>
                        {a.url && <div className="max-w-xs truncate text-xs text-muted-foreground" title={a.url}>{a.url}</div>}
                      </td>
                      <td className="p-2 align-middle tabular-nums">{a.hits.toLocaleString("pt-BR")}</td>
                      <td className="p-2 align-middle whitespace-nowrap text-xs text-muted-foreground">{formatDate(a.seenAt)}</td>
                      {canEdit && (
                        <td className="p-2 text-right align-middle">
                          <Button variant="ghost" size="xs" disabled={busy} onClick={() => clearProfileAlerts(a.protectionId)}>
                            Limpar perfil
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <Modal
        bare
        className="max-w-xl"
        open={!!dialog}
        onClose={closeDialog}
        title={title}
        busy={busy}
        error={formError}
        finishLabel={
          dialog?.kind === "novo"
            ? "Criar perfil"
            : dialog?.kind === "editar"
              ? "Salvar alterações"
              : dialog?.kind === "excluir"
                ? "Excluir"
                : "Fechar"
        }
        finishVariant={dialog?.kind === "excluir" ? "destructive" : undefined}
        alertDialog={dialog?.kind === "excluir"}
        finishDisabled={(dialog?.kind === "novo" || dialog?.kind === "editar") && (!form.name.trim() || !form.allowedDomains.trim() || !form.redirectUrl.trim())}
        onFinish={dialog?.kind === "snippet" ? closeDialog : submit}
      >
        {dialog?.kind === "novo" || dialog?.kind === "editar" ? (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="space-y-1.5">
              <label htmlFor="prot-nome" className="text-sm font-medium">Nome do perfil</label>
              <input
                id="prot-nome"
                data-autofocus
                className={fieldClass}
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Ex.: Oferta Principal — meusite.com.br"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prot-dominios" className="text-sm font-medium">Domínios autorizados (um por linha)</label>
              <textarea
                id="prot-dominios"
                rows={3}
                className={cn(area, "font-mono")}
                value={form.allowedDomains}
                onChange={(e) => setForm((f) => ({ ...f, allowedDomains: e.target.value }))}
                placeholder={"meusite.com.br\nwww.meusite.com.br"}
              />
              <p className="text-xs text-muted-foreground">Subdomínios dos hosts listados também são aceitos. Qualquer outro domínio é tratado como clone.</p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prot-redirect" className="text-sm font-medium">URL oficial de redirecionamento</label>
              <input
                id="prot-redirect"
                type="url"
                className={fieldClass}
                value={form.redirectUrl}
                onChange={(e) => setForm((f) => ({ ...f, redirectUrl: e.target.value }))}
                placeholder="https://meusite.com.br/oferta"
              />
              <p className="text-xs text-muted-foreground">Para onde visitantes de uma cópia clonada da página serão redirecionados.</p>
            </div>

            <div className="grid gap-2.5 rounded-lg border bg-muted/30 p-3 text-sm">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input type="checkbox" className="mt-1" checked={form.antiClone} onChange={(e) => setForm((f) => ({ ...f, antiClone: e.target.checked }))} />
                <span>
                  <strong className="font-medium">Anti-Clone (trava de domínio)</strong>
                  <span className="block text-xs text-muted-foreground">Redireciona cópias fora dos domínios autorizados e envia alerta ao AdsForge.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5">
                <input type="checkbox" className="mt-1" checked={form.antiSpy} onChange={(e) => setForm((f) => ({ ...f, antiSpy: e.target.checked }))} />
                <span>
                  <strong className="font-medium">Anti-Spy (detecção de scrapers + parâmetro defensivo)</strong>
                  <span className="block text-xs text-muted-foreground">Registra scrapers de terceiros e adiciona <code className="font-mono">{PROTECTION_PARAM}</code> em <code className="font-mono">url_tags</code> ao criar campanhas.</span>
                </span>
              </label>
              {form.antiClone && (
                <>
                  <label className="flex cursor-pointer items-center gap-2.5 pl-5 text-xs">
                    <input type="checkbox" checked={form.blockIframe} onChange={(e) => setForm((f) => ({ ...f, blockIframe: e.target.checked }))} />
                    Bloquear incorporação em iframe de terceiros
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 pl-5 text-xs">
                    <input type="checkbox" checked={form.blockCopy} onChange={(e) => setForm((f) => ({ ...f, blockCopy: e.target.checked }))} />
                    Inibir clique direito, arraste de imagens e atalhos de cópia (Ctrl+U / Ctrl+S / F12)
                  </label>
                </>
              )}
              <label className="flex cursor-pointer items-center gap-2.5 border-t pt-2 text-xs">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
                Perfil ativo (disponível no Criar Campanha e recebendo alertas)
              </label>
            </div>
          </form>
        ) : dialog?.kind === "snippet" ? (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Cole o código abaixo dentro da tag <code className="font-mono text-foreground">&lt;head&gt;</code> da sua página de destino.
              Os crawlers oficiais da Meta são ignorados automaticamente pelo script.
            </p>
            <div className="relative">
              <pre className="max-h-72 overflow-auto rounded-md border bg-muted/50 p-3 pr-12 font-mono text-xs whitespace-pre-wrap break-all">
                {currentSnippet}
              </pre>
              <Button
                variant="ghost"
                size="icon"
                className="absolute top-2 right-2"
                aria-label="Copiar script de proteção"
                onClick={() => copy(currentSnippet, "Script de proteção")}
              >
                <IconCopy className="size-4" />
              </Button>
            </div>
            <div className="flex items-start gap-2 rounded-md border border-warning/20 bg-warning/10 p-3 text-xs text-warning">
              <IconAlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                No Criar Campanha (passo Anúncios), selecione este perfil para validar o domínio da URL de destino e injetar <code className="font-mono">{PROTECTION_PARAM}={tokenPrefix(dialog.profile.token)}</code> nos parâmetros da campanha.
              </span>
            </div>
          </div>
        ) : dialog?.kind === "excluir" ? (
          <p className="text-sm">
            Excluir o perfil <strong>{dialog.profile.name}</strong> e todos os alertas associados? O script já colado em páginas externas deixará de registrar alertas.
          </p>
        ) : null}
      </Modal>
    </div>
  );
}

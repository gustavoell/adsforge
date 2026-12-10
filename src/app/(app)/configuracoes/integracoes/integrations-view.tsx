"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { IconAlertTriangle, IconBan, IconCopy, IconPlus } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campaigns";
import { IconActivity } from "@/components/icons/tabler-settings";
import { IconKey } from "@/components/icons/tabler-dashboard";
import { Button } from "@/components/ui/button";
import { claudeCodeCommand, mcpConfig } from "@/lib/mcp/config";
import { cn } from "@/lib/utils";
import { btn } from "../settings-card";
import { apiKeyActivity, createApiKey, renameApiKey, revokeApiKey, type ApiKeyCall } from "./actions";

export type ApiKeyRow = { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; revoked: boolean; write: boolean; mine: boolean; author: string | null };

const cardClass = "flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground";
const fieldClass = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const badgeClass = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap";
const formatWhen = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "Nunca");

type Dialog = { kind: "nova" } | { kind: "editar"; apiKey: ApiKeyRow } | { kind: "revogar"; apiKey: ApiKeyRow } | { kind: "atividade"; apiKey: ApiKeyRow; calls: ApiKeyCall[] | null; error?: string };

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast.success(`${what} copiad${what.endsWith("a") ? "a" : "o"}.`); } catch { toast.error("Não foi possível copiar."); }
}

function CopyableBlock({ text, label }: { text: string; label: string }) {
  return (
    <div className="relative">
      <pre className="rounded-md border bg-muted/50 p-3 pr-12 text-xs break-words whitespace-pre-wrap">{text}</pre>
      <Button variant="ghost" size="icon" className="absolute top-2 right-2" aria-label={`Copiar ${label.toLowerCase()}`} onClick={() => copy(text, label)}><IconCopy className="size-4" /></Button>
    </div>
  );
}

export function IntegrationsView({ apiKeys: apiKeys, url, missingMigration: missingMigration, error: error, canGrantWrite: canWrite, writeScopeMissing: writeScopeMissing }: { apiKeys: ApiKeyRow[]; url: string; missingMigration: boolean; error: boolean; canGrantWrite: boolean; writeScopeMissing: boolean }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [name, setName] = useState("");
  const [write, setWrite] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null); // newly created key: only on this screen, until leaving it
  const [busy, start] = useTransition();

  const openDialog = (j: Dialog) => { setFormError(null); setName(j.kind === "editar" ? j.apiKey.name : ""); setWrite(false); setDialog(j); };
  const closeDialog = () => !busy && setDialog(null);
  const submit = () => start(async () => {
    if (!dialog) return;
    const r = dialog.kind === "nova" ? await createApiKey(name, write) : dialog.kind === "editar" ? await renameApiKey(dialog.apiKey.id, name) : dialog.kind === "revogar" ? await revokeApiKey(dialog.apiKey.id) : null;
    if (!r) return setDialog(null);
    if (!r.ok) return setFormError(r.error);
    if ("apiKey" in r) setNewKey(r.apiKey as string);
    else toast.success(dialog.kind === "revogar" ? "Chave revogada." : "Nome atualizado.");
    if (dialog.kind !== "nova") setDialog(null);
    router.refresh();
  });
  const showActivity = (apiKey: ApiKeyRow) => {
    setDialog({ kind: "atividade", apiKey, calls: null });
    start(async () => {
      const r = await apiKeyActivity(apiKey.id);
      setDialog({ kind: "atividade", apiKey, calls: r.ok ? r.calls : [], error: r.ok ? undefined : r.error });
    });
  };

  const title = dialog?.kind === "nova" ? (newKey ? "Chave criada" : "Nova chave") : dialog?.kind === "editar" ? "Editar chave" : dialog?.kind === "revogar" ? "Revogar chave" : dialog ? `Atividade: ${dialog.apiKey.name}` : "";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 lg:px-8">
      <section className={cardClass}>
        <div className="flex flex-row items-start justify-between gap-4 px-6">
          <div className="grid gap-2">
            <h2 className="flex items-center gap-2 leading-none font-semibold"><IconKey className="size-5 text-muted-foreground" />Chaves do assistente de IA</h2>
            <p className="text-sm text-muted-foreground">Chaves que deixam um assistente de IA consultar a sua conta pelo servidor MCP do AdsForge.</p>
          </div>
          <Button className={btn} disabled={missingMigration} onClick={() => { setNewKey(null); openDialog({ kind: "nova" }); }}>Nova chave <IconPlus className="size-4" /></Button>
        </div>
        <div className="px-6">
          <div role="note" className="mb-4 grid grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 rounded-lg border border-warning/20 bg-warning/10 px-4 py-3 text-sm text-warning">
            <IconAlertTriangle className="size-4 translate-y-0.5" />
            <p>{missingMigration ? "Aplicar a migração 0022 (supabase/migrations/0022_integracoes.sql) para criar e usar as chaves." : "Recurso em teste. Por padrão a chave só lê: o assistente consulta contas, fila, campanhas e o Dashboard. Só o dono pode criar chave com escrita (pausar, ativar e alterar orçamento)."}</p>
          </div>
          <div className="relative w-full overflow-x-auto">
            <table className="w-full table-auto caption-bottom text-sm">
              <thead className="[&_tr]:border-b">
                <tr>{["Nome", "Permissão", "Status", "Último uso", "Expira"].map((h) => <th key={h} className="h-10 px-2 text-left align-middle font-medium whitespace-nowrap">{h}</th>)}<th className="h-10 px-2 text-right align-middle font-medium">Ações</th></tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {!apiKeys.length ? (
                  <tr><td colSpan={6} className="h-24 text-center text-muted-foreground">{missingMigration ? "Aplicar a migração 0022" : error ? "Não foi possível carregar as chaves." : "Nenhuma chave criada."}</td></tr>
                ) : apiKeys.map((k) => (
                  <tr key={k.id} className="border-b">
                    <td className="p-2 align-middle">
                      <div className="font-medium">{k.name}</div>
                      <div className="text-xs text-muted-foreground"><code className="font-mono">{k.prefix}…</code>{k.author && <> · de {k.author}</>}</div>
                    </td>
                    <td className="p-2 align-middle whitespace-nowrap">{k.write ? "Leitura e escrita" : "Leitura"}</td>
                    <td className="p-2 align-middle"><span className={cn(badgeClass, k.revoked ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-success/30 bg-success/10 text-success")}>{k.revoked ? "Revogada" : "Ativa"}</span></td>
                    <td className="p-2 align-middle whitespace-nowrap">{formatWhen(k.lastUsedAt)}</td>
                    <td className="p-2 align-middle">Nunca</td>
                    <td className="p-2 text-right align-middle whitespace-nowrap">
                      <Button variant="ghost" size="icon-sm" aria-label={`Atividade de ${k.name}`} title="Atividade" onClick={() => showActivity(k)}><IconActivity className="size-4" /></Button>
                      {k.mine && !k.revoked && <>
                        <Button variant="ghost" size="icon-sm" aria-label={`Editar ${k.name}`} title="Editar" onClick={() => openDialog({ kind: "editar", apiKey: k })}><IconPencil className="size-4" /></Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Revogar ${k.name}`} title="Revogar" className="text-destructive" onClick={() => openDialog({ kind: "revogar", apiKey: k })}><IconBan className="size-4" /></Button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className={cardClass}>
        <div className="grid gap-2 px-6">
          <h2 className="leading-none font-semibold">Como conectar</h2>
          <p className="text-sm text-muted-foreground">Configuração do servidor MCP no seu assistente.</p>
        </div>
        <div className="space-y-3 px-6">
          <p className="text-sm text-muted-foreground">Endereço do servidor (Streamable HTTP): <code className="font-mono break-all text-foreground">{url}</code></p>
          <p className="text-sm text-muted-foreground">Adicione um bloco como este em <code className="font-mono">mcpServers</code> do assistente{newKey ? " (já com a chave que você acabou de criar)" : ", trocando SUA_CHAVE pela chave criada"}.</p>
          <CopyableBlock text={mcpConfig(url, newKey)} label="Configuração" />
          <p className="text-sm text-muted-foreground">No Claude Code, pelo terminal:</p>
          <CopyableBlock text={claudeCodeCommand(url, newKey)} label="Comando" />
        </div>
      </section>

      <Modal bare className="max-w-lg" open={!!dialog} onClose={closeDialog} title={title} busy={busy} error={formError}
        finishLabel={dialog?.kind === "nova" ? (newKey ? "Fechar" : "Criar chave") : dialog?.kind === "editar" ? "Salvar" : dialog?.kind === "revogar" ? "Revogar" : "Fechar"}
        finishVariant={dialog?.kind === "revogar" ? "destructive" : undefined} alertDialog={dialog?.kind === "revogar"}
        finishDisabled={((dialog?.kind === "nova" && !newKey) || dialog?.kind === "editar") && !name.trim()}
        onFinish={dialog?.kind === "atividade" || (dialog?.kind === "nova" && newKey) ? closeDialog : submit}>
        {dialog?.kind === "nova" && newKey ? (
          <div className="space-y-3 text-sm">
            <p>Copie a chave agora: <strong>ela não aparece de novo</strong>. Se perder, revogue e crie outra.</p>
            <CopyableBlock text={newKey} label="Chave" />
            <p className="text-muted-foreground">O bloco &quot;Como conectar&quot; já mostra a configuração com esta chave até você sair da página.</p>
          </div>
        ) : dialog?.kind === "nova" || dialog?.kind === "editar" ? (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) submit(); }}>
            <label htmlFor="chave-nome" className="text-sm font-medium">Nome</label>
            <input id="chave-nome" data-autofocus className={fieldClass} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Claude Code" />
            <p className="text-xs text-muted-foreground">Só para você reconhecer a chave na lista.</p>
            {dialog.kind === "nova" && canWrite && (
              <div className="mt-4 grid gap-2 rounded-lg border bg-muted/30 p-3">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input type="checkbox" className="mt-1" checked={write} disabled={writeScopeMissing} onChange={(e) => setWrite(e.target.checked)} />
                  <span>
                    <strong className="font-medium">Permitir escrita</strong>
                    <span className="block text-xs text-muted-foreground">{writeScopeMissing ? "Aplique a migração 0030 (supabase/migrations/0030_mcp_escrita.sql) para liberar." : "O assistente poderá pausar, ativar e alterar o orçamento de campanhas, conjuntos e anúncios publicados pelo AdsForge. Para ativar ele precisa mandar confirmar: true, e deve pedir a sua confirmação antes, mas é o assistente quem a envia."}</span>
                  </span>
                </label>
                {write && (
                  <p role="alert" className="flex items-start gap-2 text-xs text-destructive"><IconAlertTriangle className="size-4 shrink-0" />Atenção: as mudanças valem na Meta na hora e afetam a entrega e o gasto real. Quem tiver esta chave age em seu nome em todas as contas; não dá para tirar a escrita depois, só revogar a chave.</p>
                )}
              </div>
            )}
          </form>
        ) : dialog?.kind === "revogar" ? (
          <p className="text-sm">Revogar <strong>{dialog.apiKey.name}</strong>? O assistente que usa esta chave perde o acesso na hora, e não dá para desfazer.</p>
        ) : dialog?.kind === "atividade" ? (
          dialog.calls === null ? <p className="text-sm text-muted-foreground">Carregando…</p>
          : dialog.error ? <p className="text-sm text-destructive">{dialog.error}</p>
          : !dialog.calls.length ? <p className="text-sm text-muted-foreground">Nenhuma chamada ainda.</p>
          : (
            <ul className="max-h-80 divide-y overflow-y-auto text-sm">
              {dialog.calls.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                  <code className="font-mono text-xs">{c.tool}</code>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">{formatWhen(c.created_at)}<span className={cn(badgeClass, c.result === "ok" ? "border-success/30 text-success" : "border-destructive/30 text-destructive")}>{c.result === "ok" ? "OK" : "Erro"}</span></span>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </Modal>
    </div>
  );
}

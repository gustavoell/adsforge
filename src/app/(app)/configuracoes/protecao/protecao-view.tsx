"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { IconAlertTriangle, IconCode, IconCopy, IconInfoCircle, IconPlus, IconTrash } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campanhas";
import { IconEyeOff, IconShield } from "@/components/icons/tabler-configuracoes";
import { Button } from "@/components/ui/button";
import { generateProtectionSnippet, PROTECTION_PARAM, tokenPrefix } from "@/lib/protecao";
import { cn } from "@/lib/utils";
import { btn } from "../settings-card";
import { alternarProtecao, atualizarProtecao, criarProtecao, excluirProtecao, limparAlertas } from "./actions";

export type ProtecaoLinha = {
  id: string;
  nome: string;
  token: string;
  dominios: string[];
  redirectUrl: string;
  antiClone: boolean;
  antiSpy: boolean;
  blockCopy: boolean;
  blockIframe: boolean;
  ativo: boolean;
  criadoEm: string;
};

export type AlertaLinha = {
  id: string;
  protectionId: string;
  perfilNome: string;
  host: string;
  url: string | null;
  kind: "clone" | "iframe" | "spy";
  hits: number;
  vistoEm: string;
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

type Janela =
  | { tipo: "novo" }
  | { tipo: "editar"; perfil: ProtecaoLinha }
  | { tipo: "snippet"; perfil: ProtecaoLinha }
  | { tipo: "excluir"; perfil: ProtecaoLinha };

const cartao = "flex flex-col gap-6 rounded-xl border bg-card py-6 text-card-foreground shadow-sm";
const campo = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const area = "w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const selo = "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap";
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const TIPO_LABEL: Record<AlertaLinha["kind"], string> = { clone: "Clone", iframe: "Iframe", spy: "Scraper/Spy" };

const FORM_VAZIO: FormState = {
  name: "",
  allowedDomains: "",
  redirectUrl: "",
  antiClone: true,
  antiSpy: true,
  blockCopy: false,
  blockIframe: true,
  active: true,
};

async function copiar(texto: string, rotulo: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success(`${rotulo} copiado.`);
  } catch {
    toast.error("Não foi possível copiar.");
  }
}

export function ProtecaoView({
  perfis,
  alertas,
  endpointUrl,
  podeEditar,
  semMigracao,
  erro,
}: {
  perfis: ProtecaoLinha[];
  alertas: AlertaLinha[];
  endpointUrl: string;
  podeEditar: boolean;
  semMigracao: boolean;
  erro: boolean;
}) {
  const router = useRouter();
  const [janela, setJanela] = useState<Janela | null>(null);
  const [form, setForm] = useState<FormState>(FORM_VAZIO);
  const [falha, setFalha] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const abrir = (j: Janela) => {
    setFalha(null);
    if (j.tipo === "novo") {
      setForm(FORM_VAZIO);
    } else if (j.tipo === "editar") {
      setForm({
        name: j.perfil.nome,
        allowedDomains: j.perfil.dominios.join("\n"),
        redirectUrl: j.perfil.redirectUrl,
        antiClone: j.perfil.antiClone,
        antiSpy: j.perfil.antiSpy,
        blockCopy: j.perfil.blockCopy,
        blockIframe: j.perfil.blockIframe,
        active: j.perfil.ativo,
      });
    }
    setJanela(j);
  };

  const fechar = () => !busy && setJanela(null);

  const enviar = () =>
    start(async () => {
      if (!janela) return;
      const r =
        janela.tipo === "novo"
          ? await criarProtecao(form)
          : janela.tipo === "editar"
            ? await atualizarProtecao(janela.perfil.id, form)
            : janela.tipo === "excluir"
              ? await excluirProtecao(janela.perfil.id)
              : null;
      if (!r) return setJanela(null);
      if (!r.ok) return setFalha(r.error);
      toast.success(
        janela.tipo === "novo"
          ? "Perfil de proteção criado."
          : janela.tipo === "editar"
            ? "Perfil atualizado."
            : "Perfil removido.",
      );
      setJanela(null);
      router.refresh();
    });

  const alternar = (p: ProtecaoLinha) =>
    start(async () => {
      const r = await alternarProtecao(p.id, !p.ativo);
      if (!r.ok) return void toast.error(r.error);
      toast.success(p.ativo ? "Perfil pausado." : "Perfil ativado.");
      router.refresh();
    });

  const limpar = (protectionId: string) =>
    start(async () => {
      const r = await limparAlertas(protectionId);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Alertas limpos.");
      router.refresh();
    });

  const titulo =
    janela?.tipo === "novo"
      ? "Novo perfil de proteção"
      : janela?.tipo === "editar"
        ? `Editar: ${janela.perfil.nome}`
        : janela?.tipo === "snippet"
          ? `Script de proteção: ${janela.perfil.nome}`
          : janela?.tipo === "excluir"
            ? "Excluir perfil de proteção"
            : "";

  const snippetAtual =
    janela?.tipo === "snippet"
      ? generateProtectionSnippet({
          token: janela.perfil.token,
          allowedDomains: janela.perfil.dominios,
          redirectUrl: janela.perfil.redirectUrl,
          antiClone: janela.perfil.antiClone,
          antiSpy: janela.perfil.antiSpy,
          blockCopy: janela.perfil.blockCopy,
          blockIframe: janela.perfil.blockIframe,
          endpointUrl,
        })
      : "";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8">
      <section className={cartao}>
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
          {podeEditar && (
            <Button className={btn} disabled={semMigracao} onClick={() => abrir({ tipo: "novo" })}>
              Novo perfil <IconPlus className="size-4" />
            </Button>
          )}
        </div>

        <div className="space-y-4 px-6">
          <div role="note" className="grid grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 rounded-lg border border-blue-500/25 bg-blue-500/5 px-4 py-3 text-sm text-muted-foreground">
            <IconInfoCircle className="size-4 translate-y-0.5 text-blue-500" />
            <p>
              {semMigracao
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
                {!perfis.length ? (
                  <tr>
                    <td colSpan={5} className="h-24 text-center text-muted-foreground">
                      {semMigracao
                        ? "Aplique a migração 0024 para começar."
                        : erro
                          ? "Não foi possível carregar os perfis de proteção."
                          : "Nenhum perfil de proteção cadastrado."}
                    </td>
                  </tr>
                ) : (
                  perfis.map((p) => (
                    <tr key={p.id} className="border-b">
                      <td className="p-2 align-middle">
                        <div className="font-medium">{p.nome}</div>
                        <div className="text-xs text-muted-foreground">
                          <code className="font-mono">{PROTECTION_PARAM}={tokenPrefix(p.token)}</code>
                        </div>
                      </td>
                      <td className="p-2 align-middle">
                        <div className="flex flex-wrap gap-1">
                          {p.dominios.slice(0, 3).map((d) => (
                            <code key={d} className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{d}</code>
                          ))}
                          {p.dominios.length > 3 && (
                            <span className="text-xs text-muted-foreground">+{p.dominios.length - 3}</span>
                          )}
                        </div>
                      </td>
                      <td className="p-2 align-middle">
                        <div className="flex flex-wrap gap-1.5">
                          {p.antiClone && <span className={cn(selo, "border-primary/30 bg-primary/10 text-primary")}>Anti-Clone</span>}
                          {p.antiSpy && <span className={cn(selo, "border-purple-500/30 bg-purple-500/10 text-purple-400")}>Anti-Spy</span>}
                          {p.blockIframe && p.antiClone && <span className={cn(selo, "border-border text-muted-foreground")}>Iframe</span>}
                          {p.blockCopy && p.antiClone && <span className={cn(selo, "border-border text-muted-foreground")}>Cópia</span>}
                        </div>
                      </td>
                      <td className="p-2 align-middle">
                        <button
                          type="button"
                          disabled={!podeEditar || busy}
                          onClick={() => alternar(p)}
                          className={cn(
                            selo,
                            podeEditar && "cursor-pointer hover:opacity-80",
                            p.ativo ? "border-success/30 bg-success/10 text-success" : "border-border bg-muted text-muted-foreground",
                          )}
                        >
                          {p.ativo ? "Ativo" : "Pausado"}
                        </button>
                      </td>
                      <td className="p-2 text-right align-middle whitespace-nowrap">
                        <Button variant="ghost" size="icon-sm" aria-label={`Ver script de ${p.nome}`} title="Copiar script" onClick={() => abrir({ tipo: "snippet", perfil: p })}>
                          <IconCode className="size-4" />
                        </Button>
                        {podeEditar && (
                          <>
                            <Button variant="ghost" size="icon-sm" aria-label={`Editar ${p.nome}`} title="Editar" onClick={() => abrir({ tipo: "editar", perfil: p })}>
                              <IconPencil className="size-4" />
                            </Button>
                            <Button variant="ghost" size="icon-sm" aria-label={`Excluir ${p.nome}`} title="Excluir" className="text-destructive" onClick={() => abrir({ tipo: "excluir", perfil: p })}>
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

      <section className={cartao}>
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
                  {podeEditar && <th className="h-10 px-2 text-right align-middle font-medium">Ação</th>}
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {!alertas.length ? (
                  <tr>
                    <td colSpan={podeEditar ? 6 : 5} className="h-20 text-center text-muted-foreground">
                      Nenhum alerta registrado até o momento.
                    </td>
                  </tr>
                ) : (
                  alertas.map((a) => (
                    <tr key={a.id} className="border-b">
                      <td className="p-2 align-middle font-medium">{a.perfilNome}</td>
                      <td className="p-2 align-middle">
                        <span className={cn(selo, a.kind === "clone" ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-amber-500/30 bg-amber-500/10 text-amber-500")}>
                          {TIPO_LABEL[a.kind]}
                        </span>
                      </td>
                      <td className="p-2 align-middle">
                        <code className="font-mono text-xs">{a.host}</code>
                        {a.url && <div className="max-w-xs truncate text-xs text-muted-foreground" title={a.url}>{a.url}</div>}
                      </td>
                      <td className="p-2 align-middle tabular-nums">{a.hits.toLocaleString("pt-BR")}</td>
                      <td className="p-2 align-middle whitespace-nowrap text-xs text-muted-foreground">{quando(a.vistoEm)}</td>
                      {podeEditar && (
                        <td className="p-2 text-right align-middle">
                          <Button variant="ghost" size="xs" disabled={busy} onClick={() => limpar(a.protectionId)}>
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
        open={!!janela}
        onClose={fechar}
        title={titulo}
        busy={busy}
        error={falha}
        finishLabel={
          janela?.tipo === "novo"
            ? "Criar perfil"
            : janela?.tipo === "editar"
              ? "Salvar alterações"
              : janela?.tipo === "excluir"
                ? "Excluir"
                : "Fechar"
        }
        finishVariant={janela?.tipo === "excluir" ? "destructive" : undefined}
        alerta={janela?.tipo === "excluir"}
        finishDisabled={(janela?.tipo === "novo" || janela?.tipo === "editar") && (!form.name.trim() || !form.allowedDomains.trim() || !form.redirectUrl.trim())}
        onFinish={janela?.tipo === "snippet" ? fechar : enviar}
      >
        {janela?.tipo === "novo" || janela?.tipo === "editar" ? (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            <div className="space-y-1.5">
              <label htmlFor="prot-nome" className="text-sm font-medium">Nome do perfil</label>
              <input
                id="prot-nome"
                data-autofocus
                className={campo}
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
                className={campo}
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
        ) : janela?.tipo === "snippet" ? (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              Cole o código abaixo dentro da tag <code className="font-mono text-foreground">&lt;head&gt;</code> da sua página de destino.
              Os crawlers oficiais da Meta são ignorados automaticamente pelo script.
            </p>
            <div className="relative">
              <pre className="max-h-72 overflow-auto rounded-md border bg-muted/50 p-3 pr-12 font-mono text-xs whitespace-pre-wrap break-all">
                {snippetAtual}
              </pre>
              <Button
                variant="ghost"
                size="icon"
                className="absolute top-2 right-2"
                aria-label="Copiar script de proteção"
                onClick={() => copiar(snippetAtual, "Script de proteção")}
              >
                <IconCopy className="size-4" />
              </Button>
            </div>
            <div className="flex items-start gap-2 rounded-md border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-500">
              <IconAlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                No Criar Campanha (passo Anúncios), selecione este perfil para validar o domínio da URL de destino e injetar <code className="font-mono">{PROTECTION_PARAM}={tokenPrefix(janela.perfil.token)}</code> nos parâmetros da campanha.
              </span>
            </div>
          </div>
        ) : janela?.tipo === "excluir" ? (
          <p className="text-sm">
            Excluir o perfil <strong>{janela.perfil.nome}</strong> e todos os alertas associados? O script já colado em páginas externas deixará de registrar alertas.
          </p>
        ) : null}
      </Modal>
    </div>
  );
}

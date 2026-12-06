"use client";
import { CheckCircle2, Globe, Loader2, Network, Pencil, Plus, Power, ShieldAlert, ShieldCheck, Trash2, Wand2, X } from "lucide-react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/app/empty-state";
import { Select } from "@/components/app/select";
import { Button } from "@/components/ui/button";
import { IconNetwork } from "@/components/icons/tabler-conexoes";
import type { ProxyProtocol, ProxyRow, ProxySettingsRow } from "@/lib/db-types";
import type { ProxyTestResult } from "@/lib/proxy/dispatcher";
import { PROXY_PROTOCOL_LABELS, PROXY_PROTOCOLS, parseProxyString } from "@/lib/proxy/parse";
import { cn } from "@/lib/utils";
import { alternarProxy, criarProxy, editarProxy, excluirProxy, salvarConfigProxy, testarProxyAvulso, testarProxySalvo } from "./proxy-actions";

const campo =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

type FormState = {
  id?: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: string;
  username: string;
  password: string;
  keepPassword: boolean;
  clearAuth: boolean;
  country: string;
  active: boolean;
  hasAuth?: boolean;
};

const VAZIO: FormState = {
  name: "",
  protocol: "socks5",
  host: "",
  port: "",
  username: "",
  password: "",
  keepPassword: false,
  clearAuth: false,
  country: "",
  active: true,
};

export function ProxyManager({
  proxies,
  settings,
  emUsoPorProxy,
}: {
  proxies: ProxyRow[];
  settings: Pick<ProxySettingsRow, "block_ip_leak" | "require_remote_dns">;
  emUsoPorProxy: Record<string, number>;
}) {
  const router = useRouter();
  const [blockIpLeak, setBlockIpLeak] = useState(settings.block_ip_leak);
  const [requireRemoteDns, setRequireRemoteDns] = useState(settings.require_remote_dns);
  const [secMsg, setSecMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingSec, startSec] = useTransition();

  const [modal, setModal] = useState<FormState | null>(null);
  const [quick, setQuick] = useState("");
  const [quickErr, setQuickErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [testForm, setTestForm] = useState<ProxyTestResult | null>(null);
  const [busy, startBusy] = useTransition();
  const [testingModal, startTestModal] = useTransition();
  const [testingId, setTestingId] = useState<string | null>(null);
  const [rowMsg, setRowMsg] = useState<Record<string, { ok: boolean; text: string }>>({});

  const salvarSeguranca = (nextBlock: boolean, nextDns: boolean) => {
    setBlockIpLeak(nextBlock);
    setRequireRemoteDns(nextDns);
    setSecMsg(null);
    startSec(async () => {
      const r = await salvarConfigProxy({ blockIpLeak: nextBlock, requireRemoteDns: nextDns });
      setSecMsg(r.ok ? { ok: true, text: "Configuração anti-vazamento salva." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  };

  const abrirNovo = () => {
    setQuick("");
    setQuickErr(null);
    setFormErr(null);
    setTestForm(null);
    setModal({ ...VAZIO });
  };

  const abrirEditar = (p: ProxyRow) => {
    setQuick("");
    setQuickErr(null);
    setFormErr(null);
    setTestForm(null);
    setModal({
      id: p.id,
      name: p.name,
      protocol: p.protocol,
      host: p.host,
      port: String(p.port),
      username: "",
      password: "",
      keepPassword: p.has_auth,
      clearAuth: false,
      country: p.country ?? "",
      active: p.active,
      hasAuth: p.has_auth,
    });
  };

  const aplicarQuick = () => {
    if (!modal) return;
    setQuickErr(null);
    const r = parseProxyString(quick);
    if (!r.ok) return setQuickErr(r.error);
    setModal({
      ...modal,
      protocol: r.data.protocol ?? modal.protocol,
      host: r.data.host,
      port: String(r.data.port),
      username: r.data.username ?? "",
      password: r.data.password ?? "",
      keepPassword: false,
      clearAuth: false,
    });
    setQuick("");
  };

  const testarModal = () => {
    if (!modal) return;
    setTestForm(null);
    startTestModal(async () => {
      const r = await testarProxyAvulso({
        protocol: modal.protocol,
        host: modal.host,
        port: modal.port,
        username: modal.username || null,
        password: modal.password || null,
      });
      setTestForm(r);
    });
  };

  const salvarModal = () => {
    if (!modal) return;
    setFormErr(null);
    startBusy(async () => {
      const r = modal.id
        ? await editarProxy({
            id: modal.id,
            name: modal.name,
            protocol: modal.protocol,
            host: modal.host,
            port: modal.port,
            username: modal.username || null,
            password: modal.password || null,
            keepPassword: modal.keepPassword,
            clearAuth: modal.clearAuth,
            country: modal.country || null,
            active: modal.active,
          })
        : await criarProxy({
            name: modal.name,
            protocol: modal.protocol,
            host: modal.host,
            port: modal.port,
            username: modal.username || null,
            password: modal.password || null,
            country: modal.country || null,
            active: modal.active,
          });
      if (!r.ok) return setFormErr(r.error);
      setModal(null);
      router.refresh();
    });
  };

  const testarSalvo = (id: string) => {
    setTestingId(id);
    startBusy(async () => {
      const r = await testarProxySalvo({ id });
      setRowMsg((m) => ({
        ...m,
        [id]: r.ok
          ? { ok: true, text: `IP ${r.ip ?? "ok"}${r.country ? ` (${r.country})` : ""} • ${r.latencyMs}ms${r.metaReachable ? " • Meta OK" : ""}` }
          : { ok: false, text: r.error },
      }));
      setTestingId(null);
      router.refresh();
    });
  };

  const toggleAtivo = (p: ProxyRow) => {
    startBusy(async () => {
      const r = await alternarProxy({ id: p.id, active: !p.active });
      if (!r.ok) setRowMsg((m) => ({ ...m, [p.id]: { ok: false, text: r.error } }));
      router.refresh();
    });
  };

  const apagar = (p: ProxyRow) => {
    startBusy(async () => {
      const r = await excluirProxy({ id: p.id });
      if (!r.ok) setRowMsg((m) => ({ ...m, [p.id]: { ok: false, text: r.error } }));
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              {blockIpLeak ? <ShieldCheck className="size-5 text-emerald-500" /> : <ShieldAlert className="size-5 text-amber-500" />}
              Proteção contra vazamento de IP
            </h2>
            <p className="text-xs text-muted-foreground">
              Impede que chamadas à API da Meta, OAuth, worker ou checagem de status saiam pelo IP real do servidor quando um proxy falhar ou estiver ausente.
            </p>
          </div>
          {secMsg && (
            <span className={cn("text-xs font-medium", secMsg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
              {secMsg.text}
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-background/60 p-3.5">
            <input
              type="checkbox"
              checked={blockIpLeak}
              disabled={savingSec}
              onChange={(e) => salvarSeguranca(e.target.checked, requireRemoteDns)}
              className="mt-0.5 size-4 accent-primary"
            />
            <span className="space-y-0.5 text-xs">
              <span className="block font-semibold text-foreground">Não permitir vazamento de IP (modo estrito)</span>
              <span className="block text-muted-foreground">
                Bloqueia conexões em &ldquo;Sem proxy&rdquo;, proíbe fallback direto em erros de proxy e protege OAuth e status de serviço.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-background/60 p-3.5">
            <input
              type="checkbox"
              checked={requireRemoteDns}
              disabled={savingSec}
              onChange={(e) => salvarSeguranca(blockIpLeak, e.target.checked)}
              className="mt-0.5 size-4 accent-primary"
            />
            <span className="space-y-0.5 text-xs">
              <span className="block font-semibold text-foreground">Exigir DNS remoto no proxy</span>
              <span className="block text-muted-foreground">
                Resolve o domínio da Meta no proxy (HTTP/HTTPS CONNECT e SOCKS5) e bloqueia SOCKS4 legado quando o modo estrito estiver ligado.
              </span>
            </span>
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">
          {proxies.length} {proxies.length === 1 ? "servidor proxy cadastrado" : "servidores proxy cadastrados"}
        </p>
        <Button onClick={abrirNovo} className="h-9 gap-1.5 rounded-[10px]">
          <Plus className="size-4" />
          Cadastrar proxy
        </Button>
      </div>

      {!proxies.length ? (
        <EmptyState
          icon={Network}
          title="Nenhum proxy cadastrado"
          text="Cadastre servidores HTTP, HTTPS, SOCKS4 ou SOCKS5 de diferentes países para usar nos seus perfis."
          action={<Button onClick={abrirNovo}><Plus className="size-4" />Cadastrar primeiro proxy</Button>}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Nome / País</th>
                <th className="px-4 py-3 font-medium">Protocolo</th>
                <th className="px-4 py-3 font-medium">Servidor</th>
                <th className="px-4 py-3 font-medium">Perfis</th>
                <th className="px-4 py-3 font-medium">Último teste</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {proxies.map((p) => {
                const msg = rowMsg[p.id];
                const usos = emUsoPorProxy[p.id] ?? 0;
                return (
                  <tr key={p.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 font-medium">
                        {p.country ? (
                          <span className="inline-flex rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                            {p.country}
                          </span>
                        ) : (
                          <Globe className="size-3.5 text-muted-foreground" />
                        )}
                        <span>{p.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium uppercase">
                        {p.protocol}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {p.host}:{p.port}
                      {p.has_auth && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px]">Auth</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{usos}</td>
                    <td className="px-4 py-3 text-xs">
                      {msg ? (
                        <span className={msg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>{msg.text}</span>
                      ) : p.last_error ? (
                        <span className="text-destructive">{p.last_error}</span>
                      ) : p.last_ip ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {p.last_ip}
                          {p.last_country ? ` (${p.last_country})` : ""}
                          {p.last_latency_ms ? ` • ${p.last_latency_ms}ms` : ""}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Nunca testado</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                          p.active ? "bg-emerald-500/15 text-emerald-500" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {p.active ? "Ativo" : "Inativo"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() => testarSalvo(p.id)}
                          className="h-7 gap-1 px-2 text-xs"
                        >
                          {testingId === p.id ? <Loader2 className="size-3 animate-spin" /> : <CheckCircle2 className="size-3" />}
                          Testar
                        </Button>
                        <Button type="button" variant="outline" size="icon-sm" disabled={busy} title={p.active ? "Desativar" : "Ativar"} onClick={() => toggleAtivo(p)} className="size-7">
                          <Power className="size-3.5" />
                        </Button>
                        <Button type="button" variant="outline" size="icon-sm" disabled={busy} title="Editar" onClick={() => abrirEditar(p)} className="size-7">
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          disabled={busy}
                          title="Excluir"
                          onClick={() => apagar(p)}
                          className="size-7 border-destructive/40 text-destructive hover:bg-destructive/15"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setModal(null);
          }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="proxy-modal-title" className="relative w-full max-w-xl rounded-xl border bg-background p-6 shadow-lg">
            <h3 id="proxy-modal-title" className="flex items-center gap-2 text-lg font-semibold">
              <IconNetwork className="size-5 text-primary" />
              {modal.id ? "Editar proxy" : "Cadastrar novo proxy"}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Suporta HTTP, HTTPS, SOCKS4/4A e SOCKS5. Usuário e senha são cifrados no servidor e nunca retornam ao navegador.
            </p>

            <div className="mt-4 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Colar string do provedor (opcional)</label>
                <div className="flex gap-2">
                  <input
                    value={quick}
                    onChange={(e) => { setQuick(e.target.value); setQuickErr(null); }}
                    placeholder="socks5://usuario:senha@198.51.100.10:1080 ou host:porta:usuario:senha"
                    className={cn(campo, "font-mono text-xs")}
                  />
                  <Button type="button" variant="outline" size="sm" onClick={aplicarQuick} disabled={!quick.trim()} className="h-9 shrink-0 gap-1.5">
                    <Wand2 className="size-3.5" />
                    Preencher
                  </Button>
                </div>
                {quickErr && <p className="text-xs text-destructive">{quickErr}</p>}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs font-medium sm:col-span-2">
                  Nome do proxy
                  <input value={modal.name} maxLength={80} onChange={(e) => setModal({ ...modal, name: e.target.value })} placeholder="Ex.: EUA Residencial #1" className={campo} />
                </label>
                <label className="space-y-1 text-xs font-medium">
                  País (ISO)
                  <input
                    value={modal.country}
                    maxLength={2}
                    onChange={(e) => setModal({ ...modal, country: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
                    placeholder="US, BR..."
                    className={cn(campo, "font-mono uppercase")}
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <label className="space-y-1 text-xs font-medium">
                  Protocolo
                  <Select
                    value={modal.protocol}
                    onChange={(e) =>
                      setModal({
                        ...modal,
                        protocol: e.target.value as ProxyProtocol,
                        ...(e.target.value === "socks4" ? { password: "", keepPassword: false } : {}),
                      })
                    }
                    className={campo}
                  >
                    {PROXY_PROTOCOLS.map((p) => (
                      <option key={p} value={p}>{PROXY_PROTOCOL_LABELS[p]}</option>
                    ))}
                  </Select>
                </label>
                <label className="space-y-1 text-xs font-medium sm:col-span-2">
                  Host ou IP
                  <input value={modal.host} onChange={(e) => setModal({ ...modal, host: e.target.value })} placeholder="proxy.exemplo.com" className={cn(campo, "font-mono")} />
                </label>
                <label className="space-y-1 text-xs font-medium">
                  Porta
                  <input inputMode="numeric" value={modal.port} onChange={(e) => setModal({ ...modal, port: e.target.value.replace(/\D/g, "").slice(0, 5) })} placeholder="1080" className={cn(campo, "font-mono")} />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs font-medium">
                  Usuário (opcional)
                  <input
                    value={modal.username}
                    onChange={(e) => setModal({ ...modal, username: e.target.value, clearAuth: false })}
                    placeholder={modal.hasAuth && !modal.clearAuth ? "(informe novamente ou limpe)" : ""}
                    autoComplete="off"
                    className={campo}
                  />
                </label>
                <label className="space-y-1 text-xs font-medium">
                  {modal.protocol === "socks4" ? "Senha (não usada em SOCKS4)" : "Senha (opcional)"}
                  <input
                    type="password"
                    value={modal.password}
                    disabled={modal.protocol === "socks4"}
                    onChange={(e) => setModal({ ...modal, password: e.target.value, keepPassword: false, clearAuth: false })}
                    placeholder={modal.keepPassword && !modal.clearAuth ? "•••••••• (mantida)" : ""}
                    autoComplete="new-password"
                    className={cn(campo, "disabled:cursor-not-allowed disabled:opacity-50")}
                  />
                </label>
              </div>

              {modal.hasAuth && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={modal.clearAuth}
                    onChange={(e) => setModal({ ...modal, clearAuth: e.target.checked, ...(e.target.checked ? { username: "", password: "", keepPassword: false } : {}) })}
                  />
                  Remover autenticação deste proxy
                </label>
              )}

              {testForm && (
                <p className={cn("rounded-lg border p-2.5 text-xs", testForm.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-destructive/30 bg-destructive/10 text-destructive")}>
                  {testForm.ok
                    ? `Conectado! IP: ${testForm.ip ?? "desconhecido"}${testForm.country ? ` (${testForm.country})` : ""} • ${testForm.latencyMs}ms${testForm.metaReachable ? " • Graph API alcançável" : ""}`
                    : testForm.error}
                </p>
              )}
              {formErr && <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">{formErr}</p>}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={testingModal || busy || !modal.host.trim() || !modal.port.trim()}
                  onClick={testarModal}
                  className="gap-1.5"
                >
                  {testingModal ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                  {testingModal ? "Testando..." : "Testar proxy"}
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" disabled={busy} onClick={() => setModal(null)}>
                    Cancelar
                  </Button>
                  <Button type="button" disabled={busy || !modal.name.trim() || !modal.host.trim() || !modal.port.trim()} onClick={salvarModal}>
                    {busy ? "Salvando..." : "Salvar proxy"}
                  </Button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => !busy && setModal(null)}
              className="absolute top-4 right-4 cursor-pointer rounded-xs opacity-70 hover:opacity-100"
            >
              <X className="size-4" />
              <span className="sr-only">Fechar</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

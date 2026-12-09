"use client";
import { AlertTriangle, CheckCircle2, Info, Loader2, ShieldAlert, ShieldCheck, Wand2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Select } from "@/components/app/select";
import { Button } from "@/components/ui/button";
import { IconBrowser, IconRouter, IconShieldCheck } from "@/components/icons/tabler-conexoes";
import type { ProxyMode, ProxyProtocol, ProxyRow, ProxySettingsRow } from "@/lib/db-types";
import type { ProxyTestResult } from "@/lib/proxy/dispatcher";
import { PROXY_PROTOCOL_LABELS, PROXY_PROTOCOLS, parseProxyString } from "@/lib/proxy/parse";
import type { ProxySelectionInput } from "@/lib/proxy/types";
import { cn } from "@/lib/utils";
import { testarProxyAvulso } from "./proxy-actions";

export type ProxyOption = Pick<ProxyRow, "id" | "name" | "protocol" | "host" | "port" | "country" | "active" | "last_ip" | "last_latency_ms">;

export type ProxyDraft = {
  mode: ProxyMode;
  proxyId: string; // "" = automático do pool
  blockIpLeak: boolean;
  protocol: ProxyProtocol;
  host: string;
  port: string;
  username: string;
  password: string;
  keepPassword: boolean;
  country: string;
};

export function toProxySelection(d: ProxyDraft): ProxySelectionInput {
  return {
    mode: d.mode,
    proxyId: d.mode === "pool" ? d.proxyId || null : null,
    blockIpLeak: d.blockIpLeak,
    custom:
      d.mode === "custom"
        ? {
            protocol: d.protocol,
            host: d.host.trim(),
            port: Number(d.port) || 0,
            username: d.username.trim() || null,
            password: d.password || null,
            keepPassword: d.keepPassword,
            country: d.country.trim().toUpperCase() || null,
          }
        : null,
  };
}

export function defaultProxyDraft(settings: Pick<ProxySettingsRow, "block_ip_leak">, proxies: ProxyOption[]): ProxyDraft {
  const hasActive = proxies.some((p) => p.active);
  return {
    mode: settings.block_ip_leak ? (hasActive ? "pool" : "custom") : "none",
    proxyId: "",
    blockIpLeak: true,
    protocol: "socks5",
    host: "",
    port: "",
    username: "",
    password: "",
    keepPassword: false,
    country: "",
  };
}

export function erroProxyDraft(d: ProxyDraft, settings: Pick<ProxySettingsRow, "block_ip_leak">, proxies: ProxyOption[]): string | null {
  if (settings.block_ip_leak && d.mode === "none") return "A proteção global anti-vazamento de IP está ativa. Escolha um proxy cadastrado ou personalizado.";
  if (d.mode === "pool" && !d.proxyId && !proxies.some((p) => p.active)) return "Cadastre e ative ao menos um proxy na aba Proxies ou use Proxy personalizado.";
  if (d.mode === "pool" && d.proxyId && !proxies.some((p) => p.id === d.proxyId && p.active)) return "O proxy escolhido não está mais ativo. Escolha outro ou use o automático.";
  if (d.mode === "custom" && (!d.host.trim() || !d.port.trim())) return "Informe host e porta do proxy personalizado.";
  return null;
}

const campo =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

const MODOS: { id: ProxyMode; title: string; text: string; icon: typeof IconShieldCheck }[] = [
  {
    id: "pool",
    title: "Proxy cadastrado",
    text: "Use um dos servidores proxy cadastrados por você ou deixe o pool escolher automaticamente.",
    icon: IconShieldCheck,
  },
  {
    id: "none",
    title: "Sem proxy",
    text: "Conexão direta a partir do servidor da aplicação.",
    icon: IconBrowser,
  },
  {
    id: "custom",
    title: "Proxy personalizado",
    text: "Informe manualmente HTTP, HTTPS, SOCKS4 ou SOCKS5 exclusivo para este perfil.",
    icon: IconRouter,
  },
];

export function ProxySelector({
  label,
  value,
  onChange,
  proxies,
  settings,
  connectionId,
  customHasAuth,
}: {
  label: string;
  value: ProxyDraft;
  onChange: (next: ProxyDraft) => void;
  proxies: ProxyOption[];
  settings: Pick<ProxySettingsRow, "block_ip_leak" | "require_remote_dns">;
  connectionId?: string;
  customHasAuth?: boolean;
}) {
  const [quick, setQuick] = useState("");
  const [quickErr, setQuickErr] = useState<string | null>(null);
  const [testRes, setTestRes] = useState<ProxyTestResult | null>(null);
  const [testing, startTest] = useTransition();

  const activeProxies = proxies.filter((p) => p.active);
  const globalBlock = settings.block_ip_leak;
  const set = (patch: Partial<ProxyDraft>) => {
    setTestRes(null);
    onChange({ ...value, ...patch });
  };

  const aplicarQuick = () => {
    setQuickErr(null);
    const r = parseProxyString(quick);
    if (!r.ok) return setQuickErr(r.error);
    set({
      protocol: r.data.protocol ?? value.protocol,
      host: r.data.host,
      port: String(r.data.port),
      username: r.data.username ?? "",
      password: r.data.password ?? "",
      keepPassword: false,
    });
    setQuick("");
  };

  const testar = () => {
    setTestRes(null);
    startTest(async () => {
      const r = await testarProxyAvulso({
        protocol: value.protocol,
        host: value.host,
        port: value.port,
        username: value.username || null,
        password: value.password || null,
        connectionId: connectionId ?? null,
        keepPassword: value.keepPassword,
      });
      setTestRes(r);
    });
  };

  return (
    <div className="space-y-4">
      {globalBlock && (
        <div role="note" className="flex items-start gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>Proteção anti-vazamento de IP ativa:</strong> chamadas sem proxy estão bloqueadas e não há fallback para o IP do servidor.
          </span>
        </div>
      )}

      <div role="radiogroup" aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {MODOS.map((m) => {
          const on = value.mode === m.id;
          const disabled = m.id === "none" && globalBlock;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              title={disabled ? "Bloqueado pela proteção anti-vazamento de IP" : undefined}
              onClick={() => set({ mode: m.id })}
              className={cn(
                "relative flex flex-col gap-2 rounded-xl border-2 p-4 text-left text-card-foreground transition-all select-none",
                disabled
                  ? "cursor-not-allowed border-muted bg-transparent opacity-45"
                  : on
                    ? m.id === "pool"
                      ? "cursor-pointer border-blue-500 bg-blue-500/10 ring-2 ring-blue-500/30"
                      : m.id === "custom"
                        ? "cursor-pointer border-violet-500 bg-violet-500/10 ring-2 ring-violet-500/30"
                        : "cursor-pointer border-slate-500 bg-slate-500/10 ring-2 ring-slate-400/40"
                    : "cursor-pointer border-muted bg-transparent opacity-80 hover:border-border hover:opacity-100",
              )}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-full",
                    on
                      ? m.id === "pool"
                        ? "bg-blue-500 text-white"
                        : m.id === "custom"
                          ? "bg-violet-500 text-white"
                          : "bg-slate-600 text-white"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  <m.icon className="size-5" />
                </span>
                <span className="text-sm font-semibold">{m.title}</span>
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground">{m.text}</span>
            </button>
          );
        })}
      </div>

      {value.mode === "pool" && (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <div className="space-y-1.5">
            <label htmlFor="proxy-pool-select" className="text-xs font-medium">
              Servidor proxy cadastrado
            </label>
            {activeProxies.length ? (
              <Select
                id="proxy-pool-select"
                value={value.proxyId}
                onChange={(e) => set({ proxyId: e.target.value })}
                className={campo}
              >
                <option value="">Automático (escolher entre {activeProxies.length} ativos)</option>
                {proxies.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.active}>
                    {p.country ? `[${p.country}] ` : ""}
                    {p.name} — {p.protocol.toUpperCase()} ({p.host}:{p.port})
                    {!p.active ? " [Inativo]" : ""}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="size-4 shrink-0" />
                Nenhum proxy ativo cadastrado. Cadastre na aba Proxies ou escolha Proxy personalizado.
              </p>
            )}
          </div>
        </div>
      )}

      {value.mode === "custom" && (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Colar string rápida (opcional)</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={quick}
                onChange={(e) => { setQuick(e.target.value); setQuickErr(null); }}
                placeholder="socks5://usuario:senha@host:1080 ou host:porta:usuario:senha"
                className={cn(campo, "font-mono text-xs")}
              />
              <Button type="button" variant="outline" size="sm" onClick={aplicarQuick} disabled={!quick.trim()} className="h-9 shrink-0 gap-1.5">
                <Wand2 className="size-3.5" />
                Preencher
              </Button>
            </div>
            {quickErr && <p className="text-xs text-destructive">{quickErr}</p>}
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-xs font-medium">
              Tipo / Protocolo
              <Select
                value={value.protocol}
                onChange={(e) => set({ protocol: e.target.value as ProxyProtocol, ...(e.target.value === "socks4" ? { password: "" } : {}) })}
                className={campo}
              >
                {PROXY_PROTOCOLS.map((p) => (
                  <option key={p} value={p}>{PROXY_PROTOCOL_LABELS[p]}</option>
                ))}
              </Select>
            </label>
            <label className="space-y-1 text-xs font-medium sm:col-span-2">
              Host ou IP
              <input value={value.host} onChange={(e) => set({ host: e.target.value })} placeholder="proxy.exemplo.com" className={cn(campo, "font-mono")} />
            </label>
            <label className="space-y-1 text-xs font-medium">
              Porta
              <input inputMode="numeric" value={value.port} onChange={(e) => set({ port: e.target.value.replace(/\D/g, "").slice(0, 5) })} placeholder="1080" className={cn(campo, "font-mono")} />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs font-medium">
              Usuário (opcional)
              <input value={value.username} onChange={(e) => set({ username: e.target.value })} autoComplete="off" className={campo} />
            </label>
            <label className="space-y-1 text-xs font-medium">
              {value.protocol === "socks4" ? "Senha (não usada em SOCKS4)" : "Senha (opcional)"}
              <input
                type="password"
                value={value.password}
                disabled={value.protocol === "socks4"}
                onChange={(e) => set({ password: e.target.value, keepPassword: false })}
                autoComplete="new-password"
                placeholder={customHasAuth && value.keepPassword ? "•••••••• (mantida)" : ""}
                className={cn(campo, "disabled:cursor-not-allowed disabled:opacity-50")}
              />
            </label>
            <label className="space-y-1 text-xs font-medium">
              País (ISO, opcional)
              <input
                value={value.country}
                maxLength={2}
                onChange={(e) => set({ country: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
                placeholder="US, BR, GB..."
                className={cn(campo, "font-mono uppercase")}
              />
            </label>
          </div>

          {value.protocol === "socks4" && settings.block_ip_leak && settings.require_remote_dns && (
            <p className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
              <ShieldAlert className="size-4 shrink-0" />
              Com o DNS remoto estrito e o bloqueio anti-vazamento ativos, prefira SOCKS5, HTTP ou HTTPS.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" disabled={testing || !value.host.trim() || !value.port.trim()} onClick={testar} className="h-8 gap-1.5">
              {testing ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
              {testing ? "Testando..." : "Testar proxy"}
            </Button>
            {testRes && (
              <p className={cn("text-xs", testRes.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
                {testRes.ok
                  ? `Conectado! IP: ${testRes.ip ?? "desconhecido"}${testRes.country ? ` (${testRes.country})` : ""} • ${testRes.latencyMs}ms${testRes.metaReachable ? " • Meta OK" : ""}`
                  : testRes.error}
              </p>
            )}
          </div>
        </div>
      )}

      {value.mode !== "none" && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-card px-4 py-3">
          <input
            type="checkbox"
            checked={globalBlock || value.blockIpLeak}
            disabled={globalBlock}
            onChange={(e) => set({ blockIpLeak: e.target.checked })}
            className="mt-0.5 size-4 accent-primary"
          />
          <span className="space-y-0.5 text-xs">
            <span className="block font-medium text-foreground">Não permitir vazamento de IP neste perfil</span>
            <span className="block text-muted-foreground">
              {globalBlock
                ? "Obrigatório pela política global da organização. Se o proxy falhar, a requisição é bloqueada sem fallback direto."
                : "Se o proxy cair, expirar ou for desativado, bloqueia a chamada em vez de usar o IP do servidor."}
            </span>
          </span>
        </label>
      )}

      <p role="note" className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        <span>O proxy só troca o endereço de internet das chamadas. Ele não impede a Meta de ligar perfis e contas pela BM, forma de pagamento, pixel ou criativos em comum.</span>
      </p>
    </div>
  );
}

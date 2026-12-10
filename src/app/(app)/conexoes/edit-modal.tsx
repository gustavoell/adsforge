"use client";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Power, Star, X } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Modal } from "@/components/app/modal";
import { Select } from "@/components/app/select";
import { Button } from "@/components/ui/button";
import { IconApps, IconDeviceFloppy, IconPlus, IconTrash, IconUser } from "@/components/icons/tabler";
import { IconPencil } from "@/components/icons/tabler-campaigns";
import { IconBrandFacebook, IconNetwork, IconShieldCheck, IconStarFilled, IconUserCog } from "@/components/icons/tabler-connections";
import { IconKey } from "@/components/icons/tabler-dashboard";
import type { ProxySettingsRow } from "@/lib/db-types";
import { cn } from "@/lib/utils";
import {
  addProfileApp,
  toggleAppActive,
  updateToken,
  updateAppToken,
  connectProfile,
  createSystemUserProfile,
  setDefaultApp,
  editProfileApp,
  listAppBMs,
  removeProfileApp,
  renameConnection,
  validateProfileApp,
  validateCredentials,
} from "./actions";
import { inputClass } from "./connect-modal";
import type { ConnectionAppRow, ConnectionRow } from "./connections-view";
import { ProxySelector, toProxySelection, type ProxyDraft, type ProxyOption } from "./proxy";
import { saveConnectionProxy } from "./proxy-actions";

const STEPS = [
  { title: "Perfil", subtitle: "Renomear o perfil" },
  { title: "Proxy", subtitle: "Configuração de proxy" },
  { title: "Apps", subtitle: "Gerenciar Facebook Apps" },
];
const KIND_LABEL = { profile: "Login do Facebook", system_user: "System User", app: "App" } as const;
const labelCls = "flex items-center gap-2 text-sm leading-none font-medium select-none";
const badge = "inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border px-1.5 py-0 text-[10px] font-medium whitespace-nowrap";
const icon = "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md p-0 transition-[color,box-shadow] outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 dark:hover:bg-accent/50";
const tokenArea = "flex field-sizing-content min-h-16 w-full resize-none rounded-md border border-input bg-transparent px-3 py-2 font-mono text-xs break-all shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";

// App ID masked as in the reference (first 4 + •••• + last 4)
export const maskId = (id: string) => (id.length > 8 ? `${id.slice(0, 4)}••••${id.slice(-4)}` : id);

const appWhen = (d: string | null) =>
  d
    ? `${new Date(d).toLocaleDateString("pt-BR")} às ${new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
    : null;

// "Editar Perfil": same dialog as "Adicionar Perfil" (steps on the left, all done and clickable)
export function EditModal({
  c,
  initialStep = 0,
  proxies,
  proxySettings,
  onClose,
  onDone,
  onRefresh,
  onToken,
}: {
  c: ConnectionRow;
  initialStep?: number;
  proxies: ProxyOption[];
  proxySettings: Pick<ProxySettingsRow, "block_ip_leak" | "require_remote_dns">;
  onClose: () => void;
  onDone: () => void;
  onRefresh?: () => void;
  onToken: (c: ConnectionRow, app?: ConnectionAppRow) => void;
}) {
  const router = useRouter();
  const refresh = () => {
    if (onRefresh) onRefresh();
    else router.refresh();
  };

  const [name, setName] = useState(c.name);
  const [step, setStep] = useState(initialStep);
  const [proxyDraft, setProxyDraft] = useState<ProxyDraft>(() => ({
    mode: c.proxyMode,
    proxyId: c.proxyId ?? "",
    blockIpLeak: c.blockIpLeak,
    protocol: c.customProxy?.protocol ?? "socks5",
    host: c.customProxy?.host ?? "",
    port: c.customProxy?.port ?? "",
    username: "",
    password: "",
    keepPassword: Boolean(c.customProxy?.hasAuth),
    country: c.customProxy?.country ?? "",
  }));

  // State for managing multiple apps
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newAppId, setNewAppId] = useState("");
  const [newSecret, setNewSecret] = useState("");
  const [showNewSecret, setShowNewSecret] = useState(false);
  const [newToken, setNewToken] = useState("");
  const [newDefault, setNewDefault] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editAppId, setEditAppId] = useState("");
  const [editSecret, setEditSecret] = useState("");
  const [showEditSecret, setShowEditSecret] = useState(false);
  const [editToken, setEditToken] = useState("");
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const uid = useId();
  useEffect(() => { box.current?.focus(); }, []);
  if (typeof document === "undefined") return null;

  const save = () => start(async () => {
    setError(null);
    const r = await renameConnection({ id: c.id, name });
    if (r.ok) onDone(); else setError(r.error);
  });
  const saveProxy = () => start(async () => {
    setError(null); setNotice(null);
    const r = await saveConnectionProxy({ connectionId: c.id, proxy: toProxySelection(proxyDraft) });
    if (r.ok) onDone(); else setError(r.error);
  });
  const validateLegacy = () => start(async () => {
    setError(null); setNotice(null);
    const r = await validateCredentials({ id: c.id });
    if (r.ok) setNotice("Credenciais válidas."); else setError(r.error);
  });

  const validateApp = (appRowId: string) => start(async () => {
    setError(null); setNotice(null);
    const r = await validateProfileApp({ connectionId: c.id, appRowId });
    if (r.ok) {
      setNotice("Credenciais do app válidas.");
      refresh();
    } else {
      setError(r.error);
      refresh();
    }
  });

  const setAsDefault = (appRowId: string) => start(async () => {
    setError(null); setNotice(null);
    const r = await setDefaultApp({ connectionId: c.id, appRowId });
    if (r.ok) {
      setNotice("App definido como padrão.");
      refresh();
    } else setError(r.error);
  });

  const toggleActive = (appRowId: string, active: boolean) => start(async () => {
    setError(null); setNotice(null);
    const r = await toggleAppActive({ connectionId: c.id, appRowId, active });
    if (r.ok) {
      setNotice(active ? "App ativado para rodízio." : "App desativado.");
      refresh();
    } else setError(r.error);
  });

  const removeApp = (appRowId: string) => start(async () => {
    setError(null); setNotice(null);
    const r = await removeProfileApp({ connectionId: c.id, appRowId });
    if (r.ok) {
      setConfirmRemoveId(null);
      if (editingId === appRowId) setEditingId(null);
      setNotice("App removido do perfil.");
      refresh();
    } else setError(r.error);
  });

  const openEdit = (a: ConnectionAppRow) => {
    setAdding(false);
    setConfirmRemoveId(null);
    setError(null);
    setNotice(null);
    setEditingId(a.id);
    setEditLabel(a.label);
    setEditAppId(a.appId ?? "");
    setEditSecret("");
    setEditToken("");
    setShowEditSecret(false);
  };

  const saveEdit = (a: ConnectionAppRow) => start(async () => {
    setError(null); setNotice(null);
    const r = await editProfileApp({
      connectionId: c.id,
      appRowId: a.id,
      label: editLabel,
      appId: a.appId || editAppId.trim() ? editAppId.trim() || null : undefined,
      appSecret: editSecret.trim() || undefined,
      token: editToken.trim() || undefined,
    });
    if (r.ok) {
      setEditingId(null);
      setEditSecret("");
      setEditToken("");
      setNotice("App atualizado.");
      refresh();
    } else setError(r.error);
  });

  const addNewApp = () => start(async () => {
    setError(null); setNotice(null);
    const r = await addProfileApp({
      connectionId: c.id,
      label: newLabel.trim() || undefined,
      appId: newAppId,
      appSecret: newSecret,
      token: newToken,
      isDefault: newDefault,
    });
    if (r.ok) {
      setAdding(false);
      setNewLabel("");
      setNewAppId("");
      setNewSecret("");
      setNewToken("");
      setNewDefault(false);
      setNotice("Novo app adicionado e validado.");
      refresh();
    } else setError(r.error);
  });

  const go = (i: number) => { setStep(i); setError(null); setNotice(null); };

  const appsList: ConnectionAppRow[] = c.apps.length
    ? c.apps
    : [
        {
          id: "",
          label: `${c.name} - APP 1`,
          appId: c.appId,
          isDefault: true,
          active: true,
          status: c.status,
          lastError: c.lastError,
          lastUsedAt: null,
          createdAt: c.createdAt ?? new Date(0).toISOString(),
        },
      ];
  const activeAppsCount = appsList.filter((a) => a.active).length;
  const addReady = /^\d{5,25}$/.test(newAppId.trim()) && newSecret.trim().length >= 10 && newToken.trim().length >= 10;

  return createPortal(
    <div className="animate-in fade-in-0 fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div
        ref={box} role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} tabIndex={-1}
        onKeyDown={(e) => { if (e.key === "Escape" && !busy) { e.stopPropagation(); onClose(); } }}
        className="animate-in fade-in-0 zoom-in-95 relative flex max-h-[85vh] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-xl border bg-background p-0 shadow-lg outline-none transition-all duration-300 sm:h-[80vh] sm:max-w-5xl sm:p-6"
      >
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="w-full shrink-0 border-b bg-muted/30 p-4 md:w-72 md:overflow-y-auto md:border-r md:border-b-0 md:p-6">
            <div className="mb-6">
              <h2 id={`${uid}-t`} className="flex items-center gap-2 text-lg font-semibold"><IconBrandFacebook className="size-5 text-primary" />Editar Perfil</h2>
              <p className="mt-1 text-xs text-muted-foreground">Clique em qualquer etapa para editar</p>
            </div>
            <nav className="flex flex-col">
              {STEPS.map((s, i) => (
                <div key={s.title} className="relative flex items-center">
                  {i < STEPS.length - 1 && <div aria-hidden className="absolute top-[calc(50%+1.375rem)] bottom-[calc(-50%+1.375rem)] left-[18px] w-0.5 -translate-x-1/2 bg-primary" />}
                  <div className="relative mr-3 shrink-0">
                    <div className="flex size-9 items-center justify-center rounded-full border-2 border-primary bg-primary text-primary-foreground transition-colors"><Check className="size-4" /></div>
                  </div>
                  <button type="button" disabled={busy} onClick={() => go(i)} aria-current={i === step ? "step" : undefined}
                    className={cn("flex min-h-[52px] flex-1 cursor-pointer flex-col justify-center rounded-lg px-3 py-2 text-left transition-all hover:bg-muted", i === step && "border border-primary/30 bg-primary/10")}>
                    <p className={cn("truncate text-sm font-medium", i === step ? "text-primary" : "text-foreground")}>{s.title}</p>
                    <p className="text-xs break-words text-muted-foreground">{s.subtitle}</p>
                  </button>
                </div>
              ))}
            </nav>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="space-y-4 p-6">
                {step === 0 ? (
                  <>
                    <div className="flex flex-col gap-2 text-center sm:text-left">
                      <h3 className="flex items-center gap-2 text-lg leading-none font-semibold"><IconUser className="size-5 text-primary" />Nome do perfil</h3>
                      <p className="text-sm text-muted-foreground">Escolha um nome descritivo para identificar este perfil. Não altera o nome real da conta do Facebook.</p>
                    </div>
                    <div className="max-w-lg space-y-4">
                      <div className="space-y-1.5">
                        <label htmlFor={`${uid}-n`} className={labelCls}>Nome do Perfil</label>
                        <input id={`${uid}-n`} data-autofocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Opcional. Se não informado, será usado o nome do perfil do Facebook." className={inputClass} />
                        <p className="text-xs text-muted-foreground">Um nome descritivo para identificar este perfil</p>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor={`${uid}-fb`} className={cn(labelCls, "text-muted-foreground")}>Nome da conta do Facebook</label>
                        <input id={`${uid}-fb`} disabled value={c.fbName ?? ""} className={cn(inputClass, "disabled:cursor-not-allowed disabled:opacity-50")} />
                        <p className="text-xs text-muted-foreground">Definido pelo Facebook. Não pode ser alterado aqui.</p>
                      </div>
                      <Button onClick={save} disabled={busy || name.trim() === c.name}><IconDeviceFloppy className="mr-1.5 size-4" />{busy ? "Salvando..." : "Salvar nome"}</Button>
                    </div>
                  </>
                ) : step === 1 ? (
                  <>
                    <div className="flex flex-col gap-2 text-center sm:text-left">
                      <h3 className="flex items-center gap-2 text-lg leading-none font-semibold"><IconNetwork className="size-5 text-primary" />Configurar proxy do perfil</h3>
                      <p className="text-sm text-muted-foreground">Escolha um servidor proxy cadastrado, informe um personalizado ou use saída direta.</p>
                    </div>
                    <ProxySelector
                      label="Configurar proxy do perfil"
                      value={proxyDraft}
                      onChange={setProxyDraft}
                      proxies={proxies}
                      settings={proxySettings}
                      connectionId={c.id}
                      customHasAuth={c.customProxy?.hasAuth}
                    />
                  </>
                ) : (
                  <>
                    <div className="flex flex-col gap-2 text-center sm:text-left">
                      <h3 className="flex items-center gap-2 text-lg leading-none font-semibold"><IconApps className="size-5 text-primary" />Facebook Apps</h3>
                      <p className="text-sm text-muted-foreground">Gerencie os apps conectados a este perfil. Com dois ou mais apps ativos, o AdsForge alterna entre eles por menor uso e faz fallback em caso de limite de chamadas.</p>
                    </div>
                    <div className="space-y-3">
                      {appsList.map((a) => {
                        const persisted = Boolean(a.id);
                        const working = a.status === "ok";
                        const isLoginOAuth = c.kind === "profile" && !a.appId;
                        const row = a.appId ? `App ID: ${maskId(a.appId)}` : c.businessId ? `BM ${c.businessId}` : "Token do login do Facebook";
                        const used = appWhen(a.lastUsedAt);
                        const isEditing = editingId === a.id && persisted;
                        const isRemoving = confirmRemoveId === a.id && persisted;

                        return (
                          <div
                            key={a.id || "legacy"}
                            className={cn(
                              "space-y-2 rounded-lg border border-l-4 bg-card p-3 transition-shadow hover:shadow-sm",
                              !a.active ? "border-l-muted-foreground/40 opacity-75" : working ? "border-l-blue-500" : "border-l-warning",
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <span className="text-sm font-medium break-words">{a.label}</span>
                                <span className={cn(badge, "border-border bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400")}>
                                  {a.appId ? "Facebook App" : KIND_LABEL[c.kind]}
                                </span>
                                {a.isDefault && (
                                  <span className={cn(badge, "border-primary/30 bg-primary/10 text-primary")}>
                                    <IconStarFilled className="mr-0.5 size-2.5" />Padrão
                                  </span>
                                )}
                                {!a.active && (
                                  <span className={cn(badge, "border-border bg-muted text-muted-foreground")}>Inativo</span>
                                )}
                                <span className={cn(badge, working ? "border-green-300 bg-green-50 text-green-700 dark:border-green-700 dark:bg-green-950/30 dark:text-green-400" : "border-warning bg-warning text-warning dark:border-warning dark:bg-warning/30 dark:text-warning")}>
                                  {working && <Check className="mr-0.5 size-2.5" />}
                                  {working ? "Funcionando" : a.status === "expired" ? "Expirada" : "Erro"}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  className={icon}
                                  disabled={busy}
                                  onClick={() => (persisted ? validateApp(a.id) : validateLegacy())}
                                  aria-label="Validar credenciais"
                                  title="Validar credenciais"
                                >
                                  <IconShieldCheck className="size-3.5" />
                                </button>
                                {isLoginOAuth ? (
                                  <form action={connectProfile}>
                                    <input type="hidden" name="connectionId" value={c.id} />
                                    <button type="submit" className={icon} aria-label="Atualizar token" title="Atualizar token">
                                      <IconKey className="size-3.5" />
                                    </button>
                                  </form>
                                ) : (
                                  <button
                                    type="button"
                                    className={icon}
                                    disabled={busy}
                                    onClick={() => onToken(c, persisted ? a : undefined)}
                                    aria-label="Rotacionar token"
                                    title="Rotacionar token"
                                  >
                                    <IconKey className="size-3.5" />
                                  </button>
                                )}
                                {persisted && !a.isDefault && (
                                  <button
                                    type="button"
                                    className={icon}
                                    disabled={busy}
                                    onClick={() => setAsDefault(a.id)}
                                    aria-label="Definir como padrão"
                                    title="Definir como padrão"
                                  >
                                    <Star className="size-3.5" />
                                  </button>
                                )}
                                {persisted && (
                                  <button
                                    type="button"
                                    className={cn(icon, a.active ? "text-success" : "text-muted-foreground")}
                                    disabled={busy || (a.active && activeAppsCount <= 1)}
                                    onClick={() => toggleActive(a.id, !a.active)}
                                    aria-label={a.active ? "Desativar app" : "Ativar app"}
                                    title={a.active && activeAppsCount <= 1 ? "Mantenha pelo menos um app ativo" : a.active ? "Desativar app" : "Ativar app"}
                                  >
                                    <Power className="size-3.5" />
                                  </button>
                                )}
                                {persisted && (
                                  <button
                                    type="button"
                                    className={icon}
                                    disabled={busy}
                                    onClick={() => (isEditing ? setEditingId(null) : openEdit(a))}
                                    aria-label="Editar app"
                                    title="Editar app"
                                  >
                                    <IconPencil className="size-3.5" />
                                  </button>
                                )}
                                {persisted && (
                                  <button
                                    type="button"
                                    className={cn(icon, "text-destructive hover:text-destructive")}
                                    disabled={busy || appsList.length <= 1}
                                    onClick={() => setConfirmRemoveId(isRemoving ? null : a.id)}
                                    aria-label="Remover app"
                                    title={appsList.length <= 1 ? "Mantenha pelo menos um app no perfil" : "Remover app"}
                                  >
                                    <IconTrash className="size-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                              <span className="font-mono text-xs text-muted-foreground">{row}</span>
                              {used && <span>Último uso: {used}</span>}
                            </div>

                            {a.lastError && <p className="text-xs text-destructive">{a.lastError}</p>}

                            {isRemoving && (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs">
                                <span className="text-destructive">Remover este app do rodízio do perfil?</span>
                                <div className="flex items-center gap-2">
                                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirmRemoveId(null)}>Cancelar</Button>
                                  <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => removeApp(a.id)}>Confirmar remoção</Button>
                                </div>
                              </div>
                            )}

                            {isEditing && (
                              <div className="space-y-3 rounded-md border bg-muted/20 p-3">
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <div className="space-y-1">
                                    <label htmlFor={`${uid}-el-${a.id}`} className={labelCls}>Apelido do app</label>
                                    <input
                                      id={`${uid}-el-${a.id}`}
                                      value={editLabel}
                                      maxLength={80}
                                      onChange={(e) => setEditLabel(e.target.value)}
                                      disabled={busy}
                                      className={inputClass}
                                    />
                                  </div>
                                  {!isLoginOAuth && (
                                    <div className="space-y-1">
                                      <label htmlFor={`${uid}-ea-${a.id}`} className={labelCls}>App ID</label>
                                      <input
                                        id={`${uid}-ea-${a.id}`}
                                        value={editAppId}
                                        maxLength={25}
                                        onChange={(e) => setEditAppId(e.target.value.replace(/\D/g, ""))}
                                        placeholder="Somente números"
                                        disabled={busy}
                                        className={inputClass}
                                      />
                                    </div>
                                  )}
                                </div>
                                {!isLoginOAuth && (
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1">
                                      <label htmlFor={`${uid}-es-${a.id}`} className={labelCls}>Novo App Secret (opcional)</label>
                                      <div className="relative">
                                        <input
                                          id={`${uid}-es-${a.id}`}
                                          type={showEditSecret ? "text" : "password"}
                                          value={editSecret}
                                          maxLength={200}
                                          onChange={(e) => setEditSecret(e.target.value)}
                                          placeholder="Deixe vazio para manter"
                                          autoComplete="off"
                                          disabled={busy}
                                          className={cn(inputClass, "pr-9")}
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setShowEditSecret((v) => !v)}
                                          aria-label={showEditSecret ? "Ocultar App Secret" : "Mostrar App Secret"}
                                          className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        >
                                          {showEditSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                                        </button>
                                      </div>
                                    </div>
                                    <div className="space-y-1">
                                      <label htmlFor={`${uid}-et-${a.id}`} className={labelCls}>Novo Token (opcional)</label>
                                      <input
                                        id={`${uid}-et-${a.id}`}
                                        value={editToken}
                                        onChange={(e) => setEditToken(e.target.value)}
                                        placeholder="Deixe vazio para manter"
                                        autoComplete="off"
                                        disabled={busy}
                                        className={cn(inputClass, "font-mono text-xs")}
                                      />
                                    </div>
                                  </div>
                                )}
                                <div className="flex justify-end gap-2">
                                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setEditingId(null)}>Cancelar</Button>
                                  <Button type="button" size="sm" disabled={busy || !editLabel.trim()} onClick={() => saveEdit(a)}>
                                    <IconDeviceFloppy className="mr-1 size-3.5" />{busy ? "Salvando..." : "Salvar alterações"}
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {!adding ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            setAdding(true);
                            setEditingId(null);
                            setConfirmRemoveId(null);
                            setError(null);
                            setNotice(null);
                          }}
                          className="h-9 w-full text-xs font-medium"
                        >
                          <IconPlus className="mr-1.5 size-3.5" />Adicionar novo app
                        </Button>
                      ) : (
                        <div className="space-y-3 rounded-lg border border-primary/30 bg-card p-4">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold">Novo Facebook App no perfil</p>
                            <button type="button" disabled={busy} onClick={() => setAdding(false)} aria-label="Cancelar novo app" className="text-muted-foreground hover:text-foreground">
                              <X className="size-4" />
                            </button>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                              <label htmlFor={`${uid}-nl`} className={labelCls}>Apelido (opcional)</label>
                              <input
                                id={`${uid}-nl`}
                                value={newLabel}
                                maxLength={80}
                                onChange={(e) => setNewLabel(e.target.value)}
                                placeholder={`${c.name} - APP ${appsList.length + 1}`}
                                disabled={busy}
                                className={inputClass}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label htmlFor={`${uid}-na`} className={labelCls}>App ID</label>
                              <input
                                id={`${uid}-na`}
                                value={newAppId}
                                maxLength={25}
                                onChange={(e) => setNewAppId(e.target.value.replace(/\D/g, ""))}
                                placeholder="Ex.: 123456789012345"
                                disabled={busy}
                                className={inputClass}
                              />
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <label htmlFor={`${uid}-ns`} className={labelCls}>App Secret</label>
                            <div className="relative">
                              <input
                                id={`${uid}-ns`}
                                type={showNewSecret ? "text" : "password"}
                                value={newSecret}
                                maxLength={200}
                                onChange={(e) => setNewSecret(e.target.value)}
                                placeholder="Segredo do app na Meta"
                                autoComplete="off"
                                disabled={busy}
                                className={cn(inputClass, "pr-9")}
                              />
                              <button
                                type="button"
                                onClick={() => setShowNewSecret((v) => !v)}
                                aria-label={showNewSecret ? "Ocultar App Secret" : "Mostrar App Secret"}
                                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                              >
                                {showNewSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                              </button>
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <label htmlFor={`${uid}-nt`} className={labelCls}>Access Token</label>
                            <textarea
                              id={`${uid}-nt`}
                              rows={3}
                              value={newToken}
                              onChange={(e) => setNewToken(e.target.value)}
                              placeholder="EAAxxx..."
                              autoComplete="off"
                              spellCheck={false}
                              disabled={busy}
                              className={tokenArea}
                            />
                          </div>
                          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none">
                            <input type="checkbox" checked={newDefault} onChange={(e) => setNewDefault(e.target.checked)} disabled={busy} className="size-3.5 accent-primary" />
                            Definir este app como padrão do perfil
                          </label>
                          <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setAdding(false)}>Cancelar</Button>
                            <Button type="button" size="sm" disabled={busy || !addReady} onClick={addNewApp}>
                              <Check className="mr-1 size-3.5" />{busy ? "Validando e salvando..." : "Validar e adicionar"}
                            </Button>
                          </div>
                        </div>
                      )}

                      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>}
                      {c.kind === "app" && <CreateSystemUserPanel id={c.id} />}
                    </div>
                  </>
                )}
                {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
              </div>
            </div>
            <div className={cn("flex shrink-0 border-t bg-background p-4", step === 2 ? "justify-between" : "justify-end")}>
              {step === 2 && <Button variant="outline" disabled={busy} onClick={() => go(1)}><ArrowLeft />Voltar</Button>}
              {step === 0 && <Button onClick={() => go(1)}>Próximo<ArrowRight className="ml-1 size-4" /></Button>}
              {step === 1 && <Button onClick={saveProxy} disabled={busy}><Check />{busy ? "Salvando..." : "Salvar proxy"}</Button>}
              {step === 2 && <Button onClick={onClose} disabled={busy}><Check />Concluir</Button>}
            </div>
          </div>
        </div>
        <button type="button" onClick={onClose} disabled={busy} className="absolute top-4 right-4 cursor-pointer rounded-xs opacity-70 ring-offset-background transition-opacity outline-none hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none">
          <X className="size-4" /><span className="sr-only">Fechar</span>
        </button>
      </div>
    </div>,
    document.body,
  );
}

// "Atualizar Token de Acesso": only the token, validated before being saved, on the selected app (or on the whole connection as fallback)
export function UpdateToken({
  c,
  app,
  onClose,
  onDone,
}: {
  c: ConnectionRow | null;
  app?: ConnectionAppRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [lastKey, setLastKey] = useState<string | null>(null);
  const uid = useId();
  const currentKey = c ? `${c.id}-${app?.id ?? "default"}` : null;
  if (currentKey && currentKey !== lastKey) {
    setLastKey(currentKey);
    setToken("");
    setError(null);
  }
  return (
    <Modal
      open={!!c}
      onClose={onClose}
      title="Atualizar Token de Acesso"
      className="max-w-md"
      bare
      finishLabel={busy ? "Validando..." : "Salvar"}
      busy={busy}
      error={error}
      finishDisabled={token.trim().length < 10}
      onFinish={() =>
        start(async () => {
          setError(null);
          const r = app
            ? await updateAppToken({ connectionId: c!.id, appRowId: app.id, token })
            : await updateToken({ id: c!.id, token });
          if (r.ok) {
            setToken("");
            onDone();
          } else setError(r.error);
        })
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {app
            ? `Cole um novo token de acesso do Facebook para rotacionar as credenciais de "${app.label}". O token será validado antes de ser salvo.`
            : "Cole um novo token de acesso do Facebook para rotacionar as credenciais deste app. O token será validado antes de ser salvo."}
        </p>
        <div className="space-y-2">
          <label htmlFor={`${uid}-tk`} className={labelCls}>Access Token</label>
          <textarea
            id={`${uid}-tk`}
            data-autofocus
            rows={3}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="EAAxxx..."
            autoComplete="off"
            spellCheck={false}
            className="flex field-sizing-content min-h-16 w-full resize-none rounded-md border border-input bg-transparent px-3 py-2 font-mono text-base break-all shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
          />
        </div>
      </div>
    </Modal>
  );
}

// Assisted System User creation (profile with App credential): picks the BM, creates the Admin system user,
// generates its token with this profile's app and registers it as a new profile. The token never comes here.
function CreateSystemUserPanel({ id }: { id: string }) {
  const router = useRouter();
  const uid = useId();
  const [bms, setBms] = useState<{ id: string; name: string }[] | null>(null);
  const [bmId, setBmId] = useState("");
  const [name, setName] = useState("AdsForge");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const load = () => start(async () => {
    setError(null); setNotice(null);
    const r = await listAppBMs({ id });
    if (!r.ok) return setError(r.error);
    if (!r.bms.length) return setError("Nenhuma BM encontrada para este perfil. O dono do token precisa ser administrador de uma BM.");
    setBms(r.bms); setBmId(r.bms[0].id);
  });
  const create = () => start(async () => {
    setError(null); setNotice(null);
    const r = await createSystemUserProfile({ id, bmId, name });
    if (r.ok) setNotice(r.notice); else setError(r.error);
    router.refresh(); // the new profile may have been saved even with a sync notice
  });

  return (
    <div className="space-y-3 rounded-lg border border-l-4 border-l-violet-500 bg-card p-3">
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-sm font-medium"><IconUserCog className="size-4 text-violet-600 dark:text-violet-400" />Criação assistida de System User</p>
        <p className="text-xs text-muted-foreground">Cria um usuário do sistema Administrador na BM escolhida, gera o token dele com o app deste perfil (sem ir ao Business Manager) e o adiciona como um perfil novo. O app precisa estar na BM escolhida e o dono deste token precisa ser administrador dela.</p>
      </div>
      {bms === null ? (
        <Button variant="outline" size="sm" disabled={busy} onClick={load}><IconUserCog className="mr-1 size-3.5" />{busy ? "Buscando BMs..." : "Criar System User"}</Button>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-bm`} className={labelCls}>Business Manager</label>
            <Select id={`${uid}-bm`} aria-label="Business Manager" className={inputClass} value={bmId} onChange={(e) => setBmId(e.target.value)} disabled={busy}>
              {bms.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-su`} className={labelCls}>Nome do usuário do sistema</label>
            <input id={`${uid}-su`} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} disabled={busy} className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <Button size="sm" disabled={busy || !bmId || !name.trim()} onClick={create}><Check />{busy ? "Criando e sincronizando..." : "Criar e conectar"}</Button>
          </div>
        </div>
      )}
      {notice && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p>}
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}

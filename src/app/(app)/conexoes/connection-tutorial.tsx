"use client";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, ChevronRight, Eye, EyeOff, X } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconAlertTriangle, IconCopy, IconExternalLink, IconInfoCircle, IconPlayerPlay, IconSparkles } from "@/components/icons/tabler";
import { IconPlugConnected, IconRocket } from "@/components/icons/tabler-help";
import { IconAdjustmentsHorizontal, IconAppWindow, IconRoute, IconShieldCheck, IconUserCheck, IconUserCog } from "@/components/icons/tabler-connections";
import { copyText } from "@/lib/copy";
import type { ProxySettingsRow } from "@/lib/db-types";
import type { ProxySelectionInput } from "@/lib/proxy/types";
import { cn } from "@/lib/utils";
import { addAppProfile, addSystemUserProfile } from "./actions";
import { inputClass } from "./connect-modal";
import { defaultProxyDraft, proxyDraftError, ProxySelector, toProxySelection, type ProxyDraft, type ProxyOption } from "./proxy";
import { FIRST_BRANCH_STEP, TUTORIAL_REQUIRED_PERMISSIONS, TUTORIAL_STEPS, TUTORIAL_PERMISSIONS, linkParts, validStep, pct, canProceed, type Step, type Branch } from "./tutorial-steps";

const STORAGE_KEY = "conexoes-tutorial"; // progress and App ID (never the token, the secret key or the proxy)
export type SavedState = { ramo: Branch | null; passo: number; marcadas: string[]; bm: string; perfil: string; appId: string };
const EMPTY: SavedState = { ramo: null, passo: 0, marcadas: [], bm: "", perfil: "", appId: "" };

export const toSavedState = (s: SavedState) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, s[k as keyof SavedState]])) as SavedState;

export function submitConnection(s: SavedState, cred: Cred, proxy: ProxySelectionInput) {
  const name = cred.nickname.trim() || (s.ramo === "system_user" ? s.bm : s.perfil).trim() || undefined;
  return s.ramo === "system_user"
    ? addSystemUserProfile({ token: cred.token, name, proxy })
    : addAppProfile({ appId: s.appId, appSecret: cred.appSecret, token: cred.token, name, proxy });
}
const VIDEO = "/tutoriais/visao-geral.webm";

function read(): SavedState {
  try {
    const s: SavedState = { ...EMPTY, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
    return { ...s, passo: validStep(s.ramo, s.passo) };
  } catch { return EMPTY; }
}

// the proxy is not saved in the browser: when resuming the tutorial, the final step shows which one will be used
const chosenProxy = (d: ProxyDraft, proxies: ProxyOption[]) =>
  d.mode === "none" ? "Sem proxy"
    : d.mode === "pool" ? (d.proxyId ? proxies.find((x) => x.id === d.proxyId)?.name : "Proxy cadastrado (automático)")
      : `Proxy personalizado ${d.host.trim()}:${d.port}`;

// reference buttons (shadcn): ghost, blue link and the purple→blue gradient
const ghost = "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-[color,box-shadow] outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 dark:hover:bg-accent/50";
const gradient = "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-gradient-to-r from-purple-500 to-blue-500 px-2.5 text-sm font-medium whitespace-nowrap text-white transition-[color,box-shadow] outline-none hover:from-purple-500/90 hover:to-blue-500/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50";
const green = "inline-flex h-auto min-h-12 max-w-full shrink cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-[#16a34a] bg-[#25d366]/10 px-4 has-[>svg]:px-3 py-2 text-sm font-semibold whitespace-normal text-[#166534] shadow-[inset_0_0_14px_rgba(22,163,74,0.35)] transition-[color,box-shadow] outline-none hover:bg-[#25d366]/15 hover:text-[#166534] focus-visible:ring-2 focus-visible:ring-[#16a34a] focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:border-[#25d366] dark:text-[#25d366] dark:shadow-[inset_0_0_14px_rgba(37,211,102,0.45)] dark:hover:bg-[#25d366]/20 dark:hover:text-[#25d366] dark:focus-visible:ring-[#25d366]";
const labelCls = "flex items-center gap-2 text-sm leading-none font-medium select-none";
const hint = "text-xs text-muted-foreground";

// welcome: the reference's 3 steps, with the same colors and icons
const WELCOME = [
  { title: "Escolher o proxy", text: "É só escolher uma opção.", icon: IconShieldCheck, color: "bg-purple-500", tone: "bg-purple-500/10 text-purple-500" },
  { title: "Escolher a forma de conexão", text: "Veja qual combina com você.", icon: IconAdjustmentsHorizontal, color: "bg-blue-500", tone: "bg-blue-500/10 text-blue-500" },
  { title: "Criar o acesso e conectar", text: "Você cria no Facebook e cola aqui.", icon: IconUserCheck, color: "bg-cyan-500", tone: "bg-cyan-500/10 text-cyan-500" },
];
const METHODS = [
  {
    id: "system_user" as const, title: "System User", badge: "Recomendado", sub: "Conecta pela sua BM.", icon: IconUserCog,
    items: ["É a que menos dá problema no dia a dia.", "Sua BM vira um perfil no AdsForge.", "O AdsForge só vê o que você liberar na BM.", "Sofre menos bloqueios."],
    note: "Escolha se a BM é sua.",
    dot: "bg-purple-500/10 text-purple-500", dotOn: "bg-purple-500 text-white", on: "border-purple-500 ring-2 ring-purple-500/40 bg-purple-50 dark:bg-purple-950/40", bar: "bg-purple-500",
  },
  {
    id: "app" as const, title: "Facebook App", sub: "Conecta pelo seu perfil do Facebook.", icon: IconAppWindow,
    items: ["O AdsForge vê tudo o que o perfil vê.", "Entram todas as BMs e contas de anúncio do perfil.", "Pode ter mais verificações e limites do Facebook.", "Funciona com BM que não é sua."],
    note: "Escolha se você usa BM de outra pessoa.",
    dot: "bg-blue-500/10 text-blue-500", dotOn: "bg-blue-500 text-white", on: "border-blue-500 ring-2 ring-blue-500/40 bg-blue-50 dark:bg-blue-950/40", bar: "bg-blue-500",
  },
];

export function ConnectionTutorial({ open, name, proxies, proxySettings, onClose, onConnected }: {
  open: boolean;
  name: string;
  proxies: ProxyOption[];
  proxySettings: Pick<ProxySettingsRow, "block_ip_leak" | "require_remote_dns">;
  onClose: () => void;
  onConnected: () => void;
}) {
  const [s, setS] = useState<SavedState>(EMPTY);
  const [cred, setCred] = useState<Cred>({ token: "", appSecret: "", nickname: "" });
  const [proxyDraft, setProxyDraft] = useState<ProxyDraft>(() => defaultProxyDraft(proxySettings, proxies));
  const [editProxyDraft, setEditProxyDraft] = useState(false);
  const [prevOpen, setPrevOpen] = useState(false);
  const [panel, setPanel] = useState<null | "video" | "duvida">(null);
  const [showToken, setShowToken] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const uid = useId();

  // resumes where it stopped ("Continuar depois")
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setS(read()); setDone(false); setError(null); setPanel(null);
    const t = setTimeout(() => box.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [open]);
  const save = (n: SavedState) => { setS(n); localStorage.setItem(STORAGE_KEY, JSON.stringify(toSavedState(n))); };

  // the component stays mounted: on reopen, an invalid draft (block enabled or proxy registered later) goes back to the default
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setEditProxyDraft(false);
      if (proxyDraftError(proxyDraft, proxySettings, proxies)) setProxyDraft(defaultProxyDraft(proxySettings, proxies));
    }
  }
  if (!open || typeof document === "undefined") return null;
  const list = s.ramo ? TUTORIAL_STEPS[s.ramo] : [];
  const p = s.passo >= FIRST_BRANCH_STEP ? list[s.passo - FIRST_BRANCH_STEP] : undefined;
  const checked = new Set(s.marcadas);
  const proxyError = proxyDraftError(proxyDraft, proxySettings, proxies);
  const proceed = s.passo === 1 ? !proxyError : s.passo === 2 ? !!s.ramo : canProceed(p, checked);
  const reason = s.passo === 1 ? proxyError : !proceed && p ? "Marque todas as caixas para seguir." : null;
  const close = () => { if (!busy) onClose(); };
  const go = (step: number) => { setError(null); setPanel(null); save({ ...s, passo: step }); };

  const connect = () => start(async () => {
    setError(null);
    if (proxyError) return setError(proxyError);
    const r = await submitConnection(s, cred, toProxySelection(proxyDraft));
    if (!r.ok) return setError(r.error);
    setCred({ token: "", appSecret: "", nickname: "" });
    setProxyDraft(defaultProxyDraft(proxySettings, proxies)); setEditProxyDraft(false);
    save(EMPTY);
    setDone(true);
    onConnected();
  });
  const ready = cred.token.trim().length >= 10 && (s.ramo === "system_user" || (/^\d{5,25}$/.test(s.appId.trim()) && cred.appSecret.trim().length >= 10));
  const origin = window.location.origin;
  const percent = done ? 100 : pct(s.ramo, s.passo);
  const first = name.trim().split(/\s+/)[0];

  return createPortal(
    <div className="animate-in fade-in-0 fixed inset-0 z-50 bg-black/50 duration-200" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div
        ref={box} role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} tabIndex={-1}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}
        className={cn(
          "animate-in fade-in-0 zoom-in-95 fixed top-1/2 left-1/2 z-50 flex max-h-[min(50rem,94vh)] max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-0 overflow-hidden rounded-xl border bg-background p-0 shadow-lg outline-none duration-200 sm:gap-4 sm:p-6 max-sm:top-3 max-sm:max-h-[calc(100dvh-6rem)] max-sm:translate-y-0 [&>*]:min-w-0",
          panel ? "w-[min(78rem,95vw)]" : "w-[min(60rem,95vw)]",
        )}
      >
        <div className="flex flex-col gap-2 border-b px-5 py-2.5 text-left">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="rounded-lg bg-gradient-to-br from-purple-500 to-blue-500 p-2 text-white shadow-md shadow-purple-500/25"><IconRoute className="size-4" /></div>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 id={`${uid}-t`} className="text-base font-semibold sm:text-lg">Conectar seu perfil do Facebook</h2>
                {s.ramo && !done && (
                  <span className={cn("inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", s.ramo === "app" ? "border-blue-500/40 bg-blue-500/10 text-blue-500" : "border-purple-500/40 bg-purple-500/10 text-purple-500")}>
                    {s.ramo === "app" ? "Facebook App" : "System User"}
                  </span>
                )}
              </div>
            </div>
            <button type="button" aria-label="Fechar o tutorial" title="Fechar o tutorial" onClick={close} disabled={busy} className={cn(ghost, "size-8 px-0")}><X className="size-4" /></button>
          </div>
          <div className="flex items-center gap-3">
            <div role="progressbar" aria-label="Progresso do tutorial" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="relative h-2 w-full flex-1 overflow-hidden rounded-full bg-primary/20">
              <div className="h-full w-full flex-1 bg-gradient-to-r from-purple-500 via-blue-500 to-cyan-400 transition-transform" style={{ transform: `translateX(-${100 - percent}%)` }} />
            </div>
            <span role="status" className="shrink-0 text-[11px] font-semibold text-foreground">{percent}% concluído</span>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col overflow-y-auto px-5 py-4">
            {done ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <CheckCircle2 className="size-12 text-success" />
                <h3 className="text-lg font-semibold">Perfil conectado</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">Contas, páginas e pixels já foram lidos. Faltou algo? Confira o que você liberou no Facebook e clique em Sincronizar no cartão do perfil.</p>
              </div>
            ) : s.passo === 0 ? (
              <>
                <div className="flex flex-col gap-5">
                  <div className="flex flex-col items-center gap-3 text-center">
                    <div className="relative">
                      <div className="rounded-full bg-gradient-to-br from-purple-500/25 to-cyan-500/25 p-4 shadow-[0_0_40px_-8px] shadow-purple-500/50"><IconRocket className="size-8 text-purple-500" /></div>
                      <div className="absolute -top-1 -right-1 rounded-full bg-cyan-500 p-1 text-white"><IconSparkles className="size-3" /></div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <h3 className="text-2xl font-bold">Vamos lá{first && <>, <span className="text-purple-500">{first}</span></>}! 👋</h3>
                      <p className="text-sm leading-relaxed text-muted-foreground">Para subir seus anúncios, o AdsForge precisa de acesso ao seu Facebook.<br /><strong className="text-foreground">Vamos fazer isso juntos.</strong></p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="h-px min-w-6 flex-1 bg-gradient-to-r from-transparent to-cyan-500/40" />
                    <span className="text-xs text-cyan-500">✦</span>
                    <p className="text-center text-sm font-semibold">Siga os <span className="font-semibold text-cyan-500">{WELCOME.length} passos</span> abaixo</p>
                    <span className="text-xs text-cyan-500">✦</span>
                    <span className="h-px min-w-6 flex-1 bg-gradient-to-l from-transparent to-cyan-500/40" />
                  </div>
                  <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-5">
                    {WELCOME.map((b, i) => (
                      <li key={b.title} className="relative flex flex-col items-center gap-2.5 rounded-xl border bg-muted/30 p-4 pb-5 text-center">
                        {i > 0 && <ChevronRight aria-hidden className="absolute top-1/2 -left-[1.125rem] hidden size-4 -translate-y-1/2 text-muted-foreground/60 sm:block" />}
                        <span className={cn("absolute -top-3 -left-3 flex size-8 items-center justify-center rounded-full text-sm font-bold text-white ring-4 ring-background", b.color)}>{i + 1}</span>
                        <span className={cn("flex size-12 items-center justify-center rounded-full", b.tone)}><b.icon className="size-6" /></span>
                        <p className="text-sm font-semibold">{b.title}</p>
                        <p className="text-xs leading-relaxed text-muted-foreground">{b.text}</p>
                        <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-1 rounded-b-xl", b.color)} />
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button type="button" aria-expanded={panel === "video"} onClick={() => setPanel(panel === "video" ? null : "video")} className={green}>
                    {panel === "video" ? <><X className="size-4 shrink-0" />Fechar o vídeo</> : <><IconPlayerPlay className="size-4 shrink-0 fill-current" />Ver o vídeo de apresentação</>}
                  </button>
                </div>
              </>
            ) : s.passo === 1 ? (
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <h3 className="text-lg font-semibold">Escolha o proxy</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">Proxy é o endereço de internet usado na conexão com o Facebook.</p>
                </div>
                <div className="flex justify-start">
                  <p className="inline-flex items-start gap-2 rounded-lg border border-blue-500/20 bg-blue-500/5 px-4 py-2.5 text-xs leading-relaxed text-muted-foreground"><IconInfoCircle className="size-4 shrink-0" /><span>Você pode cadastrar proxies na aba Proxies de Perfis Facebook e ativar o bloqueio anti-vazamento de IP.</span></p>
                </div>
                <ProxySelector label="Escolha o proxy" value={proxyDraft} onChange={setProxyDraft} proxies={proxies} settings={proxySettings} />
              </div>
            ) : s.passo === 2 ? (
              <>
                <div className="flex flex-col gap-5">
                  <div className="flex flex-col gap-2">
                    <h3 className="text-lg font-semibold">Escolha como conectar</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">Todas funcionam. Veja a diferença em cada uma.</p>
                  </div>
                  <div role="radiogroup" aria-label="Escolha como conectar" className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
                    {METHODS.map((f) => {
                      const on = s.ramo === f.id;
                      return (
                        <button
                          key={f.id} type="button" role="radio" aria-checked={on}
                          onClick={() => save({ ...s, ramo: f.id, marcadas: on ? s.marcadas : [] })}
                          className={cn("relative flex cursor-pointer flex-col gap-6 rounded-xl border-2 p-4 pb-5 text-center text-card-foreground shadow-sm transition-all outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/50", on ? f.on : "border-muted bg-card hover:border-muted-foreground/30 hover:bg-muted/40")}
                        >
                          <span className="flex flex-col gap-3">
                            <span className="flex flex-col items-center gap-2">
                              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full transition-colors", on ? f.dotOn : f.dot)}><f.icon className="size-5" /></span>
                              <span className="flex min-w-0 flex-col gap-1">
                                <span className="flex flex-wrap items-center justify-center gap-2">
                                  <span className="text-sm font-semibold">{f.title}</span>
                                  {f.badge && <span className="inline-flex items-center rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-purple-700 uppercase dark:text-purple-300">{f.badge}</span>}
                                </span>
                                <span className="text-xs leading-relaxed text-muted-foreground">{f.sub}</span>
                              </span>
                            </span>
                            <span className="flex flex-col gap-1.5">
                              {f.items.map((t) => <span key={t} className="text-xs leading-relaxed text-muted-foreground"><span aria-hidden className="mr-1.5 inline-block size-1.5 rounded-full bg-muted-foreground/50 align-middle" />{t}</span>)}
                            </span>
                            <span className="rounded-md bg-background/70 px-3 py-2 text-xs leading-relaxed font-medium">{f.note}</span>
                          </span>
                          <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-1 rounded-b-xl", f.bar)} />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button type="button" aria-expanded={panel === "duvida"} onClick={() => setPanel(panel === "duvida" ? null : "duvida")} className={green}>
                    {panel === "duvida" ? <><X className="size-4 shrink-0" />Fechar a explicação</> : <><IconPlayerPlay className="size-4 shrink-0 fill-current" />Na dúvida? Veja qual forma escolher</>}
                  </button>
                </div>
              </>
            ) : p && !p.final ? (
              <BranchStep
                p={p} checked={checked} s={s} origin={origin} cred={cred} uid={uid}
                onCheck={(k) => save({ ...s, marcadas: checked.has(k) ? s.marcadas.filter((m) => m !== k) : [...s.marcadas, k] })}
                onField={(k, v) => save({ ...s, [k]: v })}
                onSecret={(v) => setCred({ ...cred, appSecret: v })}
              />
            ) : p ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-lg font-semibold">{p.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{p.text}</p>
                </div>
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${uid}-tok`} className={labelCls}>Token de acesso</label>
                    <div className="relative">
                      <input id={`${uid}-tok`} type={showToken ? "text" : "password"} value={cred.token} onChange={(e) => setCred({ ...cred, token: e.target.value })} placeholder="Cole o token aqui" autoComplete="off" spellCheck={false} className={cn(inputClass, "pr-9 font-mono")} />
                      <button type="button" aria-label={showToken ? "Ocultar o token" : "Mostrar o token"} onClick={() => setShowToken(!showToken)} className="absolute top-1.5 right-2 cursor-pointer text-muted-foreground hover:text-foreground">{showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
                    </div>
                    <p className={hint}>Seu token fica guardado com segurança.</p>
                  </div>
                  {s.ramo === "app" && (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${uid}-id2`} className={labelCls}>ID do aplicativo</label>
                        <input id={`${uid}-id2`} inputMode="numeric" value={s.appId} onChange={(e) => save({ ...s, appId: e.target.value })} className={inputClass} />
                        <p className={hint}>Você já preencheu isso antes.</p>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${uid}-sec2`} className={labelCls}>Chave secreta do aplicativo</label>
                        <input id={`${uid}-sec2`} type="password" autoComplete="new-password" value={cred.appSecret} onChange={(e) => setCred({ ...cred, appSecret: e.target.value })} className={inputClass} />
                        <p className={hint}>Você já preencheu isso antes.</p>
                      </div>
                    </>
                  )}
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${uid}-ap`} className={labelCls}>Apelido do perfil</label>
                    <input id={`${uid}-ap`} value={cred.nickname} maxLength={80} onChange={(e) => setCred({ ...cred, nickname: e.target.value })} placeholder="Exemplo: Loja do Marcos" className={inputClass} />
                    <p className={hint}>É o nome que aparece na sua lista de perfis.</p>
                  </div>
                  {editProxyDraft || proxyError ? (
                    <ProxySelector label="Proxy do perfil" value={proxyDraft} onChange={setProxyDraft} proxies={proxies} settings={proxySettings} />
                  ) : (
                    <p className={cn(hint, "flex flex-wrap items-center gap-1.5")}>
                      Proxy: <span className="font-medium text-foreground">{chosenProxy(proxyDraft, proxies)}</span>
                      <button type="button" disabled={busy} onClick={() => setEditProxyDraft(true)} className="cursor-pointer text-blue-500 underline-offset-4 hover:underline disabled:pointer-events-none">Alterar</button>
                    </p>
                  )}
                  {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
                </div>
              </div>
            ) : null}
          </div>

          {panel && (
            <aside className="flex w-[22rem] shrink-0 flex-col gap-2 overflow-y-auto border-l px-4 py-4 max-md:absolute max-md:inset-0 max-md:z-10 max-md:w-full max-md:border-l-0 max-md:bg-background">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">{panel === "video" ? "Vídeo de apresentação" : "Qual forma de conexão escolher"}</p>
                <button type="button" aria-label="Fechar" onClick={() => setPanel(null)} className={cn(ghost, "size-7 px-0")}><X className="size-4" /></button>
              </div>
              {panel === "video" ? (
                <>
                  <video src={VIDEO} controls autoPlay playsInline className="w-full rounded-lg border bg-black" />
                  <a href={VIDEO} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">Ver em tela maior</a>
                </>
              ) : (
                <ul className="flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground">
                  <li><b className="text-foreground">System User:</b> a BM é sua e você é administrador. É a forma mais estável: o token não vence e o AdsForge só vê o que você liberar.</li>
                  <li><b className="text-foreground">Facebook App:</b> a BM é de outra pessoa e você só tem acesso pelo seu perfil. Entram todas as BMs e contas que o perfil vê.</li>
                </ul>
              )}
            </aside>
          )}
        </div>

        <div className="flex items-end justify-between gap-3 border-t px-5 py-2.5">
          {s.passo > 0 && !done && <button type="button" disabled={busy} onClick={() => go(s.passo - 1)} className={ghost}><ArrowLeft className="size-4" />Voltar</button>}
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-x-2 gap-y-1">
            {done ? (
              <button type="button" onClick={onClose} className={cn(gradient, "gap-2")}><Check className="size-4" />Concluir</button>
            ) : (
              <>
                <button type="button" onClick={close} disabled={busy} className="hidden h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap text-blue-500 underline-offset-4 transition-[color,box-shadow] outline-none hover:text-blue-400 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 sm:inline-flex">Continuar depois</button>
                {p?.final ? (
                  <button type="button" disabled={!ready || busy} onClick={connect} className={cn(gradient, "gap-2")}><IconPlugConnected className="size-4" />{busy ? "Conectando..." : "Conectar perfil"}</button>
                ) : (
                  <span className="inline-flex rounded-md" title={reason ?? undefined}>
                    <button type="button" disabled={!proceed} onClick={() => go(s.passo + 1)} className={cn(gradient, "gap-1.5")}>Próximo<ArrowRight className="size-4" /></button>
                  </span>
                )}
                {reason && <span className="sr-only">{reason}</span>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// text with the "[text](url)" links of the boxes
function WithLinks({ t }: { t: string }) {
  return <>{linkParts(t).map((x, i) => (typeof x === "string" ? x : (
    <a key={i} href={x.href} target="_blank" rel="noopener noreferrer" className="inline-flex cursor-pointer items-center gap-1 font-medium text-cyan-500 underline underline-offset-2 hover:text-cyan-400">{x.label}<IconExternalLink className="size-3.5" /></a>
  )))}</>;
}

function CopyBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-col gap-2 rounded-lg border bg-muted/40 p-2 transition-colors focus-within:border-ring/60 sm:flex-row sm:items-center">
        <textarea readOnly rows={1} value={value} aria-label={label} className="flex field-sizing-content min-h-0 w-full min-w-0 flex-1 resize-none rounded-md border border-input bg-background/70 px-3 py-1.5 font-sans text-sm break-words whitespace-pre-wrap shadow-xs outline-none [overflow-wrap:anywhere] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30" />
        <button type="button" aria-label="Copiar" title="Copiar" onClick={() => void copyText(value)} className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center self-end rounded-md border bg-background shadow-xs transition-[color,box-shadow] hover:bg-accent hover:text-accent-foreground sm:self-auto dark:border-input dark:bg-input/30 dark:hover:bg-input/50"><IconCopy className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
}

function Alert({ kind, children }: { kind: "aviso" | "nota"; children: ReactNode }) {
  const Icon = kind === "aviso" ? IconAlertTriangle : IconInfoCircle;
  return (
    <div role={kind === "aviso" ? "alert" : "note"} className={cn("relative grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border px-4 py-3 text-sm", kind === "aviso" ? "border-warning/20 bg-warning/10 text-warning" : "bg-card text-card-foreground")}>
      <Icon className="size-4 translate-y-0.5" />
      <div className="col-start-2 grid justify-items-start gap-1 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}

type Cred = { token: string; appSecret: string; nickname: string };
function BranchStep({ p, checked, s, origin, cred, uid, onCheck, onField, onSecret }: {
  p: Step; checked: Set<string>; s: SavedState; origin: string; cred: Cred; uid: string;
  onCheck: (k: string) => void; onField: (k: "bm" | "perfil" | "appId", v: string) => void; onSecret: (v: string) => void;
}) {
  const doneItems = p.checks.filter((_, i) => checked.has(`${p.id}:${i}`)).length;
  const perms = p.permissions === "todas" ? TUTORIAL_PERMISSIONS : p.permissions ? TUTORIAL_REQUIRED_PERMISSIONS : [];
  const right = perms.length > 0 || !!p.warning || !!p.note;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h3 className="text-lg font-semibold">{p.title}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{p.text}</p>
      </div>
      <div className={cn("grid grid-cols-1 gap-5", right && "lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]")}>
        <div className="flex min-w-0 flex-col gap-3">
          <p className="inline-flex w-fit items-center rounded-full bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-600 dark:text-cyan-300">{doneItems} de {p.checks.length} feitos</p>
          <ol className="flex flex-col gap-2">
            {p.checks.map((c, i) => {
              const k = `${p.id}:${i}`;
              const on = checked.has(k);
              return (
                <li key={k}>
                  <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border-2 p-3 transition-colors", on ? "border-success/40 bg-success/5" : "border-primary/25 bg-primary/5 hover:border-primary/40")}>
                    <button type="button" role="checkbox" aria-checked={on} onClick={() => onCheck(k)}
                      className={cn("mt-0.5 grid size-5 shrink-0 cursor-pointer place-content-center rounded-[6px] border-2 shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50", on ? "border-primary bg-primary text-primary-foreground" : "border-primary/60 dark:bg-input/30")}>
                      {on && <Check className="size-3.5" />}
                    </button>
                    <span className={cn("text-sm leading-relaxed", on && "text-muted-foreground line-through decoration-muted-foreground/40")}><WithLinks t={c} /></span>
                  </label>
                </li>
              );
            })}
          </ol>
          {p.field && (
            <div className="rounded-lg border bg-muted/20 p-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${uid}-${p.field.k}`} className={labelCls}>{p.field.label}</label>
                <input id={`${uid}-${p.field.k}`} value={s[p.field.k]} maxLength={60} onChange={(e) => onField(p.field!.k, e.target.value)} placeholder={p.field.placeholder} className={inputClass} />
                <p className={hint}>{p.field.hint}</p>
              </div>
            </div>
          )}
          {p.copy && <CopyBox label={p.copy.label} value={s[p.copy.from].trim()} />}
          {p.dataLinks && (
            <>
              <CopyBox label="Política de privacidade" value={`${origin}/privacidade`} />
              <CopyBox label="Exclusão de dados" value={`${origin}/exclusao-de-dados`} />
            </>
          )}
          {p.appKeys && (
            <div className="rounded-lg border bg-muted/20 p-4">
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${uid}-id`} className={labelCls}>ID do aplicativo</label>
                  <input id={`${uid}-id`} inputMode="numeric" value={s.appId} onChange={(e) => onField("appId", e.target.value)} className={inputClass} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${uid}-sec`} className={labelCls}>Chave secreta do aplicativo</label>
                  <input id={`${uid}-sec`} type="password" autoComplete="new-password" value={cred.appSecret} onChange={(e) => onSecret(e.target.value)} className={inputClass} />
                </div>
              </div>
            </div>
          )}
        </div>
        {right && (
          <div className="flex min-w-0 flex-col gap-3">
            {perms.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
                <span className="text-xs font-medium text-muted-foreground">Marque estas {perms.length} permissões</span>
                <ul className="grid grid-cols-1 gap-1" aria-label="Permissões">
                  {perms.map((x) => (
                    <li key={x} className="flex items-center gap-2">
                      <span aria-hidden className={cn("inline-block size-1.5 shrink-0 rounded-full", TUTORIAL_REQUIRED_PERMISSIONS.includes(x) ? "bg-success" : "bg-muted-foreground/40")} />
                      <code className="text-[11px] font-semibold break-all">{x}</code>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {perms.length > TUTORIAL_REQUIRED_PERMISSIONS.length ? `Marque todas as ${perms.length}. As ${TUTORIAL_REQUIRED_PERMISSIONS.length} verdes são obrigatórias. As outras evitam erro depois.` : `Marque todas as ${perms.length}. Se faltar uma, não conecta.`}
                </p>
              </div>
            )}
            {p.note && <Alert kind="nota">{p.note}</Alert>}
            {p.warning && <Alert kind="aviso">{p.warning}</Alert>}
          </div>
        )}
      </div>
    </div>
  );
}

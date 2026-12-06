"use client";
import { ArrowLeft, ArrowRight, Boxes, Check, ExternalLink, Eye, EyeOff, KeyRound, Link2, LogIn, Plug, UserCog, X } from "lucide-react";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { IconInfoCircle, IconPlayerPlay } from "@/components/icons/tabler";
import { IconNetwork } from "@/components/icons/tabler-conexoes";
import type { ProxySettingsRow } from "@/lib/db-types";
import { cn } from "@/lib/utils";
import { adicionarApp, adicionarUsuarioSistema, iniciarConexaoPerfil, type Resultado } from "./actions";
import { defaultProxyDraft, ProxySelector, toProxySelection, type ProxyDraft, type ProxyOption } from "./proxy";

type Tipo = "profile" | "system_user" | "app";
export type Preset = { kind?: Tipo };

// cores dos 3 cartões do passo 1, pela posição (medidas nos cartões de proxy da referência)
const TEMAS = [
  { on: "border-blue-500 ring-blue-500/40 bg-blue-100/70 dark:border-blue-500 dark:bg-blue-950/50", off: "hover:border-blue-300 hover:bg-blue-50/40 dark:hover:bg-blue-950/20", bola: "bg-blue-500 dark:bg-blue-600", titulo: "text-blue-900 dark:text-blue-200", texto: "text-blue-700/80 dark:text-blue-300/70" },
  { on: "border-slate-500 ring-slate-400/50 bg-slate-100 dark:border-slate-400 dark:bg-slate-800/60", off: "hover:border-slate-300 hover:bg-slate-50/40 dark:hover:bg-slate-900/20", bola: "bg-slate-600 dark:bg-slate-500", titulo: "text-slate-900 dark:text-slate-100", texto: "text-slate-700 dark:text-slate-300" },
  { on: "border-violet-500 ring-violet-500/40 bg-violet-100/70 dark:border-violet-500 dark:bg-violet-950/50", off: "hover:border-violet-300/50 hover:bg-violet-50/30 dark:hover:bg-violet-950/15", bola: "bg-violet-500 dark:bg-violet-600", titulo: "text-violet-900 dark:text-violet-200", texto: "text-violet-700/80 dark:text-violet-300/70" },
];
// passo 2: forma de conexão (o passo 1 é o de proxy da referência, só visual)
const FORMAS: { id: Tipo; title: string; badge?: string; text: string; icon: typeof LogIn }[] = [
  { id: "profile", title: "Login do Facebook", text: "Para quem gerencia anúncios pelo próprio perfil. Você entra no Facebook, libera os acessos e o AdsForge sincroniza contas e páginas.", icon: LogIn },
  { id: "system_user", title: "Usuário do sistema", badge: "Recomendado", text: "Para quem tem a própria BM. Só precisa do token: a BM vem junto com ele.", icon: UserCog },
  { id: "app", title: "App do Facebook", badge: "Avançado", text: "Para quem tem um app próprio na Meta: App ID, App Secret e token.", icon: Boxes },
];
// cartões do passo Credenciais, com as cores da referência (System User roxo, Facebook App azul)
const CREDS = [
  { id: "system_user", title: "System User", sub: "Apenas o Token", text: "Ideal para estruturas centralizadas em um BM ou perfis com problemas na publicação de anúncios", icon: UserCog,
    on: "border-purple-500 ring-purple-500/30 bg-purple-50 dark:bg-purple-950/30", off: "hover:border-purple-400/50 hover:bg-purple-50/50 dark:hover:bg-purple-950/10", bola: "bg-purple-100 dark:bg-purple-900/50", icone: "text-purple-600 dark:text-purple-400", titulo: "text-purple-800 dark:text-purple-300", subOn: "text-purple-600/70 dark:text-purple-400/60" },
  { id: "app", title: "Facebook App", sub: "App ID + App Secret + Token", text: "Para usuários que concentram todos os ativos no Perfil de Facebook, como BMs, Contas de Anúncios e Páginas.", icon: Boxes,
    on: "border-blue-500 ring-blue-500/30 bg-blue-50 dark:bg-blue-950/30", off: "hover:border-blue-400/50 hover:bg-blue-50/50 dark:hover:bg-blue-950/10", bola: "bg-blue-100 dark:bg-blue-900/50", icone: "text-blue-600 dark:text-blue-400", titulo: "text-blue-800 dark:text-blue-300", subOn: "text-blue-600/70 dark:text-blue-400/60" },
] as const;
const STEPS = [
  { title: "Proxy", subtitle: "Configuração de proxy", icon: IconNetwork },
  { title: "Conexão", subtitle: "Forma de conectar", icon: Link2 },
  { title: "Credenciais", subtitle: "App ID, Secret e Token", icon: KeyRound },
];
// campos no padrão da referência (shadcn: h-9, rounded-md, bg-input/30)
export const campo = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const areaToken = "flex field-sizing-content min-h-[80px] min-w-0 w-full resize-none rounded-md border border-input bg-transparent px-3 py-2 pr-20 font-mono text-xs break-all shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm dark:bg-input/30";
const rotulo = "flex items-center gap-2 text-sm leading-none font-medium";
const ajuda = "flex flex-wrap items-center gap-1 text-sm text-muted-foreground";
const separador = <div role="none" className="h-px w-full shrink-0 bg-border" />;

// roteiro "Quero criar um System User" (os 4 passos da referência; as permissões são as que o AdsForge exige do token)
const CRIAR_SU = [
  "Abra o Business Manager do Facebook nas configurações de System Users.",
  "Clique em \"Adicionar\" e crie um System User com a função de Administrador.",
  "Atribua ao System User os ativos (contas de anúncio, páginas, pixels e catálogos) que serão gerenciados.",
  "Gere um token de acesso para o System User (com ads_management, ads_read, business_management, catalog_management, pages_read_engagement e pages_show_list) e cole no campo de token desta tela.",
];
const VAZIO = { token: "", appId: "", appSecret: "" };

export function ConectarModal({
  preset,
  proxies,
  proxySettings,
  onClose,
  onDone,
  onTutorial,
}: {
  preset: Preset | null;
  proxies: ProxyOption[];
  proxySettings: Pick<ProxySettingsRow, "block_ip_leak" | "require_remote_dns">;
  onClose: () => void;
  onDone: () => void;
  onTutorial: () => void;
}) {
  const [step, setStep] = useState(0);
  const [tipo, setTipo] = useState<Tipo>("profile");
  const [suModo, setSuModo] = useState<"token" | "criar">("token");
  const [f, setF] = useState(VAZIO);
  const [proxyDraft, setProxyDraft] = useState<ProxyDraft>(() => defaultProxyDraft(proxySettings, proxies));
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const [seen, setSeen] = useState<Preset | null>(null);

  // como na referência, fechar e reabrir mantém o passo e o que foi escolhido; "Reconectar" já cai nas credenciais
  if (preset && preset !== seen) {
    setSeen(preset);
    if (preset.kind) {
      setTipo(preset.kind);
      setStep(2);
      setSuModo("token");
      setF(VAZIO);
    } else if (proxySettings.block_ip_leak && proxyDraft.mode === "none") {
      setProxyDraft(defaultProxyDraft(proxySettings, proxies));
    }
    setError(null);
  }
  if (!preset && seen) setSeen(null);

  const open = preset !== null;
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, busy, onClose]);
  if (!open) return null;

  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const tok = f.token.trim().length >= 10;
  const pronto = tipo === "profile" || (tipo === "system_user" ? suModo === "token" && tok : /^\d{5,25}$/.test(f.appId.trim()) && f.appSecret.trim().length >= 10 && tok);

  const enviar = () => start(async () => {
    setError(null);
    const proxy = toProxySelection(proxyDraft);
    const r: Resultado = tipo === "profile"
      ? await iniciarConexaoPerfil(proxy)
      : tipo === "system_user"
        ? await adicionarUsuarioSistema({ token: f.token, proxy })
        : await adicionarApp({ appId: f.appId, appSecret: f.appSecret, token: f.token, proxy });
    if (!r.ok) return setError(r.error);
    // perfil cadastrado: a próxima abertura recomeça do zero
    setStep(0); setTipo("profile"); setSuModo("token"); setF(VAZIO); setProxyDraft(defaultProxyDraft(proxySettings, proxies));
    onDone();
  });

  const linkToken = <p className={ajuda}>Cole o token do Facebook, que pode ser gerado em <Ajuda href="https://developers.facebook.com/tools/explorer">developers.facebook.com/tools/explorer</Ajuda></p>;

  return (
    <div className="animate-in fade-in-0 fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="conectar-titulo" className="animate-in fade-in-0 zoom-in-95 relative flex max-h-[85vh] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-xl border bg-background p-0 shadow-lg transition-all duration-300 sm:h-[80vh] sm:max-w-5xl sm:p-6">
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* coluna das etapas */}
          <div className="w-full shrink-0 border-b bg-muted/30 p-4 md:w-72 md:overflow-y-auto md:border-r md:border-b-0 md:p-6">
            <div className="mb-6">
              <h2 id="conectar-titulo" className="flex items-center gap-2 text-lg font-semibold"><Facebook className="size-5 text-primary" />Adicionar Perfil</h2>
              <p className="mt-1 text-xs text-muted-foreground">Configure seu perfil do Facebook</p>
            </div>
            <nav className="flex flex-col">
              {STEPS.map((s, i) => {
                const done = i < step;
                const active = i === step;
                return (
                  <div key={s.title} className="relative flex items-center">
                    {i < STEPS.length - 1 && <div aria-hidden className={cn("absolute top-[calc(50%+1.375rem)] bottom-[calc(-50%+1.375rem)] left-[18px] w-0.5 -translate-x-1/2", done ? "bg-primary" : "bg-border")} />}
                    <div className="relative mr-3 shrink-0">
                      <div className={cn("flex size-9 items-center justify-center rounded-full border-2 transition-colors", done ? "border-primary bg-primary text-primary-foreground" : active ? "border-primary bg-primary/10 text-primary" : "border-muted-foreground/30 bg-background text-muted-foreground/50")}>
                        {done ? <Check className="size-4" /> : <s.icon className="size-4" />}
                      </div>
                    </div>
                    {/* como na referência, só dá para voltar a uma etapa já feita */}
                    <button type="button" disabled={busy || i > step} onClick={() => { if (done) { setStep(i); setError(null); } }} aria-current={active ? "step" : undefined}
                      className={cn("flex min-h-[52px] flex-1 flex-col justify-center rounded-lg px-3 py-2 text-left transition-all", active ? "border border-primary/30 bg-primary/10" : done ? "cursor-pointer hover:bg-muted" : "cursor-not-allowed opacity-50")}>
                      <p className={cn("truncate text-sm font-medium", active ? "text-primary" : done ? "text-foreground" : "text-muted-foreground")}>{s.title}</p>
                      <p className="text-xs break-words text-muted-foreground">{s.subtitle}</p>
                    </button>
                  </div>
                );
              })}
            </nav>
          </div>

          {/* conteúdo */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 overflow-y-auto">
              {step === 0 ? (
                <div className="space-y-4 p-6">
                  <Cabecalho icon={IconNetwork} title="Configurar proxy do perfil" text="Escolha um servidor proxy cadastrado, informe um proxy próprio ou siga sem proxy." />
                  <ProxySelector
                    label="Configurar proxy do perfil"
                    value={proxyDraft}
                    onChange={setProxyDraft}
                    proxies={proxies}
                    settings={proxySettings}
                  />
                </div>
              ) : step === 1 ? (
                <div className="space-y-4 p-6">
                  <Cabecalho icon={Plug} title="Forma de conexão" text="Escolha como o AdsForge vai acessar suas contas de anúncio e páginas." />
                  <div role="radiogroup" aria-label="Forma de conexão" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {FORMAS.map((t, i) => {
                      const on = tipo === t.id;
                      const c = TEMAS[i];
                      return (
                        <button
                          key={t.id} type="button" role="radio" aria-checked={on} onClick={() => setTipo(t.id)}
                          className={cn("relative flex cursor-pointer flex-col gap-6 rounded-xl border-2 p-4 text-left text-card-foreground transition-all select-none", on ? cn("opacity-100 shadow-md ring-2", c.on) : cn("border-muted bg-transparent opacity-70 shadow-sm hover:opacity-100", c.off))}
                        >
                          <span className="flex flex-col gap-2">
                            <span className="flex min-w-0 items-center gap-3">
                              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full transition-colors", on ? c.bola : "bg-muted")}><t.icon className={cn("size-5", on ? "text-white" : "text-muted-foreground")} /></span>
                              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                                <span className={cn("text-sm", on ? cn("font-semibold", c.titulo) : "font-medium text-muted-foreground")}>{t.title}</span>
                                {t.badge && <span className="inline-flex items-center rounded border border-muted-foreground/15 bg-muted px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-muted-foreground/70 uppercase">{t.badge}</span>}
                              </span>
                            </span>
                            <span className={cn("text-xs leading-relaxed", on ? c.texto : "text-muted-foreground/70")}>{t.text}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : tipo === "profile" ? (
                <div className="space-y-4 p-6">
                  <Cabecalho icon={Facebook} title="Conectar com o Facebook" text="Você vai para o Facebook, entra na sua conta e libera os acessos pedidos." />
                  <ul className="space-y-3 rounded-xl border bg-card p-5 text-sm text-muted-foreground">
                    <li className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" /> Marque todas as contas de anúncio, páginas e BMs que a equipe vai usar.</li>
                    <li className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" /> Ao voltar, o AdsForge sincroniza contas, páginas, pixels e catálogos sozinho.</li>
                    <li className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" /> O acesso fica guardado cifrado e nunca aparece no navegador.</li>
                  </ul>
                </div>
              ) : (
                <div className="p-6">
                  <Cabecalho icon={Facebook} title="Adicionar Perfil Manualmente" text="Conecte um perfil do Facebook usando suas credenciais do App e um token de acesso." />
                  <div className="mt-3 flex items-center justify-end">
                    <button type="button" onClick={onTutorial} className="inline-flex h-auto shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-violet-600 bg-violet-500 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition-all animate-[glow-pulse_2.5s_ease-in-out_infinite] outline-none hover:bg-violet-600 hover:shadow focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      <IconPlayerPlay className="size-3.5" />Ver Tutorial Passo a Passo<span className="inline-flex shrink-0 items-center justify-center rounded-full bg-white/30 px-1.5 py-0 text-[10px] font-medium text-white">{tipo === "system_user" ? 13 : 8} min</span>
                    </button>
                  </div>
                  <div role="none" className="my-4 h-px w-full shrink-0 bg-border" />
                  <div role="radiogroup" aria-label="Tipo de credencial" className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {CREDS.map((c) => {
                      const on = tipo === c.id;
                      return (
                        <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => setTipo(c.id)}
                          className={cn("relative flex cursor-pointer flex-col gap-6 rounded-xl border-2 p-4 text-left text-card-foreground shadow-sm transition-all select-none", on ? cn("ring-2", c.on) : cn("border-muted bg-card", c.off))}>
                          <span className="flex flex-col gap-2">
                            <span className="flex min-w-0 items-center gap-3">
                              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", on ? c.bola : "bg-muted")}><c.icon className={cn("size-5", on ? c.icone : "text-muted-foreground")} /></span>
                              <span className={cn("text-sm font-medium", on && c.titulo)}>{c.title}</span>
                            </span>
                            <span className={cn("text-xs", on ? c.subOn : "text-muted-foreground")}>{c.sub}</span>
                            <span className="text-[10px] leading-relaxed text-muted-foreground/60 italic">{c.text}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {tipo === "system_user" ? (
                    <div className="space-y-4">
                      <div role="radiogroup" aria-label="Modo de configuração do System User" className="grid gap-2 sm:grid-cols-2">
                        {([["token", "Já tenho um token"], ["criar", "Quero criar um System User"]] as const).map(([id, label]) => (
                          <label key={id} className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm leading-none font-normal transition-colors has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50", suModo === id ? "border-primary bg-primary/5" : "hover:bg-muted/40")}>
                            <input type="radio" name="su-modo" checked={suModo === id} onChange={() => setSuModo(id)} className="sr-only" />
                            <span aria-hidden className="relative mt-0.5 flex aspect-square size-4 shrink-0 items-center justify-center rounded-full border border-input shadow-xs dark:bg-input/30">{suModo === id && <span className="size-2 rounded-full bg-primary" />}</span>
                            <span className="text-sm font-medium">{label}</span>
                          </label>
                        ))}
                      </div>
                      {suModo === "token" ? (
                        <div className="space-y-4">
                          {separador}
                          <div className="grid gap-2">
                            <label className="grid gap-2"><span className={rotulo}><KeyRound className="size-4" />Token do System User</span><Secret value={f.token} onChange={set("token")} multiline padrao /></label>
                            {linkToken}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div role="note" className="relative grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border bg-card px-4 py-3 text-sm text-card-foreground">
                            <IconInfoCircle className="size-4 translate-y-0.5" />
                            <div className="col-start-2 flex min-h-4 items-center font-medium tracking-tight">Criação assistida de System User</div>
                            <div className="col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground"><p className="break-words">Se você já tem um perfil com Facebook App (App ID e App Secret), o AdsForge cria o System User por você: abra Editar perfil › Apps nesse perfil. Sem ele, siga o roteiro abaixo para criar o System User manualmente no Facebook.</p></div>
                          </div>
                          <div className="space-y-3 rounded-lg border p-4">
                            <p className="text-sm font-semibold">Como criar o System User no Facebook</p>
                            <ol className="space-y-2">
                              {CRIAR_SU.map((t, i) => (
                                <li key={t} className="flex items-start gap-2.5">
                                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-background p-0 text-xs font-semibold text-foreground">{i + 1}</span>
                                  <span className="pt-0.5 text-sm break-words text-muted-foreground">{t}</span>
                                </li>
                              ))}
                            </ol>
                            {separador}
                            <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-primary px-2.5 text-sm font-medium whitespace-nowrap text-primary-foreground transition-[color,box-shadow] hover:bg-primary/90">
                              <ExternalLink className="mr-1.5 size-3.5" />Abrir Business Manager<ArrowRight className="ml-1.5 size-3.5" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="grid gap-2"><span className={rotulo}>App ID</span><input autoFocus inputMode="numeric" autoComplete="new-password" value={f.appId} onChange={(e) => set("appId")(e.target.value)} className={campo} placeholder="Digite aqui" /></label>
                        <label className="grid gap-2"><span className={rotulo}>App Secret</span><Secret value={f.appSecret} onChange={set("appSecret")} padrao /></label>
                      </div>
                      <p className={ajuda}>Após criar o app, você encontra esses dados em <Ajuda href="https://developers.facebook.com/apps">developers.facebook.com/apps</Ajuda></p>
                      {separador}
                      <div className="grid gap-2">
                        <label className="grid gap-2"><span className={rotulo}><KeyRound className="size-4" />Token de Acesso</span><Secret value={f.token} onChange={set("token")} multiline padrao /></label>
                        {linkToken}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {error && <p role="alert" className="mx-6 mb-6 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
            </div>

            <div className="flex shrink-0 justify-between border-t bg-background p-4">
              {/* como na referência, o Voltar fica ativo no passo 0 e não faz nada; fechar é o X do canto */}
              <Button type="button" variant="outline" disabled={busy} onClick={() => { if (step) { setStep(step - 1); setError(null); } }} className="gap-2 px-3">
                <ArrowLeft className="mr-1 size-4" />Voltar
              </Button>
              {step < STEPS.length - 1 ? (
                <Button
                  type="button"
                  onClick={() => {
                    if (step === 0) {
                      if (proxySettings.block_ip_leak && proxyDraft.mode === "none") {
                        return setError("A proteção global anti-vazamento de IP está ativa. Escolha um proxy cadastrado ou personalizado.");
                      }
                      if (proxyDraft.mode === "pool" && !proxyDraft.proxyId && !proxies.some((p) => p.active)) {
                        return setError("Cadastre e ative ao menos um proxy na aba Proxies ou use Proxy personalizado.");
                      }
                      if (proxyDraft.mode === "custom" && (!proxyDraft.host.trim() || !proxyDraft.port.trim())) {
                        return setError("Informe host e porta do proxy personalizado.");
                      }
                    }
                    setError(null);
                    setStep(step + 1);
                  }}
                  className="gap-2 px-3"
                >
                  Próximo<ArrowRight className="ml-1 size-4" />
                </Button>
              ) : (
                <Button type="button" disabled={!pronto || busy} onClick={enviar} className="min-w-[140px] gap-2 px-3 transition-all">
                  <Facebook className="size-4" />
                  {busy ? "Aguarde..." : tipo === "profile" ? "Continuar com o Facebook" : "Validar Credenciais e Sincronizar Perfil"}
                </Button>
              )}
            </div>
          </div>
        </div>
        <button type="button" onClick={onClose} disabled={busy} className="absolute top-4 right-4 cursor-pointer rounded-xs opacity-70 ring-offset-background transition-opacity outline-none hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none">
          <X className="size-4" /><span className="sr-only">Fechar</span>
        </button>
      </div>
    </div>
  );
}

// logo "f" (a lucide não traz ícones de marca)
function Facebook({ className }: { className?: string }) {
  return <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}><path d="M14 8.5V6.8c0-.8.2-1.3 1.4-1.3H17V2.2C16.7 2.1 15.6 2 14.4 2 11.9 2 10.2 3.5 10.2 6.3v2.2H7.5v3.7h2.7V22H14v-9.8h2.7l.4-3.7H14z" /></svg>;
}

const Cabecalho = ({ icon: Icon, title, text }: { icon: React.ComponentType<{ className?: string }>; title: string; text: string }) => (
  <div className="flex flex-col gap-2 text-center sm:text-left">
    <h3 className="flex items-center gap-2 text-lg leading-none font-semibold"><Icon className="size-5 text-primary" />{title}</h3>
    <p className="text-sm text-muted-foreground">{text}</p>
  </div>
);
const Ajuda = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex cursor-pointer items-center font-medium text-primary underline underline-offset-2 hover:no-underline">{children}</a>
);

const input = "h-10 w-full rounded-[8px] border border-input bg-secondary px-3 text-[14px] outline-none transition-colors placeholder:text-subtle-foreground hover:border-primary/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

// campo sigiloso com olho para mostrar/ocultar (o textarea esconde com -webkit-text-security);
// `padrao`: campos da janela Adicionar Perfil, no tamanho da referência (as outras janelas mantêm o seu)
export function Secret({ value, onChange, multiline, padrao }: { value: string; onChange: (v: string) => void; multiline?: boolean; padrao?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      {multiline ? (
        <textarea
          rows={3} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} placeholder="EAATaUur3HrUBO... (cole seu token aqui)"
          style={show ? undefined : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)}
          className={padrao ? areaToken : cn(input, "h-auto resize-none py-2.5 pr-10 font-mono break-all")}
        />
      ) : (
        <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" spellCheck={false} placeholder="Digite aqui" className={padrao ? campo : cn(input, "pr-10")} />
      )}
      <button type="button" aria-label={show ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShow(!show)}
        className={padrao ? cn("absolute inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-accent dark:hover:bg-accent/50", multiline ? "top-2 right-2" : "top-1/2 right-1 -translate-y-1/2") : "absolute right-3 top-3 text-muted-foreground transition-colors hover:text-foreground"}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </span>
  );
}

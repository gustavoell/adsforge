"use client";
import { ArrowLeft, ArrowRight, Boxes, Check, CheckCircle2, CircleHelp, Copy, ExternalLink, GraduationCap, KeyRound, PlayCircle, TriangleAlert, UserCog, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { copyText } from "@/lib/copy";
import { cn } from "@/lib/utils";
import { adicionarApp, adicionarUsuarioSistema } from "./actions";
import { Secret } from "./conectar-modal";
import { PASSOS, PERMISSOES, pct, podeSeguir, type Ramo } from "./tutorial-passos";

const OBRIGATORIAS = new Set(PERMISSOES.slice(0, 6));
const CHAVE = "conexoes-tutorial"; // progresso (nunca o token nem o segredo)
type Salvo = { ramo: Ramo | null; passo: number; marcadas: string[]; bm: string; perfil: string };
const VAZIO: Salvo = { ramo: null, passo: 0, marcadas: [], bm: "", perfil: "" };
const input = "h-10 w-full rounded-[8px] border border-input bg-secondary px-3 text-[14px] outline-none transition-colors placeholder:text-subtle-foreground hover:border-primary/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";
const btn = "inline-flex h-9 items-center gap-2 rounded-[8px] px-3.5 text-[14px] font-medium transition disabled:pointer-events-none disabled:opacity-50";

function ler(): Salvo {
  try { return { ...VAZIO, ...JSON.parse(localStorage.getItem(CHAVE) ?? "{}") }; } catch { return VAZIO; }
}

const FORMAS = [
  {
    id: "system_user" as const, title: "System User", badge: "Recomendado", icon: UserCog, cor: "bg-purple-500", tom: "bg-purple-500/15 text-purple-400",
    itens: ["Token que não vence", "Só o que você liberar na BM", "Contas, páginas e pixels juntos", "Pede só o token"],
    text: "Escolha se a BM é sua e você é administrador.",
  },
  {
    id: "app" as const, title: "Facebook App", icon: Boxes, cor: "bg-blue-500", tom: "bg-blue-500/15 text-blue-400",
    itens: ["App criado no seu perfil", "Serve para BM de terceiros", "Pede App ID, chave secreta e token", "Token de longa duração"],
    text: "Escolha se você só acessa a BM pelo seu perfil.",
  },
];
// boas-vindas: os 3 passos, cada um numa cor (roxo, azul, ciano) como na referência
const BOAS_VINDAS = [
  { title: "Preparar a Meta", text: "Conta de desenvolvedor e app", icon: Boxes, cor: "bg-purple-500", tom: "bg-purple-500/15 text-purple-400" },
  { title: "Liberar e gerar o token", text: "Contas, páginas e pixels", icon: KeyRound, cor: "bg-blue-500", tom: "bg-blue-500/15 text-blue-400" },
  { title: "Conectar aqui", text: "Cole o token e pronto", icon: CheckCircle2, cor: "bg-cyan-500", tom: "bg-cyan-500/15 text-cyan-400" },
];

export function TutorialConexao({ open, nome, onClose, onConectado }: { open: boolean; nome: string; onClose: () => void; onConectado: () => void }) {
  const [s, setS] = useState<Salvo>(VAZIO);
  const [cred, setCred] = useState({ token: "", appId: "", appSecret: "", apelido: "" });
  const [duvida, setDuvida] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState(false);
  const [busy, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);

  // retoma de onde parou ("Continuar depois")
  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setS(ler()); setFeito(false); setErro(null);
    const t = setTimeout(() => box.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [open]);
  const salvar = (n: Salvo) => { setS(n); localStorage.setItem(CHAVE, JSON.stringify(n)); };

  if (!open || typeof document === "undefined") return null;
  const lista = s.ramo ? PASSOS[s.ramo] : [];
  const p = s.passo >= 2 ? lista[s.passo - 2] : undefined;
  const marcadas = new Set(s.marcadas);
  const total = 2 + Math.max(lista.length, 1); // antes da escolha o Próximo aparece apagado
  const seguir = s.passo === 1 ? !!s.ramo : podeSeguir(p, marcadas);
  const fechar = () => { if (!busy) onClose(); };

  const conectar = () => start(async () => {
    setErro(null);
    const nome = cred.apelido.trim() || (s.ramo === "system_user" ? s.bm : s.perfil) || undefined;
    const r = s.ramo === "system_user"
      ? await adicionarUsuarioSistema({ token: cred.token, nome })
      : await adicionarApp({ appId: cred.appId, appSecret: cred.appSecret, token: cred.token, nome });
    if (!r.ok) return setErro(r.error);
    setCred({ token: "", appId: "", appSecret: "", apelido: "" });
    salvar(VAZIO);
    setFeito(true);
    onConectado();
  });
  const pronto = cred.token.trim().length >= 10 && (s.ramo === "system_user" || (/^\d{5,25}$/.test(cred.appId.trim()) && cred.appSecret.trim().length >= 10));
  const origem = window.location.origin;
  const porcento = feito ? 100 : pct(s.ramo, s.passo);

  return createPortal(
    <div className="animate-in fade-in-0 fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 duration-150" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <div
        ref={box} role="dialog" aria-modal="true" aria-labelledby="tutorial-titulo" tabIndex={-1}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); fechar(); } }}
        className="animate-in zoom-in-95 relative flex max-h-[92vh] w-[960px] max-w-full flex-col overflow-hidden rounded-[14px] border border-border bg-background p-6 shadow-2xl shadow-black/60 outline-none duration-150"
      >
        <header className="border-b border-border px-5 py-2.5">
          <div className="flex items-center gap-3">
            <span className="rounded-[10px] bg-gradient-to-br from-purple-500 to-blue-500 p-2 text-white"><GraduationCap className="size-4" /></span>
            <h2 id="tutorial-titulo" className="text-[18px] font-semibold">Conectar seu perfil do Facebook</h2>
            <button type="button" aria-label="Fechar o tutorial" title="Fechar o tutorial" onClick={fechar} disabled={busy} className="ml-auto inline-flex size-8 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"><X className="size-4" /></button>
          </div>
          <div className="mt-2.5 flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-primary/20" role="progressbar" aria-valuenow={porcento} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-purple-500 via-blue-500 to-cyan-400 transition-[width] duration-300" style={{ width: `${porcento}%` }} />
            </div>
            <span className="text-[11px] font-semibold tabular-nums">{porcento}% concluído</span>
          </div>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-[14px]">
          {feito ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <CheckCircle2 className="size-12 text-emerald-400" />
              <h3 className="text-[18px] font-semibold">Perfil conectado</h3>
              <p className="text-muted-foreground">Contas, páginas e pixels já foram lidos. Faltou algo? Confira o que você liberou no Facebook e clique em Sincronizar no cartão do perfil.</p>
            </div>
          ) : s.passo === 0 ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 to-blue-500 text-white"><GraduationCap className="size-8" /></span>
              <h3 className="text-[24px] font-bold">Vamos lá{nome && <>, <span className="text-purple-500">{nome.split(" ")[0]}</span></>}! 👋</h3>
              <p className="text-muted-foreground">Em poucos minutos o AdsForge passa a enxergar suas contas de anúncio, páginas e pixels.</p>
              <p className="flex w-full items-center gap-3 text-[12px] font-semibold text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">✦ Siga os <span className="-mx-2 text-cyan-400">3 passos</span> abaixo ✦</p>
              <ol className="grid w-full grid-cols-1 gap-5 pt-2 sm:grid-cols-3">
                {BOAS_VINDAS.map((b, i) => (
                  <li key={b.title} className="relative flex min-h-[146px] flex-col items-center gap-2 rounded-[14px] border border-border bg-card/30 px-4 pb-5 pt-4">
                    <span className={cn("absolute -left-[11px] -top-[11px] flex size-8 items-center justify-center rounded-full text-[14px] font-bold text-white", b.cor)}>{i + 1}</span>
                    <span className={cn("flex size-12 items-center justify-center rounded-full", b.tom)}><b.icon className="size-6" /></span>
                    <span className="text-[14px] font-semibold">{b.title}</span>
                    <span className="text-[12px] text-muted-foreground">{b.text}</span>
                    <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-1 rounded-b-[14px]", b.cor)} />
                  </li>
                ))}
              </ol>
              <a href="/tutoriais/visao-geral.webm" target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-[8px] border-2 border-[#25D366] bg-[#25D366]/10 px-3 font-semibold text-[#25D366] transition hover:bg-[#25D366]/20"><PlayCircle className="size-4" /> Ver o vídeo de apresentação</a>
            </div>
          ) : s.passo === 1 ? (
            <>
              <h3 className="text-[18px] font-semibold">Escolha como conectar</h3>
              <div role="radiogroup" aria-label="Forma de conexão" className="grid gap-3 sm:grid-cols-2">
                {FORMAS.map((f) => (
                  <button key={f.id} type="button" role="radio" aria-checked={s.ramo === f.id}
                    onClick={() => salvar({ ...s, ramo: f.id, marcadas: s.ramo === f.id ? s.marcadas : [] })}
                    className={cn("relative flex min-h-[287px] flex-col items-center gap-3 overflow-hidden rounded-[14px] border-2 bg-card px-5 pb-6 pt-5 text-center transition-all", s.ramo === f.id ? "border-primary" : "border-[rgb(31,36,53)] hover:border-primary/50")}>
                    <span className={cn("flex size-12 items-center justify-center rounded-full", f.tom)}><f.icon className="size-6" /></span>
                    <span className="flex items-center gap-2">
                      <span className="text-[16px] font-semibold">{f.title}</span>
                      {f.badge && <span className="rounded-[5px] bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-emerald-400 uppercase">{f.badge}</span>}
                    </span>
                    <ul className="space-y-1 text-[12px] text-muted-foreground">{f.itens.map((t) => <li key={t}>{t}</li>)}</ul>
                    <span className="mt-auto w-full rounded-[8px] bg-background px-3 py-2 text-[12px] text-muted-foreground">{f.text}</span>
                    <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-1", f.cor)} />
                  </button>
                ))}
              </div>
              <div className="flex justify-center">
                <button type="button" aria-expanded={duvida} onClick={() => setDuvida(!duvida)} className="inline-flex h-12 items-center gap-2 rounded-[8px] border-2 border-[#25D366] bg-[#25D366]/10 px-3 font-semibold text-[#25D366] transition hover:bg-[#25D366]/20"><CircleHelp className="size-4" /> Na dúvida? Veja qual forma escolher</button>
              </div>
              {duvida && (
                <ul className="space-y-1.5 rounded-[10px] border border-border bg-card p-3 text-[13px] text-muted-foreground">
                  <li><b className="text-foreground">System User:</b> a BM é sua e você é administrador. É a forma mais estável: o token não vence.</li>
                  <li><b className="text-foreground">Facebook App:</b> a BM é de outra pessoa e você só tem acesso pelo seu perfil.</li>
                </ul>
              )}
            </>
          ) : p && !p.final ? (
            <>
              <p className="text-[12px] font-medium text-muted-foreground">Passo {s.passo - 1} de {total - 2}</p>
              <h3 className="-mt-2 text-[18px] font-semibold">{p.title}</h3>
              <p className="text-muted-foreground">{p.text}</p>
              {p.aviso && <p className="flex items-start gap-2 rounded-[8px] border border-amber-500/30 bg-amber-500/10 p-3 text-[13px] text-amber-400"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{p.aviso}</p>}
              {p.campo && (
                <label className="block space-y-1.5">
                  <span className="text-[13px] font-semibold">{p.campo === "bm" ? "Nome da sua BM" : "Nome do seu perfil do Facebook"}</span>
                  <input value={s[p.campo]} maxLength={60} onChange={(e) => salvar({ ...s, [p.campo!]: e.target.value })} placeholder="Digite aqui" className={input} />
                </label>
              )}
              {p.copiar?.({ bm: s.bm.trim(), perfil: s.perfil.trim(), origem }).map((c) => (
                <div key={c.label} className="space-y-1.5">
                  <span className="text-[13px] font-semibold">{c.label}</span>
                  <div className="flex items-center gap-2 rounded-[8px] border border-input bg-secondary px-3 py-2">
                    <code className="min-w-0 flex-1 truncate text-[13px]">{c.valor}</code>
                    <button type="button" aria-label={`Copiar ${c.label}`} title="Copiar" onClick={() => void copyText(c.valor)} className="text-muted-foreground hover:text-foreground"><Copy className="size-4" /></button>
                  </div>
                </div>
              ))}
              {p.permissoes && (
                <ul className="flex flex-wrap gap-1.5" aria-label="Permissões">
                  {PERMISSOES.map((x) => (
                    <li key={x} className={cn("rounded-[6px] border px-2 py-0.5 font-mono text-[12px]", OBRIGATORIAS.has(x) ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : "border-border text-muted-foreground")}>{x}</li>
                  ))}
                </ul>
              )}
              {p.links?.map((l) => (
                <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-primary px-3.5 text-[14px] font-medium text-white transition hover:brightness-110">{l.label}<ExternalLink className="size-3.5" /></a>
              ))}
              <ul className="space-y-2">
                {p.caixas.map((c, i) => {
                  const k = `${p.id}:${i}`;
                  const on = marcadas.has(k);
                  return (
                    <li key={k}>
                      <label className={cn("flex cursor-pointer items-start gap-3 rounded-[10px] border p-3 transition-colors", on ? "border-primary/40 bg-primary/5" : "border-border hover:border-primary/40")}>
                        <input type="checkbox" checked={on} className="peer sr-only"
                          onChange={() => salvar({ ...s, marcadas: on ? s.marcadas.filter((m) => m !== k) : [...s.marcadas, k] })} />
                        <span aria-hidden className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors peer-focus-visible:ring-3 peer-focus-visible:ring-ring/40", on ? "border-primary bg-primary text-white" : "border-input")}>{on && <Check className="size-3" strokeWidth={3} />}</span>
                        <span className={on ? "text-foreground" : "text-muted-foreground"}>{c}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {!seguir && <p className="text-[12px] text-muted-foreground">Marque todas as caixas para seguir.</p>}
            </>
          ) : p ? (
            <>
              <h3 className="text-[18px] font-semibold">{p.title}</h3>
              <p className="text-muted-foreground">{p.text}</p>
              {s.ramo === "app" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5"><span className="text-[13px] font-semibold">App ID</span><input inputMode="numeric" value={cred.appId} onChange={(e) => setCred({ ...cred, appId: e.target.value })} className={input} placeholder="Digite aqui" /></label>
                  <label className="block space-y-1.5"><span className="text-[13px] font-semibold">Chave secreta</span><Secret value={cred.appSecret} onChange={(v) => setCred({ ...cred, appSecret: v })} /></label>
                </div>
              )}
              <label className="block space-y-1.5"><span className="flex items-center gap-1.5 text-[13px] font-semibold"><KeyRound className="size-4" /> Token de acesso</span><Secret value={cred.token} onChange={(v) => setCred({ ...cred, token: v })} multiline /></label>
              <label className="block space-y-1.5">
                <span className="text-[13px] font-semibold">Apelido do perfil</span>
                <input value={cred.apelido} maxLength={80} onChange={(e) => setCred({ ...cred, apelido: e.target.value })} placeholder={(s.ramo === "system_user" ? s.bm : s.perfil) || "Ex.: BM Loja"} className={input} />
              </label>
              {erro && <p role="alert" className="rounded-[8px] border border-destructive/30 bg-destructive/10 p-3 text-[13px] text-destructive">{erro}</p>}
              <button type="button" disabled={!pronto || busy} onClick={conectar} className={cn(btn, "w-full justify-center bg-primary text-white hover:brightness-110")}>{busy ? "Conectando..." : "Conectar perfil"}</button>
            </>
          ) : null}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-border px-5 py-2.5">
          {feito ? (
            <button type="button" onClick={onClose} className={cn(btn, "h-8 bg-gradient-to-r from-purple-500 to-blue-500 px-2.5 text-white hover:brightness-110")}>Concluir</button>
          ) : (
            <>
              {s.passo > 0 && <button type="button" disabled={busy} onClick={() => { setErro(null); salvar({ ...s, passo: s.passo - 1 }); }} className={cn(btn, "h-8 border border-input bg-secondary px-2.5 hover:border-primary/50")}><ArrowLeft className="size-4" /> Voltar</button>}
              <button type="button" onClick={fechar} disabled={busy} className={cn(btn, "h-8 px-3 text-blue-500 hover:bg-blue-500/10")}>Continuar depois</button>
              {s.passo < total - 1 && (
                <button type="button" disabled={!seguir} onClick={() => salvar({ ...s, passo: s.passo + 1 })} className={cn(btn, "h-8 bg-gradient-to-r from-purple-500 to-blue-500 px-2.5 text-white hover:brightness-110")}>Próximo <ArrowRight className="size-4" /></button>
              )}
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { IconArrowLeft, IconCheck, IconEye, IconRefresh } from "@/components/icons/tabler";
import { forcaSenha } from "@/lib/auth/senha";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { IconEyeOff, IconKey, IconLoader2, IconLock, IconMail } from "../icones";
import { Moldura, cabecalho, caixaErro, campo, cartao, descricao, linkVoltar, olho, principal, quadrado, rotuloPadrao, titulo } from "../moldura";

const passos = ["email", "codigo", "senha"] as const;
type Passo = (typeof passos)[number];
const vazio = ["", "", "", "", "", ""];

function Etapas({ atual }: { atual: Passo }) {
  const i = passos.indexOf(atual);
  return (
    <div className="mb-6 flex items-center justify-center gap-2">
      {passos.map((p, n) => (
        <div key={p} className="flex items-center">
          <div className={cn("flex size-8 items-center justify-center rounded-full text-sm font-semibold transition-all", n === i ? "bg-primary text-white" : n < i ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground")}>{n + 1}</div>
          {/* a referência só pinta a ligação quando o passo atual está 2 à frente */}
          {n < 2 && <div className={cn("mx-1 h-0.5 w-12 transition-all", n < i - 1 ? "bg-primary" : "bg-muted")} />}
        </div>
      ))}
    </div>
  );
}

function Cabecalho({ icone: Icone, t, children }: { icone: typeof IconMail; t: string; children: React.ReactNode }) {
  return (
    <div className={cn(cabecalho, "text-center")}>
      <div className={cn(quadrado, "bg-primary/10")}><Icone className="size-8 text-primary" /></div>
      <div className={titulo}>{t}</div>
      <div className={descricao}>{children}</div>
    </div>
  );
}

// recuperação em 3 passos como na referência: e-mail → código de 6 dígitos (OTP de recovery do Supabase) → nova senha
export default function EsqueciSenhaPage() {
  const router = useRouter();
  const [passo, setPasso] = useState<Passo>("email");
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState(vazio);
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [ver1, setVer1] = useState(false);
  const [ver2, setVer2] = useState(false);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const [espera, setEspera] = useState(0);
  const caixas = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera(espera - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  // o redirectTo mantém o link do e-mail funcionando (/auth/confirm → /definir-senha) se o modelo ainda mandar link
  const pedirCodigo = () => createClient().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/confirm` });

  async function enviarEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErro("");
    const { error } = await pedirCodigo();
    setBusy(false);
    if (error) return setErro("Falha ao solicitar recuperação");
    toast.success("Código enviado!", { description: "Verifique sua caixa de entrada e pasta de spam." });
    setCodigo(vazio);
    setPasso("codigo");
    setEspera(60);
  }

  async function reenviar() {
    setBusy(true);
    setErro("");
    const { error } = await pedirCodigo();
    setBusy(false);
    if (error) return setErro("Falha ao solicitar recuperação");
    toast.success("Código reenviado!");
    setEspera(60);
  }

  async function verificar() {
    setBusy(true);
    setErro("");
    const { error } = await createClient().auth.verifyOtp({ email, token: codigo.join(""), type: "recovery" });
    setBusy(false);
    if (error) {
      setErro("Código inválido");
      setCodigo(vazio);
      caixas.current[0]?.focus();
      return;
    }
    toast.success("Código verificado!");
    setPasso("senha");
  }

  function digitar(i: number, v: string) {
    const d = v.replace(/\D/g, "").slice(-1);
    setCodigo((c) => c.map((x, j) => (j === i ? d : x)));
    if (d && i < 5) caixas.current[i + 1]?.focus();
  }

  function colar(e: React.ClipboardEvent) {
    const d = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (d.length < 6) return;
    e.preventDefault();
    setCodigo(d.split(""));
    caixas.current[5]?.focus();
  }

  async function redefinir(e: React.FormEvent) {
    e.preventDefault();
    if (senha !== confirma) return setErro("As senhas não coincidem");
    if (senha.length < 8) return setErro("A senha deve ter pelo menos 8 caracteres");
    setBusy(true);
    setErro("");
    const sb = createClient();
    const { error } = await sb.auth.updateUser({ password: senha });
    if (error) {
      setBusy(false);
      return setErro("Falha ao redefinir senha");
    }
    toast.success("Senha redefinida com sucesso!", { description: "Você já pode fazer login com sua nova senha." });
    await sb.auth.signOut();
    router.push("/login");
  }

  const forca = forcaSenha(senha.length);
  const campoSenha = (id: string, rot: string, valor: string, set: (v: string) => void, ver: boolean, setVer: (v: boolean) => void) => (
    <div className="space-y-2">
      <label htmlFor={id} className={rotuloPadrao}>{rot}</label>
      <div className="relative">
        <input id={id} type={ver ? "text" : "password"} value={valor} onChange={(e) => set(e.target.value)} placeholder="••••••••" required disabled={busy} autoComplete="new-password" className={cn(campo, "h-9 pr-12")} />
        <button type="button" tabIndex={-1} aria-label={ver ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVer(!ver)} className={olho}>
          {ver ? <IconEyeOff className="size-5" /> : <IconEye className="size-5" />}
        </button>
      </div>
    </div>
  );

  return (
    <Moldura>
      <div data-slot="card" className={cartao}>
        {passo === "email" && (
          <>
            <form onSubmit={enviarEmail}>
              <Cabecalho icone={IconMail} t="Esqueceu sua senha?">Digite seu email e enviaremos um código para redefinir sua senha.</Cabecalho>
              <div className="space-y-4 px-6 pt-6">
                <Etapas atual={passo} />
                {erro && <div className={caixaErro}>{erro}</div>}
                <div className="space-y-2">
                  <label htmlFor="email" className={rotuloPadrao}>Email</label>
                  <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" required disabled={busy} autoComplete="email" className={cn(campo, "h-9")} />
                </div>
              </div>
              <div className="flex flex-col items-center space-y-4 px-6 pt-2">
                <button type="submit" disabled={busy || !email} className={principal}>{busy ? "Enviando..." : "Enviar código"}</button>
                <Link href="/login" className={linkVoltar}><IconArrowLeft className="size-4" />Voltar para o login</Link>
              </div>
            </form>
          </>
        )}
        {passo === "codigo" && (
          <>
            <Cabecalho icone={IconKey} t="Digite o código">
              Enviamos um código de 6 dígitos para<br /><span className="font-semibold text-foreground">{email}</span>
            </Cabecalho>
            <div className="px-6 pt-6">
              <Etapas atual={passo} />
              {erro && <div className={cn(caixaErro, "mb-6 text-center")}>{erro}</div>}
              <div className="mx-auto mb-6 grid max-w-sm grid-cols-6 gap-1.5 sm:gap-4">
                {codigo.map((c, i) => (
                  <input
                    key={i}
                    ref={(el) => { caixas.current[i] = el; }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={c}
                    aria-label={`Dígito ${i + 1}`}
                    autoFocus={i === 0}
                    disabled={busy}
                    onChange={(e) => digitar(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Backspace" && !c && i > 0) caixas.current[i - 1]?.focus(); }}
                    onPaste={colar}
                    className={cn(campo, "h-12 w-full cursor-text rounded-xl border-2 text-center text-2xl font-bold sm:h-14 focus:border-primary focus:ring-2 focus:ring-primary/30")}
                  />
                ))}
              </div>
              <button type="button" onClick={verificar} disabled={busy || codigo.some((c) => !c)} className={cn(principal, "h-12 has-[>svg]:px-3 disabled:cursor-not-allowed")}>
                {busy ? <><IconLoader2 className="mr-2 size-4 animate-spin" />Verificando...</> : <><IconCheck className="mr-2 size-4" />Verificar código</>}
              </button>
            </div>
            <div className="flex flex-col space-y-4 border-t border-border/10 px-6 pt-6">
              <div className="text-center text-sm text-muted-foreground">
                Não recebeu o código?{" "}
                <button type="button" onClick={reenviar} disabled={busy || espera > 0} className="cursor-pointer font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50">
                  {busy ? "Enviando..." : espera > 0 ? `Reenviar em ${espera}s` : <><IconRefresh className="mr-1 inline size-4" />Reenviar código</>}
                </button>
              </div>
              <button type="button" onClick={() => { setPasso("email"); setErro(""); }} className={cn(linkVoltar, "self-center")}><IconArrowLeft className="size-4" />Alterar email</button>
            </div>
          </>
        )}
        {passo === "senha" && (
          <>
            <form onSubmit={redefinir}>
              <Cabecalho icone={IconLock} t="Nova senha">Digite sua nova senha abaixo. Use pelo menos 8 caracteres.</Cabecalho>
              <div className="space-y-4 px-6 pt-6">
                <Etapas atual={passo} />
                {erro && <div className={caixaErro}>{erro}</div>}
                {campoSenha("nova", "Nova senha", senha, setSenha, ver1, setVer1)}
                {campoSenha("confirma", "Confirmar nova senha", confirma, setConfirma, ver2, setVer2)}
                {senha && (
                  <div className="space-y-1">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className={cn("h-1 flex-1 rounded-full transition-all", n <= forca.barras ? { forte: "bg-[#15803d] dark:bg-[#4ade80]", boa: "bg-[#b45309] dark:bg-[#fbbf24]", fraca: "bg-destructive" }[forca.nivel] : "bg-muted")} />
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">{forca.texto}</p>
                  </div>
                )}
              </div>
              <div className="flex flex-col items-center space-y-4 px-6 pt-2">
                <button type="submit" disabled={busy || !senha || !confirma || senha !== confirma} className={principal}>{busy ? "Redefinindo..." : "Redefinir senha"}</button>
              </div>
            </form>
          </>
        )}
      </div>
    </Moldura>
  );
}

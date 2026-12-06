"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { IconEye } from "@/components/icons/tabler";
import { erroSenha } from "@/lib/auth/senha";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { IconEyeOff, IconLock } from "../(auth)/icones";
import { Moldura, cabecalho, caixaErro, campo, cartao, descricao, olho, principal, quadrado, rotulo, titulo } from "../(auth)/moldura";

type Estado = "carregando" | "ok" | "invalido" | "expirado";

// cartão de aviso da referência: só o cabeçalho centralizado com o cadeado vermelho
function Aviso({ t, d, children }: { t: string; d: string; children?: React.ReactNode }) {
  return (
    <div className={cartao}>
      <div className={cn(cabecalho, "text-center")}>
        <div className={cn(quadrado, "bg-destructive/10")}><IconLock className="size-8 text-destructive" /></div>
        <div className={titulo}>{t}</div>
        <div className={descricao}>{d}</div>
      </div>
      {children}
    </div>
  );
}

// Chega aqui por /auth/confirm, que já gravou a sessão em cookie; sem sessão o link é inválido, e ?erro=link é o link vencido.
export function DefinirSenha() {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [ver1, setVer1] = useState(false);
  const [ver2, setVer2] = useState(false);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("erro") === "link") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a URL só existe no navegador
      setEstado("expirado");
      return;
    }
    createClient().auth.getSession().then(({ data }) => setEstado(data.session ? "ok" : "invalido"));
  }, []);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problema = erroSenha(senha, confirma);
    if (problema) return setErro(problema);
    setErro("");
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password: senha });
    if (error) {
      setErro("Não foi possível salvar a senha. O link pode ter expirado.");
      setBusy(false);
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- recarga completa na transição da sessão para o servidor ler os cookies atualizados
    window.location.href = "/dashboard";
  }

  const campoSenha = (id: string, rot: string, valor: string, set: (v: string) => void, ver: boolean, setVer: (v: boolean) => void, dica?: string) => (
    <div className="space-y-2">
      <label htmlFor={id} className={rotulo}>{rot}</label>
      <div className="relative">
        <input id={id} type={ver ? "text" : "password"} value={valor} onChange={(e) => set(e.target.value)} placeholder="••••••••" required disabled={busy} autoComplete="new-password" className={cn(campo, "h-12 pr-12")} />
        <button type="button" tabIndex={-1} aria-label={ver ? "Ocultar senha" : "Mostrar senha"} onClick={() => setVer(!ver)} className={olho}>
          {ver ? <IconEyeOff className="size-5" /> : <IconEye className="size-5" />}
        </button>
      </div>
      {dica && <p className="text-xs text-muted-foreground">{dica}</p>}
    </div>
  );

  return (
    <Moldura listras={false}>
      {estado === "carregando" ? (
        <div className={cartao}>
          <div className={cn(cabecalho, "text-center")}><div className={titulo}>Carregando...</div></div>
        </div>
      ) : estado === "invalido" ? (
        <Aviso t="Token inválido. Verifique se o link está completo." d="Link de configuração inválido. Verifique se o link está completo." />
      ) : estado === "expirado" ? (
        <Aviso t="Link expirado" d="O link de configuração de conta expirou. Solicite um novo email.">
          <div className="flex flex-col space-y-3 px-6 pt-6"><Link href="/login" className={principal}>Voltar para o login</Link></div>
        </Aviso>
      ) : (
        <div className={cartao}>
          <form onSubmit={enviar}>
            <div className={cn(cabecalho, "text-center")}>
              <div className={cn(quadrado, "bg-primary/10")}><IconLock className="size-8 text-primary" /></div>
              <div className={titulo}>Definir senha</div>
              <div className={descricao}>Crie uma senha segura para acessar sua conta</div>
            </div>
            <div className="space-y-4 px-6 pt-6">
              {erro && <div className={caixaErro}>{erro}</div>}
              {campoSenha("senha", "Nova senha", senha, setSenha, ver1, setVer1, "Mínimo 8 caracteres, incluindo maiúscula, minúscula, número e caractere especial (!@#$%^&*()_+-=[]'{}'|;':\",./<>?~`)")}
              {campoSenha("confirma", "Confirmar senha", confirma, setConfirma, ver2, setVer2)}
            </div>
            <div className="flex flex-col items-center space-y-4 px-6 pt-2">
              <button type="submit" disabled={busy || !senha || !confirma} className={principal}>{busy ? "Carregando..." : "Definir senha"}</button>
            </div>
          </form>
        </div>
      )}
    </Moldura>
  );
}

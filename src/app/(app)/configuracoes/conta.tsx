"use client";
import { Eye, EyeOff, KeyRound, LogOut, ShieldCheck, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { selectClass } from "@/components/app/filter-bar";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { salvarNome } from "./actions";
import { SettingsCard } from "./settings-card";

const input = cn(selectClass, "w-full");
const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) =>
  m && <p role={m.ok ? "status" : "alert"} className={cn("text-[13px]", m.ok ? "text-emerald-400" : "text-destructive")}>{m.text}</p>;

export function Conta({ name, email }: { name: string; email: string }) {
  const router = useRouter();
  const [nome, setNome] = useState(name);
  const [busy, setBusy] = useState<string | null>(null);
  const [msgNome, setMsgNome] = useState<{ ok: boolean; text: string } | null>(null);
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [ver, setVer] = useState(false);
  const [msgSenha, setMsgSenha] = useState<{ ok: boolean; text: string } | null>(null);
  const [msgSair, setMsgSair] = useState<{ ok: boolean; text: string } | null>(null);

  async function nomeSalvar() {
    setBusy("nome");
    const r = await salvarNome(nome);
    setBusy(null);
    setMsgNome(r.ok ? { ok: true, text: "Nome salvo." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }
  async function senhaSalvar() {
    if (senha.length < 8) return setMsgSenha({ ok: false, text: "A senha precisa ter pelo menos 8 caracteres." });
    if (senha !== senha2) return setMsgSenha({ ok: false, text: "As duas senhas não são iguais." });
    setBusy("senha");
    const { error } = await createClient().auth.updateUser({ password: senha });
    setBusy(null);
    setSenha(""); setSenha2("");
    setMsgSenha(error ? { ok: false, text: "Não foi possível trocar a senha. Entre de novo e tente outra vez." } : { ok: true, text: "Senha alterada." });
  }
  async function sairOutros() {
    setBusy("sair");
    const { error } = await createClient().auth.signOut({ scope: "others" });
    setBusy(null);
    setMsgSair(error ? { ok: false, text: "Não foi possível encerrar as outras sessões." } : { ok: true, text: "As outras sessões foram encerradas." });
  }

  return (
    <div className="space-y-5">
      <SettingsCard icon={User} title="Perfil" text="Seu nome aparece para a equipe e no histórico.">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-[14px] font-medium">Nome
            <input className={input} value={nome} maxLength={80} onChange={(e) => { setNome(e.target.value); setMsgNome(null); }} />
          </label>
          <label className="space-y-1.5 text-[14px] font-medium">E-mail
            <input className={cn(input, "text-muted-foreground")} value={email} readOnly disabled />
          </label>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button disabled={busy !== null || !nome.trim() || nome.trim() === name} onClick={() => void nomeSalvar()}>{busy === "nome" ? "Salvando..." : "Salvar alterações"}</Button>
          <Msg m={msgNome} />
        </div>
      </SettingsCard>

      <SettingsCard icon={ShieldCheck} title="Segurança" text="Senha e sessões abertas da sua conta.">
        <div className="divide-y divide-border rounded-xl border border-border">
          <div className="space-y-3 p-4">
            <div>
              <p className="flex items-center gap-2 text-[14px] font-semibold"><KeyRound className="size-4" /> Alterar senha</p>
              <p className="text-[13px] text-muted-foreground">Use pelo menos 8 caracteres.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="relative">
                <span className="sr-only">Nova senha</span>
                <input className={cn(input, "pr-9")} type={ver ? "text" : "password"} autoComplete="new-password" placeholder="Nova senha" value={senha} onChange={(e) => { setSenha(e.target.value); setMsgSenha(null); }} />
                <button type="button" aria-label={ver ? "Esconder senha" : "Mostrar senha"} onClick={() => setVer(!ver)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">{ver ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
              </label>
              <label>
                <span className="sr-only">Repita a nova senha</span>
                <input className={input} type={ver ? "text" : "password"} autoComplete="new-password" placeholder="Repita a nova senha" value={senha2} onChange={(e) => { setSenha2(e.target.value); setMsgSenha(null); }} />
              </label>
            </div>
            <div className="flex items-center gap-3">
              <Button variant="outline" disabled={busy !== null || !senha} onClick={() => void senhaSalvar()}>{busy === "senha" ? "Alterando..." : "Alterar"}</Button>
              <Msg m={msgSenha} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="flex items-center gap-2 text-[14px] font-semibold"><LogOut className="size-4" /> Sair de todos os outros dispositivos</p>
              <p className="text-[13px] text-muted-foreground">Encerra as sessões em outros navegadores; esta continua aberta.</p>
              <Msg m={msgSair} />
            </div>
            <Button variant="outline" disabled={busy !== null} onClick={() => void sairOutros()}>{busy === "sair" ? "Encerrando..." : "Sair dos outros"}</Button>
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}

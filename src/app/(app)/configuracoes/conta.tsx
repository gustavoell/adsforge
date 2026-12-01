"use client";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { IconUser } from "@/components/icons/tabler";
import { IconShield } from "@/components/icons/tabler-configuracoes";
import { INDISPONIVEL } from "@/components/indisponivel";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { salvarNome } from "./actions";
import { btn, rotulo, SettingsCard } from "./settings-card";
import { validarEmail, validarSenha } from "./validar";

// Input e Label da referência
const campo = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

const Campo = ({ id, label, ...p }: { id: string; label: string } & ComponentProps<"input">) => (
  <div className="space-y-2"><label htmlFor={id} className={rotulo}>{label}</label><input id={id} className={campo} {...p} /></div>
);
const Linha = ({ titulo, texto, apagada, children }: { titulo: string; texto: string; apagada?: boolean; children: ReactNode }) => (
  <div className={cn("flex items-center justify-between", apagada && "opacity-60")}>
    <div className="space-y-0.5">
      <p className={cn(rotulo, apagada && "text-muted-foreground")}>{titulo}</p>
      <p className={cn("text-sm text-muted-foreground", apagada && "text-muted-foreground/70")}>{texto}</p>
    </div>
    {children}
  </div>
);
const Sep = () => <div className="h-px w-full shrink-0 bg-border" />;
const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) =>
  m && <p role={m.ok ? "status" : "alert"} className={cn("text-[13px]", m.ok ? "text-emerald-400" : "text-destructive")}>{m.text}</p>;

type Janela = "senha" | "email" | "sair" | null;

// children: os cartões que a referência põe entre Perfil e Segurança (Moeda, Fuso, Imagem, avisos, Drive, Suporte)
export function Conta({ name, email, children }: { name: string; email: string; children?: ReactNode }) {
  const router = useRouter();
  const [nome, setNome] = useState(name);
  const [busy, setBusy] = useState<string | null>(null);
  const [msgNome, setMsgNome] = useState<{ ok: boolean; text: string } | null>(null);
  const [janela, setJanela] = useState<Janela>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [f, setF] = useState({ atual: "", nova: "", nova2: "", email: "", email2: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setErro(null); };

  const abrir = (j: Janela) => { setF({ atual: "", nova: "", nova2: "", email: "", email2: "" }); setErro(null); setJanela(j); };
  const fechar = () => setJanela(null);

  async function nomeSalvar() {
    setBusy("nome");
    const r = await salvarNome(nome);
    setBusy(null);
    setMsgNome(r.ok ? { ok: true, text: "Nome salvo." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }
  // confere a senha atual entrando de novo com ela (o Supabase não pede a senha atual no updateUser)
  const conferir = (password: string) => createClient().auth.signInWithPassword({ email, password }).then((r) => !r.error);

  async function trocarSenha() {
    const v = validarSenha(f.nova, f.nova2);
    if (v) return setErro(v);
    setBusy("senha");
    const sb = createClient();
    if (!(await conferir(f.atual))) { setBusy(null); return setErro("Senha atual incorreta"); }
    const { error } = await sb.auth.updateUser({ password: f.nova });
    if (!error) await sb.auth.signOut({ scope: "others" });
    setBusy(null);
    if (error) return setErro("Não foi possível alterar a senha. Tente novamente.");
    fechar();
    toast.success("Senha alterada com sucesso. Todas as outras sessões foram desconectadas.");
  }
  async function trocarEmail() {
    const v = validarEmail(f.email, f.email2, email);
    if (v) return setErro(v);
    setBusy("email");
    if (!(await conferir(f.atual))) { setBusy(null); return setErro("Não foi possível alterar o e-mail. Verifique a senha atual e tente novamente."); }
    const { error } = await createClient().auth.updateUser({ email: f.email.trim() }, { emailRedirectTo: `${location.origin}/auth/confirm` });
    setBusy(null);
    if (error) return setErro(error.code === "email_exists" ? "Este e-mail já está em uso" : "Não foi possível alterar o e-mail. Verifique a senha atual e tente novamente.");
    fechar();
    toast.success("E-mail alterado com sucesso. Confirme o novo e-mail para continuar.");
  }
  async function sairOutros() {
    setBusy("sair");
    const { error } = await createClient().auth.signOut({ scope: "others" });
    setBusy(null);
    if (error) return toast.error("Não foi possível encerrar as outras sessões. Tente novamente.");
    fechar();
    toast.success("Outras sessões encerradas com sucesso.");
  }

  return (
    <div className="space-y-6">
      <SettingsCard icon={IconUser} title="Perfil" text="Atualize suas informações pessoais">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="name" label="Nome" value={nome} maxLength={80} onChange={(e) => { setNome(e.target.value); setMsgNome(null); }} />
          <Campo id="email" label="Email" type="email" value={email} disabled />
        </div>
        <div className="flex items-center gap-3">
          <Button className={btn} disabled={busy !== null || !nome.trim() || nome.trim() === name} onClick={() => void nomeSalvar()}>{busy === "nome" ? "Salvando..." : "Salvar Alterações"}</Button>
          <Msg m={msgNome} />
        </div>
      </SettingsCard>

      {children}

      <SettingsCard icon={IconShield} title="Segurança" text="Gerencie a segurança da sua conta">
        <Linha titulo="Alterar Senha" texto="Atualize sua senha regularmente para maior segurança"><Button variant="outline" className={btn} onClick={() => abrir("senha")}>Alterar</Button></Linha>
        <Sep />
        <Linha titulo="Alterar E-mail" texto="Atualize o e-mail associado à sua conta"><Button variant="outline" className={btn} onClick={() => abrir("email")}>Alterar</Button></Linha>
        <Sep />
        <Linha titulo="Sair de Todos os Dispositivos" texto="Encerra todas as sessões ativas em outros dispositivos e navegadores. Sua sessão atual permanece ativa."><Button variant="outline" className={btn} onClick={() => abrir("sair")}>Sair de Todos os Dispositivos</Button></Linha>
        <Sep />
        {/* a referência mostra a linha apagada, com o botão desabilitado */}
        <Linha apagada titulo="Sessões Ativas" texto="Gerencie os dispositivos conectados à sua conta"><span title={INDISPONIVEL} className="cursor-not-allowed"><Button variant="outline" className={btn} disabled aria-disabled>Ver Sessões</Button></span></Linha>
      </SettingsCard>

      <Modal bare open={janela === "senha"} onClose={fechar} title="Alterar Senha" semCancelar className="sm:max-w-[425px]" finishLabel="Alterar" onFinish={() => void trocarSenha()} busy={busy === "senha"} error={erro}>
        <p className="-mt-2 mb-4 text-sm text-muted-foreground">Todas as outras sessões ativas serão desconectadas após a alteração da senha.</p>
        <div className="space-y-4">
          <Campo id="current-password" label="Senha Atual" type="password" autoComplete="current-password" data-autofocus value={f.atual} onChange={set("atual")} />
          <Campo id="new-password" label="Nova Senha" type="password" autoComplete="new-password" value={f.nova} onChange={set("nova")} />
          <Campo id="confirm-password" label="Confirmar Nova Senha" type="password" autoComplete="new-password" value={f.nova2} onChange={set("nova2")} />
        </div>
      </Modal>

      <Modal bare open={janela === "email"} onClose={fechar} title="Alterar E-mail" semCancelar className="sm:max-w-[425px]" finishLabel="Alterar" onFinish={() => void trocarEmail()} busy={busy === "email"} error={erro}>
        <p className="-mt-2 mb-4 text-sm text-muted-foreground">Você precisará confirmar o novo e-mail antes de continuar usando a conta. Sua sessão atual permanece ativa.</p>
        <div className="space-y-4">
          <Campo id="new-email" label="Novo E-mail" type="email" autoComplete="email" data-autofocus value={f.email} onChange={set("email")} />
          <Campo id="confirm-email" label="Confirmar Novo E-mail" type="email" autoComplete="email" value={f.email2} onChange={set("email2")} />
          <Campo id="email-password" label="Senha Atual" type="password" autoComplete="current-password" value={f.atual} onChange={set("atual")} />
        </div>
      </Modal>

      <Modal bare open={janela === "sair"} onClose={fechar} title="Encerrar todas as outras sessões?" alerta className="sm:max-w-lg" finishLabel="Encerrar Sessões" onFinish={() => void sairOutros()} busy={busy === "sair"}>
        <p className="-mt-2 text-sm text-muted-foreground">Todos os dispositivos e navegadores conectados à sua conta serão desconectados. Sua sessão atual permanece ativa.</p>
      </Modal>
    </div>
  );
}

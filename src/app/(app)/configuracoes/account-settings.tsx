"use client";
import { useRouter } from "next/navigation";
import { useState, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { IconUser } from "@/components/icons/tabler";
import { IconShield } from "@/components/icons/tabler-settings";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { saveName } from "./actions";
import { SessionsModal } from "./sessions-modal";
import { btn, labelClass, SettingsCard } from "./settings-card";
import { validateEmail, validatePassword } from "./validate";

// the reference's Input and Label
const inputClass = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";

const InputField = ({ id, label, ...p }: { id: string; label: string } & ComponentProps<"input">) => (
  <div className="space-y-2"><label htmlFor={id} className={labelClass}>{label}</label><input id={id} className={inputClass} {...p} /></div>
);
const SettingRow = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <div className="flex items-center justify-between">
    <div className="space-y-0.5">
      <p className={labelClass}>{title}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
    {children}
  </div>
);
const Sep = () => <div className="h-px w-full shrink-0 bg-border" />;
const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) =>
  m && <p role={m.ok ? "status" : "alert"} className={cn("text-[13px]", m.ok ? "text-success" : "text-destructive")}>{m.text}</p>;

type DialogKind = "senha" | "email" | "sair" | "sessoes" | null;

// children: the cards the reference puts between Perfil and Segurança (Moeda, Fuso, Imagem, notices, Drive, Suporte)
export function AccountSettings({ name, email, children }: { name: string; email: string; children?: ReactNode }) {
  const router = useRouter();
  const [nameInput, setNameInput] = useState(name);
  const [busy, setBusy] = useState<string | null>(null);
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [f, setF] = useState({ current: "", newPassword: "", confirmPassword: "", email: "", email2: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setDialogError(null); };

  const openDialog = (j: DialogKind) => { setF({ current: "", newPassword: "", confirmPassword: "", email: "", email2: "" }); setDialogError(null); setDialog(j); };
  const closeDialog = () => setDialog(null);

  async function handleSaveName() {
    setBusy("nome");
    const r = await saveName(nameInput);
    setBusy(null);
    setNameMsg(r.ok ? { ok: true, text: "Nome salvo." } : { ok: false, text: r.error });
    if (r.ok) router.refresh();
  }
  // checks the current password by signing in again with it (Supabase does not ask for the current password in updateUser)
  const verifyPassword = (password: string) => createClient().auth.signInWithPassword({ email, password }).then((r) => !r.error);

  async function changePassword() {
    const v = validatePassword(f.newPassword, f.confirmPassword);
    if (v) return setDialogError(v);
    setBusy("senha");
    const sb = createClient();
    if (!(await verifyPassword(f.current))) { setBusy(null); return setDialogError("Senha atual incorreta"); }
    const { error } = await sb.auth.updateUser({ password: f.newPassword });
    if (!error) await sb.auth.signOut({ scope: "others" });
    setBusy(null);
    if (error) return setDialogError("Não foi possível alterar a senha. Tente novamente.");
    closeDialog();
    toast.success("Senha alterada com sucesso. Todas as outras sessões foram desconectadas.");
  }
  async function changeEmail() {
    const v = validateEmail(f.email, f.email2, email);
    if (v) return setDialogError(v);
    setBusy("email");
    if (!(await verifyPassword(f.current))) { setBusy(null); return setDialogError("Não foi possível alterar o e-mail. Verifique a senha atual e tente novamente."); }
    const { error } = await createClient().auth.updateUser({ email: f.email.trim() }, { emailRedirectTo: `${location.origin}/auth/confirm` });
    setBusy(null);
    if (error) return setDialogError(error.code === "email_exists" ? "Este e-mail já está em uso" : "Não foi possível alterar o e-mail. Verifique a senha atual e tente novamente.");
    closeDialog();
    toast.success("E-mail alterado com sucesso. Confirme o novo e-mail para continuar.");
  }
  async function signOutOthers() {
    setBusy("sair");
    const { error } = await createClient().auth.signOut({ scope: "others" });
    setBusy(null);
    if (error) return toast.error("Não foi possível encerrar as outras sessões. Tente novamente.");
    closeDialog();
    toast.success("Outras sessões encerradas com sucesso.");
  }

  return (
    <div className="space-y-6">
      <SettingsCard icon={IconUser} title="Perfil" text="Atualize suas informações pessoais">
        <div className="grid gap-4 sm:grid-cols-2">
          <InputField id="name" label="Nome" value={nameInput} maxLength={80} onChange={(e) => { setNameInput(e.target.value); setNameMsg(null); }} />
          <InputField id="email" label="Email" type="email" value={email} disabled />
        </div>
        <div className="flex items-center gap-3">
          <Button className={btn} disabled={busy !== null || !nameInput.trim() || nameInput.trim() === name} onClick={() => void handleSaveName()}>{busy === "nome" ? "Salvando..." : "Salvar Alterações"}</Button>
          <Msg m={nameMsg} />
        </div>
      </SettingsCard>

      {children}

      <SettingsCard icon={IconShield} title="Segurança" text="Gerencie a segurança da sua conta">
        <SettingRow title="Alterar Senha" text="Atualize sua senha regularmente para maior segurança"><Button variant="outline" className={btn} onClick={() => openDialog("senha")}>Alterar</Button></SettingRow>
        <Sep />
        <SettingRow title="Alterar E-mail" text="Atualize o e-mail associado à sua conta"><Button variant="outline" className={btn} onClick={() => openDialog("email")}>Alterar</Button></SettingRow>
        <Sep />
        <SettingRow title="Sair de Todos os Dispositivos" text="Encerra todas as sessões ativas em outros dispositivos e navegadores. Sua sessão atual permanece ativa."><Button variant="outline" className={btn} onClick={() => openDialog("sair")}>Sair de Todos os Dispositivos</Button></SettingRow>
        <Sep />
        <SettingRow title="Sessões Ativas" text="Gerencie os dispositivos conectados à sua conta"><Button variant="outline" className={btn} onClick={() => setDialog("sessoes")}>Ver Sessões</Button></SettingRow>
      </SettingsCard>

      <Modal bare open={dialog === "senha"} onClose={closeDialog} title="Alterar Senha" hideCancel className="sm:max-w-[425px]" finishLabel="Alterar" onFinish={() => void changePassword()} busy={busy === "senha"} error={dialogError}>
        <p className="-mt-2 mb-4 text-sm text-muted-foreground">Todas as outras sessões ativas serão desconectadas após a alteração da senha.</p>
        <div className="space-y-4">
          <InputField id="current-password" label="Senha Atual" type="password" autoComplete="current-password" data-autofocus value={f.current} onChange={set("current")} />
          <InputField id="new-password" label="Nova Senha" type="password" autoComplete="new-password" value={f.newPassword} onChange={set("newPassword")} />
          <InputField id="confirm-password" label="Confirmar Nova Senha" type="password" autoComplete="new-password" value={f.confirmPassword} onChange={set("confirmPassword")} />
        </div>
      </Modal>

      <Modal bare open={dialog === "email"} onClose={closeDialog} title="Alterar E-mail" hideCancel className="sm:max-w-[425px]" finishLabel="Alterar" onFinish={() => void changeEmail()} busy={busy === "email"} error={dialogError}>
        <p className="-mt-2 mb-4 text-sm text-muted-foreground">Você precisará confirmar o novo e-mail antes de continuar usando a conta. Sua sessão atual permanece ativa.</p>
        <div className="space-y-4">
          <InputField id="new-email" label="Novo E-mail" type="email" autoComplete="email" data-autofocus value={f.email} onChange={set("email")} />
          <InputField id="confirm-email" label="Confirmar Novo E-mail" type="email" autoComplete="email" value={f.email2} onChange={set("email2")} />
          <InputField id="email-password" label="Senha Atual" type="password" autoComplete="current-password" value={f.current} onChange={set("current")} />
        </div>
      </Modal>

      <Modal bare open={dialog === "sair"} onClose={closeDialog} title="Encerrar todas as outras sessões?" alertDialog className="sm:max-w-lg" finishLabel="Encerrar Sessões" onFinish={() => void signOutOthers()} busy={busy === "sair"}>
        <p className="-mt-2 text-sm text-muted-foreground">Todos os dispositivos e navegadores conectados à sua conta serão desconectados. Sua sessão atual permanece ativa.</p>
      </Modal>

      <SessionsModal open={dialog === "sessoes"} onClose={closeDialog} />
    </div>
  );
}

import type { Metadata } from "next";
import { Bell, User, Users } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import type { AdAccount, Member } from "@/lib/db-types";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { convidar, liberarContas, mudarPapel, remover } from "./actions";
import { Conta } from "./conta";
import { fieldClass, SettingsCard } from "./settings-card";
import { Notificacoes } from "./notificacoes";
import { Select } from "@/components/app/select";

export const metadata: Metadata = { title: "Configurações" };

const papeis = [["dono", "Dono"], ["gestor", "Gestor"], ["visualizador", "Visualizador"]] as const;
type Aba = "conta" | "equipe" | "notificacoes";

export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<{ erro?: string; aba?: string }> }) {
  await connection(); // dados por requisição
  const me = await requireMember();
  const dono = me.role === "dono";
  const { erro, aba: pedida } = await searchParams;
  const abas: { id: Aba; label: string; icon: typeof User }[] = [
    { id: "conta", label: "Conta", icon: User },
    ...(dono ? [{ id: "equipe" as const, label: "Equipe", icon: Users }] : []),
    { id: "notificacoes", label: "Notificações", icon: Bell },
  ];
  const aba: Aba = abas.some((a) => a.id === pedida) ? (pedida as Aba) : "conta";
  const sb = await createClient();
  const [{ data: eu }, { data: { user } }] = await Promise.all([
    sb.from("members").select("name").eq("user_id", me.userId).single(),
    sb.auth.getUser(),
  ]);

  return (
    <div className="-mt-4 lg:-mt-6">
      <h1 className="sr-only">Configurações</h1>
      <nav aria-label="Seções das configurações" className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-border px-4 lg:-mx-6 lg:px-6">
        <div className="mx-auto flex w-full max-w-[830px] gap-1">
          {abas.map((a) => (
            <Link key={a.id} href={`/configuracoes?aba=${a.id}`} aria-current={aba === a.id ? "page" : undefined}
              className={cn("-mb-px flex h-11 items-center gap-1.5 border-b-2 px-3 text-[14px] whitespace-nowrap transition-colors", aba === a.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
              <a.icon className="size-4" /> {a.label}
            </Link>
          ))}
        </div>
      </nav>
      <div className="mx-auto max-w-[830px] space-y-5">
        {aba === "conta" && <Conta name={eu?.name ?? ""} email={user?.email ?? ""} />}
        {aba === "notificacoes" && <Notificacoes />}
        {aba === "equipe" && dono && <Equipe meId={me.userId} erro={erro} />}
      </div>
    </div>
  );
}

async function Equipe({ meId, erro }: { meId: string; erro?: string }) {
  const sb = await createClient();
  const [{ data: membros }, { data: contas }, { data: liberadas }] = await Promise.all([
    sb.from("members").select("user_id,name,role").order("name"),
    sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).order("name"),
    sb.from("member_accounts").select("user_id,ad_account_id"),
  ]);
  const lib = new Map<string, Set<string>>();
  (liberadas ?? []).forEach((r) => (lib.get(r.user_id) ?? lib.set(r.user_id, new Set()).get(r.user_id)!).add(r.ad_account_id));
  const lista = (contas ?? []) as Pick<AdAccount, "id" | "name" | "nickname">[];

  return (
    <>
      {erro && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-[14px] text-destructive">{erro}</p>}
      <SettingsCard icon={Users} title="Convidar membro" text="A pessoa recebe um e-mail para criar a senha e entrar.">
        <form action={convidar} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_160px_auto]">
          <label className="space-y-1.5 text-[14px] font-medium">Nome<input name="nome" required className={fieldClass} /></label>
          <label className="space-y-1.5 text-[14px] font-medium">E-mail<input name="email" type="email" required className={fieldClass} /></label>
          <label className="space-y-1.5 text-[14px] font-medium">Papel
            <Select name="papel" defaultValue="gestor" className={fieldClass}>
              {papeis.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </label>
          <Button type="submit" className="h-9">Convidar</Button>
        </form>
      </SettingsCard>

      <SettingsCard icon={Users} title={`Equipe (${(membros ?? []).length})`} text="Papel de cada pessoa e contas de anúncio que ela pode ver e operar.">
        <ul className="space-y-3">
          {((membros ?? []) as Member[]).map((m) => {
            const eu = m.user_id === meId;
            return (
              <li key={m.user_id} className="space-y-3 rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">{m.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}</span>
                    <span className="text-[14px] font-semibold">{m.name}{eu && <span className="font-normal text-muted-foreground"> (você)</span>}</span>
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] text-primary">{papeis.find(([v]) => v === m.role)?.[1]}</span>
                  </span>
                  {!eu && (
                    <div className="flex items-center gap-2">
                      <form action={mudarPapel} className="flex gap-2">
                        <input type="hidden" name="userId" value={m.user_id} />
                        <Select name="papel" defaultValue={m.role} aria-label={`Papel de ${m.name}`} className={cn(fieldClass, "w-auto")}>
                          {papeis.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </Select>
                        <Button type="submit" variant="outline">Mudar papel</Button>
                      </form>
                      <form action={remover}>
                        <input type="hidden" name="userId" value={m.user_id} />
                        <Button type="submit" variant="destructive">Remover</Button>
                      </form>
                    </div>
                  )}
                </div>
                {m.role !== "dono" && (
                  <form action={liberarContas} className="space-y-2 border-t border-border pt-3">
                    <input type="hidden" name="userId" value={m.user_id} />
                    <p className="text-[13px] text-muted-foreground">Contas de anúncio liberadas</p>
                    {lista.length === 0 && <p className="text-[13px] text-muted-foreground">Nenhuma conta de anúncio importada ainda.</p>}
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {lista.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-[14px]">
                          <input type="checkbox" name="contas" value={c.id} defaultChecked={lib.get(m.user_id)?.has(c.id)} />
                          {c.nickname ?? c.name}
                        </label>
                      ))}
                    </div>
                    <Button type="submit" variant="outline">Salvar contas</Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      </SettingsCard>
    </>
  );
}

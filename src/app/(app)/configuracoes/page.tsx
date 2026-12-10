import type { Metadata } from "next";
import type { ReactNode, SVGProps } from "react";
import { connection } from "next/server";
import { IconBuildingStore, IconUsers } from "@/components/icons/tabler";
import { IconLink } from "@/components/icons/tabler-settings";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/require-member";
import type { AdAccount, Media, Member, MemberSettings } from "@/lib/db-types";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { invite, grantAccounts, changeRole, removeMember } from "./actions";
import { AccountSettings } from "./account-settings";
import { fieldClass, SettingsCard } from "./settings-card";
import { NotificationSettings } from "./notifications";
import { SupportAccess, GoogleDrive } from "./unavailable";
import { PreferencesSettings } from "./preferences";
import { Select } from "@/components/app/select";

export const metadata: Metadata = { title: "Configurações" };

const ROLE_OPTIONS = [["dono", "Dono"], ["gestor", "Gestor"], ["visualizador", "Visualizador"]] as const;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ erro?: string; aba?: string }> }) {
  await connection(); // per-request data
  const me = await requireMember();
  const isOwner = me.role === "dono";
  const { erro: error, aba: requestedTab } = await searchParams;
  // same rule as the tab strip (settings-tabs.tsx): Equipe for the owner only, everything else falls back to Conta
  const tab = requestedTab === "notificacoes" || (requestedTab === "equipe" && isOwner) ? requestedTab : "conta";
  const sb = await createClient();
  const [{ data: myMember }, { data: { user } }] = await Promise.all([
    sb.from("members").select("name").eq("user_id", me.userId).single(),
    sb.auth.getUser(),
  ]);

  return (
    <div className={cn("mx-auto w-full space-y-6 px-4 py-6 lg:px-8", tab === "conta" ? "max-w-4xl" : "max-w-5xl")}>
      {tab === "conta" && !isOwner && (
        <BlueNotice icon={IconLink} text="Equipe e contas liberadas são controladas pelo administrador da conta principal.">
          Esta é uma conta filha vinculada à conta <span className="text-sky-400">principal</span>
        </BlueNotice>
      )}
      {tab === "conta" && (
        <AccountSettings name={myMember?.name ?? ""} email={user?.email ?? ""}>
          <MemberPreferences userId={me.userId} />
          {/* account nickname and archiving belong to the owner (RLS ad_accounts_write) */}
          {!isOwner && <BlueNotice icon={IconBuildingStore} text="Os ajustes de apelido, origem e arquivamento das contas são definidos pelo dono. Fale com ele para alterar.">Propagação de ajustes controlada pela conta principal</BlueNotice>}
          <GoogleDrive />
          <SupportAccess />
        </AccountSettings>
      )}
      {tab === "notificacoes" && <NotificationSettings />}
      {tab === "equipe" && isOwner && <Team meId={me.userId} error={error} />}
    </div>
  );
}

// Currency, Time zone and Default catalog image: the member's row and up to 50 ready images from the Library (the chosen one is always included, first)
async function MemberPreferences({ userId }: { userId: string }) {
  const sb = await createClient();
  const cols = "id,name,storage_path";
  const [{ data: pref }, { data: imageRows }] = await Promise.all([
    sb.from("member_settings").select("currency,timezone,catalog_image_id").eq("user_id", userId).maybeSingle(),
    sb.from("media").select(cols).eq("kind", "image").eq("status", "ready").order("name").limit(50),
  ]);
  const p = pref as Pick<MemberSettings, "currency" | "timezone" | "catalog_image_id"> | null;
  let imgs = (imageRows ?? []) as Pick<Media, "id" | "name" | "storage_path">[];
  const selectedId = p?.catalog_image_id;
  if (selectedId && !imgs.some((m) => m.id === selectedId)) {
    const { data } = await sb.from("media").select(cols).eq("id", selectedId).maybeSingle();
    if (data) imgs = [data as (typeof imgs)[number], ...imgs];
  } else if (selectedId) imgs = [imgs.find((m) => m.id === selectedId)!, ...imgs.filter((m) => m.id !== selectedId)];
  const { data: urls } = imgs.length ? await admin().storage.from("media").createSignedUrls(imgs.map((m) => m.storage_path), 3600) : { data: [] };
  const url = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
  return (
    <PreferencesSettings currency={p?.currency ?? null} timezone={p?.timezone ?? null} image={selectedId ?? null}
      images={imgs.map((m) => ({ id: m.id, name: m.name, url: url.get(m.storage_path) ?? null }))} />
  );
}

// the reference's blue notices (child account, settings propagation)
function BlueNotice({ icon: Icon, text, children }: { icon: (p: SVGProps<SVGSVGElement>) => ReactNode; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 rounded-xl border border-sky-500/30 bg-gradient-to-r from-sky-500/5 to-sky-500/10 py-6 text-card-foreground shadow-sm">
      <div className="p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-sky-500/10"><Icon className="size-5 text-sky-500" /></div>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{children}</p>
            <p className="mt-0.5 text-xs break-words text-muted-foreground">{text}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

async function Team({ meId, error }: { meId: string; error?: string }) {
  const sb = await createClient();
  const [{ data: members }, { data: accounts }, { data: granted }] = await Promise.all([
    sb.from("members").select("user_id,name,role").order("name"),
    sb.from("ad_accounts").select("id,name,nickname").eq("archived", false).order("name"),
    sb.from("member_accounts").select("user_id,ad_account_id"),
  ]);
  const grantedByUser = new Map<string, Set<string>>();
  (granted ?? []).forEach((r) => (grantedByUser.get(r.user_id) ?? grantedByUser.set(r.user_id, new Set()).get(r.user_id)!).add(r.ad_account_id));
  const accountList = (accounts ?? []) as Pick<AdAccount, "id" | "name" | "nickname">[];

  return (
    <>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-[14px] text-destructive">{error}</p>}
      <SettingsCard icon={IconUsers} title="Convidar membro" text="A pessoa recebe um e-mail para criar a senha e entrar.">
        <form action={invite} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_160px_auto]">
          <label className="space-y-1.5 text-[14px] font-medium">Nome<input name="nome" required className={fieldClass} /></label>
          <label className="space-y-1.5 text-[14px] font-medium">E-mail<input name="email" type="email" required className={fieldClass} /></label>
          <label className="space-y-1.5 text-[14px] font-medium">Papel
            <Select name="papel" defaultValue="gestor" className={fieldClass}>
              {ROLE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </label>
          <Button type="submit" className="h-9">Convidar</Button>
        </form>
      </SettingsCard>

      <SettingsCard icon={IconUsers} title={`Equipe (${(members ?? []).length})`} text="Papel de cada pessoa e contas de anúncio que ela pode ver e operar.">
        <ul className="space-y-3">
          {((members ?? []) as Member[]).map((m) => {
            const isSelf = m.user_id === meId;
            return (
              <li key={m.user_id} className="space-y-3 rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">{m.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}</span>
                    <span className="text-[14px] font-semibold">{m.name}{isSelf && <span className="font-normal text-muted-foreground"> (você)</span>}</span>
                    <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] text-primary">{ROLE_OPTIONS.find(([v]) => v === m.role)?.[1]}</span>
                  </span>
                  {!isSelf && (
                    <div className="flex items-center gap-2">
                      <form action={changeRole} className="flex gap-2">
                        <input type="hidden" name="userId" value={m.user_id} />
                        <Select name="papel" defaultValue={m.role} aria-label={`Papel de ${m.name}`} className={cn(fieldClass, "w-auto")}>
                          {ROLE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </Select>
                        <Button type="submit" variant="outline">Mudar papel</Button>
                      </form>
                      <form action={removeMember}>
                        <input type="hidden" name="userId" value={m.user_id} />
                        <Button type="submit" variant="destructive">Remover</Button>
                      </form>
                    </div>
                  )}
                </div>
                {m.role !== "dono" && (
                  <form action={grantAccounts} className="space-y-2 border-t border-border pt-3">
                    <input type="hidden" name="userId" value={m.user_id} />
                    <p className="text-[13px] text-muted-foreground">Contas de anúncio liberadas</p>
                    {accountList.length === 0 && <p className="text-[13px] text-muted-foreground">Nenhuma conta de anúncio importada ainda.</p>}
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {accountList.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-[14px]">
                          <input type="checkbox" name="contas" value={c.id} defaultChecked={grantedByUser.get(m.user_id)?.has(c.id)} />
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

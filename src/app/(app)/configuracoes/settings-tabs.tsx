"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { IconCreditCard, IconUser, IconUsers } from "@/components/icons/tabler";
import { IconPlugConnected } from "@/components/icons/tabler-help";
import { IconBell, IconShield } from "@/components/icons/tabler-settings";
import { IconShieldCheck } from "@/components/icons/tabler-connections";
import { UNAVAILABLE } from "@/components/unavailable";
import { cn } from "@/lib/utils";

// the reference's tab strip, in its order; Equipe is AdsForge's own (owner only). Visual-only screens get the tip.
const TABS = [
  { id: "pagamento", href: "/configuracoes/pagamento", label: "Financeiro", icon: IconCreditCard, off: true },
  { id: "conta", href: "/configuracoes?aba=conta", label: "Conta", icon: IconUser },
  { id: "equipe", href: "/configuracoes?aba=equipe", label: "Equipe", icon: IconUsers, ownerOnly: true },
  { id: "notificacoes", href: "/configuracoes?aba=notificacoes", label: "Notificações", icon: IconBell },
  { id: "protecao", href: "/configuracoes/protecao", label: "Proteção", icon: IconShield },
  { id: "automacao", href: "/configuracoes/automacao", label: "Automação", icon: IconShieldCheck },
  { id: "integracoes", href: "/configuracoes/integracoes", label: "Integrações/MCP", icon: IconPlugConnected },
];

// active tab: the subfolder (planos belongs to Financeiro) or, at the root, ?aba= with the same fallback as the page (Conta)
export function activeTab(path: string, tab: string | null, isOwner: boolean): string {
  const sub = path.split("/")[2];
  if (sub) return sub === "planos" ? "pagamento" : sub;
  return tab === "notificacoes" || (tab === "equipe" && isOwner) ? tab : "conta";
}

export function TabStrip({ isOwner: isOwner, active: active }: { isOwner: boolean; active: string | null }) {
  return (
    <nav aria-label="Seções das configurações" className="flex gap-6 overflow-x-auto">
      {TABS.filter((a) => !a.ownerOnly || isOwner).map((a) => (
        <Link key={a.id} href={a.href} title={a.off ? UNAVAILABLE : undefined} aria-current={active === a.id ? "page" : undefined}
          className={cn("flex cursor-pointer items-center gap-2 border-b-2 py-3 text-sm font-medium whitespace-nowrap transition-colors", active === a.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground")}>
          <a.icon className="size-4" /> {a.label}
        </Link>
      ))}
    </nav>
  );
}

export function SettingsTabs({ isOwner: isOwner }: { isOwner: boolean }) {
  return <TabStrip isOwner={isOwner} active={activeTab(usePathname(), useSearchParams().get("aba"), isOwner)} />;
}

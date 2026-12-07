"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { IconCreditCard, IconUser, IconUsers } from "@/components/icons/tabler";
import { IconPlugConnected } from "@/components/icons/tabler-ajuda";
import { IconBell, IconShield } from "@/components/icons/tabler-configuracoes";
import { IconShieldCheck } from "@/components/icons/tabler-conexoes";
import { INDISPONIVEL } from "@/components/indisponivel";
import { cn } from "@/lib/utils";

// faixa de abas da referência, na ordem dela; Equipe é do AdsForge (só dono). As telas só visuais levam a dica.
const ABAS = [
  { id: "pagamento", href: "/configuracoes/pagamento", label: "Financeiro", icon: IconCreditCard, off: true },
  { id: "conta", href: "/configuracoes?aba=conta", label: "Conta", icon: IconUser },
  { id: "equipe", href: "/configuracoes?aba=equipe", label: "Equipe", icon: IconUsers, dono: true },
  { id: "notificacoes", href: "/configuracoes?aba=notificacoes", label: "Notificações", icon: IconBell },
  { id: "protecao", href: "/configuracoes/protecao", label: "Proteção", icon: IconShield },
  { id: "automacao", href: "/configuracoes/automacao", label: "Automação", icon: IconShieldCheck, off: true },
  { id: "integracoes", href: "/configuracoes/integracoes", label: "Integrações/MCP", icon: IconPlugConnected },
];

// aba ativa: a subpasta (planos fica no Financeiro) ou, na raiz, o ?aba= com o mesmo recuo da página (Conta)
export function abaAtiva(path: string, aba: string | null, dono: boolean): string {
  const sub = path.split("/")[2];
  if (sub) return sub === "planos" ? "pagamento" : sub;
  return aba === "notificacoes" || (aba === "equipe" && dono) ? aba : "conta";
}

export function Faixa({ dono, ativa }: { dono: boolean; ativa: string | null }) {
  return (
    <nav aria-label="Seções das configurações" className="flex gap-6 overflow-x-auto">
      {ABAS.filter((a) => !a.dono || dono).map((a) => (
        <Link key={a.id} href={a.href} title={a.off ? INDISPONIVEL : undefined} aria-current={ativa === a.id ? "page" : undefined}
          className={cn("flex cursor-pointer items-center gap-2 border-b-2 py-3 text-sm font-medium whitespace-nowrap transition-colors", ativa === a.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground")}>
          <a.icon className="size-4" /> {a.label}
        </Link>
      ))}
    </nav>
  );
}

export function Abas({ dono }: { dono: boolean }) {
  return <Faixa dono={dono} ativa={abaAtiva(usePathname(), useSearchParams().get("aba"), dono)} />;
}

import { FolderOpen, Gauge, History, ListChecks, Megaphone, PlugZap, Plus, Settings, SlidersHorizontal, Wallet, FileText, type LucideIcon } from "lucide-react";

export type MenuItem = { label: string; href: string; icon: LucideIcon; primary?: boolean; donoOnly?: boolean };

export const menuItems: MenuItem[] = [
  { label: "Criar campanha", href: "/criar-campanha", icon: Plus, primary: true },
  { label: "Dashboard", href: "/dashboard", icon: Gauge },
  { label: "Conexões", href: "/conexoes", icon: PlugZap },
  { label: "Contas de anúncio", href: "/contas", icon: Wallet },
  { label: "Campanhas", href: "/campanhas", icon: Megaphone },
  { label: "Páginas", href: "/paginas", icon: FileText },
  { label: "Fila", href: "/fila", icon: ListChecks },
  { label: "Biblioteca de mídia", href: "/midia", icon: FolderOpen },
  { label: "Presets", href: "/presets", icon: SlidersHorizontal },
  { label: "Histórico", href: "/historico", icon: History },
  { label: "Configurações", href: "/configuracoes", icon: Settings, donoOnly: true },
];

import { FolderOpen, Gauge, History, ListChecks, Megaphone, PlugZap, Plus, Settings, SlidersHorizontal, Wallet, FileText, type LucideIcon } from "lucide-react";

export type MenuItem = { label: string; href: string; icon: LucideIcon; primary?: boolean; donoOnly?: boolean; section?: string };

// section: título em letra miúda que aparece antes do primeiro item do grupo
export const menuItems: MenuItem[] = [
  { label: "Criar campanha", href: "/criar-campanha", icon: Plus, primary: true },
  { label: "Dashboard", href: "/dashboard", icon: Gauge },
  { label: "Conexões", href: "/conexoes", icon: PlugZap, section: "Contas" },
  { label: "Contas de anúncio", href: "/contas", icon: Wallet, section: "Contas" },
  { label: "Campanhas", href: "/campanhas", icon: Megaphone, section: "Gestão de anúncios" },
  { label: "Páginas", href: "/paginas", icon: FileText, section: "Gestão de anúncios" },
  { label: "Fila", href: "/fila", icon: ListChecks, section: "Gestão de anúncios" },
  { label: "Biblioteca de mídia", href: "/midia", icon: FolderOpen, section: "Gestão de anúncios" },
  { label: "Presets", href: "/presets", icon: SlidersHorizontal, section: "Gestão de anúncios" },
  { label: "Histórico", href: "/historico", icon: History, section: "Relatórios" },
  { label: "Configurações", href: "/configuracoes", icon: Settings, donoOnly: true, section: "Sistema" },
];

import {
  BarChart3, Boxes, CircleHelp, FileText, FolderOpen, Gauge, GraduationCap, History, Loader, Megaphone,
  PlugZap, Plus, Radar, Settings, ShoppingBag, SlidersHorizontal, Target, Wallet, type LucideIcon,
} from "lucide-react";

// section: título em letra miúda antes do primeiro item do grupo
// group: itens seguidos com o mesmo group ficam aninhados num item que abre e fecha
export type MenuItem = { label: string; href: string; icon: LucideIcon; primary?: boolean; donoOnly?: boolean; section?: string; group?: string };

export const MENU_GROUPS: Record<string, LucideIcon> = { Ativos: Boxes };

export const menuItems: MenuItem[] = [
  { label: "Criar Nova Campanha", href: "/criar-campanha", icon: Plus, primary: true },
  { label: "Dashboard", href: "/dashboard", icon: Gauge },
  { label: "Perfis Facebook", href: "/conexoes", icon: PlugZap, section: "Contas" },
  { label: "Contas de Anúncio", href: "/contas", icon: Wallet, section: "Contas", group: "Ativos" },
  { label: "Páginas", href: "/paginas", icon: FileText, section: "Contas", group: "Ativos" },
  { label: "Catálogo", href: "/catalogo", icon: ShoppingBag, section: "Contas", group: "Ativos" },
  { label: "Pixels", href: "/pixels", icon: Radar, section: "Contas", group: "Ativos" },
  { label: "Campanhas", href: "/campanhas", icon: Megaphone, section: "Gestão de Anúncios" },
  { label: "Fila de Processamento", href: "/fila", icon: Loader, section: "Gestão de Anúncios" },
  { label: "Biblioteca de Mídia", href: "/midia", icon: FolderOpen, section: "Gestão de Anúncios" },
  { label: "Públicos", href: "/publicos", icon: Target, section: "Gestão de Anúncios" },
  { label: "Presets", href: "/presets", icon: SlidersHorizontal, section: "Gestão de Anúncios" },
  { label: "Tutoriais", href: "/tutoriais", icon: GraduationCap, section: "Aprendizado" },
  { label: "Central de Ajuda", href: "/ajuda", icon: CircleHelp, section: "Aprendizado" },
  { label: "Métricas", href: "/metricas", icon: BarChart3, section: "Relatórios" },
  { label: "Histórico", href: "/historico", icon: History, section: "Relatórios" },
  { label: "Configurações", href: "/configuracoes", icon: Settings, donoOnly: true, section: "Sistema" },
];


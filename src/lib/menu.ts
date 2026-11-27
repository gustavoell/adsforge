import {
  BarChart3, CircleHelp, FileText, FolderOpen, Gauge, GraduationCap, History, Loader, Megaphone,
  PlugZap, Plus, Radar, Settings, Shield, ShoppingBag, SlidersHorizontal, Target, Wallet, type LucideIcon,
} from "lucide-react";

// section: título em letra miúda antes do primeiro item do grupo
// group: itens seguidos com o mesmo group ficam aninhados num item que abre e fecha
// hidden: tela sem item no menu lateral (abre por outro caminho), mas o título do topo continua vindo daqui
export type MenuItem = { label: string; href: string; icon: LucideIcon; primary?: boolean; donoOnly?: boolean; section?: string; group?: string; hidden?: boolean };

export const MENU_GROUPS: Record<string, LucideIcon> = { "Contingência": Shield };

export const menuItems: MenuItem[] = [
  { label: "Criar Nova Campanha", href: "/criar-campanha", icon: Plus, primary: true },
  { label: "Dashboard", href: "/dashboard", icon: Gauge },
  { label: "Perfis Facebook", href: "/conexoes", icon: PlugZap, section: "Contas" },
  { label: "Contas de Anúncio", href: "/contas", icon: Wallet, section: "Contas", group: "Contingência" },
  { label: "Páginas", href: "/paginas", icon: FileText, section: "Contas", group: "Contingência" },
  { label: "Catálogo", href: "/catalogo", icon: ShoppingBag, section: "Contas", group: "Contingência" },
  { label: "Pixels", href: "/pixels", icon: Radar, section: "Contas", group: "Contingência" },
  { label: "Campanhas", href: "/campanhas", icon: Megaphone, section: "Gestão de Anúncios" },
  { label: "Fila de Processamento", href: "/fila", icon: Loader, section: "Gestão de Anúncios" },
  { label: "Biblioteca de Mídia", href: "/midia", icon: FolderOpen, section: "Gestão de Anúncios" },
  { label: "Públicos", href: "/publicos", icon: Target, section: "Gestão de Anúncios" },
  { label: "Presets", href: "/presets", icon: SlidersHorizontal, section: "Gestão de Anúncios", hidden: true },
  { label: "Tutoriais", href: "/tutoriais", icon: GraduationCap, section: "Aprendizado" },
  { label: "Central de Ajuda", href: "/ajuda", icon: CircleHelp, section: "Aprendizado" },
  { label: "Métricas", href: "/metricas", icon: BarChart3, section: "Relatórios", hidden: true },
  { label: "Histórico", href: "/historico", icon: History, section: "Relatórios", hidden: true },
  { label: "Configurações", href: "/configuracoes", icon: Settings, section: "Sistema", hidden: true },
];


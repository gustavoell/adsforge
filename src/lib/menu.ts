import {
  BarChart3, CircleHelp, FileText, Folder, Gauge, GraduationCap, History, Image as ImageIcon, LoaderCircle,
  Plus, Settings, Shield, ShoppingBag, SlidersHorizontal, Store, Target, Users, type LucideIcon,
} from "lucide-react";
import type { ComponentType } from "react";
import { Facebook } from "@/components/app/facebook-icon";

// section: título em letra miúda antes do primeiro item do grupo
// group: itens seguidos com o mesmo group ficam aninhados num item que abre e fecha
// hidden: tela sem item no menu lateral (abre por outro caminho), mas o título do topo continua vindo daqui
// badge: selo à direita do rótulo (ex.: "Beta"); icon aceita SVG próprio (o lucide não tem ícones de marca)
export type MenuItem = { label: string; href: string; icon: ComponentType<{ className?: string }>; primary?: boolean; donoOnly?: boolean; section?: string; group?: string; hidden?: boolean; badge?: string };

export const MENU_GROUPS: Record<string, LucideIcon> = { "Contingência": Shield };

export const menuItems: MenuItem[] = [
  { label: "Criar Nova Campanha", href: "/criar-campanha", icon: Plus, primary: true },
  { label: "Dashboard", href: "/dashboard", icon: Gauge },
  { label: "Perfis Facebook", href: "/conexoes", icon: Facebook, section: "Contas" },
  { label: "Contas de Anúncio", href: "/contas", icon: Store, section: "Contas", group: "Contingência" },
  { label: "Páginas", href: "/paginas", icon: FileText, section: "Contas", group: "Contingência" },
  { label: "Catálogo", href: "/catalogo", icon: ShoppingBag, section: "Contas", group: "Contingência" },
  { label: "Pixels", href: "/pixels", icon: Target, section: "Contas", group: "Contingência", badge: "Beta" },
  { label: "Campanhas", href: "/campanhas", icon: Folder, section: "Gestão de Anúncios" },
  { label: "Fila de Processamento", href: "/fila", icon: LoaderCircle, section: "Gestão de Anúncios" },
  { label: "Biblioteca de Mídia", href: "/midia", icon: ImageIcon, section: "Gestão de Anúncios" },
  { label: "Públicos", href: "/publicos", icon: Users, section: "Gestão de Anúncios" },
  // único caminho para /presets (Nomes, Textos e Campanha) desde que o menu de preset do assistente ficou igual ao da referência
  { label: "Presets", href: "/presets", icon: SlidersHorizontal, section: "Gestão de Anúncios" },
  { label: "Tutoriais", href: "/tutoriais", icon: GraduationCap, section: "Aprendizado" },
  { label: "Central de Ajuda", href: "/ajuda", icon: CircleHelp, section: "Aprendizado" },
  { label: "Métricas", href: "/metricas", icon: BarChart3, section: "Relatórios", hidden: true },
  { label: "Histórico", href: "/historico", icon: History, section: "Relatórios", hidden: true },
  { label: "Configurações", href: "/configuracoes", icon: Settings, section: "Sistema", hidden: true },
];


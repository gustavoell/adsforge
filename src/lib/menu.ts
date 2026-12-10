import { BarChart3, History, Plus, Settings, SlidersHorizontal } from "lucide-react";
import type { ComponentType } from "react";
import { Facebook } from "@/components/app/facebook-icon";
// ícones Tabler da referência (os lucide que sobraram são de itens sem par ou fora do menu lateral)
import {
  IconBrandPagekit, IconBuildingStore, IconDashboard, IconFolder, IconHelpCircle, IconLoader2, IconPhoto, IconSchool, IconShield,
  IconShoppingBag, IconTarget, IconUsers,
} from "@/components/icons/tabler";
import { IconFileDescription } from "@/components/icons/tabler-relatorios";

// section: título em letra miúda antes do primeiro item do grupo
// group: itens seguidos com o mesmo group ficam aninhados num item que abre e fecha
// hidden: tela sem item no menu lateral (abre por outro caminho), mas o título do topo continua vindo daqui
// badge: selo à direita do rótulo (ex.: "Beta"); icon aceita SVG próprio (o lucide não tem ícones de marca)
// curto: rótulo do trilho de ícones (768–1279px), que só tem ~56px de largura
export type MenuItem = { label: string; href: string; icon: ComponentType<{ className?: string }>; primary?: boolean; donoOnly?: boolean; section?: string; group?: string; hidden?: boolean; badge?: string; curto?: string };

export const MENU_GROUPS: Record<string, ComponentType<{ className?: string }>> = { "Contingência": IconShield };

export const menuItems: MenuItem[] = [
  { label: "Criar Nova Campanha", href: "/criar-campanha", icon: Plus, primary: true },
  { label: "Dashboard", href: "/dashboard", icon: IconDashboard, curto: "Início" },
  { label: "Perfis Facebook", href: "/conexoes", icon: Facebook, section: "Contas", curto: "Perfis" },
  { label: "Contas de Anúncio", href: "/contas", icon: IconBuildingStore, section: "Contas", group: "Contingência", curto: "Contas" },
  { label: "Páginas", href: "/paginas", icon: IconBrandPagekit, section: "Contas", group: "Contingência" },
  { label: "Catálogo", href: "/catalogo", icon: IconShoppingBag, section: "Contas", group: "Contingência" },
  { label: "Pixels", href: "/pixels", icon: IconTarget, section: "Contas", group: "Contingência", badge: "Beta" },
  { label: "Campanhas", href: "/campanhas", icon: IconFolder, section: "Gestão de Anúncios" },
  { label: "Fila de Processamento", href: "/fila", icon: IconLoader2, section: "Gestão de Anúncios", curto: "Fila" },
  { label: "Biblioteca de Mídia", href: "/midia", icon: IconPhoto, section: "Gestão de Anúncios", curto: "Mídia" },
  { label: "Públicos", href: "/publicos", icon: IconUsers, section: "Gestão de Anúncios" },
  // único caminho para /presets (Nomes, Textos e Campanha) desde que o menu de preset do assistente ficou igual ao da referência
  { label: "Presets", href: "/presets", icon: SlidersHorizontal, section: "Gestão de Anúncios" },
  { label: "Tutoriais", href: "/tutoriais", icon: IconSchool, section: "Aprendizado" },
  { label: "Central de Ajuda", href: "/ajuda", icon: IconHelpCircle, section: "Aprendizado", curto: "Ajuda" },
  { label: "Relatórios", href: "/relatorios", icon: IconFileDescription, section: "Relatórios", hidden: true },
  { label: "Métricas", href: "/metricas", icon: BarChart3, section: "Relatórios", hidden: true },
  { label: "Histórico", href: "/historico", icon: History, section: "Relatórios", hidden: true },
  { label: "Configurações", href: "/configuracoes", icon: Settings, section: "Sistema", hidden: true },
];


import { BarChart3, History, Plus, Settings, SlidersHorizontal } from "lucide-react";
import type { ComponentType } from "react";
import { Facebook } from "@/components/app/facebook-icon";
// Tabler icons from the reference (the remaining lucide ones are for items without a match or outside the sidebar)
import {
  IconBrandPagekit, IconBuildingStore, IconDashboard, IconFolder, IconHelpCircle, IconLoader2, IconPhoto, IconSchool, IconShield,
  IconShoppingBag, IconTarget, IconUsers,
} from "@/components/icons/tabler";
import { IconFileDescription } from "@/components/icons/tabler-reports";

// section: small-print title before the group's first item
// group: consecutive items with the same group are nested under an item that expands and collapses
// hidden: screen without a sidebar item (opened some other way), but the top title still comes from here
// badge: badge to the right of the label (e.g. "Beta"); icon accepts a custom SVG (lucide has no brand icons)
// shortLabel: label for the icon rail (768–1279px), which is only ~56px wide
export type MenuItem = { label: string; href: string; icon: ComponentType<{ className?: string }>; primary?: boolean; ownerOnly?: boolean; section?: string; group?: string; hidden?: boolean; badge?: string; shortLabel?: string };

export const MENU_GROUPS: Record<string, ComponentType<{ className?: string }>> = { "Contingência": IconShield };

export const menuItems: MenuItem[] = [
  { label: "Criar Nova Campanha", href: "/criar-campanha", icon: Plus, primary: true },
  { label: "Dashboard", href: "/dashboard", icon: IconDashboard, shortLabel: "Início" },
  { label: "Perfis Facebook", href: "/conexoes", icon: Facebook, section: "Contas", shortLabel: "Perfis" },
  { label: "Contas de Anúncio", href: "/contas", icon: IconBuildingStore, section: "Contas", group: "Contingência", shortLabel: "Contas" },
  { label: "Páginas", href: "/paginas", icon: IconBrandPagekit, section: "Contas", group: "Contingência" },
  { label: "Catálogo", href: "/catalogo", icon: IconShoppingBag, section: "Contas", group: "Contingência" },
  { label: "Pixels", href: "/pixels", icon: IconTarget, section: "Contas", group: "Contingência", badge: "Beta" },
  { label: "Campanhas", href: "/campanhas", icon: IconFolder, section: "Gestão de Anúncios" },
  { label: "Fila de Processamento", href: "/fila", icon: IconLoader2, section: "Gestão de Anúncios", shortLabel: "Fila" },
  { label: "Biblioteca de Mídia", href: "/midia", icon: IconPhoto, section: "Gestão de Anúncios", shortLabel: "Mídia" },
  { label: "Públicos", href: "/publicos", icon: IconUsers, section: "Gestão de Anúncios" },
  // only path to /presets (Nomes, Textos and Campanha) since the wizard's preset menu was made to match the reference
  { label: "Presets", href: "/presets", icon: SlidersHorizontal, section: "Gestão de Anúncios" },
  { label: "Tutoriais", href: "/tutoriais", icon: IconSchool, section: "Aprendizado" },
  { label: "Central de Ajuda", href: "/ajuda", icon: IconHelpCircle, section: "Aprendizado", shortLabel: "Ajuda" },
  { label: "Relatórios", href: "/relatorios", icon: IconFileDescription, section: "Relatórios", hidden: true },
  { label: "Métricas", href: "/metricas", icon: BarChart3, section: "Relatórios", hidden: true },
  { label: "Histórico", href: "/historico", icon: History, section: "Relatórios", hidden: true },
  { label: "Configurações", href: "/configuracoes", icon: Settings, section: "Sistema", hidden: true },
];


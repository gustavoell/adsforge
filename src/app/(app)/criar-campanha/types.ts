import type { TForm } from "@/lib/bulk/plan";
import type { BulkConfig } from "@/lib/bulk/schema";

export type { LanguagesConfig, LanguageTranslation, MetaLocaleCode } from "@/lib/bulk/languages";
export type Draft = Partial<BulkConfig>;
// estado só da tela, guardado dentro do rascunho (o zod descarta ao publicar); semEquivalente: o que "Reutilizar configuração" com outro
// perfil não achou lá (o assistente avisa ao abrir)
export type UI = { groupOf: Record<string, number>; tform: TForm; customTargeting?: string; existingOn?: boolean; leadLocal?: "site"; semEquivalente?: string[] };

export type AccountOpt = {
  id: string; name: string; currency: string | null; fbId: string; connectionId: string | null; block: string | null;
  status: string | null; timezone: string | null; noPayment: boolean;
  lastSyncAt: string | null; // última sincronização da conta (os pixels vêm junto): "Atualizado há …" no Pixel de Conversão
};
export type PageOpt = { id: string; connectionId: string; fbPageId: string; name: string; igId: string | null; igUser: string | null };
export type BlacklistedPageOpt = { id: string; connectionId: string; fbPageId: string; name: string };
export type PagePoolOpt = {
  id: string;
  name: string;
  description: string | null;
  items: {
    pageId: string;
    fbPageId: string;
    name: string;
    connectionId: string;
    canAdvertise: boolean;
    blacklisted: boolean;
    igId: string | null;
    igUser: string | null;
  }[];
};
export type PixelOpt = { adAccountId: string; fbPixelId: string; name: string };
export type MediaOpt = { id: string; name: string; kind: "image" | "video"; thumb: string | null; ready: boolean; width: number | null; height: number | null; sizeBytes: number | null; mimeType: string | null };
export type PresetOpt = { id: string; kind: "campaign" | "naming" | "text" | "targeting"; name: string; data: Record<string, unknown>; createdAt: string };
export type ProtectionOpt = { id: string; name: string; tokenPrefix: string; allowedDomains: string[]; antiClone: boolean; antiSpy: boolean };

// moedaMembro/fusoMembro: Moeda Padrão e Fuso Horário das Configurações do membro (sem moeda = valores na moeda de cada conta)
export type Lookups = {
  accounts: AccountOpt[];
  pages: PageOpt[];
  blacklistedPages: BlacklistedPageOpt[];
  pagePools: PagePoolOpt[];
  pixels: PixelOpt[];
  media: MediaOpt[];
  presets: PresetOpt[];
  protections: ProtectionOpt[];
  moedaMembro: string | null;
  fusoMembro: string;
};
export type StepProps = { cfg: Draft; set: (patch: Draft) => void; ui: UI; setUI: (patch: Partial<UI>) => void; lk: Lookups };

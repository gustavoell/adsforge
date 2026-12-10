"use client";
import { Dialog } from "@base-ui/react/dialog";
import { useState, type ComponentType } from "react";
import { IconBrandFacebook } from "@/components/icons/tabler-connections";
import { IconRocket } from "@/components/icons/tabler-dashboard";
import {
  IconBuildingStore, IconBulb, IconChevronDown, IconExternalLink, IconLayoutGrid, IconListDetails, IconPhoto, IconSchool, IconSettings,
  IconShoppingCart, IconSparkles, IconStack2, IconTarget, IconUsers, IconWand,
} from "@/components/icons/tabler";
import { cn } from "@/lib/utils";

type IconComponent = ComponentType<{ className?: string }>;
export type WhatsNewKind = "novo" | "melhoria";
export type WhatsNewItem = { kind: WhatsNewKind; title: string; text: string };
export type Release = { version: string; date: string; highlights: WhatsNewItem[]; groups: { area: string; icon: IconComponent; items: WhatsNewItem[] }[] };

const added = (title: string, text: string): WhatsNewItem => ({ kind: "novo", title, text });
const improved = (title: string, text: string): WhatsNewItem => ({ kind: "melhoria", title, text });

// taken from git log: one version per delivery day (time of the day's last commit), newest first.
// feat → novo; fix/style/perf/refactor → melhoria; docs/chore are left out
const AREAS = {
  criador: ["Criador de campanha", IconWand], fila: ["Fila", IconStack2], campanhas: ["Campanhas", IconListDetails],
  perfis: ["Perfis Facebook", IconBrandFacebook], contas: ["Contas e Páginas", IconBuildingStore], catalogo: ["Catálogo", IconShoppingCart],
  pixels: ["Pixels", IconTarget], publicos: ["Públicos", IconUsers], midia: ["Biblioteca de Mídia", IconPhoto],
  aprendizado: ["Aprendizado", IconSchool], conta: ["Conta e equipe", IconSettings], geral: ["Geral", IconLayoutGrid],
} as const satisfies Record<string, readonly [string, IconComponent]>;
const group = (a: keyof typeof AREAS, ...items: WhatsNewItem[]) => ({ area: AREAS[a][0], icon: AREAS[a][1], items });

const tutorial = added("Tutorial de conexão", "Passo a passo para conectar um perfil do Facebook, aberto direto da tela de Perfis.");
const editProfile = added("Editar perfil e Atualizar token", "Troque o nome do perfil e renove o token sem precisar removê-lo.");
const bmSignup = added("Cadastro de BM mais robusto", "O portfólio empresarial é conferido antes de salvar, com mensagens de erro mais claras.");
const newIcons = added("Ícones novos", "Todas as telas ganharam o mesmo conjunto de ícones, mais nítidos e consistentes.");
const wizardTweaks = added("Assistente mais ágil", "Novos ajustes de campos, atalhos e estados em todos os passos do criador de campanha.");
const queueCards = added("Cartões da fila renovados", "Progresso, ações e detalhes de cada lote mais fáceis de ler.");
const queueTestRun = added("Fluxo completo de teste", "Rode um lote de ponta a ponta em modo de teste antes de publicar de verdade.");
const compliance = added("Regras da Marketing API", "Envios ajustados às regras da Marketing API da Meta para evitar recusas.");
const animations = added("Cliques e animações", "Botões, menus e janelas respondem com animações curtas e estados de clique.");
const addProfile = added("Janela Adicionar perfil", "Nova janela para adicionar perfis do Facebook em etapas.");
const wizard = added("Criador de campanha", "Assistente em passos para montar campanhas, conjuntos e anúncios em várias contas de uma vez.");
const queue = added("Fila de publicação", "Os lotes são publicados em segundo plano, com progresso, nova tentativa e lixeira.");
const media = added("Biblioteca de mídia", "Envie imagens e vídeos uma vez e use em qualquer campanha.");

export const WHATS_NEW: Release[] = [
  {
    version: "0.6.0", date: "2026-12-01T14:01:50-03:00",
    highlights: [tutorial, editProfile, bmSignup],
    groups: [
      group("perfis", tutorial, editProfile, improved("Nome do Facebook mais rápido", "O nome do perfil no Facebook chega junto com a lista, sem espera extra.")),
      group("contas", bmSignup),
    ],
  },
  {
    version: "0.5.0", date: "2026-11-30T16:28:16-03:00",
    highlights: [newIcons, wizardTweaks, queueCards],
    groups: [
      group("criador", wizardTweaks, improved("Correções da revisão", "Validações e textos do assistente corrigidos.")),
      group("fila", queueCards, improved("Correções da revisão", "Estados e contagens dos lotes corrigidos.")),
      group("publicos", improved("Correções da revisão", "Seleção de públicos mais confiável.")),
      group("geral", newIcons, improved("Teste geral de ponta a ponta", "Correções encontradas ao percorrer o app inteiro.")),
    ],
  },
  {
    version: "0.4.0", date: "2026-11-28T08:04:58-03:00",
    highlights: [queueTestRun],
    groups: [
      group("fila", queueTestRun,
        improved("Barra verde ao concluir", "O lote concluído fica marcado em verde e o recém-publicado abre sozinho."),
        improved("Filtros e abas", "Filtros do tamanho do texto, abas e Expandir respondendo na hora.")),
      group("criador", improved("Passo Anúncios em largura total", "Mais espaço para os cartões de anúncio.")),
    ],
  },
  {
    version: "0.3.0", date: "2026-11-27T22:22:38-03:00",
    highlights: [compliance, animations],
    groups: [
      group("campanhas", compliance),
      group("criador", improved("Passos 1 a 4 revistos", "Cada botão e campo do assistente conferido e alinhado.")),
      group("geral", animations, improved("Medidas de todas as telas", "Espaçamentos, larguras e tamanhos de texto padronizados.")),
    ],
  },
  {
    version: "0.2.0", date: "2026-11-23T10:00:42-03:00",
    highlights: [addProfile],
    groups: [group("perfis", addProfile)],
  },
  {
    version: "0.1.0", date: "2026-11-22T18:42:56-03:00",
    highlights: [wizard, queue, media],
    groups: [
      group("conta", added("Login e equipe", "Entrada por convite, papéis de dono, gestor e visualizador."), added("Configurações", "Abas Conta, Equipe e Notificações.")),
      group("perfis", added("Perfis e usuário do sistema", "Conecte perfis do Facebook ou um usuário do sistema do portfólio.")),
      group("contas", added("Contas, páginas e presets", "Contas de anúncio e páginas sincronizadas, com presets de nome, texto e público."), added("Verificar setup e limpeza em massa", "Confira o setup das contas e limpe anúncios antigos de uma vez.")),
      group("midia", media),
      group("fila", queue),
      group("criador", wizard),
      group("campanhas", added("Campanhas e dashboard", "Campanhas, métricas, dashboard e histórico de atividades.")),
      group("publicos", added("Públicos", "Públicos personalizados prontos para usar nos conjuntos.")),
      group("pixels", added("Compartilhar pixels", "Compartilhe pixels entre contas de anúncio.")),
      group("catalogo", added("Catálogo", "Catálogos de produtos do portfólio.")),
      group("aprendizado", added("Tutoriais e Central de ajuda", "Vídeos e artigos para cada parte do app.")),
    ],
  },
];

const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: "America/Sao_Paulo" });
export const formatReleaseDate = (iso: string) => fmt.format(new Date(iso));

const KindIcon = ({ kind }: { kind: WhatsNewKind }) =>
  kind === "novo" ? <IconRocket className="size-3.5 text-success" /> : <IconBulb className="size-3.5 text-yellow-500" />;

// "Novidades da versão" dialog: trigger in the menu footer; closes with Esc or an outside click (no X, as in the original)
export function WhatsNew() {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState(false);
  const [current, ...previous] = WHATS_NEW;
  const renderGroups = (v: Release) =>
    v.groups.map((g) => {
      const groupKey = `${v.version}-${g.area}`;
      const isOpen = !collapsed[groupKey];
      return (
        <div key={groupKey} className="space-y-0.5">
          <button type="button" aria-expanded={isOpen} onClick={() => setCollapsed((f) => ({ ...f, [groupKey]: isOpen }))}
            className="group sticky -top-px z-10 flex min-h-10 w-full items-center gap-2.5 border-b-2 border-border/60 bg-background px-1 py-2.5 text-left transition-colors hover:bg-muted/30 focus-visible:bg-muted/30 focus-visible:outline-none">
            <g.icon className="size-5 shrink-0 text-muted-foreground" />
            <span className="flex-1 text-base font-semibold tracking-wider text-foreground/85 uppercase">{g.area}</span>
            <span className="shrink-0 font-mono text-xs text-muted-foreground/60">{g.items.length}</span>
            <IconChevronDown className={cn("size-4 text-muted-foreground/60 transition-transform duration-200", isOpen && "rotate-180")} />
          </button>
          <div inert={!isOpen} className={cn("grid transition-[grid-template-rows] duration-200 ease-out", isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
            <div className="overflow-hidden">
              <div className="space-y-0.5 pt-1.5">
                {g.items.map((it) => (
                  <div key={it.title} className="flex min-w-0 gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/30">
                    <div className="mt-0.5 shrink-0"><KindIcon kind={it.kind} /></div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs leading-snug font-medium break-words text-foreground">{it.title}</p>
                      <p className="text-[11px] leading-relaxed break-words text-muted-foreground/85">{it.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    });

  return (
    <Dialog.Root onOpenChange={(o) => { if (!o) setShowAll(false); }}>
      <Dialog.Trigger title="Novidades" className="flex w-full cursor-pointer items-center gap-2 text-xs text-foreground transition-colors hover:text-primary">
        <IconSparkles className="size-3.5" />Novidades
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 grid max-h-[90vh] w-full max-w-[calc(100%-2rem)] -translate-1/2 gap-3 overflow-x-hidden overflow-y-auto rounded-xl border border-border bg-background p-4 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 *:min-w-0 sm:max-w-3xl sm:gap-4 sm:p-6 lg:max-w-4xl">
          <div className="flex flex-col gap-2 text-center sm:text-left">
            <Dialog.Title className="flex min-w-0 flex-wrap items-center gap-2 text-base font-semibold sm:text-lg">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10"><IconSparkles className="size-[18px] text-primary" /></span>
              <span className="min-w-0 truncate">Novidades da versão</span>
              <span className="ml-auto inline-flex rounded-full border border-border bg-background px-2 py-0.5 font-mono text-xs font-medium">v{current.version}</span>
            </Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              Confira o que mudou nesta atualização
              <span className="mt-1 block text-xs text-muted-foreground/70">{formatReleaseDate(current.date)}</span>
            </Dialog.Description>
          </div>
          <div className="my-2 max-h-[50vh] min-w-0 space-y-3 overflow-y-auto pr-1 sm:max-h-[60vh]">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 px-1">
                <IconSparkles className="size-3.5 text-primary" />
                <span className="text-xs font-semibold tracking-wider text-primary uppercase">Destaques</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {current.highlights.map((d) => (
                  <div key={d.title} className="flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-primary/20 bg-primary/5 p-3">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-md bg-primary/10"><IconRocket className="size-4 text-success" /></span>
                      <span className="min-w-0 flex-1 text-sm leading-snug font-semibold break-words">{d.title}</span>
                      <span className="inline-flex shrink-0 items-center rounded border border-success/20 bg-success/10 px-1.5 py-0.5 text-[10px] font-medium text-success">Novo</span>
                    </div>
                    <p className="text-xs leading-relaxed break-words text-muted-foreground/90">{d.text}</p>
                  </div>
                ))}
              </div>
            </div>
            {renderGroups(current)}
            {/* full changelog: the previous versions in the same area (AdsForge has no public changelog site) */}
            {showAll && previous.map((v) => (
              <div key={v.version} className="space-y-3">
                <p className="flex items-baseline gap-2 px-1 pt-4 text-sm font-semibold">v{v.version}<span className="text-xs font-normal text-muted-foreground/70">{formatReleaseDate(v.date)}</span></p>
                {renderGroups(v)}
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            <button type="button" onClick={() => setShowAll((c) => !c)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-0 text-xs font-medium text-muted-foreground underline-offset-4 hover:underline">
              <IconExternalLink className="mr-1 size-3.5" />{showAll ? "Ver só a versão atual" : "Ver changelog completo"}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

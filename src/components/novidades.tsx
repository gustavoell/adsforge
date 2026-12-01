"use client";
import { Dialog } from "@base-ui/react/dialog";
import { useState, type ComponentType } from "react";
import { IconBrandFacebook } from "@/components/icons/tabler-conexoes";
import { IconRocket } from "@/components/icons/tabler-dashboard";
import {
  IconBuildingStore, IconBulb, IconChevronDown, IconExternalLink, IconLayoutGrid, IconListDetails, IconPhoto, IconSchool, IconSettings,
  IconShoppingCart, IconSparkles, IconStack2, IconTarget, IconUsers, IconWand,
} from "@/components/icons/tabler";
import { cn } from "@/lib/utils";

type Icone = ComponentType<{ className?: string }>;
export type Tipo = "novo" | "melhoria";
export type Item = { tipo: Tipo; titulo: string; texto: string };
export type Versao = { versao: string; data: string; destaques: Item[]; grupos: { area: string; icon: Icone; itens: Item[] }[] };

const novo = (titulo: string, texto: string): Item => ({ tipo: "novo", titulo, texto });
const melhoria = (titulo: string, texto: string): Item => ({ tipo: "melhoria", titulo, texto });

// tirado do git log: uma versão por dia de entrega (hora do último commit do dia), a mais nova primeiro.
// feat → novo; fix/style/perf/refactor → melhoria; docs/chore ficam de fora
const A = {
  criador: ["Criador de campanha", IconWand], fila: ["Fila", IconStack2], campanhas: ["Campanhas", IconListDetails],
  perfis: ["Perfis Facebook", IconBrandFacebook], contas: ["Contas e Páginas", IconBuildingStore], catalogo: ["Catálogo", IconShoppingCart],
  pixels: ["Pixels", IconTarget], publicos: ["Públicos", IconUsers], midia: ["Biblioteca de Mídia", IconPhoto],
  aprendizado: ["Aprendizado", IconSchool], conta: ["Conta e equipe", IconSettings], geral: ["Geral", IconLayoutGrid],
} as const satisfies Record<string, readonly [string, Icone]>;
const grupo = (a: keyof typeof A, ...itens: Item[]) => ({ area: A[a][0], icon: A[a][1], itens });

const tutorial = novo("Tutorial de conexão", "Passo a passo para conectar um perfil do Facebook, aberto direto da tela de Perfis.");
const editarPerfil = novo("Editar perfil e Atualizar token", "Troque o nome do perfil e renove o token sem precisar removê-lo.");
const bm = novo("Cadastro de BM mais robusto", "O portfólio empresarial é conferido antes de salvar, com mensagens de erro mais claras.");
const icones = novo("Ícones novos", "Todas as telas ganharam o mesmo conjunto de ícones, mais nítidos e consistentes.");
const ajustesCriador = novo("Assistente mais ágil", "Novos ajustes de campos, atalhos e estados em todos os passos do criador de campanha.");
const ajustesFila = novo("Cartões da fila renovados", "Progresso, ações e detalhes de cada lote mais fáceis de ler.");
const testeFila = novo("Fluxo completo de teste", "Rode um lote de ponta a ponta em modo de teste antes de publicar de verdade.");
const conformidade = novo("Regras da Marketing API", "Envios ajustados às regras da Marketing API da Meta para evitar recusas.");
const animacoes = novo("Cliques e animações", "Botões, menus e janelas respondem com animações curtas e estados de clique.");
const adicionarPerfil = novo("Janela Adicionar perfil", "Nova janela para adicionar perfis do Facebook em etapas.");
const criador = novo("Criador de campanha", "Assistente em passos para montar campanhas, conjuntos e anúncios em várias contas de uma vez.");
const fila = novo("Fila de publicação", "Os lotes são publicados em segundo plano, com progresso, nova tentativa e lixeira.");
const midia = novo("Biblioteca de mídia", "Envie imagens e vídeos uma vez e use em qualquer campanha.");

export const NOVIDADES: Versao[] = [
  {
    versao: "0.6.0", data: "2026-12-01T14:01:50-03:00",
    destaques: [tutorial, editarPerfil, bm],
    grupos: [
      grupo("perfis", tutorial, editarPerfil, melhoria("Nome do Facebook mais rápido", "O nome do perfil no Facebook chega junto com a lista, sem espera extra.")),
      grupo("contas", bm),
    ],
  },
  {
    versao: "0.5.0", data: "2026-11-30T16:28:16-03:00",
    destaques: [icones, ajustesCriador, ajustesFila],
    grupos: [
      grupo("criador", ajustesCriador, melhoria("Correções da revisão", "Validações e textos do assistente corrigidos.")),
      grupo("fila", ajustesFila, melhoria("Correções da revisão", "Estados e contagens dos lotes corrigidos.")),
      grupo("publicos", melhoria("Correções da revisão", "Seleção de públicos mais confiável.")),
      grupo("geral", icones, melhoria("Teste geral de ponta a ponta", "Correções encontradas ao percorrer o app inteiro.")),
    ],
  },
  {
    versao: "0.4.0", data: "2026-11-28T08:04:58-03:00",
    destaques: [testeFila],
    grupos: [
      grupo("fila", testeFila,
        melhoria("Barra verde ao concluir", "O lote concluído fica marcado em verde e o recém-publicado abre sozinho."),
        melhoria("Filtros e abas", "Filtros do tamanho do texto, abas e Expandir respondendo na hora.")),
      grupo("criador", melhoria("Passo Anúncios em largura total", "Mais espaço para os cartões de anúncio.")),
    ],
  },
  {
    versao: "0.3.0", data: "2026-11-27T22:22:38-03:00",
    destaques: [conformidade, animacoes],
    grupos: [
      grupo("campanhas", conformidade),
      grupo("criador", melhoria("Passos 1 a 4 revistos", "Cada botão e campo do assistente conferido e alinhado.")),
      grupo("geral", animacoes, melhoria("Medidas de todas as telas", "Espaçamentos, larguras e tamanhos de texto padronizados.")),
    ],
  },
  {
    versao: "0.2.0", data: "2026-11-23T10:00:42-03:00",
    destaques: [adicionarPerfil],
    grupos: [grupo("perfis", adicionarPerfil)],
  },
  {
    versao: "0.1.0", data: "2026-11-22T18:42:56-03:00",
    destaques: [criador, fila, midia],
    grupos: [
      grupo("conta", novo("Login e equipe", "Entrada por convite, papéis de dono, gestor e visualizador."), novo("Configurações", "Abas Conta, Equipe e Notificações.")),
      grupo("perfis", novo("Perfis e usuário do sistema", "Conecte perfis do Facebook ou um usuário do sistema do portfólio.")),
      grupo("contas", novo("Contas, páginas e presets", "Contas de anúncio e páginas sincronizadas, com presets de nome, texto e público."), novo("Verificar setup e limpeza em massa", "Confira o setup das contas e limpe anúncios antigos de uma vez.")),
      grupo("midia", midia),
      grupo("fila", fila),
      grupo("criador", criador),
      grupo("campanhas", novo("Campanhas e dashboard", "Campanhas, métricas, dashboard e histórico de atividades.")),
      grupo("publicos", novo("Públicos", "Públicos personalizados prontos para usar nos conjuntos.")),
      grupo("pixels", novo("Compartilhar pixels", "Compartilhe pixels entre contas de anúncio.")),
      grupo("catalogo", novo("Catálogo", "Catálogos de produtos do portfólio.")),
      grupo("aprendizado", novo("Tutoriais e Central de ajuda", "Vídeos e artigos para cada parte do app.")),
    ],
  },
];

const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: "America/Sao_Paulo" });
export const dataNovidade = (iso: string) => fmt.format(new Date(iso));

const TipoIcone = ({ tipo }: { tipo: Tipo }) =>
  tipo === "novo" ? <IconRocket className="size-3.5 text-emerald-500" /> : <IconBulb className="size-3.5 text-yellow-500" />;

// janela "Novidades da versão": gatilho no rodapé do menu; fecha com Esc ou clique fora (sem X, como no original)
export function Novidades() {
  const [fechados, setFechados] = useState<Record<string, boolean>>({});
  const [completo, setCompleto] = useState(false);
  const [atual, ...anteriores] = NOVIDADES;
  const grupos = (v: Versao) =>
    v.grupos.map((g) => {
      const chave = `${v.versao}-${g.area}`;
      const aberto = !fechados[chave];
      return (
        <div key={chave} className="space-y-0.5">
          <button type="button" aria-expanded={aberto} onClick={() => setFechados((f) => ({ ...f, [chave]: aberto }))}
            className="group sticky -top-px z-10 flex min-h-10 w-full items-center gap-2.5 border-b-2 border-border/60 bg-background px-1 py-2.5 text-left transition-colors hover:bg-muted/30 focus-visible:bg-muted/30 focus-visible:outline-none">
            <g.icon className="size-5 shrink-0 text-muted-foreground" />
            <span className="flex-1 text-base font-semibold tracking-wider text-foreground/85 uppercase">{g.area}</span>
            <span className="shrink-0 font-mono text-xs text-muted-foreground/60">{g.itens.length}</span>
            <IconChevronDown className={cn("size-4 text-muted-foreground/60 transition-transform duration-200", aberto && "rotate-180")} />
          </button>
          <div inert={!aberto} className={cn("grid transition-[grid-template-rows] duration-200 ease-out", aberto ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
            <div className="overflow-hidden">
              <div className="space-y-0.5 pt-1.5">
                {g.itens.map((it) => (
                  <div key={it.titulo} className="flex min-w-0 gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/30">
                    <div className="mt-0.5 shrink-0"><TipoIcone tipo={it.tipo} /></div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs leading-snug font-medium break-words text-foreground">{it.titulo}</p>
                      <p className="text-[11px] leading-relaxed break-words text-muted-foreground/85">{it.texto}</p>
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
    <Dialog.Root onOpenChange={(o) => { if (!o) setCompleto(false); }}>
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
              <span className="ml-auto inline-flex rounded-full border border-border bg-background px-2 py-0.5 font-mono text-xs font-medium">v{atual.versao}</span>
            </Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              Confira o que mudou nesta atualização
              <span className="mt-1 block text-xs text-muted-foreground/70">{dataNovidade(atual.data)}</span>
            </Dialog.Description>
          </div>
          <div className="my-2 max-h-[50vh] min-w-0 space-y-3 overflow-y-auto pr-1 sm:max-h-[60vh]">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 px-1">
                <IconSparkles className="size-3.5 text-primary" />
                <span className="text-xs font-semibold tracking-wider text-primary uppercase">Destaques</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {atual.destaques.map((d) => (
                  <div key={d.titulo} className="flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-primary/20 bg-primary/5 p-3">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-md bg-primary/10"><IconRocket className="size-4 text-emerald-500" /></span>
                      <span className="min-w-0 flex-1 text-sm leading-snug font-semibold break-words">{d.titulo}</span>
                      <span className="inline-flex shrink-0 items-center rounded border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-500">Novo</span>
                    </div>
                    <p className="text-xs leading-relaxed break-words text-muted-foreground/90">{d.texto}</p>
                  </div>
                ))}
              </div>
            </div>
            {grupos(atual)}
            {/* changelog completo: as versões anteriores na mesma área (o AdsForge não tem site público de changelog) */}
            {completo && anteriores.map((v) => (
              <div key={v.versao} className="space-y-3">
                <p className="flex items-baseline gap-2 px-1 pt-4 text-sm font-semibold">v{v.versao}<span className="text-xs font-normal text-muted-foreground/70">{dataNovidade(v.data)}</span></p>
                {grupos(v)}
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            <button type="button" onClick={() => setCompleto((c) => !c)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-0 text-xs font-medium text-muted-foreground underline-offset-4 hover:underline">
              <IconExternalLink className="mr-1 size-3.5" />{completo ? "Ver só a versão atual" : "Ver changelog completo"}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

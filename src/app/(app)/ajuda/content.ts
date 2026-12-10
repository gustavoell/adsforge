import type { ComponentType } from "react";
import { IconAlertTriangle, IconBuildingStore, IconPhoto, IconSpeakerphone, IconUsers } from "@/components/icons/tabler";
import { IconPlugConnected, IconRocket } from "@/components/icons/tabler-help";

// body: each item is a paragraph; those starting with "- " become list items and "## " becomes a subheading (included in the article's table of contents)
// summary: short sentence shown below the title, on the topic page, in search and in related articles; updatedAt: ISO date
export type Article = { slug: string; title: string; topic: string; summary: string; updatedAt: string; body: string[]; video?: string };
// alert: errors topic, with the icon in red as in the reference
export type Topic = { id: string; title: string; sub: string; icon: ComponentType<{ className?: string }>; alert?: boolean };

// in the order of the equivalent topics in the reference
export const topics: Topic[] = [
  { id: "primeiros-passos", title: "Primeiros passos", sub: "Do login à primeira campanha.", icon: IconRocket },
  { id: "conexoes", title: "Conexão com o Facebook", sub: "Perfil, usuário do sistema e app.", icon: IconPlugConnected },
  { id: "criar", title: "Criar e publicar campanhas", sub: "O assistente de 4 passos.", icon: IconSpeakerphone },
  { id: "ativos", title: "Contas e ativos", sub: "Contas de anúncio, páginas, catálogos e pixels.", icon: IconBuildingStore },
  { id: "fila", title: "Filas e erros do Facebook", sub: "Acompanhe e corrija envios.", icon: IconAlertTriangle, alert: true },
  { id: "relatorios", title: "Conta e equipe", sub: "Métricas, histórico e papéis.", icon: IconUsers },
  { id: "biblioteca", title: "Mídia, públicos e presets", sub: "Reaproveite o que você já montou.", icon: IconPhoto },
];

export const articles: Article[] = [
  { slug: "visao-geral", title: "Conhecer as telas do AdsForge", topic: "primeiros-passos", summary: "O que fica em cada grupo do menu e onde achar cada tela.", updatedAt: "2026-11-30", video: "/tutoriais/visao-geral.webm", body: [
    "O AdsForge cria campanhas do Meta Ads em massa a partir de uma única tela e acompanha o envio até o fim.",
    "## O menu lateral",
    "O menu lateral é dividido em grupos:",
    "- Contas: Perfis e os ativos (contas de anúncio, páginas, catálogos e pixels).",
    "- Gestão de anúncios: Campanhas, Fila de processamento, Biblioteca de mídia, Públicos e Presets.",
    "- Aprendizado: Tutoriais e esta Central de ajuda.",
    "## Telas fora do menu",
    "Métricas abre pelo botão Métricas em Campanhas; o Histórico, pelo Ver todas da Atividade recente no Dashboard e pelo sino do topo; Conta, Equipe (só para o dono) e Notificações ficam no menu do seu nome, no canto do topo.",
    "## Criar campanha",
    "O botão azul Criar campanha, no topo do menu, abre o assistente de criação.",
  ] },
  { slug: "primeira-campanha", title: "Criar sua primeira campanha em 5 passos", topic: "primeiros-passos", summary: "O caminho mais curto do perfil conectado até a campanha publicada.", updatedAt: "2026-11-30", body: [
    "Um caminho curto para sair do zero:",
    "- Conecte uma conexão da Meta em Perfis.",
    "- Confira se suas contas de anúncio, páginas e pixels apareceram nas telas de ativos.",
    "- Envie um criativo para a Biblioteca de mídia (ou envie direto no assistente).",
    "- Clique em Criar campanha e percorra os 4 passos.",
    "- Acompanhe o envio na Fila de processamento.",
    "Por padrão a campanha é publicada pausada, então você pode revisar na Meta antes de gastar qualquer valor.",
  ] },
  { slug: "o-que-e-conexao", title: "O que é uma conexão", topic: "conexoes", summary: "Perfil, usuário do sistema e app: o que cada peça faz e por que o AdsForge precisa delas.", updatedAt: "2026-11-30", body: [
    "Uma conexão é a credencial que permite ao AdsForge falar com a Meta em seu nome. Sem ela, nenhuma conta, página ou pixel aparece e não é possível publicar.",
    "## As três peças",
    "Há três peças que você vai encontrar na tela Perfis:",
    "- Perfil: o perfil pessoal do Facebook que tem acesso aos seus ativos.",
    "- Usuário do sistema: um usuário técnico do Gerenciador de Negócios, ideal para uso contínuo porque o token não depende de uma pessoa logada.",
    "- App: o aplicativo da Meta através do qual as chamadas são feitas.",
    "## Onde fica o token",
    "Os tokens ficam guardados somente no servidor; o navegador nunca recebe esse valor.",
  ] },
  { slug: "conectar-perfil", title: "Conectar um perfil ou usuário do sistema", topic: "conexoes", summary: "Adicione o perfil em Perfis: contas, páginas, catálogos e pixels chegam sozinhos logo depois.", updatedAt: "2026-12-01", body: [
    "Abra Perfis e clique em Adicionar mais Perfis. Escolha como conectar:",
    "- Login do Facebook: você entra no Facebook, libera os acessos pedidos e volta para o AdsForge.",
    "- System User: cole só o token do usuário do sistema. A BM, as contas e as páginas vêm do próprio token, sem precisar informar o ID da BM.",
    "- Facebook App: informe o App ID, o App Secret e um token gerado com esse app.",
    "Ao salvar, o AdsForge sincroniza sozinho as contas de anúncio, páginas, catálogos e pixels liberados para a conexão. Use Sincronizar no cartão do perfil só quando mudar algo na Meta.",
    "Se algo não aparecer, normalmente o ativo não foi compartilhado com o perfil ou usuário do sistema no Gerenciador de Negócios. Compartilhe lá e sincronize de novo.",
  ] },
  { slug: "token-expirado", title: "Token expirado ou conexão com erro", topic: "conexoes", summary: "Por que a conexão para de funcionar e como reconectar sem perder a fila.", updatedAt: "2026-11-30", body: [
    "Se uma conexão mostrar erro, o token pode ter expirado, sido revogado ou perdido permissões. É comum depois de trocar a senha do Facebook ou remover o acesso ao app.",
    "## Como resolver",
    "Gere um novo token (ou reconecte) e atualize a conexão em Perfis. Em seguida sincronize para confirmar que os ativos voltam a aparecer.",
    "## Itens que falharam na fila",
    "Itens já na fila que falharam por causa do token podem ser repetidos depois que a conexão voltar a funcionar.",
  ] },
  { slug: "contas-de-anuncio", title: "Contas de anúncio: o que cada coluna mostra", topic: "ativos", summary: "Nome, status, moeda e conexão de origem de cada conta liberada.", updatedAt: "2026-11-30", body: [
    "A tela Contas de anúncio lista as contas liberadas pelas suas conexões, com nome, status na Meta, moeda e a conexão de origem.",
    "Use a busca e os filtros para achar uma conta específica e o botão Atualizar para puxar a situação mais recente da Meta.",
    "Contas desativadas ou com pendência de pagamento não conseguem publicar anúncios; resolva o problema no Gerenciador de Anúncios antes de criar campanhas nelas.",
  ] },
  { slug: "paginas-catalogos-pixels", title: "Páginas, catálogos e pixels", topic: "ativos", summary: "Onde cada ativo é usado no assistente e o que fazer quando ele não aparece.", updatedAt: "2026-11-30", body: [
    "Cada anúncio precisa de uma página que o represente, e campanhas de conversão precisam de um pixel. As telas Páginas, Catálogo e Pixels mostram o que está disponível por conexão.",
    "- Páginas: escolha qual página assina o anúncio no passo de anúncios.",
    "- Pixels: selecione o pixel e o evento de conversão no passo de conjuntos.",
    "- Catálogo: usado em campanhas de catálogo; confira se o catálogo está ligado à conta.",
    "Se um ativo não aparece nas listas do assistente, sincronize a conexão e verifique o compartilhamento na Meta.",
  ] },
  { slug: "assistente-4-passos", title: "Os 4 passos do assistente de criação", topic: "criar", summary: "Criativos, Campanha, Conjuntos e Anúncios: o que se preenche em cada passo.", updatedAt: "2026-11-30", body: [
    "## Os passos",
    "Criar campanha leva você por quatro passos, sempre nesta ordem:",
    "- Criativos: escolha imagens e vídeos da biblioteca ou envie novos.",
    "- Campanha: nome, objetivo, orçamento e opções gerais.",
    "- Conjuntos: público, localização, posicionamentos, pixel e agendamento.",
    "- Anúncios: página, textos, link e botão de chamada.",
    "## Antes de enviar",
    "Você pode voltar a qualquer passo antes de enviar. Presets preenchem vários campos de uma vez e reduzem o trabalho em lotes grandes.",
  ] },
  { slug: "publicar-pausada", title: "Publicar pausada e ativar depois", topic: "criar", summary: "Revise na Meta antes de gastar e ative quando estiver tudo certo.", updatedAt: "2026-11-30", body: [
    "Por padrão o AdsForge cria tudo com status pausado. Isso evita que uma campanha comece a gastar antes de você conferir textos, públicos e orçamento.",
    "Depois que a fila terminar, abra a campanha na Meta (ou em Campanhas) para revisar e ativar quando estiver tudo certo.",
    "Se preferir publicar já ativa, altere a opção no passo de campanha e confira o resumo antes de enviar.",
  ] },
  { slug: "criar-em-massa", title: "Criar várias campanhas de uma vez", topic: "criar", summary: "Várias contas ou criativos viram um único lote na fila.", updatedAt: "2026-11-30", body: [
    "Ao selecionar várias contas ou vários criativos, o AdsForge monta a combinação e envia tudo como um único lote na fila.",
    "Antes de enviar, o resumo mostra quantas campanhas, conjuntos e anúncios serão criados. Confira o total: um erro de seleção multiplica rápido.",
    "Use nomes padronizados e presets para manter a conta organizada quando o lote for grande.",
  ] },
  { slug: "entender-fila", title: "Entender a fila de processamento", topic: "fila", summary: "O que mostram os contadores, a barra de progresso e o andamento de cada lote.", updatedAt: "2026-11-30", body: [
    "Todo envio vira um lote na Fila de processamento. O painel mostra quatro contadores: Na fila, Processando, Criados e Com falha.",
    "Cada lote exibe uma barra de progresso, o total de itens, quantos tiveram sucesso e quantos falharam, além do andamento por campanhas, conjuntos e anúncios.",
    "A tela atualiza sozinha enquanto há itens em andamento. Lotes parados há muito tempo ficam sinalizados para você investigar.",
  ] },
  { slug: "repetir-falhas", title: "Repetir itens que falharam", topic: "fila", summary: "Ache o erro de cada item, corrija a causa e repita só o que falhou.", updatedAt: "2026-11-30", body: [
    "## Ver o erro",
    "Abra o lote e veja a mensagem de erro de cada item com falha. Os motivos mais comuns são limite de requisições, token expirado, criativo recusado pela Meta e ativo sem permissão.",
    "## Repetir",
    "Corrija a causa e use a ação de repetir: só os itens com falha voltam para a fila, os criados com sucesso não são duplicados.",
    "## Quando o erro continua",
    "Se o mesmo erro persistir, revise o ativo envolvido na tela correspondente (conta, página ou pixel).",
  ] },
  { slug: "lixeira-e-cancelar", title: "Cancelar lotes e usar a lixeira", topic: "fila", summary: "O que acontece ao cancelar um lote e como restaurar da lixeira.", updatedAt: "2026-11-30", body: [
    "Um lote ainda na fila pode ser cancelado. Itens já criados na Meta continuam existindo; cancelar impede apenas os próximos envios.",
    "Lotes que você não precisa mais podem ir para a lixeira e ser restaurados enquanto não forem removidos de vez.",
    "Somente usuários com permissão de escrita (dono ou gestor) executam essas ações.",
  ] },
  { slug: "biblioteca-de-midia", title: "Organizar a biblioteca de mídia", topic: "biblioteca", summary: "Envie imagens e vídeos uma vez e reaproveite em qualquer campanha.", updatedAt: "2026-11-30", body: [
    "A Biblioteca de mídia guarda imagens e vídeos para reutilizar em qualquer campanha. Envie os arquivos uma vez e selecione-os depois no passo de criativos.",
    "Use pastas para separar por produto ou cliente e a busca para achar arquivos pelo nome.",
    "Prefira nomes descritivos: eles ajudam a identificar o criativo na fila e nos relatórios.",
  ] },
  { slug: "publicos", title: "Públicos salvos e personalizados", topic: "biblioteca", summary: "Escolha públicos das suas contas no passo de conjuntos e crie novos.", updatedAt: "2026-11-30", body: [
    "A tela Públicos lista os públicos disponíveis nas suas contas e permite criar novos. Depois, eles podem ser escolhidos no passo de conjuntos.",
    "Atualize a lista quando criar um público diretamente na Meta para que ele apareça no AdsForge.",
    "Públicos muito pequenos podem não entregar; confira o tamanho estimado antes de usar.",
  ] },
  { slug: "presets", title: "Presets: reaproveitar configurações", topic: "biblioteca", summary: "Guarde campos prontos e preencha o assistente de uma vez.", updatedAt: "2026-11-30", body: [
    "Presets guardam conjuntos de campos prontos, como textos, orçamentos, segmentação ou padrões de nomes. Aplique um preset no assistente para preencher tudo de uma vez.",
    "Crie presets para os casos que você repete toda semana. Ao mudar uma regra, edite o preset em vez de refazer cada campanha.",
    "Os valores aplicados continuam editáveis no próprio passo antes do envio.",
  ] },
  { slug: "metricas-e-historico", title: "Métricas e histórico", topic: "relatorios", summary: "Desempenho das campanhas e o registro de quem fez o quê.", updatedAt: "2026-11-30", body: [
    "Métricas reúne os números de desempenho das campanhas, com filtros por conta e período. O Dashboard mostra um resumo rápido.",
    "O Histórico registra quem fez o quê: criações, envios e alterações da equipe. Use-o para saber quem publicou um lote ou quando algo mudou.",
    "Os dados de desempenho vêm da Meta e podem ter pequeno atraso em relação ao Gerenciador de Anúncios.",
  ] },
  { slug: "equipe-e-papeis", title: "Equipe e papéis", topic: "relatorios", summary: "Convide pessoas e dê a cada uma o menor papel necessário.", updatedAt: "2026-11-30", body: [
    "## Papéis",
    "Em Configurações, que só o dono acessa, você convida pessoas e define o papel de cada uma:",
    "- Dono: acesso total, incluindo Configurações e a gestão da equipe.",
    "- Gestor: cria campanhas, usa a fila e altera os dados do dia a dia.",
    "- Visualizador: apenas consulta; não envia nem altera nada.",
    "## Boas práticas",
    "Dê o menor papel necessário para cada pessoa e remova o acesso de quem sair da equipe.",
  ] },
];

export const topicArticles = (id: string) => articles.filter((a) => a.topic === id);
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// AdsForge does not count reads: fixed list in place of the reference's "Mais lidos"
export const mostRead = ["visao-geral", "primeira-campanha", "conectar-perfil", "entender-fila", "repetir-falhas", "token-expirado"].map((s) => articles.find((a) => a.slug === s)!);

const words = (q: string) => norm(q).split(/[^a-z0-9]+/).filter((p) => p.length > 2); // drops "de", "em", "a"…

// search by individual words: 3 points per word in the title, 1 in the summary or body; the 10 most relevant
export function searchArticles(q: string): Article[] {
  const ps = words(q);
  return articles
    .map((a) => {
      const t = norm(a.title), b = norm(`${a.summary} ${a.body.join(" ")}`);
      return { a, n: ps.reduce((s, p) => s + (t.includes(p) ? 3 : 0) + (b.includes(p) ? 1 : 0), 0) };
    })
    .filter((x) => x.n > 0)
    .sort((x, y) => y.n - x.n)
    .slice(0, 10)
    .map((x) => x.a);
}

// excerpt of the text around the first matched word, with "…" at the ends (result card)
export function excerpt(a: Article, q: string, radius = 80): string {
  const ps = words(q);
  const txt = a.body.map((l) => l.replace(/^(- |## )/, "")).join(" ");
  const n = norm(txt);
  const i = Math.min(...ps.map((p) => n.indexOf(p)).filter((x) => x >= 0));
  if (!Number.isFinite(i)) return "";
  const start = Math.max(0, i - radius), end = Math.min(txt.length, i + radius);
  return `${start > 0 ? "…" : ""}${txt.slice(start, end).trim()}${end < txt.length ? "…" : ""}`;
}

// 200 words per minute, at least 1
export const readingMinutes = (a: Article) => Math.max(1, Math.ceil(a.body.join(" ").split(/\s+/).length / 200));

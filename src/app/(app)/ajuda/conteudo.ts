import { BarChart3, Boxes, Compass, FolderOpen, Loader, PlugZap, Rocket, type LucideIcon } from "lucide-react";

// body: cada item é um parágrafo; os que começam com "- " viram itens de lista
export type Artigo = { slug: string; titulo: string; tema: string; body: string[]; video?: string };
export type Tema = { id: string; titulo: string; sub: string; icon: LucideIcon };

export const temas: Tema[] = [
  { id: "primeiros-passos", titulo: "Primeiros passos", sub: "Do login à primeira campanha.", icon: Compass },
  { id: "conexoes", titulo: "Perfis da Meta", sub: "Perfil, usuário do sistema e app.", icon: PlugZap },
  { id: "ativos", titulo: "Contas e ativos", sub: "Contas de anúncio, páginas, catálogos e pixels.", icon: Boxes },
  { id: "criar", titulo: "Criar campanhas", sub: "O assistente de 4 passos.", icon: Rocket },
  { id: "fila", titulo: "Fila de processamento", sub: "Acompanhe e corrija envios.", icon: Loader },
  { id: "biblioteca", titulo: "Mídia, públicos e presets", sub: "Reaproveite o que você já montou.", icon: FolderOpen },
  { id: "relatorios", titulo: "Relatórios e equipe", sub: "Métricas, histórico e papéis.", icon: BarChart3 },
];

export const artigos: Artigo[] = [
  { slug: "visao-geral", titulo: "Conhecer as telas do AdsForge", tema: "primeiros-passos", video: "/tutoriais/visao-geral.webm", body: [
    "O AdsForge cria campanhas do Meta Ads em massa a partir de uma única tela e acompanha o envio até o fim. O menu lateral é dividido em grupos:",
    "- Contas: Perfis e os ativos (contas de anúncio, páginas, catálogos e pixels).",
    "- Gestão de anúncios: Campanhas, Fila de processamento, Biblioteca de mídia, Públicos e Presets.",
    "- Aprendizado: Tutoriais e esta Central de ajuda.",
    "Métricas abre pelo botão Métricas em Campanhas; o Histórico, pelo Ver todas da Atividade recente no Dashboard e pelo sino do topo; Conta, Equipe (só para o dono) e Notificações ficam no menu do seu nome, no canto do topo.",
    "O botão azul Criar campanha, no topo do menu, abre o assistente de criação.",
  ] },
  { slug: "primeira-campanha", titulo: "Criar sua primeira campanha em 5 passos", tema: "primeiros-passos", body: [
    "Um caminho curto para sair do zero:",
    "- Conecte uma conexão da Meta em Perfis.",
    "- Confira se suas contas de anúncio, páginas e pixels apareceram nas telas de ativos.",
    "- Envie um criativo para a Biblioteca de mídia (ou envie direto no assistente).",
    "- Clique em Criar campanha e percorra os 4 passos.",
    "- Acompanhe o envio na Fila de processamento.",
    "Por padrão a campanha é publicada pausada, então você pode revisar na Meta antes de gastar qualquer valor.",
  ] },
  { slug: "o-que-e-conexao", titulo: "O que é uma conexão", tema: "conexoes", body: [
    "Uma conexão é a credencial que permite ao AdsForge falar com a Meta em seu nome. Sem ela, nenhuma conta, página ou pixel aparece e não é possível publicar.",
    "Há três peças que você vai encontrar na tela Perfis:",
    "- Perfil: o perfil pessoal do Facebook que tem acesso aos seus ativos.",
    "- Usuário do sistema: um usuário técnico do Gerenciador de Negócios, ideal para uso contínuo porque o token não depende de uma pessoa logada.",
    "- App: o aplicativo da Meta através do qual as chamadas são feitas.",
    "Os tokens ficam guardados somente no servidor; o navegador nunca recebe esse valor.",
  ] },
  { slug: "conectar-perfil", titulo: "Conectar um perfil ou usuário do sistema", tema: "conexoes", body: [
    "Abra Perfis e adicione um novo perfil. Informe o app e as credenciais pedidas pelo formulário, na ordem das etapas mostradas à esquerda da janela.",
    "Depois de salvar, use a ação de sincronizar: o AdsForge busca as contas de anúncio, páginas, catálogos e pixels liberados para aquela conexão.",
    "Se algo não aparecer, normalmente o ativo não foi compartilhado com o perfil ou usuário do sistema no Gerenciador de Negócios. Compartilhe lá e sincronize de novo.",
  ] },
  { slug: "token-expirado", titulo: "Token expirado ou conexão com erro", tema: "conexoes", body: [
    "Se uma conexão mostrar erro, o token pode ter expirado, sido revogado ou perdido permissões. É comum depois de trocar a senha do Facebook ou remover o acesso ao app.",
    "Gere um novo token (ou reconecte) e atualize a conexão em Perfis. Em seguida sincronize para confirmar que os ativos voltam a aparecer.",
    "Itens já na fila que falharam por causa do token podem ser repetidos depois que a conexão voltar a funcionar.",
  ] },
  { slug: "contas-de-anuncio", titulo: "Contas de anúncio: o que cada coluna mostra", tema: "ativos", body: [
    "A tela Contas de anúncio lista as contas liberadas pelas suas conexões, com nome, status na Meta, moeda e a conexão de origem.",
    "Use a busca e os filtros para achar uma conta específica e o botão Atualizar para puxar a situação mais recente da Meta.",
    "Contas desativadas ou com pendência de pagamento não conseguem publicar anúncios; resolva o problema no Gerenciador de Anúncios antes de criar campanhas nelas.",
  ] },
  { slug: "paginas-catalogos-pixels", titulo: "Páginas, catálogos e pixels", tema: "ativos", body: [
    "Cada anúncio precisa de uma página que o represente, e campanhas de conversão precisam de um pixel. As telas Páginas, Catálogo e Pixels mostram o que está disponível por conexão.",
    "- Páginas: escolha qual página assina o anúncio no passo de anúncios.",
    "- Pixels: selecione o pixel e o evento de conversão no passo de conjuntos.",
    "- Catálogo: usado em campanhas de catálogo; confira se o catálogo está ligado à conta.",
    "Se um ativo não aparece nas listas do assistente, sincronize a conexão e verifique o compartilhamento na Meta.",
  ] },
  { slug: "assistente-4-passos", titulo: "Os 4 passos do assistente de criação", tema: "criar", body: [
    "Criar campanha leva você por quatro passos, sempre nesta ordem:",
    "- Criativos: escolha imagens e vídeos da biblioteca ou envie novos.",
    "- Campanha: nome, objetivo, orçamento e opções gerais.",
    "- Conjuntos: público, localização, posicionamentos, pixel e agendamento.",
    "- Anúncios: página, textos, link e botão de chamada.",
    "Você pode voltar a qualquer passo antes de enviar. Presets preenchem vários campos de uma vez e reduzem o trabalho em lotes grandes.",
  ] },
  { slug: "publicar-pausada", titulo: "Publicar pausada e ativar depois", tema: "criar", body: [
    "Por padrão o AdsForge cria tudo com status pausado. Isso evita que uma campanha comece a gastar antes de você conferir textos, públicos e orçamento.",
    "Depois que a fila terminar, abra a campanha na Meta (ou em Campanhas) para revisar e ativar quando estiver tudo certo.",
    "Se preferir publicar já ativa, altere a opção no passo de campanha e confira o resumo antes de enviar.",
  ] },
  { slug: "criar-em-massa", titulo: "Criar várias campanhas de uma vez", tema: "criar", body: [
    "Ao selecionar várias contas ou vários criativos, o AdsForge monta a combinação e envia tudo como um único lote na fila.",
    "Antes de enviar, o resumo mostra quantas campanhas, conjuntos e anúncios serão criados. Confira o total: um erro de seleção multiplica rápido.",
    "Use nomes padronizados e presets para manter a conta organizada quando o lote for grande.",
  ] },
  { slug: "entender-fila", titulo: "Entender a fila de processamento", tema: "fila", body: [
    "Todo envio vira um lote na Fila de processamento. O painel mostra quatro contadores: Na fila, Processando, Criados e Com falha.",
    "Cada lote exibe uma barra de progresso, o total de itens, quantos tiveram sucesso e quantos falharam, além do andamento por campanhas, conjuntos e anúncios.",
    "A tela atualiza sozinha enquanto há itens em andamento. Lotes parados há muito tempo ficam sinalizados para você investigar.",
  ] },
  { slug: "repetir-falhas", titulo: "Repetir itens que falharam", tema: "fila", body: [
    "Abra o lote e veja a mensagem de erro de cada item com falha. Os motivos mais comuns são limite de requisições, token expirado, criativo recusado pela Meta e ativo sem permissão.",
    "Corrija a causa e use a ação de repetir: só os itens com falha voltam para a fila, os criados com sucesso não são duplicados.",
    "Se o mesmo erro persistir, revise o ativo envolvido na tela correspondente (conta, página ou pixel).",
  ] },
  { slug: "lixeira-e-cancelar", titulo: "Cancelar lotes e usar a lixeira", tema: "fila", body: [
    "Um lote ainda na fila pode ser cancelado. Itens já criados na Meta continuam existindo; cancelar impede apenas os próximos envios.",
    "Lotes que você não precisa mais podem ir para a lixeira e ser restaurados enquanto não forem removidos de vez.",
    "Somente usuários com permissão de escrita (dono ou gestor) executam essas ações.",
  ] },
  { slug: "biblioteca-de-midia", titulo: "Organizar a biblioteca de mídia", tema: "biblioteca", body: [
    "A Biblioteca de mídia guarda imagens e vídeos para reutilizar em qualquer campanha. Envie os arquivos uma vez e selecione-os depois no passo de criativos.",
    "Use pastas para separar por produto ou cliente e a busca para achar arquivos pelo nome.",
    "Prefira nomes descritivos: eles ajudam a identificar o criativo na fila e nos relatórios.",
  ] },
  { slug: "publicos", titulo: "Públicos salvos e personalizados", tema: "biblioteca", body: [
    "A tela Públicos lista os públicos disponíveis nas suas contas e permite criar novos. Depois, eles podem ser escolhidos no passo de conjuntos.",
    "Atualize a lista quando criar um público diretamente na Meta para que ele apareça no AdsForge.",
    "Públicos muito pequenos podem não entregar; confira o tamanho estimado antes de usar.",
  ] },
  { slug: "presets", titulo: "Presets: reaproveitar configurações", tema: "biblioteca", body: [
    "Presets guardam conjuntos de campos prontos, como textos, orçamentos, segmentação ou padrões de nomes. Aplique um preset no assistente para preencher tudo de uma vez.",
    "Crie presets para os casos que você repete toda semana. Ao mudar uma regra, edite o preset em vez de refazer cada campanha.",
    "Os valores aplicados continuam editáveis no próprio passo antes do envio.",
  ] },
  { slug: "metricas-e-historico", titulo: "Métricas e histórico", tema: "relatorios", body: [
    "Métricas reúne os números de desempenho das campanhas, com filtros por conta e período. O Dashboard mostra um resumo rápido.",
    "O Histórico registra quem fez o quê: criações, envios e alterações da equipe. Use-o para saber quem publicou um lote ou quando algo mudou.",
    "Os dados de desempenho vêm da Meta e podem ter pequeno atraso em relação ao Gerenciador de Anúncios.",
  ] },
  { slug: "equipe-e-papeis", titulo: "Equipe e papéis", tema: "relatorios", body: [
    "Em Configurações, que só o dono acessa, você convida pessoas e define o papel de cada uma:",
    "- Dono: acesso total, incluindo Configurações e a gestão da equipe.",
    "- Gestor: cria campanhas, usa a fila e altera os dados do dia a dia.",
    "- Visualizador: apenas consulta; não envia nem altera nada.",
    "Dê o menor papel necessário para cada pessoa e remova o acesso de quem sair da equipe.",
  ] },
];

export const artigosDoTema = (id: string) => artigos.filter((a) => a.tema === id);
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

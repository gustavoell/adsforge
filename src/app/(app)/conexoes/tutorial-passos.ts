// Passos do "Tutorial de conexão" (textos próprios; ordem, caixas e percentuais como na referência, sem os passos de proxy/extensão).
export type Ramo = "system_user" | "app";
export type Link = { label: string; href: string };
export type Passo = {
  id: string;
  pct: number; // "N% concluído" medido na referência
  title: string;
  text: string;
  caixas: string[];
  links?: Link[];
  aviso?: string;
  campo?: "bm" | "perfil"; // nome guardado entre as etapas
  copiar?: (n: { bm: string; perfil: string; origem: string }) => { label: string; valor: string }[];
  permissoes?: boolean;
  final?: boolean;
};

// permissões que o AdsForge pede; as obrigatórias ficam em verde (sem elas a conexão é recusada)
export const PERMISSOES = ["ads_management", "ads_read", "business_management", "catalog_management", "pages_read_engagement", "pages_show_list", "pages_manage_ads", "instagram_basic"];

const DEV: Passo = {
  id: "dev", pct: 20, title: "Crie sua conta de desenvolvedor na Meta",
  text: "O app que liga a Meta ao AdsForge nasce numa conta de desenvolvedor. É grátis e leva um minuto.",
  caixas: ["Entrei em developers.facebook.com com o perfil que administra os anúncios", "Cliquei em Começar e segui o cadastro", "Confirmei o e-mail e o telefone pedidos", "Aceitei os termos da plataforma"],
  links: [{ label: "Abrir developers.facebook.com", href: "https://developers.facebook.com/async/registration" }],
};

const links = ({ origem }: { origem: string }) => [
  { label: "Política de Privacidade", valor: `${origem}/privacidade` },
  { label: "Exclusão de dados", valor: `${origem}/exclusao-de-dados` },
];

export const PASSOS: Record<Ramo, Passo[]> = {
  system_user: [
    DEV,
    {
      id: "antes", pct: 29, title: "Antes de começar", campo: "bm",
      text: "Confira se a BM está pronta. O nome dela entra nos nomes que você vai copiar nos próximos passos.",
      caixas: ["Sou administrador da BM onde ficam as contas de anúncio", "As contas, páginas e pixels estão nessa BM (dela ou compartilhados com ela)", "Tenho acesso total às páginas que vou anunciar"],
      links: [{ label: "Abrir o Business Manager", href: "https://business.facebook.com/settings" }],
    },
    {
      id: "app", pct: 33, title: "Criar o aplicativo",
      text: "Crie um app na Meta e ligue-o à sua BM. Use o nome abaixo para achá-lo depois.",
      caixas: ["Cliquei em Criar aplicativo", "Dei ao app o nome abaixo", "Escolhi os casos de uso de anúncios, catálogo e páginas", "Liguei o app à minha BM"],
      links: [{ label: "Criar aplicativo", href: "https://developers.facebook.com/apps/creation/" }],
      copiar: ({ bm }) => [{ label: "Nome do aplicativo", valor: `AdsForge ${bm || "BM"}` }],
    },
    {
      id: "dados", pct: 41, title: "Preencher os dados do aplicativo",
      text: "Em Configurações do app › Básico, preencha o que a Meta pede para publicar.",
      caixas: ["Abri Configurações do app › Básico", "Preenchi o e-mail de contato", "Colei o link da Política de Privacidade", "Colei o link de exclusão de dados", "Escolhi uma categoria e salvei"],
      links: [{ label: "Abrir meus apps", href: "https://developers.facebook.com/apps" }],
      copiar: links,
    },
    {
      id: "publicar", pct: 50, title: "Publicar o aplicativo",
      text: "No topo da página do app, troque o modo de Desenvolvimento para Publicado.",
      aviso: "Sem publicar, o app fica em modo de desenvolvimento e os anúncios falham.",
      caixas: ["Mudei o app para Publicado", "Conferi que o selo mostra Publicado"],
      links: [{ label: "Abrir meus apps", href: "https://developers.facebook.com/apps" }],
    },
    {
      id: "usuario", pct: 58, title: "Criar o usuário do sistema",
      text: "Na BM, crie um usuário do sistema para o AdsForge usar.",
      caixas: ["Abri Configurações do negócio › Usuários do sistema", "Cliquei em Adicionar e dei o nome abaixo", "Escolhi a função Administrador"],
      links: [{ label: "Abrir Usuários do sistema", href: "https://business.facebook.com/settings/system-users" }],
      copiar: ({ bm }) => [{ label: "Nome do usuário do sistema", valor: `AdsForge ${bm || "BM"}` }],
    },
    {
      id: "liberar", pct: 66, title: "Liberar contas, páginas e pixels",
      text: "No usuário do sistema, clique em Atribuir ativos. O AdsForge só vê o que você liberar aqui.",
      caixas: ["Liberei as contas de anúncio com controle total", "Liberei as páginas com controle total", "Liberei os pixels com controle total", "Liberei os catálogos com controle total"],
      links: [{ label: "Abrir Usuários do sistema", href: "https://business.facebook.com/settings/system-users" }],
    },
    {
      id: "token", pct: 74, title: "Gerar o token", permissoes: true,
      text: "No usuário do sistema, clique em Gerar token, escolha o app do passo 3 e marque as permissões abaixo.",
      caixas: ["Cliquei em Gerar token", "Escolhi o app criado no passo 3", "Escolhi a validade Nunca", "Marquei as permissões abaixo e copiei o token"],
      links: [{ label: "Abrir Usuários do sistema", href: "https://business.facebook.com/settings/system-users" }],
    },
    { id: "conectar", pct: 87, title: "Conectar no AdsForge", text: "Cole o token, dê um apelido ao perfil e conecte.", caixas: [], final: true },
  ],
  app: [
    DEV,
    {
      id: "app", pct: 31, title: "Criar o aplicativo", campo: "perfil",
      text: "Crie um app na Meta com o perfil que enxerga as contas. Use o nome abaixo para achá-lo depois.",
      caixas: ["Cliquei em Criar aplicativo", "Dei ao app o nome abaixo", "Escolhi os casos de uso de anúncios, catálogo e páginas"],
      links: [{ label: "Criar aplicativo", href: "https://developers.facebook.com/apps/creation/" }],
      copiar: ({ perfil }) => [{ label: "Nome do aplicativo", valor: `AdsForge ${perfil || "Perfil"}` }],
    },
    {
      id: "chaves", pct: 43, title: "Preencher os dados e copiar as chaves",
      text: "Em Configurações do app › Básico, preencha os links abaixo, publique o app e copie o ID do aplicativo e a chave secreta.",
      caixas: ["Preenchi e-mail, Política de Privacidade e exclusão de dados", "Publiquei o app", "Copiei o ID do aplicativo e a chave secreta"],
      links: [{ label: "Abrir meus apps", href: "https://developers.facebook.com/apps" }],
      copiar: links,
    },
    {
      id: "token", pct: 74, title: "Gerar o token", permissoes: true,
      text: "No Explorador da Graph API, escolha o app criado, marque as permissões abaixo e gere o token.",
      caixas: ["Abri o Explorador da Graph API", "Escolhi o app criado", "Marquei as permissões abaixo", "Cliquei em Gerar token de acesso e copiei"],
      links: [{ label: "Abrir o Explorador", href: "https://developers.facebook.com/tools/explorer" }],
    },
    { id: "conectar", pct: 87, title: "Conectar no AdsForge", text: "Cole o ID do aplicativo, a chave secreta e o token, dê um apelido ao perfil e conecte.", caixas: [], final: true },
  ],
};

// boas-vindas (0%) e escolha (13%) vêm antes dos passos do ramo
export const PCT_INICIO = [0, 13];

export function pct(ramo: Ramo | null, passo: number): number {
  if (passo < 2 || !ramo) return PCT_INICIO[Math.min(passo, 1)];
  return PASSOS[ramo][passo - 2]?.pct ?? 100;
}

// só segue com todas as caixas do passo marcadas
export function podeSeguir(p: Passo | undefined, marcadas: Set<string>): boolean {
  return !p || p.caixas.every((_, i) => marcadas.has(`${p.id}:${i}`));
}

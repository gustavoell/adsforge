// Passos do "Tutorial de conexão": textos, caixas e percentuais da referência (o passo de proxy é só visual).
// Nas caixas, "[texto](url)" vira um link que abre em outra aba.
export type Ramo = "system_user" | "app";
export type Campo = { k: "bm" | "perfil"; label: string; placeholder: string; hint: string };
export type Passo = {
  id: string;
  pct: number; // "N% concluído" medido na referência
  title: string;
  text: string;
  caixas: string[];
  campo?: Campo; // nome guardado entre as etapas
  copiar?: { label: string; de: "bm" | "perfil" }; // caixa de copiar com o nome digitado antes
  dados?: boolean; // links da política de privacidade e da exclusão de dados, para copiar
  chaves?: boolean; // ID do aplicativo e chave secreta
  permissoes?: "todas" | "obrigatorias";
  aviso?: string; // alerta amarelo na coluna da direita
  nota?: string; // aviso neutro na coluna da direita
  final?: boolean;
};

// as 6 sem as quais a conexão é recusada (iguais a PERMISSOES_OBRIGATORIAS de lib/meta/erros, conferido no teste)
export const OBRIGATORIAS = ["ads_management", "ads_read", "business_management", "catalog_management", "pages_read_engagement", "pages_show_list"];
// as 14 que a referência manda marcar no usuário do sistema: as outras 8 evitam erro depois
export const PERMISSOES = [
  ...OBRIGATORIAS, "pages_manage_ads", "pages_manage_metadata", "pages_manage_posts", "pages_manage_engagement",
  "instagram_basic", "instagram_manage_insights", "instagram_content_publish", "read_insights",
];

const DEV: Passo = {
  id: "dev", pct: 20, title: "Crie sua conta de desenvolvedor na Meta",
  text: "A Meta só deixa criar o aplicativo de quem tem conta de desenvolvedor. É grátis e leva poucos minutos. Se você já tem uma, é só marcar as caixas abaixo e seguir.",
  caixas: [
    "Com o Facebook aberto neste navegador, abra a [página de cadastro de desenvolvedor da Meta](https://developers.facebook.com/async/registration).",
    "Avance e aceite os termos da Meta.",
    "Informe o seu telefone e o seu e-mail e digite os códigos que a Meta enviar para cada um.",
    "Escolha a ocupação que mais combina com você e conclua o cadastro.",
  ],
};
const APPS = "https://developers.facebook.com/apps";
const CRIAR_APP = "https://developers.facebook.com/apps/creation/";
const USUARIOS = "https://business.facebook.com/settings/system-users";
const PUBLICAR = (pct: number): Passo => ({
  id: "publicar", pct, title: "Publicar o aplicativo", text: "Sem isso, o aplicativo não funciona.",
  caixas: [
    `[Abra seus aplicativos](${APPS}) e entre no que você criou.`,
    "No menu da esquerda, clique em Publicar (em inglês, Publish) e depois no botão azul Publicar, embaixo à direita. Se o painel mostrar no topo a chave do modo do aplicativo, mude para o modo publicado (em inglês, Live).",
  ],
});
const FINAL = (pct: number): Passo => ({ id: "conectar", pct, title: "Conectar no AdsForge", text: "Cole o token e conecte.", caixas: [], final: true });

export const PASSOS: Record<Ramo, Passo[]> = {
  system_user: [
    DEV,
    {
      id: "antes", pct: 29, title: "Antes de começar", text: "Use a BM onde estão suas contas de anúncio.",
      caixas: ["Entre no Facebook com o perfil que acessa essa BM.", "Confira se seu perfil é administrador da BM, e não só funcionário.", "Escreva o nome da BM no campo abaixo."],
      campo: { k: "bm", label: "Nome da sua BM", placeholder: "Exemplo: Loja do Marcos", hint: "Você vai usar esse nome nos próximos passos." },
    },
    {
      id: "app", pct: 33, title: "Criar o aplicativo", text: "Crie um aplicativo no Facebook. Só o básico.",
      caixas: [`[Abra a criação de aplicativo](${CRIAR_APP}) no Facebook.`, "Use o nome da BM como nome do aplicativo.", "Em casos de uso, marque anúncios, catálogo e páginas.", "Termine a criação e volte aqui."],
      copiar: { label: "Nome para o aplicativo", de: "bm" },
    },
    {
      id: "dados", pct: 41, title: "Preencher os dados do aplicativo", text: "O Facebook exige esses dados.",
      caixas: ["Clique em App settings e depois em Basic.", "Use estes dados para preencher a tela.", "Cole o link da política de privacidade. Em exclusão de dados, cole o link de exclusão.", "Escolha uma categoria e coloque uma foto.", "Clique em Salvar alterações."],
      dados: true,
    },
    PUBLICAR(50),
    {
      id: "usuario", pct: 58, title: "Criar o usuário do sistema", text: "É o acesso que o AdsForge vai usar.",
      caixas: [`[Abra os usuários do sistema](${USUARIOS}).`, "Clique em Adicionar e use o nome da BM.", "Escolha a função Administrador."],
      copiar: { label: "Nome para usar neste passo", de: "bm" },
    },
    {
      id: "liberar", pct: 66, title: "Liberar contas, páginas e pixels", text: "O AdsForge só vê o que você liberar aqui.",
      caixas: [`[Abra os usuários do sistema](${USUARIOS}) e clique no que você criou.`, "Clique em Adicionar ativos e libere suas contas de anúncio.", "Libere também as páginas, os catálogos e os pixels.", "Em cada um, marque controle total."],
      nota: "O que você não liberar não aparece no AdsForge.",
    },
    {
      id: "token", pct: 74, title: "Gerar o token", text: "Gere o token e marque as permissões.",
      caixas: [`[Abra os usuários do sistema](${USUARIOS}) e clique em Gerar novo token.`, "Escolha o aplicativo que você criou.", "Marque as 14 permissões da lista ao lado.", "Copie o token. Você vai colar na próxima tela."],
      permissoes: "todas", aviso: "Copie antes de fechar. O Facebook não mostra o token de novo.",
    },
    FINAL(87),
  ],
  app: [
    DEV,
    {
      id: "app", pct: 31, title: "Criar o aplicativo", text: "Crie um aplicativo no Facebook. Só o básico.",
      caixas: [`[Abra a criação de aplicativo](${CRIAR_APP}) e use o nome do seu perfil como nome do aplicativo.`, "Em casos de uso, marque anúncios, catálogo e páginas.", "Termine a criação."],
      campo: { k: "perfil", label: "Nome do seu perfil do Facebook", placeholder: "Exemplo: Marcos Silva", hint: "Você vai usar esse nome no aplicativo." },
    },
    {
      id: "chaves", pct: 43, title: "Preencher os dados e copiar as chaves", text: "A chave secreta só aparece depois de salvar os dados.",
      caixas: ["Dentro do aplicativo, clique em App settings e depois em Basic.", "Use estes dados para preencher a tela.", "Preencha política de privacidade, exclusão de dados, categoria e ícone.", "Clique em Salvar alterações.", "Copie o ID do aplicativo e cole abaixo.", "Clique em Mostrar, copie a chave secreta e cole abaixo."],
      dados: true, chaves: true, aviso: "A chave secreta é como uma senha. Não passe para ninguém.",
    },
    PUBLICAR(54),
    {
      id: "token", pct: 66, title: "Gerar o token", text: "O token é gerado no Explorador da API.",
      caixas: ["[Abra o Explorador da API](https://developers.facebook.com/tools/explorer) e escolha seu aplicativo.", "Em Permissões, marque as 6 da lista ao lado.", "Clique em Gerar token de acesso e confirme no Facebook.", "Copie o token. Você vai colar na próxima tela."],
      permissoes: "obrigatorias",
    },
    FINAL(83),
  ],
};

// boas-vindas (0%), proxy (7%) e escolha (13%) vêm antes dos passos do ramo
export const PCT_INICIO = [0, 7, 13];
export const INICIO = PCT_INICIO.length; // índice do 1º passo do ramo

export function pct(ramo: Ramo | null, passo: number): number {
  if (passo < INICIO || !ramo) return PCT_INICIO[Math.min(passo, INICIO - 1)];
  return PASSOS[ramo][passo - INICIO]?.pct ?? 100;
}

// só segue com todas as caixas do passo marcadas
export function podeSeguir(p: Passo | undefined, marcadas: Set<string>): boolean {
  return !p || p.caixas.every((_, i) => marcadas.has(`${p.id}:${i}`));
}

// progresso guardado ("Continuar depois") de outra versão do tutorial: não passa do último passo do ramo
export function passoValido(ramo: Ramo | null, passo: number): number {
  if (!ramo) return Math.min(Math.max(passo, 0), INICIO - 1);
  return Math.min(Math.max(passo, 0), INICIO + PASSOS[ramo].length - 1);
}

// "[texto](url)" vira link; o resto fica texto
export function partes(t: string): (string | { label: string; href: string })[] {
  const out: (string | { label: string; href: string })[] = [];
  let i = 0;
  for (const m of t.matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g)) {
    if (m.index > i) out.push(t.slice(i, m.index));
    out.push({ label: m[1], href: m[2] });
    i = m.index + m[0].length;
  }
  if (i < t.length) out.push(t.slice(i));
  return out;
}

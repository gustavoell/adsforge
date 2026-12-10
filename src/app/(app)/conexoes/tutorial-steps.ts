// Steps of the "Tutorial de conexão": texts, boxes and percentages from the reference.
// In the boxes, "[text](url)" becomes a link that opens in another tab.
export type Branch = "system_user" | "app";
export type StepField = { k: "bm" | "perfil"; label: string; placeholder: string; hint: string };
export type Step = {
  id: string;
  pct: number; // "N% concluído" measured on the reference
  title: string;
  text: string;
  checks: string[];
  field?: StepField; // name kept between steps
  copy?: { label: string; from: "bm" | "perfil" }; // copy box with the name typed earlier
  dataLinks?: boolean; // privacy policy and data deletion links, to copy
  appKeys?: boolean; // app ID and secret key
  permissions?: "todas" | "obrigatorias";
  warning?: string; // yellow alert in the right column
  note?: string; // neutral notice in the right column
  final?: boolean;
};

// the 6 without which the connection is refused (same as REQUIRED_PERMISSIONS from lib/meta/errors, checked in the test)
export const TUTORIAL_REQUIRED_PERMISSIONS = ["ads_management", "ads_read", "business_management", "catalog_management", "pages_read_engagement", "pages_show_list"];
// the 14 the reference asks to tick on the system user: the other 8 avoid errors later
export const TUTORIAL_PERMISSIONS = [
  ...TUTORIAL_REQUIRED_PERMISSIONS, "pages_manage_ads", "pages_manage_metadata", "pages_manage_posts", "pages_manage_engagement",
  "instagram_basic", "instagram_manage_insights", "instagram_content_publish", "read_insights",
];

const DEV: Step = {
  id: "dev", pct: 20, title: "Crie sua conta de desenvolvedor na Meta",
  text: "A Meta só deixa criar o aplicativo de quem tem conta de desenvolvedor. É grátis e leva poucos minutos. Se você já tem uma, é só marcar as caixas abaixo e seguir.",
  checks: [
    "Com o Facebook aberto neste navegador, abra a [página de cadastro de desenvolvedor da Meta](https://developers.facebook.com/async/registration).",
    "Avance e aceite os termos da Meta.",
    "Informe o seu telefone e o seu e-mail e digite os códigos que a Meta enviar para cada um.",
    "Escolha a ocupação que mais combina com você e conclua o cadastro.",
  ],
};
const APPS = "https://developers.facebook.com/apps";
const CREATE_APP = "https://developers.facebook.com/apps/creation/";
const USERS = "https://business.facebook.com/settings/system-users";
const PUBLISH = (pct: number): Step => ({
  id: "publicar", pct, title: "Publicar o aplicativo", text: "Sem isso, o aplicativo não funciona.",
  checks: [
    `[Abra seus aplicativos](${APPS}) e entre no que você criou.`,
    "No menu da esquerda, clique em Publicar (em inglês, Publish) e depois no botão azul Publicar, embaixo à direita. Se o painel mostrar no topo a chave do modo do aplicativo, mude para o modo publicado (em inglês, Live).",
  ],
});
const FINAL = (pct: number): Step => ({ id: "conectar", pct, title: "Conectar no AdsForge", text: "Cole o token e conecte.", checks: [], final: true });

export const TUTORIAL_STEPS: Record<Branch, Step[]> = {
  system_user: [
    DEV,
    {
      id: "antes", pct: 29, title: "Antes de começar", text: "Use a BM onde estão suas contas de anúncio.",
      checks: ["Entre no Facebook com o perfil que acessa essa BM.", "Confira se seu perfil é administrador da BM, e não só funcionário.", "Escreva o nome da BM no campo abaixo."],
      field: { k: "bm", label: "Nome da sua BM", placeholder: "Exemplo: Loja do Marcos", hint: "Você vai usar esse nome nos próximos passos." },
    },
    {
      id: "app", pct: 33, title: "Criar o aplicativo", text: "Crie um aplicativo no Facebook. Só o básico.",
      checks: [`[Abra a criação de aplicativo](${CREATE_APP}) no Facebook.`, "Use o nome da BM como nome do aplicativo.", "Em casos de uso, marque anúncios, catálogo e páginas.", "Termine a criação e volte aqui."],
      copy: { label: "Nome para o aplicativo", from: "bm" },
    },
    {
      id: "dados", pct: 41, title: "Preencher os dados do aplicativo", text: "O Facebook exige esses dados.",
      checks: ["Clique em App settings e depois em Basic.", "Use estes dados para preencher a tela.", "Cole o link da política de privacidade. Em exclusão de dados, cole o link de exclusão.", "Escolha uma categoria e coloque uma foto.", "Clique em Salvar alterações."],
      dataLinks: true,
    },
    PUBLISH(50),
    {
      id: "usuario", pct: 58, title: "Criar o usuário do sistema", text: "É o acesso que o AdsForge vai usar.",
      checks: [`[Abra os usuários do sistema](${USERS}).`, "Clique em Adicionar e use o nome da BM.", "Escolha a função Administrador."],
      copy: { label: "Nome para usar neste passo", from: "bm" },
    },
    {
      id: "liberar", pct: 66, title: "Liberar contas, páginas e pixels", text: "O AdsForge só vê o que você liberar aqui.",
      checks: [`[Abra os usuários do sistema](${USERS}) e clique no que você criou.`, "Clique em Adicionar ativos e libere suas contas de anúncio.", "Libere também as páginas, os catálogos e os pixels.", "Em cada um, marque controle total."],
      note: "O que você não liberar não aparece no AdsForge.",
    },
    {
      id: "token", pct: 74, title: "Gerar o token", text: "Gere o token e marque as permissões.",
      checks: [`[Abra os usuários do sistema](${USERS}) e clique em Gerar novo token.`, "Escolha o aplicativo que você criou.", "Marque as 14 permissões da lista ao lado.", "Copie o token. Você vai colar na próxima tela."],
      permissions: "todas", warning: "Copie antes de fechar. O Facebook não mostra o token de novo.",
    },
    FINAL(87),
  ],
  app: [
    DEV,
    {
      id: "app", pct: 31, title: "Criar o aplicativo", text: "Crie um aplicativo no Facebook. Só o básico.",
      checks: [`[Abra a criação de aplicativo](${CREATE_APP}) e use o nome do seu perfil como nome do aplicativo.`, "Em casos de uso, marque anúncios, catálogo e páginas.", "Termine a criação."],
      field: { k: "perfil", label: "Nome do seu perfil do Facebook", placeholder: "Exemplo: Marcos Silva", hint: "Você vai usar esse nome no aplicativo." },
    },
    {
      id: "chaves", pct: 43, title: "Preencher os dados e copiar as chaves", text: "A chave secreta só aparece depois de salvar os dados.",
      checks: ["Dentro do aplicativo, clique em App settings e depois em Basic.", "Use estes dados para preencher a tela.", "Preencha política de privacidade, exclusão de dados, categoria e ícone.", "Clique em Salvar alterações.", "Copie o ID do aplicativo e cole abaixo.", "Clique em Mostrar, copie a chave secreta e cole abaixo."],
      dataLinks: true, appKeys: true, warning: "A chave secreta é como uma senha. Não passe para ninguém.",
    },
    PUBLISH(54),
    {
      id: "token", pct: 66, title: "Gerar o token", text: "O token é gerado no Explorador da API.",
      checks: ["[Abra o Explorador da API](https://developers.facebook.com/tools/explorer) e escolha seu aplicativo.", "Em Permissões, marque as 6 da lista ao lado.", "Clique em Gerar token de acesso e confirme no Facebook.", "Copie o token. Você vai colar na próxima tela."],
      permissions: "obrigatorias",
    },
    FINAL(83),
  ],
};

// welcome (0%), proxy (7%) and choice (13%) come before the branch steps
export const INTRO_PCT = [0, 7, 13];
export const FIRST_BRANCH_STEP = INTRO_PCT.length; // index of the branch's 1st step

export function pct(branch: Branch | null, step: number): number {
  if (step < FIRST_BRANCH_STEP || !branch) return INTRO_PCT[Math.min(step, FIRST_BRANCH_STEP - 1)];
  return TUTORIAL_STEPS[branch][step - FIRST_BRANCH_STEP]?.pct ?? 100;
}

// only proceeds with all the step's boxes ticked
export function canProceed(p: Step | undefined, checked: Set<string>): boolean {
  return !p || p.checks.every((_, i) => checked.has(`${p.id}:${i}`));
}

// saved progress ("Continuar depois") from another tutorial version: does not go past the branch's last step
export function validStep(branch: Branch | null, step: number): number {
  if (!branch) return Math.min(Math.max(step, 0), FIRST_BRANCH_STEP - 1);
  return Math.min(Math.max(step, 0), FIRST_BRANCH_STEP + TUTORIAL_STEPS[branch].length - 1);
}

// "[text](url)" becomes a link; the rest stays text
export function linkParts(t: string): (string | { label: string; href: string })[] {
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

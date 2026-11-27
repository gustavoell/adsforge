import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Política de privacidade · AdsForge" };

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-foreground">{titulo}</h2>
      {children}
    </section>
  );
}

const lista = "list-disc space-y-1 pl-5";

// Pública (lista PUBLIC do proxy): a Meta exige a URL acessível sem login. Descreve o que o código faz de fato.
export default function PrivacidadePage() {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-6 py-10 text-sm leading-relaxed text-muted-foreground">
      <Logo />
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-foreground">Política de privacidade</h1>
        <p>Última atualização: 27 de novembro de 2026</p>
      </header>

      <Secao titulo="1. O que é o AdsForge">
        <p>
          O AdsForge é uma ferramenta interna, usada pela equipe da empresa para criar e gerenciar em massa as campanhas de anúncios da própria empresa no
          Facebook e no Instagram. Ele usa o Login do Facebook e a API de Marketing da Meta. Não é aberto ao público: só entra quem foi convidado pelo
          administrador da equipe.
        </p>
      </Secao>

      <Secao titulo="2. Dados que recebemos da Meta">
        <p>Quando um membro da equipe conecta o perfil do Facebook (em Perfis Facebook), o AdsForge recebe da Meta, com as permissões que a pessoa concede no próprio Facebook:</p>
        <ul className={lista}>
          <li><strong>Perfil:</strong> nome e ID do perfil do Facebook, o token de acesso, a data em que ele expira e a lista de permissões concedidas.</li>
          <li><strong>Portfólios empresariais (Business Managers):</strong> ID e nome.</li>
          <li><strong>Contas de anúncio:</strong> ID, nome, moeda, fuso horário, status, valor gasto, saldo e o resumo da forma de pagamento exibido pela Meta.</li>
          <li><strong>Páginas:</strong> ID, nome, foto, a conta do Instagram ligada a ela (ID e nome de usuário) e se o perfil pode anunciar por ela.</li>
          <li><strong>Pixels:</strong> ID e nome.</li>
          <li><strong>Catálogos de produtos:</strong> ID, nome, quantidade de produtos e pixels ligados. São consultados na hora em que a tela é aberta e não ficam gravados.</li>
          <li><strong>Públicos personalizados:</strong> ID e nome, consultados na hora ao montar um conjunto de anúncios; não ficam gravados.</li>
          <li><strong>Métricas das campanhas</strong> (gasto, impressões, alcance, cliques e resultados): consultadas na hora para as telas de Campanhas e Métricas; não ficam gravadas.</li>
        </ul>
        <p>
          Não pedimos nem recebemos a sua senha do Facebook (o login acontece na página do próprio Facebook) e não temos acesso a mensagens, lista de
          amigos ou publicações do seu perfil pessoal.
        </p>
        <p>
          Também guardamos o que a equipe faz no AdsForge: a configuração das campanhas enviadas à Meta e os IDs que ela devolve, as imagens e os vídeos da
          biblioteca de mídia e um histórico das ações (quem fez, o quê e quando). Para entrar no sistema, cada membro usa e-mail e senha; guardamos o e-mail,
          o nome e o papel de cada um na equipe.
        </p>
      </Secao>

      <Secao titulo="3. Para que usamos">
        <p>Só para operar as contas de anúncio da própria empresa:</p>
        <ul className={lista}>
          <li>mostrar as contas de anúncio, páginas, pixels, catálogos e públicos personalizados que o perfil conectado já pode usar;</li>
          <li>criar campanhas, conjuntos de anúncios e anúncios, e enviar as imagens e os vídeos da biblioteca para as contas;</li>
          <li>pausar, ativar, duplicar, excluir e mudar o orçamento de campanhas, conjuntos e anúncios;</li>
          <li>criar catálogos, ligar pixels a eles e compartilhar pixels com as contas de anúncio e os portfólios escolhidos pela equipe;</li>
          <li>mostrar à equipe os resultados das campanhas.</li>
        </ul>
        <p>Não usamos esses dados para fazer publicidade própria nem para montar perfis de pessoas, não os vendemos e não os usamos para nenhuma outra finalidade.</p>
      </Secao>

      <Secao titulo="4. Como protegemos o token de acesso">
        <p>
          O token de acesso é guardado criptografado (AES-256-GCM) no banco de dados, com uma chave que fica só no servidor. Ele é usado apenas pelo servidor
          do AdsForge para chamar a API da Meta, com as chamadas assinadas pela chave secreta do app, e nunca é enviado ao navegador, nem mesmo para os
          membros da equipe.
        </p>
        <p>
          Dentro do AdsForge, o acesso aos dados depende do papel de cada membro (dono, gestor ou visualizador); quem não é dono só vê as contas de anúncio
          liberadas para ele.
        </p>
      </Secao>

      <Secao titulo="5. Com quem compartilhamos">
        <p>Não vendemos nem alugamos esses dados, e não os compartilhamos com ninguém além de:</p>
        <ul className={lista}>
          <li>os membros convidados da equipe, conforme o papel de cada um;</li>
          <li>a própria Meta, que recebe o que o AdsForge envia para criar e gerenciar os anúncios;</li>
          <li>os provedores de infraestrutura que hospedam o AdsForge (banco de dados e servidores), que só processam os dados para manter o sistema funcionando.</li>
        </ul>
      </Secao>

      <Secao titulo="6. Por quanto tempo guardamos">
        <ul className={lista}>
          <li>Os dados do perfil (nome, ID, token e permissões) ficam guardados enquanto o perfil estiver conectado ao AdsForge.</li>
          <li>Se o token expirar ou o acesso for removido no Facebook, ele deixa de funcionar na hora e o perfil aparece como expirado até ser reconectado ou removido.</li>
          <li>
            Ao remover o perfil em Perfis Facebook, ou ao pedir a exclusão pelo Facebook, apagamos na hora o nome, o ID, o token e as permissões do perfil,
            além dos portfólios e das páginas sincronizados por ele.
          </li>
          <li>
            As contas de anúncio, os pixels, as campanhas criadas e o histórico de ações são registros da empresa e continuam guardados, sem vínculo com o
            perfil removido. Para apagá-los também, fale com o administrador da sua equipe.
          </li>
        </ul>
      </Secao>

      <Secao titulo="7. Seus direitos e a exclusão dos dados">
        <p>
          Você pode pedir a qualquer momento acesso, correção ou exclusão dos seus dados. Veja como apagar os dados do seu perfil do Facebook na página{" "}
          <Link href="/exclusao-de-dados" className="text-primary hover:underline">Exclusão de dados</Link>.
        </p>
      </Secao>

      <Secao titulo="8. Contato">
        <p>Dúvidas sobre esta política ou sobre os seus dados: fale com o administrador da sua equipe.</p>
      </Secao>
    </main>
  );
}

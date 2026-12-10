# Conformidade com a Meta (Marketing API)

Resumo do que o AdsForge faz para seguir as regras da Meta e do que precisa ser configurado
fora do código. Nenhum software garante que uma conta ou BM nunca seja restringida: a Meta
decide principalmente pelo conteúdo dos anúncios, pagamentos e histórico das contas. O que dá
para garantir é que a ferramenta não faz nada proibido e não "força" a API.

## O que o código já faz

- **Segurança do acesso:** todo pedido leva `appsecret_proof`; tokens ficam criptografados no
  banco, só são usados no servidor e nunca aparecem em logs nem no navegador.
- **Limites de uso:** lê os cabeçalhos `x-business-use-case-usage`, `x-ad-account-usage`
  (usa `reset_time_duration`) e `x-app-usage`; a partir de 75% de uso espera antes de continuar.
  Em erro de limite (códigos 4, 17, 32, 613, 80000–80014) espera com recuo exponencial.
- **Vários apps por perfil:** um perfil pode ter mais de um app cadastrado. As chamadas usam o
  app ativo menos usado recentemente; se um app devolve erro de token (`auth`) ou de limite
  (`rate_limit`), ele é marcado e a chamada segue pelo próximo app ativo do perfil.
  **Ponto de atenção:** trocar de app por causa de limite de chamadas reparte o uso entre apps
  em vez de esperar a cota voltar; a Meta pode ver isso como forma de contornar o rate limit.
  A troca por token vencido não tem esse problema.
- **Ritmo:** no máximo 2 itens ao mesmo tempo por conta (6 no total) e 1 segundo entre itens da
  mesma conta (a Meta tem limite por segundo para criar/editar campanha, conjunto e anúncio).
- **Sem insistência:** escrita que pode ter dado certo não é repetida às cegas (confere antes);
  token vencido para os itens daquele perfil; falta de permissão na conta para os itens daquela
  conta; recusa da página (ou de outro ativo do criativo) para os anúncios daquela página na conta,
  sem trocar de página. Isso mantém baixa a taxa de erro do app, que a Meta acompanha.
- **Publica pausado por padrão;** ativar exige confirmação.
- **Campos obrigatórios:** categorias especiais de anúncio (crédito, emprego, moradia, política),
  `is_adset_budget_sharing_enabled` em campanhas sem CBO, `instagram_user_id`, e **DSA**
  (`dsa_beneficiary` e `dsa_payor`) quando a segmentação alcança a União Europeia.
- **Bloqueios antes de publicar:** conta sem conexão, conta desativada/irregular, sem pagamento.
- **Privacidade:** `/privacidade` (política pública), `/exclusao-de-dados` (instruções),
  callbacks `/api/meta/data-deletion` e `/api/meta/deauthorize` com assinatura verificada.
- **Roteamento por proxy próprio (opcional):** permite cadastrar servidores proxy próprios
  (`HTTP`, `HTTPS`, `SOCKS4`, `SOCKS5`) por perfil e ativar bloqueio estrito contra vazamento
  de IP (`block_ip_leak`) sem fallback para o IP do servidor. O AdsForge não fornece proxies
  gerenciados: só usa os que o próprio usuário cadastra. Um proxy de rede só troca o IP das
  chamadas; ele **não impede** a Meta de ligar perfis e contas pela BM, forma de pagamento,
  pixel ou criativos em comum.
- **Páginas:** blacklist manual e pools de páginas com distribuição determinística por anúncio
  ou por conjunto na criação em massa. Páginas na blacklist ou sem permissão para anunciar ficam
  fora; o rodízio não reage a bloqueios (não troca de página quando uma é restringida).
- **Contas Testada/Aquecida:** marcação manual com nota, filtro na fila e campanha de teste
  controlada (`[TESTE]` / `[AQUECIMENTO]`), criada sempre **pausada**.
- **Anúncios rejeitados:** correção manual (texto, criativo, URL) que cria um anúncio novo
  pausado; nada é reenviado automaticamente.
- **Regras automáticas** (`/configuracoes/automacao`): regras oficiais da Meta
  (`/act_{id}/adrules_library`, as mesmas do Gerenciador de Anúncios), criadas a partir de modelos
  — pausar por custo por resultado alto ou gasto sem resultado, aumentar orçamento de conjunto até um
  teto e notificar anúncios reprovados (`NOTIFICATION`). Nascem desativadas salvo escolha explícita;
  nenhuma regra reenvia, reaprova ou troca criativo.
- **Não existe no AdsForge** (proibido pelas políticas da Meta):
  troca de criativo depois de aprovado ("white"/cloaking), ocultação de anúncios da Biblioteca
  de Anúncios, troca automática de reprovados.

## O que configurar no painel da Meta (developers.facebook.com)

1. **App em modo Live** com:
   - Privacy Policy URL: `https://SEU_DOMINIO/privacidade`
   - Data Deletion Callback URL: `https://SEU_DOMINIO/api/meta/data-deletion`
   - Deauthorize Callback URL: `https://SEU_DOMINIO/api/meta/deauthorize`
2. **Quem usa o app:** se só a sua equipe usa, adicione cada pessoa como função do app
   (Desenvolvedor/Testador) — acesso Standard basta. Se pessoas sem função no app forem usar,
   é preciso **Advanced Access** (exige Verificação da Empresa e App Review das permissões).
3. **Verificação da empresa** no Business Manager (recomendada sempre).
4. **Nível da Marketing API:** começa em "Limited"; o "Full" libera bem mais cota e é concedido
   pelo uso (em torno de 500 chamadas em 15 dias com poucos erros — confira no painel).
5. **Permissões pedidas no login:** ads_management, ads_read, business_management,
   pages_show_list, pages_read_engagement, pages_manage_ads, instagram_basic, catalog_management.
   Peça só as que vai usar.
6. **Data Use Checkup** anual, quando a Meta pedir (obrigatório para quem tem Advanced Access).

## Boas práticas para não ter conta/BM restringida

- **Usuário do sistema** (System User) da sua BM é o método que a Meta recomenda para automação
  de servidor; perfis pessoais servem, mas dependem de login, senha e 2FA da pessoa.
- Ative **autenticação em dois fatores** em todos os perfis e exija na BM.
- Não crie contas/BMs novas para contornar restrições — isso é motivo direto de bloqueio.
- Mantenha a forma de pagamento em dia; falha de cobrança derruba conta.
- Respeite as Políticas de Publicidade no conteúdo (texto, imagem, página de destino): a maior
  parte dos bloqueios vem de anúncios reprovados em sequência.
- Cresça o volume aos poucos em contas novas; evite subir centenas de anúncios de uma vez numa
  conta sem histórico (a Meta também limita anúncios "em veiculação ou em análise" por conta).
- Use o **Verificar setup** e **Ver anúncios rejeitados** (menu ⋮ da conta) para corrigir cedo.

Fontes: documentação da Meta para desenvolvedores — Rate Limiting da Marketing API, Ad Set
(campos DSA), Access Levels, Data Deletion Callback e Privacy Policy Expectations.

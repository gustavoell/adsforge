# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Equipe interna de gestores de tráfego que opera muitas contas de anúncio da Meta ao mesmo tempo, com três papéis: `dono` (gerencia perfis, contas, conexões e equipe), `gestor` (cria e altera campanhas) e `visualizador` (só leitura). O trabalho pesado (criação em massa, tabelas de campanhas, páginas e contas) acontece no desktop, inclusive em monitores grandes (até 2560×1440) e monitores em pé (1080×1920). No celular (base iPhone 13, 390×844) e no tablet (Galaxy Tab S6, 800×1280) a equipe **monitora**: acompanha a fila e o dashboard, pausa ou ativa objetos e corrige anúncios rejeitados.

## Product Purpose

Criar campanhas em massa no Meta Ads (Graph API v27.0) a partir de um assistente único, publicar por uma fila com ritmo controlado por conta e acompanhar o resultado (fila, rejeitados, slots por página, métricas, relatórios). O sucesso é publicar centenas de objetos sem duplicar, sem estourar limites da Meta e sem perder o controle do que está no ar.

## Positioning

Ferramenta interna, em pt-BR, feita para a operação de contingência da equipe: vários perfis e apps por conexão com rodízio automático, pools e blacklist de páginas, contas Testada/Aquecida, proxies próprios com bloqueio de vazamento de IP e publicação sempre `PAUSED` por padrão.

## Operating Context

- Sessões longas no desktop com tabelas densas (dezenas de colunas), filtros e seleção em lote.
- O assistente `/criar-campanha` é o fluxo central (campanha → conjuntos → públicos → anúncios → nomenclatura → agendamento).
- A fila (`/fila`) é acompanhada em tempo real; o dashboard resume volume criado, falhas, slots e alertas.
- Uso em celular e tablet para monitorar e agir rápido, não para criar em massa.
- Acesso por servidor MCP (leitura e escrita com escopo) para automações.

## Capabilities and Constraints

- Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn `base-nova` sobre `@base-ui/react`, ícones Tabler/Lucide, `recharts`, `sonner`.
- Tema escuro azul-marinho é o padrão; existe tema claro e "sistema" (`localStorage.tema`).
- Recursos de burla (cloaking, troca pós-aprovação, auto-reaprovação) e cobrança/planos ficam marcados como indisponíveis e não são implementados.
- Toda escrita na Meta passa pela fila do worker; a interface não publica direto.

## Brand Commitments

- Nome **AdsForge**, logotipo com martelo sobre o degradê da marca (rosa `#e0445f` → violeta `#8b5cf6` → azul `#1877f2`).
- Azul Meta `#1877f2` como cor primária de ação; ciano `#00a6e2` como cor de foco/destaque.
- Escuro azul-marinho como identidade padrão. Decisão de 2026-12-09: **evoluir** essa identidade, não substituí-la.
- Toda a interface e os textos em pt-BR.

## Evidence on Hand

- Mapa de funcionalidades e padrões de tela em `docs/mapa-funcionalidades.md`; referência do assistente em `docs/criar-campanha-referencia.md`.
- Não há depoimentos, clientes ou números públicos: não inventar.

## Product Principles

1. Controle antes de velocidade: o estado de cada objeto (na fila, publicado, pausado, falhou) precisa ser legível de relance.
2. Densidade com respiro: telas cheias de dados, mas com hierarquia clara entre o que é ação, o que é status e o que é detalhe.
3. Desktop opera, celular monitora: cada tela funciona em todos os tamanhos, mas o celular prioriza leitura e ações rápidas.
4. Nada some sem aviso: erros da Meta, limites e bloqueios aparecem onde a decisão é tomada.

## Accessibility & Inclusion

Foco visível em toda ação (anel ciano), contraste legível nos dois temas, alvos de toque de pelo menos 44px no celular e respeito a `prefers-reduced-motion`.

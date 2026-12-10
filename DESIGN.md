# Design

Sistema visual v1 do AdsForge (dezembro de 2026): evolução da identidade azul-marinho, não uma troca. Fonte da verdade no Figma **ADSForge** (`Z6S1vRwk7pqAnLTev6qvS2`): páginas *Fundamentos*, *Componentes* e *Telas*. No código, os tokens vivem em `src/app/globals.css`.

## Mundo

Ferramenta de operação (modo *Operate*): densidade com respiro, leitura de relance do estado de cada objeto. A marca aparece em detalhes precisos, não em decoração.

- **Escuro é o padrão**, claro é opção (`localStorage.tema`). Os dois saem dos mesmos tokens.
- **Camadas do escuro:** moldura `#080b17` (`--sidebar`) › tela `#0b0e1d` (`--background`) › cartão `#121628` (`--card`) › elevado `#191e33` (`--popover`, `--muted`). Bordas azuladas em `rgb(163 204 238 / 12%)`.
- **Ação:** `--primary` `#1570ef` (branco sobre ele dá 4,6:1; o azul da marca `#1877f2` fica nos gráficos e no degradê). Foco sempre no anel ciano `--ring` `#00a6e2`.
- **Degradê da marca** (rosa `#e0445f` → violeta `#8b5cf6` → azul `#1877f2`, utilitário `bg-brand`) só no logotipo e no botão **Criar campanha**.

## Tokens

| Papel | Escuro | Claro | Uso |
|---|---|---|---|
| `--foreground` | `#f2f4f8` | `#0b0e1d` | texto principal |
| `--muted-foreground` | `#a9b2c7` | `#46506d` | texto secundário |
| `--subtle-foreground` | `#7c86a0` | `#636b7e` | dicas, legendas (≥4,5:1) |
| `--link` | `#4b95fb` | `#0f5fcf` | links e ícone do item ativo |
| `--success` / `-soft` | `#4ade80` | `#166534` | concluído, publicado |
| `--warning` / `-soft` | `#fbbf24` | `#92400e` | na fila, parcial, atenção |
| `--destructive` / `-soft` | `#ea5153` | `#b42318` | falha, reprovado, excluir |
| `--info` / `-soft` | `#33bdeb` | `#0a6a91` | processando, publicando |
| `--primary-soft` | azul 15% | azul 8% | item ativo, seleção |
| `--chart-1` / `--chart-2` | `#1877f2` / `#1fae5a` | `#1877f2` / `#166534` | séries do gráfico (validadas com `validate_palette`) |

Regras:
- Status sempre como **texto + cor** (selo com fundo `*-soft` e texto no tom). A cor nunca é a única pista.
- Nada de cor fixa em classe (`text-[#4ade80]`, `amber-400`, `border-white/10`): use os tokens acima. `foreground/N` substitui `white/N` porque funciona nos dois temas.
- Elevação declarada uma vez: cartão = borda, sem sombra. Sombra só em popover, menu e diálogo.
- Raios: campo e botão 8px (`rounded-md`), cartão 14px (`rounded-xl`), selos e pílulas `rounded-full`.
- Sem faixa colorida lateral grossa em cartões e alertas; o estado vai no selo.

## Tipografia

Geist Sans (interface) + Geist Mono (IDs da Meta, códigos), via `next/font/google`. Algarismos tabulares em tabelas e em qualquer bloco com `data-numeros`.

| Estilo | Tamanho/linha | Peso |
|---|---|---|
| Display / Métrica | 28/32–36 | 600, tracking −0,02em |
| Título (topo da tela) | 20/28 (16 no celular) | 600 |
| Cabeçalho (cartão) | 16/24 | 600 |
| Corpo / Corpo forte | 14/20 | 400 / 500 |
| Pequeno | 13/18 | 400 |
| Legenda (cabeçalho de tabela, selo) | 12/16 | 500 |
| Seção de menu | 11/16 maiúsculas | 600 |

## Layout responsivo

| Faixa | Navegação | Conteúdo |
|---|---|---|
| < 768px (celular, base 390) | barra inferior: Início, Fila, Campanhas, Contas, Menu (gaveta) | padding 16, uma coluna, tabelas viram cartões (`DataTable` com `mobileCard`), campos de 44px e 16px |
| 768–1279px (tablet, monitor em pé 1080) | trilho de ícones 72px | padding 24 (32 em telas altas) |
| ≥ 1280px | barra lateral 256px (Ctrl/⌘+B recolhe para o trilho) | padding 24 → 32 (`2xl`) → 40 (`3xl`, ≥1920) |

- Breakpoint extra `3xl` = 1920px para monitores QHD (2560): mais colunas, não mais largura de texto.
- Painéis que dependem da largura útil usam **container queries** (`@container`), não só a largura da janela (ex.: Dashboard: alertas primeiro no celular; gráfico + coluna lateral a partir de 1000px; três colunas a partir de 2000px).
- No assistente de criação, a barra inferior dá lugar ao rodapé fixo Voltar/Continuar.

## Movimento

Transições de 150–200ms com ease-out; `prefers-reduced-motion` zera animações e transições (camada base do `globals.css`).

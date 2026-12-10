import type { Metadata } from "next";
import Link from "next/link";
import { ChartColumn, Check, ChevronDown, Info, Repeat, Target, Wallet, type LucideIcon } from "lucide-react";
import { HelpBubble } from "@/components/help-bubble";
import { INDISPONIVEL, SeloIndisponivel } from "@/components/indisponivel";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Parceiros" };

// Portal de parceiros da referência: só o layout, com tudo desligado (ferramenta interna, sem programa de parceiros).
// Nenhum link externo, formulário ou chamada; o único controle ativo é a marca, que volta ao app.
const degrade = "bg-[linear-gradient(115deg,#ea5153,#b565a0_45%,#00a6e2)]";
const textoDegrade = cn(degrade, "bg-clip-text text-transparent");
const cinza = "text-[#8b94a7]";
const borda = "border border-foreground/8";
const cartao = cn("rounded-2xl bg-[#0f1522]", borda);
const quadro = cn("rounded-[20px] bg-[#0f1522] shadow-[0_0_80px_rgba(0,166,226,.06),0_24px_64px_rgba(0,0,0,.5)]", borda);
const off = "cursor-not-allowed opacity-60";
const faixa = "bg-[#0a0f1a]";
const h2 = "text-[40px] leading-[44.8px] font-bold tracking-[-0.03em]";
const h3 = "mb-2.5 text-lg leading-[20.16px] font-bold";
const lead = cn("text-[17px] leading-[27.2px]", cinza);
const mono = "font-mono text-[11px] leading-[17.6px] uppercase";
const caixaIcone = "flex size-11 shrink-0 items-center justify-center rounded-xl border border-info/20 bg-info/10 text-info";
const selo = "inline-flex items-center rounded-full px-2.5 py-[3px] font-mono text-[11px] leading-[17.6px]";
const seloAzul = cn(selo, "bg-info/10 text-info");
// grade técnica do fundo, com o mesmo esmaecimento radial da referência
const gradeTecnica = "pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.04)_1px,transparent_0),linear-gradient(90deg,rgba(255,255,255,.04)_1px,transparent_0)] bg-[size:64px_64px] [mask-image:radial-gradient(70%_60%_at_50%_40%,#000_30%,transparent_75%)]";

// pt-2: na referência o eyebrow inline-flex fica numa linha de 27px, 8px abaixo do topo
const Eyebrow = ({ children, centro }: { children: React.ReactNode; centro?: boolean }) => (
  <p className={cn("mb-5 flex items-center gap-3 pt-2 font-mono text-xs leading-[19.2px] tracking-[0.12em] text-info uppercase", centro && "justify-center")}><span className="h-px w-6 bg-info" />{children}</p>
);
const Secao = ({ id, eyebrow, titulo, apoio, comFaixa, children }: { id: string; eyebrow: string; titulo: React.ReactNode; apoio: string; comFaixa?: boolean; children: React.ReactNode }) => (
  <section id={id} className={cn("py-[104px]", comFaixa && faixa)}>
    <div className="mx-auto max-w-[1140px] px-6">
      <div className="mx-auto mb-14 max-w-[640px] text-center"><Eyebrow centro>{eyebrow}</Eyebrow><h2 className={h2}>{titulo}</h2><p className={cn(lead, "mt-4")}>{apoio}</p></div>
      {children}
    </div>
  </section>
);
const Botao = ({ children, fantasma }: { children: React.ReactNode; fantasma?: boolean }) => (
  <button type="button" disabled title={INDISPONIVEL} className={cn("h-[51px] rounded-xl px-7 font-semibold", off, fantasma ? "border border-border bg-transparent" : cn(degrade, "text-white"))}>{children}</button>
);
const Janela = ({ titulo, className, children }: { titulo: string; className?: string; children: React.ReactNode }) => (
  <div className={cn(quadro, className)}>
    <div className="flex items-center gap-1.5 border-b border-foreground/8 px-4 py-3">
      {[1, 2, 3].map((n) => <i key={n} className="size-2.5 rounded-full bg-foreground/12" />)}
      <span className={cn("ml-2.5 tracking-[0.12em]", mono, cinza)}>{titulo}</span>
    </div>
    <div className="p-6">{children}</div>
  </div>
);
const Desligado = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <span aria-disabled="true" title={INDISPONIVEL} className={cn("cursor-not-allowed", className)}>{children}</span>
);

const NUMEROS = [["—", "comissão sobre cada pagamento do cliente indicado"], ["—", "período de comissão por cliente indicado"], ["—", "valor mínimo para saque dos ganhos"], ["—", "janela de rastreamento de cada clique no link"]];
const PASSOS = [["01", "Cadastro", "Etapa de inscrição no programa de parceiros, com a criação da conta de parceiro, a conferência dos dados e a geração do link exclusivo."], ["02", "Indicação", "Etapa de compartilhamento do link exclusivo com outras pessoas e equipes que anunciam na Meta, por qualquer canal de contato."], ["03", "Comissão", "Etapa de acompanhamento dos ganhos sobre cada pagamento do cliente indicado, com o saldo disponível e o pedido de saque no painel."]];
const RECURSOS: [LucideIcon, string, string][] = [
  [Wallet, "Pagamento", "Forma de recebimento dos ganhos do parceiro, direto na carteira cadastrada."],
  [Repeat, "Comissão recorrente", "Percentual pago sobre cada mensalidade do cliente indicado durante o período."],
  [ChartColumn, "Acompanhamento", "Painel com cliques, conversões, comissões e saques atualizados."],
];
const VANTAGENS: [LucideIcon, string, string, string | null][] = [
  [Repeat, "Comissão recorrente", "Ganho sobre cada pagamento do cliente indicado, durante todo o período do programa, sem precisar indicar de novo.", "Recorrente"],
  [Target, "Produto do programa", "A ferramenta indicada pelo parceiro, voltada ao público que cria e acompanha campanhas na Meta todos os dias, em vários perfis e contas.", null],
  [Wallet, "Saque dos ganhos", "Retirada dos ganhos disponíveis direto na carteira cadastrada no painel, depois do prazo de liberação de cada comissão do programa.", "Pagamento"],
  [ChartColumn, "Painel do parceiro", "Cliques, conversões, comissões e saques reunidos numa única tela, atualizados ao longo do dia, com o histórico de cada cliente indicado e o saldo disponível.", null],
];
const CHECKLIST = ["Cadastro sem taxa de adesão", "Link exclusivo na hora", "Comissão recorrente", "Saque direto na carteira"];
const FAQ = ["Quem pode participar?", "Como funciona a comissão?", "Quando recebo?", "Onde acompanho as indicações?", "Existe valor mínimo?", "Posso indicar minha própria empresa?"];
const RODAPE: [string, string[]][] = [
  ["Programa", ["Como funciona", "Simulador", "Vantagens", "FAQ", "Entrar no painel"]],
  ["AdsForge", ["Site oficial", "Recursos", "Preços", "Status"]],
  ["Suporte e legal", ["Suporte", "Termos de Uso", "Privacidade"]],
];

export default function ParceirosPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex h-[68px] max-w-[1140px] items-center gap-6 px-6">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <Logo />
          <span className={cn("rounded-[6px] border border-border px-2 py-1 font-mono text-[10px] tracking-[0.14em] uppercase", cinza)}>Parceiros</span>
        </Link>
        <nav className="ml-auto hidden items-center gap-7 md:flex">
          {["Como funciona", "Simulador", "Vantagens", "FAQ", "Entrar"].map((l) => <Desligado key={l} className="text-[14.4px] font-medium text-[#8b94a7]/60">{l}</Desligado>)}
        </nav>
        <button type="button" disabled title={INDISPONIVEL} className={cn("ml-auto rounded-[10px] px-[18px] py-2.5 text-sm font-semibold text-white md:ml-0", degrade, off)}>Começar a ganhar</button>
      </header>

      <div role="status" className="mx-4 mt-4 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm lg:mx-auto lg:max-w-[1140px]">
        <SeloIndisponivel />{INDISPONIVEL}: o AdsForge é uma ferramenta interna e não tem programa de parceiros.
      </div>

      <section className="mx-auto grid max-w-[1140px] items-center gap-12 px-6 pt-[148px] pb-24 lg:grid-cols-[544px_1fr]">
        <div className="flex flex-col gap-6">
          <Eyebrow>Programa de parceiros</Eyebrow>
          <h1 className="text-[56px] leading-[1.08] font-extrabold tracking-[-0.03em]">Programa de parceiros <span className={textoDegrade}>do AdsForge</span></h1>
          <p className={cn("max-w-[520px] text-lg leading-[1.6]", cinza)}>Indicações e comissões não se aplicam a uma ferramenta interna.</p>
          <div className="flex flex-wrap gap-3"><Botao>Quero ser parceiro →</Botao><Botao fantasma>Simular ganhos</Botao></div>
          <p className={cn("font-mono text-xs", cinza)}>—</p>
        </div>
        {/* quadro de exemplo: 492×421 na referência (barra de 43 + KPIs + extrato de 3 linhas + rodapé) */}
        <Janela titulo="Painel do parceiro · exemplo" className="w-full max-w-[492px] justify-self-end">
          <div className="mb-5 grid grid-cols-3 gap-3">
            {["Comissões", "Indicações", "Conversão"].map((k) => (
              <div key={k} className={cn("rounded-xl bg-foreground/[.02] px-4 py-3.5", borda)}>
                <p className={cn("font-mono text-[10px] leading-4 tracking-[0.12em] uppercase", cinza)}>{k}</p>
                <p className="mt-1.5 text-2xl leading-[26.4px] font-bold tracking-[-0.02em]">—</p>
              </div>
            ))}
          </div>
          <ul>
            {["Cliente", "Cliente", "Saque"].map((q, n) => (
              <li key={n} className="grid grid-cols-[1fr_auto_auto] items-center gap-3.5 border-t border-foreground/8 py-3 font-mono text-[13px] leading-[20.8px]">
                <span>{q}<small className={cn("mt-0.5 block text-[11px] leading-[17.6px]", cinza)}>—</small></span>
                <span className="font-semibold">—</span>
                <span className={cn(selo, "bg-foreground/5", cinza)}>—</span>
              </li>
            ))}
          </ul>
          <div className={cn("flex items-center justify-between gap-3 border-t border-foreground/8 pt-3.5 text-xs leading-[19.2px]", cinza)}><span>Comissão recorrente</span><span>{INDISPONIVEL}</span></div>
        </Janela>
      </section>

      <div className={faixa}>
        <div className="mx-auto grid max-w-[1140px] grid-cols-2 px-6 md:grid-cols-4">
          {NUMEROS.map(([v, l], i) => (
            <div key={l} className={cn("px-7 py-9", i > 0 && "md:border-l md:border-foreground/8")}>
              <p className="text-[44px] leading-[44px] font-extrabold">{v}</p>
              <p className={cn("mt-2.5 text-sm leading-[20.3px]", cinza)}>{l}</p>
            </div>
          ))}
        </div>
      </div>

      <Secao id="como-funciona" eyebrow="Como funciona" titulo="Três passos" apoio="Do cadastro ao saque, em etapas curtas.">
        <div className="grid gap-5 md:grid-cols-3">
          {PASSOS.map(([n, t, d], i) => (
            <div key={n} className={cn(cartao, "p-7")}>
              <div className="mb-[22px] flex items-center gap-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-foreground/16 bg-[#05070d] font-mono text-[13px] text-info">{n}</span>
                {i < PASSOS.length - 1 && <span className="h-px flex-1 bg-[linear-gradient(90deg,rgba(0,166,226,.5),transparent)]" />}
              </div>
              <h3 className={h3}>{t}</h3>
              <p className={cn("text-[15px] leading-6", cinza)}>{d}</p>
            </div>
          ))}
        </div>
      </Secao>

      {/* Simulador: duas colunas (texto à esquerda, quadro de 565 à direita), como na referência */}
      <section id="simulador" className={cn("py-[104px]", faixa)}>
        <div className="mx-auto grid max-w-[1140px] items-center gap-16 px-6 lg:grid-cols-[463fr_565fr]">
          <div>
            <Eyebrow>Simulador</Eyebrow>
            <h2 className={h2}>Simule seus <br /><span className={textoDegrade}>ganhos</span></h2>
            <p className={cn(lead, "mt-4 mb-8")}>O simulador de comissão da referência não se aplica a uma ferramenta interna: os controles ao lado ficam desligados e nenhum valor é calculado.</p>
            <ul className="flex flex-col gap-[22px]">
              {RECURSOS.map(([Icone, t, d]) => (
                <li key={t} className="flex items-start gap-4">
                  <span className={caixaIcone}><Icone className="size-[22px]" strokeWidth={1.75} /></span>
                  <div><p className="text-base leading-[25.6px] font-semibold">{t}</p><p className={cn("mt-0.5 text-[14.4px] leading-[23.04px]", cinza)}>{d}</p></div>
                </li>
              ))}
            </ul>
          </div>
          <Janela titulo="Simulador de comissão">
            {[["Valor da assinatura", "/mês"], ["Clientes indicados", "clientes"]].map(([l, u]) => (
              <div key={l} className="mb-7">
                <div className="mb-3.5 flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{l}</span>
                  <span className="text-[28px] leading-7 font-bold tracking-[-0.02em]">— <small className={cn("text-sm font-medium", cinza)}>{u}</small></span>
                </div>
                <input type="range" disabled title={INDISPONIVEL} aria-label={l} className={cn("block h-1.5 w-full appearance-none rounded-full bg-foreground/8", off)} />
                <div className={cn("mt-2 flex justify-between font-mono text-[11px] leading-[17.6px]", cinza)}><span>—</span><span>—</span></div>
              </div>
            ))}
            <div className="mt-8 grid grid-cols-2 gap-3">
              {[["Ganho mensal", "estimativa por mês"], ["Ganho anual", "comissão acumulada"]].map(([l, d]) => (
                <div key={l} className={cn("rounded-[14px] bg-foreground/[.02] px-5 py-[18px]", borda)}>
                  <p className={cn("tracking-[0.1em]", mono, cinza)}>{l}</p>
                  <p className="mt-2 text-4xl leading-[38px] font-extrabold">—</p>
                  <p className={cn("mt-1.5 text-xs leading-[19.2px]", cinza)}>{d}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#3ddc84]/18 bg-[#3ddc84]/10 px-4 py-3.5 text-sm leading-[21px]">
              <Info className="size-[18px] shrink-0 text-[#3ddc84]" strokeWidth={1.75} />{INDISPONIVEL}: os controles do simulador ficam desligados e nenhum valor é calculado.
            </p>
          </Janela>
        </div>
      </section>

      <Secao id="vantagens" eyebrow="Vantagens" titulo="Por que participar" apoio="O que a referência oferece aos parceiros do programa, mostrado aqui só como layout, já que o AdsForge não tem programa de parceiros.">
        <div className="grid gap-5 md:grid-cols-2">
          {VANTAGENS.map(([Icone, t, d, s]) => (
            <div key={t} className={cn(cartao, "p-8")}>
              <div className="mb-[22px] flex items-center justify-between gap-3">
                <span className={caixaIcone}><Icone className="size-[22px]" strokeWidth={1.75} /></span>
                {s && <span className={seloAzul}>{s}</span>}
              </div>
              <h3 className={h3}>{t}</h3>
              <p className={cn("text-[15px] leading-6", cinza)}>{d}</p>
            </div>
          ))}
        </div>
      </Secao>

      <Secao id="faq" eyebrow="Dúvidas" titulo="Perguntas frequentes" apoio="As respostas não se aplicam a uma ferramenta interna." comFaixa>
        <div className="mx-auto flex max-w-[760px] flex-col gap-2.5">
          {FAQ.map((q) => (
            <div key={q} className={cn("rounded-xl bg-[#0f1522]", borda)}>
              <button type="button" disabled title={INDISPONIVEL} className={cn("flex w-full items-center justify-between gap-4 px-5 py-[18px] text-left text-base leading-[22.4px] font-semibold", off)}>
                <span>{q}</span><ChevronDown className={cn("size-[18px] shrink-0", cinza)} />
              </button>
            </div>
          ))}
        </div>
      </Secao>

      <section className="relative overflow-hidden py-[104px] text-center">
        <span aria-hidden className={gradeTecnica} />
        <div className="relative mx-auto max-w-[1140px] px-6">
          <Eyebrow centro>Comece agora</Eyebrow>
          <h2 className={h2}>Programa de parceiros</h2>
          <p className={cn(lead, "mx-auto mt-4 max-w-[560px]")}>O cadastro de parceiros da referência não existe no AdsForge; os botões abaixo ficam desligados.</p>
          <ul className="mt-9 mb-10 grid justify-center gap-x-10 gap-y-3.5 text-left sm:grid-cols-[auto_auto]">
            {CHECKLIST.map((c) => <li key={c} className={cn("flex items-center gap-2.5 text-[15px] leading-6", cinza)}><Check className="size-[18px] shrink-0 text-[#3ddc84]" />{c}</li>)}
          </ul>
          <div className="flex flex-wrap justify-center gap-3"><Botao>Criar minha conta de parceiro</Botao><Botao fantasma>Falar com a equipe</Botao></div>
          <p className={cn("mt-5 font-mono text-xs leading-[19.2px]", cinza)}>{INDISPONIVEL}</p>
        </div>
      </section>

      <footer className="border-t border-foreground/8 pt-[72px] pb-10">
        <div className="mx-auto max-w-[1140px] px-6">
          <div className="grid gap-10 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
            <div>
              <div className="flex items-center gap-2.5"><Logo /><span className={cn("rounded-[6px] border border-border px-2 py-1 font-mono text-[10px] tracking-[0.14em] uppercase", cinza)}>Parceiros</span></div>
              <p className={cn("mt-[18px] max-w-[340px] text-sm leading-[23.8px]", cinza)}>O AdsForge é a ferramenta interna de anúncios na Meta. Esta página reproduz só o layout do portal de parceiros da referência.</p>
            </div>
            {RODAPE.map(([c, links]) => (
              <div key={c}>
                <p className={cn("mb-4 tracking-[0.14em]", mono, cinza)}>{c}</p>
                <ul className="flex flex-col gap-2.5 leading-[25.6px]">
                  {links.map((l) => <li key={l}><Desligado className="text-sm leading-[22.4px] text-foreground/60">{l}</Desligado></li>)}
                </ul>
              </div>
            ))}
          </div>
          <div className={cn("mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-foreground/8 pt-6 font-mono text-xs leading-[19.2px]", cinza)}>
            <span>© 2026 AdsForge</span>
            <div className="flex gap-2">
              {[1, 2, 3].map((n) => <Desligado key={n} className={cn("flex size-9 items-center justify-center rounded-[10px] opacity-60", borda)}><i className="size-2 rounded-full bg-foreground/20" /></Desligado>)}
            </div>
          </div>
        </div>
      </footer>
      <HelpBubble name="" />
    </div>
  );
}

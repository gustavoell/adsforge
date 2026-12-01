import type { ComponentType, ReactNode, SVGProps } from "react";
import { IconCalendar, IconChartBar, IconClock, IconInfoCircle } from "@/components/icons/tabler";
import { IconShieldCheck } from "@/components/icons/tabler-conexoes";
import type { Volume as Vol } from "@/lib/meta/setup-rules";
import { cn } from "@/lib/utils";

const TOM = {
  ok: "border-success/20 bg-success/5 text-success",
  aviso: "border-warning/30 bg-warning/5 text-warning",
  perigo: "border-destructive/30 bg-destructive/5 text-destructive",
};
const SUB_BM = { block: "Risco alto de restrição da BM; recomendamos aguardar", warn: "BM recente, cuidado com volume", safe: "BM madura" };
// aaaa-mm-dd (dia de São Paulo, vindo do banco) sem passar por Date, para não trocar de dia pelo fuso
const dia = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// Histórico de volume: mesmo conteúdo na aba de Detalhes ("aba") e na página da conta ("pagina")
export function Volume({ v, variante }: { v: Vol; variante: "aba" | "pagina" }) {
  const pg = variante === "pagina";
  // card da referência (py-6) > p-4; na página o selo fica à direita do rótulo
  const card = "flex flex-col gap-6 rounded-xl border border-border bg-card py-6 shadow-sm";
  const cartao = (Icone: ComponentType<SVGProps<SVGSVGElement>>, rotulo: string, valor: string, sub: string, selo?: ReactNode) => (
    <div className={card}>
      <div className="p-4">
        {pg
          ? <div className="flex items-start justify-between"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Icone className="size-5" /><span>{rotulo}</span></div>{selo}</div>
          : <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground"><Icone className="size-4" /><span>{rotulo}</span>{selo}</div>}
        <div className={cn("font-bold", pg ? "mt-2 text-2xl" : "text-xl")}>{valor}</div>
        <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
      </div>
    </div>
  );
  const selo = v.bmNivel === "block"
    ? <span className="rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">Atenção</span>
    : v.bmNivel === "warn" ? <span className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning">Cuidado</span> : undefined;

  return (
    <div className={pg ? "space-y-6" : "space-y-4 py-2"}>
      <div role={v.faixa.tom === "ok" ? "status" : "alert"} className={cn("flex items-center gap-2 rounded-md border px-3 py-2 text-sm", TOM[v.faixa.tom])}>
        <IconInfoCircle className="size-4 shrink-0" />
        <div>{v.faixa.titulo && <p className="font-medium">{v.faixa.titulo}</p>}<p>{v.faixa.texto}</p></div>
      </div>
      <div className={cn("grid", pg ? "gap-4 md:grid-cols-2" : "gap-3 sm:grid-cols-2")}>
        {cartao(IconChartBar, "Pico histórico", v.pico > 0 ? `${v.pico} ads/dia` : "—", v.picoDia ? `Atingido em ${dia(v.picoDia)}` : "Conta sem histórico")}
        {cartao(IconShieldCheck, "Sugestão de hoje", `até ${v.cap} ads`, v.reason === "normal" ? "2× do seu pico (cap dinâmico)" : "Sugerimos 1-1-1 pra conta nova")}
        {cartao(IconClock, "Último upload", v.diasSemUpload === null ? "nunca" : `há ${plural(v.diasSemUpload, "dia", "dias")}`, v.pausa !== "none" ? `Pausa nível ${v.pausa}` : v.ultimoUpload ? "Atividade recente" : "—")}
        {cartao(IconCalendar, "Idade da BM", v.bmIdade === null ? "desconhecida" : plural(v.bmIdade, "dia", "dias"), v.bmNivel ? SUB_BM[v.bmNivel] : "Sem dado disponível", selo)}
      </div>
      <div className={card}>
        <h3 className={cn("px-6 font-semibold", pg ? "pb-2 text-base" : "pb-4 text-sm")}>Como calculamos a sugestão</h3>
        <div className={cn("px-6 text-muted-foreground", pg ? "space-y-3 text-sm" : "space-y-2 text-xs")}>
          <p>A sugestão do dia é o dobro do maior número de anúncios que o AdsForge publicou nesta conta em um mesmo dia. Anúncios criados fora do AdsForge não entram na conta.</p>
          <p>É só uma referência: o AdsForge não bloqueia nenhuma publicação acima dela.</p>
          <p>Se você passar da sugestão e a conta entregar bem, o pico sobe e a sugestão dos próximos dias acompanha.</p>
          <p>Em BM criada há menos de 7 dias aparece um alerta forte, mas a decisão continua sendo sua.</p>
        </div>
      </div>
    </div>
  );
}

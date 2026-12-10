import type { ComponentType, ReactNode, SVGProps } from "react";
import { IconCalendar, IconChartBar, IconClock, IconInfoCircle } from "@/components/icons/tabler";
import { IconShieldCheck } from "@/components/icons/tabler-connections";
import type { Volume as Vol } from "@/lib/meta/setup-rules";
import { cn } from "@/lib/utils";

const TONE = {
  ok: "border-success/20 bg-success/5 text-success",
  aviso: "border-warning/30 bg-warning/5 text-warning",
  perigo: "border-destructive/30 bg-destructive/5 text-destructive",
};
const BM_SUBTITLES = { block: "Risco alto de restrição da BM; recomendamos aguardar", warn: "BM recente, cuidado com volume", safe: "BM madura" };
// yyyy-mm-dd (São Paulo day, from the database) without going through Date, so the time zone does not shift the day
const day = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Volume history: same content in the Details tab ("aba") and on the account page ("pagina")
export function Volume({ v, variant: variant }: { v: Vol; variant: "aba" | "pagina" }) {
  const pg = variant === "pagina";
  // reference card (py-6) > p-4; on the page the badge sits to the right of the label
  const card = "flex flex-col gap-6 rounded-xl border border-border bg-card py-6";
  const renderCard = (Icon: ComponentType<SVGProps<SVGSVGElement>>, label: string, value: string, sub: string, badge?: ReactNode) => (
    <div className={card}>
      <div className="p-4">
        {pg
          ? <div className="flex items-start justify-between"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="size-5" /><span>{label}</span></div>{badge}</div>
          : <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground"><Icon className="size-4" /><span>{label}</span>{badge}</div>}
        <div className={cn("font-bold", pg ? "mt-2 text-2xl" : "text-xl")}>{value}</div>
        <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
      </div>
    </div>
  );
  const levelBadge = v.bmLevel === "block"
    ? <span className="rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">Atenção</span>
    : v.bmLevel === "warn" ? <span className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning">Cuidado</span> : undefined;

  return (
    <div className={pg ? "space-y-6" : "space-y-4 py-2"}>
      <div role={v.band.tone === "ok" ? "status" : "alert"} className={cn("flex items-center gap-2 rounded-md border px-3 py-2 text-sm", TONE[v.band.tone])}>
        <IconInfoCircle className="size-4 shrink-0" />
        <div>{v.band.title && <p className="font-medium">{v.band.title}</p>}<p>{v.band.text}</p></div>
      </div>
      <div className={cn("grid", pg ? "gap-4 md:grid-cols-2" : "gap-3 sm:grid-cols-2")}>
        {renderCard(IconChartBar, "Pico histórico", v.peak > 0 ? `${v.peak} ads/dia` : "—", v.peakDay ? `Atingido em ${day(v.peakDay)}` : "Conta sem histórico")}
        {renderCard(IconShieldCheck, "Sugestão de hoje", `até ${v.cap} ads`, v.reason === "normal" ? "2× do seu pico (cap dinâmico)" : "Sugerimos 1-1-1 pra conta nova")}
        {renderCard(IconClock, "Último upload", v.daysSinceUpload === null ? "nunca" : `há ${plural(v.daysSinceUpload, "dia", "dias")}`, v.pause !== "none" ? `Pausa nível ${v.pause}` : v.lastUpload ? "Atividade recente" : "—")}
        {renderCard(IconCalendar, "Idade da BM", v.bmAgeDays === null ? "desconhecida" : plural(v.bmAgeDays, "dia", "dias"), v.bmLevel ? BM_SUBTITLES[v.bmLevel] : "Sem dado disponível", levelBadge)}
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

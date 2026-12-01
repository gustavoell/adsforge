import type { Metadata } from "next";
import Link from "next/link";
import { IconArrowLeft, IconChevronDown } from "@/components/icons/tabler";
import { Select } from "@/components/app/select";
import { INDISPONIVEL } from "@/components/indisponivel";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AvisoIndisponivel, cartao, desligado, Quadrado } from "../ui";

export const metadata: Metadata = { title: "Criativos white" };

const CTAS = ["SHOP_NOW", "LEARN_MORE", "SIGN_UP", "SUBSCRIBE", "BUY_NOW", "GET_OFFER", "CONTACT_US", "DOWNLOAD", "WATCH_MORE"];
const rotulo = "flex items-center gap-2 text-sm leading-none font-medium";
const campo = "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs outline-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30";
const combo = cn(campo, "flex items-center justify-between text-left text-muted-foreground");
const radio = "size-4 shrink-0 accent-primary disabled:cursor-not-allowed";

const Campo = ({ label, placeholder, className, children }: { label: string; placeholder?: string; className?: string; children?: React.ReactNode }) => (
  <div className={cn("space-y-1.5", className)}>
    <label className={rotulo}>{label}</label>
    {children ?? <input placeholder={placeholder} className={campo} />}
  </div>
);

// formulário de preset white da referência, só visual: o <fieldset disabled> desliga todos os controles e o form não tem action
export default function NovoCriativoWhitePage() {
  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <Link href="/criativos-white" aria-label="Criativos white" className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-9")}><IconArrowLeft className="size-4" /></Link>
        <Quadrado />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Novo criativo white</h1>
          <p className="text-sm text-muted-foreground">Página e conjunto de produtos são obrigatórios.</p>
        </div>
      </div>
      <AvisoIndisponivel />
      <div className={cartao}>
        <div className="grid gap-2 px-6">
          <div className="leading-none font-semibold">Novo criativo white</div>
          <div className="text-sm text-muted-foreground">Página e conjunto de produtos são obrigatórios.</div>
        </div>
        <div className="px-6">
          <form className="space-y-4" title={INDISPONIVEL}>
            <fieldset disabled className="space-y-4">
              <div className="space-y-3 rounded-md border border-border bg-muted/30 p-3">
                <div>
                  <span className="block text-sm font-medium">Escopo</span>
                  <div role="radiogroup" aria-label="Escopo" className="mt-2 flex gap-4 text-sm">
                    <label className="flex items-center gap-2 font-medium"><input type="radio" name="escopo" className={radio} />Global (vale pra qualquer ad account)</label>
                    <label className="flex items-center gap-2 font-medium"><input type="radio" name="escopo" defaultChecked className={radio} />Por ad account</label>
                  </div>
                </div>
                <div>
                  <span className="block text-sm font-medium">Ad account</span>
                  <button type="button" className={cn(combo, "mt-1 h-14")}>Selecione uma conta<IconChevronDown className="size-4 opacity-50" /></button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                <Campo className="col-span-2" label="Nome do preset *" placeholder="Digite aqui" />
                <div><span className={rotulo}>Page ID (Facebook) *</span><div className="mt-1"><button type="button" className={cn(combo, "h-10")}>Selecione uma página…<IconChevronDown className="size-4 opacity-50" /></button></div></div>
                <div className="space-y-3">
                  <div><span className={rotulo}>Catálogo *</span><div className="mt-1"><p className="text-xs text-destructive">Nenhum catálogo disponível nesta conta.</p></div></div>
                  <div><span className={rotulo}>Product Set ID *</span><div className="mt-1"><p className="text-xs text-muted-foreground">Selecione um catálogo primeiro.</p></div></div>
                </div>
                <Campo className="col-span-2" label="Link de destino *" placeholder="https://exemplo.com" />
                <Campo className="col-span-2" label="Primary text"><textarea placeholder="Mensagem principal do anúncio" className={cn(campo, "h-16 py-2")} /></Campo>
                <Campo label="Headline" placeholder="Título" />
                <Campo label="Description" placeholder="Descrição curta" />
                <Campo label="Display link" placeholder="exemplo.com" />
                <div className="space-y-1.5">
                  <span className={rotulo}>Call to action</span>
                  <Select aria-label="Call to action" disabled defaultValue="LEARN_MORE" title={INDISPONIVEL} className={cn(campo, "w-[136px]")}>{CTAS.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
                </div>
                <Campo label="Format option (opcional)">
                  <><input placeholder="single_video, single_image, carousel..." className={campo} /><p className="text-xs text-muted-foreground">Vazio = preserva o formato do ad atual.</p></>
                </Campo>
                <Campo className="col-span-2" label="URL tags (UTMs)" placeholder="utm_source=fb" />
                <label className="col-span-2 flex items-center gap-2 pt-1 text-sm"><input type="checkbox" className="size-4 accent-primary disabled:cursor-not-allowed" />Marcar como padrão deste escopo</label>
              </div>
              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" className={cn("h-9 px-4", desligado)}>Cancelar</Button>
                <Button type="button" className={cn("h-9 border-0 px-4", desligado)}>Criar preset</Button>
              </div>
            </fieldset>
          </form>
        </div>
      </div>
    </div>
  );
}

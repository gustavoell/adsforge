"use client";
import { Select as S } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { Children, Fragment, isValidElement, type ChangeEvent, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Lista suspensa no visual do painel de referência (abre com fade + zoom, ✓ no escolhido, teclado e
// leitor de tela pelo Base UI). Troca direta do <select> nativo: aceita os mesmos filhos <option>, `value`,
// `defaultValue`, `name` (vai no formulário) e `onChange(e)` com `e.target.value`.
export type SelectOption = { value: string; label: ReactNode; disabled?: boolean; className?: string };

const textOf = (n: ReactNode): string =>
  typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : isValidElement(n) ? textOf((n.props as { children?: ReactNode }).children) : "";

export function optionsOf(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean; className?: string }>;
    if (el.type === Fragment) return void out.push(...optionsOf(el.props.children));
    if (el.type !== "option") return;
    out.push({ value: String(el.props.value ?? textOf(el.props.children)), label: el.props.children, disabled: el.props.disabled, className: el.props.className });
  });
  return out;
}

type Props = {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: ChangeEvent<HTMLSelectElement>) => void;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  title?: string;
  className?: string;
  "aria-label"?: string;
  /** raio da lista e dos itens quando a tela da referência usa outro (ex.: rounded-xl / rounded-lg) */
  popupClassName?: string;
  itemClassName?: string;
  /** texto do gatilho diferente do da opção (ex.: "Ordem: Nome") */
  valor?: (v: string) => ReactNode;
  children: ReactNode;
};

// gatilho do Select da referência (padding 8, entrelinha 20, sombra xs); aberto, a borda continua a do campo e o hover não acende,
// só por cor e cursor: com pointer-events-none o clique no gatilho aberto cai no <label> em volta, que o repassa ao gatilho e reabre a lista
const trigger = "inline-flex cursor-pointer items-center justify-between gap-2 text-left leading-5 whitespace-nowrap shadow-xs outline-none not-data-[popup-open]:hover:bg-input/50 disabled:cursor-not-allowed disabled:opacity-50 data-[popup-open]:cursor-default";

export function Select({ value, defaultValue, onChange, name, disabled, required, id, title, className, popupClassName, itemClassName, valor, children, ...aria }: Props) {
  const opts = optionsOf(children);
  const items = opts.map((o) => ({ value: o.value, label: o.label }));
  const controlled = value !== undefined;
  // como o <select> nativo: sem valor definido, começa na primeira opção
  const initial = defaultValue !== undefined ? String(defaultValue) : opts[0]?.value;
  const emit = (v: unknown) => {
    const s = v == null ? "" : String(v);
    onChange?.({ target: { value: s, name }, currentTarget: { value: s, name } } as unknown as ChangeEvent<HTMLSelectElement>);
  };
  return (
    <S.Root
      items={items} name={name} disabled={disabled} required={required}
      {...(controlled ? { value: String(value) } : { defaultValue: initial })}
      onValueChange={emit}
    >
      {/* py-2 por último: o `field` dos campos traz o py-1 do input */}
      <S.Trigger id={id} title={title} aria-label={aria["aria-label"]} className={cn(trigger, className, "py-2")}>
        <S.Value className="min-w-0 truncate">{valor}</S.Value>
        <S.Icon className="shrink-0 text-muted-foreground"><ChevronDown className="size-4 opacity-50" /></S.Icon>
      </S.Trigger>
      <S.Portal>
        {/* popper da referência: 4px abaixo (ou acima, se não couber), centrado, até a borda da tela; o Radix calcula a altura com 10px de folga e desloca 4px, daí 6 em cima e embaixo */}
        <S.Positioner sideOffset={4} collisionPadding={{ top: 6, bottom: 6, left: 10, right: 10 }} alignItemWithTrigger={false} className="z-[70] outline-none">
          {/* referência: fundo do cartão, raio 8, 2px mais larga que o gatilho, entra em 150 ms e fecha na hora (sem animação de saída) */}
          <S.Popup className={cn("max-h-[var(--available-height)] min-w-[max(calc(var(--anchor-width)+2px),8rem)] origin-[var(--transform-origin)] overflow-y-auto rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[side=top]:data-[starting-style]:translate-y-2", popupClassName)}>
            <S.List>
              {opts.map((o) => (
                <S.Item
                  key={o.value} value={o.value} disabled={o.disabled}
                  className={cn("relative flex w-full cursor-pointer items-center gap-2 rounded-[6px] py-1.5 pr-8 pl-2 text-[14px] leading-5 outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground", itemClassName)}
                >
                  {/* a classe da opção vai no texto: a cor dela (ex.: cinza do placeholder) continua com o item realçado, como na referência */}
                  <S.ItemText className={o.className}>{o.label}</S.ItemText>
                  <S.ItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center text-muted-foreground"><Check className="size-4 shrink-0" /></S.ItemIndicator>
                </S.Item>
              ))}
            </S.List>
          </S.Popup>
        </S.Positioner>
      </S.Portal>
    </S.Root>
  );
}

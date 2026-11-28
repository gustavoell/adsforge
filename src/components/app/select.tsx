"use client";
import { Select as S } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { Children, Fragment, isValidElement, type ChangeEvent, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Lista suspensa no visual do painel de referência (abre com fade + zoom, ✓ no escolhido, teclado e
// leitor de tela pelo Base UI). Troca direta do <select> nativo: aceita os mesmos filhos <option>, `value`,
// `defaultValue`, `name` (vai no formulário) e `onChange(e)` com `e.target.value`.
export type SelectOption = { value: string; label: ReactNode; disabled?: boolean };

const textOf = (n: ReactNode): string =>
  typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : isValidElement(n) ? textOf((n.props as { children?: ReactNode }).children) : "";

export function optionsOf(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>;
    if (el.type === Fragment) return void out.push(...optionsOf(el.props.children));
    if (el.type !== "option") return;
    out.push({ value: String(el.props.value ?? textOf(el.props.children)), label: el.props.children, disabled: el.props.disabled });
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
  /** abre a lista com o item escolhido sobre o gatilho, com setas de rolagem (como o CTA da referência) */
  alignItemWithTrigger?: boolean;
  children: ReactNode;
};

const trigger = "inline-flex cursor-pointer items-center justify-between gap-2 text-left whitespace-nowrap outline-none hover:bg-input/50 disabled:cursor-not-allowed disabled:opacity-50 data-[popup-open]:border-ring";
const arrow = "sticky z-[1] flex h-4 w-full cursor-default items-center justify-center bg-card text-muted-foreground";

export function Select({ value, defaultValue, onChange, name, disabled, required, id, title, className, alignItemWithTrigger = false, children, ...aria }: Props) {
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
      <S.Trigger id={id} title={title} aria-label={aria["aria-label"]} className={cn(trigger, className)}>
        <S.Value className="min-w-0 truncate" />
        <S.Icon className="shrink-0 text-muted-foreground"><ChevronDown className="size-4 opacity-50" /></S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Positioner sideOffset={4} alignItemWithTrigger={alignItemWithTrigger} className="z-[70] outline-none">
          {/* referência: fundo do cartão, raio 8, entra em 150 ms e fecha na hora (sem animação de saída) */}
          <S.Popup className="max-h-[min(var(--available-height),320px)] min-w-[max(var(--anchor-width),8rem)] origin-[var(--transform-origin)] overflow-y-auto rounded-[8px] border border-border bg-card p-1 text-card-foreground outline-none transition-[opacity,scale,translate] duration-150 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            {alignItemWithTrigger && <S.ScrollUpArrow className={cn(arrow, "top-0")}><ChevronDown className="size-4 rotate-180" /></S.ScrollUpArrow>}
            <S.List>
              {opts.map((o) => (
                <S.Item
                  key={o.value} value={o.value} disabled={o.disabled}
                  className="relative flex w-full cursor-pointer items-center gap-2 rounded-[6px] py-1.5 pr-8 pl-2 text-[14px] leading-5 outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"
                >
                  <S.ItemText>{o.label}</S.ItemText>
                  <S.ItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center"><Check className="size-3.5" /></S.ItemIndicator>
                </S.Item>
              ))}
            </S.List>
            {alignItemWithTrigger && <S.ScrollDownArrow className={cn(arrow, "bottom-0")}><ChevronDown className="size-4" /></S.ScrollDownArrow>}
          </S.Popup>
        </S.Positioner>
      </S.Portal>
    </S.Root>
  );
}

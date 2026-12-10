"use client";
import { Select as S } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { Children, Fragment, isValidElement, type ChangeEvent, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Dropdown list in the reference panel style (opens with fade + zoom, ✓ on the selected one, keyboard and
// screen reader support via Base UI). Drop-in replacement for the native <select>: accepts the same <option> children, `value`,
// `defaultValue`, `name` (submitted with the form) and `onChange(e)` with `e.target.value`.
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
  /** radius of the list and items when the reference screen uses a different one (e.g. rounded-xl / rounded-lg) */
  popupClassName?: string;
  itemClassName?: string;
  /** trigger text different from the option's (e.g. "Ordem: Nome") */
  renderValue?: (v: string) => ReactNode;
  children: ReactNode;
};

// reference Select trigger (padding 8, line height 20, xs shadow); when open, the border stays the field's and hover doesn't light up,
// only via color and cursor: with pointer-events-none a click on the open trigger falls through to the surrounding <label>, which forwards it to the trigger and reopens the list
const trigger = "inline-flex cursor-pointer items-center justify-between gap-2 text-left leading-5 whitespace-nowrap shadow-xs outline-none not-data-[popup-open]:hover:bg-input/50 disabled:cursor-not-allowed disabled:opacity-50 data-[popup-open]:cursor-default";

export function Select({ value, defaultValue, onChange, name, disabled, required, id, title, className, popupClassName, itemClassName, renderValue, children, ...aria }: Props) {
  const opts = optionsOf(children);
  const items = opts.map((o) => ({ value: o.value, label: o.label }));
  const controlled = value !== undefined;
  // like the native <select>: with no value set, it starts at the first option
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
      {/* py-2 last: the fields' `field` class carries the input's py-1 */}
      <S.Trigger id={id} title={title} aria-label={aria["aria-label"]} className={cn(trigger, className, "py-2")}>
        <S.Value className="min-w-0 truncate">{renderValue}</S.Value>
        <S.Icon className="shrink-0 text-muted-foreground"><ChevronDown className="size-4 opacity-50" /></S.Icon>
      </S.Trigger>
      <S.Portal>
        {/* reference popper: 4px below (or above, if it doesn't fit), centered, up to the screen edge; Radix computes the height with 10px of slack and offsets 4px, hence 6 above and below */}
        <S.Positioner sideOffset={4} collisionPadding={{ top: 6, bottom: 6, left: 10, right: 10 }} alignItemWithTrigger={false} className="z-[70] outline-none">
          {/* reference: card background, radius 8, 2px wider than the trigger, enters in 150 ms and closes instantly (no exit animation) */}
          <S.Popup className={cn("max-h-[var(--available-height)] min-w-[max(calc(var(--anchor-width)+2px),8rem)] origin-[var(--transform-origin)] overflow-y-auto rounded-[8px] border border-border bg-card p-1 text-card-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 ease-[ease] data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[side=top]:data-[starting-style]:translate-y-2", popupClassName)}>
            <S.List>
              {opts.map((o) => (
                <S.Item
                  key={o.value} value={o.value} disabled={o.disabled}
                  className={cn("relative flex w-full cursor-pointer items-center gap-2 rounded-[6px] py-1.5 pr-8 pl-2 text-[14px] leading-5 outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground", itemClassName)}
                >
                  {/* the option class goes on the text: its color (e.g. placeholder gray) is kept when the item is highlighted, as in the reference */}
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

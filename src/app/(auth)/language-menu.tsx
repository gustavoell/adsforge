"use client";
import { Menu } from "@base-ui/react/menu";

const BrazilFlag = () => (
  <svg viewBox="0 0 20 14" preserveAspectRatio="xMidYMid slice" aria-hidden className="inline-block size-4 shrink-0 overflow-hidden rounded-[2px] align-middle">
    <rect width="20" height="14" fill="#009c3b" /><polygon points="10,1.5 18.5,7 10,12.5 1.5,7" fill="#ffdf00" /><circle cx="10" cy="7" r="3" fill="#002776" />
  </svg>
);

// reference language button (36px, ghost); the app only has Portuguese, like the top Language menu
export function LanguageMenu() {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="Mudar idioma" className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md outline-none transition-[color,box-shadow] hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:hover:bg-accent/50">
        <BrazilFlag />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-50 outline-none">
          <Menu.Popup className="min-w-32 origin-[var(--transform-origin)] rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-none transition-[opacity,scale,translate] duration-150 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:-translate-y-2 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <Menu.Item className="relative flex cursor-pointer items-center gap-2 rounded-sm bg-primary/10 px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent">
              <BrazilFlag />Português (BR)
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

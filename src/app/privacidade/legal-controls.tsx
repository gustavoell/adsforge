"use client";
import { useRef } from "react";
import { Menu } from "@base-ui/react/menu";

const svg = { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
// reference buttons don't inherit font, line height or letter spacing (browser Arial)
const nativeFont = "font-[Arial] leading-[normal] tracking-normal";

// language and theme in the header of the reference legal pages; the app only has Portuguese, like the top Language menu
export function LegalControls() {
  const containerRef = useRef<HTMLDivElement>(null);
  function toggleTheme() {
    const isDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", isDark);
    // same key as the root layout script and the app theme menu
    try { localStorage.setItem("tema", isDark ? "escuro" : "claro"); } catch {}
  }
  return (
    <div className="mr-2 flex items-center gap-1">
      <div ref={containerRef} className="relative">
        <Menu.Root>
          <Menu.Trigger aria-label="Mudar idioma" className={`group flex cursor-pointer items-center gap-[0.35rem] rounded-[8px] border border-[rgba(11,14,29,0.08)] bg-transparent px-[0.6rem] py-[0.4rem] text-[0.8rem] font-medium text-[#0b0e1d] transition-all duration-300 ease-[ease] hover:border-info hover:bg-[rgba(255,255,255,0.9)] dark:border-[rgba(163,204,238,0.12)] dark:text-[#f1f0f4] dark:hover:border-[#00b8f5] dark:hover:bg-[rgba(20,25,40,0.8)] ${nativeFont}`}>
            <svg {...svg} width={18} height={18} className="text-[#5a6070] dark:text-[#a3b1c6]">
              <circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <span>PT</span>
            <svg {...svg} width={14} height={14} className="text-[#5a6070] transition-transform duration-300 ease-[ease] group-data-[popup-open]:rotate-180 dark:text-[#a3b1c6]"><polyline points="6 9 12 15 18 9" /></svg>
          </Menu.Trigger>
          {/* inside the header, like the reference .lang-popup (inherits the font and theme) */}
          <Menu.Portal container={containerRef}>
            <Menu.Positioner side="bottom" align="end" sideOffset={8} className="z-[1000] outline-none">
              <Menu.Popup className="min-w-[150px] rounded-[12px] border border-[rgba(11,14,29,0.08)] bg-[rgba(255,255,255,0.8)] p-2 shadow-[0_10px_40px_rgba(0,0,0,0.3)] backdrop-blur-[50px] outline-none transition-[opacity,translate] duration-200 ease-out data-[starting-style]:-translate-y-2 data-[starting-style]:opacity-0 dark:border-foreground/10 dark:bg-[rgba(20,20,25,0.95)]">
                <Menu.Item className={`flex w-full cursor-pointer items-center gap-2 rounded-[8px] bg-[rgba(0,166,226,0.15)] px-3 py-[0.6rem] text-left text-[0.85rem] text-info outline-none transition-all duration-200 ease-[ease] dark:text-[#00b8f5] ${nativeFont}`}>
                  <span className="text-[1.1rem]">🇧🇷</span>
                  <span className="flex-1">Português</span>
                  <svg {...svg} width={16} height={16}><polyline points="20 6 9 17 4 12" /></svg>
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <button type="button" onClick={toggleTheme} aria-label="Alternar tema" className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[rgba(11,14,29,0.08)] bg-transparent p-[0.4rem] text-[#0b0e1d] transition-all duration-300 ease-[ease] hover:bg-[rgba(11,14,29,0.08)] hover:text-info hover:shadow-[0_0_15px_rgba(0,166,226,0.4)] dark:border-[rgba(163,204,238,0.12)] dark:text-[#f1f0f4] dark:hover:bg-[rgba(163,204,238,0.12)] dark:hover:text-[#00b8f5] dark:hover:shadow-[0_0_15px_rgba(0,184,245,0.35)]">
        {/* sun in dark mode, moon in light mode (via CSS, without waiting for hydration) */}
        <svg {...svg} width={24} height={24} className="hidden dark:block"><path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
        <svg {...svg} width={24} height={24} className="dark:hidden"><path d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" /></svg>
      </button>
    </div>
  );
}

"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Tip } from "@/components/tip";
import { IconInfoCircle } from "@/components/icons/tabler";
import { UNAVAILABLE, UnavailableBadge } from "@/components/unavailable";
import { cn } from "@/lib/utils";

export type Lang = "pt" | "en";

// the choice is saved in the browser and applies to the list and the video, as in the reference (survives a reload)
const STORAGE_KEY = "adsforge:tutoriais-idioma";
const listeners = new Set<() => void>();
const read = (): Lang => (localStorage.getItem(STORAGE_KEY) === "en" ? "en" : "pt");
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export function useLanguage(): [Lang, (l: Lang) => void] {
  const lang = useSyncExternalStore(subscribe, read, () => "pt" as Lang);
  return [lang, (l) => { localStorage.setItem(STORAGE_KEY, l); listeners.forEach((f) => f()); }];
}

const Br = () => (
  <svg viewBox="0 0 20 14" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" className="inline-block h-3 w-[1.1rem] shrink-0 overflow-hidden rounded-[2px] align-middle" aria-hidden>
    <rect width="20" height="14" fill="#009c3b" /><polygon points="10,1.5 18.5,7 10,12.5 1.5,7" fill="#ffdf00" /><circle cx="10" cy="7" r="3" fill="#002776" />
  </svg>
);
const Us = () => (
  <svg viewBox="0 0 19 10" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" className="inline-block h-3 w-[1.1rem] shrink-0 overflow-hidden rounded-[2px] align-middle" aria-hidden>
    <rect width="19" height="10" fill="#ffffff" />
    <g fill="#b22234">{[0, 1.54, 3.08, 4.62, 6.15, 7.69, 9.23].map((y) => <rect key={y} y={y} width="19" height="0.77" />)}</g>
    <rect width="7.6" height="5.38" fill="#3c3b6e" />
  </svg>
);

const buttonClass = "inline-flex h-full min-w-[3.25rem] items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const activeClass = "cursor-pointer bg-background text-foreground shadow-xs";
const inactiveClass = "cursor-pointer text-muted-foreground hover:text-foreground";

// PT/EN toggle of the list (h-9); AdsForge has no English videos yet, so EN only tags each video with the "PT" badge
export function LanguageToggle({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div role="group" aria-label="Idioma dos tutoriais" className="inline-flex h-9 shrink-0 items-stretch gap-0.5 self-start rounded-lg border bg-muted p-0.5 @md/tutorials:self-auto">
      <button type="button" aria-pressed={lang === "pt"} aria-label="Português (PT)" onClick={() => onChange("pt")} className={cn(buttonClass, lang === "pt" ? activeClass : inactiveClass)}><Br /><span>PT</span></button>
      <button type="button" aria-pressed={lang === "en"} aria-label="Inglês (EN)" onClick={() => onChange("en")} className={cn(buttonClass, lang === "en" ? activeClass : inactiveClass)}><Us /><span>EN</span></button>
    </div>
  );
}

export const PtOnlyBadge = () => (
  <span className="absolute top-2 left-2 inline-flex w-fit shrink-0 items-center justify-center overflow-hidden rounded-full border border-transparent bg-muted px-2 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground shadow-xs">
    <span aria-hidden>PT</span><span className="sr-only">Disponível só em português</span>
  </span>
);

// video actions with the h-8 toggle: all videos are Portuguese only, so PT stays selected and EN unavailable (visual only, no effect); with EN chosen in the list, a notice shows below.
// clicking PT here does not change the preference, same as the reference (the notice stays)
export function VideoActions({ children }: { children: ReactNode }) {
  const [lang] = useLanguage();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Idioma dos tutoriais" className="inline-flex h-8 shrink-0 items-stretch gap-0.5 self-start rounded-lg border bg-muted p-0.5">
          <button type="button" aria-pressed aria-label="Português (PT)" className={cn(buttonClass, activeClass)}><Br /><span>PT</span></button>
          <Tip text={`${UNAVAILABLE} — este vídeo ainda não tem versão em inglês`}>
            <button type="button" aria-pressed={false} aria-disabled aria-label="Inglês (EN)" title={UNAVAILABLE} className={cn(buttonClass, "cursor-not-allowed text-muted-foreground opacity-50 hover:text-muted-foreground")}><Us /><span>EN</span></button>
          </Tip>
        </div>
        <UnavailableBadge />
        {children}
      </div>
      {lang === "en" && (
        <div role="alert" className="relative grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border border-info/20 bg-info/10 px-4 py-3 text-sm text-info">
          <IconInfoCircle className="size-4 translate-y-0.5" />
          <div className="col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground">Este vídeo só tem a versão em português.</div>
        </div>
      )}
    </>
  );
}

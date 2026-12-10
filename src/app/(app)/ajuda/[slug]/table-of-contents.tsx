"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

// the reference's "Neste artigo" table of contents: highlights the last subheading that has scrolled past the top (below the fixed header);
// clicking is a plain anchor (jumps immediately and puts #id in the URL; the subheading's scroll-mt-24 leaves 96px free)
export function TableOfContents({ items: items }: { items: { id: string; label: string }[] }) {
  const [active, setActive] = useState(items[0]?.id);
  useEffect(() => {
    const area = document.querySelector("main")?.parentElement; // the scrolling area is the shell, not the window
    if (!area) return;
    const measure = () => {
      const top = area.getBoundingClientRect().top + 100;
      let current = items[0]?.id;
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (el && el.getBoundingClientRect().top <= top) current = it.id;
      }
      setActive(current);
    };
    measure();
    area.addEventListener("scroll", measure, { passive: true });
    return () => area.removeEventListener("scroll", measure);
  }, [items]);

  return (
    <nav aria-label="Neste artigo" className="hidden lg:block">
      <p className="mb-3 font-mono text-[11px] font-medium tracking-[0.16em] text-[#646b7d] uppercase dark:text-[#8b94a7]">Neste artigo</p>
      <ul>
        {items.map((it) => (
          <li key={it.id}>
            <a
              href={`#${it.id}`} onClick={() => setActive(it.id)} aria-current={it.id === active ? "location" : undefined}
              className={cn("block py-1.5 text-[13px] break-words transition-colors", it.id === active ? "border-l-2 border-info pl-[12px] font-semibold text-foreground" : "border-l pl-[13px] text-[#646b7d] hover:border-info hover:text-foreground dark:text-[#8b94a7]")}
            >
              {it.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

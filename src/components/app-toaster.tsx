"use client";
import { CircleCheck, Info, Loader2, OctagonX, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";

// toasts in the bottom-right corner, 24px from the edges, radius 10, card background and X on the right (as in the reference panel);
// the theme follows the `dark` class on <html> (Theme menu choice), not only the system's
export function AppToaster() {
  const [isDark, setIsDark] = useState(true);
  useEffect(() => {
    const el = document.documentElement;
    const sync = () => setIsDark(el.classList.contains("dark"));
    sync();
    const o = new MutationObserver(sync);
    o.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => o.disconnect();
  }, []);
  return (
    <Toaster
      theme={isDark ? "dark" : "light"} position="bottom-right" richColors closeButton duration={8000} offset={{ right: 24, bottom: 24 }}
      // 16px lucide icons from the reference (not sonner's filled svgs); loading with the spinning arc
      icons={{ success: <CircleCheck className="size-4" />, info: <Info className="size-4" />, warning: <TriangleAlert className="size-4" />, error: <OctagonX className="size-4" />, loading: <Loader2 className="size-4 animate-spin" /> }}
      // X vertically centered 8px from the right: replaces sonner's translate(-35%,-35%), which added to Tailwind's and moved the X out of place
      style={{ "--normal-bg": "var(--card)", "--normal-border": "var(--border)", "--normal-text": "var(--foreground)", "--border-radius": "10px", "--toast-close-button-transform": "translateY(-50%)" } as React.CSSProperties}
      // 36px on the right so long text doesn't run under the X
      toastOptions={{ classNames: { toast: "!pr-9", closeButton: "!left-auto !right-2 !top-1/2 opacity-70 hover:opacity-100" } }}
    />
  );
}

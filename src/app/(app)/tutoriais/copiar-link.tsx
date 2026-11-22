"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";

export function CopiarLink() {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() => { void navigator.clipboard.writeText(window.location.href).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); }); }}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 text-xs font-medium hover:bg-muted"
    >
      {ok ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}{ok ? "Link copiado" : "Copiar link"}
    </button>
  );
}

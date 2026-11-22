"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";
import { finalizarUpload, importarPorLink, iniciarUpload } from "./actions";

type Meta = { width: number | null; height: number | null; duration: number | null };

// lê largura/altura/duração no navegador; se falhar, segue sem os metadados
function lerMeta(file: File): Promise<Meta> {
  return new Promise((resolve) => {
    const vazio = { width: null, height: null, duration: null };
    const url = URL.createObjectURL(file);
    const fim = (m: Meta) => { URL.revokeObjectURL(url); resolve(m); };
    const t = setTimeout(() => fim(vazio), 10_000);
    const ok = (m: Meta) => { clearTimeout(t); fim(m); };
    if (file.type.startsWith("video/") || /\.(mp4|mov)$/i.test(file.name)) {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => ok({ width: v.videoWidth || null, height: v.videoHeight || null, duration: Number.isFinite(v.duration) ? v.duration : null });
      v.onerror = () => ok(vazio);
      v.src = url;
    } else {
      const i = new Image();
      i.onload = () => ok({ width: i.naturalWidth || null, height: i.naturalHeight || null, duration: null });
      i.onerror = () => ok(vazio);
      i.src = url;
    }
  });
}

type Linha = { nome: string; estado: "enviando" | "ok" | "erro"; msg?: string };

export function Uploader({ pasta }: { pasta: string | null }) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function enviar(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    setLinhas(files.map((f) => ({ nome: f.name, estado: "enviando" })));
    const set = (i: number, l: Partial<Linha>) => setLinhas((cur) => cur.map((x, j) => (j === i ? { ...x, ...l } : x)));
    const sb = createClient();
    for (const [i, f] of files.entries()) {
      try {
        const meta = await lerMeta(f);
        const r = await iniciarUpload({ name: f.name, mime: f.type, size: f.size, folderId: pasta, ...meta });
        if (!r.ok) { set(i, { estado: "erro", msg: r.error }); continue; }
        const { error } = await sb.storage.from("media").uploadToSignedUrl(r.path, r.token, f, { contentType: f.type || undefined });
        const fin = await finalizarUpload(r.mediaId, !error, error?.message);
        set(i, fin.ok ? { estado: "ok" } : { estado: "erro", msg: fin.error ?? "Falha no envio." });
      } catch {
        set(i, { estado: "erro", msg: "Falha no envio." });
      }
    }
    setBusy(false);
    router.refresh();
  }

  async function importar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await importarPorLink(link, pasta);
    setBusy(false);
    if (r.ok) { setLink(""); setMsg("Arquivo importado."); router.refresh(); } else setMsg(r.error);
  }

  return (
    <div className="space-y-3 rounded-xl border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.mp4,.mov" onChange={(e) => { void enviar([...(e.target.files ?? [])]); e.target.value = ""; }} />
        <Button type="button" disabled={busy} onClick={() => input.current?.click()}>Enviar arquivos</Button>
        <span className="text-xs text-muted-foreground">Imagens JPG/PNG/WEBP até 30 MB; vídeos MP4/MOV até 4 GB.</span>
      </div>
      <form onSubmit={importar} className="flex flex-wrap items-center gap-2">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link do Google Drive ou https://… do arquivo" className="h-8 min-w-64 flex-1 rounded-lg border bg-background px-2 text-sm" required />
        <Button type="submit" variant="outline" disabled={busy}>Importar por link</Button>
      </form>
      <p className="text-xs text-muted-foreground">Importar por link aceita até 500 MB por vídeo (e 30 MB por imagem). Para vídeos maiores, use o envio direto.</p>
      {msg && <p className="text-sm">{msg}</p>}
      {linhas.length > 0 && (
        <ul className="space-y-1 text-sm">
          {linhas.map((l, i) => (
            <li key={i} className={l.estado === "erro" ? "text-destructive" : ""}>
              {l.nome} — {l.estado === "enviando" ? "enviando…" : l.estado === "ok" ? "pronto" : l.msg}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

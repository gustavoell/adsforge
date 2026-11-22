"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { HardDrive, UploadCloud } from "lucide-react";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import { LIMITS, MB, URL_VIDEO_LIMIT } from "@/lib/media-rules";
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
  const [drive, setDrive] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function enviar(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    setDone(null);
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

  async function importar() {
    setBusy(true);
    setMsg(null);
    const r = await importarPorLink(link, pasta);
    setBusy(false);
    if (r.ok) { setLink(""); setDrive(false); setDone("Arquivo importado."); router.refresh(); } else setMsg(r.error);
  }

  return (
    <>
      <input ref={input} type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.mp4,.mov" onChange={(e) => { void enviar([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <Button type="button" variant="outline" disabled={busy} onClick={() => { setMsg(null); setDrive(true); }}><HardDrive /> Google Drive</Button>
      <Button type="button" disabled={busy} onClick={() => input.current?.click()}><UploadCloud /> Enviar mídia</Button>

      <Modal
        open={drive} onClose={() => setDrive(false)} title="Importar do Google Drive" finishLabel="Importar" busy={busy} error={msg} finishDisabled={!link.trim()}
        onFinish={importar}
      >
        <label className="block space-y-1.5 text-sm">
          Link do arquivo
          <input
            data-autofocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link do Google Drive ou https://… do arquivo"
            className="h-9 w-full rounded-lg border border-white/8 bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </label>
        <p className="mt-3 text-xs text-muted-foreground">O arquivo precisa estar compartilhado por link. Importar por link aceita até {URL_VIDEO_LIMIT / MB} MB por vídeo (e {LIMITS.image / MB} MB por imagem); para vídeos maiores, use o envio direto.</p>
      </Modal>

      {(linhas.length > 0 || done) && (
        <ul className="basis-full space-y-1 text-sm">
          {done && <li className="text-emerald-400">{done}</li>}
          {linhas.map((l, i) => (
            <li key={i} className={l.estado === "erro" ? "text-destructive" : "text-muted-foreground"}>
              {l.nome} — {l.estado === "enviando" ? "enviando…" : l.estado === "ok" ? "pronto" : l.msg}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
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

export function Uploader({ pasta, uploadLabel = "Upload", uploadClassName, compact }: { pasta: string | null; uploadLabel?: string; uploadClassName?: string; compact?: boolean }) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [drive, setDrive] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [intro, setIntro] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const enviarRef = useRef(enviar);
  enviarRef.current = enviar;

  // arrastar arquivos sobre a tela mostra "Solte para enviar"
  useEffect(() => {
    let n = 0;
    const tem = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => { if (tem(e)) { n++; setArrastando(true); } };
    const leave = (e: DragEvent) => { if (tem(e) && --n <= 0) { n = 0; setArrastando(false); } };
    const over = (e: DragEvent) => { if (tem(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!tem(e)) return;
      e.preventDefault(); n = 0; setArrastando(false);
      if (!busyRef.current) void enviarRef.current([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragenter", enter); window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragleave", leave); window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, []);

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
      <Button type="button" variant="outline" className={compact ? "h-8 w-[133px]" : undefined} disabled={busy} onClick={() => { setMsg(null); if (localStorage.getItem("adsforge:drive-intro")) setDrive(true); else setIntro(true); }}><HardDrive /> Google Drive</Button>
      <Button type="button" disabled={busy} className={compact ? "h-8 w-[94px]" : uploadClassName} onClick={() => input.current?.click()}><UploadCloud /> {uploadLabel}</Button>

      <Modal
        open={intro} onClose={() => setIntro(false)} className="max-w-lg" finishLabel="Continuar"
        title={<span className="flex items-center gap-2"><HardDrive className="size-5 text-primary" /> Importar do Google Drive</span>}
        onFinish={() => { localStorage.setItem("adsforge:drive-intro", "1"); setIntro(false); setDrive(true); }}
      >
        <div className="space-y-3 text-sm text-muted-foreground">
          <p>Por enquanto a importação é feita por link: você cola o endereço de um arquivo do Drive e o AdsForge baixa uma cópia dele.</p>
          <p>Para isso funcionar, o arquivo precisa estar compartilhado por link. Um arquivo por vez, dentro dos limites de tamanho da biblioteca.</p>
          <p>A cópia fica guardada na Biblioteca de mídia, na pasta em que você estiver. O arquivo original no Drive não é alterado.</p>
          <p>Nada vai para a Meta agora: o arquivo só é enviado quando você o usa em um anúncio.</p>
        </div>
      </Modal>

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

      {arrastando && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary px-16 py-12 text-lg font-semibold">
            <UploadCloud className="size-10 text-primary" /> Solte para enviar
          </div>
        </div>
      )}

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

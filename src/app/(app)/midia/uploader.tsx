"use client";
import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Upload, UploadCloud, X } from "lucide-react";
import { IconCheck, IconFolder, IconUpload, IconX } from "@/components/icons/tabler";
import { IconFolderPlus } from "@/components/icons/tabler-media";
import { DriveLogo } from "@/components/app/drive-logo";
import { Modal } from "@/components/app/modal";
import { Tip } from "@/components/tip";
import { Button, buttonVariants } from "@/components/ui/button";
import { LIMITS, MB, URL_VIDEO_LIMIT } from "@/lib/media-rules";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Select } from "@/components/app/select";
import { selectClass } from "@/components/app/filter-bar";
import { quickCreateFolder, finishUpload, importByLink, startUpload } from "./actions";

type Meta = { width: number | null; height: number | null; duration: number | null };

// reads width/height/duration in the browser; if it fails, continues without the metadata
function readMeta(file: File): Promise<Meta> {
  return new Promise((resolve) => {
    const empty = { width: null, height: null, duration: null };
    const url = URL.createObjectURL(file);
    const finish = (m: Meta) => { URL.revokeObjectURL(url); resolve(m); };
    const t = setTimeout(() => finish(empty), 10_000);
    const ok = (m: Meta) => { clearTimeout(t); finish(m); };
    if (file.type.startsWith("video/") || /\.(mp4|mov)$/i.test(file.name)) {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => ok({ width: v.videoWidth || null, height: v.videoHeight || null, duration: Number.isFinite(v.duration) ? v.duration : null });
      v.onerror = () => ok(empty);
      v.src = url;
    } else {
      const i = new Image();
      i.onload = () => ok({ width: i.naturalWidth || null, height: i.naturalHeight || null, duration: null });
      i.onerror = () => ok(empty);
      i.src = url;
    }
  });
}

type UploadRow = { name: string; state: "enviando" | "ok" | "erro"; msg?: string };
const ACCEPTED = /\.(jpe?g|png|webp|mp4|mov)$/i;
const UNSUPPORTED = "Tipo de arquivo não suportado";
const NEW_FOLDER = "__nova"; // destination = the new folder (not created yet) with the confirmed name
const CREATE_FOLDER = "__criar"; // the selector's "Nova pasta..." option: replaces the selector with the name field

// `compact` = Media Library bar (there, dropping files anywhere on the screen also uploads)
// `pastas` = the dialog shows "Pasta (opcional)" to choose the destination (starts at the current folder)
export function Uploader({ folder: folder, folders: folders, uploadLabel = "Upload", uploadClassName, compact }: { folder: string | null; folders?: { id: string; label: string }[]; uploadLabel?: string; uploadClassName?: string; compact?: boolean }) {
  const router = useRouter();
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [drive, setDrive] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [intro, setIntro] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false); // "Upload de Mídia" dialog
  const [dragOver, setDragOver] = useState(false); // dragging over the dialog's drop area
  const [errors, setErrors] = useState<string[]>([]);
  const [destination, setDestination] = useState(folder ?? "");
  const [newFolderName, setNewFolderName] = useState(""); // confirmed name of the new folder
  const [creatingFolder, setCreatingFolder] = useState(false); // "Nome da nova pasta" field in place of the selector
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const uploadRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  // the window listeners always read the current version
  useEffect(() => { busyRef.current = busy; uploadRef.current = upload; });

  // in the Library, dragging files over the screen shows "Solte para enviar"; in the wizard only the dialog accepts (as in the reference)
  useEffect(() => {
    if (!compact) return;
    let n = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => { if (hasFiles(e)) { n++; setDragging(true); } };
    const leave = (e: DragEvent) => { if (hasFiles(e) && --n <= 0) { n = 0; setDragging(false); } };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      const handled = e.defaultPrevented; // the Upload dialog's area already uploaded (to the folder chosen there)
      e.preventDefault(); n = 0; setDragging(false);
      if (!handled && !busyRef.current) void uploadRef.current([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragenter", enter); window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragleave", leave); window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, [compact]);

  // `target`: destination folder (dropping on the screen = current folder; through the dialog = the one chosen in "Pasta (opcional)")
  async function upload(all: File[], target: string | null = folder) {
    if (!all.length) return;
    // a type outside the list never leaves the browser; the error shows in the dialog
    const rejected = all.filter((f) => !ACCEPTED.test(f.name));
    const files = all.filter((f) => ACCEPTED.test(f.name));
    setErrors(rejected.map((f) => `${f.name}: ${UNSUPPORTED}`));
    if (!files.length) return;
    setBusy(true);
    let folderId = target;
    if (target === NEW_FOLDER) {
      const r = await quickCreateFolder(newFolderName);
      if (!r.ok) { setErrors((e) => [...e, r.error]); setBusy(false); return; }
      folderId = r.id;
      setDestination(r.id); setNewFolderName("");
    }
    setDone(null);
    setRows(files.map((f) => ({ name: f.name, state: "enviando" })));
    const set = (i: number, l: Partial<UploadRow>) => setRows((cur) => cur.map((x, j) => (j === i ? { ...x, ...l } : x)));
    const sb = createClient();
    const failures: string[] = [];
    for (const [i, f] of files.entries()) {
      try {
        const meta = await readMeta(f);
        const r = await startUpload({ name: f.name, mime: f.type, size: f.size, folderId, ...meta });
        if (!r.ok) { set(i, { state: "erro", msg: r.error }); failures.push(`${f.name}: ${r.error}`); continue; }
        const { error } = await sb.storage.from("media").uploadToSignedUrl(r.path, r.token, f, { contentType: f.type || undefined });
        const fin = await finishUpload(r.mediaId, !error, error?.message);
        set(i, fin.ok ? { state: "ok" } : { state: "erro", msg: fin.error ?? "Falha no envio." });
        if (!fin.ok) failures.push(`${f.name}: ${fin.error ?? "Falha no envio."}`);
      } catch {
        set(i, { state: "erro", msg: "Falha no envio." });
        failures.push(`${f.name}: Falha no envio.`);
      }
    }
    setBusy(false);
    setErrors((e) => [...e, ...failures]);
    // all good: the dialog closes and the list already shows the new media
    if (!failures.length && !rejected.length) setDialogOpen(false);
    router.refresh();
  }

  async function importLink() {
    setBusy(true);
    setMsg(null);
    const r = await importByLink(link, folder);
    setBusy(false);
    if (r.ok) { setLink(""); setDrive(false); setDone("Arquivo importado."); router.refresh(); } else setMsg(r.error);
  }

  const openDrive = () => { setMsg(null); setDialogOpen(false); if (localStorage.getItem("adsforge:drive-intro")) setDrive(true); else setIntro(true); };
  const openUpload = () => { setErrors([]); setRows([]); setDestination(folder ?? ""); setNewFolderName(""); setCreatingFolder(false); setDialogOpen(true); };
  const confirmNewFolder = () => { const n = draft.trim(); if (!n) return; setNewFolderName(n); setDestination(NEW_FOLDER); setCreatingFolder(false); setDraft(""); };
  const destinationName = destination === NEW_FOLDER ? newFolderName : folders?.find((o) => o.id === destination)?.label;
  const dialogTarget = folders ? destination || null : folder;

  return (
    <>
      <input ref={input} type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.mp4,.mov" onChange={(e) => { void upload([...(e.target.files ?? [])], dialogTarget); e.target.value = ""; }} />
      {/* the "Google Drive" and uploadLabel texts stay on the button: the step 1 empty state triggers these buttons by their text */}
      <Tip text="Trazer do Google Drive">
        <Button type="button" variant="outline" className={compact ? "h-8 w-[133px]" : uploadClassName ? "h-8 px-2.5" : undefined} disabled={busy} onClick={openDrive}><DriveLogo className={cn("size-4", !compact && uploadClassName ? "mr-1.5" : "mr-2")} />Google Drive</Button>
      </Tip>
      <Button type="button" disabled={busy} className={compact ? "h-8 w-[94px]" : uploadClassName} onClick={openUpload}><IconUpload className="mr-2" />{uploadLabel}</Button>

      <Dialog.Root open={dialogOpen} onOpenChange={(o) => { if (!busy) setDialogOpen(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup initialFocus={area} className={cn("fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0", folders ? "sm:max-w-2xl" : "max-w-xl")}>
            {/* in the Library the dialog is the reference's one from there (no icon in the title); in the wizard, the step 1 one */}
            <div className="flex flex-col gap-2 pr-6">
              <Dialog.Title className="flex items-center gap-2 text-lg font-semibold leading-none">{!folders && <Upload className="size-5" />}Upload de Mídia</Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">{folders ? "Faça o upload de imagens e vídeos para sua biblioteca" : "Envie imagens e vídeos diretamente para sua biblioteca"}</Dialog.Description>
            </div>
            <div
              ref={area} role="button" tabIndex={0} aria-label="Selecionar arquivos para enviar" aria-disabled={busy || undefined}
              onClick={() => !busy && input.current?.click()}
              onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !busy) { e.preventDefault(); input.current?.click(); } }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!busy) void upload([...e.dataTransfer.files], dialogTarget); }}
              className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-[14px] border-2 border-dashed p-8 text-center outline-none transition-colors duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50", dragOver ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/50")}
            >
              <span className="mb-2 flex size-16 items-center justify-center rounded-full bg-primary/10"><Upload className="size-8 text-primary" /></span>
              <p className="text-lg font-medium">{dragOver ? "Solte os arquivos aqui" : "Arraste e solte seus arquivos"}</p>
              <p className="text-sm text-muted-foreground">ou clique para selecionar</p>
              <p className="text-sm text-muted-foreground">Imagens (JPG, PNG, WebP) / Vídeos (MP4, MOV)</p>
              <p className="text-xs text-muted-foreground">Imagens até {LIMITS.image / MB} MB, vídeos até {LIMITS.video / MB / 1024} GB</p>
            </div>
            {folders && (
              <div>
                <label className="mb-2 block text-sm font-medium">Pasta (opcional)</label>
                {creatingFolder ? (
                  <div className="flex gap-2">
                    <input
                      autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") confirmNewFolder(); }} maxLength={80} placeholder="Nome da nova pasta" aria-label="Nome da nova pasta" disabled={busy}
                      className="h-9 w-full min-w-0 rounded-[8px] border border-input bg-secondary px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    />
                    <Button type="button" size="icon" aria-label="Criar pasta" disabled={!draft.trim() || busy} onClick={confirmNewFolder}><IconCheck /></Button>
                    <Button type="button" size="icon" variant="outline" aria-label="Cancelar criação da pasta" onClick={() => { setCreatingFolder(false); setDraft(""); }}><IconX /></Button>
                  </div>
                ) : (
                  <Select
                    value={destination} disabled={busy} aria-label="Pasta (opcional)" className={`${selectClass} w-full`}
                    onChange={(e) => { if (e.target.value === CREATE_FOLDER) { setCreatingFolder(true); setNewFolderName(""); setDestination(folder ?? ""); } else setDestination(e.target.value); }}
                  >
                    <option value=""><span className="text-muted-foreground">Sem pasta</span></option>
                    {newFolderName && <option value={NEW_FOLDER}><span className="flex items-center gap-2"><IconFolderPlus className="size-4 text-green-500" />{newFolderName}<span className="text-xs text-muted-foreground">(nova)</span></span></option>}
                    {folders.map((o) => <option key={o.id} value={o.id}><span className="flex items-center gap-2"><IconFolder className="size-4" />{o.label}</span></option>)}
                    <option value={CREATE_FOLDER}><span className="flex items-center gap-2 text-primary"><IconFolderPlus className="size-4" />Nova pasta...</span></option>
                  </Select>
                )}
                {destinationName && !creatingFolder && <p className="mt-1 text-xs text-muted-foreground">Arquivos serão salvos em: <span className="font-medium">{destinationName}</span></p>}
              </div>
            )}
            {rows.length > 0 && (
              <ul className="space-y-1 text-sm" aria-live="polite">
                {rows.map((l, i) => <li key={i} className={l.state === "erro" ? "text-destructive" : "text-muted-foreground"}>{l.name} — {l.state === "enviando" ? "enviando…" : l.state === "ok" ? "pronto" : l.msg}</li>)}
              </ul>
            )}
            {errors.length > 0 && (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4">
                <p className="flex items-center gap-2 font-medium text-destructive"><AlertCircle className="size-5" />Erros no upload</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-destructive">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
              </div>
            )}
            {folders ? (
              <div className="border-t pt-4"><Button type="button" variant="outline" className="w-full" disabled={busy} onClick={openDrive}><DriveLogo className="mr-2 size-4" />Google Drive</Button></div>
            ) : (
              <>
                <div className="flex items-center gap-3 text-xs uppercase text-muted-foreground"><span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" /></div>
                <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={openDrive}><DriveLogo className="mr-2 size-4" />Google Drive</Button>
                <div className="flex justify-end">
                  <Dialog.Close disabled={busy} className={cn(buttonVariants({ variant: "outline" }), "px-4")}>Cancelar</Dialog.Close>
                </div>
              </>
            )}
            <Dialog.Close aria-label="Fechar" disabled={busy} className="absolute right-4 top-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"><X className="size-4" /></Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <Modal
        bare open={intro} onClose={() => setIntro(false)} className="max-w-md" finishLabel="Continuar"
        title={<><DriveLogo className="size-5" /> Importar do Google Drive</>}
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
        bare open={drive} onClose={() => setDrive(false)} className="max-w-md" title={<><DriveLogo className="size-5" /> Importar do Google Drive</>} finishLabel="Importar" busy={busy} error={msg} finishDisabled={!link.trim()}
        onFinish={importLink}
      >
        <label className="block space-y-1.5 text-sm">
          Link do arquivo
          <input
            data-autofocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link do Google Drive ou https://… do arquivo"
            className="h-9 w-full rounded-[8px] border border-input bg-secondary px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </label>
        <p className="mt-3 text-xs text-muted-foreground">O arquivo precisa estar compartilhado por link. Importar por link aceita até {URL_VIDEO_LIMIT / MB} MB por vídeo (e {LIMITS.image / MB} MB por imagem); para vídeos maiores, use o envio direto.</p>
      </Modal>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary px-16 py-12 text-lg font-semibold">
            <UploadCloud className="size-10 text-primary" /> Solte para enviar
          </div>
        </div>
      )}

      {/* in the Library the progress stays in the bar; in the wizard it shows inside the dialog */}
      {(compact ? rows.length > 0 || errors.length > 0 || !!done : !!done) && (
        <ul className="basis-full space-y-1 text-sm">
          {done && <li className="text-success">{done}</li>}
          {compact && !dialogOpen && errors.filter((e) => e.endsWith(UNSUPPORTED)).map((e, i) => <li key={`e${i}`} className="text-destructive">{e}</li>)}
          {compact && rows.map((l, i) => (
            <li key={i} className={l.state === "erro" ? "text-destructive" : "text-muted-foreground"}>
              {l.name} — {l.state === "enviando" ? "enviando…" : l.state === "ok" ? "pronto" : l.msg}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

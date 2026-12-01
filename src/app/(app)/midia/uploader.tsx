"use client";
import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Upload, UploadCloud, X } from "lucide-react";
import { IconCheck, IconFolder, IconUpload, IconX } from "@/components/icons/tabler";
import { IconFolderPlus } from "@/components/icons/tabler-midia";
import { DriveLogo } from "@/components/app/drive-logo";
import { Modal } from "@/components/app/modal";
import { Dica } from "@/components/dica";
import { Button, buttonVariants } from "@/components/ui/button";
import { LIMITS, MB, URL_VIDEO_LIMIT } from "@/lib/media-rules";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Select } from "@/components/app/select";
import { selectClass } from "@/components/app/filter-bar";
import { criarPastaRapida, finalizarUpload, importarPorLink, iniciarUpload } from "./actions";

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
const ACEITOS = /\.(jpe?g|png|webp|mp4|mov)$/i;
const NAO_SUPORTADO = "Tipo de arquivo não suportado";
const NOVA = "__nova"; // destino = a pasta nova (ainda não criada) com o nome confirmado
const CRIAR = "__criar"; // opção "Nova pasta..." do seletor: troca o seletor pelo campo do nome

// `compact` = barra da Biblioteca de Mídia (lá soltar arquivos em qualquer ponto da tela também envia)
// `pastas` = a janela mostra "Pasta (opcional)" para escolher o destino (começa na pasta atual)
export function Uploader({ pasta, pastas, uploadLabel = "Upload", uploadClassName, compact }: { pasta: string | null; pastas?: { id: string; label: string }[]; uploadLabel?: string; uploadClassName?: string; compact?: boolean }) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [drive, setDrive] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [intro, setIntro] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [janela, setJanela] = useState(false); // "Upload de Mídia"
  const [sobre, setSobre] = useState(false); // arrastando sobre a área da janela
  const [erros, setErros] = useState<string[]>([]);
  const [destino, setDestino] = useState(pasta ?? "");
  const [novaPasta, setNovaPasta] = useState(""); // nome confirmado da pasta nova
  const [criando, setCriando] = useState(false); // campo "Nome da nova pasta" no lugar do seletor
  const [rascunho, setRascunho] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const enviarRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  // os ouvintes da janela leem sempre a versão atual
  useEffect(() => { busyRef.current = busy; enviarRef.current = enviar; });

  // na Biblioteca, arrastar arquivos sobre a tela mostra "Solte para enviar"; no assistente só a janela aceita (como na referência)
  useEffect(() => {
    if (!compact) return;
    let n = 0;
    const tem = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => { if (tem(e)) { n++; setArrastando(true); } };
    const leave = (e: DragEvent) => { if (tem(e) && --n <= 0) { n = 0; setArrastando(false); } };
    const over = (e: DragEvent) => { if (tem(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!tem(e)) return;
      const tratado = e.defaultPrevented; // a área da janela de Upload já enviou (para a pasta escolhida lá)
      e.preventDefault(); n = 0; setArrastando(false);
      if (!tratado && !busyRef.current) void enviarRef.current([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragenter", enter); window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragleave", leave); window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, [compact]);

  // `alvo`: pasta de destino (soltar na tela = pasta atual; pela janela = a escolhida em "Pasta (opcional)")
  async function enviar(todos: File[], alvo: string | null = pasta) {
    if (!todos.length) return;
    // tipo fora da lista nem sai do navegador; o erro aparece na janela
    const ruins = todos.filter((f) => !ACEITOS.test(f.name));
    const files = todos.filter((f) => ACEITOS.test(f.name));
    setErros(ruins.map((f) => `${f.name}: ${NAO_SUPORTADO}`));
    if (!files.length) return;
    setBusy(true);
    let folderId = alvo;
    if (alvo === NOVA) {
      const r = await criarPastaRapida(novaPasta);
      if (!r.ok) { setErros((e) => [...e, r.error]); setBusy(false); return; }
      folderId = r.id;
      setDestino(r.id); setNovaPasta("");
    }
    setDone(null);
    setLinhas(files.map((f) => ({ nome: f.name, estado: "enviando" })));
    const set = (i: number, l: Partial<Linha>) => setLinhas((cur) => cur.map((x, j) => (j === i ? { ...x, ...l } : x)));
    const sb = createClient();
    const falhas: string[] = [];
    for (const [i, f] of files.entries()) {
      try {
        const meta = await lerMeta(f);
        const r = await iniciarUpload({ name: f.name, mime: f.type, size: f.size, folderId, ...meta });
        if (!r.ok) { set(i, { estado: "erro", msg: r.error }); falhas.push(`${f.name}: ${r.error}`); continue; }
        const { error } = await sb.storage.from("media").uploadToSignedUrl(r.path, r.token, f, { contentType: f.type || undefined });
        const fin = await finalizarUpload(r.mediaId, !error, error?.message);
        set(i, fin.ok ? { estado: "ok" } : { estado: "erro", msg: fin.error ?? "Falha no envio." });
        if (!fin.ok) falhas.push(`${f.name}: ${fin.error ?? "Falha no envio."}`);
      } catch {
        set(i, { estado: "erro", msg: "Falha no envio." });
        falhas.push(`${f.name}: Falha no envio.`);
      }
    }
    setBusy(false);
    setErros((e) => [...e, ...falhas]);
    // tudo certo: a janela fecha e a lista já mostra as mídias novas
    if (!falhas.length && !ruins.length) setJanela(false);
    router.refresh();
  }

  async function importar() {
    setBusy(true);
    setMsg(null);
    const r = await importarPorLink(link, pasta);
    setBusy(false);
    if (r.ok) { setLink(""); setDrive(false); setDone("Arquivo importado."); router.refresh(); } else setMsg(r.error);
  }

  const abrirDrive = () => { setMsg(null); setJanela(false); if (localStorage.getItem("adsforge:drive-intro")) setDrive(true); else setIntro(true); };
  const abrirUpload = () => { setErros([]); setLinhas([]); setDestino(pasta ?? ""); setNovaPasta(""); setCriando(false); setJanela(true); };
  const confirmarNova = () => { const n = rascunho.trim(); if (!n) return; setNovaPasta(n); setDestino(NOVA); setCriando(false); setRascunho(""); };
  const nomeDestino = destino === NOVA ? novaPasta : pastas?.find((o) => o.id === destino)?.label;
  const alvoJanela = pastas ? destino || null : pasta;

  return (
    <>
      <input ref={input} type="file" multiple hidden accept=".jpg,.jpeg,.png,.webp,.mp4,.mov" onChange={(e) => { void enviar([...(e.target.files ?? [])], alvoJanela); e.target.value = ""; }} />
      {/* os textos "Google Drive" e uploadLabel ficam no botão: o estado vazio do passo 1 aciona estes botões pelo texto */}
      <Dica text="Trazer do Google Drive">
        <Button type="button" variant="outline" className={compact ? "h-8 w-[133px]" : uploadClassName ? "h-8 px-2.5" : undefined} disabled={busy} onClick={abrirDrive}><DriveLogo className={cn("size-4", !compact && uploadClassName ? "mr-1.5" : "mr-2")} />Google Drive</Button>
      </Dica>
      <Button type="button" disabled={busy} className={compact ? "h-8 w-[94px]" : uploadClassName} onClick={abrirUpload}><IconUpload className="mr-2" />{uploadLabel}</Button>

      <Dialog.Root open={janela} onOpenChange={(o) => { if (!busy) setJanela(o); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-150 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <Dialog.Popup initialFocus={area} className={cn("fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-[14px] border border-border bg-background p-6 shadow-lg outline-none transition-[opacity,scale] duration-200 data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0", pastas ? "sm:max-w-2xl" : "max-w-xl")}>
            {/* na Biblioteca a janela é a da referência de lá (sem ícone no título); no assistente, a do passo 1 */}
            <div className="flex flex-col gap-2 pr-6">
              <Dialog.Title className="flex items-center gap-2 text-lg font-semibold leading-none">{!pastas && <Upload className="size-5" />}Upload de Mídia</Dialog.Title>
              <Dialog.Description className="text-sm text-muted-foreground">{pastas ? "Faça o upload de imagens e vídeos para sua biblioteca" : "Envie imagens e vídeos diretamente para sua biblioteca"}</Dialog.Description>
            </div>
            <div
              ref={area} role="button" tabIndex={0} aria-label="Selecionar arquivos para enviar" aria-disabled={busy || undefined}
              onClick={() => !busy && input.current?.click()}
              onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !busy) { e.preventDefault(); input.current?.click(); } }}
              onDragOver={(e) => { e.preventDefault(); setSobre(true); }}
              onDragLeave={() => setSobre(false)}
              onDrop={(e) => { e.preventDefault(); setSobre(false); if (!busy) void enviar([...e.dataTransfer.files], alvoJanela); }}
              className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-[14px] border-2 border-dashed p-8 text-center outline-none transition-colors duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50", sobre ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/50")}
            >
              <span className="mb-2 flex size-16 items-center justify-center rounded-full bg-primary/10"><Upload className="size-8 text-primary" /></span>
              <p className="text-lg font-medium">{sobre ? "Solte os arquivos aqui" : "Arraste e solte seus arquivos"}</p>
              <p className="text-sm text-muted-foreground">ou clique para selecionar</p>
              <p className="text-sm text-muted-foreground">Imagens (JPG, PNG, WebP) / Vídeos (MP4, MOV)</p>
              <p className="text-xs text-muted-foreground">Imagens até {LIMITS.image / MB} MB, vídeos até {LIMITS.video / MB / 1024} GB</p>
            </div>
            {pastas && (
              <div>
                <label className="mb-2 block text-sm font-medium">Pasta (opcional)</label>
                {criando ? (
                  <div className="flex gap-2">
                    <input
                      autoFocus value={rascunho} onChange={(e) => setRascunho(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") confirmarNova(); }} maxLength={80} placeholder="Nome da nova pasta" aria-label="Nome da nova pasta" disabled={busy}
                      className="h-9 w-full min-w-0 rounded-[8px] border border-input bg-secondary px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    />
                    <Button type="button" size="icon" aria-label="Criar pasta" disabled={!rascunho.trim() || busy} onClick={confirmarNova}><IconCheck /></Button>
                    <Button type="button" size="icon" variant="outline" aria-label="Cancelar criação da pasta" onClick={() => { setCriando(false); setRascunho(""); }}><IconX /></Button>
                  </div>
                ) : (
                  <Select
                    value={destino} disabled={busy} aria-label="Pasta (opcional)" className={`${selectClass} w-full`}
                    onChange={(e) => { if (e.target.value === CRIAR) { setCriando(true); setNovaPasta(""); setDestino(pasta ?? ""); } else setDestino(e.target.value); }}
                  >
                    <option value=""><span className="text-muted-foreground">Sem pasta</span></option>
                    {novaPasta && <option value={NOVA}><span className="flex items-center gap-2"><IconFolderPlus className="size-4 text-green-500" />{novaPasta}<span className="text-xs text-muted-foreground">(nova)</span></span></option>}
                    {pastas.map((o) => <option key={o.id} value={o.id}><span className="flex items-center gap-2"><IconFolder className="size-4" />{o.label}</span></option>)}
                    <option value={CRIAR}><span className="flex items-center gap-2 text-primary"><IconFolderPlus className="size-4" />Nova pasta...</span></option>
                  </Select>
                )}
                {nomeDestino && !criando && <p className="mt-1 text-xs text-muted-foreground">Arquivos serão salvos em: <span className="font-medium">{nomeDestino}</span></p>}
              </div>
            )}
            {linhas.length > 0 && (
              <ul className="space-y-1 text-sm" aria-live="polite">
                {linhas.map((l, i) => <li key={i} className={l.estado === "erro" ? "text-destructive" : "text-muted-foreground"}>{l.nome} — {l.estado === "enviando" ? "enviando…" : l.estado === "ok" ? "pronto" : l.msg}</li>)}
              </ul>
            )}
            {erros.length > 0 && (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4">
                <p className="flex items-center gap-2 font-medium text-destructive"><AlertCircle className="size-5" />Erros no upload</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-destructive">{erros.map((e, i) => <li key={i}>{e}</li>)}</ul>
              </div>
            )}
            {pastas ? (
              <div className="border-t pt-4"><Button type="button" variant="outline" className="w-full" disabled={busy} onClick={abrirDrive}><DriveLogo className="mr-2 size-4" />Google Drive</Button></div>
            ) : (
              <>
                <div className="flex items-center gap-3 text-xs uppercase text-muted-foreground"><span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" /></div>
                <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={abrirDrive}><DriveLogo className="mr-2 size-4" />Google Drive</Button>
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
        onFinish={importar}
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

      {arrastando && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-primary px-16 py-12 text-lg font-semibold">
            <UploadCloud className="size-10 text-primary" /> Solte para enviar
          </div>
        </div>
      )}

      {/* na Biblioteca o andamento continua na barra; no assistente ele aparece dentro da janela */}
      {(compact ? linhas.length > 0 || erros.length > 0 || !!done : !!done) && (
        <ul className="basis-full space-y-1 text-sm">
          {done && <li className="text-emerald-400">{done}</li>}
          {compact && !janela && erros.filter((e) => e.endsWith(NAO_SUPORTADO)).map((e, i) => <li key={`e${i}`} className="text-destructive">{e}</li>)}
          {compact && linhas.map((l, i) => (
            <li key={i} className={l.estado === "erro" ? "text-destructive" : "text-muted-foreground"}>
              {l.nome} — {l.estado === "enviando" ? "enviando…" : l.estado === "ok" ? "pronto" : l.msg}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

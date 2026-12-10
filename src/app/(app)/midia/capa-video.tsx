"use client";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import { IconCheck, IconPhoto } from "@/components/icons/tabler";
import { cn } from "@/lib/utils";
import { definirCapa, imagensParaCapa, type ImagemCapa } from "./actions";

export type VideoCapa = { id: string; name: string; capa: string | null };

const input = "h-8 w-full rounded-lg border border-foreground/8 bg-background pl-9 pr-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

// "Definir capa": uma imagem pronta da biblioteca vira a miniatura do vídeo no criativo (sem capa, vale a gerada pela Meta).
// O pai monta a janela só com o vídeo aberto, com key do vídeo: cada abertura começa do zero.
export function CapaVideo({ video, onClose, onSalvo }: { video: VideoCapa; onClose: () => void; onSalvo: () => void }) {
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [imagens, setImagens] = useState<ImagemCapa[] | null>(null); // null = carregando
  const [escolhida, setEscolhida] = useState(video.capa);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let atual = true;
    imagensParaCapa(termo).then((r) => atual && setImagens(r), () => atual && setImagens([]));
    return () => { atual = false; };
  }, [termo]);

  const salvar = async (capa: string | null) => {
    setBusy(true); setErro(null);
    const r = await definirCapa(video.id, capa);
    setBusy(false);
    if (!r.ok) { setErro(r.error); return; }
    toast.success(capa ? "Capa definida" : "Capa removida");
    onSalvo();
  };

  return (
    <Modal
      bare open onClose={onClose} className="max-w-2xl" title={`Capa de ${video.name}`} finishLabel="Salvar capa" busy={busy} error={erro}
      finishDisabled={!escolhida || escolhida === video.capa} onFinish={() => void salvar(escolhida)}
      rodape={video.capa && <Button type="button" variant="ghost" size="sm" disabled={busy} className="text-destructive" onClick={() => void salvar(null)}>Remover capa</Button>}
    >
      <p className="text-sm text-muted-foreground">O anúncio mostra esta imagem antes de o vídeo tocar. Sem capa, a Meta usa um quadro do próprio vídeo.</p>
      <form className="relative" onSubmit={(e) => { e.preventDefault(); const t = busca.trim(); if (t !== termo) { setImagens(null); setTermo(t); } }}>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input data-autofocus type="search" value={busca} onChange={(e) => setBusca(e.target.value)} maxLength={80} placeholder="Buscar imagem..." aria-label="Buscar imagem pelo nome" className={input} />
      </form>
      <div className="grid max-h-[50vh] grid-cols-3 gap-2 overflow-y-auto rounded-lg border p-2 sm:grid-cols-5">
        {imagens === null && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">Carregando imagens…</p>}
        {imagens?.length === 0 && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">{termo ? "Nenhuma imagem com esse nome." : "Nenhuma imagem pronta na biblioteca."}</p>}
        {imagens?.map((m) => {
          const sel = m.id === escolhida;
          return (
            <button key={m.id} type="button" aria-pressed={sel} title={m.name} aria-label={m.name} onClick={() => setEscolhida(m.id)}
              className={cn("relative aspect-square cursor-pointer overflow-hidden rounded-lg border-2 transition-all", sel ? "border-primary ring-2 ring-primary/20" : "border-transparent hover:border-muted-foreground/30")}>
              {m.url ? /* eslint-disable-line @next/next/no-img-element */ <img src={m.url} alt={m.name} loading="lazy" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center bg-muted"><IconPhoto className="size-5 text-muted-foreground" /></span>}
              {sel && <span className="absolute inset-0 flex items-center justify-center bg-primary/20"><IconCheck className="size-6 text-primary" /></span>}
            </button>
          );
        })}
      </div>
      {imagens?.length === 50 && <p className="text-xs text-muted-foreground">Mostrando as 50 primeiras. Busque pelo nome para achar outras.</p>}
    </Modal>
  );
}

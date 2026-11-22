"use client";
import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import { parseApelidosCsv, type ApelidoRow } from "@/lib/csv";
import { importarApelidos } from "./actions";

const MAX_BYTES = 1_000_000;

export function ImportarApelidos() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ApelidoRow[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const fechar = () => { setOpen(false); setRows([]); setAvisos([]); setErro(null); setOk(null); };
  const ler = async (f: File | undefined) => {
    setErro(null); setOk(null); setRows([]); setAvisos([]);
    if (!f) return;
    if (f.size > MAX_BYTES) return setErro("Arquivo grande demais (máximo 1 MB).");
    const r = parseApelidosCsv(await f.text());
    setRows(r.rows); setAvisos(r.errors);
    if (!r.rows.length) setErro("Nenhuma linha válida encontrada.");
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Upload /> Importar apelidos</Button>
      <Modal
        open={open} onClose={fechar} title="Importar apelidos" finishLabel={ok ? "Concluir" : `Importar ${rows.length || ""}`.trim()} busy={busy} error={erro}
        finishDisabled={!ok && !rows.length}
        onFinish={() => {
          if (ok) { fechar(); return; }
          start(async () => {
            const r = await importarApelidos(rows);
            if (r.ok) { setOk(r.msg); router.refresh(); } else setErro(r.error);
          });
        }}
      >
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">Envie um arquivo CSV com duas colunas: <code>id</code> (ID da conta, com ou sem act_) e <code>apelido</code>. Contas que não existirem são ignoradas.</p>
          <input data-autofocus type="file" accept=".csv,text/csv" onChange={(e) => void ler(e.target.files?.[0])} className="block w-full text-sm" />
          {rows.length > 0 && <p>{rows.length} {rows.length === 1 ? "apelido pronto" : "apelidos prontos"} para importar.</p>}
          {avisos.length > 0 && (
            <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-xs text-amber-400">
              {avisos.slice(0, 20).map((a) => <li key={a}>{a}</li>)}
              {avisos.length > 20 && <li>... e mais {avisos.length - 20}</li>}
            </ul>
          )}
          {ok && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-emerald-400">{ok}</p>}
        </div>
      </Modal>
    </>
  );
}

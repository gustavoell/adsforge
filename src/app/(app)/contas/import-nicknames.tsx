"use client";
import { Check, Copy, Download, FileUp, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Modal } from "@/components/app/modal";
import { Button } from "@/components/ui/button";
import { parseNicknamesCsv, parseCsv, toCsv, type NicknameRow } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { importNicknames } from "./actions";
import { copyText } from "@/lib/copy";

const MAX_BYTES = 1_000_000;
const HEAD = ["account_name", "account_id", "nickname"];

// accepts the template (account_name, account_id, nickname) and converts it to the parser's id,apelido format; the old format still works
function normalize(text: string) {
  const all = parseCsv(text);
  const h = (all[0] ?? []).map((c) => c.trim().toLowerCase());
  const i = h.indexOf("account_id"), n = h.indexOf("nickname");
  if (i < 0 || n < 0) return text;
  return all.slice(1).map((r) => `${r[i] ?? ""},"${(r[n] ?? "").replace(/"/g, '""')}"`).join("\n");
}

type AccountNickname = { name: string; fbId: string; nickname: string | null };

// CSV template for filling in nicknames (also used by the selection bar, with only the selected accounts)
export function downloadNicknameTemplate(accounts: AccountNickname[]) {
  const table = [HEAD, ...accounts.map((c) => [c.name, c.fbId, c.nickname ?? ""])];
  const url = URL.createObjectURL(new Blob([toCsv(table)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = "modelo-apelidos.csv"; a.click(); URL.revokeObjectURL(url);
}

export function ImportNicknames({ accounts: accounts }: { accounts: AccountNickname[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<NicknameRow[]>([]);
  const [notices, setNotices] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [file, setFile] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, start] = useTransition();

  const tableRows = [HEAD, ...accounts.map((c) => [c.name, c.fbId, c.nickname ?? ""])];
  const close = () => { setOpen(false); setRows([]); setNotices([]); setError(null); setOk(null); setFile(null); };
  const copy = () => { void copyText(tableRows.map((r) => r.join("\t")).join("\n")).then((ok) => { if (!ok) return; setCopied(true); setTimeout(() => setCopied(false), 1500); }); };
  const download = () => downloadNicknameTemplate(accounts);
  const read = async (f: File | undefined) => {
    setError(null); setOk(null); setRows([]); setNotices([]); setFile(null);
    if (!f) return;
    if (f.size > MAX_BYTES) return setError("Arquivo grande demais (máximo 1 MB).");
    setFile(f.name);
    const r = parseNicknamesCsv(normalize(await f.text()));
    setRows(r.rows); setNotices(r.errors);
    if (!r.rows.length) setError("Nenhuma linha válida encontrada.");
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Upload /> Importar apelidos</Button>
      <Modal
        open={open} onClose={close} title="Importar apelidos" className="max-w-2xl" finishLabel={ok ? "Concluir" : `Importar ${rows.length || ""}`.trim()} busy={busy} error={error}
        finishDisabled={!ok && !rows.length}
        onFinish={() => {
          if (ok) { close(); return; }
          start(async () => {
            const r = await importNicknames(rows);
            if (r.ok) { setOk(r.msg); router.refresh(); } else setError(r.error);
          });
        }}
      >
        <div className="space-y-6 text-sm">
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 font-medium"><span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">1</span> Copie o modelo para sua planilha</h3>
            <p className="text-muted-foreground">Cole a tabela abaixo em uma planilha, preencha a coluna <code>nickname</code> e salve como CSV.</p>
            <ul className="space-y-0.5 text-xs text-muted-foreground">
              <li><code>account_name</code>: nome da conta (só para você se orientar)</li>
              <li><code>account_id</code>: ID da conta, com ou sem act_</li>
              <li><code>nickname</code>: apelido desejado (até 80 caracteres)</li>
            </ul>
            <div className="overflow-x-auto rounded-xl border border-foreground/8">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-left text-muted-foreground"><tr>{HEAD.map((h) => <th key={h} className="px-3 py-2 font-mono font-medium">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-foreground/8">
                  {accounts.slice(0, 3).map((c) => <tr key={c.fbId}><td className="px-3 py-1.5">{c.name}</td><td className="px-3 py-1.5 font-mono">{c.fbId}</td><td className="px-3 py-1.5 text-muted-foreground">{c.nickname ?? ""}</td></tr>)}
                  {accounts.length > 3 && <tr><td colSpan={3} className="px-3 py-1.5 text-muted-foreground">... e mais {accounts.length - 3} {accounts.length - 3 === 1 ? "conta" : "contas"}</td></tr>}
                  {!accounts.length && <tr><td colSpan={3} className="px-3 py-1.5 text-muted-foreground">Nenhuma conta sincronizada ainda.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={copy}>{copied ? <Check /> : <Copy />} {copied ? "Copiado" : "Copiar tabela"}</Button>
              <Button variant="outline" size="sm" onClick={download}><Download /> Baixar CSV</Button>
            </div>
          </section>
          <section className="space-y-3">
            <h3 className="flex items-center gap-2 font-medium"><span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">2</span> Envie o arquivo preenchido</h3>
            <label
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); void read(e.dataTransfer.files[0]); }}
              className={cn("flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed px-4 py-8 text-center text-muted-foreground transition-colors hover:border-primary/60", dragging ? "border-primary bg-primary/5" : "border-foreground/15")}
            >
              <FileUp className="size-6" />
              <span>{file ?? "Arraste o arquivo CSV aqui ou clique para escolher"}</span>
              <input data-autofocus type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void read(e.target.files?.[0])} />
            </label>
            {rows.length > 0 && <p>{rows.length} {rows.length === 1 ? "apelido pronto" : "apelidos prontos"} para importar.</p>}
            {notices.length > 0 && (
              <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-xs text-warning">
                {notices.slice(0, 20).map((a) => <li key={a}>{a}</li>)}
                {notices.length > 20 && <li>... e mais {notices.length - 20}</li>}
              </ul>
            )}
            {ok && <p role="status" className="rounded-lg bg-success/10 p-3 text-success">{ok}</p>}
          </section>
        </div>
      </Modal>
    </>
  );
}

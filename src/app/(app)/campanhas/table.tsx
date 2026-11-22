"use client";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ActionButton } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import type { BudgetKind } from "@/lib/meta/manage";
import { deleteObject, duplicateCampaign, setBudget, setStatus } from "./actions";

export type Row = {
  id: string; accountId: string; accountName: string; name: string; status: string; effective: string;
  canAct: boolean; budgetKind: BudgetKind | null; budgetLabel: string; budgetAmount: number;
  spend: string; results: string; costPerResult: string; impressions: string; ctr: string; reasons: string[];
};
type Level = "campaign" | "adset" | "ad";

const EFFECTIVE: Record<string, string> = {
  ACTIVE: "Ativo", PAUSED: "Pausado", DISAPPROVED: "Reprovado", WITH_ISSUES: "Com problemas", PENDING_REVIEW: "Em análise",
  CAMPAIGN_PAUSED: "Campanha pausada", ADSET_PAUSED: "Conjunto pausado", IN_PROCESS: "Processando", PREAPPROVED: "Pré-aprovado", PENDING_BILLING_INFO: "Pagamento pendente",
};

function BudgetEdit({ row, level }: { row: Row; level: "campaign" | "adset" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(row.budgetAmount));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!row.budgetKind) return <span className="text-muted-foreground">{level === "campaign" ? "No conjunto" : "—"}</span>;
  const kind = row.budgetKind;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        <span>{row.budgetLabel}</span>
        {row.canAct && <Button type="button" variant="ghost" size="icon-xs" title="Editar orçamento" onClick={() => setOpen(!open)}><Pencil /></Button>}
      </div>
      {open && (
        <div className="flex items-center gap-1">
          <input type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} className="h-7 w-24 rounded-lg border bg-background px-2 text-sm" aria-label="Novo orçamento" />
          <Button type="button" size="xs" disabled={pending} onClick={() => {
            setError(null);
            start(async () => {
              const r = await setBudget(row.accountId, level, row.id, kind, Number(value.replace(",", ".")));
              if (r.ok) setOpen(false); else setError(r.error);
              router.refresh();
            });
          }}>{pending ? "..." : "Salvar"}</Button>
        </div>
      )}
      {error && <p className="max-w-48 text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function ObjectsTable({ rows, level }: { rows: Row[]; level: Level }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nada encontrado para este filtro.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2">Nome</th><th className="px-3 py-2">Status</th>
            {level !== "ad" && <th className="px-3 py-2">Orçamento</th>}
            <th className="px-3 py-2">Gasto</th><th className="px-3 py-2">Resultados</th><th className="px-3 py-2">Custo/resultado</th>
            <th className="px-3 py-2">Impressões</th><th className="px-3 py-2">CTR</th><th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const on = r.status === "ACTIVE";
            return (
              <tr key={r.id} className="border-t align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground">{r.accountName}</div>
                  {r.reasons.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs text-destructive">{r.reasons.map((m) => <li key={m}>{m}</li>)}</ul>}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    {r.canAct ? (
                      <ActionButton
                        variant="ghost" size="xs" title={on ? "Pausar" : "Ativar"}
                        confirmText={on ? undefined : `Ativar “${r.name}”? Ele volta a gastar orçamento.`}
                        run={() => setStatus(r.accountId, level, r.id, on ? "PAUSED" : "ACTIVE")}
                      >
                        <span className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 ${on ? "justify-end bg-primary" : "justify-start bg-muted-foreground/40"}`}>
                          <span className="size-3 rounded-full bg-background" />
                        </span>
                      </ActionButton>
                    ) : null}
                    <span className={`rounded-full px-2 py-0.5 text-xs ${r.effective === "DISAPPROVED" ? "bg-destructive/10 text-destructive" : "bg-muted"}`}>{EFFECTIVE[r.effective] ?? "Outro"}</span>
                  </div>
                </td>
                {level !== "ad" && <td className="px-3 py-2"><BudgetEdit row={r} level={level} /></td>}
                <td className="px-3 py-2">{r.spend}</td><td className="px-3 py-2">{r.results}</td><td className="px-3 py-2">{r.costPerResult}</td>
                <td className="px-3 py-2">{r.impressions}</td><td className="px-3 py-2">{r.ctr}</td>
                <td className="px-3 py-2">
                  {r.canAct && (
                    <div className="flex gap-1">
                      {level === "campaign" && <ActionButton size="xs" confirmText={`Duplicar “${r.name}” com tudo dentro? A cópia nasce pausada.`} run={() => duplicateCampaign(r.accountId, r.id)}>Duplicar</ActionButton>}
                      <ActionButton size="xs" variant="destructive" confirmText={`Excluir “${r.name}” na Meta? Isso não pode ser desfeito.`} run={() => deleteObject(r.accountId, level, r.id)}>Excluir</ActionButton>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

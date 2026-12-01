// CSV puro (testado em tests/csv.test.ts): leitura de apelidos e geração de exportações

// aceita BOM, CRLF, aspas ("" = aspa literal) e separador , ou ; (detectado na primeira linha)
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const first = src.split(/\r?\n/).find((l) => l.trim() !== "") ?? "";
  const semi = first.match(/;/g)?.length ?? 0, comma = first.match(/,/g)?.length ?? 0;
  const sep = semi > comma || (semi === comma && /^\d+;/.test(first)) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
    } else if (ch === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export const MAX_APELIDOS = 2000;
export type ApelidoRow = { id: string; apelido: string };

// colunas `id,apelido` (cabeçalho opcional); linhas ruins viram avisos com o número da linha
export function parseApelidosCsv(text: string): { rows: ApelidoRow[]; errors: string[] } {
  const all = parseCsv(text);
  const errors: string[] = [];
  const rows: ApelidoRow[] = [];
  const hasHeader = /^(id|conta)$/i.test(all[0]?.[0]?.trim() ?? "");
  const seen = new Set<string>();
  all.forEach((r, i) => {
    if (i === 0 && hasHeader) return;
    const line = i + 1;
    const id = (r[0] ?? "").trim().replace(/^act_/i, "");
    const apelido = (r[1] ?? "").trim();
    if (!/^\d{3,25}$/.test(id)) return void errors.push(`Linha ${line}: ID de conta inválido.`);
    if (!apelido) return void errors.push(`Linha ${line}: apelido vazio.`);
    if (apelido.length > 80) return void errors.push(`Linha ${line}: apelido com mais de 80 caracteres.`);
    if (seen.has(id)) return void errors.push(`Linha ${line}: ID repetido.`);
    seen.add(id);
    rows.push({ id, apelido });
  });
  if (rows.length > MAX_APELIDOS) errors.push(`Máximo de ${MAX_APELIDOS} linhas por arquivo.`);
  return { rows: rows.slice(0, MAX_APELIDOS), errors };
}

// separador ; (padrão) e BOM para abrir direto no Excel pt-BR; texto que começa com = + - @ ganha ' (evita fórmula)
export function toCsv(rows: (string | number | null | undefined)[][], sep: ";" | "," | "\t" = ";"): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? "" : String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /["\r\n]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(sep)).join("\r\n");
}

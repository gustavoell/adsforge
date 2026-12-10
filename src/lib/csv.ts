// pure CSV (tested in tests/csv.test.ts): reading nicknames and generating exports

// accepts BOM, CRLF, quotes ("" = literal quote) and a , or ; separator (detected from the first line)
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

export const MAX_NICKNAMES = 2000;
export type NicknameRow = { id: string; nickname: string };

// `id,apelido` columns (optional header); bad rows become warnings with the line number
export function parseNicknamesCsv(text: string): { rows: NicknameRow[]; errors: string[] } {
  const all = parseCsv(text);
  const errors: string[] = [];
  const rows: NicknameRow[] = [];
  const hasHeader = /^(id|conta)$/i.test(all[0]?.[0]?.trim() ?? "");
  const seen = new Set<string>();
  all.forEach((r, i) => {
    if (i === 0 && hasHeader) return;
    const line = i + 1;
    const id = (r[0] ?? "").trim().replace(/^act_/i, "");
    const nickname = (r[1] ?? "").trim();
    if (!/^\d{3,25}$/.test(id)) return void errors.push(`Linha ${line}: ID de conta inválido.`);
    if (!nickname) return void errors.push(`Linha ${line}: apelido vazio.`);
    if (nickname.length > 80) return void errors.push(`Linha ${line}: apelido com mais de 80 caracteres.`);
    if (seen.has(id)) return void errors.push(`Linha ${line}: ID repetido.`);
    seen.add(id);
    rows.push({ id, nickname });
  });
  if (rows.length > MAX_NICKNAMES) errors.push(`Máximo de ${MAX_NICKNAMES} linhas por arquivo.`);
  return { rows: rows.slice(0, MAX_NICKNAMES), errors };
}

// ; separator (default) and BOM to open directly in pt-BR Excel; text starting with = + - @ gets a ' (prevents formulas)
export function toCsv(rows: (string | number | null | undefined)[][], sep: ";" | "," | "\t" = ";"): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? "" : String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /["\r\n]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(sep)).join("\r\n");
}

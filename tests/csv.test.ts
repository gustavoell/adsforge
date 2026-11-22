import { describe, expect, it } from "vitest";
import { parseApelidosCsv, parseCsv, toCsv } from "@/lib/csv";

describe("parseCsv", () => {
  it("lê aspas, vírgula dentro do campo, CRLF e BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","diz ""oi"""\r\n')).toEqual([["a", "b"], ["x, y", 'diz "oi"']]);
  });
  it("detecta ponto e vírgula e ignora linhas vazias", () => {
    expect(parseCsv("a;b\n\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("parseApelidosCsv", () => {
  it("aceita cabeçalho, prefixo act_ e aponta linhas ruins", () => {
    const r = parseApelidosCsv("id,apelido\nact_123,Loja A\nabc,X\n456,\n123,Repetido\n789,  Loja B ");
    expect(r.rows).toEqual([{ id: "123", apelido: "Loja A" }, { id: "789", apelido: "Loja B" }]);
    expect(r.errors).toEqual(["Linha 3: ID de conta inválido.", "Linha 4: apelido vazio.", "Linha 5: ID repetido."]);
  });
  it("sem cabeçalho também funciona e recusa apelido longo", () => {
    const r = parseApelidosCsv(`111,${"x".repeat(81)}\n222,ok`);
    expect(r.rows).toEqual([{ id: "222", apelido: "ok" }]);
    expect(r.errors).toHaveLength(1);
  });
});

describe("toCsv", () => {
  it("usa ; com BOM, escapa e neutraliza fórmulas", () => {
    expect(toCsv([["a;b", 'c"d', "=1+1", 5, null]])).toBe("﻿\"a;b\";\"c\"\"d\";'=1+1;5;");
  });
});

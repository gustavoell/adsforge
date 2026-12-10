import { describe, expect, it } from "vitest";
import { parseNicknamesCsv, parseCsv, toCsv } from "@/lib/csv";

describe("parseCsv", () => {
  it("reads quotes, comma inside a field, CRLF and BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","diz ""oi"""\r\n')).toEqual([["a", "b"], ["x, y", 'diz "oi"']]);
  });
  it("detects semicolons and ignores empty lines", () => {
    expect(parseCsv("a;b\n\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("parseCsv separator", () => {
  it("uses the first non-empty line and breaks ties with ; when it starts with a number", () => {
    expect(parseCsv("\n\na;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("123;Loja, A\n456;B")).toEqual([["123", "Loja, A"], ["456", "B"]]);
  });
  it("accepts quotes preceded by spaces", () => {
    expect(parseCsv('1,  "a, b"')).toEqual([["1", "a, b"]]);
  });
});

describe("parseNicknamesCsv", () => {
  it("accepts a header, the act_ prefix and points out bad lines", () => {
    const r = parseNicknamesCsv("id,apelido\nact_123,Loja A\nabc,X\n456,\n123,Repetido\n789,  Loja B ");
    expect(r.rows).toEqual([{ id: "123", nickname: "Loja A" }, { id: "789", nickname: "Loja B" }]);
    expect(r.errors).toEqual(["Linha 3: ID de conta inválido.", "Linha 4: apelido vazio.", "Linha 5: ID repetido."]);
  });
  it("works without a header too and rejects a long nickname", () => {
    const r = parseNicknamesCsv(`111,${"x".repeat(81)}\n222,ok`);
    expect(r.rows).toEqual([{ id: "222", nickname: "ok" }]);
    expect(r.errors).toHaveLength(1);
  });
});

describe("toCsv", () => {
  it("uses ; with BOM, escapes and neutralizes formulas", () => {
    expect(toCsv([["a;b", 'c"d', "=1+1", 5, null]])).toBe("﻿\"a;b\";\"c\"\"d\";'=1+1;5;");
  });
});

describe("toCsv separator", () => {
  it("comma and tab: joins and quotes only when the cell contains the separator", () => {
    expect(toCsv([["a,b", "c;d"]], ",")).toBe('﻿"a,b",c;d');
    expect(toCsv([["a\tb", "c,d"]], "\t")).toBe('﻿"a\tb"\tc,d');
  });
});

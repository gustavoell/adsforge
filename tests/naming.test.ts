import { describe, expect, it } from "vitest";
import { formatMinor, renderName, unknownVars, type NameVars } from "@/lib/naming";

const vars: NameVars = { conta: "Loja 1", data: new Date(2026, 10, 22), n: 1, campanha_n: 3, conjunto_n: 2, anuncio_n: 4, criativo: "v1", objetivo: "vendas", pais: "BR" };

describe("renderName", () => {
  it("substitui variáveis", () => {
    expect(renderName("{conta} | {data} | C{campanha_n}", vars)).toEqual({ name: "Loja 1 | 22/11 | C3", truncated: false });
  });
  it("mantém variável desconhecida", () => {
    expect(renderName("{xyz} {n}", vars).name).toBe("{xyz} 1");
  });
  it("corta em 400 bytes sem partir caractere", () => {
    const r = renderName("é😀".repeat(100) + "x".repeat(50), vars); // >450 bytes
    expect(Buffer.byteLength(r.name)).toBeLessThanOrEqual(400);
    expect(r.truncated).toBe(true);
    expect(r.name).not.toContain("�");
    expect(r.name.endsWith("😀") || r.name.endsWith("é")).toBe(true);
  });
});

describe("fuso e grafemas", () => {
  const d = new Date("2026-11-23T01:30:00Z");
  it("{data} respeita o fuso", () => {
    expect(renderName("{data}", { ...vars, data: d }).name).toBe("22/11");
    expect(renderName("{data}", { ...vars, data: d, timeZone: "UTC" }).name).toBe("23/11");
  });
  it("não parte emoji ZWJ", () => {
    const fam = "👨‍👩‍👧";
    for (let pad = 380; pad <= 400; pad++) {
      const r = renderName("x".repeat(pad) + fam.repeat(3), vars);
      expect(Buffer.byteLength(r.name)).toBeLessThanOrEqual(400);
      const tail = r.name.slice(pad);
      expect(tail.split(fam).join("")).toBe("");
    }
  });
});

describe("unknownVars", () => {
  it("lista só as desconhecidas", () => {
    expect(unknownVars("{xyz} {n}")).toEqual(["xyz"]);
  });
});

describe("formatMinor", () => {
  it("divide por 100", () => {
    expect(formatMinor(12345, "BRL").replace(/\s/g, " ")).toBe("R$ 123,45");
  });
  it("moeda sem decimais divide por 1", () => {
    expect(formatMinor(1500, "JPY")).toContain("1.500");
  });
  it("nulo vira traço", () => {
    expect(formatMinor(null, "BRL")).toBe("—");
  });
});

describe("variáveis novas", () => {
  const d = new Date("2026-03-05T01:30:00Z"); // 04/03 em São Paulo, 05/03 em UTC
  const v: NameVars = { ...vars, data: d, agora: new Date("2026-12-25T12:00:00Z"), apelido: "Lj", conta_id: "123456", orcamento: "CBO", estrutura: "1-3-2", seq_global: 7, pixel: "px9", lote: "abcd1234", paises: "BR+US" };
  const r = (t: string, o: Partial<NameVars> = {}) => renderName(t, { ...v, ...o }).name;
  it("tokens simples", () => {
    expect(r("{apelido}|{conta_id}|{orcamento}|{estrutura}|{seq_global}|{pixel}|{lote}|{paises}|{pais}")).toBe("Lj|123456|CBO|1-3-2|7|px9|abcd1234|BR+US|BR");
  });
  it("ausentes viram vazio", () => {
    expect(renderName("[{apelido}{pixel}]", vars).name).toBe("[]");
  });
  it("formatos de data no fuso", () => {
    expect(r("{data:DD_MM_AA} {data:DD-MM-AA} {data:DD.MM.AA} {data:DD/MM/AA} {data:DDMMAA} {data:DD_MM_AAAA} {data:DD.MM} {data:DD/MM} {data:DD_MM} {data:DD-MM}"))
      .toBe("04_03_26 04-03-26 04.03.26 04/03/26 040326 04_03_2026 04.03 04/03 04_03 04-03");
    expect(r("{data:MM_DD_AA} {data:MM-DD-AA} {data:MM.DD.AA} {data:MM/DD/AA} {data:MMDDAA} {data:MM_DD_AAAA} {data:MM_DD} {data:MM-DD} {data:MM.DD} {data:MM/DD}"))
      .toBe("03_04_26 03-04-26 03.04.26 03/04/26 030426 03_04_2026 03_04 03-04 03.04 03/04");
    expect(r("{data} {data:DD/MM}", { timeZone: "UTC" })).toBe("05/03 05/03");
  });
  it("ano, ano2, mes, dia", () => {
    expect(r("{ano} {ano2} {mes} {dia}")).toBe("2026 26 03 04");
  });
  it("hoje usa a data atual, não a programada", () => {
    expect(r("{hoje:DD_MM_AA}")).toBe("25_12_26");
    expect(renderName("{hoje:DD_MM}", { ...vars, data: d }).name).toBe("04_03");
  });
  it("sequencial com início e zeros", () => {
    expect(r("{n}", { n: 1, seqStart: "01" })).toBe("01");
    expect(r("{n}", { n: 9, seqStart: "01" })).toBe("09");
    expect(r("{n}", { n: 10, seqStart: "01" })).toBe("10");
    expect(r("{n}", { n: 3, seqStart: "5" })).toBe("7");
    expect(r("{n}", { n: 2, seqStart: "009" })).toBe("010");
    expect(r("{n}", { n: 4 })).toBe("4");
  });
  it("variáveis personalizadas", () => {
    expect(r("{x:oferta}-{x:nada}", { custom: { oferta: "BF" } })).toBe("BF-{x:nada}");
  });
  it("desconhecidos ficam como estão", () => {
    expect(r("{data:XX} {hoje} {n:1} {foo:bar}")).toBe("{data:XX} {hoje} {n:1} {foo:bar}");
  });
  it("unknownVars com argumentos", () => {
    expect(unknownVars("{data:DD_MM_AA} {hoje:MM/DD} {x:a} {ano2} {data:ZZ} {hoje} {foo:1}")).toEqual(["data:ZZ", "hoje", "foo:1"]);
    expect(unknownVars("{x:a} {x:b}", ["a"])).toEqual(["x:b"]);
  });
  it("mantém o corte de 400 bytes", () => {
    const x = renderName("{x:a}", { ...v, custom: { a: "é".repeat(300) } });
    expect(x.truncated).toBe(true);
    expect(Buffer.byteLength(x.name)).toBeLessThanOrEqual(400);
  });
});

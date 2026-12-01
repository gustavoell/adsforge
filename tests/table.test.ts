import { describe, expect, it } from "vitest";
import { loadVisible, paginate, saveVisible, sortRows } from "@/lib/table";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("paginate", () => {
  it("calcula intervalo e total de páginas", () => {
    expect(paginate(120, 2, 50)).toEqual({ page: 2, pages: 3, start: 50, end: 100, from: 51, to: 100 });
    expect(paginate(120, 3, 50)).toMatchObject({ from: 101, to: 120 });
  });
  it("vazio vira 0 a 0 e a página é limitada", () => {
    expect(paginate(0, 5, 25)).toEqual({ page: 1, pages: 1, start: 0, end: 0, from: 0, to: 0 });
    expect(paginate(30, 99, 25).page).toBe(2);
    expect(paginate(30, -3, 25).page).toBe(1);
  });
});

describe("sortRows", () => {
  const rows = [{ n: "b", v: 10 }, { n: "a", v: 2 }, { n: "", v: null }, { n: "c", v: 33 }];
  it("número como número, vazio sempre no fim", () => {
    expect(sortRows(rows, (r) => r.v, "asc").map((r) => r.v)).toEqual([2, 10, 33, null]);
    expect(sortRows(rows, (r) => r.v, "desc").map((r) => r.v)).toEqual([33, 10, 2, null]);
  });
  it("texto em pt-BR e sem dir mantém a ordem original sem mutar", () => {
    expect(sortRows(rows, (r) => r.n, "asc").map((r) => r.n)).toEqual(["a", "b", "c", ""]);
    expect(sortRows(rows, (r) => r.n, null)).toEqual(rows);
    expect(rows[0].n).toBe("b");
  });
});

describe("colunas visíveis", () => {
  const all = ["a", "b", "c"];
  it("sem nada salvo usa o padrão", () => expect(loadVisible(mem(), "t", all, ["a", "b"])).toEqual(["a", "b"]));
  it("salva e recupera por tabela, na ordem das colunas", () => {
    const s = mem();
    saveVisible(s, "t1", ["c", "a"]);
    expect(loadVisible(s, "t1", all, ["a"])).toEqual(["a", "c"]);
    expect(loadVisible(s, "t2", all, ["a"])).toEqual(["a"]);
  });
  it("descarta colunas que não existem mais, JSON ruim e storage ausente", () => {
    const s = mem();
    saveVisible(s, "t", ["x"]);
    expect(loadVisible(s, "t", all, ["b"])).toEqual(["b"]);
    s.setItem("adsforge:colunas:t", "{ruim");
    expect(loadVisible(s, "t", all, ["b"])).toEqual(["b"]);
    expect(loadVisible(null, "t", all, ["b"])).toEqual(["b"]);
  });
  it("coluna padrão nova (fora das que existiam ao salvar) aparece; a que o usuário escondeu continua escondida", () => {
    const s = mem();
    saveVisible(s, "t", ["a"], ["a", "b"]);
    expect(loadVisible(s, "t", ["a", "b", "c", "d"], ["a", "b", "c"])).toEqual(["a", "c"]);
    saveVisible(s, "t", ["a"]); // formato antigo: sem saber o que é novo, fica só o salvo
    expect(loadVisible(s, "t", ["a", "b", "c"], ["a", "b", "c"])).toEqual(["a"]);
  });
});

import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
const papel = vi.hoisted(() => ({ role: "dono" }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "u", role: papel.role, allowedAccountIds: new Set() }) }));
const espia = vi.hoisted(() => ({ chamadas: [] as unknown[] }));
vi.mock("@/lib/ia", async (orig) => {
  const m = await orig<typeof import("@/lib/ia")>();
  return { ...m, gerarTextos: async (i: unknown) => { espia.chamadas.push(i); return { ok: true, textos: { primaryTexts: [], headlines: [], descriptions: [] } }; } };
});

const { gerarTextos, iaInputSchema, SEM_CHAVE_IA } = await vi.importActual<typeof import("@/lib/ia")>("@/lib/ia");
const { gerarTextosIA } = await import("@/app/(app)/criar-campanha/actions");

const entrada = { primaryTexts: ["Tênis de corrida leve e confortável"], headlines: ["Corra mais"], descriptions: [], url: "https://loja.test/tenis?utm_source=fb&email=ana@x.test", pageName: "Loja Teste" };
const resposta = (o: Partial<Anthropic.Beta.BetaMessage>) => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ primaryTexts: ["a", " b ", "", "c", "d", "e", "f"], headlines: ["h1"], descriptions: ["d1"] }) }], ...o });
function falso(r: unknown) {
  const pedidos: Record<string, unknown>[] = [];
  const client = { beta: { messages: { create: async (p: Record<string, unknown>) => { pedidos.push(p); if (r instanceof Error) throw r; return r; } } } };
  return { client: client as never, pedidos };
}

describe("gerarTextos (cliente da Anthropic falso)", () => {
  it("sucesso: modelo, effort low, structured outputs, fallback e só o material do anúncio", async () => {
    const { client, pedidos } = falso(resposta({}));
    const r = await gerarTextos(entrada, client);
    expect(r).toEqual({ ok: true, textos: { primaryTexts: ["a", "b", "c", "d", "e"], headlines: ["h1"], descriptions: ["d1"] } });
    const p = pedidos[0];
    expect(p).toMatchObject({ model: "claude-opus-5-5", betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: "low", format: { type: "json_schema" } } });
    expect(p).not.toHaveProperty("thinking");
    const msg = JSON.stringify(p.messages);
    expect(msg).toContain("https://loja.test/tenis");
    expect(msg).not.toContain("utm_source"); // parâmetros da URL não vão
    expect(msg).not.toContain("ana@x.test");
    expect(msg).toContain("Loja Teste");
  });

  it("recusa: stop_reason refusal vira aviso, sem ler o conteúdo", async () => {
    const { client } = falso(resposta({ stop_reason: "refusal", content: [] }));
    const r = await gerarTextos(entrada, client);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/recusou/);
  });

  it("sem credencial: aviso de configuração em vez de quebrar", async () => {
    const { client } = falso(new Anthropic.CredentialsError("sem credencial"));
    expect(await gerarTextos(entrada, client)).toEqual({ ok: false, error: SEM_CHAVE_IA });
    expect(SEM_CHAVE_IA).toBe("A IA não está configurada: defina ANTHROPIC_API_KEY no .env.local");
  });

  it("chave recusada (401) e JSON fora do formato viram avisos", async () => {
    const e401 = new Anthropic.AuthenticationError(401, { type: "error", error: { type: "authentication_error", message: "x" } }, "x", new Headers());
    expect((await gerarTextos(entrada, falso(e401).client)).ok).toBe(false);
    const ruim = await gerarTextos(entrada, falso(resposta({ content: [{ type: "text", text: "não é json" }] as never })).client);
    expect(!ruim.ok && ruim.error).toMatch(/formato inesperado/);
  });
});

describe("validação da entrada", () => {
  beforeEach(() => { espia.chamadas.length = 0; papel.role = "dono"; });

  it("limites de tamanho e de quantidade; vazio recusa", () => {
    expect(iaInputSchema.safeParse(entrada).success).toBe(true);
    expect(iaInputSchema.safeParse({ ...entrada, primaryTexts: ["x".repeat(2001)] }).success).toBe(false);
    expect(iaInputSchema.safeParse({ ...entrada, headlines: Array(6).fill("t") }).success).toBe(false);
    expect(iaInputSchema.safeParse({ ...entrada, url: "x".repeat(2001) }).success).toBe(false);
    expect(iaInputSchema.safeParse({ primaryTexts: [" "], headlines: [], descriptions: [], url: "" }).success).toBe(false);
  });

  it("a server action valida antes de chamar a IA e barra o visualizador", async () => {
    const r = await gerarTextosIA({ primaryTexts: [], headlines: [], descriptions: [], url: "" });
    expect(r.ok).toBe(false);
    expect(await gerarTextosIA({ ...entrada, descriptions: "não é lista" })).toMatchObject({ ok: false });
    expect(espia.chamadas).toHaveLength(0);
    papel.role = "visualizador";
    expect(await gerarTextosIA(entrada)).toEqual({ ok: false, error: "Você não tem permissão para esta ação." });
    expect(espia.chamadas).toHaveLength(0);
    papel.role = "dono";
    expect((await gerarTextosIA(entrada)).ok).toBe(true);
    expect(espia.chamadas).toHaveLength(1);
  });
});

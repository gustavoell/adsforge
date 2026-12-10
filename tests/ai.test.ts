import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/activity", () => ({ logActivity: async () => {} }));
const roleState = vi.hoisted(() => ({ role: "dono" }));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "u", role: roleState.role, allowedAccountIds: new Set() }) }));
const spy = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock("@/lib/ai", async (orig) => {
  const m = await orig<typeof import("@/lib/ai")>();
  return { ...m, generateTexts: async (i: unknown) => { spy.calls.push(i); return { ok: true, texts: { primaryTexts: [], headlines: [], descriptions: [] } }; } };
});

const { generateTexts, aiInputSchema, AI_KEY_MISSING } = await vi.importActual<typeof import("@/lib/ai")>("@/lib/ai");
const { generateAiTexts } = await import("@/app/(app)/criar-campanha/actions");

const input = { primaryTexts: ["Tênis de corrida leve e confortável"], headlines: ["Corra mais"], descriptions: [], url: "https://loja.test/tenis?utm_source=fb&email=ana@x.test", pageName: "Loja Teste" };
const response = (o: Partial<Anthropic.Beta.BetaMessage>) => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ primaryTexts: ["a", " b ", "", "c", "d", "e", "f"], headlines: ["h1"], descriptions: ["d1"] }) }], ...o });
function fakeClient(r: unknown) {
  const requests: Record<string, unknown>[] = [];
  const client = { beta: { messages: { create: async (p: Record<string, unknown>) => { requests.push(p); if (r instanceof Error) throw r; return r; } } } };
  return { client: client as never, requests };
}

describe("generateTexts (fake Anthropic client)", () => {
  it("success: model, low effort, structured outputs, fallback and only the ad material", async () => {
    const { client, requests } = fakeClient(response({}));
    const r = await generateTexts(input, client);
    expect(r).toEqual({ ok: true, texts: { primaryTexts: ["a", "b", "c", "d", "e"], headlines: ["h1"], descriptions: ["d1"] } });
    const p = requests[0];
    expect(p).toMatchObject({ model: "claude-opus-5-5", betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: "low", format: { type: "json_schema" } } });
    expect(p).not.toHaveProperty("thinking");
    const msg = JSON.stringify(p.messages);
    expect(msg).toContain("https://loja.test/tenis");
    expect(msg).not.toContain("utm_source"); // URL parameters are not sent
    expect(msg).not.toContain("ana@x.test");
    expect(msg).toContain("Loja Teste");
  });

  it("refusal: stop_reason refusal becomes a notice, without reading the content", async () => {
    const { client } = fakeClient(response({ stop_reason: "refusal", content: [] }));
    const r = await generateTexts(input, client);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/recusou/);
  });

  it("no credential: configuration notice instead of crashing", async () => {
    const { client } = fakeClient(new Anthropic.CredentialsError("sem credencial"));
    expect(await generateTexts(input, client)).toEqual({ ok: false, error: AI_KEY_MISSING });
    expect(AI_KEY_MISSING).toBe("A IA não está configurada: defina ANTHROPIC_API_KEY no .env.local");
  });

  it("rejected key (401) and malformed JSON become notices", async () => {
    const e401 = new Anthropic.AuthenticationError(401, { type: "error", error: { type: "authentication_error", message: "x" } }, "x", new Headers());
    expect((await generateTexts(input, fakeClient(e401).client)).ok).toBe(false);
    const bad = await generateTexts(input, fakeClient(response({ content: [{ type: "text", text: "não é json" }] as never })).client);
    expect(!bad.ok && bad.error).toMatch(/formato inesperado/);
  });
});

describe("input validation", () => {
  beforeEach(() => { spy.calls.length = 0; roleState.role = "dono"; });

  it("size and count limits; empty is rejected", () => {
    expect(aiInputSchema.safeParse(input).success).toBe(true);
    expect(aiInputSchema.safeParse({ ...input, primaryTexts: ["x".repeat(2001)] }).success).toBe(false);
    expect(aiInputSchema.safeParse({ ...input, headlines: Array(6).fill("t") }).success).toBe(false);
    expect(aiInputSchema.safeParse({ ...input, url: "x".repeat(2001) }).success).toBe(false);
    expect(aiInputSchema.safeParse({ primaryTexts: [" "], headlines: [], descriptions: [], url: "" }).success).toBe(false);
  });

  it("the server action validates before calling the AI and blocks the viewer", async () => {
    const r = await generateAiTexts({ primaryTexts: [], headlines: [], descriptions: [], url: "" });
    expect(r.ok).toBe(false);
    expect(await generateAiTexts({ ...input, descriptions: "não é lista" })).toMatchObject({ ok: false });
    expect(spy.calls).toHaveLength(0);
    roleState.role = "visualizador";
    expect(await generateAiTexts(input)).toEqual({ ok: false, error: "Você não tem permissão para esta ação." });
    expect(spy.calls).toHaveLength(0);
    roleState.role = "dono";
    expect((await generateAiTexts(input)).ok).toBe(true);
    expect(spy.calls).toHaveLength(1);
  });
});

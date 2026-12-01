import { beforeEach, describe, expect, it, vi } from "vitest";
import { MetaError } from "@/lib/meta/client";

const st = vi.hoisted(() => ({
  auth: { id: "C1", kind: "profile", name: "P", businessId: null, token: "TOKEN_SECRETO", appSecret: "SEGREDO_APP" } as unknown,
  graph: vi.fn(),
}));
vi.mock("@/lib/auth/require-member", () => ({ requireMember: async () => ({ userId: "U1", role: "dono", allowedAccountIds: new Set() }) }));
vi.mock("@/lib/meta/catalogs", () => ({ connectionAuth: async () => st.auth }));
vi.mock("@/lib/meta/client", async (orig) => ({ ...(await orig<typeof import("@/lib/meta/client")>()), graph: st.graph }));

import { GET } from "@/app/(app)/conexoes/foto/[id]/route";

const ID = "00000000-0000-4000-8000-000000000001";
const FOTO = "https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=1";
const chamar = (id: string) => GET(new Request(`http://localhost/conexoes/foto/${id}`), { params: Promise.resolve({ id }) });

describe("foto do perfil", () => {
  beforeEach(() => {
    st.auth = { id: ID, kind: "profile", name: "P", businessId: null, token: "TOKEN_SECRETO", appSecret: "SEGREDO_APP" };
    st.graph.mockReset();
  });

  it("id inválido dá 404 sem chamar a Meta", async () => {
    expect((await chamar("x")).status).toBe(404);
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("conexão inexistente dá 404", async () => {
    st.auth = null;
    expect((await chamar(ID)).status).toBe(404);
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("redireciona para a foto do CDN da Meta sem expor o token", async () => {
    st.graph.mockResolvedValue({ data: { url: FOTO } });
    const r = await chamar(ID);
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe(FOTO);
    expect(r.headers.get("Cache-Control")).toBe("private, max-age=86400");
    expect(st.graph).toHaveBeenCalledWith("TOKEN_SECRETO", "me/picture", { params: { redirect: false, width: 100, height: 100 }, appSecret: "SEGREDO_APP" });
    const tudo = JSON.stringify([...r.headers]) + (await r.text());
    expect(tudo).not.toContain("TOKEN_SECRETO");
    expect(tudo).not.toContain("SEGREDO_APP");
  });

  it("URL de outro host dá 404", async () => {
    st.graph.mockResolvedValue({ data: { url: "https://evil.example/x.jpg" } });
    expect((await chamar(ID)).status).toBe(404);
    st.graph.mockResolvedValue({ data: { url: "https://fbsbx.com.evil.example/x.jpg" } });
    expect((await chamar(ID)).status).toBe(404);
  });

  it("erro da Meta dá 404", async () => {
    st.graph.mockRejectedValue(new MetaError("x", 190, "auth", "Token vencido"));
    const r = await chamar(ID);
    expect(r.status).toBe(404);
    expect(r.headers.get("Location")).toBeNull();
  });
});

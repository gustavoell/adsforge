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
const PHOTO = "https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=1";
const call = (id: string) => GET(new Request(`http://localhost/conexoes/foto/${id}`), { params: Promise.resolve({ id }) });

describe("profile photo", () => {
  beforeEach(() => {
    st.auth = { id: ID, kind: "profile", name: "P", businessId: null, token: "TOKEN_SECRETO", appSecret: "SEGREDO_APP" };
    st.graph.mockReset();
  });

  it("invalid id gives 404 without calling Meta", async () => {
    expect((await call("x")).status).toBe(404);
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("nonexistent connection gives 404", async () => {
    st.auth = null;
    expect((await call(ID)).status).toBe(404);
    expect(st.graph).not.toHaveBeenCalled();
  });

  it("redirects to the photo on the Meta CDN without exposing the token", async () => {
    st.graph.mockResolvedValue({ data: { url: PHOTO } });
    const r = await call(ID);
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe(PHOTO);
    expect(r.headers.get("Cache-Control")).toBe("private, max-age=86400");
    expect(st.graph).toHaveBeenCalledWith("TOKEN_SECRETO", "me/picture", { params: { redirect: false, width: 100, height: 100 }, appSecret: "SEGREDO_APP" });
    const everything = JSON.stringify([...r.headers]) + (await r.text());
    expect(everything).not.toContain("TOKEN_SECRETO");
    expect(everything).not.toContain("SEGREDO_APP");
  });

  it("URL from another host gives 404", async () => {
    st.graph.mockResolvedValue({ data: { url: "https://evil.example/x.jpg" } });
    expect((await call(ID)).status).toBe(404);
    st.graph.mockResolvedValue({ data: { url: "https://fbsbx.com.evil.example/x.jpg" } });
    expect((await call(ID)).status).toBe(404);
  });

  it("Meta error gives 404", async () => {
    st.graph.mockRejectedValue(new MetaError("x", 190, "auth", "Token vencido"));
    const r = await call(ID);
    expect(r.status).toBe(404);
    expect(r.headers.get("Location")).toBeNull();
  });
});

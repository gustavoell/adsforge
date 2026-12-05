import { describe, expect, it } from "vitest";
import { dispositivo, semMigracao } from "@/app/(app)/configuracoes/sessoes";

describe("Sessões Ativas", () => {
  it("lê navegador e sistema do user_agent (Edge antes de Chrome, Chrome antes de Safari)", () => {
    expect(dispositivo("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0")).toEqual({ navegador: "Edge", sistema: "Windows", celular: false });
    expect(dispositivo("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15")).toEqual({ navegador: "Safari", sistema: "macOS", celular: false });
    expect(dispositivo("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")).toEqual({ navegador: "Chrome", sistema: "Android", celular: true });
    expect(dispositivo("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1")).toMatchObject({ navegador: "Chrome", sistema: "iOS", celular: true });
    expect(dispositivo(null)).toEqual({ navegador: "Navegador desconhecido", sistema: "sistema desconhecido", celular: false });
  });
  it("reconhece a função inexistente (migração 0021 não aplicada)", () => {
    expect(semMigracao({ code: "PGRST202" })).toBe(true);
    expect(semMigracao({ code: "42883" })).toBe(true);
    expect(semMigracao({ code: "42501" })).toBe(false);
    expect(semMigracao(null)).toBe(false);
  });
});

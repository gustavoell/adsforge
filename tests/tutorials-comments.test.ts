import { describe, expect, it } from "vitest";
import { formatCount, commentDate, mergeComments, toComment, validateComment, type TutorialComment } from "@/app/(app)/tutoriais/comments-logic";

describe("validateComment", () => {
  it("counts without leading and trailing spaces", () => {
    expect(validateComment("")).toBe("curto");
    expect(validateComment("  a  ")).toBe("curto");
    expect(validateComment(" ok ")).toBeNull();
    expect(validateComment("x".repeat(1000))).toBeNull();
    expect(validateComment(`  ${"x".repeat(1000)}  `)).toBeNull();
    expect(validateComment("x".repeat(1001))).toBe("longo");
  });
});

describe("formatCount", () => {
  it("thousands separator", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(1000)).toBe("1.000");
  });
});

describe("commentDate", () => {
  const now = new Date("2026-12-01T15:00:00Z");
  it("relative up to 7 days", () => {
    expect(commentDate("2026-12-01T14:55:00Z", now)).toBe("há 5 minutos");
    expect(commentDate("2026-12-01T12:00:00Z", now)).toBe("há 3 horas");
    expect(commentDate("2026-11-30T15:00:00Z", now)).toBe("ontem");
    expect(commentDate("2026-11-26T15:00:00Z", now)).toBe("há 5 dias");
  });
  it("absolute from 7 days on", () => {
    expect(commentDate("2026-11-24T15:00:00Z", now)).toBe("24 de nov. de 2026");
  });
});

describe("toComment and mergeComments", () => {
  const row = { id: "1", user_id: "u1", author_name: "Ana", body: "Bom", created_at: "2026-12-01T10:00:00Z" };
  it("marks mine", () => {
    expect(toComment(row, "u1")).toEqual({ id: "1", author: "Ana", text: "Bom", createdAt: row.created_at, mine: true });
    expect(toComment({ ...row, user_id: null }, "u1").mine).toBe(false);
  });
  it("does not repeat comments already shown", () => {
    const c = (id: string): TutorialComment => ({ id, author: "A", text: "t", createdAt: "", mine: false });
    expect(mergeComments([c("1"), c("2")], [c("2"), c("3")]).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
  it("1st page shifting after posting does not lose the former last one (as in Carregar mais)", () => {
    const c = (id: string): TutorialComment => ({ id, author: "A", text: "t", createdAt: "", mine: false });
    const extras = mergeComments(mergeComments([c("1"), c("2")], []), [c("3")]); // 1st page + 2nd
    const shifted = [c("novo"), c("1")]; // "2" dropped off the server's 1st page
    expect(mergeComments(shifted, extras).map((x) => x.id)).toEqual(["novo", "1", "2", "3"]);
  });
});

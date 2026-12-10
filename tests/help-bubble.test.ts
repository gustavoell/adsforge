import { describe, expect, it } from "vitest";
import { nearestCorner } from "@/components/help-bubble";

describe("nearestCorner", () => {
  it("drops into the corner of the screen half where the button stopped", () => {
    expect(nearestCorner(1000, 700, 1200, 800)).toBe("bottom-right");
    expect(nearestCorner(100, 700, 1200, 800)).toBe("bottom-left");
    expect(nearestCorner(1000, 100, 1200, 800)).toBe("top-right");
    expect(nearestCorner(100, 100, 1200, 800)).toBe("top-left");
  });
});

import { describe, expect, it } from "vitest";
import { varListPosition } from "@/lib/naming";

const p = { x: 100, y: 50, w: 1000, h: 500 }; // Popup from 50 to 550

describe("varListPosition", () => {
  it("opens below when it fits, without cutting the height", () => {
    expect(varListPosition(p, { left: 300, top: 80, bottom: 100 })).toEqual({ left: 200, alt: 320, top: 56 });
  });
  it("opens above when there's not enough room below and more room above", () => {
    expect(varListPosition(p, { left: 300, top: 480, bottom: 500 })).toEqual({ left: 200, alt: 320, bottom: 76 });
  });
  it("without full room on either side, limits the height to the larger side", () => {
    // 200 below, 180 above: stays below with 188px
    expect(varListPosition(p, { left: 300, top: 230, bottom: 350 })).toEqual({ left: 200, alt: 188, top: 306 });
    // 150 below, 230 above: goes above with 218px
    expect(varListPosition(p, { left: 300, top: 280, bottom: 400 })).toEqual({ left: 200, alt: 218, bottom: 276 });
  });
  it("doesn't go past the Popup's right edge", () => {
    expect(varListPosition(p, { left: 1090, top: 80, bottom: 100 }).left).toBe(730);
  });
});

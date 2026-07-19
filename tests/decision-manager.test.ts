import { describe, expect, it } from "vitest";
import { getNextVisibleCount, getVisibleDecisionItems } from "../src/decision-manager";

describe("decision manager pagination helpers", () => {
  it("keeps phone-friendly pages bounded and load-more incremental", () => {
    const items = Array.from({ length: 80 }, (_, index) => `item-${index}`);

    expect(getVisibleDecisionItems(items, 25)).toHaveLength(25);
    expect(getNextVisibleCount(25, items.length, 25)).toBe(50);
    expect(getNextVisibleCount(75, items.length, 25)).toBe(80);
  });
});

import { describe, expect, it } from "vitest";
import { getManagedRanges, isSelectionEligibleForDecision, selectionIntersectsManagedRanges } from "../src/selection";

describe("managed selection boundaries", () => {
  it("rejects selections that intersect managed decision/tandem fences or exceed prose", () => {
    const raw = [
      "Alpha text",
      "```decision-blocks",
      '{"schemaVersion":1,"items":[]}',
      "```",
      "```tandem-comments",
      "{}",
      "```",
    ].join("\n");

    expect(getManagedRanges(raw)).toHaveLength(2);
    expect(selectionIntersectsManagedRanges(raw, 12, 25)).toBe(true);
    expect(isSelectionEligibleForDecision(raw, 0, 5)).toBe(true);
    expect(isSelectionEligibleForDecision(raw, 0, raw.length)).toBe(false);
    expect(isSelectionEligibleForDecision(raw, 12, 25)).toBe(false);
  });
});

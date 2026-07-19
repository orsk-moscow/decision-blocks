import { describe, expect, it } from "vitest";
import { createSummaryPill } from "../../src/ui/render";

describe("createSummaryPill", () => {
  it("renders unresolved counts and orphan metadata", () => {
    const pill = createSummaryPill({
      total: 4,
      actionable: 3,
      open: 2,
      dueDeferred: 1,
      futureDeferred: 0,
      unresolved: 3,
      decided: 1,
      deferred: 1,
      orphaned: 2,
    });

    expect(pill.className).toContain("decision-blocks-pill");
    expect(pill.textContent).toBe("3 actionable · 4 total");
    expect(pill.dataset.hasOrphans).toBe("true");
  });
});

import { describe, expect, it } from "vitest";
import { findBatchDecisionTargets, resolveCurrentDecisionTarget } from "../src/targeting";

describe("targeting", () => {
  it("resolves a generic nonblank prose line", () => {
    const raw = "Alpha line\n\nBeta line";
    const target = resolveCurrentDecisionTarget(raw, raw.indexOf("Alpha"));

    expect(target).toEqual({
      kind: "line",
      start: 0,
      end: "Alpha line".length,
      label: "Alpha line",
    });
  });

  it("resolves a list item including indented continuation until the next sibling", () => {
    const raw = ["- Parent item", "  continuation text", "- Next item"].join("\n");
    const target = resolveCurrentDecisionTarget(raw, raw.indexOf("continuation"));

    expect(target?.kind).toBe("list-item");
    expect(target?.label).toBe("Parent item");
    expect(target?.start).toBe(0);
    expect(raw.slice(target!.start, target!.end)).toBe("- Parent item\n  continuation text");
  });

  it("prefers the nested child item when the cursor is inside nested content", () => {
    const raw = ["- Parent", "  - Child item", "    child continuation", "- Next"].join("\n");
    const target = resolveCurrentDecisionTarget(raw, raw.indexOf("child continuation"));

    expect(target?.kind).toBe("list-item");
    expect(target?.label).toBe("Child item");
    expect(raw.slice(target!.start, target!.end)).toBe("  - Child item\n    child continuation");
  });

  it("supports task items, ordered items, and CRLF offsets", () => {
    const raw = ["- [x] Ship mobile", "1. Review rollout"].join("\r\n");
    const taskTarget = resolveCurrentDecisionTarget(raw, raw.indexOf("Ship"));
    const orderedTarget = resolveCurrentDecisionTarget(raw, raw.indexOf("Review"));
    const batch = findBatchDecisionTargets(raw);

    expect(taskTarget?.label).toBe("Ship mobile");
    expect(orderedTarget?.label).toBe("Review rollout");
    expect(batch.map((target) => target.label)).toEqual(["Ship mobile", "Review rollout"]);
  });

  it("resolves table data rows and rejects separator rows", () => {
    const raw = ["| Name | Status |", "| --- | --- |", "| API | Ready |", "| UI | Pending |"].join("\n");

    expect(resolveCurrentDecisionTarget(raw, raw.indexOf("API"))).toEqual({
      kind: "table-row",
      start: raw.indexOf("| API | Ready |"),
      end: raw.indexOf("| API | Ready |") + "| API | Ready |".length,
      label: "API | Ready",
    });
    expect(resolveCurrentDecisionTarget(raw, raw.indexOf("---"))).toBeNull();
  });

  it("rejects blank lines, managed fences, and ordinary fenced code blocks", () => {
    const raw = [
      "Intro",
      "",
      "```ts",
      "const value = 1;",
      "```",
      "```decision-blocks",
      '{"schemaVersion":1,"items":[]}',
      "```",
    ].join("\n");

    expect(resolveCurrentDecisionTarget(raw, raw.indexOf("\n\n") + 1)).toBeNull();
    expect(resolveCurrentDecisionTarget(raw, raw.indexOf("value"))).toBeNull();
    expect(resolveCurrentDecisionTarget(raw, raw.indexOf("schemaVersion"))).toBeNull();
  });

  it("excludes leading YAML frontmatter, including list-like entries and BOM-prefixed files", () => {
    const raw = [
      "\uFEFF---",
      "Tags:",
      "  - system/reports",
      "Aliases:",
      "  - system",
      "---",
      "- Real item",
      "| Name | State |",
      "| --- | --- |",
      "| API | Open |",
    ].join("\n");

    expect(resolveCurrentDecisionTarget(raw, raw.indexOf("system/reports"))).toBeNull();
    expect(resolveCurrentDecisionTarget(raw, raw.indexOf("system\n"))).toBeNull();
    expect(findBatchDecisionTargets(raw).map((target) => target.label)).toEqual(["Real item", "API | Open"]);
  });

  it("keeps duplicate text rows distinct by offset", () => {
    const raw = ["- Repeat", "- Repeat", "| Col | Val |", "| --- | --- |", "| Repeat | Same |", "| Repeat | Same |"].join("\n");
    const batch = findBatchDecisionTargets(raw);

    expect(batch).toHaveLength(4);
    expect(batch[0].start).not.toBe(batch[1].start);
    expect(batch[2].start).not.toBe(batch[3].start);
  });

  it("returns batch targets in document order and excludes prose lines, separators, and fenced content", () => {
    const raw = [
      "Intro paragraph",
      "- list item | not a table",
      "```md",
      "- hidden",
      "```",
      "| Head | State |",
      "| --- | --- |",
      "| A | Open |",
      "1. Ordered",
    ].join("\n");

    expect(findBatchDecisionTargets(raw)).toEqual([
      {
        kind: "list-item",
        start: raw.indexOf("- list item | not a table"),
        end: raw.indexOf("- list item | not a table") + "- list item | not a table".length,
        label: "list item | not a table",
      },
      {
        kind: "table-row",
        start: raw.indexOf("| A | Open |"),
        end: raw.indexOf("| A | Open |") + "| A | Open |".length,
        label: "A | Open",
      },
      {
        kind: "list-item",
        start: raw.indexOf("1. Ordered"),
        end: raw.indexOf("1. Ordered") + "1. Ordered".length,
        label: "Ordered",
      },
    ]);
  });
});

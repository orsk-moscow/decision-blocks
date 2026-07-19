import { describe, expect, it } from "vitest";
import { buildDecisionSummary, getNextActionableDecision, isActionableDecision } from "../src/decision-utils";
import type { DecisionItem } from "../src/types";

const makeItem = (index: number, status: DecisionItem["state"]["status"], deferUntil: string | null): DecisionItem => ({
  id: `dec_${index}`,
  anchor: { exact: `Item ${index}`, pos: index },
  createdAt: "2026-07-18T00:00:00.000Z",
  createdBy: "human",
  question: `Question ${index}`,
  mode: "single",
  choices: [{ id: `ch_${index}`, label: "Only", detail: null }],
  state: {
    status,
    selectedChoiceIds: status === "decided" ? [`ch_${index}`] : [],
    deferUntil,
    decidedAt: status === "decided" ? "2026-07-18T00:00:00.000Z" : null,
    decidedBy: status === "decided" ? "human" : null,
    updatedAt: "2026-07-18T00:00:00.000Z",
    updatedBy: "human",
    choiceSnapshots: [],
  },
  thread: [],
});

describe("decision utilities", () => {
  it("computes actionable counts across a 100-item fixture and skips future-deferred items", () => {
    const items: DecisionItem[] = [];
    for (let index = 0; index < 40; index += 1) items.push(makeItem(index, "open", null));
    for (let index = 40; index < 70; index += 1) items.push(makeItem(index, "deferred", "2026-07-18"));
    for (let index = 70; index < 90; index += 1) items.push(makeItem(index, "deferred", "2026-07-25"));
    for (let index = 90; index < 100; index += 1) items.push(makeItem(index, "decided", null));

    const summary = buildDecisionSummary(items, "2026-07-18", 3);
    expect(summary.total).toBe(100);
    expect(summary.open).toBe(40);
    expect(summary.dueDeferred).toBe(30);
    expect(summary.futureDeferred).toBe(20);
    expect(summary.actionable).toBe(70);
    expect(summary.decided).toBe(10);
    expect(summary.orphaned).toBe(3);
  });

  it("finds the next actionable decision and treats future deferred items as non-actionable", () => {
    const items = [
      makeItem(1, "deferred", "2026-07-25"),
      makeItem(2, "deferred", "2026-07-18"),
      makeItem(3, "open", null),
    ];

    expect(isActionableDecision(items[0], "2026-07-18")).toBe(false);
    expect(isActionableDecision(items[1], "2026-07-18")).toBe(true);
    expect(getNextActionableDecision(items, "2026-07-18")?.id).toBe("dec_2");
  });
});

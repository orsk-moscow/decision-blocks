import { describe, expect, it } from "vitest";
import { buildDecorationPlan, compareDecorationPlanEntries } from "../src/decorations";

describe("decoration planning", () => {
  it("sorts highlight ranges before building CodeMirror decorations", () => {
    const now = "2026-07-18T12:00:00.000Z";
    const raw = [
      "beta alpha beta",
      "```decision-blocks",
      JSON.stringify(
        {
          schemaVersion: 1,
          items: [
            {
              id: "dec_2",
              anchor: { exact: "alpha", pos: 5 },
              createdAt: now,
              createdBy: "human",
              question: "Second",
              mode: "single",
              choices: [{ id: "ch_2", label: "Keep", detail: null }],
              state: {
                status: "open",
                selectedChoiceIds: [],
                deferUntil: null,
                decidedAt: null,
                decidedBy: null,
                updatedAt: now,
                updatedBy: "human",
                choiceSnapshots: [],
              },
              thread: [],
            },
            {
              id: "dec_1",
              anchor: { exact: "beta", pos: 0 },
              createdAt: now,
              createdBy: "human",
              question: "First",
              mode: "single",
              choices: [{ id: "ch_1", label: "Keep", detail: null }],
              state: {
                status: "open",
                selectedChoiceIds: [],
                deferUntil: null,
                decidedAt: null,
                decidedBy: null,
                updatedAt: now,
                updatedBy: "human",
                choiceSnapshots: [],
              },
              thread: [],
            },
          ],
        },
        null,
        2,
      ),
      "```",
    ].join("\n");

    const plan = buildDecorationPlan(raw);
    expect(plan.map((entry) => entry.kind)).toEqual(["highlight", "highlight", "replace"]);
    expect(plan[0].from).toBeLessThan(plan[1].from);
    expect(compareDecorationPlanEntries(plan[0], plan[2])).toBeLessThan(0);
  });
});

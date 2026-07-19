import { describe, expect, it } from "vitest";
import { getDecisionInteractionState } from "../src/decision-ui";
import type { DecisionItem } from "../src/types";

const makeItem = (status: DecisionItem["state"]["status"], selectedChoiceIds: string[]): DecisionItem => ({
  id: "dec_1",
  anchor: { exact: "Alpha", pos: 0 },
  createdAt: "2026-07-18T12:00:00.000Z",
  createdBy: "human",
  question: "Question",
  mode: "single",
  choices: [{ id: "ch_1", label: "Yes", detail: null }],
  state: {
    status,
    selectedChoiceIds,
    deferUntil: status === "deferred" ? "2026-07-20" : null,
    decidedAt: status === "decided" ? "2026-07-18T12:10:00.000Z" : null,
    decidedBy: status === "decided" ? "human" : null,
    updatedAt: "2026-07-18T12:00:00.000Z",
    updatedBy: "human",
    choiceSnapshots: [],
  },
  thread: [],
});

describe("decision interaction state", () => {
  it("disables choice edits and confirm/defer once decided", () => {
    expect(getDecisionInteractionState(makeItem("decided", ["ch_1"]))).toEqual({
      canToggleChoices: false,
      canConfirm: false,
      canDefer: false,
      canReopen: true,
    });
  });

  it("keeps actionable deferred/open items interactive before final confirm", () => {
    expect(getDecisionInteractionState(makeItem("open", []))).toEqual({
      canToggleChoices: true,
      canConfirm: false,
      canDefer: true,
      canReopen: false,
    });
    expect(getDecisionInteractionState(makeItem("deferred", ["ch_1"]))).toEqual({
      canToggleChoices: true,
      canConfirm: true,
      canDefer: true,
      canReopen: true,
    });
  });
});

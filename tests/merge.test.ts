import { describe, expect, it } from "vitest";
import { mergeRegeneratedItems } from "../src/merge";
import type { DecisionItem } from "../src/types";

const existing: DecisionItem = {
  id: "dec_1",
  anchor: { exact: "Text", pos: 0 },
  createdAt: "2026-07-18T09:00:00.000Z",
  createdBy: "human",
  question: "Question",
  mode: "single",
  choices: [
    { id: "ch_old", label: "Old choice", detail: null },
    { id: "ch_keep", label: "Keep choice", detail: null },
  ],
  state: {
    status: "decided",
    selectedChoiceIds: ["ch_old"],
    deferUntil: null,
    decidedAt: "2026-07-18T10:00:00.000Z",
    decidedBy: "human",
    updatedAt: "2026-07-18T10:00:00.000Z",
    updatedBy: "human",
    choiceSnapshots: [],
  },
  thread: [
    {
      id: "msg_1",
      kind: "note",
      author: "human",
      createdAt: "2026-07-18T10:00:00.000Z",
      text: "Context",
    },
  ],
};

describe("mergeRegeneratedItems", () => {
  it("preserves thread/state by stable id and snapshots retired selected choices without dropping retired selected ids", () => {
    const regenerated: DecisionItem = {
      ...existing,
      createdAt: "2026-07-19T09:00:00.000Z",
      createdBy: "machine",
      choices: [{ id: "ch_keep", label: "Keep choice", detail: null }],
      state: {
        ...existing.state,
        selectedChoiceIds: [],
      },
    };

    const [merged] = mergeRegeneratedItems([existing], [regenerated], "2026-07-18T11:00:00.000Z");
    expect(merged.thread).toHaveLength(1);
    expect(merged.state.choiceSnapshots).toEqual([
      {
        choiceId: "ch_old",
        label: "Old choice",
        detail: null,
        retiredAt: "2026-07-18T11:00:00.000Z",
      },
    ]);
    expect(merged.createdAt).toBe("2026-07-18T09:00:00.000Z");
    expect(merged.createdBy).toBe("human");
    expect(merged.state.selectedChoiceIds).toEqual(["ch_old"]);
  });
});

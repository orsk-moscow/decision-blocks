import { describe, expect, it } from "vitest";
import { validateDecisionBlock } from "../src/schema";
import { MAX_DECISIONS_PER_FILE } from "../src/types";
import type { DecisionItem } from "../src/types";

const makeBaseItem = (): DecisionItem => ({
  id: "dec_1",
  anchor: { exact: "Alpha", pos: 0 },
  createdAt: "2026-07-18T12:00:00.000Z",
  createdBy: "human",
  question: "Question",
  mode: "single",
  choices: [{ id: "ch_1", label: "Yes", detail: null }],
  state: {
    status: "open",
    selectedChoiceIds: [],
    deferUntil: null,
    decidedAt: null,
    decidedBy: null,
    updatedAt: "2026-07-18T12:00:00.000Z",
    updatedBy: "human",
    choiceSnapshots: [],
  },
  thread: [],
});

describe("validateDecisionBlock", () => {
  it("rejects missing required audit timestamps and actors", () => {
    const item = makeBaseItem();
    item.createdAt = "" as never;
    expect(() => validateDecisionBlock({ schemaVersion: 1, items: [item] })).toThrow(/createdAt/);
  });

  it("rejects duplicate selected choices", () => {
    const item = makeBaseItem();
    item.state.selectedChoiceIds = ["ch_1", "ch_1"];
    expect(() => validateDecisionBlock({ schemaVersion: 1, items: [item] })).toThrow(/Duplicate selected choice ids/);
  });

  it("rejects decided items with no selected choices", () => {
    const item = makeBaseItem();
    item.state.status = "decided";
    expect(() => validateDecisionBlock({ schemaVersion: 1, items: [item] })).toThrow(/at least one selected choice/);
  });

  it("rejects decided items missing decided audit fields", () => {
    const item = makeBaseItem();
    item.state.status = "decided";
    item.state.selectedChoiceIds = ["ch_1"];
    expect(() => validateDecisionBlock({ schemaVersion: 1, items: [item] })).toThrow(/decidedAt/);
  });

  it("rejects invalid deferred dates and non-deferred deferUntil values", () => {
    const deferred = makeBaseItem();
    deferred.state.status = "deferred";
    deferred.state.deferUntil = "2026-02-30";
    expect(() => validateDecisionBlock({ schemaVersion: 1, items: [deferred] })).toThrow(/valid YYYY-MM-DD/);

    const open = makeBaseItem();
    open.state.deferUntil = "2026-08-01";
    expect(() => validateDecisionBlock({ schemaVersion: 1, items: [open] })).toThrow(/Only deferred decisions/);
  });

  it("rejects invalid thread and snapshot datetimes or blank actors", () => {
    const item = makeBaseItem();
    item.thread = [
      {
        id: "msg_1",
        kind: "note",
        author: " ",
        createdAt: "2026-07-18T12:00:00.000Z",
        text: "Text",
      },
    ];
    expect(() => validateDecisionBlock({ schemaVersion: 1, items: [item] })).toThrow(/Invalid thread entry/);
  });

  it("accepts 101 items but rejects more than the configured cap", () => {
    const accepted = Array.from({ length: 101 }, (_, index) => ({
      ...makeBaseItem(),
      id: `dec_ok_${index}`,
      anchor: { exact: `Alpha ${index}`, pos: index },
      choices: [{ id: `ch_ok_${index}`, label: "Yes", detail: null }],
    }));
    expect(validateDecisionBlock({ schemaVersion: 1, items: accepted }).items).toHaveLength(101);

    const rejected = Array.from({ length: MAX_DECISIONS_PER_FILE + 1 }, (_, index) => ({
      ...makeBaseItem(),
      id: `dec_bad_${index}`,
      anchor: { exact: `Beta ${index}`, pos: index },
      choices: [{ id: `ch_bad_${index}`, label: "Yes", detail: null }],
    }));
    expect(() => validateDecisionBlock({ schemaVersion: 1, items: rejected })).toThrow(
      /at most 2000 decisions/,
    );
  });
});

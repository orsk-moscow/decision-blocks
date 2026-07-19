import { describe, expect, it } from "vitest";
import { addThreadEntry, confirmDecision, deferDecision, reopenDecision, toggleChoiceSelection } from "../src/transitions";
import type { DecisionItem } from "../src/types";

const baseItem: DecisionItem = {
  id: "dec_1",
  anchor: { exact: "Alpha", pos: 0 },
  createdAt: "2026-07-18T11:59:00.000Z",
  createdBy: "human",
  question: "Question",
  mode: "single",
  choices: [
    { id: "ch_1", label: "Yes", detail: null },
    { id: "ch_2", label: "No", detail: null },
  ],
  state: {
    status: "open",
    selectedChoiceIds: [],
    deferUntil: null,
    decidedAt: null,
    decidedBy: null,
    updatedAt: "2026-07-18T11:59:00.000Z",
    updatedBy: "human",
    choiceSnapshots: [],
  },
  thread: [],
};

describe("decision transitions", () => {
  it("enforces one selected choice in single mode", () => {
    const pickedFirst = toggleChoiceSelection(baseItem, "ch_1", "Me", "2026-07-18T12:00:00.000Z");
    const pickedSecond = toggleChoiceSelection(pickedFirst, "ch_2", "Me", "2026-07-18T12:00:01.000Z");
    expect(pickedSecond.state.selectedChoiceIds).toEqual(["ch_2"]);
  });

  it("rejects unknown choice ids and empty confirms", () => {
    expect(() => toggleChoiceSelection(baseItem, "missing")).toThrow(/Unknown choice id/);
    expect(() => confirmDecision(baseItem, "Me", "2026-07-18T12:00:00.000Z")).toThrow(/Select at least one choice/);
  });

  it("freezes decided selections until reopen, but allows deferred choices to change", () => {
    const selected = toggleChoiceSelection(baseItem, "ch_1", "Me", "2026-07-18T12:00:00.000Z");
    const decided = confirmDecision(selected, "Me", "2026-07-18T12:01:00.000Z");
    expect(() => toggleChoiceSelection(decided, "ch_2", "Me", "2026-07-18T12:02:00.000Z")).toThrow(/Reopen a decided decision/);
    expect(() => deferDecision(decided, "2026-08-01", "Me", "2026-07-18T12:03:00.000Z")).toThrow(/Reopen a decided decision/);

    const deferred = deferDecision(selected, "2026-08-01", "Me", "2026-07-18T12:04:00.000Z");
    const changedDeferred = toggleChoiceSelection(deferred, "ch_2", "Me", "2026-07-18T12:05:00.000Z");
    expect(changedDeferred.state.selectedChoiceIds).toEqual(["ch_2"]);
  });

  it("sets timestamps, actor, and system audit entries on confirm, defer, reopen, and note", () => {
    const selected = toggleChoiceSelection(baseItem, "ch_1", "Me", "2026-07-18T11:59:59.000Z");
    const confirmed = confirmDecision(selected, "Me", "2026-07-18T12:00:00.000Z");
    expect(confirmed.state.status).toBe("decided");
    expect(confirmed.state.decidedBy).toBe("Me");
    expect(confirmed.thread.at(-1)?.kind).toBe("system");
    expect(confirmed.thread.at(-1)?.metadata?.action).toBe("confirm");

    const reopenedBeforeDefer = reopenDecision(confirmed, "Me", "2026-07-18T12:04:00.000Z");
    expect(reopenedBeforeDefer.thread.at(-1)?.metadata?.previousDecidedBy).toBe("Me");
    const deferred = deferDecision(reopenedBeforeDefer, "2026-08-01", "Me", "2026-07-18T12:05:00.000Z");
    expect(deferred.state.status).toBe("deferred");
    expect(deferred.state.deferUntil).toBe("2026-08-01");
    expect(deferred.state.decidedAt).toBeNull();
    expect(deferred.state.decidedBy).toBeNull();
    expect(deferred.thread.at(-1)?.metadata?.action).toBe("defer");
    expect(deferred.thread.at(-1)?.metadata?.previousDecidedBy).toBeNull();

    const reopened = reopenDecision(deferred, "Me", "2026-07-18T12:10:00.000Z");
    expect(reopened.state.status).toBe("open");
    expect(reopened.state.deferUntil).toBeNull();
    expect(reopened.thread.at(-1)?.metadata?.action).toBe("reopen");

    const noted = addThreadEntry(reopened, "Need stakeholder review", "note", "Me", "2026-07-18T12:15:00.000Z");
    expect(noted.thread.at(-1)?.text).toContain("stakeholder review");
  });

  it("rejects invalid defer dates", () => {
    expect(() => deferDecision(baseItem, "2026-02-30", "Me", "2026-07-18T12:05:00.000Z")).toThrow(
      /valid YYYY-MM-DD/,
    );
  });
});

import { describe, expect, it } from "vitest";
import {
  appendPendingDecisions,
  BATCH_TARGETS_PAGE_SIZE,
  buildInitialBatchSelection,
  buildPendingDecisionFromRange,
  expandDecisionQuestionTemplate,
  getTargetRangeKey,
  getVisibleBatchTargets,
  prepareBatchTargetsForCreation,
  toggleBatchTargetSelection,
} from "../src/decision-creation";
import { makeAnchorFromSelection } from "../src/anchors";
import type { DecisionItem } from "../src/types";
import type { DecisionTarget } from "../src/targeting";

const makeTarget = (start: number, end: number, label: string): DecisionTarget => ({
  kind: "list-item",
  start,
  end,
  label,
});

const makeExistingItem = (raw: string, start: number, end: number, id = "dec_existing"): DecisionItem => ({
  id,
  anchor: makeAnchorFromSelection(raw, start, end),
  createdAt: "2026-07-18T12:00:00.000Z",
  createdBy: "human",
  question: "Existing?",
  mode: "single",
  choices: [{ id: `ch_${id}`, label: "Yes", detail: null }],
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

describe("decision creation helpers", () => {
  it("expands batch templates and leaves shared questions unchanged when the token is absent", () => {
    const target = makeTarget(0, 4, "Ship mobile");
    expect(expandDecisionQuestionTemplate("Approve: {item}?", target)).toBe("Approve: Ship mobile?");
    expect(expandDecisionQuestionTemplate("Ready for sign-off?", target)).toBe("Ready for sign-off?");
  });

  it("initializes and enforces remaining-capacity selection limits", () => {
    const targets = [makeTarget(0, 2, "A"), makeTarget(3, 5, "B"), makeTarget(6, 8, "C")];
    const initial = buildInitialBatchSelection(targets, 2);

    expect([...initial]).toEqual([getTargetRangeKey(targets[0]), getTargetRangeKey(targets[1])]);

    const deselected = toggleBatchTargetSelection(initial, targets[0], 2);
    expect(deselected.blocked).toBe(false);
    expect(deselected.selectedKeys.has(getTargetRangeKey(targets[0]))).toBe(false);

    const added = toggleBatchTargetSelection(deselected.selectedKeys, targets[2], 2);
    expect(added.blocked).toBe(false);
    expect(added.selectedKeys.has(getTargetRangeKey(targets[2]))).toBe(true);

    const blocked = toggleBatchTargetSelection(added.selectedKeys, targets[0], 2);
    expect(blocked.blocked).toBe(true);
  });

  it("filters duplicate ranges and caps accepted targets while still exposing the full eligible list", () => {
    const raw = "- Alpha\n- Beta\n- Gamma";
    const existingItem = makeExistingItem(raw, 0, "- Alpha".length);
    const targets = [
      makeTarget(0, "- Alpha".length, "Alpha"),
      makeTarget(raw.indexOf("- Beta"), raw.indexOf("- Beta") + "- Beta".length, "Beta"),
      makeTarget(raw.indexOf("- Gamma"), raw.indexOf("- Gamma") + "- Gamma".length, "Gamma"),
    ];

    const prepared = prepareBatchTargetsForCreation(raw, [existingItem], targets, 2);
    expect(prepared.duplicateCount).toBe(1);
    expect(prepared.remainingCapacity).toBe(1);
    expect(prepared.eligibleTargets).toHaveLength(2);
    expect(prepared.acceptedTargets).toHaveLength(1);
    expect(prepared.cappedCount).toBe(1);
    expect(prepared.acceptedTargets[0].label).toBe("Beta");
  });

  it("re-resolves targets after edits insert content before them while the modal is open", () => {
    const originalRaw = "- Alpha\n- Beta";
    const currentRaw = "Inserted first\n- Alpha\n- Beta";
    const pending = [
      buildPendingDecisionFromRange(
        originalRaw,
        originalRaw.indexOf("- Beta"),
        originalRaw.indexOf("- Beta") + "- Beta".length,
        { question: "Approve Beta?", mode: "single", choices: [{ label: "Approve", detail: null }] },
      ),
    ];

    const result = appendPendingDecisions(
      currentRaw,
      [],
      pending,
      "2026-07-18T12:00:00.000Z",
      "human",
    );

    expect(result.createdCount).toBe(1);
    expect(result.items[0].anchor.exact).toBe("- Beta");
    expect(result.items[0].anchor.pos).toBe(currentRaw.indexOf("- Beta"));
  });

  it("skips duplicates added during the modal and capacity consumed during the modal", () => {
    const raw = "- Alpha\n- Beta\n- Gamma";
    const pending = [
      buildPendingDecisionFromRange(
        raw,
        raw.indexOf("- Beta"),
        raw.indexOf("- Beta") + "- Beta".length,
        { question: "Approve Beta?", mode: "single", choices: [{ label: "Approve", detail: null }] },
      ),
      buildPendingDecisionFromRange(
        raw,
        raw.indexOf("- Gamma"),
        raw.indexOf("- Gamma") + "- Gamma".length,
        { question: "Approve Gamma?", mode: "single", choices: [{ label: "Approve", detail: null }] },
      ),
    ];

    const duplicateResult = appendPendingDecisions(
      raw,
      [makeExistingItem(raw, raw.indexOf("- Beta"), raw.indexOf("- Beta") + "- Beta".length)],
      pending,
      "2026-07-18T12:00:00.000Z",
      "human",
      2,
    );
    expect(duplicateResult.createdCount).toBe(1);
    expect(duplicateResult.duplicateCount).toBe(1);
    expect(duplicateResult.cappedCount).toBe(0);

    const cappedResult = appendPendingDecisions(
      raw,
      [makeExistingItem(raw, 0, "- Alpha".length, "dec_alpha"), makeExistingItem(raw, 0, "- Alpha".length, "dec_full")],
      pending,
      "2026-07-18T12:00:00.000Z",
      "human",
      2,
    );
    expect(cappedResult.createdCount).toBe(0);
    expect(cappedResult.cappedCount).toBe(2);
  });

  it("keeps large batch review paginated to 100 visible targets at a time", () => {
    const targets = Array.from({ length: 1763 }, (_, index) => makeTarget(index * 10, index * 10 + 5, `Item ${index}`));
    expect(getVisibleBatchTargets(targets, BATCH_TARGETS_PAGE_SIZE)).toHaveLength(100);
    expect(getVisibleBatchTargets(targets, 200)).toHaveLength(200);
  });
});

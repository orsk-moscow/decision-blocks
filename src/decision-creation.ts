import { makeAnchorFromSelection, resolveAnchorRange } from "./anchors";
import { getAnchorSearchText } from "./document";
import { createStableId } from "./ids";
import { MAX_DECISIONS_PER_FILE, type DecisionChoice, type DecisionItem, type DecisionMode, type QuoteAnchor } from "./types";
import type { DecisionTarget } from "./targeting";

export interface DecisionDraftInput {
  question: string;
  mode: DecisionMode;
  choices: Array<Pick<DecisionChoice, "label" | "detail">>;
}

export interface PendingDecisionInput {
  sourceAnchor: QuoteAnchor;
  draft: DecisionDraftInput;
}

export interface BatchTargetSelection {
  selectedKeys: Set<string>;
  blocked: boolean;
}

export interface PreparedBatchTargets {
  eligibleTargets: DecisionTarget[];
  acceptedTargets: DecisionTarget[];
  duplicateCount: number;
  cappedCount: number;
  remainingCapacity: number;
}

export interface AppendPendingDecisionsResult {
  items: DecisionItem[];
  createdCount: number;
  duplicateCount: number;
  staleCount: number;
  cappedCount: number;
}

export const DEFAULT_BATCH_QUESTION_TEMPLATE = "Approve: {item}?";
export const DEFAULT_BATCH_CHOICES: Array<{ label: string; detail: string }> = [
  { label: "Approve", detail: "" },
  { label: "Reject", detail: "" },
];
export const BATCH_TARGETS_PAGE_SIZE = 100;

export const getTargetRangeKey = (target: Pick<DecisionTarget, "start" | "end">): string => `${target.start}:${target.end}`;

export const expandDecisionQuestionTemplate = (template: string, target: Pick<DecisionTarget, "label">): string =>
  template.includes("{item}") ? template.split("{item}").join(target.label) : template;

export const buildInitialBatchSelection = (targets: DecisionTarget[], remainingCapacity: number): Set<string> =>
  new Set(targets.slice(0, Math.max(0, remainingCapacity)).map((target) => getTargetRangeKey(target)));

export const getVisibleBatchTargets = (targets: DecisionTarget[], visibleCount: number): DecisionTarget[] =>
  targets.slice(0, Math.max(0, visibleCount));

export const toggleBatchTargetSelection = (
  selectedKeys: Set<string>,
  target: DecisionTarget,
  remainingCapacity: number,
): BatchTargetSelection => {
  const next = new Set(selectedKeys);
  const key = getTargetRangeKey(target);
  if (next.has(key)) {
    next.delete(key);
    return { selectedKeys: next, blocked: false };
  }

  if (next.size >= remainingCapacity) {
    return { selectedKeys: next, blocked: true };
  }

  next.add(key);
  return { selectedKeys: next, blocked: false };
};

export const buildDecisionItemFromRange = (
  raw: string,
  start: number,
  end: number,
  draft: DecisionDraftInput,
  createdAt: string,
  actor: string,
): DecisionItem => ({
  id: createStableId("dec"),
  anchor: makeAnchorFromSelection(raw, start, end),
  createdAt,
  createdBy: actor,
  question: draft.question,
  mode: draft.mode,
  choices: draft.choices.map((choice) => ({
    id: createStableId("ch"),
    label: choice.label,
    detail: choice.detail ?? null,
  })),
  state: {
    status: "open",
    selectedChoiceIds: [],
    deferUntil: null,
    decidedAt: null,
    decidedBy: null,
    updatedAt: createdAt,
    updatedBy: actor,
    choiceSnapshots: [],
  },
  thread: [],
});

export const buildDecisionItemFromTarget = (
  raw: string,
  target: DecisionTarget,
  draft: DecisionDraftInput,
  createdAt: string,
  actor: string,
): DecisionItem => buildDecisionItemFromRange(raw, target.start, target.end, draft, createdAt, actor);

export const buildPendingDecisionFromRange = (
  raw: string,
  start: number,
  end: number,
  draft: DecisionDraftInput,
): PendingDecisionInput => ({
  sourceAnchor: makeAnchorFromSelection(raw, start, end),
  draft,
});

export const buildPendingDecisionFromTarget = (
  raw: string,
  target: DecisionTarget,
  draft: DecisionDraftInput,
): PendingDecisionInput => buildPendingDecisionFromRange(raw, target.start, target.end, draft);

const getExistingRangeKeys = (raw: string, items: DecisionItem[]): Set<string> => {
  const searchable = getAnchorSearchText(raw);
  const keys = new Set<string>();

  for (const item of items) {
    const range = resolveAnchorRange(searchable, item.anchor);
    if (range.kind === "resolved" && typeof range.start === "number" && typeof range.end === "number") {
      keys.add(getTargetRangeKey({ start: range.start, end: range.end }));
    }
  }

  return keys;
};

export const prepareBatchTargetsForCreation = (
  raw: string,
  items: DecisionItem[],
  targets: DecisionTarget[],
  maxDecisions = MAX_DECISIONS_PER_FILE,
): PreparedBatchTargets => {
  const existingKeys = getExistingRangeKeys(raw, items);
  const remainingCapacity = Math.max(0, maxDecisions - items.length);
  const uniqueTargets: DecisionTarget[] = [];
  let duplicateCount = 0;

  for (const target of targets) {
    const key = getTargetRangeKey(target);
    if (existingKeys.has(key)) {
      duplicateCount += 1;
      continue;
    }

    existingKeys.add(key);
    uniqueTargets.push(target);
  }

  return {
    eligibleTargets: uniqueTargets,
    acceptedTargets: uniqueTargets.slice(0, remainingCapacity),
    duplicateCount,
    cappedCount: Math.max(0, uniqueTargets.length - remainingCapacity),
    remainingCapacity,
  };
};

export const appendPendingDecisions = (
  raw: string,
  items: DecisionItem[],
  pendingDecisions: PendingDecisionInput[],
  createdAt: string,
  actor: string,
  maxDecisions = MAX_DECISIONS_PER_FILE,
): AppendPendingDecisionsResult => {
  const searchable = getAnchorSearchText(raw);
  const existingKeys = getExistingRangeKeys(raw, items);
  const appended: DecisionItem[] = [];
  const newKeys = new Set<string>();
  const remainingCapacity = Math.max(0, maxDecisions - items.length);
  let duplicateCount = 0;
  let staleCount = 0;
  let cappedCount = 0;

  for (const pendingDecision of pendingDecisions) {
    const range = resolveAnchorRange(searchable, pendingDecision.sourceAnchor);
    if (range.kind !== "resolved" || typeof range.start !== "number" || typeof range.end !== "number") {
      staleCount += 1;
      continue;
    }

    const key = getTargetRangeKey({ start: range.start, end: range.end });
    if (existingKeys.has(key) || newKeys.has(key)) {
      duplicateCount += 1;
      continue;
    }

    if (appended.length >= remainingCapacity) {
      cappedCount += 1;
      continue;
    }

    newKeys.add(key);
    appended.push(
      buildDecisionItemFromRange(raw, range.start, range.end, pendingDecision.draft, createdAt, actor),
    );
  }

  return {
    items: [...items, ...appended],
    createdCount: appended.length,
    duplicateCount,
    staleCount,
    cappedCount,
  };
};

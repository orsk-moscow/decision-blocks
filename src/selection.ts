import { DECISION_FENCE, TANDEM_FENCE, type ManagedRange } from "./types";
import { findFences, getAnchorSearchEnd } from "./document";

export const getManagedRanges = (raw: string): ManagedRange[] =>
  [
    ...findFences(raw, DECISION_FENCE).map((range) => ({
      from: range.start,
      to: range.end,
      kind: DECISION_FENCE as typeof DECISION_FENCE,
    })),
    ...findFences(raw, TANDEM_FENCE).map((range) => ({
      from: range.start,
      to: range.end,
      kind: TANDEM_FENCE as typeof TANDEM_FENCE,
    })),
  ]
    .sort((left, right) => left.from - right.from || left.to - right.to);

export const selectionIntersectsManagedRanges = (raw: string, start: number, end: number): boolean =>
  getManagedRanges(raw).some((range) => start < range.to && end > range.from);

export const isSelectionEligibleForDecision = (raw: string, start: number, end: number): boolean => {
  if (start < 0 || end <= start) {
    return false;
  }

  const proseBoundary = getAnchorSearchEnd(raw);
  if (end > proseBoundary) {
    return false;
  }

  return !selectionIntersectsManagedRanges(raw, start, end);
};

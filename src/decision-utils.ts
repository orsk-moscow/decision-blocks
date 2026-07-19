import { getTodayDateString, isDateDue } from "./date-utils";
import type { DecisionItem, DecisionSummary } from "./types";

export const isActionableDecision = (item: DecisionItem, today = getTodayDateString()): boolean => {
  if (item.state.status === "open") {
    return true;
  }

  if (item.state.status === "deferred" && item.state.deferUntil) {
    return isDateDue(item.state.deferUntil, today);
  }

  return false;
};

export const buildDecisionSummary = (
  items: DecisionItem[],
  today = getTodayDateString(),
  orphaned = 0,
): DecisionSummary => {
  const open = items.filter((item) => item.state.status === "open").length;
  const decided = items.filter((item) => item.state.status === "decided").length;
  const dueDeferred = items.filter(
    (item) => item.state.status === "deferred" && item.state.deferUntil && isDateDue(item.state.deferUntil, today),
  ).length;
  const futureDeferred = items.filter(
    (item) => item.state.status === "deferred" && item.state.deferUntil && !isDateDue(item.state.deferUntil, today),
  ).length;
  const deferred = dueDeferred + futureDeferred;
  const actionable = open + dueDeferred;

  return {
    total: items.length,
    actionable,
    open,
    dueDeferred,
    futureDeferred,
    unresolved: actionable,
    deferred,
    decided,
    orphaned,
  };
};

export const getNextActionableDecision = (
  items: DecisionItem[],
  today = getTodayDateString(),
): DecisionItem | undefined => items.find((item) => isActionableDecision(item, today));

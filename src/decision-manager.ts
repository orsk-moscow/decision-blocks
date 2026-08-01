import { resolveAnchorRange } from "./anchors";
import type { DecisionItem } from "./types";

export type FilterMode = "all" | "actionable" | "open" | "due" | "future" | "decided" | "orphan";

export const DEFAULT_FILTER_MODE: FilterMode = "actionable";

export const filterDecisionItems = (
  items: DecisionItem[],
  filter: FilterMode,
  today: string,
  searchable: string,
): DecisionItem[] =>
  items.filter((item) => {
    if (filter === "all") {
      return true;
    }

    if (filter === "actionable") {
      return (
        item.state.status === "open" ||
        (item.state.status === "deferred" && item.state.deferUntil !== null && item.state.deferUntil <= today)
      );
    }

    if (filter === "due") {
      return item.state.status === "deferred" && item.state.deferUntil !== null && item.state.deferUntil <= today;
    }

    if (filter === "future") {
      return item.state.status === "deferred" && item.state.deferUntil !== null && item.state.deferUntil > today;
    }

    if (filter === "orphan") {
      return resolveAnchorRange(searchable, item.anchor).kind === "orphan";
    }

    return filter === "open" || filter === "decided" ? item.state.status === filter : false;
  });

export const getVisibleDecisionItems = <T>(items: T[], visibleCount: number): T[] =>
  items.slice(0, Math.max(0, visibleCount));

export const getNextVisibleCount = (currentVisibleCount: number, total: number, pageSize: number): number =>
  Math.min(total, currentVisibleCount + pageSize);

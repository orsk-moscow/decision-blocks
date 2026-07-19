import { resolveAnchorRange } from "./anchors";
import { getAnchorSearchText, parseDecisionDocument } from "./document";
import type { DecorationPlanEntry } from "./types";

export const compareDecorationPlanEntries = (left: DecorationPlanEntry, right: DecorationPlanEntry): number =>
  left.from - right.from || (left.kind === right.kind ? left.to - right.to : left.kind === "highlight" ? -1 : 1);

export const buildDecorationPlan = (raw: string): DecorationPlanEntry[] => {
  const parsed = parseDecisionDocument(raw);
  const searchable = getAnchorSearchText(raw);
  const plan: DecorationPlanEntry[] = [];

  if (parsed.block && !parsed.error) {
    for (const item of parsed.block.items) {
      const range = resolveAnchorRange(searchable, item.anchor);
      if (range.kind === "resolved" && typeof range.start === "number" && typeof range.end === "number") {
        plan.push({
          from: range.start,
          to: range.end,
          kind: "highlight",
        });
      }
    }
  }

  for (const fence of parsed.decisionFences) {
    const label = parsed.block ? `Decision blocks: ${parsed.block.items.length}` : "Decision blocks";
    plan.push({
      from: fence.start,
      to: fence.end,
      kind: "replace",
      label,
    });
  }

  return plan.sort(compareDecorationPlanEntries);
};

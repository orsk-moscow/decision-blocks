import type { DecisionSummary } from "../types";

export const createSummaryPill = (summary: DecisionSummary): HTMLButtonElement => {
  const pill = document.createElement("button");
  pill.className = "decision-blocks-pill";
  pill.type = "button";
  pill.textContent = `${summary.actionable} actionable · ${summary.total} total`;
  pill.setAttribute("aria-label", `${summary.actionable} actionable decisions out of ${summary.total}`);
  if (summary.orphaned > 0) {
    pill.dataset.hasOrphans = "true";
  }
  return pill;
};

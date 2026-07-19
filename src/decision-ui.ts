import type { DecisionItem } from "./types";

export interface DecisionInteractionState {
  canToggleChoices: boolean;
  canConfirm: boolean;
  canDefer: boolean;
  canReopen: boolean;
}

export const getDecisionInteractionState = (item: DecisionItem): DecisionInteractionState => {
  const isDecided = item.state.status === "decided";
  return {
    canToggleChoices: !isDecided,
    canConfirm: !isDecided && item.state.selectedChoiceIds.length > 0,
    canDefer: !isDecided,
    canReopen: item.state.status !== "open",
  };
};

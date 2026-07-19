import type { DecisionChoiceSnapshot, DecisionItem } from "./types";

const snapshotForRemovedChoice = (item: DecisionItem, choiceId: string, retiredAt: string): DecisionChoiceSnapshot | null => {
  const choice = item.choices.find((candidate) => candidate.id === choiceId);
  if (!choice) {
    return null;
  }

  return {
    choiceId,
    label: choice.label,
    detail: choice.detail ?? null,
    retiredAt,
  };
};

export const mergeRegeneratedItems = (
  existingItems: DecisionItem[],
  regeneratedItems: DecisionItem[],
  retiredAt: string,
): DecisionItem[] => {
  const existingById = new Map(existingItems.map((item) => [item.id, item]));

  return regeneratedItems.map((regeneratedItem) => {
    const existingItem = existingById.get(regeneratedItem.id);
    if (!existingItem) {
      return regeneratedItem;
    }

    const nextChoiceIds = new Set(regeneratedItem.choices.map((choice) => choice.id));
    const retainedSelections = [...existingItem.state.selectedChoiceIds];
    const snapshots = [...existingItem.state.choiceSnapshots];

    for (const selectedChoiceId of existingItem.state.selectedChoiceIds) {
      if (nextChoiceIds.has(selectedChoiceId) || snapshots.some((snapshot) => snapshot.choiceId === selectedChoiceId)) {
        continue;
      }

      const snapshot = snapshotForRemovedChoice(existingItem, selectedChoiceId, retiredAt);
      if (snapshot) {
        snapshots.push(snapshot);
      }
    }

    return {
      ...regeneratedItem,
      createdAt: existingItem.createdAt,
      createdBy: existingItem.createdBy,
      thread: existingItem.thread,
      state: {
        ...existingItem.state,
        selectedChoiceIds:
          regeneratedItem.mode === "single" ? retainedSelections.slice(0, 1) : retainedSelections,
        choiceSnapshots: snapshots,
      },
    };
  });
};

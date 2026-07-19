import { createStableId } from "./ids";
import { DEFAULT_ACTOR, type DecisionItem, type DecisionThreadEntry } from "./types";
import { isStrictIsoDate, isStrictIsoDateTime } from "./date-utils";

const assertActor = (actor: string): void => {
  if (!actor.trim()) {
    throw new Error("Actor must be non-empty");
  }
};

const assertTimestamp = (timestamp: string): void => {
  if (!isStrictIsoDateTime(timestamp)) {
    throw new Error("Timestamp must be a strict ISO datetime");
  }
};

const touch = (item: DecisionItem, actor: string, timestamp: string): DecisionItem => ({
  ...item,
  state: {
    ...item.state,
    updatedAt: timestamp,
    updatedBy: actor,
  },
});

const appendSystemEntry = (
  item: DecisionItem,
  action: "confirm" | "defer" | "reopen",
  actor: string,
  timestamp: string,
  metadata: Record<string, string | null>,
): DecisionItem => ({
  ...item,
  thread: [
    ...item.thread,
    {
      id: createStableId("msg"),
      author: actor,
      createdAt: timestamp,
      kind: "system",
      text: action,
      metadata,
    },
  ],
});

export const toggleChoiceSelection = (item: DecisionItem, choiceId: string, actor = DEFAULT_ACTOR, timestamp = new Date().toISOString()): DecisionItem => {
  assertActor(actor);
  assertTimestamp(timestamp);
  if (item.state.status === "decided") {
    throw new Error("Reopen a decided decision before changing its selected choices");
  }
  if (!item.choices.some((choice) => choice.id === choiceId)) {
    throw new Error(`Unknown choice id "${choiceId}"`);
  }

  const current = new Set(item.state.selectedChoiceIds);
  if (item.mode === "single") {
    current.clear();
    current.add(choiceId);
  } else if (current.has(choiceId)) {
    current.delete(choiceId);
  } else {
    current.add(choiceId);
  }

  return touch(
    {
      ...item,
      state: {
        ...item.state,
        selectedChoiceIds: [...current],
      },
    },
    actor,
    timestamp,
  );
};

export const confirmDecision = (item: DecisionItem, actor = DEFAULT_ACTOR, timestamp = new Date().toISOString()): DecisionItem =>
{
  assertActor(actor);
  assertTimestamp(timestamp);
  if (item.state.status === "decided") {
    throw new Error("Decision is already decided; reopen it before confirming again");
  }
  if (item.state.selectedChoiceIds.length === 0) {
    throw new Error("Select at least one choice before confirming a decision");
  }

  return touch(
    appendSystemEntry(
      {
        ...item,
        state: {
          ...item.state,
          status: "decided",
          deferUntil: null,
          decidedAt: timestamp,
          decidedBy: actor,
        },
      },
      "confirm",
      actor,
      timestamp,
      {
        action: "confirm",
        selectedChoiceIds: item.state.selectedChoiceIds.join(","),
      },
    ),
    actor,
    timestamp,
  );
};

export const deferDecision = (
  item: DecisionItem,
  deferUntil: string,
  actor = DEFAULT_ACTOR,
  timestamp = new Date().toISOString(),
): DecisionItem => {
  assertActor(actor);
  assertTimestamp(timestamp);
  if (!isStrictIsoDate(deferUntil)) {
    throw new Error("Defer date must be a valid YYYY-MM-DD");
  }
  if (item.state.status === "decided") {
    throw new Error("Reopen a decided decision before deferring it");
  }

  return touch(
    appendSystemEntry(
      {
        ...item,
        state: {
          ...item.state,
          status: "deferred",
          deferUntil,
          decidedAt: null,
          decidedBy: null,
        },
      },
      "defer",
      actor,
      timestamp,
      {
        action: "defer",
        deferUntil,
        previousDecidedAt: item.state.decidedAt,
        previousDecidedBy: item.state.decidedBy,
      },
    ),
    actor,
    timestamp,
  );
};

export const reopenDecision = (item: DecisionItem, actor = DEFAULT_ACTOR, timestamp = new Date().toISOString()): DecisionItem =>
  (assertActor(actor), assertTimestamp(timestamp), touch(
    appendSystemEntry(
      {
        ...item,
        state: {
          ...item.state,
          status: "open",
          deferUntil: null,
          decidedAt: null,
          decidedBy: null,
        },
      },
      "reopen",
      actor,
      timestamp,
      {
        action: "reopen",
        previousDecidedAt: item.state.decidedAt,
        previousDecidedBy: item.state.decidedBy,
        previousDeferUntil: item.state.deferUntil,
      },
    ),
    actor,
    timestamp,
  ));

export const addThreadEntry = (
  item: DecisionItem,
  text: string,
  kind: DecisionThreadEntry["kind"] = "note",
  actor = DEFAULT_ACTOR,
  timestamp = new Date().toISOString(),
): DecisionItem =>
  (assertActor(actor), assertTimestamp(timestamp), touch(
    {
      ...item,
      thread: [
        ...item.thread,
        {
          id: createStableId("msg"),
          author: actor,
          createdAt: timestamp,
          kind,
          text,
        },
      ],
    },
    actor,
    timestamp,
  ));

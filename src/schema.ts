import {
  DECISION_SCHEMA_VERSION,
  MAX_DECISIONS_PER_FILE,
  type DecisionBlockData,
  type DecisionChoice,
  type DecisionChoiceSnapshot,
  type DecisionItem,
  type DecisionMode,
  type DecisionState,
  type DecisionStatus,
  type DecisionThreadEntry,
  type QuoteAnchor,
} from "./types";
import { isStrictIsoDate, isStrictIsoDateTime } from "./date-utils";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === "string";
const isNonEmptyString = (value: unknown): value is string => isString(value) && value.trim().length > 0;

const optionalString = (value: unknown): string | null | undefined => {
  if (typeof value === "undefined") {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (!isString(value)) {
    throw new Error("Expected a string or null");
  }

  return value;
};

const readAnchor = (value: unknown): QuoteAnchor => {
  if (!isObject(value) || !isString(value.exact) || value.exact.length === 0) {
    throw new Error("Invalid anchor");
  }

  return {
    exact: value.exact,
    ...(isString(value.prefix) ? { prefix: value.prefix } : {}),
    ...(isString(value.suffix) ? { suffix: value.suffix } : {}),
    ...(typeof value.pos === "number" ? { pos: value.pos } : {}),
  };
};

const readChoice = (value: unknown): DecisionChoice => {
  if (!isObject(value) || !isString(value.id) || !isString(value.label) || value.label.trim().length === 0) {
    throw new Error("Invalid choice");
  }

  return {
    id: value.id,
    label: value.label,
    detail: optionalString(value.detail) ?? null,
  };
};

const readChoiceSnapshot = (value: unknown): DecisionChoiceSnapshot => {
  if (!isObject(value) || !isString(value.choiceId) || !isString(value.label) || !isString(value.retiredAt)) {
    throw new Error("Invalid choice snapshot");
  }
  if (!isStrictIsoDateTime(value.retiredAt)) {
    throw new Error("choiceSnapshot.retiredAt must be a strict ISO datetime");
  }

  return {
    choiceId: value.choiceId,
    label: value.label,
    detail: optionalString(value.detail) ?? null,
    retiredAt: value.retiredAt,
  };
};

const readMetadata = (value: unknown): Record<string, string | null> | undefined => {
  if (typeof value === "undefined") {
    return undefined;
  }

  if (!isObject(value)) {
    throw new Error("Invalid metadata");
  }

  const metadata: Record<string, string | null> = {};
  for (const [key, entry] of Object.entries(value)) {
    const normalized = optionalString(entry);
    if (typeof normalized === "undefined") {
      throw new Error("Metadata values must be strings or null");
    }
    metadata[key] = normalized;
  }

  return metadata;
};

const isMode = (value: unknown): value is DecisionMode => value === "single" || value === "multiple";
const isStatus = (value: unknown): value is DecisionStatus =>
  value === "open" || value === "decided" || value === "deferred";

const readState = (value: unknown): DecisionState => {
  if (!isObject(value) || !isStatus(value.status) || !Array.isArray(value.selectedChoiceIds)) {
    throw new Error("Invalid decision state");
  }

  if (!value.selectedChoiceIds.every(isString)) {
    throw new Error("selectedChoiceIds must be strings");
  }

  return {
    status: value.status,
    selectedChoiceIds: value.selectedChoiceIds,
    deferUntil: optionalString(value.deferUntil) ?? null,
    decidedAt: optionalString(value.decidedAt) ?? null,
    decidedBy: optionalString(value.decidedBy) ?? null,
    updatedAt: optionalString(value.updatedAt) ?? null,
    updatedBy: typeof value.updatedBy === "undefined" ? null : (optionalString(value.updatedBy) ?? null),
    choiceSnapshots: Array.isArray(value.choiceSnapshots) ? value.choiceSnapshots.map(readChoiceSnapshot) : [],
  };
};

const readThreadEntry = (value: unknown): DecisionThreadEntry => {
  if (
    !isObject(value) ||
    !isString(value.id) ||
    !isNonEmptyString(value.author) ||
    !isString(value.createdAt) ||
    !isString(value.text) ||
    !["note", "reply", "system"].includes(String(value.kind))
  ) {
    throw new Error("Invalid thread entry");
  }
  if (!isStrictIsoDateTime(value.createdAt)) {
    throw new Error("thread.createdAt must be a strict ISO datetime");
  }

  const metadata = readMetadata(value.metadata);

  return {
    id: value.id,
    author: value.author,
    createdAt: value.createdAt,
    text: value.text,
    kind: value.kind as DecisionThreadEntry["kind"],
    ...(metadata ? { metadata } : {}),
  };
};

const readItem = (value: unknown): DecisionItem => {
  if (!isObject(value) || !isString(value.id) || !isString(value.question) || !isMode(value.mode)) {
    throw new Error("Invalid decision item");
  }

  const choices = Array.isArray(value.choices) ? value.choices.map(readChoice) : null;
  if (!choices || choices.length === 0) {
    throw new Error("Each decision requires at least one choice");
  }

  const state = readState(value.state);
  const selectedChoiceSet = new Set(state.selectedChoiceIds);
  if (selectedChoiceSet.size !== state.selectedChoiceIds.length) {
    throw new Error("Duplicate selected choice ids are not allowed");
  }
  const choiceIds = new Set(choices.map((choice) => choice.id));
  for (const selectedChoiceId of selectedChoiceSet) {
    if (!choiceIds.has(selectedChoiceId) && !state.choiceSnapshots.some((snapshot) => snapshot.choiceId === selectedChoiceId)) {
      throw new Error(`Selected choice "${selectedChoiceId}" is missing and has no snapshot`);
    }
  }

  if (value.mode === "single" && state.selectedChoiceIds.length > 1) {
    throw new Error("Single-choice decisions may not store more than one selected choice");
  }

  if (state.status === "decided" && state.selectedChoiceIds.length === 0) {
    throw new Error("Decided decisions must keep at least one selected choice");
  }

  if (!isNonEmptyString(value.createdAt) || !isStrictIsoDateTime(value.createdAt)) {
    throw new Error("createdAt must be a non-empty strict ISO datetime");
  }
  if (!isNonEmptyString(value.createdBy)) {
    throw new Error("createdBy must be a non-empty actor");
  }
  if (!isNonEmptyString(state.updatedAt) || !isStrictIsoDateTime(state.updatedAt)) {
    throw new Error("updatedAt must be a non-empty strict ISO datetime");
  }
  if (!isNonEmptyString(state.updatedBy)) {
    throw new Error("updatedBy must be a non-empty actor");
  }

  if (state.status === "deferred") {
    if (!state.deferUntil || !isStrictIsoDate(state.deferUntil)) {
      throw new Error("Deferred decisions must include a valid YYYY-MM-DD deferUntil");
    }
    if (state.decidedAt !== null || state.decidedBy !== null) {
      throw new Error("Deferred decisions must clear decidedAt and decidedBy");
    }
  } else if (state.deferUntil !== null) {
    throw new Error("Only deferred decisions may keep deferUntil");
  }

  if (state.status === "decided") {
    if (!isNonEmptyString(state.decidedAt) || !isStrictIsoDateTime(state.decidedAt)) {
      throw new Error("Decided decisions must include a strict ISO decidedAt");
    }
    if (!isNonEmptyString(state.decidedBy)) {
      throw new Error("Decided decisions must include a non-empty decidedBy");
    }
  } else if (state.decidedAt !== null || state.decidedBy !== null) {
    throw new Error("Open and deferred decisions must have decidedAt/decidedBy set to null");
  }

  return {
    id: value.id,
    anchor: readAnchor(value.anchor),
    createdAt: value.createdAt,
    createdBy: value.createdBy,
    question: value.question,
    mode: value.mode,
    choices,
    state,
    thread: Array.isArray(value.thread) ? value.thread.map(readThreadEntry) : [],
  };
};

const upgradeLegacyShape = (value: unknown): DecisionBlockData => {
  if (isObject(value) && Array.isArray(value.items) && (typeof value.schemaVersion === "undefined" || value.schemaVersion === 1)) {
    return {
      schemaVersion: DECISION_SCHEMA_VERSION,
      items: value.items.map(readItem),
    };
  }

  if (Array.isArray(value)) {
    return {
      schemaVersion: DECISION_SCHEMA_VERSION,
      items: value.map(readItem),
    };
  }

  throw new Error("Unsupported decision-blocks schema");
};

export const validateDecisionBlock = (value: unknown): DecisionBlockData => {
  const block = upgradeLegacyShape(value);

  if (block.items.length > MAX_DECISIONS_PER_FILE) {
    throw new Error(`A note may contain at most ${MAX_DECISIONS_PER_FILE} decisions`);
  }

  const itemIds = new Set<string>();
  for (const item of block.items) {
    if (itemIds.has(item.id)) {
      throw new Error(`Duplicate decision id "${item.id}"`);
    }

    itemIds.add(item.id);

    const choiceIds = new Set<string>();
    for (const choice of item.choices) {
      if (choiceIds.has(choice.id)) {
        throw new Error(`Duplicate choice id "${choice.id}" in "${item.id}"`);
      }

      choiceIds.add(choice.id);
    }
  }

  return block;
};

export const createEmptyDecisionBlock = (): DecisionBlockData => ({
  schemaVersion: DECISION_SCHEMA_VERSION,
  items: [],
});

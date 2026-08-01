export const DECISION_SCHEMA_VERSION = 1;
export const DECISION_FENCE = "decision-blocks";
export const TANDEM_FENCE = "tandem-comments";
export const MAX_DECISIONS_PER_FILE = 2000;
export const DEFAULT_ACTOR = "human";

export type DecisionMode = "single" | "multiple";
export type DecisionStatus = "open" | "decided" | "deferred";
export type ThreadKind = "note" | "reply" | "system";

export interface QuoteAnchor {
  exact: string;
  prefix?: string;
  suffix?: string;
  pos?: number;
}

export interface DecisionChoice {
  id: string;
  label: string;
  detail?: string | null;
}

export interface DecisionChoiceSnapshot {
  choiceId: string;
  label: string;
  detail?: string | null;
  retiredAt: string;
}

export interface DecisionThreadEntry {
  id: string;
  kind: ThreadKind;
  author: string;
  createdAt: string;
  text: string;
  metadata?: Record<string, string | null>;
}

export interface DecisionState {
  status: DecisionStatus;
  selectedChoiceIds: string[];
  deferUntil: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  choiceSnapshots: DecisionChoiceSnapshot[];
}

export interface DecisionItem {
  id: string;
  anchor: QuoteAnchor;
  createdAt: string | null;
  createdBy: string | null;
  question: string;
  mode: DecisionMode;
  choices: DecisionChoice[];
  state: DecisionState;
  thread: DecisionThreadEntry[];
}

export interface DecisionBlockData {
  schemaVersion: typeof DECISION_SCHEMA_VERSION;
  items: DecisionItem[];
}

export interface FenceMatch {
  start: number;
  end: number;
  body: string;
}

export interface ParsedDecisionDocument {
  raw: string;
  eol: string;
  decisionFences: FenceMatch[];
  tandemFences: FenceMatch[];
  block: DecisionBlockData | null;
  error: string | null;
}

export interface ResolvedAnchorRange {
  kind: "resolved" | "orphan";
  start?: number;
  end?: number;
  ambiguous?: boolean;
}

export interface MutationResult {
  ok: boolean;
  value: string;
  error: string | null;
}

export interface DecisionSummary {
  total: number;
  actionable: number;
  open: number;
  dueDeferred: number;
  futureDeferred: number;
  unresolved: number;
  deferred: number;
  decided: number;
  orphaned: number;
}

export interface ManagedRange {
  from: number;
  to: number;
  kind: typeof DECISION_FENCE | typeof TANDEM_FENCE;
}

export interface DecorationPlanEntry {
  from: number;
  to: number;
  kind: "highlight" | "replace";
  label?: string;
}

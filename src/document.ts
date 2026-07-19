import { DECISION_FENCE, TANDEM_FENCE, type DecisionBlockData, type FenceMatch, type MutationResult, type ParsedDecisionDocument } from "./types";
import { createEmptyDecisionBlock, validateDecisionBlock } from "./schema";

const fenceRegex = (fenceName: string): RegExp => {
  const ticks = "`".repeat(3);
  return new RegExp(`^${ticks}${fenceName}[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n${ticks}[ \\t]*$`, "gm");
};

const detectEol = (raw: string): string => (raw.includes("\r\n") ? "\r\n" : "\n");

export const findFences = (raw: string, fenceName: string): FenceMatch[] => {
  const matches: FenceMatch[] = [];
  const regex = fenceRegex(fenceName);
  let match = regex.exec(raw);

  while (match) {
    matches.push({
      start: match.index,
      end: match.index + match[0].length,
      body: match[1],
    });
    match = regex.exec(raw);
  }

  return matches;
};

export const parseDecisionDocument = (raw: string): ParsedDecisionDocument => {
  const decisionFences = findFences(raw, DECISION_FENCE);
  const tandemFences = findFences(raw, TANDEM_FENCE);

  if (decisionFences.length > 1) {
    return {
      raw,
      eol: detectEol(raw),
      decisionFences,
      tandemFences,
      block: null,
      error: "Multiple decision-blocks fences found; refusing to write.",
    };
  }

  if (decisionFences.length === 0) {
    return {
      raw,
      eol: detectEol(raw),
      decisionFences,
      tandemFences,
      block: createEmptyDecisionBlock(),
      error: null,
    };
  }

  const [decisionFence] = decisionFences;

  try {
    const parsedJson = JSON.parse(decisionFence.body);
    const block = validateDecisionBlock(parsedJson);
    return {
      raw,
      eol: detectEol(raw),
      decisionFences,
      tandemFences,
      block,
      error: null,
    };
  } catch (error) {
    return {
      raw,
      eol: detectEol(raw),
      decisionFences,
      tandemFences,
      block: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

export const renderDecisionFence = (block: DecisionBlockData, eol: string): string =>
  `\`\`\`${DECISION_FENCE}${eol}${JSON.stringify(block, null, 2).replace(/\n/g, eol)}${eol}\`\`\``;

export const findTrailingTandemFence = (raw: string): FenceMatch | null => {
  const tandemFences = findFences(raw, TANDEM_FENCE);
  for (let index = tandemFences.length - 1; index >= 0; index -= 1) {
    const fence = tandemFences[index];
    if (/^\s*$/.test(raw.slice(fence.end))) {
      return fence;
    }
  }

  return null;
};

export const getAnchorSearchEnd = (raw: string): number => {
  const decisionFence = findFences(raw, DECISION_FENCE)[0];
  if (decisionFence) {
    return decisionFence.start;
  }

  const trailingTandem = findTrailingTandemFence(raw);
  return trailingTandem?.start ?? raw.length;
};

export const getAnchorSearchText = (raw: string): string => raw.slice(0, getAnchorSearchEnd(raw));

const removeDecisionFence = (raw: string, fence: FenceMatch | null): string => {
  if (!fence) {
    return raw;
  }

  return `${raw.slice(0, fence.start)}${raw.slice(fence.end)}`;
};

const joinFence = (prefix: string, blockText: string, suffix: string, eol: string): string => {
  const before = prefix.length > 0 && !/[\r\n]$/.test(prefix) ? eol : "";
  const after = suffix.length > 0 && !/^[\r\n]/.test(suffix) ? eol : "";
  return `${prefix}${before}${blockText}${after}${suffix}`;
};

export const serializeDecisionDocument = (raw: string, block: DecisionBlockData): string => {
  const parsed = parseDecisionDocument(raw);
  const eol = parsed.eol;
  const decisionFence = parsed.decisionFences[0] ?? null;
  const withoutDecision = removeDecisionFence(raw, decisionFence);
  const trailingTandem = findTrailingTandemFence(withoutDecision);
  const insertionPoint = trailingTandem?.start ?? withoutDecision.length;
  const prefix = withoutDecision.slice(0, insertionPoint);
  const suffix = withoutDecision.slice(insertionPoint);
  const blockText = renderDecisionFence(block, eol);

  return joinFence(prefix, blockText, suffix, eol);
};

export const mutateDecisionDocument = (
  raw: string,
  updater: (block: DecisionBlockData) => DecisionBlockData,
): MutationResult => {
  const parsed = parseDecisionDocument(raw);

  if (parsed.error || parsed.block === null) {
    return {
      ok: false,
      value: raw,
      error: parsed.error ?? "Unable to parse decision block",
    };
  }

  try {
    const nextBlock = validateDecisionBlock(updater(structuredClone(parsed.block)));
    return {
      ok: true,
      value: serializeDecisionDocument(raw, nextBlock),
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      value: raw,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

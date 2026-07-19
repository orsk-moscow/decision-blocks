import type { DecisionItem, QuoteAnchor, ResolvedAnchorRange } from "./types";

const CONTEXT_CHARS = 32;

const contextMatches = (text: string, index: number, length: number, anchor: QuoteAnchor): boolean => {
  if (anchor.prefix) {
    const prefixStart = Math.max(0, index - anchor.prefix.length);
    if (text.slice(prefixStart, index) !== anchor.prefix) {
      return false;
    }
  }

  if (anchor.suffix && text.slice(index + length, index + length + anchor.suffix.length) !== anchor.suffix) {
    return false;
  }

  return true;
};

export const makeAnchorFromSelection = (text: string, start: number, end: number): QuoteAnchor => {
  const exact = text.slice(start, end);
  const prefix = text.slice(Math.max(0, start - CONTEXT_CHARS), start);
  const suffix = text.slice(end, Math.min(text.length, end + CONTEXT_CHARS));

  return {
    exact,
    pos: start,
    ...(prefix ? { prefix } : {}),
    ...(suffix ? { suffix } : {}),
  };
};

export const resolveAnchorRange = (text: string, anchor: QuoteAnchor): ResolvedAnchorRange => {
  if (!anchor.exact) {
    return { kind: "orphan" };
  }

  const hits: number[] = [];
  let cursor = text.indexOf(anchor.exact);
  while (cursor !== -1) {
    hits.push(cursor);
    cursor = text.indexOf(anchor.exact, cursor + 1);
  }

  if (hits.length === 0) {
    return { kind: "orphan" };
  }

  const filtered = hits.filter((hit) => contextMatches(text, hit, anchor.exact.length, anchor));
  const candidates = filtered.length > 0 ? filtered : hits;

  if (candidates.length === 1) {
    return {
      kind: "resolved",
      start: candidates[0],
      end: candidates[0] + anchor.exact.length,
    };
  }

  if (typeof anchor.pos === "number") {
    const best = candidates.reduce((winner, current) =>
      Math.abs(current - anchor.pos!) < Math.abs(winner - anchor.pos!) ? current : winner,
    );

    return {
      kind: "resolved",
      start: best,
      end: best + anchor.exact.length,
      ambiguous: true,
    };
  }

  return {
    kind: "resolved",
    start: candidates[0],
    end: candidates[0] + anchor.exact.length,
    ambiguous: true,
  };
};

export const summarizeOrphaned = (text: string, items: DecisionItem[]): number =>
  items.reduce((count, item) => count + (resolveAnchorRange(text, item.anchor).kind === "orphan" ? 1 : 0), 0);

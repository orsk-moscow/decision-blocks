import { getAnchorSearchEnd } from "./document";
import { getManagedRanges } from "./selection";

export interface DecisionTarget {
  kind: "line" | "list-item" | "table-row";
  start: number;
  end: number;
  label: string;
}

interface LineRecord {
  index: number;
  start: number;
  end: number;
  fullEnd: number;
  text: string;
}

interface ListStart {
  indent: number;
  label: string;
}

interface IndexedTarget extends DecisionTarget {
  startLineIndex: number;
  endLineIndex: number;
}

interface Range {
  start: number;
  end: number;
}

interface TargetCollection {
  lines: LineRecord[];
  listTargets: IndexedTarget[];
  tableTargets: IndexedTarget[];
  blockedTableLineIndexes: Set<number>;
  excludedRanges: Range[];
  searchEnd: number;
}

const LIST_ITEM_REGEX = /^([ \t]*)(?:[*+-]|\d+[.)])[ \t]+(?:\[(?: |x|X)\][ \t]+)?(.*)$/;
const ORDINARY_FENCE_REGEX = /^([`~]{3,})(.*)$/;
const FENCE_CLOSE_REGEX = /^([`~]{3,})[ \t]*$/;
const TABLE_SEPARATOR_REGEX = /^\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/;

const normalizeWhitespace = (value: string): string => value.replace(/\s+/g, " ").trim();

const compactTableLabel = (lineText: string): string => {
  const inner = lineText.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells = inner.split("|").map((cell) => normalizeWhitespace(cell)).filter((cell) => cell.length > 0);
  return cells.join(" | ") || normalizeWhitespace(lineText);
};

const isTableSeparatorLine = (lineText: string): boolean => {
  const trimmed = lineText.trim();
  return trimmed.includes("|") && TABLE_SEPARATOR_REGEX.test(trimmed);
};

const splitLines = (raw: string, maxEnd: number): LineRecord[] => {
  const lines: LineRecord[] = [];
  let offset = 0;
  let index = 0;

  while (offset < maxEnd) {
    let newlineEnd = raw.indexOf("\n", offset);
    if (newlineEnd === -1 || newlineEnd >= maxEnd) {
      newlineEnd = maxEnd;
    } else {
      newlineEnd += 1;
    }

    const fullEnd = newlineEnd;
    const textEnd = fullEnd > offset && raw[fullEnd - 1] === "\n"
      ? (fullEnd - 1 > offset && raw[fullEnd - 2] === "\r" ? fullEnd - 2 : fullEnd - 1)
      : fullEnd;

    lines.push({
      index,
      start: offset,
      end: textEnd,
      fullEnd,
      text: raw.slice(offset, textEnd),
    });

    if (fullEnd === offset) {
      break;
    }

    offset = fullEnd;
    index += 1;
  }

  return lines;
};

const findLineIndexAtOffset = (lines: LineRecord[], offset: number): number => {
  for (const line of lines) {
    if (offset >= line.start && (offset < line.fullEnd || (offset === line.fullEnd && line === lines.at(-1)))) {
      return line.index;
    }
  }

  return -1;
};

const getFrontmatterRange = (raw: string, maxEnd: number): Range | null => {
  if (maxEnd === 0) {
    return null;
  }

  const bomOffset = raw.charCodeAt(0) === 0xfeff ? 1 : 0;
  if (bomOffset >= maxEnd || raw.slice(bomOffset, bomOffset + 3) !== "---") {
    return null;
  }

  const firstLineEnd = raw.indexOf("\n", bomOffset);
  const firstLineTextEnd =
    firstLineEnd === -1 || firstLineEnd >= maxEnd
      ? maxEnd
      : (raw[firstLineEnd - 1] === "\r" ? firstLineEnd - 1 : firstLineEnd);
  if (raw.slice(bomOffset, firstLineTextEnd) !== "---") {
    return null;
  }

  let cursor = firstLineEnd === -1 || firstLineEnd >= maxEnd ? maxEnd : firstLineEnd + 1;
  while (cursor <= maxEnd) {
    let lineBreak = raw.indexOf("\n", cursor);
    if (lineBreak === -1 || lineBreak > maxEnd) {
      lineBreak = maxEnd;
    }

    const textEnd = lineBreak > cursor && raw[lineBreak - 1] === "\r" ? lineBreak - 1 : lineBreak;
    const lineText = raw.slice(cursor, textEnd);
    if (lineText === "---" || lineText === "...") {
      const fullEnd = lineBreak < maxEnd ? lineBreak + 1 : lineBreak;
      return { start: 0, end: fullEnd };
    }

    if (lineBreak === maxEnd) {
      break;
    }

    cursor = lineBreak + 1;
  }

  return null;
};

const sortRanges = (ranges: Range[]): Range[] =>
  ranges
    .filter((range) => range.end > range.start)
    .sort((left, right) => left.start - right.start || left.end - right.end);

const rangeIntersects = (ranges: Range[], start: number, end: number): boolean =>
  ranges.some((range) => start < range.end && end > range.start);

const getOrdinaryFenceRanges = (lines: LineRecord[]): Range[] => {
  const ranges: Range[] = [];
  let open: { marker: string; start: number } | null = null;

  for (const line of lines) {
    const trimmed = line.text.trimStart();

    if (!open) {
      const match = trimmed.match(ORDINARY_FENCE_REGEX);
      if (!match) {
        continue;
      }

      const info = match[2].trim().split(/\s+/)[0] ?? "";
      if (info === "decision-blocks" || info === "tandem-comments") {
        continue;
      }

      open = {
        marker: match[1],
        start: line.start,
      };
      continue;
    }

    const closeMatch = trimmed.match(FENCE_CLOSE_REGEX);
    if (closeMatch && closeMatch[1][0] === open.marker[0] && closeMatch[1].length >= open.marker.length) {
      ranges.push({ start: open.start, end: line.fullEnd });
      open = null;
    }
  }

  if (open) {
    ranges.push({ start: open.start, end: lines.at(-1)?.fullEnd ?? open.start });
  }

  return ranges;
};

const getListStart = (line: LineRecord): ListStart | null => {
  const match = line.text.match(LIST_ITEM_REGEX);
  if (!match) {
    return null;
  }

  return {
    indent: match[1].length,
    label: normalizeWhitespace(match[2]),
  };
};

const collectListTargets = (
  lines: LineRecord[],
  excludedRanges: Range[],
): IndexedTarget[] => {
  const listStarts = new Map<number, ListStart>();
  for (const line of lines) {
    const listStart = getListStart(line);
    if (!listStart || rangeIntersects(excludedRanges, line.start, line.end)) {
      continue;
    }

    listStarts.set(line.index, listStart);
  }

  const targets: IndexedTarget[] = [];
  for (const [lineIndex, listStart] of listStarts.entries()) {
    let endLineIndex = lineIndex;
    let end = lines[lineIndex].end;

    for (let index = lineIndex + 1; index < lines.length; index += 1) {
      const nextLine = lines[index];
      if (!nextLine.text.trim() || rangeIntersects(excludedRanges, nextLine.start, nextLine.end)) {
        break;
      }

      const nextListStart = listStarts.get(index);
      if (nextListStart) {
        if (nextListStart.indent <= listStart.indent) {
          break;
        }

        endLineIndex = index;
        end = nextLine.end;
        continue;
      }

      const indent = nextLine.text.match(/^[ \t]*/)?.[0].length ?? 0;
      if (indent <= listStart.indent) {
        break;
      }

      endLineIndex = index;
      end = nextLine.end;
    }

    if (!listStart.label || rangeIntersects(excludedRanges, lines[lineIndex].start, end)) {
      continue;
    }

    targets.push({
      kind: "list-item",
      start: lines[lineIndex].start,
      end,
      label: listStart.label,
      startLineIndex: lineIndex,
      endLineIndex,
    });
  }

  return targets;
};

const isTableCandidateLine = (line: LineRecord): boolean => {
  const trimmed = line.text.trim();
  return trimmed.length > 0 && trimmed.includes("|") && !LIST_ITEM_REGEX.test(line.text);
};

const collectTableTargets = (
  lines: LineRecord[],
  excludedRanges: Range[],
): { targets: IndexedTarget[]; blockedLineIndexes: Set<number> } => {
  const targets: IndexedTarget[] = [];
  const blockedTableLineIndexes = new Set<number>();
  const eligible = new Map<number, LineRecord>();

  for (const line of lines) {
    if (isTableCandidateLine(line) && !rangeIntersects(excludedRanges, line.start, line.end)) {
      eligible.set(line.index, line);
    }
  }

  let cursor = 0;
  while (cursor < lines.length) {
    if (!eligible.has(cursor)) {
      cursor += 1;
      continue;
    }

    const block: LineRecord[] = [];
    let index = cursor;
    while (eligible.has(index)) {
      block.push(eligible.get(index)!);
      index += 1;
    }

    if (block.length >= 3 && isTableSeparatorLine(block[1].text)) {
      for (const row of block) {
        blockedTableLineIndexes.add(row.index);
      }

      for (let rowIndex = 2; rowIndex < block.length; rowIndex += 1) {
        const row = block[rowIndex];
        if (isTableSeparatorLine(row.text)) {
          continue;
        }

        targets.push({
          kind: "table-row",
          start: row.start,
          end: row.end,
          label: compactTableLabel(row.text),
          startLineIndex: row.index,
          endLineIndex: row.index,
        });
      }
    }

    cursor = index;
  }

  return { targets, blockedLineIndexes: blockedTableLineIndexes };
};

const collectTargets = (raw: string): TargetCollection => {
  const searchEnd = getAnchorSearchEnd(raw);
  const lines = splitLines(raw, searchEnd);
  const ordinaryFenceRanges = getOrdinaryFenceRanges(lines);
  const managedRanges = getManagedRanges(raw)
    .filter((range) => range.from < searchEnd)
    .map((range) => ({ start: range.from, end: Math.min(searchEnd, range.to) }));
  const frontmatterRange = getFrontmatterRange(raw, searchEnd);
  const excludedRanges = sortRanges([
    ...ordinaryFenceRanges,
    ...managedRanges,
    ...(frontmatterRange ? [frontmatterRange] : []),
  ]);
  const listTargets = collectListTargets(lines, excludedRanges);
  const { targets: tableTargets, blockedLineIndexes } = collectTableTargets(lines, excludedRanges);

  return {
    lines,
    listTargets,
    tableTargets,
    blockedTableLineIndexes: blockedLineIndexes,
    excludedRanges,
    searchEnd,
  };
};

const buildLineTarget = (
  line: LineRecord,
  excludedRanges: Range[],
  blockedTableLineIndexes: Set<number>,
): DecisionTarget | null => {
  if (!line.text.trim() || blockedTableLineIndexes.has(line.index) || rangeIntersects(excludedRanges, line.start, line.end)) {
    return null;
  }

  return {
    kind: "line",
    start: line.start,
    end: line.end,
    label: normalizeWhitespace(line.text),
  };
};

const toDecisionTarget = (target: IndexedTarget): DecisionTarget => ({
  kind: target.kind,
  start: target.start,
  end: target.end,
  label: target.label,
});

export const resolveCurrentDecisionTarget = (raw: string, cursorOffset: number): DecisionTarget | null => {
  const { lines, listTargets, tableTargets, blockedTableLineIndexes, excludedRanges, searchEnd } = collectTargets(raw);
  if (cursorOffset < 0 || cursorOffset > searchEnd || lines.length === 0) {
    return null;
  }

  const lineIndex = findLineIndexAtOffset(lines, cursorOffset);
  if (lineIndex === -1) {
    return null;
  }

  const tableTarget = tableTargets.find((target) => target.startLineIndex === lineIndex);
  if (tableTarget) {
    return toDecisionTarget(tableTarget);
  }

  if (blockedTableLineIndexes.has(lineIndex)) {
    return null;
  }

  const listTarget = [...listTargets]
    .filter((target) =>
      lineIndex >= target.startLineIndex &&
      lineIndex <= target.endLineIndex &&
      cursorOffset >= target.start &&
      cursorOffset <= target.end,
    )
    .sort((left, right) => right.start - left.start || right.end - left.end)[0];
  if (listTarget) {
    return toDecisionTarget(listTarget);
  }

  return buildLineTarget(lines[lineIndex], excludedRanges, blockedTableLineIndexes);
};

export const findBatchDecisionTargets = (raw: string): DecisionTarget[] => {
  const { listTargets, tableTargets } = collectTargets(raw);
  return [...listTargets, ...tableTargets]
    .sort((left, right) => left.start - right.start || left.end - right.end)
    .map(toDecisionTarget);
};

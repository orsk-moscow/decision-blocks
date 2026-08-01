import { describe, expect, it } from "vitest";
import { createEmptyDecisionBlock } from "../src/schema";
import { getAnchorSearchText, mutateDecisionDocument, parseDecisionDocument, serializeDecisionDocument } from "../src/document";

describe("decision document serialization", () => {
  it("inserts decision-blocks before a trailing tandem-comments fence and preserves tandem bytes", () => {
    const tandem = "```tandem-comments\n{\n  \"abc\": true\n}\n```";
const raw = `Intro paragraph.\n\n${tandem}`;
    const now = "2026-07-18T12:00:00.000Z";
    const result = mutateDecisionDocument(raw, (block) => ({
      ...block,
      items: [
        {
          id: "dec_1",
          anchor: { exact: "Intro paragraph.", pos: 0 },
          createdAt: now,
          createdBy: "human",
          question: "Keep intro?",
          mode: "single",
          choices: [{ id: "ch_1", label: "Keep", detail: null }],
          state: {
            status: "open",
            selectedChoiceIds: [],
            deferUntil: null,
            decidedAt: null,
            decidedBy: null,
            updatedAt: now,
            updatedBy: "human",
            choiceSnapshots: [],
          },
          thread: [],
        },
      ],
    }));

    expect(result.ok).toBe(true);
    expect(result.value.indexOf("```decision-blocks")).toBeLessThan(result.value.indexOf("```tandem-comments"));
    expect(result.value.endsWith(tandem)).toBe(true);
    expect(result.value).toContain("\"question\": \"Keep intro?\"");
  });

  it("preserves CRLF line endings", () => {
    const block = createEmptyDecisionBlock();
    const now = "2026-07-18T12:00:00.000Z";
    block.items.push({
      id: "dec_1",
      anchor: { exact: "Line one", pos: 0 },
      createdAt: now,
      createdBy: "human",
      question: "Question",
      mode: "single",
      choices: [{ id: "ch_1", label: "Yes", detail: null }],
      state: {
        status: "open",
        selectedChoiceIds: [],
        deferUntil: null,
        decidedAt: null,
        decidedBy: null,
        updatedAt: now,
        updatedBy: "human",
        choiceSnapshots: [],
      },
      thread: [],
    });

    const raw = "Line one\r\nLine two";
    const output = serializeDecisionDocument(raw, block);
    expect(output).toContain("\r\n```decision-blocks\r\n");
    expect(output).not.toContain("\n```decision-blocks\n");
  });

  it("refuses mutation when decision JSON is invalid", () => {
    const raw = "Text\n```decision-blocks\n{ nope }\n```";
    const result = mutateDecisionDocument(raw, (block) => block);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(raw);
    expect(result.error).toMatch(/Unexpected token|Expected property name/);
  });

  it("refuses mutation when multiple decision fences exist", () => {
    const raw = [
      "alpha",
      "```decision-blocks",
      "{\"schemaVersion\":1,\"items\":[]}",
      "```",
      "beta",
      "```decision-blocks",
      "{\"schemaVersion\":1,\"items\":[]}",
      "```",
    ].join("\n");
    const result = mutateDecisionDocument(raw, (block) => block);
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/Multiple decision-blocks fences/);
  });

  it("accepts more than 100 decisions but refuses parsing more than 2000", () => {
    const now = "2026-07-18T12:00:00.000Z";
    const acceptedItems = Array.from({ length: 101 }, (_, index) => ({
      id: `ok_${index}`,
      anchor: { exact: `Choice ${index}`, pos: index },
      createdAt: now,
      createdBy: "human",
      question: `Question ${index}`,
      mode: "single" as const,
      choices: [{ id: `ch_ok_${index}`, label: "Only", detail: null }],
      state: {
        status: "open" as const,
        selectedChoiceIds: [],
        deferUntil: null,
        decidedAt: null,
        decidedBy: null,
        updatedAt: now,
        updatedBy: "human",
        choiceSnapshots: [],
      },
      thread: [],
    }));
    const acceptedRaw = `Text\n\`\`\`decision-blocks\n${JSON.stringify({ schemaVersion: 1, items: acceptedItems }, null, 2)}\n\`\`\``;
    expect(parseDecisionDocument(acceptedRaw).error).toBeNull();

    const tooManyItems = Array.from({ length: 2001 }, (_, index) => ({
      id: `dec_${index}`,
      anchor: { exact: `Choice ${index}`, pos: index },
      createdAt: now,
      createdBy: "human",
      question: `Question ${index}`,
      mode: "single" as const,
      choices: [{ id: `ch_${index}`, label: "Only", detail: null }],
      state: {
        status: "open" as const,
        selectedChoiceIds: [],
        deferUntil: null,
        decidedAt: null,
        decidedBy: null,
        updatedAt: now,
        updatedBy: "human",
        choiceSnapshots: [],
      },
      thread: [],
    }));
    const raw = `Text\n\`\`\`decision-blocks\n${JSON.stringify({ schemaVersion: 1, items: tooManyItems }, null, 2)}\n\`\`\``;
    const parsed = parseDecisionDocument(raw);
    expect(parsed.error).toMatch(/at most 2000 decisions/);
  });

  it("limits anchor searches to prose before managed trailing fences", () => {
    const raw = [
      "Quoted prose here.",
      "```decision-blocks",
      "{\"schemaVersion\":1,\"items\":[]}",
      "```",
      "```tandem-comments",
      "{\"abc\":true}",
      "```",
    ].join("\n");

    expect(getAnchorSearchText(raw)).toBe("Quoted prose here.\n");
  });

  it("serializes persisted actor fields inside the same file block", () => {
    const now = "2026-07-18T12:00:00.000Z";
    const output = serializeDecisionDocument("Alpha", {
      schemaVersion: 1,
      items: [
        {
          id: "dec_1",
          anchor: { exact: "Alpha", pos: 0 },
          createdAt: now,
          createdBy: "human",
          question: "Question",
          mode: "single",
          choices: [{ id: "ch_1", label: "Yes", detail: null }],
          state: {
            status: "decided",
            selectedChoiceIds: ["ch_1"],
            deferUntil: null,
            decidedAt: now,
            decidedBy: "human",
            updatedAt: now,
            updatedBy: "human",
            choiceSnapshots: [],
          },
          thread: [
            {
              id: "msg_1",
              kind: "system",
              author: "human",
              createdAt: now,
              text: "confirm",
              metadata: { action: "confirm" },
            },
          ],
        },
      ],
    });

    expect(output).toContain('"createdBy": "human"');
    expect(output).toContain('"updatedBy": "human"');
    expect(output).toContain('"decidedBy": "human"');
    expect(output).toContain('"author": "human"');
  });
});

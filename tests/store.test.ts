import { beforeEach, describe, expect, it, vi } from "vitest";
import { Notice } from "obsidian";
import { mutateDecisionFile, readDecisionBlockForFile } from "../src/store";
import type { DecisionBlockData } from "../src/types";

const mockNoticeClass = Notice as typeof Notice & { messages: string[] };

const sampleUpdater = (block: DecisionBlockData): DecisionBlockData => ({
  ...block,
  items: [
    ...block.items,
    {
      id: "dec_1",
      anchor: { exact: "Alpha", pos: 0 },
      createdAt: "2026-07-18T12:00:00.000Z",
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
        updatedAt: "2026-07-18T12:00:00.000Z",
        updatedBy: "human",
        choiceSnapshots: [],
      },
      thread: [],
    },
  ],
});

describe("store helpers", () => {
  beforeEach(() => {
    mockNoticeClass.messages = [];
  });

  it("reads a valid same-file decision block", async () => {
    const vault = {
      cachedRead: vi
        .fn()
        .mockResolvedValue('Alpha\n```decision-blocks\n{"schemaVersion":1,"items":[]}\n```'),
    };

    const block = await readDecisionBlockForFile(vault as never, {} as never);
    expect(block).toEqual({ schemaVersion: 1, items: [] });
  });

  it("uses vault.process when available for same-file mutation", async () => {
    const file = { path: "note.md" };
    const process = vi.fn(async (_file: unknown, apply: (raw: string) => string) => {
      const mutated = apply("Alpha");
      expect(mutated).toContain("```decision-blocks");
      expect(mutated).toContain('"question": "Question"');
    });

    const vault = {
      process,
    };

    const ok = await mutateDecisionFile(vault as never, file as never, sampleUpdater);
    expect(ok).toBe(true);
    expect(process).toHaveBeenCalledTimes(1);
  });

  it("fails without mutating when vault.process is unavailable", async () => {
    const file = { path: "note.md" };
    const vault = {
      modify: vi.fn(),
    };

    const ok = await mutateDecisionFile(vault as never, file as never, sampleUpdater);
    expect(ok).toBe(false);
    expect(vault.modify).not.toHaveBeenCalled();
    expect(mockNoticeClass.messages).toHaveLength(1);
  });

  it("refuses invalid JSON writes non-destructively and surfaces a notice", async () => {
    const file = { path: "note.md" };
    const vault = {
      process: vi.fn(async (_file: unknown, apply: (raw: string) => string) => {
        apply("Alpha\n```decision-blocks\n{ nope }\n```");
      }),
    };

    const ok = await mutateDecisionFile(vault as never, file as never, sampleUpdater);
    expect(ok).toBe(false);
    expect(mockNoticeClass.messages).toHaveLength(1);
    expect(mockNoticeClass.messages[0]).toMatch(/Unexpected token|Expected property name/);
  });
});

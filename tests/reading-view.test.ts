import { describe, expect, it, vi } from "vitest";
import { TFile } from "obsidian";
import { registerReadingView } from "../src/reading-view";

describe("registerReadingView", () => {
  it("registers a decision-blocks codeblock processor that renders exactly one pill", async () => {
    const file = new TFile();
    file.path = "note.md";
    let language = "";
    let handler: ((source: string, el: HTMLElement, ctx: { sourcePath: string }) => Promise<void>) | undefined;
    const openDecisionsForFile = vi.fn();
    const plugin = {
      app: {
        vault: {
          getAbstractFileByPath: vi.fn().mockReturnValue(file),
        },
      },
      openDecisionsForFile,
      registerMarkdownCodeBlockProcessor: vi.fn((registeredLanguage, registeredHandler) => {
        language = registeredLanguage;
        handler = registeredHandler;
      }),
    };

    registerReadingView(plugin as never);
    expect(language).toBe("decision-blocks");
    expect(handler).toBeTypeOf("function");

    const host = document.createElement("div");
    await handler?.('{"schemaVersion":1,"items":[]}', host, { sourcePath: "note.md" });
    expect(host.querySelectorAll("button.decision-blocks-pill")).toHaveLength(1);

    host.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(openDecisionsForFile).toHaveBeenCalledWith(file);
  });
});

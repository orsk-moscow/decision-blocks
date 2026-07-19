import { TFile } from "obsidian";
import { buildDecisionSummary } from "./decision-utils";
import { parseDecisionDocument } from "./document";
import { createSummaryPill } from "./ui/render";
import type DecisionBlocksPlugin from "./main";

export const registerReadingView = (plugin: DecisionBlocksPlugin): void => {
  plugin.registerMarkdownCodeBlockProcessor("decision-blocks", async (source, element, context) => {
    const file = plugin.app.vault.getAbstractFileByPath(context.sourcePath);
    if (!(file instanceof TFile)) {
      return;
    }

    const raw = `\`\`\`decision-blocks\n${source}\n\`\`\``;
    const parsed = parseDecisionDocument(raw);
    if (!parsed.block || parsed.error) {
      element.textContent = "Decision blocks: invalid JSON";
      return;
    }

    const summary = buildDecisionSummary(parsed.block.items);
    const pill = createSummaryPill(summary);
    pill.addEventListener("click", () => {
      void plugin.openDecisionsForFile(file);
    });

    element.innerHTML = "";
    element.classList.add("decision-blocks-reading-pill");
    element.appendChild(pill);
  });
};

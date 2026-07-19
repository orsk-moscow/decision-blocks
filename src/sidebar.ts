import { ItemView, TFile, WorkspaceLeaf } from "obsidian";
import { resolveAnchorRange } from "./anchors";
import { getDecisionInteractionState } from "./decision-ui";
import { buildDecisionSummary } from "./decision-utils";
import { getTodayDateString } from "./date-utils";
import { getAnchorSearchText, parseDecisionDocument } from "./document";
import { ConfirmActionModal, DateInputModal, TextEntryModal } from "./modal";
import { DEFAULT_ACTOR, type DecisionItem } from "./types";
import type DecisionBlocksPlugin from "./main";

export const DECISION_BLOCKS_VIEW = "decision-blocks-sidebar";

type FilterMode = "all" | "actionable" | "open" | "due" | "future" | "decided" | "orphan";

export class DecisionBlocksSidebarView extends ItemView {
  private file: TFile | null = null;
  private filter: FilterMode = "actionable";

  constructor(leaf: WorkspaceLeaf, private readonly plugin: DecisionBlocksPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return DECISION_BLOCKS_VIEW;
  }

  getDisplayText(): string {
    return "Decision Blocks";
  }

  setFile(file: TFile | null): void {
    this.file = file;
    void this.render();
  }

  getFilePath(): string | null {
    return this.file?.path ?? null;
  }

  async onOpen(): Promise<void> {
    await this.render();
  }

  async refresh(): Promise<void> {
    await this.render();
  }

  private async renderCard(contentEl: HTMLElement, item: DecisionItem, noteText: string): Promise<void> {
    const resolution = resolveAnchorRange(noteText, item.anchor);
    const interaction = getDecisionInteractionState(item);
    const card = contentEl.createDiv({
      cls: `decision-blocks-card ${
        resolution.kind === "orphan" ? "decision-blocks-card-orphan" : ""
      } ${item.state.status === "decided" ? "decision-blocks-card-decided" : ""}`,
    });

    const quote = card.createDiv({ cls: "decision-blocks-quote" });
    quote.setText(item.anchor.exact);
    quote.addEventListener("click", () => {
      void this.plugin.revealDecision(this.file, item.id);
    });

    const heading = card.createDiv({ cls: "decision-blocks-question" });
    heading.setText(item.question);

    const meta = card.createDiv({ cls: "decision-blocks-meta" });
    meta.setText(`${item.state.status}${item.state.deferUntil ? ` until ${item.state.deferUntil}` : ""}`);

    const choicesWrap = card.createDiv({ cls: "decision-blocks-choices" });
    for (const choice of item.choices) {
      const button = choicesWrap.createEl("button", {
        cls: `decision-blocks-choice ${item.state.selectedChoiceIds.includes(choice.id) ? "is-selected" : ""}`,
        text: choice.label,
      });
      button.type = "button";
      button.ariaPressed = item.state.selectedChoiceIds.includes(choice.id) ? "true" : "false";
      button.disabled = !interaction.canToggleChoices;
      button.addEventListener("click", async () => {
        if (!this.file) {
          return;
        }
        await this.plugin.toggleChoice(this.file, item.id, choice.id);
      });

      if (choice.detail) {
        choicesWrap.createDiv({ cls: "decision-blocks-choice-detail", text: choice.detail });
      }
    }

    const actions = card.createDiv({ cls: "decision-blocks-actions" });
    const confirmButton = actions.createEl("button", { text: "Confirm" });
    confirmButton.type = "button";
    confirmButton.disabled = !interaction.canConfirm;
    confirmButton.addEventListener("click", async () => {
      if (!this.file) {
        return;
      }

      await this.plugin.confirmDecision(this.file, item.id);
    });

    const deferButton = actions.createEl("button", { text: "Defer" });
    deferButton.type = "button";
    deferButton.disabled = !interaction.canDefer;
    deferButton.addEventListener("click", async () => {
      if (!this.file) {
        return;
      }

      new DateInputModal(this.app, "Defer decision", item.state.deferUntil ?? "", (answer) => {
        void this.plugin.deferDecision(this.file!, item.id, answer);
      }).open();
    });

    const reopenButton = actions.createEl("button", { text: "Reopen" });
    reopenButton.type = "button";
    reopenButton.disabled = !interaction.canReopen;
    reopenButton.addEventListener("click", async () => {
      if (!this.file) {
        return;
      }

      await this.plugin.reopenDecision(this.file, item.id);
    });

    const noteButton = actions.createEl("button", { text: "Add reply/note" });
    noteButton.type = "button";
    noteButton.addEventListener("click", async () => {
      if (!this.file) {
        return;
      }

      new TextEntryModal(this.app, "Add reply or note", (answer) => {
        void this.plugin.addThreadNote(this.file!, item.id, answer, this.plugin.getCurrentActor() || DEFAULT_ACTOR);
      }).open();
    });

    const deleteButton = actions.createEl("button", { text: "Delete" });
    deleteButton.type = "button";
    deleteButton.addEventListener("click", async () => {
      if (!this.file) {
        return;
      }
      new ConfirmActionModal(this.app, "Delete decision", "Delete this decision and its thread?", () => {
        void this.plugin.deleteDecision(this.file!, item.id);
      }).open();
    });

    if (item.thread.length > 0) {
      const threadEl = card.createDiv({ cls: "decision-blocks-thread" });
      for (const entry of item.thread) {
        const entryEl = threadEl.createDiv({ cls: "decision-blocks-thread-entry" });
        entryEl.createDiv({
          cls: "decision-blocks-thread-meta",
          text: `${entry.author} · ${entry.createdAt}`,
        });
        entryEl.createDiv({ text: entry.text });
      }
    }
  }

  async render(): Promise<void> {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("decision-blocks-sidebar");

    const header = contentEl.createDiv({ cls: "decision-blocks-sidebar-header" });
    header.createEl("h3", { text: "Decision Blocks" });
    const filterSelect = header.createEl("select");

    if (!this.file) {
      contentEl.createDiv({ cls: "decision-blocks-empty", text: "Open a note to inspect decision blocks." });
      return;
    }

    const raw = await this.app.vault.cachedRead(this.file);
    const parsed = parseDecisionDocument(raw);
    if (parsed.error || !parsed.block) {
      contentEl.createDiv({
        cls: "decision-blocks-error",
        text: parsed.error ?? "Unable to read decision data.",
      });
      return;
    }
    const searchable = getAnchorSearchText(raw);
    const today = getTodayDateString();
    const summary = buildDecisionSummary(
      parsed.block.items,
      today,
      parsed.block.items.filter((item) => resolveAnchorRange(searchable, item.anchor).kind === "orphan").length,
    );
    const filterOptions: Array<{ value: FilterMode; label: string }> = [
      { value: "all", label: `All (${summary.total})` },
      { value: "actionable", label: `Actionable (${summary.actionable})` },
      { value: "open", label: `Open (${summary.open})` },
      { value: "due", label: `Due deferred (${summary.dueDeferred})` },
      { value: "future", label: `Future deferred (${summary.futureDeferred})` },
      { value: "decided", label: `Decided (${summary.decided})` },
      { value: "orphan", label: `Orphan (${summary.orphaned})` },
    ];
    filterSelect.empty();
    for (const option of filterOptions) {
      filterSelect.createEl("option", { text: option.label, value: option.value });
    }
    filterSelect.value = this.filter;
    filterSelect.addEventListener("change", () => {
      this.filter = filterSelect.value as FilterMode;
      void this.render();
    });

    const items = parsed.block.items.filter((item) => {
      if (this.filter === "all") {
        return true;
      }
      if (this.filter === "actionable") {
        return item.state.status === "open" || (item.state.status === "deferred" && item.state.deferUntil !== null && item.state.deferUntil <= today);
      }
      if (this.filter === "due") {
        return item.state.status === "deferred" && item.state.deferUntil !== null && item.state.deferUntil <= today;
      }
      if (this.filter === "future") {
        return item.state.status === "deferred" && item.state.deferUntil !== null && item.state.deferUntil > today;
      }
      if (this.filter === "orphan") {
        return resolveAnchorRange(searchable, item.anchor).kind === "orphan";
      }
      return this.filter === "open" || this.filter === "decided" ? item.state.status === this.filter : false;
    });

    if (items.length === 0) {
      contentEl.createDiv({ cls: "decision-blocks-empty", text: "No matching decisions in this note." });
      return;
    }

    for (const item of items) {
      await this.renderCard(contentEl, item, searchable);
    }
  }
}

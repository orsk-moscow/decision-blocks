import { ItemView, TFile, WorkspaceLeaf } from "obsidian";
import { resolveAnchorRange } from "./anchors";
import { DEFAULT_FILTER_MODE, filterDecisionItems, getNextVisibleCount, getVisibleDecisionItems, type FilterMode } from "./decision-manager";
import { getDecisionInteractionState } from "./decision-ui";
import { buildDecisionSummary } from "./decision-utils";
import { getTodayDateString } from "./date-utils";
import { getAnchorSearchText, parseDecisionDocument } from "./document";
import { ConfirmActionModal, DateInputModal, TextEntryModal } from "./modal";
import { DEFAULT_ACTOR, type DecisionItem } from "./types";
import type DecisionBlocksPlugin from "./main";

export const DECISION_BLOCKS_VIEW = "decision-blocks-sidebar";
export const DECISION_BLOCKS_MOBILE_VIEW = "decision-blocks-mobile";

type DecisionViewState = {
  filePath?: string;
  filter?: FilterMode;
  visibleCount?: number;
};

const FILTER_OPTIONS = (
  summary: ReturnType<typeof buildDecisionSummary>,
): Array<{ value: FilterMode; label: string }> => [
  { value: "all", label: `All (${summary.total})` },
  { value: "actionable", label: `Actionable (${summary.actionable})` },
  { value: "open", label: `Open (${summary.open})` },
  { value: "due", label: `Due deferred (${summary.dueDeferred})` },
  { value: "future", label: `Future deferred (${summary.futureDeferred})` },
  { value: "decided", label: `Decided (${summary.decided})` },
  { value: "orphan", label: `Orphan (${summary.orphaned})` },
];

abstract class DecisionBlocksBaseView extends ItemView {
  private file: TFile | null = null;
  private filter: FilterMode = DEFAULT_FILTER_MODE;
  private visibleCount: number;

  constructor(
    leaf: WorkspaceLeaf,
    protected readonly plugin: DecisionBlocksPlugin,
    private readonly pageSize: number,
  ) {
    super(leaf);
    this.visibleCount = pageSize;
  }

  getFilePath(): string | null {
    return this.file?.path ?? null;
  }

  setFile(file: TFile | null): void {
    const didChange = file?.path !== this.file?.path;
    this.file = file;
    if (didChange) {
      this.visibleCount = this.pageSize;
    }
    void this.render();
  }

  async setState(state: DecisionViewState): Promise<void> {
    const maybeFile = typeof state.filePath === "string" ? this.app.vault.getAbstractFileByPath(state.filePath) : null;
    this.file = maybeFile instanceof TFile ? maybeFile : this.file;
    this.filter = state.filter ?? this.filter;
    this.visibleCount = Math.max(this.pageSize, state.visibleCount ?? this.visibleCount);
    await this.render();
  }

  getState(): DecisionViewState {
    return {
      filePath: this.file?.path,
      filter: this.filter,
      visibleCount: this.visibleCount,
    };
  }

  async onOpen(): Promise<void> {
    await this.render();
  }

  async refresh(): Promise<void> {
    await this.render();
  }

  protected abstract getContainerClass(): string;
  protected renderHeaderActions(header: HTMLElement, file: TFile): void {
    void header;
    void file;
  }

  private renderDecisionCard(contentEl: HTMLElement, item: DecisionItem, searchable: string): void {
    const resolution = resolveAnchorRange(searchable, item.anchor);
    const interaction = getDecisionInteractionState(item);
    const card = contentEl.createDiv({
      cls: `decision-blocks-card ${
        resolution.kind === "orphan" ? "decision-blocks-card-orphan" : ""
      } ${item.state.status === "decided" ? "decision-blocks-card-decided" : ""}`,
    });

    const quote = card.createEl("button", {
      cls: "decision-blocks-quote-button",
      text: item.anchor.exact,
      attr: { "aria-label": `Reveal anchor quote for ${item.question}` },
    });
    quote.type = "button";
    quote.addEventListener("click", () => {
      void this.plugin.revealDecision(this.file, item.id);
    });

    card.createDiv({ cls: "decision-blocks-question", text: item.question });
    card.createDiv({
      cls: "decision-blocks-meta",
      text: `${item.state.status}${item.state.deferUntil ? ` until ${item.state.deferUntil}` : ""}`,
    });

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
    noteButton.addEventListener("click", () => {
      if (!this.file) {
        return;
      }

      new TextEntryModal(this.app, "Add reply or note", (answer) => {
        void this.plugin.addThreadNote(this.file!, item.id, answer, this.plugin.getCurrentActor() || DEFAULT_ACTOR);
      }).open();
    });

    const deleteButton = actions.createEl("button", { text: "Delete" });
    deleteButton.type = "button";
    deleteButton.addEventListener("click", () => {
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
    contentEl.addClass("decision-blocks-manager");
    contentEl.addClass(this.getContainerClass());

    const header = contentEl.createDiv({ cls: "decision-blocks-manager-header" });
    const headingWrap = header.createDiv({ cls: "decision-blocks-manager-heading" });
    headingWrap.createEl("h3", { text: "Decision Blocks" });
    if (!this.file) {
      contentEl.createDiv({ cls: "decision-blocks-empty", text: "Open a note to inspect decision blocks." });
      return;
    }

    headingWrap.createDiv({ cls: "decision-blocks-file-context", text: this.file.path });
    this.renderHeaderActions(header, this.file);
    const filterSelect = header.createEl("select", {
      attr: { "aria-label": "Filter decisions" },
    });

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

    for (const option of FILTER_OPTIONS(summary)) {
      filterSelect.createEl("option", { text: option.label, value: option.value });
    }
    filterSelect.value = this.filter;
    filterSelect.addEventListener("change", () => {
      this.filter = filterSelect.value as FilterMode;
      this.visibleCount = this.pageSize;
      void this.render();
    });

    const items = filterDecisionItems(parsed.block.items, this.filter, today, searchable);
    if (items.length === 0) {
      contentEl.createDiv({ cls: "decision-blocks-empty", text: "No matching decisions in this note." });
      return;
    }

    const visibleItems = getVisibleDecisionItems(items, this.visibleCount);
    contentEl.createDiv({
      cls: "decision-blocks-manager-count",
      text: `Showing ${visibleItems.length} of ${items.length} matching decisions`,
    });

    const list = contentEl.createDiv({ cls: "decision-blocks-list" });
    for (const item of visibleItems) {
      this.renderDecisionCard(list, item, searchable);
    }

    if (visibleItems.length < items.length) {
      const loadMore = contentEl.createEl("button", {
        cls: "decision-blocks-load-more",
        text: `Load ${Math.min(this.pageSize, items.length - visibleItems.length)} more`,
      });
      loadMore.type = "button";
      loadMore.addEventListener("click", () => {
        this.visibleCount = getNextVisibleCount(this.visibleCount, items.length, this.pageSize);
        void this.render();
      });
    }
  }
}

export class DecisionBlocksSidebarView extends DecisionBlocksBaseView {
  constructor(leaf: WorkspaceLeaf, plugin: DecisionBlocksPlugin) {
    super(leaf, plugin, 50);
  }

  getViewType(): string {
    return DECISION_BLOCKS_VIEW;
  }

  getDisplayText(): string {
    return "Decision Blocks";
  }

  protected getContainerClass(): string {
    return "decision-blocks-manager-sidebar";
  }
}

export class DecisionBlocksMobileView extends DecisionBlocksBaseView {
  constructor(leaf: WorkspaceLeaf, plugin: DecisionBlocksPlugin) {
    super(leaf, plugin, 25);
  }

  getViewType(): string {
    return DECISION_BLOCKS_MOBILE_VIEW;
  }

  getDisplayText(): string {
    return "Decision Blocks";
  }

  protected getContainerClass(): string {
    return "decision-blocks-manager-mobile";
  }

  protected renderHeaderActions(header: HTMLElement, file: TFile): void {
    const actions = header.createDiv({ cls: "decision-blocks-mobile-header-actions" });

    const currentTargetButton = actions.createEl("button", { text: "Add current target" });
    currentTargetButton.type = "button";
    currentTargetButton.setAttribute("aria-label", "Add a decision from the current target");
    currentTargetButton.addEventListener("click", () => {
      void this.plugin.createDecisionFromCurrentTargetForFile(file);
    });

    const batchButton = actions.createEl("button", { text: "Batch add list/table" });
    batchButton.type = "button";
    batchButton.setAttribute("aria-label", "Batch add decisions from list items or table rows");
    batchButton.addEventListener("click", () => {
      void this.plugin.createDecisionsFromListOrTableForFile(file);
    });
  }
}

import {
  debounce,
  Editor,
  MarkdownView,
  Notice,
  Platform,
  Plugin,
  TFile,
  WorkspaceLeaf,
} from "obsidian";
import { resolveAnchorRange, summarizeOrphaned } from "./anchors";
import {
  appendPendingDecisions,
  buildPendingDecisionFromRange,
  buildPendingDecisionFromTarget,
  expandDecisionQuestionTemplate,
  prepareBatchTargetsForCreation,
  type DecisionDraftInput,
} from "./decision-creation";
import { getAnchorSearchText } from "./document";
import { buildDecisionSummary, getNextActionableDecision } from "./decision-utils";
import { decisionBlocksEditorExtension } from "./editor-extension";
import { BatchDecisionModal, CreateDecisionModal } from "./modal";
import { registerReadingView } from "./reading-view";
import { isSelectionEligibleForDecision } from "./selection";
import {
  DecisionBlocksMobileView,
  DecisionBlocksSidebarView,
  DECISION_BLOCKS_MOBILE_VIEW,
  DECISION_BLOCKS_VIEW,
} from "./sidebar";
import { DecisionBlocksSettingTab, DEFAULT_SETTINGS, type DecisionBlocksSettings } from "./settings";
import { mutateDecisionFile, readDecisionBlockForFile } from "./store";
import {
  addThreadEntry,
  confirmDecision as confirmTransition,
  deferDecision as deferTransition,
  reopenDecision as reopenTransition,
  toggleChoiceSelection,
} from "./transitions";
import { findBatchDecisionTargets, resolveCurrentDecisionTarget } from "./targeting";
import { DEFAULT_ACTOR, MAX_DECISIONS_PER_FILE, type DecisionItem, type DecisionSummary } from "./types";

type DecisionView = DecisionBlocksSidebarView | DecisionBlocksMobileView;
type AppendCounts = { createdCount: number; duplicateCount: number; staleCount: number; cappedCount: number };

const isPhoneLayout = (): boolean => Platform.isPhone ?? Platform.isMobile;

export default class DecisionBlocksPlugin extends Plugin {
  settings: DecisionBlocksSettings = DEFAULT_SETTINGS;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new DecisionBlocksSettingTab(this));
    this.registerView(DECISION_BLOCKS_VIEW, (leaf) => new DecisionBlocksSidebarView(leaf, this));
    this.registerView(DECISION_BLOCKS_MOBILE_VIEW, (leaf) => new DecisionBlocksMobileView(leaf, this));
    this.registerEditorExtension(decisionBlocksEditorExtension);
    registerReadingView(this);

    this.addRibbonIcon("list-checks", "Open decision manager", () => {
      void this.openDecisionsForFile(this.getActiveFile());
    });

    this.addCommand({
      id: "open-decision-blocks-sidebar",
      name: "Open decision sidebar",
      callback: () => {
        void this.openDecisionsForFile(this.getActiveFile());
      },
    });

    this.addCommand({
      id: "add-decision-from-selection",
      name: "Add decision from selection",
      editorCallback: (editor, view) => {
        void this.createDecisionFromSelection(editor, view.file instanceof TFile ? view.file : null);
      },
    });

    this.addCommand({
      id: "add-decision-from-current-target",
      name: "Add decision from current target",
      editorCheckCallback: (checking, editor, view) => {
        const file = view instanceof MarkdownView ? view.file : null;
        if (!(file instanceof TFile)) {
          return false;
        }

        if (!resolveCurrentDecisionTarget(editor.getValue(), editor.posToOffset(editor.getCursor()))) {
          return false;
        }

        if (!checking) {
          void this.createDecisionFromCurrentTarget(editor, file);
        }

        return true;
      },
    });

    this.addCommand({
      id: "add-decisions-from-list-or-table",
      name: "Add decisions from list or table",
      editorCheckCallback: (checking, editor, view) => {
        const file = view instanceof MarkdownView ? view.file : null;
        if (!(file instanceof TFile)) {
          return false;
        }

        if (findBatchDecisionTargets(editor.getValue()).length === 0) {
          return false;
        }

        if (!checking) {
          void this.createDecisionsFromListOrTable(editor, file);
        }

        return true;
      },
    });

    this.addCommand({
      id: "jump-to-next-unresolved-decision",
      name: "Jump to next unresolved decision",
      callback: () => {
        void this.jumpToNextUnresolved();
      },
    });

    this.registerEvent(
      this.app.workspace.on("file-open", async (file) => {
        this.syncDecisionViewsFile(file instanceof TFile ? file : null);
      }),
    );

    const refreshMatchingViews = debounce(async (file: TFile) => {
      await this.refreshDecisionViewsForFile(file);
    }, 100, true);

    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file instanceof TFile) {
          void refreshMatchingViews(file);
        }
      }),
    );
  }

  async loadSettings(): Promise<void> {
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(await this.loadData()),
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  getCurrentActor(): string {
    return this.settings.actorName.trim() || DEFAULT_ACTOR;
  }

  private getActiveMarkdownView(): MarkdownView | null {
    return this.app.workspace.getActiveViewOfType(MarkdownView) ?? null;
  }

  private getActiveFile(): TFile | null {
    return this.getActiveMarkdownView()?.file ?? null;
  }

  private getMarkdownViewForFile(file: TFile): MarkdownView | null {
    let matchedView: MarkdownView | null = null;

    this.app.workspace.iterateAllLeaves((leaf) => {
      if (matchedView || !(leaf.view instanceof MarkdownView) || leaf.view.file?.path !== file.path) {
        return;
      }

      matchedView = leaf.view;
    });

    return matchedView;
  }

  private getDecisionViews(): DecisionView[] {
    return [...this.app.workspace.getLeavesOfType(DECISION_BLOCKS_VIEW), ...this.app.workspace.getLeavesOfType(DECISION_BLOCKS_MOBILE_VIEW)]
      .map((leaf) => leaf.view)
      .filter((view): view is DecisionView =>
        view instanceof DecisionBlocksSidebarView || view instanceof DecisionBlocksMobileView,
      );
  }

  private syncDecisionViewsFile(file: TFile | null): void {
    for (const view of this.getDecisionViews()) {
      view.setFile(file);
    }
  }

  private async getSidebarLeaf(): Promise<WorkspaceLeaf> {
    const existing = this.app.workspace.getLeavesOfType(DECISION_BLOCKS_VIEW)[0];
    if (existing) {
      return existing;
    }

    const leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf(true);
    await leaf.setViewState({ active: true, type: DECISION_BLOCKS_VIEW });
    return leaf;
  }

  private async getMobileLeaf(): Promise<WorkspaceLeaf> {
    const existing = this.app.workspace.getLeavesOfType(DECISION_BLOCKS_MOBILE_VIEW)[0];
    if (existing) {
      return existing;
    }

    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ active: true, type: DECISION_BLOCKS_MOBILE_VIEW });
    return leaf;
  }

  async openSidebarForFile(file: TFile | null): Promise<void> {
    const leaf = await this.getSidebarLeaf();
    const view = leaf.view instanceof DecisionBlocksSidebarView ? leaf.view : null;
    if (!view) {
      return;
    }

    view.setFile(file);
    await this.app.workspace.revealLeaf(leaf);
  }

  async openDecisionsForFile(file: TFile | null): Promise<void> {
    if (isPhoneLayout()) {
      const leaf = await this.getMobileLeaf();
      const view = leaf.view instanceof DecisionBlocksMobileView ? leaf.view : null;
      if (!view) {
        return;
      }

      view.setFile(file);
      await this.app.workspace.revealLeaf(leaf);
      return;
    }

    await this.openSidebarForFile(file);
  }

  buildSummary(raw: string, items: DecisionItem[]): DecisionSummary {
    return buildDecisionSummary(items, undefined, summarizeOrphaned(getAnchorSearchText(raw), items));
  }

  private createDecisionDraft(question: string, mode: DecisionDraftInput["mode"], choices: DecisionDraftInput["choices"]): DecisionDraftInput {
    return {
      question,
      mode,
      choices: choices.map((choice) => ({
        label: choice.label,
        detail: choice.detail ?? null,
      })),
    };
  }

  private showSingleCreateNotice(result: AppendCounts, staleMessage: string): void {
    if (result.createdCount > 0) {
      return;
    }

    if (result.staleCount > 0) {
      new Notice(staleMessage);
      return;
    }

    if (result.duplicateCount > 0) {
      new Notice("Skipped creation because that target already has a decision.");
      return;
    }

    if (result.cappedCount > 0) {
      new Notice(`Skipped creation because a note may contain at most ${MAX_DECISIONS_PER_FILE} decisions.`);
    }
  }

  async createDecisionFromSelection(editor: Editor, file: TFile | null): Promise<void> {
    if (!file) {
      new Notice("Open a Markdown file first.");
      return;
    }

    const selectedText = editor.getSelection();
    if (!selectedText.trim()) {
      new Notice("Select prose before creating a decision.");
      return;
    }

    const selectionStart = editor.posToOffset(editor.getCursor("from"));
    const selectionEnd = editor.posToOffset(editor.getCursor("to"));
    const raw = editor.getValue();
    if (!isSelectionEligibleForDecision(raw, selectionStart, selectionEnd)) {
      new Notice("Selections inside managed fences or outside prose cannot become decision anchors.");
      return;
    }

    new CreateDecisionModal(this.app, async (result) => {
      const actor = this.getCurrentActor();
      const createdAt = new Date().toISOString();
      const pendingDecision = buildPendingDecisionFromRange(
        raw,
        selectionStart,
        selectionEnd,
        this.createDecisionDraft(result.question, result.mode, result.choices),
      );
      let writeResult: AppendCounts = { createdCount: 0, duplicateCount: 0, staleCount: 0, cappedCount: 0 };
      const didMutate = await mutateDecisionFile(this.app.vault, file, (block, currentRaw) => {
        const appended = appendPendingDecisions(currentRaw, block.items, [pendingDecision], createdAt, actor);
        writeResult = appended;
        return {
          ...block,
          items: appended.items,
        };
      });

      if (!didMutate) {
        return;
      }

      await this.refreshAllDecisionViews();
      this.showSingleCreateNotice(writeResult, "Skipped creation because the selected text moved or no longer resolves.");
    }).open();
  }

  async createDecisionFromCurrentTarget(editor: Editor, file: TFile): Promise<void> {
    const raw = editor.getValue();
    const cursorOffset = editor.posToOffset(editor.getCursor());
    const target = resolveCurrentDecisionTarget(raw, cursorOffset);
    if (!target) {
      new Notice("Move the cursor to a nonblank prose line, list item, or table data row first.");
      return;
    }

    new CreateDecisionModal(
      this.app,
      async (result) => {
        const actor = this.getCurrentActor();
        const createdAt = new Date().toISOString();
        const pendingDecision = buildPendingDecisionFromTarget(
          raw,
          target,
          this.createDecisionDraft(result.question, result.mode, result.choices),
        );
        let writeResult: AppendCounts = { createdCount: 0, duplicateCount: 0, staleCount: 0, cappedCount: 0 };
        const didMutate = await mutateDecisionFile(this.app.vault, file, (block, currentRaw) => {
          const appended = appendPendingDecisions(currentRaw, block.items, [pendingDecision], createdAt, actor);
          writeResult = appended;
          return {
            ...block,
            items: appended.items,
          };
        });

        if (!didMutate) {
          return;
        }

        await this.refreshAllDecisionViews();
        if (isPhoneLayout()) {
          await this.openDecisionsForFile(file);
        }
        this.showSingleCreateNotice(writeResult, "Skipped creation because that target moved or no longer resolves.");
      },
      {
        initialQuestion: expandDecisionQuestionTemplate("Approve: {item}?", target),
        targetPreview: raw.slice(target.start, target.end).trim(),
      },
    ).open();
  }

  async createDecisionFromCurrentTargetForFile(file: TFile): Promise<void> {
    const view = this.getMarkdownViewForFile(file);
    if (!view?.editor) {
      new Notice("Keep this note open in an editor tab to add a decision from the current target.");
      return;
    }

    await this.createDecisionFromCurrentTarget(view.editor, file);
  }

  async createDecisionsFromListOrTable(editor: Editor, file: TFile): Promise<void> {
    await this.openBatchDecisionModal(file, editor.getValue());
  }

  async createDecisionsFromListOrTableForFile(file: TFile): Promise<void> {
    const view = this.getMarkdownViewForFile(file);
    const raw = view?.editor.getValue() ?? (await this.app.vault.cachedRead(file));
    await this.openBatchDecisionModal(file, raw);
  }

  private async openBatchDecisionModal(file: TFile, raw: string): Promise<void> {
    const block = await readDecisionBlockForFile(this.app.vault, file);
    const items = block?.items ?? [];
    const prepared = prepareBatchTargetsForCreation(raw, items, findBatchDecisionTargets(raw), MAX_DECISIONS_PER_FILE);
    const availableTargets = prepared.eligibleTargets;

    if (availableTargets.length === 0) {
      if (prepared.duplicateCount > 0) {
        new Notice("All detected list and table targets already have decisions at the same ranges.");
        return;
      }

      new Notice("No list items or table rows were found in this note.");
      return;
    }

    if (prepared.remainingCapacity === 0) {
      new Notice(`This note already has the maximum of ${MAX_DECISIONS_PER_FILE} decisions.`);
      return;
    }

    new BatchDecisionModal(
      this.app,
      availableTargets,
      async (result) => {
        const actor = this.getCurrentActor();
        const createdAt = new Date().toISOString();
        const pendingDecisions = result.selectedTargets.map((target) =>
          buildPendingDecisionFromTarget(
            raw,
            target,
            this.createDecisionDraft(
              expandDecisionQuestionTemplate(result.questionTemplate, target).trim(),
              result.mode,
              result.choices,
            ),
          ),
        );

        let writeResult: AppendCounts = { createdCount: 0, duplicateCount: 0, staleCount: 0, cappedCount: 0 };
        const didMutate = await mutateDecisionFile(this.app.vault, file, (currentBlock, currentRaw) => {
          const appended = appendPendingDecisions(currentRaw, currentBlock.items, pendingDecisions, createdAt, actor);
          writeResult = appended;
          return {
            ...currentBlock,
            items: appended.items,
          };
        });

        if (!didMutate) {
          return;
        }

        if (writeResult.createdCount === 0) {
          const emptyReasons: string[] = [];
          if (writeResult.duplicateCount > 0) {
            emptyReasons.push(`${writeResult.duplicateCount} duplicate`);
          }
          if (writeResult.staleCount > 0) {
            emptyReasons.push(`${writeResult.staleCount} stale`);
          }
          if (writeResult.cappedCount > 0) {
            emptyReasons.push(`${writeResult.cappedCount} over cap`);
          }
          new Notice(`No new decisions were added (${emptyReasons.join(", ")}).`);
          return;
        }

        const noticeParts = [`Created ${writeResult.createdCount} decisions.`];
        if (writeResult.duplicateCount > 0) {
          noticeParts.push(`Skipped ${writeResult.duplicateCount} duplicates.`);
        }
        if (writeResult.staleCount > 0) {
          noticeParts.push(`Skipped ${writeResult.staleCount} stale targets.`);
        }
        if (writeResult.cappedCount > 0) {
          noticeParts.push(`Skipped ${writeResult.cappedCount} over the ${MAX_DECISIONS_PER_FILE}-decision cap.`);
        }
        new Notice(noticeParts.join(" "));

        await this.refreshAllDecisionViews();
        if (isPhoneLayout()) {
          await this.openDecisionsForFile(file);
        }
      },
      { remainingCapacity: prepared.remainingCapacity },
    ).open();
  }

  private async updateDecisionItem(file: TFile, itemId: string, updater: (item: DecisionItem) => DecisionItem): Promise<void> {
    const didMutate = await mutateDecisionFile(this.app.vault, file, (block) => ({
      ...block,
      items: block.items.map((item) => (item.id === itemId ? updater(item) : item)),
    }));

    if (didMutate) {
      await this.refreshAllDecisionViews();
    }
  }

  async toggleChoice(file: TFile, itemId: string, choiceId: string): Promise<void> {
    await this.updateDecisionItem(file, itemId, (item) =>
      toggleChoiceSelection(item, choiceId, this.getCurrentActor()),
    );
  }

  async confirmDecision(file: TFile, itemId: string): Promise<void> {
    await this.updateDecisionItem(file, itemId, (item) => confirmTransition(item, this.getCurrentActor()));
  }

  async deferDecision(file: TFile, itemId: string, deferUntil: string): Promise<void> {
    await this.updateDecisionItem(file, itemId, (item) =>
      deferTransition(item, deferUntil, this.getCurrentActor()),
    );
  }

  async reopenDecision(file: TFile, itemId: string): Promise<void> {
    await this.updateDecisionItem(file, itemId, (item) => reopenTransition(item, this.getCurrentActor()));
  }

  async addThreadNote(file: TFile, itemId: string, text: string, actor = this.getCurrentActor()): Promise<void> {
    await this.updateDecisionItem(file, itemId, (item) => addThreadEntry(item, text, "note", actor));
  }

  async deleteDecision(file: TFile, itemId: string): Promise<void> {
    const didMutate = await mutateDecisionFile(this.app.vault, file, (block) => ({
      ...block,
      items: block.items.filter((item) => item.id !== itemId),
    }));

    if (didMutate) {
      await this.refreshAllDecisionViews();
    }
  }

  async revealDecision(file: TFile | null, itemId: string): Promise<void> {
    if (!file) {
      return;
    }

    const raw = await this.app.vault.cachedRead(file);
    const searchable = getAnchorSearchText(raw);
    const block = await readDecisionBlockForFile(this.app.vault, file);
    const item = block?.items.find((candidate) => candidate.id === itemId);
    if (!item) {
      return;
    }

    const range = resolveAnchorRange(searchable, item.anchor);
    if (range.kind !== "resolved" || typeof range.start !== "number" || typeof range.end !== "number") {
      new Notice("This decision anchor is currently orphaned.");
      return;
    }

    const leaf = this.app.workspace.getMostRecentLeaf();
    await leaf?.openFile(file);
    const view = this.getActiveMarkdownView();
    if (!view) {
      return;
    }

    view.editor.setSelection(view.editor.offsetToPos(range.start), view.editor.offsetToPos(range.end));
    view.editor.scrollIntoView({ from: view.editor.offsetToPos(range.start), to: view.editor.offsetToPos(range.end) }, true);
  }

  async jumpToNextUnresolved(): Promise<void> {
    const file = this.getActiveFile();
    if (!file) {
      new Notice("Open a note first.");
      return;
    }

    const block = await readDecisionBlockForFile(this.app.vault, file);
    const next = block ? getNextActionableDecision(block.items) : undefined;
    if (!next) {
      new Notice("No actionable decisions in this note.");
      return;
    }

    await this.revealDecision(file, next.id);
    await this.openDecisionsForFile(file);
  }

  private async refreshDecisionViewsForFile(file: TFile): Promise<void> {
    const matches = this.getDecisionViews().filter((view) => view.getFilePath() === file.path);
    await Promise.all(matches.map((view) => view.refresh()));
  }

  async refreshAllDecisionViews(): Promise<void> {
    await Promise.all(this.getDecisionViews().map((view) => view.refresh()));
  }
}

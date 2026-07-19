import {
  debounce,
  Editor,
  MarkdownView,
  Notice,
  Plugin,
  TFile,
  WorkspaceLeaf,
} from "obsidian";
import { makeAnchorFromSelection, resolveAnchorRange, summarizeOrphaned } from "./anchors";
import { getAnchorSearchText } from "./document";
import { buildDecisionSummary, getNextActionableDecision } from "./decision-utils";
import { decisionBlocksEditorExtension } from "./editor-extension";
import { createStableId } from "./ids";
import { isSelectionEligibleForDecision } from "./selection";
import { DecisionBlocksSidebarView, DECISION_BLOCKS_VIEW } from "./sidebar";
import { createEmptyDecisionBlock } from "./schema";
import { DecisionBlocksSettingTab, DEFAULT_SETTINGS, type DecisionBlocksSettings } from "./settings";
import { mutateDecisionFile, readDecisionBlockForFile } from "./store";
import { addThreadEntry, confirmDecision as confirmTransition, deferDecision as deferTransition, reopenDecision as reopenTransition, toggleChoiceSelection } from "./transitions";
import { DEFAULT_ACTOR, type DecisionItem, type DecisionSummary } from "./types";
import { CreateDecisionModal } from "./modal";
import { registerReadingView } from "./reading-view";

export default class DecisionBlocksPlugin extends Plugin {
  settings: DecisionBlocksSettings = DEFAULT_SETTINGS;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new DecisionBlocksSettingTab(this));
    this.registerView(DECISION_BLOCKS_VIEW, (leaf) => new DecisionBlocksSidebarView(leaf, this));
    this.registerEditorExtension(decisionBlocksEditorExtension);
    registerReadingView(this);

    this.addCommand({
      id: "open-decision-blocks-sidebar",
      name: "Open decision sidebar",
      callback: () => {
        void this.openSidebarForFile(this.getActiveFile());
      },
    });

    this.addCommand({
      id: "add-decision-from-selection",
      name: "Add decision from selection",
      editorCallback: (editor, view) => {
        void this.createDecisionFromSelection(editor, view.file);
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
        const view = this.getSidebarView();
        if (view) {
          view.setFile(file instanceof TFile ? file : null);
        }
      }),
    );

    const refreshActiveSidebar = debounce(async (file: TFile) => {
      const sidebar = this.getSidebarView();
      if (!sidebar) {
        return;
      }

      const trackedPath = sidebar.getFilePath();
      if (trackedPath && trackedPath === file.path) {
        await sidebar.refresh();
      }
    }, 100, true);

    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file instanceof TFile) {
          void refreshActiveSidebar(file);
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
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    return view ?? null;
  }

  private getActiveFile(): TFile | null {
    return this.getActiveMarkdownView()?.file ?? null;
  }

  private async getSidebarLeaf(): Promise<WorkspaceLeaf> {
    const existing = this.app.workspace.getLeavesOfType(DECISION_BLOCKS_VIEW)[0];
    if (existing) {
      return existing;
    }

    const leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf(true);
    await leaf.setViewState({
      active: true,
      type: DECISION_BLOCKS_VIEW,
    });
    return leaf;
  }

  private getSidebarView(): DecisionBlocksSidebarView | null {
    const leaf = this.app.workspace.getLeavesOfType(DECISION_BLOCKS_VIEW)[0];
    return leaf?.view instanceof DecisionBlocksSidebarView ? leaf.view : null;
  }

  async openSidebarForFile(file: TFile | null): Promise<void> {
    const leaf = await this.getSidebarLeaf();
    const view = leaf.view instanceof DecisionBlocksSidebarView ? leaf.view : null;
    if (!view) {
      return;
    }

    view.setFile(file);
    this.app.workspace.revealLeaf(leaf);
  }

  buildSummary(raw: string, items: DecisionItem[]): DecisionSummary {
    return buildDecisionSummary(items, undefined, summarizeOrphaned(getAnchorSearchText(raw), items));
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
    const actor = this.getCurrentActor();
    const createdAt = new Date().toISOString();

    new CreateDecisionModal(this.app, async (result) => {
      await mutateDecisionFile(this.app.vault, file, (block) => {
        const nextBlock = block ?? createEmptyDecisionBlock();
        nextBlock.items.push({
          id: createStableId("dec"),
          anchor: makeAnchorFromSelection(raw, selectionStart, selectionEnd),
          createdAt,
          createdBy: actor,
          question: result.question,
          mode: result.mode,
          choices: result.choices.map((choice) => ({
            id: createStableId("ch"),
            label: choice.label,
            detail: choice.detail ?? null,
          })),
          state: {
            status: "open",
            selectedChoiceIds: [],
            deferUntil: null,
            decidedAt: null,
            decidedBy: null,
            updatedAt: createdAt,
            updatedBy: actor,
            choiceSnapshots: [],
          },
          thread: [],
        });
        return nextBlock;
      });

      await this.refreshSidebar();
    }).open();
  }

  private async updateDecisionItem(file: TFile, itemId: string, updater: (item: DecisionItem) => DecisionItem): Promise<void> {
    const didMutate = await mutateDecisionFile(this.app.vault, file, (block) => ({
      ...block,
      items: block.items.map((item) => (item.id === itemId ? updater(item) : item)),
    }));

    if (didMutate) {
      await this.refreshSidebar();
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
      await this.refreshSidebar();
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
    void this.openSidebarForFile(file);
  }

  async refreshSidebar(): Promise<void> {
    const view = this.getSidebarView();
    if (view) {
      await view.refresh();
    }
  }
}

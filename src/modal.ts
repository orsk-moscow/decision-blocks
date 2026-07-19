import { App, Modal, Notice, Setting } from "obsidian";
import {
  BATCH_TARGETS_PAGE_SIZE,
  buildInitialBatchSelection,
  DEFAULT_BATCH_CHOICES,
  DEFAULT_BATCH_QUESTION_TEMPLATE,
  getVisibleBatchTargets,
  getTargetRangeKey,
  toggleBatchTargetSelection,
} from "./decision-creation";
import type { DecisionTarget } from "./targeting";
import type { DecisionChoice, DecisionMode } from "./types";

export interface CreateDecisionModalResult {
  question: string;
  mode: DecisionMode;
  choices: DecisionChoice[];
}

export interface BatchDecisionModalResult extends CreateDecisionModalResult {
  selectedTargets: DecisionTarget[];
  questionTemplate: string;
}

interface CreateDecisionModalOptions {
  initialQuestion?: string;
  targetPreview?: string;
}

interface BatchDecisionModalOptions {
  remainingCapacity: number;
}

const normalizeDraftChoices = (choices: Array<{ label: string; detail: string }>): DecisionChoice[] =>
  choices
    .map((choice, index) => ({
      id: `draft_${index}`,
      label: choice.label.trim(),
      detail: choice.detail.trim() || null,
    }))
    .filter((choice) => choice.label.length > 0);

export class CreateDecisionModal extends Modal {
  private question: string;
  private mode: DecisionMode = "single";
  private choices: Array<{ label: string; detail: string }> = [
    { label: "Yes", detail: "" },
    { label: "No", detail: "" },
  ];

  constructor(
    app: App,
    private readonly onSubmit: (result: CreateDecisionModalResult) => void,
    private readonly options: CreateDecisionModalOptions = {},
  ) {
    super(app);
    this.question = options.initialQuestion ?? "";
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("decision-blocks-modal");
    contentEl.createEl("h2", { text: "New decision" });

    if (this.options.targetPreview) {
      const preview = contentEl.createDiv({ cls: "decision-blocks-target-preview" });
      preview.createDiv({ cls: "decision-blocks-target-preview-label", text: "Target" });
      preview.createDiv({ cls: "decision-blocks-target-preview-value", text: this.options.targetPreview });
    }

    new Setting(contentEl)
      .setName("Question")
      .addText((text) =>
        text
          .setPlaceholder("What needs to be decided?")
          .setValue(this.question)
          .onChange((value) => {
            this.question = value;
          }),
      );

    new Setting(contentEl)
      .setName("Choice mode")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("single", "Single choice")
          .addOption("multiple", "Multiple choices")
          .setValue(this.mode)
          .onChange((value) => {
            this.mode = value as DecisionMode;
          }),
      );

    const choicesContainer = contentEl.createDiv({ cls: "decision-blocks-choice-editor" });
    const renderChoices = (): void => {
      choicesContainer.empty();
      this.choices.forEach((choice, index) => {
        const row = choicesContainer.createDiv({ cls: "decision-blocks-choice-row" });
        const labelInput = row.createEl("input", {
          attr: { type: "text", placeholder: "Choice label", "aria-label": `Choice ${index + 1} label` },
        });
        labelInput.value = choice.label;
        labelInput.addEventListener("input", () => {
          this.choices[index].label = labelInput.value;
        });

        const detailInput = row.createEl("input", {
          attr: { type: "text", placeholder: "Optional detail", "aria-label": `Choice ${index + 1} detail` },
        });
        detailInput.value = choice.detail;
        detailInput.addEventListener("input", () => {
          this.choices[index].detail = detailInput.value;
        });

        const removeButton = row.createEl("button", { text: "Remove" });
        removeButton.type = "button";
        removeButton.addEventListener("click", () => {
          if (this.choices.length <= 1) {
            new Notice("At least one choice is required.");
            return;
          }

          this.choices.splice(index, 1);
          renderChoices();
        });
      });
    };

    renderChoices();

    const addChoiceButton = contentEl.createEl("button", { text: "Add choice" });
    addChoiceButton.type = "button";
    addChoiceButton.addEventListener("click", () => {
      this.choices.push({ label: "", detail: "" });
      renderChoices();
    });

    const submitButton = contentEl.createEl("button", {
      cls: "mod-cta",
      text: "Create decision",
    });
    submitButton.type = "button";
    submitButton.addEventListener("click", () => {
      const question = this.question.trim();
      const choices = normalizeDraftChoices(this.choices);

      if (!question) {
        new Notice("A decision question is required.");
        return;
      }

      if (choices.length === 0) {
        new Notice("Add at least one labeled choice.");
        return;
      }

      this.onSubmit({
        question,
        mode: this.mode,
        choices,
      });
      this.close();
    });
  }
}

export class BatchDecisionModal extends Modal {
  private questionTemplate = DEFAULT_BATCH_QUESTION_TEMPLATE;
  private mode: DecisionMode = "single";
  private choices = DEFAULT_BATCH_CHOICES.map((choice) => ({ ...choice }));
  private selectedKeys: Set<string>;
  private visibleCount = BATCH_TARGETS_PAGE_SIZE;

  constructor(
    app: App,
    private readonly targets: DecisionTarget[],
    private readonly onSubmit: (result: BatchDecisionModalResult) => void,
    private readonly options: BatchDecisionModalOptions,
  ) {
    super(app);
    this.selectedKeys = buildInitialBatchSelection(targets, options.remainingCapacity);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("decision-blocks-modal", "decision-blocks-batch-modal");
    contentEl.createEl("h2", { text: "Batch decisions" });

    const counts = contentEl.createDiv({ cls: "decision-blocks-batch-counts" });
    const previewCounts = contentEl.createDiv({ cls: "decision-blocks-batch-preview-counts" });

    const updateCounts = (): void => {
      counts.setText(
        `${this.targets.length} detected · ${this.selectedKeys.size} selected · ${this.options.remainingCapacity} remaining capacity`,
      );
      previewCounts.setText(`Showing ${Math.min(this.visibleCount, this.targets.length)} of ${this.targets.length} targets`);
    };

    new Setting(contentEl)
      .setName("Question template")
      .setDesc("Use {item} to inject each target label.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_BATCH_QUESTION_TEMPLATE)
          .setValue(this.questionTemplate)
          .onChange((value) => {
            this.questionTemplate = value;
          }),
      );

    new Setting(contentEl)
      .setName("Choice mode")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("single", "Single choice")
          .addOption("multiple", "Multiple choices")
          .setValue(this.mode)
          .onChange((value) => {
            this.mode = value as DecisionMode;
          }),
      );

    const controls = contentEl.createDiv({ cls: "decision-blocks-batch-controls" });
    const selectAll = controls.createEl("button", { text: "Select all available" });
    selectAll.type = "button";
    selectAll.setAttribute("aria-label", "Select all targets within remaining capacity");
    selectAll.addEventListener("click", () => {
      this.selectedKeys = buildInitialBatchSelection(this.targets, this.options.remainingCapacity);
      renderTargets();
      updateCounts();
    });

    const clearAll = controls.createEl("button", { text: "Clear" });
    clearAll.type = "button";
    clearAll.setAttribute("aria-label", "Clear selected targets");
    clearAll.addEventListener("click", () => {
      this.selectedKeys = new Set();
      renderTargets();
      updateCounts();
    });

    const targetsContainer = contentEl.createDiv({ cls: "decision-blocks-batch-targets" });
    const paginationContainer = contentEl.createDiv({ cls: "decision-blocks-batch-pagination" });
    const renderTargets = (): void => {
      targetsContainer.empty();
      paginationContainer.empty();

      for (const target of getVisibleBatchTargets(this.targets, this.visibleCount)) {
        const key = getTargetRangeKey(target);
        const row = targetsContainer.createEl("label", { cls: "decision-blocks-batch-target-row" });
        const checkbox = row.createEl("input", {
          attr: { type: "checkbox", "aria-label": `Select target ${target.label}` },
        });
        checkbox.checked = this.selectedKeys.has(key);
        checkbox.addEventListener("change", () => {
          const result = toggleBatchTargetSelection(this.selectedKeys, target, this.options.remainingCapacity);
          if (result.blocked) {
            checkbox.checked = false;
            new Notice(`Only ${this.options.remainingCapacity} more decisions can be added to this note.`);
            return;
          }

          this.selectedKeys = result.selectedKeys;
          checkbox.checked = this.selectedKeys.has(key);
          updateCounts();
        });

        const textWrap = row.createDiv({ cls: "decision-blocks-batch-target-text" });
        textWrap.createDiv({ cls: "decision-blocks-batch-target-kind", text: target.kind });
        textWrap.createDiv({ cls: "decision-blocks-batch-target-label", text: target.label });
      }

      if (this.visibleCount < this.targets.length) {
        const loadMore = paginationContainer.createEl("button", {
          cls: "decision-blocks-batch-load-more",
          text: `Load ${Math.min(BATCH_TARGETS_PAGE_SIZE, this.targets.length - this.visibleCount)} more targets`,
        });
        loadMore.type = "button";
        loadMore.setAttribute("aria-label", "Load more batch targets");
        loadMore.addEventListener("click", () => {
          this.visibleCount = Math.min(this.targets.length, this.visibleCount + BATCH_TARGETS_PAGE_SIZE);
          renderTargets();
          updateCounts();
        });
      }
    };

    const choicesContainer = contentEl.createDiv({ cls: "decision-blocks-choice-editor" });
    const renderChoices = (): void => {
      choicesContainer.empty();
      this.choices.forEach((choice, index) => {
        const row = choicesContainer.createDiv({ cls: "decision-blocks-choice-row" });
        const labelInput = row.createEl("input", {
          attr: { type: "text", placeholder: "Choice label", "aria-label": `Batch choice ${index + 1} label` },
        });
        labelInput.value = choice.label;
        labelInput.addEventListener("input", () => {
          this.choices[index].label = labelInput.value;
        });

        const detailInput = row.createEl("input", {
          attr: { type: "text", placeholder: "Optional detail", "aria-label": `Batch choice ${index + 1} detail` },
        });
        detailInput.value = choice.detail;
        detailInput.addEventListener("input", () => {
          this.choices[index].detail = detailInput.value;
        });
      });
    };

    renderTargets();
    renderChoices();
    updateCounts();

    const submitButton = contentEl.createEl("button", {
      cls: "mod-cta",
      text: "Create decisions",
    });
    submitButton.type = "button";
    submitButton.addEventListener("click", () => {
      const questionTemplate = this.questionTemplate.trim();
      const choices = normalizeDraftChoices(this.choices);
      const selectedTargets = this.targets.filter((target) => this.selectedKeys.has(getTargetRangeKey(target)));

      if (!questionTemplate) {
        new Notice("A shared question template is required.");
        return;
      }

      if (choices.length === 0) {
        new Notice("Add at least one labeled choice.");
        return;
      }

      if (selectedTargets.length === 0) {
        new Notice("Select at least one target.");
        return;
      }

      this.onSubmit({
        selectedTargets,
        questionTemplate,
        question: questionTemplate,
        mode: this.mode,
        choices,
      });
      this.close();
    });
  }
}

export class DateInputModal extends Modal {
  private value: string;

  constructor(
    app: App,
    title: string,
    initialValue: string,
    private readonly onSubmit: (value: string) => void,
  ) {
    super(app);
    this.title = title;
    this.value = initialValue;
  }

  private readonly title: string;

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.title });

    const input = contentEl.createEl("input", {
      attr: { type: "date", "aria-label": "Defer until date" },
    });
    input.value = this.value;
    input.addEventListener("input", () => {
      this.value = input.value;
    });

    const submit = contentEl.createEl("button", { cls: "mod-cta", text: "Save" });
    submit.type = "button";
    submit.addEventListener("click", () => {
      if (!this.value) {
        new Notice("Choose a date first.");
        return;
      }
      this.onSubmit(this.value);
      this.close();
    });
  }
}

export class TextEntryModal extends Modal {
  private value = "";

  constructor(app: App, private readonly title: string, private readonly onSubmit: (value: string) => void) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.title });
    const textarea = contentEl.createEl("textarea", { attr: { "aria-label": this.title } });
    textarea.addEventListener("input", () => {
      this.value = textarea.value;
    });
    const submit = contentEl.createEl("button", { cls: "mod-cta", text: "Save" });
    submit.type = "button";
    submit.addEventListener("click", () => {
      if (!this.value.trim()) {
        new Notice("Enter a note first.");
        return;
      }
      this.onSubmit(this.value.trim());
      this.close();
    });
  }
}

export class ConfirmActionModal extends Modal {
  constructor(app: App, private readonly title: string, private readonly description: string, private readonly onSubmit: () => void) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: this.title });
    contentEl.createEl("p", { text: this.description });
    const actions = contentEl.createDiv({ cls: "decision-blocks-actions" });
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.type = "button";
    cancel.addEventListener("click", () => this.close());
    const confirm = actions.createEl("button", { cls: "mod-warning", text: "Confirm" });
    confirm.type = "button";
    confirm.addEventListener("click", () => {
      this.onSubmit();
      this.close();
    });
  }
}

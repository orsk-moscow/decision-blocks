import { App, Modal, Notice, Setting } from "obsidian";
import type { DecisionChoice, DecisionMode } from "./types";

export interface CreateDecisionModalResult {
  question: string;
  mode: DecisionMode;
  choices: DecisionChoice[];
}

export class CreateDecisionModal extends Modal {
  private question = "";
  private mode: DecisionMode = "single";
  private choices: Array<{ label: string; detail: string }> = [
    { label: "Yes", detail: "" },
    { label: "No", detail: "" },
  ];

  constructor(app: App, private readonly onSubmit: (result: CreateDecisionModalResult) => void) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("decision-blocks-modal");
    contentEl.createEl("h2", { text: "New decision" });

    new Setting(contentEl)
      .setName("Question")
      .addText((text) =>
        text.setPlaceholder("What needs to be decided?").onChange((value) => {
          this.question = value.trim();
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
      const choices = this.choices
        .map((choice, index) => ({
          id: `draft_${index}`,
          label: choice.label.trim(),
          detail: choice.detail.trim() || null,
        }))
        .filter((choice) => choice.label.length > 0);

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

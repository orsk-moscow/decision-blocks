import { RangeSetBuilder } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate, WidgetType } from "@codemirror/view";
import { buildDecorationPlan } from "./decorations";

class DecisionFenceWidget extends WidgetType {
  constructor(private readonly label: string) {
    super();
  }

  toDOM(): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "decision-blocks-live-preview-widget";
    wrapper.textContent = this.label;
    return wrapper;
  }
}

const buildDecorations = (view: EditorView): DecorationSet => {
  const builder = new RangeSetBuilder<Decoration>();
  const raw = view.state.doc.toString();
  const plan = buildDecorationPlan(raw);

  for (const entry of plan) {
    if (entry.kind === "highlight") {
      builder.add(entry.from, entry.to, Decoration.mark({ class: "decision-blocks-highlight" }));
      continue;
    }

    builder.add(
      entry.from,
      entry.to,
      Decoration.replace({
        widget: new DecisionFenceWidget(entry.label ?? "Decision blocks"),
        block: true,
      }),
    );
  }

  return builder.finish();
};

export const decisionBlocksEditorExtension = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  {
    decorations: (instance) => instance.decorations,
  },
);

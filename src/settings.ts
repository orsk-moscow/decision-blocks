import { PluginSettingTab, Setting } from "obsidian";
import type DecisionBlocksPlugin from "./main";
import { DEFAULT_ACTOR } from "./types";

export interface DecisionBlocksSettings {
  actorName: string;
}

export const DEFAULT_SETTINGS: DecisionBlocksSettings = {
  actorName: DEFAULT_ACTOR,
};

export class DecisionBlocksSettingTab extends PluginSettingTab {
  constructor(private readonly plugin: DecisionBlocksPlugin) {
    super(plugin.app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h3", { text: "Decision Blocks" });

    new Setting(containerEl)
      .setName("Default actor")
      .setDesc("Used for created/updated/decided/system thread entries.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_ACTOR)
          .setValue(this.plugin.settings.actorName)
          .onChange(async (value) => {
            this.plugin.settings.actorName = value.trim() || DEFAULT_ACTOR;
            await this.plugin.saveSettings();
          }),
      );
  }
}

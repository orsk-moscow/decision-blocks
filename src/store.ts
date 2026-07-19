import { Notice, TFile, Vault } from "obsidian";
import type { DecisionBlockData } from "./types";
import { mutateDecisionDocument, parseDecisionDocument } from "./document";

export const readDecisionBlockForFile = async (vault: Vault, file: TFile): Promise<DecisionBlockData | null> => {
  const raw = await vault.cachedRead(file);
  const parsed = parseDecisionDocument(raw);
  return parsed.error ? null : parsed.block;
};

export const mutateDecisionFile = async (
  vault: Vault,
  file: TFile,
  updater: (block: DecisionBlockData, raw: string) => DecisionBlockData,
): Promise<boolean> => {
  const apply = (raw: string): string => {
    const result = mutateDecisionDocument(raw, (block) => updater(block, raw));
    if (!result.ok) {
      throw new Error(result.error ?? "Decision write refused");
    }

    return result.value;
  };

  try {
    await vault.process(file, apply);
    return true;
  } catch (error) {
    new Notice(error instanceof Error ? error.message : String(error));
    return false;
  }
};

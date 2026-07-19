const randomPart = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  }

  return Math.random().toString(36).slice(2, 12);
};

export const createStableId = (prefix: "dec" | "ch" | "msg"): string =>
  `${prefix}_${Date.now().toString(36)}_${randomPart()}`;

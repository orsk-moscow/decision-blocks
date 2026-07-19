import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const obsidianStub = fileURLToPath(new URL("./tests/mocks/obsidian.ts", import.meta.url));

export default defineConfig({
  test: {
    alias: {
      obsidian: obsidianStub,
    },
    environment: "jsdom",
    include: ["tests/**/*.test.ts"],
  },
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("mobile accessibility CSS", () => {
  it("keeps interactive controls at or above 44px and removes the old 36px override", () => {
    const css = readFileSync(resolve(process.cwd(), "styles.css"), "utf8");
    expect(css).toContain("min-height: 44px;");
    expect(css).not.toContain("min-height: 36px;");
  });
});

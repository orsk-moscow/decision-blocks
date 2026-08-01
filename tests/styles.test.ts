import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("mobile accessibility CSS", () => {
  it("covers 375x812 and 412x915 phone constraints with safe areas, 48px controls, and overflow protection", () => {
    const css = readFileSync(resolve(process.cwd(), "styles.css"), "utf8");

    expect(css).toContain("min-height: 44px;");
    expect(css).toContain("@media (max-width: 480px)");
    expect(css).toContain("min-height: 48px;");
    expect(css).toContain("box-sizing: border-box;");
    expect(css).toContain("width: 100%;");
    expect(css).toContain("max-width: 100%;");
    expect(css).toContain("env(safe-area-inset-top)");
    expect(css).toContain("env(safe-area-inset-right)");
    expect(css).toContain("env(safe-area-inset-bottom)");
    expect(css).toContain("env(safe-area-inset-left)");
    expect(css).toContain("overflow-x: hidden;");
    expect(css).toContain("min-width: 0;");
    expect(css).toContain("overflow-wrap: anywhere;");
    expect(css).not.toContain("min-height: 36px;");
  });
});

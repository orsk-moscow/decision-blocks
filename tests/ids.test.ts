import { describe, expect, it } from "vitest";
import { createStableId } from "../src/ids";

describe("stable ids", () => {
  it("creates prefixed ids that are unlikely to collide", () => {
    const first = createStableId("dec");
    const second = createStableId("dec");
    expect(first).toMatch(/^dec_/);
    expect(second).toMatch(/^dec_/);
    expect(first).not.toBe(second);
  });
});

import { describe, expect, it } from "vitest";
import { makeAnchorFromSelection, resolveAnchorRange } from "../src/anchors";

describe("anchor resolution", () => {
  it("builds anchors with exact, prefix, suffix, and pos", () => {
    const text = "Alpha beta gamma delta";
    const start = text.indexOf("beta");
    const end = start + "beta".length;
    const anchor = makeAnchorFromSelection(text, start, end);

    expect(anchor.exact).toBe("beta");
    expect(anchor.pos).toBe(start);
    expect(anchor.prefix).toContain("Alpha");
    expect(anchor.suffix).toContain("gamma");
  });

  it("uses prefix and suffix to disambiguate repeated exact text", () => {
    const text = "pick this now and pick this later";
    const second = text.lastIndexOf("pick this");
    const resolved = resolveAnchorRange(text, {
      exact: "pick this",
      prefix: " and ",
      suffix: " later",
      pos: second,
    });

    expect(resolved.kind).toBe("resolved");
    expect(resolved.start).toBe(second);
  });

  it("falls back to nearest pos when repeated exact text stays ambiguous", () => {
    const text = "same words same words same words";
    const target = text.lastIndexOf("same words");
    const resolved = resolveAnchorRange(text, {
      exact: "same words",
      pos: target,
    });

    expect(resolved.kind).toBe("resolved");
    expect(resolved.start).toBe(target);
    expect(resolved.ambiguous).toBe(true);
  });

  it("marks missing anchors as orphaned", () => {
    const resolved = resolveAnchorRange("hello world", {
      exact: "missing",
    });
    expect(resolved.kind).toBe("orphan");
  });
});

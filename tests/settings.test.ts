import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../src/settings";

describe("settings contract", () => {
  it("stores only local actor preference and no semantic decision state", () => {
    expect(DEFAULT_SETTINGS).toEqual({ actorName: "human" });
    expect(Object.keys(DEFAULT_SETTINGS)).toEqual(["actorName"]);
  });
});

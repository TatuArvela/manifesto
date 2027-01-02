import { describe, expect, it } from "vitest";
import {
  backdropMotion,
  DIALOG_EXIT_MS,
  dialogMotion,
  sheetMotion,
} from "./dialogMotion.ts";

describe("dialog motion", () => {
  const duration = `duration-${DIALOG_EXIT_MS}`;

  it("plays the exit for as long as the code waits", () => {
    for (const closing of [true, false]) {
      expect(dialogMotion(closing).split(" ")).toContain(duration);
      expect(backdropMotion(closing).split(" ")).toContain(duration);
      expect(sheetMotion(closing).split(" ")).toContain(duration);
      expect(sheetMotion(closing, false).split(" ")).toContain(duration);
    }
  });

  it("fades out on close", () => {
    expect(dialogMotion(true)).toContain("opacity-0");
    expect(sheetMotion(true)).toContain("opacity-0");
    expect(backdropMotion(true)).toContain("opacity-0");
  });

  it("leaves out the entry of a sheet that grows out of a card", () => {
    expect(sheetMotion(false, false)).not.toContain("animate-");
    expect(sheetMotion(false)).toContain("animate-");
  });
});

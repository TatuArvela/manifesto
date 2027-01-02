import { describe, expect, it } from "vitest";
import { type PageScroll, scrollAfterKeyboard } from "./keyboardClose.ts";

const settled: PageScroll = {
  scrollY: 200,
  scrollHeight: 1500,
  innerHeight: 700,
  viewportHeight: 700,
  offsetTop: 0,
  scale: 1,
};

describe("scrollAfterKeyboard", () => {
  it("does nothing for a page inside its end", () => {
    expect(scrollAfterKeyboard(settled)).toBeNull();
  });

  it("brings a page left past its end back to its end", () => {
    expect(scrollAfterKeyboard({ ...settled, scrollY: 900 })).toBe(800);
  });

  it("scrolls in place when the viewport stayed moved down", () => {
    expect(scrollAfterKeyboard({ ...settled, offsetTop: 36 })).toBe(200);
  });

  it("leaves the pan alone while the keyboard is up", () => {
    expect(
      scrollAfterKeyboard({
        ...settled,
        scrollY: 900,
        viewportHeight: 380,
        offsetTop: 120,
      }),
    ).toBeNull();
  });

  it("tolerates the toolbars of a Safari tab", () => {
    expect(
      scrollAfterKeyboard({ ...settled, scrollY: 900, viewportHeight: 650 }),
    ).toBe(800);
  });

  it("leaves a zoomed page alone", () => {
    expect(
      scrollAfterKeyboard({ ...settled, offsetTop: 50, scale: 1.5 }),
    ).toBeNull();
  });

  it("never scrolls a page shorter than the window below 0", () => {
    expect(
      scrollAfterKeyboard({ ...settled, scrollHeight: 500, scrollY: 40 }),
    ).toBe(0);
  });
});

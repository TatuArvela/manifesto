import { NoteColor } from "@manifesto/shared";
import { createRef, render } from "preact";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "#/styles.css";
import { ComposerPad, LIFT_MS } from "./ComposerPad.tsx";

let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  render(null, host);
  host.remove();
});

describe("ComposerPad", () => {
  it("plays the lift of the top sheet for as long as the composer waits", () => {
    const topSheetRef = createRef<HTMLDivElement>();
    render(
      <ComposerPad
        isList={false}
        width={undefined}
        stackColor={NoteColor.Default}
        topColor={NoteColor.Default}
        topClass="note-stack-top note-lift-off"
        topLine=""
        nextLine=""
        topSheetRef={topSheetRef}
        onOpen={() => {}}
      />,
      host,
    );
    const sheet = topSheetRef.current;
    expect(sheet).not.toBeNull();
    if (!sheet) return;
    const style = getComputedStyle(sheet);
    expect(style.animationName).toBe("note-lift-off");
    expect(style.animationDuration).toBe(`${LIFT_MS / 1000}s`);
  });
});

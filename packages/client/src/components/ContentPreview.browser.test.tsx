import { type Note, NoteColor, NoteFont } from "@manifesto/shared";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "#/styles.css";
import { ContentPreview } from "./ContentPreview.tsx";

/**
 * What a card really shows. The parts below it (the checklist parser, the
 * segmenter, the renderer) have their own tests. These tests are about the four
 * ways in which the preview did not agree with the note that it drew.
 */

let host: HTMLDivElement;

const FENCE = "```";

function noteWith(content: string): Note {
  return {
    id: "01JQZK8V00000000000PREVIEW",
    title: "",
    content,
    color: NoteColor.Default,
    font: NoteFont.Default,
    pinned: false,
    archived: false,
    trashed: false,
    trashedAt: null,
    position: 0,
    tags: [],
    images: [],
    linkPreviews: [],
    reminder: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function show(content: string, onToggle: (line: number) => void = () => {}) {
  render(
    <ContentPreview
      note={noteWith(content)}
      onCheckboxToggle={onToggle}
      hasTitle={false}
    />,
    host,
  );
}

const boxes = () => [...host.querySelectorAll('input[type="checkbox"]')];

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  render(null, host);
  host.remove();
});

describe("ContentPreview", () => {
  it("renders markdown in a checklist label", () => {
    // Labels were printed as plain text, so `**milk**` showed its asterisks
    // while the same words one line below rendered bold.
    show("- [ ] Buy **milk**");

    expect(host.querySelector("strong")?.textContent).toBe("milk");
    expect(host.textContent).not.toContain("**");
  });

  it("indents a nested item by a box and its gap, as the editor does", () => {
    // By the count of spaces, a level was 15px on a card and 22px in the
    // editor, and a list that `1. ` wrote with four spaces went twice as far.
    show("- [ ] a\n  - [ ] b\n      - [ ] c");
    const left = boxes().map((box) => box.getBoundingClientRect().left);
    const level = 16 + 0.4 * 14;
    expect((left[1] ?? 0) - (left[0] ?? 0)).toBeCloseTo(level, 0);
    expect((left[2] ?? 0) - (left[1] ?? 0)).toBeCloseTo(level, 0);
  });

  it("does not draw the empty header row of a table without a header", () => {
    show("|  |  |\n| - | - |\n| a | b |");
    const head = host.querySelector("thead");
    expect(head).not.toBeNull();
    expect(head && getComputedStyle(head).display).toBe("none");

    render(null, host);
    show("| x | y |\n| - | - |\n| a | b |");
    const shown = host.querySelector("thead");
    expect(shown && getComputedStyle(shown).display).not.toBe("none");
  });

  it("draws a date on a checklist item as a chip, overdue while open", () => {
    show("- [ ] Call the plumber @2000-01-01\n- [x] Paid @2000-01-01");

    const chips = [...host.querySelectorAll(".item-date")];
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "@2000-01-01",
      "@2000-01-01",
    ]);
    expect(
      chips.map((chip) => chip.classList.contains("item-date-overdue")),
    ).toEqual([true, false]);
  });

  it("draws no image when told not to, in text and in a checklist label", () => {
    const content =
      "![a](https://x.example/a.png)\n- [ ] ![b](https://x.example/b.png) item";
    render(
      <ContentPreview
        note={noteWith(content)}
        onCheckboxToggle={() => {}}
        hasTitle={false}
        noImages
      />,
      host,
    );
    expect(host.querySelectorAll("img")).toHaveLength(0);
    expect(host.textContent).toContain("item");

    show(content);
    expect(host.querySelectorAll("img")).toHaveLength(2);
  });

  it("keeps a checkbox for an item with no label", () => {
    // Pressing Enter in the editor makes one of these. It used to stop being
    // a checklist line the moment it was created: the box disappeared and the
    // literal `- [ ]` was left as text, with nothing to click to bring it
    // back.
    show("- [ ] Something\n- [ ]");

    expect(boxes()).toHaveLength(2);
    expect(host.textContent).not.toContain("[ ]");
  });

  it("toggles the line the box belongs to, empty label included", () => {
    const onToggle = vi.fn();
    show("- [ ] Something\n- [ ]", onToggle);

    (boxes()[1] as HTMLInputElement).click();

    expect(onToggle).toHaveBeenCalledWith(1);
  });

  it("leaves checklist syntax inside a code block as code", () => {
    // A note documenting our own syntax had the block cut in half, with the
    // middle drawn as live checkboxes.
    show(["Syntax:", FENCE, "- [ ] todo", "- [x] done", FENCE].join("\n"));

    expect(boxes()).toHaveLength(0);
    expect(host.querySelector("pre")?.textContent).toContain("- [ ] todo");
  });

  it("still draws boxes for checklists outside the block", () => {
    show(["- [ ] real", FENCE, "- [ ] fake", FENCE].join("\n"));

    expect(boxes()).toHaveLength(1);
    expect(host.querySelector("pre")?.textContent).toContain("- [ ] fake");
  });

  it("keeps the toolbar's own tags", () => {
    // `<u>`, `<sub>` and `<sup>` sat in the sanitizer's allowlist while
    // remark-rehype dropped them before it was ever asked.
    show("plain <u>underlined</u> text");

    expect(host.querySelector("u")?.textContent).toBe("underlined");
  });

  it("checks the box for a completed item and strikes its label", () => {
    show("- [x] Done **already**");

    expect((boxes()[0] as HTMLInputElement).checked).toBe(true);
    expect(host.querySelector(".line-through")?.textContent).toBe(
      "Done already",
    );
  });
});

import { type Note, NoteColor, NoteFont } from "@manifesto/shared";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "#/styles.css";
import { t } from "#/i18n/index.ts";
import { notes } from "#/state/notesStore.ts";
import { defined } from "#/test/defined.ts";
import { NoteCard } from "./card/NoteCard.tsx";

const note: Note = {
  id: "01JQZK8V0000000000000PPVR",
  title: "Shopping",
  content: "Milk, eggs, coffee",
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

let host: HTMLDivElement;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("manifesto:notes", JSON.stringify([note]));
  notes.value = [note];
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  render(null, host);
  host.remove();
  notes.value = [];
  localStorage.clear();
});

describe("a popover of a card", () => {
  // `button.click()` presses a button also when something covers it. Thus, the
  // test asks the page what a mouse would press there.
  it.each([
    "noteCard.changeColor",
    "editor.changeFont",
    "noteMenu.moreOptions",
  ] as const)("is above its own backdrop (%s)", async (label) => {
    render(<NoteCard note={note} />, host);
    defined(
      host.querySelector<HTMLElement>(`button[aria-label="${t(label)}"]`) ??
        undefined,
    ).click();

    await vi.waitFor(() => {
      const button = defined(
        document.querySelector('.card-popover[data-placed="true"] button') ??
          undefined,
      );
      const box = button.getBoundingClientRect();
      const top = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      expect(button.contains(top)).toBe(true);
    });
  });
});

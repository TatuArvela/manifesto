import type { LinkPreview } from "@manifesto/shared";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "#/i18n/index.ts";
import { clearDraft, flushDraft, loadDraft } from "#/state/composerDraft.ts";
import { incomingShare } from "#/state/incomingShare.ts";
import { notes } from "#/state/notesStore.ts";
import { noteQuips } from "#/state/prefs.ts";
import { activeView, newNoteRequested } from "#/state/ui.ts";
import { LocalStorageAdapter } from "#/storage/index.ts";
import { NoteInput } from "./NoteInput.tsx";

// The composer keeps its draft on the device, which stays after a test. A draft
// that a test left would open in the next test.
beforeEach(() => clearDraft());
afterEach(() => clearDraft());

/**
 * `noteQuips` was saved and never read. The setting saved and stayed after a
 * reload, but changed nothing, because the stack of the composer always took
 * lines from the rotation. `cta.plain` was in both catalogues with no caller.
 */

let host: HTMLDivElement;

/**
 * How long the composer can take to open. The first open in a file gets the
 * chunk of the editor. On a CI runner, that took from 0.8 s to more than the 1
 * s that `waitFor` permits by default.
 */
const OPENING = { timeout: 3000 };

/**
 * The two sheets of the stack: the top sheet, and the sheet that shows behind
 * it.
 */
function stackLines(): string[] {
  return [...host.querySelectorAll(".note-stack > div > div > div")].map(
    (el) => el.textContent?.trim() ?? "",
  );
}

describe("NoteInput quips", () => {
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    activeView.value = "active";
    noteQuips.value = true;
  });

  afterEach(() => {
    render(null, host);
    host.remove();
    noteQuips.value = true;
  });

  it("draws the stack from the quip rotation while the preference is on", () => {
    render(<NoteInput />, host);
    const lines = stackLines();
    expect(lines.length).toBeGreaterThan(0);
    expect(lines).not.toContain(t("cta.plain"));
  });

  it("shows the plain line on both sheets with the preference off", () => {
    noteQuips.value = false;
    render(<NoteInput />, host);
    const lines = stackLines();
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toBe(t("cta.plain"));
  });

  it("switches the stack already on screen when the preference changes", () => {
    render(<NoteInput />, host);
    expect(stackLines()).not.toContain(t("cta.plain"));

    noteQuips.value = false;
    render(<NoteInput />, host);
    for (const line of stackLines()) expect(line).toBe(t("cta.plain"));
  });
});

describe("NoteInput with an empty draft", () => {
  beforeEach(() => {
    localStorage.clear();
    notes.value = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    activeView.value = "active";
    render(<NoteInput />, host);
  });

  afterEach(() => {
    render(null, host);
    host.remove();
    localStorage.clear();
    notes.value = [];
  });

  async function openEmptyDraft(): Promise<HTMLElement> {
    (host.querySelector(".note-stack") as HTMLElement).click();
    return await vi.waitFor(() => {
      const done = document.querySelector<HTMLElement>(
        `[role="dialog"] button[aria-label="${t("editor.done")}"]`,
      );
      expect(done).toBeTruthy();
      return done as HTMLElement;
    }, OPENING);
  }

  it("adds an empty note when Done is pressed", async () => {
    // Done is an explicit request for a note. Before, the code discarded an
    // empty note as silently as a pad opened accidentally.
    const done = await openEmptyDraft();
    done.click();
    await vi.waitFor(() => expect(notes.value).toHaveLength(1));
    expect(notes.value[0]).toMatchObject({ title: "", content: "" });
  });

  it("adds one note when Done is pressed again while the sheet fades out", async () => {
    const done = await openEmptyDraft();
    done.click();
    // Preact renders in a microtask. A frame lets the first close show.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    done.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    // A second note would arrive after the first, as the queue sends it.
    await vi.waitFor(() => expect(notes.value).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(notes.value).toHaveLength(1);
  });

  it("still discards an empty draft closed with Escape", async () => {
    await openEmptyDraft();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"]')).toBeNull(),
    );
    expect(notes.value).toHaveLength(0);
  });
});

describe("NoteInput keeps its draft", () => {
  beforeEach(async () => {
    localStorage.clear();
    notes.value = [];
    await clearDraft();
    host = document.createElement("div");
    document.body.appendChild(host);
    activeView.value = "active";
    render(<NoteInput />, host);
  });

  afterEach(async () => {
    render(null, host);
    host.remove();
    localStorage.clear();
    notes.value = [];
    await clearDraft();
  });

  async function open(): Promise<HTMLInputElement> {
    (host.querySelector(".note-stack") as HTMLElement).click();
    return await vi.waitFor(() => {
      const title = document.querySelector<HTMLInputElement>(
        `[role="dialog"] input[aria-label="${t("editor.titlePlaceholder")}"]`,
      );
      expect(title).toBeTruthy();
      return title as HTMLInputElement;
    }, OPENING);
  }

  function type(field: HTMLInputElement, text: string) {
    field.value = text;
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
  }

  it("brings a draft back after the page went away mid-note", async () => {
    type(await open(), "Half a thought");
    await vi.waitFor(async () => {
      await flushDraft();
      expect((await loadDraft())?.title).toBe("Half a thought");
    });

    // As a reload would: the composer is gone without a close.
    render(null, host);
    render(<NoteInput />, host);
    await open();
    await vi.waitFor(() => {
      const shown = document.querySelector<HTMLInputElement>(
        `[role="dialog"] input[aria-label="${t("editor.titlePlaceholder")}"]`,
      );
      expect(shown?.value).toBe("Half a thought");
    });
  });

  it("saves the note one time when Escape is pressed again during the fade", async () => {
    type(await open(), "Only once");
    // The composer has the text when its draft has it.
    await vi.waitFor(async () => {
      await flushDraft();
      expect((await loadDraft())?.title).toBe("Only once");
    });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", repeat: true }),
    );
    // The note arrives in `notes` after the queue sends it, later than the
    // close. A second note would arrive in the same way.
    await vi.waitFor(() => expect(notes.value).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(notes.value).toHaveLength(1);
  });

  it("forgets the draft once the note is saved", async () => {
    type(await open(), "Saved properly");
    await vi.waitFor(async () => {
      await flushDraft();
      expect(await loadDraft()).not.toBeNull();
    });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await vi.waitFor(() => expect(notes.value).toHaveLength(1));
    expect(await loadDraft()).toBeNull();
  });
});

describe("NoteInput focus on a phone", () => {
  // Chromium has no soft keyboard. Thus, these follow focus. iOS keeps the
  // keyboard up only while focus goes from one text field to a different text
  // field, and opens it for each text field that gets focus inside a gesture.
  beforeEach(() => {
    localStorage.clear();
    notes.value = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    activeView.value = "active";
    render(<NoteInput />, host);
  });

  afterEach(() => {
    render(null, host);
    host.remove();
    localStorage.clear();
    notes.value = [];
  });

  const editorHasFocus = () =>
    expect(document.activeElement?.closest(".ProseMirror")).toBeTruthy();

  it("puts the new-note button outside the board that scrolls", () => {
    // Inside the scroller, a tap on it during a scroll on iOS went to the card
    // under it, and a held card was drawn over it.
    const fab = document.querySelector<HTMLElement>(
      `button[aria-label="${t("nav.newNote")}"]`,
    );
    expect(fab?.parentElement).toBe(document.body);
    expect(host.contains(fab)).toBe(false);
  });

  it("hands focus from the tap straight to the editor", async () => {
    // The focus trap moved focus onto the first button of the editor while
    // Milkdown was still in its build. That closed the keyboard before the
    // editor asked for it.
    const focused: Element[] = [];
    const record = (e: FocusEvent) => focused.push(e.target as Element);
    document.addEventListener("focusin", record);
    try {
      document
        .querySelector<HTMLElement>(`button[aria-label="${t("nav.newNote")}"]`)
        ?.click();
      await vi.waitFor(editorHasFocus);
    } finally {
      document.removeEventListener("focusin", record);
    }
    const outsideEditor = focused.filter((el) => !el.closest(".ProseMirror"));
    expect(outsideEditor.map((el) => el.tagName)).toEqual(["INPUT"]);
  });

  it("does not give focus back to the keyboard primer on close", async () => {
    // It did, and that opened the keyboard while the editor went away.
    document
      .querySelector<HTMLElement>(`button[aria-label="${t("nav.newNote")}"]`)
      ?.click();
    await vi.waitFor(editorHasFocus);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await vi.waitFor(() =>
      expect(document.querySelector('[role="dialog"]')).toBeNull(),
    );
    expect(document.activeElement?.tagName).not.toBe("INPUT");
  });
});

describe("NoteInput link previews", () => {
  beforeEach(() => {
    localStorage.clear();
    notes.value = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    activeView.value = "active";
    render(<NoteInput />, host);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    render(null, host);
    host.remove();
    localStorage.clear();
    notes.value = [];
  });

  async function openDraft() {
    (host.querySelector(".note-stack") as HTMLElement).click();
    return await vi.waitFor(() => {
      const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
      const body = dialog?.querySelector<HTMLElement>(".ProseMirror");
      const title = dialog?.querySelector<HTMLInputElement>(
        `input[placeholder="${t("editor.titlePlaceholder")}"]`,
      );
      expect(body).toBeTruthy();
      expect(title).toBeTruthy();
      return {
        dialog: dialog as HTMLElement,
        body: body as HTMLElement,
        title: title as HTMLInputElement,
      };
    });
  }

  function paste(target: HTMLElement, text: string) {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    target.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: data,
      }),
    );
  }

  const cardDomains = (dialog: HTMLElement) =>
    [
      ...dialog.querySelectorAll(
        `button[aria-label="${t("linkPreview.remove")}"]`,
      ),
    ].map(
      (button) =>
        button.parentElement?.querySelector(".truncate + .truncate")
          ?.textContent,
    );

  it("adds a card for every link pasted into the body, and none for the title", async () => {
    const { dialog, body, title } = await openDraft();

    paste(title, "https://title.test");
    paste(body, "see https://a.test and https://b.test");

    await vi.waitFor(() =>
      expect(cardDomains(dialog)).toEqual(["a.test", "b.test"]),
    );
  });

  it("fills in the saved note when its preview arrives after closing", async () => {
    let answer: (preview: LinkPreview) => void = () => {};
    vi.spyOn(LocalStorageAdapter.prototype, "fetchLinkPreview").mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { dialog, body } = await openDraft();
    paste(body, "https://slow.test");
    await vi.waitFor(() => expect(cardDomains(dialog)).toEqual(["slow.test"]));

    (
      dialog.querySelector(
        `button[aria-label="${t("editor.done")}"]`,
      ) as HTMLElement
    ).click();
    await vi.waitFor(() => expect(notes.value).toHaveLength(1));
    expect(notes.value[0]?.linkPreviews[0]?.title).toBe("https://slow.test");

    answer({
      url: "https://slow.test",
      title: "Slow page",
      domain: "slow.test",
    });

    await vi.waitFor(() =>
      expect(notes.value[0]?.linkPreviews[0]?.title).toBe("Slow page"),
    );
  });
});

describe("NoteInput width", () => {
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
  });

  afterEach(() => {
    render(null, host);
    host.remove();
    activeView.value = "active";
  });

  it("measures its column on arriving from a view where it rendered nothing", async () => {
    // `App` keeps the composer mounted in the archive view, where it renders
    // nothing. When it was mounted there and then shown, it kept no width, and
    // stretched across all columns.
    activeView.value = "archived";
    render(<NoteInput />, host);
    expect(host.querySelector(".note-stack")).toBeNull();

    activeView.value = "active";
    await vi.waitFor(() => {
      const wrapper = host.querySelector(".note-stack")?.parentElement;
      expect(wrapper?.style.width).toMatch(/^\d+(\.\d+)?px$/);
    });
  });
});

describe("NoteInput with something shared to the app", () => {
  beforeEach(() => {
    localStorage.clear();
    notes.value = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    activeView.value = "active";
  });

  afterEach(() => {
    incomingShare.value = null;
    render(null, host);
    host.remove();
    localStorage.clear();
    notes.value = [];
  });

  it("opens the editor with the share and saves it as a note", async () => {
    incomingShare.value = {
      title: "Shared page",
      content: "A quote\n\nhttps://example.com/a",
      images: [],
    };
    render(<NoteInput />, host);
    const done = await vi.waitFor(() => {
      const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
      expect(dialog?.querySelector(".ProseMirror")?.textContent).toContain(
        "A quote",
      );
      const title = dialog?.querySelector<HTMLInputElement>(
        `input[placeholder="${t("editor.titlePlaceholder")}"]`,
      );
      expect(title?.value).toBe("Shared page");
      return dialog?.querySelector<HTMLElement>(
        `button[aria-label="${t("editor.done")}"]`,
      ) as HTMLElement;
    });
    expect(incomingShare.value).toBeNull();
    done.click();
    await vi.waitFor(() => expect(notes.value).toHaveLength(1));
    expect(notes.value[0]?.title).toBe("Shared page");
    expect(notes.value[0]?.linkPreviews.map((p) => p.url)).toEqual([
      "https://example.com/a",
    ]);
  });
});

describe("NoteInput asked for a new note", () => {
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    activeView.value = "active";
  });

  afterEach(() => {
    newNoteRequested.value = false;
    render(null, host);
    host.remove();
  });

  it("opens the editor and takes the request", async () => {
    render(<NoteInput />, host);
    newNoteRequested.value = true;
    await vi.waitFor(() =>
      expect(
        document.querySelector('[role="dialog"] .ProseMirror'),
      ).toBeTruthy(),
    );
    expect(newNoteRequested.value).toBe(false);
  });
});

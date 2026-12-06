import { describe, expect, it } from "vitest";
import { RawSync, type RawSyncDocument } from "./rawSync.ts";

/**
 * A document that makes a new identity for each change, as ProseMirror does,
 * and that ends its markdown with a newline, as the serializer does.
 */
class FakeDocument implements RawSyncDocument {
  current = { text: "" };
  replaced: string[] = [];
  constructor(text: string) {
    this.current = { text };
  }
  doc() {
    return this.current;
  }
  markdown() {
    return `${this.current.text}\n`;
  }
  replace(text: string) {
    this.replaced.push(text);
    this.current = { text };
  }
  /** An edit of a collaborator, which arrives through the shared document. */
  remoteEdit(text: string) {
    this.current = { text };
  }
}

function setup(initial: string) {
  const document = new FakeDocument(initial);
  const emitted: string[] = [];
  const shown: string[] = [];
  const frames = new Map<number, () => void>();
  let nextFrame = 1;
  const sync = new RawSync({
    initial,
    emit: (value) => emitted.push(value),
    show: (text) => shown.push(text),
    frame: (run) => {
      frames.set(nextFrame, run);
      return nextFrame++;
    },
    cancelFrame: (id) => frames.delete(id),
  });
  const runFrames = () => {
    const due = [...frames.values()];
    frames.clear();
    for (const run of due) run();
  };
  return { document, sync, emitted, shown, runFrames, frames };
}

describe("RawSync", () => {
  it("starts from the text of the document, without the last newline", () => {
    const { document, sync } = setup("Old prop");
    document.remoteEdit("Shared text");
    expect(sync.start(document)).toBe("Shared text");
    expect(sync.text).toBe("Shared text");
    expect(sync.active).toBe(true);
  });

  it("writes nothing when raw mode is only looked at", () => {
    const { document, sync, emitted } = setup("Text");
    sync.start(document);
    sync.stop(document);
    expect(document.replaced).toEqual([]);
    expect(emitted).toEqual([]);
  });

  it("pushes typing into the document one time in a frame", () => {
    const { document, sync, emitted, runFrames } = setup("Text");
    sync.start(document);
    sync.typed(document, "Text a");
    sync.typed(document, "Text ab");
    expect(document.replaced).toEqual([]);
    expect(emitted).toEqual(["Text a", "Text ab"]);
    runFrames();
    expect(document.replaced).toEqual(["Text ab"]);
  });

  it("pushes the text that waits when raw mode closes", () => {
    const { document, sync, frames } = setup("Text");
    sync.start(document);
    sync.typed(document, "Text a");
    sync.stop(document);
    expect(document.replaced).toEqual(["Text a"]);
    expect(frames.size).toBe(0);
    expect(sync.active).toBe(false);
  });

  it("does not push typing before raw mode starts, or without a document", () => {
    const { document, sync, frames } = setup("Text");
    sync.typed(document, "Before");
    sync.start(document);
    sync.typed(null, "No editor");
    expect(frames.size).toBe(0);
  });

  it("ignores the echo of its own push", () => {
    const { document, sync, emitted, shown, runFrames } = setup("Text");
    sync.start(document);
    sync.typed(document, "Text a");
    runFrames();
    sync.documentChanged(document);
    runFrames();
    sync.fromEditor("Text a\n");
    expect(shown).toEqual([]);
    expect(emitted).toEqual(["Text a"]);
  });

  it("copies an edit of a collaborator into the textarea", () => {
    const { document, sync, emitted, shown, runFrames } = setup("Text");
    sync.start(document);
    document.remoteEdit("Their text");
    sync.documentChanged(document);
    sync.documentChanged(document);
    runFrames();
    expect(shown).toEqual(["Their text"]);
    expect(sync.text).toBe("Their text");
    expect(emitted).toEqual(["Their text\n"]);
  });

  it("merges a local edit onto an edit of a collaborator", () => {
    const { document, sync, shown, runFrames } = setup("one two three");
    sync.start(document);
    document.remoteEdit("ONE two three");
    sync.documentChanged(document);
    sync.typed(document, "one two three four");
    runFrames();
    expect(document.replaced).toEqual(["ONE two three four"]);
    expect(shown).toEqual(["ONE two three four"]);
    expect(sync.text).toBe("ONE two three four");
  });

  it("lets the local edit win when the two change the same text", () => {
    const { document, sync, runFrames } = setup("word");
    sync.start(document);
    document.remoteEdit("theirs");
    sync.typed(document, "mine");
    runFrames();
    expect(document.replaced).toEqual(["mine"]);
  });

  it("passes rich-mode typing from before raw mode, and drops other reports", () => {
    const { document, sync, emitted } = setup("Text");
    sync.fromEditor("Rich\n");
    expect(emitted).toEqual(["Rich\n"]);
    sync.start(document);
    // The debounce of the listener reports the text that raw mode loaded.
    sync.fromEditor("Text\n");
    // A different text is the serializer's version of a push. It is dropped.
    sync.fromEditor("Other\n");
    expect(emitted).toEqual(["Rich\n", "Text\n"]);
  });

  it("writes the last typing when the editor goes, and survives a dead document", () => {
    const { document, sync, frames } = setup("Text");
    sync.start(document);
    sync.typed(document, "Text a");
    sync.documentChanged(document);
    sync.destroy(document);
    expect(document.replaced).toEqual(["Text a"]);
    expect(sync.active).toBe(false);
    expect(frames.size).toBe(0);

    const second = setup("Text");
    second.sync.start(second.document);
    second.sync.typed(second.document, "Text b");
    second.document.replace = () => {
      throw new Error('Context "editorView" not found');
    };
    expect(() => second.sync.destroy(second.document)).not.toThrow();
    expect(second.sync.active).toBe(false);
  });
});

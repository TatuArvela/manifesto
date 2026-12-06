import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTO_SAVE_MS, createAutoSave, type NoteText } from "./autoSave.ts";

const opened: NoteText = { title: "Title", content: "Body" };

function setup() {
  const saves: NoteText[] = [];
  const autoSave = createAutoSave(opened, (text) => saves.push(text));
  return { autoSave, saves };
}

describe("createAutoSave", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves a change after the delay, one time for a burst of changes", () => {
    const { autoSave, saves } = setup();
    autoSave.change({ title: "Title", content: "Body a" });
    vi.advanceTimersByTime(AUTO_SAVE_MS - 1);
    autoSave.change({ title: "Title", content: "Body ab" });
    vi.advanceTimersByTime(AUTO_SAVE_MS - 1);
    expect(saves).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(saves).toEqual([{ title: "Title", content: "Body ab" }]);
  });

  it("does not save the text that the note opened with", () => {
    const { autoSave, saves } = setup();
    autoSave.change(opened);
    vi.runAllTimers();
    autoSave.flush();
    expect(saves).toEqual([]);
  });

  it("does not save a character that was typed and removed before the delay", () => {
    const { autoSave, saves } = setup();
    autoSave.change({ title: "Title", content: "Body x" });
    autoSave.change(opened);
    vi.runAllTimers();
    expect(saves).toEqual([]);
  });

  it("saves the text that waits on a flush, and only one time", () => {
    const { autoSave, saves } = setup();
    autoSave.change({ title: "New", content: "Body" });
    autoSave.flush();
    vi.runAllTimers();
    autoSave.flush();
    expect(saves).toEqual([{ title: "New", content: "Body" }]);
  });

  it("saves nothing after finish", () => {
    const { autoSave, saves } = setup();
    autoSave.change({ title: "New", content: "Body" });
    autoSave.finish();
    expect(autoSave.finished).toBe(true);
    autoSave.change({ title: "Later", content: "Body" });
    autoSave.flush();
    vi.runAllTimers();
    expect(saves).toEqual([{ title: "New", content: "Body" }]);
  });

  it("does not write a waiting text over a restored version", () => {
    const { autoSave, saves } = setup();
    autoSave.change({ title: "Title", content: "Typed" });
    const version = { title: "Old title", content: "Old body" };
    autoSave.markSaved(version);
    autoSave.change(version);
    vi.runAllTimers();
    autoSave.flush();
    expect(saves).toEqual([]);
  });

  it("still saves a waiting title when only the content was adopted", () => {
    const { autoSave, saves } = setup();
    autoSave.change({ title: "New title", content: "Body" });
    autoSave.markSaved({ content: "From outside" });
    autoSave.change({ title: "New title", content: "From outside" });
    vi.runAllTimers();
    expect(saves).toEqual([{ title: "New title", content: "From outside" }]);
  });

  it("compares with the last save, not with the text that it opened with", () => {
    const { autoSave, saves } = setup();
    autoSave.change({ title: "Title", content: "Two" });
    vi.runAllTimers();
    autoSave.change(opened);
    vi.runAllTimers();
    expect(saves).toEqual([
      { title: "Title", content: "Two" },
      { title: "Title", content: "Body" },
    ]);
  });
});

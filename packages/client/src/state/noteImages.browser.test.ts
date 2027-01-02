import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "#/i18n/index.ts";
import { currentStorage } from "#/storage/index.ts";
import { createNoteOrFail } from "#/test/testSupport.ts";
import { addImages, describeImage, removeImage } from "./noteImages.ts";
import { notes, updateNote } from "./notesStore.ts";
import { toasts } from "./ui.ts";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

beforeEach(() => {
  localStorage.clear();
  notes.value = [];
  toasts.value = [];
});

afterEach(() => {
  vi.restoreAllMocks();
  notes.value = [];
  toasts.value = [];
  localStorage.clear();
});

const imagesOf = (id: string) => notes.value.find((n) => n.id === id)?.images;

/**
 * The note as a server listing leaves it: a count of its attachments, and no
 * bytes. An editor that opened a moment ago sees this.
 */
function asListed(id: string) {
  notes.value = notes.value.map((n) =>
    n.id === id ? { ...n, images: [], imageCount: n.images.length } : n,
  );
}

describe("writes to the attachments of a note", () => {
  it("adds an image to the full list when the listing left it empty", async () => {
    const created = await createNoteOrFail({ images: [PNG] });
    asListed(created.id);

    expect(await addImages(created.id, [GIF])).toBe(true);
    const images = imagesOf(created.id);
    expect(images).toHaveLength(2);
    expect(images?.[0]).toBe(created.images[0]);
  });

  it("removes one image and keeps the others when the listing left it empty", async () => {
    const created = await createNoteOrFail({ images: [PNG, GIF] });
    asListed(created.id);

    expect(await removeImage(created.id, 0)).toBe(true);
    expect(imagesOf(created.id)).toEqual([created.images[1]]);
  });

  it("writes nothing, and says so, when the attachments cannot be got", async () => {
    const created = await createNoteOrFail({ images: [PNG] });
    asListed(created.id);
    // Only the load fails. A fake in place of the whole storage stayed after
    // the test, and the next `createNote` of the file failed.
    const load = vi
      .spyOn(currentStorage.value, "loadImages")
      .mockRejectedValue(new Error("offline"));
    try {
      expect(await addImages(created.id, [GIF])).toBe(false);
      expect(await removeImage(created.id, 0)).toBe(false);
    } finally {
      load.mockRestore();
    }
    const note = notes.value.find((n) => n.id === created.id);
    expect(note?.images).toEqual([]);
    expect(note?.imageCount).toBe(1);
    expect(toasts.value.map((toast) => toast.message)).toContain(
      t("error.imagesUnavailable"),
    );
  });
});

describe("describing an image", () => {
  it("keeps each description with its image as the images change", async () => {
    const created = await createNoteOrFail({ images: [PNG, GIF] });
    const [first = "", second = ""] = created.images;
    expect(await describeImage(created.id, second, "A grey square")).toBe(true);
    const described = notes.value.find((n) => n.id === created.id);
    expect(described?.imageAlts).toEqual(["", "A grey square"]);

    // The removal of the first image takes nothing of the description of the
    // second.
    await updateNote(created.id, { images: [second] });
    expect(notes.value.find((n) => n.id === created.id)?.imageAlts).toEqual([
      "A grey square",
    ]);
    // And the removal of the described image leaves no description.
    await updateNote(created.id, { images: [first] });
    expect(notes.value.find((n) => n.id === created.id)?.imageAlts).toEqual([]);
  });

  it("leaves a note alone when the image has gone", async () => {
    const created = await createNoteOrFail({ images: [PNG] });
    expect(await describeImage(created.id, "local:gone", "x")).toBe(false);
    expect(notes.value.find((n) => n.id === created.id)).not.toHaveProperty(
      "imageAlts",
    );
  });
});

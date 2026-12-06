import { imageAltsOf } from "@manifesto/shared";
import { t } from "#/i18n/index.ts";
import { placedImageAlts, placeImages } from "#/utils/placeImages.ts";
import { ensureImages, notes, updateNote } from "./notesStore.ts";
import { showError } from "./ui.ts";

/**
 * The writes to the attachments of a note. Each one sends the full list, and
 * the server takes it as the full set. Thus, each one starts from the list that
 * `ensureImages` gives, never from `note.images`.
 *
 * A server listing leaves `note.images` as `[]` until the bytes arrive, and
 * also after their fetch failed. A write of `[...note.images, ...urls]` from
 * either state sent a list with only the new file. All other attachments of
 * the note were then gone, on all devices. This occurred to a paste in an
 * editor that had just opened, because that is when the fetch has not arrived.
 */

/**
 * The attachments of the note, or `null` after a report that they could not
 * be got.
 */
async function fullImages(id: string): Promise<string[] | null> {
  const images = await ensureImages(id);
  if (images === null) showError(t("error.imagesUnavailable"));
  return images;
}

/**
 * Adds images to a note, or puts them in the place of `replaces`. The
 * descriptions stay with their images.
 */
export async function addImages(
  id: string,
  urls: readonly string[],
  replaces?: string | undefined,
): Promise<boolean> {
  const images = await fullImages(id);
  const note = notes.value.find((n) => n.id === id);
  if (images === null || !note) return false;
  const placed = placeImages(images, urls, replaces);
  const imageAlts = placedImageAlts(
    { images, imageAlts: note.imageAlts ?? [] },
    placed,
    urls,
    replaces,
  );
  return updateNote(id, {
    images: placed,
    ...(imageAlts.length > 0 && { imageAlts }),
  });
}

/**
 * Removes the image at `index` from the attachments. The pointers to it in the
 * text are the job of the editor, which removes them before this.
 */
export async function removeImage(id: string, index: number): Promise<boolean> {
  const images = await fullImages(id);
  if (images === null) return false;
  return updateNote(id, { images: images.filter((_, i) => i !== index) });
}

/**
 * Gives one of the images of a note its description, or removes it with "". The
 * code finds the image by its reference, because a different writer can have
 * moved it. If it was removed in the meantime, the code does not change it.
 */
export async function describeImage(
  id: string,
  image: string,
  alt: string,
): Promise<boolean> {
  // The descriptions are written with the list. Thus, the list must be
  // complete.
  const images = await ensureImages(id);
  const note = notes.value.find((n) => n.id === id);
  const index = images?.indexOf(image) ?? -1;
  if (!images || !note || index === -1) return false;
  const alts = imageAltsOf({ images, imageAlts: note.imageAlts ?? [] });
  alts[index] = alt;
  return updateNote(id, {
    images,
    imageAlts: alts.some((a) => a !== "") ? alts : [],
  });
}

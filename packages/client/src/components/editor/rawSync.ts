import { rebaseEdit } from "#/utils/textMerge.ts";

/**
 * The document of the rich editor, as raw mode sees it. `MilkdownEditor` gives
 * one for its editor. A test gives a plain object.
 */
export interface RawSyncDocument {
  /** The document now. Compared by identity: each change makes a new one. */
  doc(): unknown;
  /** The document as markdown, normalized (`getEditorMarkdown`). */
  markdown(): string;
  /** Writes the text into the document. In collab, also into the fragment. */
  replace(text: string): void;
}

export interface RawSyncOptions {
  /** The text that the editor opened with. */
  initial: string;
  /** Gives a text to `onChange` of the editor. */
  emit(value: string): void;
  /**
   * Shows a text that did not come from typing (a merge, an edit of a
   * collaborator) in the textarea, with the caret kept.
   */
  show(text: string): void;
  /** Runs a callback in the next frame. A test gives its own. */
  frame?: ((run: () => void) => number) | undefined;
  cancelFrame?: ((id: number) => void) | undefined;
}

/**
 * The serializer ends each document with a newline. In a textarea, that is an
 * empty last line under the text.
 */
const withoutEndLines = (text: string) => text.replace(/\n+$/, "");

/**
 * The link of raw mode to the document, which stays in the hidden rich editor
 * (and, in collab, in the shared fragment behind it). The two stay the same in
 * both directions while raw mode is on. Nothing reconciles them on the way out:
 * if the textarea wrote over the full document at the toggle back, work would
 * be lost in collab. A note closed while still in raw mode would never reach the
 * shared fragment, and only a look at a note in raw mode would overwrite what a
 * collaborator wrote in the meantime.
 *
 * - `start` reads the text out of the document, never from the `content` prop,
 *   which in collab can be older than the shared fragment that the editor
 *   shows. Only a `stop` after a `start` writes. Thus, an editor that arrives in
 *   rich mode never writes anything.
 * - Typing pushes the text into the document one time in each frame (`push`).
 *   Thus, the document, and in collab all other persons, see raw edits while
 *   they occur, and nothing is left to write when the editor closes.
 * - A change to the document that is not the echo of our own push (an edit of
 *   a collaborator, or rich-mode typing still in the debounce of the listener
 *   when raw mode opened) is copied into the textarea. If something typed there
 *   was not pushed yet, the push merges the two.
 * - While raw mode is on, the textarea feeds `emit`. Thus, the saved text is the
 *   text as typed, not the version that the serializer wrote again.
 */
export class RawSync {
  /** If the textarea is the element that you edit. */
  active = false;
  /** The text of the textarea. */
  text: string;
  /** The text on which the textarea and the document agreed last. */
  private base = "";
  /** The document with which `base` was agreed. */
  private agreedDoc: unknown = null;
  /** The last value given to `emit`, from either side. */
  private sent: string;
  private pushFrame = 0;
  private pullFrame = 0;
  private readonly options: RawSyncOptions;
  private readonly frame: (run: () => void) => number;
  private readonly cancelFrame: (id: number) => void;

  constructor(options: RawSyncOptions) {
    this.options = options;
    this.text = options.initial;
    this.sent = options.initial;
    this.frame = options.frame ?? ((run) => requestAnimationFrame(run));
    this.cancelFrame =
      options.cancelFrame ?? ((id) => cancelAnimationFrame(id));
  }

  /** Gives a value to `onChange`, and records it. */
  emit(value: string): void {
    this.sent = value;
    this.options.emit(value);
  }

  /**
   * The markdown listener of the rich editor reported `markdown`. In raw mode,
   * the textarea reports the text, as typed. What still comes through here is
   * rich-mode typing that was inside the debounce of the listener when raw mode
   * opened. It is the text with which raw mode was loaded. Our own pushes come
   * back as the version of the textarea that the serializer wrote again, and
   * are dropped.
   */
  fromEditor(markdown: string): void {
    if (this.active) {
      const text = withoutEndLines(markdown);
      if (text !== this.base || text === withoutEndLines(this.sent)) return;
    }
    this.emit(markdown);
  }

  /** Raw mode opens. Returns the text for the textarea. */
  start(document: RawSyncDocument): string {
    const text = withoutEndLines(document.markdown());
    this.active = true;
    this.base = text;
    this.agreedDoc = document.doc();
    this.text = text;
    return text;
  }

  /** Raw mode closes. Text typed since the last push goes into the document. */
  stop(document: RawSyncDocument): void {
    if (!this.active) return;
    this.cancelFrame(this.pullFrame);
    this.pullFrame = 0;
    this.push(document);
    this.active = false;
  }

  /**
   * The editor goes. Text typed in the last frame is written now, when the
   * listener cannot fire. In collab, the provider can already be gone (the
   * cleanup of a parent runs before that of its child). Thus, this write is
   * best effort. The pushes in each frame are what really carry raw edits out.
   */
  destroy(document: RawSyncDocument): void {
    if (!this.active) return;
    this.cancelFrame(this.pullFrame);
    try {
      this.push(document);
    } catch {
      // A document that is already torn down has no place to write.
    }
    this.active = false;
  }

  /** Text was typed into the textarea. It goes into the document in the next frame. */
  typed(document: RawSyncDocument | null, value: string): void {
    this.text = value;
    this.emit(value);
    if (!document || !this.active || this.pushFrame) return;
    this.pushFrame = this.frame(() => {
      this.pushFrame = 0;
      this.push(document);
    });
  }

  /**
   * The document changed. The edits of collaborators come as
   * `addToHistory: false` transactions, which the markdown listener skips
   * fully. Thus, the editor reports each change here.
   */
  documentChanged(document: RawSyncDocument | null): void {
    if (!document || !this.active || this.pullFrame) return;
    this.pullFrame = this.frame(() => {
      this.pullFrame = 0;
      this.pull(document);
    });
  }

  /**
   * Writes the text of the textarea into the document, if it changed since the
   * two last agreed. In collab, that is also a write to the shared fragment,
   * which `ySyncPlugin` makes in the same call and as a diff. Thus, only the
   * parts that are different are replaced.
   *
   * But only what is different from the text as typed. An edit of a
   * collaborator that arrived since the last agreement, and did not reach the
   * textarea yet (the listener reports after a debounce), is not in that text,
   * and would be reverted. Thus, when the document moved, the local edit goes
   * again onto the version of the collaborator, and the textarea gets the
   * result. When the two edits change the same text, that is not possible, and
   * the local edit wins.
   */
  push(document: RawSyncDocument): void {
    this.cancelFrame(this.pushFrame);
    this.pushFrame = 0;
    let text = this.text;
    if (text === this.base) return;
    if (this.agreedDoc !== null && document.doc() !== this.agreedDoc) {
      const theirs = withoutEndLines(document.markdown());
      const merged = rebaseEdit(this.base, text, theirs);
      if (merged !== null && merged !== text) {
        text = merged;
        this.text = merged;
        this.options.show(merged);
        this.emit(merged);
      }
    }
    this.base = text;
    document.replace(text);
    this.agreedDoc = document.doc();
  }

  /** Copies a change of the document into the textarea. */
  private pull(document: RawSyncDocument): void {
    if (!this.active) return;
    const doc = document.doc();
    // Our own push, which recorded the document that it made.
    if (doc === this.agreedDoc) return;
    // Typed, but not pushed yet: the push merges the two.
    if (this.text !== this.base) return;
    const markdown = document.markdown();
    const text = withoutEndLines(markdown);
    this.agreedDoc = doc;
    if (text === this.base) return;
    this.base = text;
    this.text = text;
    this.options.show(text);
    this.emit(markdown);
  }
}

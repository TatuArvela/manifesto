/** How long the text of an open note waits after the last change before it saves. */
export const AUTO_SAVE_MS = 500;

export interface NoteText {
  title: string;
  content: string;
}

/**
 * The auto-save of an open note. It is the one owner of the text that the
 * editor saved last. Thus, each path that saves or that marks a text as saved
 * (the debounce, a close, an adopted outside write, a restored version) agrees
 * with the others.
 *
 * The timer saves the latest text, not the text from when it started. When it
 * saved the text from its start, a character typed and removed in less than
 * `AUTO_SAVE_MS` was saved, and the correct text went only at the close.
 */
export interface AutoSave {
  /** The text changed. It saves after `AUTO_SAVE_MS`, if it differs from the saved text. */
  change(text: NoteText): void;
  /** The text that waits saves now. Nothing saves after `finish`. */
  flush(): void;
  /** Saves the text that waits, and then stops. */
  finish(): void;
  /**
   * The text is in the row already (a restored version, an outside write that
   * the editor adopted). A save of the old text that waits does not go, because
   * it would write the old text over it. A different field that waits still
   * saves.
   */
  markSaved(text: Partial<NoteText>): void;
  /** If `finish` ran. */
  readonly finished: boolean;
}

/**
 * @param saved The text in the row when the editor opened.
 * @param save Sends a text. Each save of the editor goes through it (see
 *   `saveText` in `NoteCardEditor`).
 */
export function createAutoSave(
  saved: NoteText,
  save: (text: NoteText) => void,
): AutoSave {
  let last = { ...saved };
  let latest = { ...saved };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;

  const stopTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const waits = () =>
    latest.title !== last.title || latest.content !== last.content;

  const flush = () => {
    stopTimer();
    if (finished || !waits()) return;
    last = { ...latest };
    save(last);
  };

  const schedule = () => {
    stopTimer();
    if (finished || !waits()) return;
    timer = setTimeout(flush, AUTO_SAVE_MS);
  };

  return {
    change(text) {
      latest = { ...text };
      schedule();
    },
    flush,
    finish() {
      flush();
      finished = true;
    },
    markSaved(text) {
      last = { ...last, ...text };
      latest = { ...latest, ...text };
      // A title that waits still saves when only the content was adopted.
      schedule();
    },
    get finished() {
      return finished;
    },
  };
}

/**
 * How long a dialog or a sheet takes to fade out. The code that removes it
 * waits this long. The classes below play the same duration, and the two are in
 * one file with a test, because a timer shorter than the CSS cuts the exit off,
 * and a longer one keeps a dialog that is invisible over the page. Before, seven
 * files each had their own copy of the number.
 */
export const DIALOG_EXIT_MS = 150;

/**
 * The motion of a dialog in the middle of the screen: it scales in, and it
 * fades and shrinks out.
 */
export function dialogMotion(closing: boolean): string {
  return `transition-all duration-150 ${closing ? "opacity-0 scale-95" : "animate-scale-in"}`;
}

/** The motion of the dark layer behind a dialog or a sheet: it fades. */
export function backdropMotion(closing: boolean): string {
  return `transition-opacity duration-150 ${closing ? "opacity-0" : "animate-fade-in"}`;
}

/**
 * The motion of a `NoteSheet`. It fades on a phone, where it fills the screen,
 * and scales on a wider screen.
 *
 * @param entry `false` for a sheet that grows out of a card, which has its own
 *   entry.
 */
export function sheetMotion(closing: boolean, entry = true): string {
  return `transition-all duration-150 ${closing ? "opacity-0 sm:scale-95" : entry ? "max-sm:animate-fade-in sm:animate-scale-in" : ""}`;
}

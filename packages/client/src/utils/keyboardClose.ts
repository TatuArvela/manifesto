/**
 * What the page measures when the visual viewport changes size, while a sheet
 * of a phone is open (`phoneSheets.ts`).
 */
export interface PageScroll {
  /** `window.scrollY`. */
  scrollY: number;
  /** `document.documentElement.scrollHeight`. */
  scrollHeight: number;
  /** `window.innerHeight`. */
  innerHeight: number;
  /** `visualViewport.height`. */
  viewportHeight: number;
  /** `visualViewport.offsetTop`. */
  offsetTop: number;
  /** `visualViewport.scale`. */
  scale: number;
}

/**
 * How much shorter than the window the visual viewport can be with no keyboard
 * up. Safari in a tab reports its toolbars there while they slide.
 */
const NO_KEYBOARD_SLACK_PX = 80;

/**
 * The scroll that puts the page back inside its own end after the keyboard
 * went, or `null` if nothing is to do.
 *
 * With the keyboard up, iOS pans the page past the end of its layout, to keep
 * the caret above the keys. When the keyboard went, it sometimes left the page
 * there: past its maximum scroll, or with the visual viewport still moved down
 * (`offsetTop`). The bottom of the sheet then stopped above the bottom of the
 * screen, with a band of the page under it, until the next scroll. A scroll to
 * a place inside the page makes WebKit put the viewport back.
 *
 * Nothing is done while the keyboard is still up, where the pan is on purpose,
 * or while the reader zoomed in, where a moved viewport is the zoom.
 */
export function scrollAfterKeyboard(page: PageScroll): number | null {
  if (page.scale !== 1) return null;
  if (page.viewportHeight < page.innerHeight - NO_KEYBOARD_SLACK_PX) {
    return null;
  }
  const max = Math.max(0, page.scrollHeight - page.innerHeight);
  if (page.scrollY > max) return max;
  if (page.offsetTop > 0) return page.scrollY;
  return null;
}

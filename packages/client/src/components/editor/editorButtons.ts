/**
 * The round icon button of a card. On a touch screen, its target reaches
 * invisibly into the gaps of its row, and a little above and below it. A
 * finger that missed a button by a few pixels pressed the card under it, and
 * opened the note. The drawn size, and thus `cardActionsFit.ts`, stays.
 */
export const iconButtonClass =
  "relative p-1.5 max-sm:p-2.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer touch:after:absolute touch:after:-inset-x-0.5 touch:after:-inset-y-1.5";

/**
 * The buttons and icons of the open note. On a phone, they are a fifth larger
 * than those of a card, because the editor fills the screen and you use it with
 * a thumb. Targets of 36px become 43px.
 */
export const editorButtonClass =
  "p-1.5 max-sm:p-3 rounded-full hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer";
export const editorIconClass = "w-4 h-4 max-sm:w-[1.2rem] max-sm:h-[1.2rem]";

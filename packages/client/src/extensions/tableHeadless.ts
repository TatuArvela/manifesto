import { prosePluginsCtx } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import {
  type EditorState,
  Plugin,
  PluginKey,
  Selection,
  type Transaction,
} from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { emptyHeaderOfCaret, headerRowIsEmpty } from "./tableActions.ts";

/**
 * A table whose header row is empty has no header for the reader
 * (`toggleHeaderRow`). Markdown still writes the row, so the document keeps
 * it. This plugin puts `table-headless` on the table, and `styles/prose.css`
 * does not draw the row.
 *
 * The caret must not go into a row that is not drawn. Thus, a caret that moves
 * there (an arrow key, Shift+Tab) goes on past it.
 *
 * One empty header is drawn, as any other: one that the user just made (a new
 * table) or just emptied. It stays "open" until the caret leaves it, so that
 * there is a place to type a header.
 *
 * Decorations only. Thus, no change of the schema.
 */
const headlessKey = new PluginKey<boolean>("table-headless");

/** If the empty header row that contains the caret is open. */
function nextOpen(tr: Transaction, open: boolean, state: EditorState): boolean {
  if (!emptyHeaderOfCaret(state)) return false;
  // An edit of a collaborator, or the first fill of a shared note, is not in
  // the history of this user. It opens nothing.
  const ownEdit = tr.docChanged && tr.getMeta("addToHistory") !== false;
  return open || ownEdit;
}

function headlessDecorations(state: EditorState): DecorationSet {
  const openAt = headlessKey.getState(state)
    ? emptyHeaderOfCaret(state)?.tablePos
    : undefined;
  const decorations: Decoration[] = [];
  state.doc.descendants((node: ProseNode, pos: number) => {
    if (node.type.name !== "table") return true;
    if (headerRowIsEmpty(node) && pos !== openAt) {
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, { class: "table-headless" }),
      );
    }
    return false;
  });
  return DecorationSet.create(state.doc, decorations);
}

/**
 * Moves a caret out of a header row that is not drawn. Up out of the table when
 * it came from below, else down to the first row that is drawn. A selection of
 * cells can include the row, and stays as it is.
 */
function skipHiddenHeader(
  before: EditorState,
  state: EditorState,
): Transaction | null {
  if (!state.selection.empty) return null;
  const hidden = emptyHeaderOfCaret(state);
  if (!hidden || headlessKey.getState(state)) return null;
  const { tablePos, rowEnd } = hidden;
  const above =
    before.selection.head >= rowEnd
      ? Selection.findFrom(state.doc.resolve(tablePos), -1, true)
      : null;
  const to = above ?? Selection.findFrom(state.doc.resolve(rowEnd), 1, true);
  return to && state.tr.setSelection(to);
}

export const tableHeadlessPlugin = new Plugin<boolean>({
  key: headlessKey,
  state: {
    init: () => false,
    apply: (tr, open, _before, state) => nextOpen(tr, open, state),
  },
  appendTransaction: (_trs, before, state) => skipHiddenHeader(before, state),
  props: { decorations: headlessDecorations },
});

export const tableHeadless: MilkdownPlugin = (ctx) => () => {
  ctx.update(prosePluginsCtx, (plugins) => [...plugins, tableHeadlessPlugin]);
};

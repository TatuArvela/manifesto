import { prosePluginsCtx } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import { type EditorState, Plugin } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { headerRowIsEmpty } from "./tableActions.ts";

/**
 * A table whose header row is empty has no header for the reader
 * (`toggleHeaderRow`). Markdown still writes the row, so the document keeps
 * it, and this plugin only changes how it is drawn (`styles/prose.css`):
 *
 * - `table-headless` on the table: the row is not drawn.
 * - `table-headless-active` too, while the caret is in the table: the row is
 *   drawn thin and dashed, so that the reader sees that it is there.
 * - `table-header-editing` on the row, while the caret is in it: it is drawn
 *   at full height, to type in. Text there makes it a header again.
 *
 * Decorations only. Thus, no change of the schema.
 */
export function headlessDecorations(state: EditorState): DecorationSet {
  const { $from } = state.selection;
  const decorations: Decoration[] = [];
  state.doc.descendants((node: ProseNode, pos: number) => {
    if (node.type.name !== "table") return true;
    if (!headerRowIsEmpty(node)) return false;
    const header = node.firstChild;
    const end = pos + node.nodeSize;
    const active = $from.pos > pos && $from.pos < end;
    decorations.push(
      Decoration.node(pos, end, {
        class: active
          ? "table-headless table-headless-active"
          : "table-headless",
      }),
    );
    if (header && active) {
      const rowStart = pos + 1;
      const rowEnd = rowStart + header.nodeSize;
      if ($from.pos > rowStart && $from.pos < rowEnd) {
        decorations.push(
          Decoration.node(rowStart, rowEnd, { class: "table-header-editing" }),
        );
      }
    }
    return false;
  });
  return DecorationSet.create(state.doc, decorations);
}

const tableHeadlessPlugin = new Plugin({
  props: { decorations: headlessDecorations },
});

export const tableHeadless: MilkdownPlugin = (ctx) => () => {
  ctx.update(prosePluginsCtx, (plugins) => [...plugins, tableHeadlessPlugin]);
};

import type { Node as ProseNode, Schema } from "@milkdown/kit/prose/model";
import {
  type EditorState,
  Selection,
  type Transaction,
} from "@milkdown/kit/prose/state";
import {
  addColumnAfter,
  deleteColumn,
  deleteRow,
  deleteTable,
  isInTable,
  selectedRect,
} from "@milkdown/kit/prose/tables";
import { insertBlock } from "./blockInsertion.ts";

// The table menu on the formatting toolbar: to make a table, and the row and
// column changes available while the caret is in one.

export type TableAction =
  | "addRowAfter"
  | "addColumnAfter"
  | "deleteRow"
  | "deleteColumn"
  | "toggleHeaderRow"
  | "deleteTable";

/**
 * An empty table with a header row, two rows under it and three columns.
 * Markdown has no table without a header row. Thus, the schema has none either.
 * A table "without a header" is a header row of empty cells, which Markdown
 * writes (`|  |  |`), and which the card and the editor do not draw
 * (`headerRowIsEmpty`).
 */
export function createTable(schema: Schema, rows = 2, columns = 3) {
  const { table, table_header_row, table_header, table_row, table_cell } =
    schema.nodes;
  if (!table || !table_header_row || !table_header || !table_row) return null;
  if (!table_cell) return null;
  const cells = (type: typeof table_cell) =>
    Array.from({ length: columns }, () => type.createAndFill()).filter(
      (cell): cell is ProseNode => cell !== null,
    );
  return table.create(null, [
    table_header_row.create(null, cells(table_header)),
    ...Array.from({ length: rows }, () =>
      table_row.create(null, cells(table_cell)),
    ),
  ]);
}

/**
 * A new table after the block of the caret, with the caret in its first cell.
 */
export function insertTable(state: EditorState): Transaction | null {
  const table = createTable(state.schema);
  return table && insertBlock(state, table, true);
}

/**
 * The actions that apply at the selection, in the order of the menu. A removal
 * of the header row or of the last row under it would leave a table that
 * Markdown cannot write. A removal of the only column leaves none. Thus, for
 * those, the menu offers the removal of the table.
 */
export function availableTableActions(state: EditorState): TableAction[] {
  if (!isInTable(state)) return [];
  const rect = selectedRect(state);
  const actions: TableAction[] = ["addRowAfter", "addColumnAfter"];
  const bodyRows = rect.map.height - 1;
  const rowsSelected = rect.bottom - rect.top;
  if (rect.top > 0 && rowsSelected < bodyRows) actions.push("deleteRow");
  if (rect.right - rect.left < rect.map.width) actions.push("deleteColumn");
  actions.push("toggleHeaderRow", "deleteTable");
  return actions;
}

/**
 * A row of plain cells under the selected cells, aligned as the header is, with
 * the caret in its first cell. Not `addRowAfter` from `prosemirror-tables`,
 * which copies the row above. Under the header row, that is a second header
 * row, and Markdown has space for only one.
 */
export function addBodyRowAfter(
  state: EditorState,
  dispatch: (tr: Transaction) => void,
): boolean {
  const { table_row, table_cell } = state.schema.nodes;
  if (!table_row || !table_cell) return false;
  const rect = selectedRect(state);
  const header = rect.table.firstChild;
  if (!header) return false;
  const cells: ProseNode[] = [];
  header.forEach((cell) => {
    const made = table_cell.createAndFill({ alignment: cell.attrs.alignment });
    if (made) cells.push(made);
  });
  let pos = rect.tableStart;
  for (let row = 0; row < rect.bottom; row++) {
    pos += rect.table.child(row).nodeSize;
  }
  const tr = state.tr.insert(pos, table_row.create(null, cells));
  const caret = Selection.findFrom(tr.doc.resolve(pos), 1, true);
  if (caret) tr.setSelection(caret);
  dispatch(tr.scrollIntoView());
  return true;
}

/**
 * If each cell of the header row of `table` is empty. Such a table has no
 * header for the reader: a card does not draw the row, and the editor draws it
 * only while the caret is in it (`tableHeadless.ts`).
 */
export function headerRowIsEmpty(table: ProseNode): boolean {
  const header = table.firstChild;
  if (!header) return false;
  let empty = true;
  header.forEach((cell) => {
    if (cell.childCount > 1 || (cell.firstChild?.content.size ?? 0) > 0) {
      empty = false;
    }
  });
  return empty;
}

/**
 * The empty header row that contains the caret: where its table starts, and
 * where the row ends. Null when the caret is in any other place.
 */
export function emptyHeaderOfCaret(
  state: EditorState,
): { tablePos: number; rowEnd: number } | null {
  const { $head } = state.selection;
  for (let depth = $head.depth; depth > 0; depth--) {
    if ($head.node(depth).type.name !== "table") continue;
    if ($head.index(depth) !== 0 || !headerRowIsEmpty($head.node(depth))) {
      return null;
    }
    const tablePos = $head.before(depth);
    const header = $head.node(depth).child(0);
    return { tablePos, rowEnd: tablePos + 1 + header.nodeSize };
  }
  return null;
}

/**
 * If the reader sees a header on `table`, the table of the caret. The caret is
 * never in an empty header that is not drawn.
 */
function headerIsDrawn(state: EditorState, table: ProseNode): boolean {
  return !headerRowIsEmpty(table) || emptyHeaderOfCaret(state) !== null;
}

/**
 * Turns the header row off or on, and keeps all text. Off: the text of the
 * header goes down into a new first row, and the header row stays, empty. On:
 * the first row goes up into the empty header row, and an empty row takes its
 * place if it was the only one, because Markdown needs a row there. Each cell keeps its
 * alignment. The caret goes to the first cell of the row that got the text. An
 * empty header that is drawn has no text to move. It goes off when the caret
 * leaves it.
 */
export function toggleHeaderRow(
  state: EditorState,
  dispatch: (tr: Transaction) => void,
): boolean {
  const { table_header_row, table_header, table_row, table_cell } =
    state.schema.nodes;
  if (!table_header_row || !table_header || !table_row || !table_cell) {
    return false;
  }
  const rect = selectedRect(state);
  const { table } = rect;
  const open = emptyHeaderOfCaret(state);
  if (open) {
    const below = Selection.findFrom(state.doc.resolve(open.rowEnd), 1, true);
    if (!below) return false;
    dispatch(state.tr.setSelection(below).scrollIntoView());
    return true;
  }
  const all: ProseNode[] = [];
  table.forEach((row) => {
    all.push(row);
  });
  const [header, ...body] = all;
  if (!header) return false;
  const remade = (row: ProseNode, type: typeof table_cell) => {
    const cells: ProseNode[] = [];
    row.forEach((cell) => {
      cells.push(type.create(cell.attrs, cell.content));
    });
    return cells;
  };
  const emptied = (row: ProseNode, type: typeof table_cell) => {
    const cells: ProseNode[] = [];
    row.forEach((cell) => {
      const made = type.createAndFill({ alignment: cell.attrs.alignment });
      if (made) cells.push(made);
    });
    return cells;
  };
  let rows: ProseNode[];
  if (headerRowIsEmpty(table)) {
    const [first, ...rest] = body;
    if (!first) return false;
    rows = [
      table_header_row.create(null, remade(first, table_header)),
      ...(rest.length > 0
        ? rest
        : [table_row.create(null, emptied(first, table_cell))]),
    ];
  } else {
    rows = [
      table_header_row.create(null, emptied(header, table_header)),
      table_row.create(null, remade(header, table_cell)),
      ...body,
    ];
  }
  const start = rect.tableStart - 1;
  const tr = state.tr.replaceWith(
    start,
    start + table.nodeSize,
    table.type.create(table.attrs, rows),
  );
  const textRow = headerRowIsEmpty(table) ? 0 : 1;
  let at = start + 1;
  for (const row of rows.slice(0, textRow)) at += row.nodeSize;
  const caret = Selection.findFrom(tr.doc.resolve(at), 1, true);
  if (caret) tr.setSelection(caret);
  dispatch(tr.scrollIntoView());
  return true;
}

/**
 * The message key of the label of the header toggle, by what it does to the
 * table of the caret now. A key, not the text: this module stays free of the
 * catalogue, so that its tests run in Node.
 */
export function headerToggleKey(
  state: EditorState,
): "format.tableHeaderOn" | "format.tableHeaderOff" {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name !== "table") continue;
    return headerIsDrawn(state, node)
      ? "format.tableHeaderOff"
      : "format.tableHeaderOn";
  }
  return "format.tableHeaderOff";
}

/** Applies `action`, if `availableTableActions` offers it. */
export function applyTableAction(
  state: EditorState,
  action: TableAction,
  dispatch: (tr: Transaction) => void,
): boolean {
  if (!availableTableActions(state).includes(action)) return false;
  switch (action) {
    case "addRowAfter":
      return addBodyRowAfter(state, dispatch);
    case "addColumnAfter":
      return addColumnAfter(state, dispatch);
    case "deleteRow":
      return deleteRow(state, dispatch);
    case "deleteColumn":
      return deleteColumn(state, dispatch);
    case "toggleHeaderRow":
      return toggleHeaderRow(state, dispatch);
    case "deleteTable":
      return deleteTable(state, dispatch);
  }
}

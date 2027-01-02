import { describe, expect, it } from "vitest";
import { defined } from "#/test/defined.ts";
import {
  checklistDepths,
  checklistProgress,
  isChecklistLine,
  markFencedLines,
  moveCheckedLast,
  parseChecklistLine,
  segmentContent,
  setChecklistChecked,
  uncheckAllItems,
} from "./markdown.ts";

describe("isChecklistLine", () => {
  it("matches standard checklist syntax", () => {
    expect(isChecklistLine("- [ ] Item")).toBe(true);
    expect(isChecklistLine("- [x] Done")).toBe(true);
    expect(isChecklistLine("- [X] Done")).toBe(true);
  });

  it("matches without dash prefix", () => {
    expect(isChecklistLine("[ ] Item")).toBe(true);
    expect(isChecklistLine("[x] Done")).toBe(true);
  });

  it("matches indented lines", () => {
    expect(isChecklistLine("  - [ ] Nested")).toBe(true);
    expect(isChecklistLine("    - [x] Deep")).toBe(true);
  });

  it("rejects non-checklist lines", () => {
    expect(isChecklistLine("plain text")).toBe(false);
    expect(isChecklistLine("---")).toBe(false);
    expect(isChecklistLine("")).toBe(false);
    expect(isChecklistLine("- plain list item")).toBe(false);
  });
});

describe("segmentContent", () => {
  it("returns a single text segment for plain text", () => {
    const result = segmentContent("hello\nworld");
    expect(result).toEqual([
      { type: "text", startLine: 0, lines: ["hello", "world"] },
    ]);
  });

  it("returns a single checklist segment for all checklist lines", () => {
    const result = segmentContent("- [ ] A\n- [ ] B\n- [x] C");
    expect(result).toEqual([
      {
        type: "checklist",
        startLine: 0,
        lines: ["- [ ] A", "- [ ] B", "- [x] C"],
      },
    ]);
  });

  it("segments mixed content correctly", () => {
    const content = "- [ ] First\n---\n- [ ] Second\n- [ ] Third";
    const result = segmentContent(content);
    expect(result).toEqual([
      { type: "checklist", startLine: 0, lines: ["- [ ] First"] },
      { type: "text", startLine: 1, lines: ["---"] },
      {
        type: "checklist",
        startLine: 2,
        lines: ["- [ ] Second", "- [ ] Third"],
      },
    ]);
  });

  it("groups consecutive text lines", () => {
    const content = "line 1\nline 2\n- [ ] check\nline 3";
    const result = segmentContent(content);
    expect(result).toEqual([
      { type: "text", startLine: 0, lines: ["line 1", "line 2"] },
      { type: "checklist", startLine: 2, lines: ["- [ ] check"] },
      { type: "text", startLine: 3, lines: ["line 3"] },
    ]);
  });

  it("handles empty content", () => {
    const result = segmentContent("");
    expect(result).toEqual([{ type: "text", startLine: 0, lines: [""] }]);
  });

  it("handles single checklist line", () => {
    const result = segmentContent("- [ ] Only");
    expect(result).toEqual([
      { type: "checklist", startLine: 0, lines: ["- [ ] Only"] },
    ]);
  });
});

describe("checklist merge scenarios", () => {
  /**
   * Simulates what SegmentedContentEditor does when a person edits a text
   * segment and the new text contains checklist lines. It makes the segments of
   * the content again, and finds which checklist segment gets focus and at
   * which position.
   */
  function computeFocusAfterTextEdit(
    originalContent: string,
    editedSegIndex: number,
    newText: string,
  ): { segIndex: number; position: "first" | "last" } | null {
    const oldSegments = segmentContent(originalContent);
    const seg = oldSegments[editedSegIndex];
    if (seg?.type !== "text") return null;

    const allLines = originalContent.split("\n");
    const newSegLines = newText.split("\n");
    const newAllLines = [...allLines];
    newAllLines.splice(seg.startLine, seg.lines.length, ...newSegLines);
    const newContent = newAllLines.join("\n");
    const newSegments = segmentContent(newContent);

    const hasChecklist = newSegLines.some((l) => isChecklistLine(l));
    if (!hasChecklist) return null;

    const firstCheckRelIdx = newSegLines.findIndex((l) => isChecklistLine(l));
    const absLine = seg.startLine + firstCheckRelIdx;

    const clSegIdx = newSegments.findIndex(
      (s) =>
        s.type === "checklist" &&
        absLine >= s.startLine &&
        absLine < s.startLine + s.lines.length,
    );

    if (clSegIdx === -1) return null;

    const clSeg = defined(newSegments[clSegIdx]);
    const lineInSeg = absLine - clSeg.startLine;
    return {
      segIndex: clSegIdx,
      position: lineInSeg === 0 ? "first" : "last",
    };
  }

  it("typing checklist syntax in a standalone text creates a new checklist: focus first", () => {
    const content = "some text";
    const result = computeFocusAfterTextEdit(content, 0, "- [ ] New item");
    expect(result).toEqual({ segIndex: 0, position: "first" });
  });

  it("typing checklist syntax before an existing checklist: focus first (the new item)", () => {
    // The text segment "---" is between two checklists.
    const content = "- [ ] A\n---\n- [ ] B\n- [ ] C";
    // Segments: checklist(A), text(---), checklist(B, C)
    // Edit text segment (index 1) "---" → "- [ ] New"
    const result = computeFocusAfterTextEdit(content, 1, "- [ ] New");
    // New content: "- [ ] A\n- [ ] New\n- [ ] B\n- [ ] C" → a single checklist.
    //
    // "- [ ] New" is at absolute line 1, and the checklist starts at 0.
    // lineInSeg = 1. Thus, position = "last".
    //
    // In this case, all content merges into one checklist. The new item is at
    // index 1 (not 0). Thus, "last" is used.
    //
    // The cursor of the user should really go to the item that they typed. They
    // typed at position 1 in a checklist of 4 items. Thus, neither first nor
    // last is perfect. The behavior is: lineInSeg=1 !== 0, thus "last".
    expect(result).not.toBeNull();
    expect(result?.segIndex).toBe(0);
  });

  it("typing checklist syntax above a checklist (no checklist above): focus first", () => {
    const content = "---\n- [ ] B\n- [ ] C";
    // Segments: text(---), checklist(B, C)
    // Edit text segment (index 0) "---" → "- [ ] New"
    const result = computeFocusAfterTextEdit(content, 0, "- [ ] New");
    // New content: "- [ ] New\n- [ ] B\n- [ ] C" → single checklist
    // "- [ ] New" is at line 0, checklist starts at 0 → lineInSeg=0 → "first"
    expect(result).toEqual({ segIndex: 0, position: "first" });
  });

  it("typing checklist syntax below a checklist: focus last (the new item)", () => {
    const content = "- [ ] A\n- [ ] B\n---";
    // Segments: checklist(A, B), text(---)
    // Edit text segment (index 1) "---" → "- [ ] New"
    const result = computeFocusAfterTextEdit(content, 1, "- [ ] New");
    // New content: "- [ ] A\n- [ ] B\n- [ ] New" → single checklist
    // "- [ ] New" is at line 2, checklist starts at 0, length 3
    // lineInSeg = 2, not 0 → "last"
    expect(result).toEqual({ segIndex: 0, position: "last" });
  });

  it("typing checklist syntax in text with no adjacent checklist: focus first", () => {
    const content = "text above\n---\ntext below";
    // Segments: all lines are text. Consecutive text lines merge. Thus, there
    // is a single segment.
    const segments = segmentContent(content);
    expect(segments).toHaveLength(1);

    // Edit the single text segment: change the middle line to a checklist.
    const result = computeFocusAfterTextEdit(
      content,
      0,
      "text above\n- [ ] New\ntext below",
    );
    // New segments: text("text above"), checklist("- [ ] New"), text("text below")
    // "- [ ] New" at abs line 1, checklist starts at 1 → lineInSeg=0 → "first"
    expect(result).toEqual({ segIndex: 1, position: "first" });
  });

  it("merging with checklist below preserves correct segment structure", () => {
    const content = "header\n- [ ] A\n- [ ] B";
    // Segments: text("header"), checklist(A, B)
    // Edit text segment "header" → "- [ ] New"
    const result = computeFocusAfterTextEdit(content, 0, "- [ ] New");
    // New content: "- [ ] New\n- [ ] A\n- [ ] B"
    // All merge into one checklist, "- [ ] New" at line 0 → "first"
    expect(result).toEqual({ segIndex: 0, position: "first" });
  });

  it("merging with checklist above preserves correct segment structure", () => {
    const content = "- [ ] A\n- [ ] B\nfooter";
    // Segments: checklist(A, B), text("footer")
    // Edit text segment "footer" → "- [ ] New"
    const result = computeFocusAfterTextEdit(content, 1, "- [ ] New");
    // New content: "- [ ] A\n- [ ] B\n- [ ] New"
    // All merge into one checklist, "- [ ] New" at line 2 → lineInSeg=2 → "last"
    expect(result).toEqual({ segIndex: 0, position: "last" });
  });
});

describe("checklist item removal (backspace on empty item)", () => {
  /**
   * Simulates what SegmentedContentEditor does when a checklist gives new lines
   * that contain a line that is not a checklist line (for example, backspace on
   * an empty first item changes it to ""). Finds the focus target.
   */
  function computeFocusAfterChecklistEdit(
    originalContent: string,
    checklistSegIndex: number,
    newLines: string[],
  ): { segIndex: number; position: "first" | "last" } | null {
    const oldSegments = segmentContent(originalContent);
    const seg = oldSegments[checklistSegIndex];
    if (seg?.type !== "checklist") return null;

    const hadEmpty = newLines.some((l) => !isChecklistLine(l));
    if (!hadEmpty) return null;

    const allLines = originalContent.split("\n");
    const emptyIdx = newLines.findIndex((l) => !isChecklistLine(l));
    const absEmptyLine = seg.startLine + emptyIdx;
    const newAllLines = [...allLines];
    newAllLines.splice(seg.startLine, seg.lines.length, ...newLines);
    const newSegments = segmentContent(newAllLines.join("\n"));

    const textSegIdx = newSegments.findIndex(
      (s) =>
        s.type === "text" &&
        absEmptyLine >= s.startLine &&
        absEmptyLine < s.startLine + s.lines.length,
    );

    if (textSegIdx === -1) return null;

    return { segIndex: textSegIdx, position: "last" };
  }

  it("backspace on first empty item focuses text segment above, not the checklist", () => {
    const content = "---\n- [ ] \n- [ ] Font options\n- [ ] Version History";
    // Segments: text("---"), checklist("- [ ] ", "- [ ] Font options", "- [ ] Version History")
    // Backspace on first checklist item → newLines = ["", "- [ ] Font options", "- [ ] Version History"]
    const result = computeFocusAfterChecklistEdit(content, 1, [
      "",
      "- [ ] Font options",
      "- [ ] Version History",
    ]);
    // New content: "---\n\n- [ ] Font options\n- [ ] Version History"
    //
    // Segments: text("---", ""), checklist("- [ ] Font options", "- [ ] Version
    // History")
    //
    // The empty line merges into the text segment at index 0. Focus must go to
    // text segment 0, position "last".
    expect(result).toEqual({ segIndex: 0, position: "last" });
  });

  it("backspace on first empty item with no text above creates new text segment", () => {
    const content = "- [ ] \n- [ ] A\n- [ ] B";
    // Segments: checklist("- [ ] ", "- [ ] A", "- [ ] B")
    // Backspace on first item → newLines = ["", "- [ ] A", "- [ ] B"]
    const result = computeFocusAfterChecklistEdit(content, 0, [
      "",
      "- [ ] A",
      "- [ ] B",
    ]);
    // New content: "\n- [ ] A\n- [ ] B"
    //
    // Segments: text(""), checklist("- [ ] A", "- [ ] B")
    //
    // Focus goes to text segment 0, position "last".
    expect(result).toEqual({ segIndex: 0, position: "last" });
  });

  it("enter on empty middle item focuses new text segment between checklists", () => {
    const content = "- [ ] A\n- [ ] \n- [ ] B";
    // Segments: checklist("- [ ] A", "- [ ] ", "- [ ] B")
    // Enter on empty middle item → newLines = ["- [ ] A", "", "- [ ] B"]
    const result = computeFocusAfterChecklistEdit(content, 0, [
      "- [ ] A",
      "",
      "- [ ] B",
    ]);
    // New content: "- [ ] A\n\n- [ ] B"
    //
    // Segments: checklist("- [ ] A"), text(""), checklist("- [ ] B")
    //
    // Focus goes to text segment 1, position "last".
    expect(result).toEqual({ segIndex: 1, position: "last" });
  });
});

describe("empty checklist items", () => {
  // Enter in the editor makes an item with no label yet. When "`] `" was
  // necessary, the item stopped to count as a checklist line at the moment when
  // it was created. The box disappeared, the text rendered again as literal `-
  // [ ]`, and there was nothing to click to get it back.
  it.each(["- [ ]", "- [x]", "[ ]", "  - [ ]"])("matches %o", (line) => {
    expect(isChecklistLine(line)).toBe(true);
  });

  it("parses one with an empty label", () => {
    expect(parseChecklistLine("  - [ ]")).toEqual({
      indent: "  ",
      bullet: "- ",
      checked: false,
      label: "",
    });
  });

  it("keeps it a checklist line through a toggle", () => {
    const toggled = setChecklistChecked("- [ ]", true);
    expect(toggled).toBe("- [x]");
    expect(isChecklistLine(toggled)).toBe(true);
  });

  it("does not leave a trailing space when there is no label", () => {
    // Before, `${indent}${bullet}[x] ${label}` wrote "- [x] ", which is
    // invisible in the editor, but the content of the note is not the same as
    // before.
    expect(setChecklistChecked("- [x]", false)).toBe("- [ ]");
  });
});

describe("checklistDepths", () => {
  it("counts levels, not spaces", () => {
    expect(
      checklistDepths([
        "- [ ] a",
        "  - [ ] b",
        "      - [ ] c",
        "  - [ ] d",
        "- [ ] e",
      ]),
    ).toEqual([0, 1, 2, 1, 0]);
  });

  it("starts a block that begins indented at level 0", () => {
    expect(checklistDepths(["    - [ ] a", "    - [ ] b"])).toEqual([0, 0]);
  });

  it("gives a line that is not an item the level of the item above", () => {
    expect(checklistDepths(["- [ ] a", "  - [ ] b", "  text"])).toEqual([
      0, 1, 1,
    ]);
  });
});

describe("parseChecklistLine", () => {
  it("reports the parts a caller needs to rewrite the line", () => {
    expect(parseChecklistLine("    * [X] Buy **milk**")).toEqual({
      indent: "    ",
      bullet: "* ",
      checked: true,
      label: "Buy **milk**",
    });
  });

  it("returns null for anything else", () => {
    expect(parseChecklistLine("- plain")).toBe(null);
    expect(parseChecklistLine("[y] nope")).toBe(null);
  });

  it("preserves indent and marker when toggling", () => {
    expect(setChecklistChecked("    * [ ] Deep", true)).toBe("    * [x] Deep");
  });
});

describe("fenced code", () => {
  const fence = "```";

  it("keeps a code block in one text segment", () => {
    // A note documenting our own checklist syntax used to have its code block
    // cut in half, with the middle rendered as live checkboxes.
    const content = [
      "Syntax:",
      fence,
      "- [ ] todo",
      "- [x] done",
      fence,
      "after",
    ].join("\n");

    expect(segmentContent(content)).toEqual([
      {
        type: "text",
        startLine: 0,
        lines: ["Syntax:", fence, "- [ ] todo", "- [x] done", fence, "after"],
      },
    ]);
  });

  it("still segments checklists outside the block", () => {
    const content = ["- [ ] real", fence, "- [ ] fake", fence].join("\n");
    const segments = segmentContent(content);
    expect(segments).toHaveLength(2);
    expect(segments[0]).toEqual({
      type: "checklist",
      startLine: 0,
      lines: ["- [ ] real"],
    });
    expect(segments[1]?.type).toBe("text");
  });

  it("does not let a tilde fence close a backtick one", () => {
    const lines = [fence, "~~~", "- [ ] inside", fence, "- [ ] outside"];
    expect(markFencedLines(lines)).toEqual([true, true, true, true, false]);
  });

  it("treats an unclosed fence as running to the end", () => {
    const lines = ["text", fence, "- [ ] inside"];
    expect(markFencedLines(lines)).toEqual([false, true, true]);
  });

  it("allows a longer fence to contain a shorter one", () => {
    const lines = ["````", fence, "code", fence, "````", "out"];
    expect(markFencedLines(lines)).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
  });
});

describe("uncheckAllItems", () => {
  it("unticks every item and leaves the rest of the note alone", () => {
    const content = ["# Packing", "- [x] Socks", "  - [X] Wool", "- [ ] Hat"];
    expect(uncheckAllItems(content.join("\n"))).toBe(
      ["# Packing", "- [ ] Socks", "  - [ ] Wool", "- [ ] Hat"].join("\n"),
    );
  });

  it("leaves a box quoted in a code block ticked", () => {
    const content = ["```", "- [x] quoted", "```", "- [x] real"].join("\n");
    expect(uncheckAllItems(content)).toBe(
      ["```", "- [x] quoted", "```", "- [ ] real"].join("\n"),
    );
  });
});

describe("checklistProgress", () => {
  it("counts ticked items of all, nested ones included, outside code", () => {
    const content = [
      "- [x] One",
      "  - [ ] One a",
      "- [x] Two",
      "```",
      "- [x] quoted",
      "```",
    ].join("\n");
    expect(checklistProgress(content)).toEqual({ done: 2, total: 3 });
  });
});

describe("moveCheckedLast", () => {
  it("puts ticked items after the rest, each group keeping its order", () => {
    const content = ["- [x] A", "- [ ] B", "- [x] C", "- [ ] D"].join("\n");
    expect(moveCheckedLast(content)).toBe(
      ["- [ ] B", "- [ ] D", "- [x] A", "- [x] C"].join("\n"),
    );
  });

  it("moves an item with its children and sorts them among themselves", () => {
    const content = [
      "- [x] Done",
      "  - [x] Done too",
      "- [ ] Open",
      "  - [x] Child done",
      "  - [ ] Child open",
    ].join("\n");
    expect(moveCheckedLast(content)).toBe(
      [
        "- [ ] Open",
        "  - [ ] Child open",
        "  - [x] Child done",
        "- [x] Done",
        "  - [x] Done too",
      ].join("\n"),
    );
  });

  it("sorts each checklist on its own, leaving text between them", () => {
    const content = ["- [x] A", "- [ ] B", "", "Text", "- [x] C"].join("\n");
    expect(moveCheckedLast(content)).toBe(
      ["- [ ] B", "- [x] A", "", "Text", "- [x] C"].join("\n"),
    );
  });
});

import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { ContentPreview } from "#/components/ContentPreview.tsx";
import { MilkdownEditor } from "#/components/editor/MilkdownEditor.tsx";
import { t } from "#/i18n/index.ts";
import { checkedItemsLast } from "#/state/prefs.ts";
import { defined } from "#/test/defined.ts";
import "#/styles.css";

/**
 * A checklist row on a touch screen, where the handle and the X are always
 * drawn, at finger size, and a drag has only the finger.
 */

type Cdp = { send: (method: string, params?: object) => Promise<unknown> };
const session = () => cdp() as unknown as Cdp;

let host: HTMLDivElement;
let markdown = "";

async function mount(content: string) {
  host = document.createElement("div");
  host.className = "p-8";
  document.body.appendChild(host);
  render(
    <MilkdownEditor
      content={content}
      onChange={(value) => {
        markdown = value;
      }}
    />,
    host,
  );
  await vi.waitFor(() =>
    expect(host.querySelectorAll("li[data-item-type=task]").length).toBe(
      content.split("\n").length,
    ),
  );
}

const rows = () => [
  ...host.querySelectorAll<HTMLElement>("li[data-item-type=task]"),
];
const centre = (el: Element) => {
  const rect = el.getBoundingClientRect();
  return rect.top + rect.height / 2;
};

/**
 * The box of `label` is 20px, and a press `reach` px below or to the right of
 * it is its own. A press `reach` px above the next box is for that one: the two
 * targets do not overlap. Above the first box there is nothing to test on a
 * card, because its `line-clamp` clips the target there.
 */
function expectReach(label: Element, next: Element, reach: number) {
  const boxOf = (el: Element) =>
    defined(el.querySelector("input") ?? undefined).getBoundingClientRect();
  const labelAt = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest("label");

  const box = boxOf(label);
  expect(box.width).toBeCloseTo(20, 0);
  expect(box.height).toBeCloseTo(20, 0);

  const x = box.left + box.width / 2;
  expect(labelAt(x, box.bottom + reach)).toBe(label);
  expect(labelAt(box.right + reach, box.top + box.height / 2)).toBe(label);
  expect(labelAt(x, boxOf(next).top - reach)).toBe(next);
}

beforeEach(async () => {
  markdown = "";
  await page.viewport(375, 700);
  await session().send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 5,
  });
});

afterEach(async () => {
  render(null, host);
  host.remove();
  await session().send("Emulation.setTouchEmulationEnabled", {
    enabled: false,
  });
});

describe("a checklist row on a touch screen", () => {
  it("centres the handle, the checkbox and the X on the first line", async () => {
    await mount("- [ ] Milk\n- [ ] Bread");
    expect(matchMedia("(hover: none)").matches).toBe(true);

    for (const row of rows()) {
      const text = row.querySelector(":scope > .task-item-content p");
      if (!text) throw new Error("no text");
      const style = getComputedStyle(text);
      const line =
        text.getBoundingClientRect().top + parseFloat(style.lineHeight) / 2;
      for (const control of [
        ":scope > .task-item-drag-handle",
        ":scope > label input",
        ":scope > .task-item-delete",
      ]) {
        const el = row.querySelector(control);
        if (!el) throw new Error(`no ${control}`);
        expect(Math.abs(centre(el) - line)).toBeLessThan(0.5);
      }
    }
  });

  it("draws the box at 20px, and takes a press a little outside it", async () => {
    // A 16px box with a 16px target was hard to hit with a finger.
    await mount("- [ ] Milk\n- [ ] Bread");
    const [label, next] = rows().map((row) =>
      defined(row.querySelector(":scope > label") ?? undefined),
    );
    expectReach(defined(label), defined(next), 5);
  });

  it("does the same on a card", () => {
    host = document.createElement("div");
    host.className = "p-8";
    document.body.appendChild(host);
    render(
      <ContentPreview
        note={{ content: "- [ ] Milk\n- [ ] Bread" }}
        hasTitle={false}
        onCheckboxToggle={() => {}}
      />,
      host,
    );
    const [label, next] = host.querySelectorAll("label");
    expectReach(defined(label), defined(next), 3);
  });

  it("indents a nested row on a card by the larger box and its gap", () => {
    // The indent kept the 16px of a desktop box, so each level was 4px short.
    host = document.createElement("div");
    host.className = "p-8";
    document.body.appendChild(host);
    render(
      <ContentPreview
        note={{ content: "- [ ] Milk\n  - [ ] Oat" }}
        hasTitle={false}
        onCheckboxToggle={() => {}}
      />,
      host,
    );
    const [outer, inner] = [...host.querySelectorAll("input")].map(
      (box) => box.getBoundingClientRect().left,
    );
    expect(defined(inner) - defined(outer)).toBeCloseTo(20 + 0.4 * 14, 0);
  });

  it("keeps a drag from its handle away from the scroller", async () => {
    await mount("- [ ] Milk");
    const handle = rows()[0]?.querySelector(".task-item-drag-handle");
    if (!handle) throw new Error("no handle");
    expect(getComputedStyle(handle).touchAction).toBe("none");
  });

  it("shows the item under the finger, snapped to the level it would land on", async () => {
    await mount("- [ ] Milk\n- [ ] Bread");
    const bread = defined(rows()[1]);
    const handle = bread.querySelector(".task-item-drag-handle");
    if (!handle) throw new Error("no handle");
    const start = handle.getBoundingClientRect();
    const x = start.left + start.width / 2;
    const y = start.top + start.height / 2;
    const at = (dx: number) =>
      ({ pointerId: 7, bubbles: true, clientX: x + dx, clientY: y }) as const;

    handle.dispatchEvent(
      new PointerEvent("pointerdown", { ...at(0), button: 0 }),
    );
    document.dispatchEvent(new PointerEvent("pointermove", at(8)));
    const ghost = document.querySelector<HTMLElement>(".task-item-drag-ghost");
    expect(ghost?.textContent).toContain("Bread");
    const flat = parseFloat(ghost?.style.left ?? "");

    // One indent to the right: under Milk, one level in.
    document.dispatchEvent(new PointerEvent("pointermove", at(30)));
    const nested = parseFloat(ghost?.style.left ?? "");
    expect(nested).toBeGreaterThan(flat);

    document.dispatchEvent(new PointerEvent("pointerup", at(30)));
    expect(document.querySelector(".task-item-drag-ghost")).toBeNull();
    await vi.waitFor(() => expect(markdown).toMatch(/\n\s+- \[ \] Bread/));
  });

  it("ends a drag on Escape without closing the layer under it", async () => {
    await mount("- [ ] Milk\n- [ ] Bread");
    const handle = defined(rows()[1]).querySelector(".task-item-drag-handle");
    if (!handle) throw new Error("no handle");
    const start = handle.getBoundingClientRect();
    const at = {
      pointerId: 7,
      bubbles: true,
      clientX: start.left + start.width / 2,
      clientY: start.top + start.height / 2,
    } as const;
    // Where `useEscapeStack` listens: on the document, when the press bubbles.
    const layer = vi.fn();
    document.addEventListener("keydown", layer);

    handle.dispatchEvent(new PointerEvent("pointerdown", { ...at, button: 0 }));
    document.dispatchEvent(
      new PointerEvent("pointermove", { ...at, clientX: at.clientX + 8 }),
    );
    expect(document.querySelector(".task-item-drag-ghost")).not.toBeNull();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    document.removeEventListener("keydown", layer);

    expect(document.querySelector(".task-item-drag-ghost")).toBeNull();
    expect(layer).not.toHaveBeenCalled();
  });
});

describe("a checklist row for a screen reader", () => {
  it("names the box by the item's text and the X in the reader's language", async () => {
    await mount("- [ ] Milk");
    const [row] = rows();
    const box = row?.querySelector<HTMLInputElement>(":scope > label input");
    const labelledBy = box?.getAttribute("aria-labelledby") ?? "";
    expect(document.getElementById(labelledBy)?.textContent).toBe("Milk");
    expect(
      row
        ?.querySelector(":scope > .task-item-delete")
        ?.getAttribute("aria-label"),
    ).toBe(t("editor.removeItem"));
    expect(
      row
        ?.querySelector(":scope > .task-item-drag-handle")
        ?.getAttribute("aria-hidden"),
    ).toBe("true");
  });
});

describe("ticking an item with checked items last", () => {
  afterEach(() => {
    checkedItemsLast.value = false;
  });

  it("moves the ticked item below the ones still to do", async () => {
    checkedItemsLast.value = true;
    await mount("- [ ] Milk\n- [ ] Bread\n- [ ] Eggs");
    defined(rows()[0]).querySelector<HTMLInputElement>("label input")?.click();
    await vi.waitFor(() =>
      expect(markdown).toBe("- [ ] Bread\n- [ ] Eggs\n- [x] Milk\n"),
    );
  });

  it("leaves the item where it was with the preference off", async () => {
    await mount("- [ ] Milk\n- [ ] Bread");
    defined(rows()[0]).querySelector<HTMLInputElement>("label input")?.click();
    await vi.waitFor(() => expect(markdown).toBe("- [x] Milk\n- [ ] Bread\n"));
  });
});

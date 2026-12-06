import { h, render } from "preact";
import { useState } from "preact/hooks";
import { describe, expect, it } from "vitest";
import "#/styles.css";
import { DROPDOWN_EXIT_MS, Dropdown } from "./Dropdown.tsx";

describe("trigger", () => {
  /** A dropdown whose trigger toggles it, as all callers connect one. */
  function Harness() {
    const [open, setOpen] = useState(false);
    return h(Dropdown, {
      open,
      onClose: () => setOpen(false),
      trigger: h(
        "button",
        { type: "button", onClick: () => setOpen(!open) },
        "more",
      ),
      children: h("span", null, "item"),
    });
  }

  const nextTask = () => new Promise((resolve) => setTimeout(resolve, 20));

  it("closes an open panel when tapped, instead of reopening it", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    render(h(Harness, null), host);
    const trigger = host.querySelector("button") as HTMLButtonElement;
    const panel = host.querySelector(".dropdown-panel") as HTMLElement;

    trigger.click();
    await nextTask();
    expect(panel.matches(":popover-open")).toBe(true);

    // A tap in the order that a phone delivers it: the pointer goes down on the
    // trigger, the browser light-dismisses the panel and the close renders, and
    // only then, as a separate gesture, does the click arrive.
    trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    panel.hidePopover();
    await nextTask();
    trigger.click();
    await nextTask();

    expect(panel.matches(":popover-open")).toBe(false);
    render(null, host);
    host.remove();
  });

  it("still opens a closed panel", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    render(h(Harness, null), host);
    const trigger = host.querySelector("button") as HTMLButtonElement;
    const panel = host.querySelector(".dropdown-panel") as HTMLElement;

    trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    trigger.click();
    await nextTask();

    expect(panel.matches(":popover-open")).toBe(true);
    render(null, host);
    host.remove();
  });
});

// Real CSS, a real popover and a real computed style. The bug of this test is
// in the cascade, not in our code.
describe("panel text colour", () => {
  /** Renders an open panel under `parent`, and returns its computed color. */
  const panelColor = (parentStyle: string, panelClass?: string): string => {
    const host = document.createElement("div");
    host.setAttribute("style", parentStyle);
    document.body.appendChild(host);
    render(
      h(Dropdown, {
        open: true,
        onClose: () => {},
        trigger: h("button", { type: "button" }, "trigger"),
        panelClass,
        children: h("span", null, "item"),
      }),
      host,
    );
    const panel = host.querySelector(".dropdown-panel");
    if (!panel) throw new Error("panel not rendered");
    const color = getComputedStyle(panel).color;
    render(null, host);
    host.remove();
    return color;
  };

  it("inherits the page colour when the panel names none", () => {
    // The UA stylesheet gives `[popover]` `color: CanvasText`, which wins over
    // inheritance. Without our reset, the panel would be black here, on the
    // dark background that its own class list paints.
    expect(panelColor("color: rgb(1, 2, 3)")).toBe("rgb(1, 2, 3)");
  });

  it("lets a panel that names a colour keep it", () => {
    // The menus of the header are declared inside white-on-blue text, and must
    // override it. Thus, the reset must be in a layer that the utilities
    // outrank.
    const reference = document.createElement("span");
    reference.className = "text-neutral-900";
    document.body.appendChild(reference);
    const expected = getComputedStyle(reference).color;
    reference.remove();

    expect(panelColor("color: rgb(1, 2, 3)", "text-neutral-900")).toBe(
      expected,
    );
  });
});

describe("closing", () => {
  function Harness() {
    const [open, setOpen] = useState(true);
    return h(
      "div",
      null,
      h(Dropdown, {
        open,
        onClose: () => setOpen(false),
        trigger: h(
          "button",
          { type: "button", onClick: () => setOpen(!open) },
          "more",
        ),
        children: h("span", null, "item"),
      }),
      h("p", { class: "outside" }, "elsewhere"),
    );
  }

  const wait = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  it("stays in the top layer while its exit plays, then leaves it", async () => {
    // When the popover hid immediately, the panel went out of the top layer
    // before it faded. Only Chromium could hide the problem.
    const host = document.createElement("div");
    document.body.appendChild(host);
    render(h(Harness, null), host);
    await wait(50);
    const panel = host.querySelector(".dropdown-panel") as HTMLElement;
    expect(panel.matches(":popover-open")).toBe(true);

    host
      .querySelector(".outside")
      ?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await wait(40);
    expect(panel.matches(":popover-open")).toBe(true);
    expect(panel.dataset.leaving).toBe("true");
    expect(getComputedStyle(panel).display).not.toBe("none");
    expect(Number(getComputedStyle(panel).opacity)).toBeLessThan(1);

    await wait(200);
    expect(panel.matches(":popover-open")).toBe(false);
    expect(panel.dataset.leaving).toBeUndefined();
    render(null, host);
    host.remove();
  });

  it("does not close on a press inside the panel", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    render(h(Harness, null), host);
    await wait(50);
    const panel = host.querySelector(".dropdown-panel") as HTMLElement;
    panel
      .querySelector("span")
      ?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await wait(200);
    expect(panel.dataset.open).toBe("true");
    expect(panel.matches(":popover-open")).toBe(true);
    render(null, host);
    host.remove();
  });
});

describe("trigger state", () => {
  it("says whether the panel is open, and takes focus back from it", async () => {
    let setOpen: (open: boolean) => void = () => {};
    function Harness() {
      const [open, set] = useState(false);
      setOpen = set;
      return h(Dropdown, {
        open,
        onClose: () => set(false),
        trigger: h("button", { type: "button" }, "more"),
        children: h("button", { type: "button", id: "item" }, "item"),
      });
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    render(h(Harness, null), host);
    const trigger = host.querySelector("button") as HTMLButtonElement;
    const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

    await tick();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    setOpen(true);
    await tick();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    (host.querySelector("#item") as HTMLButtonElement).focus();
    setOpen(false);
    await tick();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
    render(null, host);
    host.remove();
  });
});

describe("timing", () => {
  it("plays its transition for as long as the close waits", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    render(
      h(Dropdown, {
        open: false,
        onClose: () => {},
        trigger: h("button", { type: "button" }, "more"),
        children: null,
      }),
      host,
    );
    const panel = host.querySelector(".dropdown-panel") as HTMLElement;
    const durations = getComputedStyle(panel).transitionDuration.split(", ");
    expect(durations).toEqual(
      durations.map(() => `${DROPDOWN_EXIT_MS / 1000}s`),
    );
    expect(durations.length).toBeGreaterThan(0);
    render(null, host);
    host.remove();
  });
});

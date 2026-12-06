import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTouchGesture } from "./useTouchGesture.ts";

/**
 * A tap on a control inside a card is the control's. When the card captured the
 * pointer at each press, Chromium sent the `click` of a quick tap to the card,
 * and a tap on its pin could open the note.
 */

const HOLD_MS = 20;

let host: HTMLDivElement;
const onHold = vi.fn();

function Card() {
  const { onPointerDown } = useTouchGesture({
    enabled: true,
    longPressMs: HOLD_MS,
    onHold,
  });
  return (
    <article data-testid="card" onPointerDown={onPointerDown}>
      <p data-testid="text">Milk, eggs</p>
      <button type="button" data-testid="pin">
        <svg data-testid="icon" aria-hidden="true" />
      </button>
    </article>
  );
}

const byId = (id: string) => {
  const el = host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (!el) throw new Error(`no ${id}`);
  return el;
};

const press = (el: HTMLElement) =>
  el.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 7,
      pointerType: "touch",
    }),
  );

const release = (el: HTMLElement) =>
  el.dispatchEvent(
    new PointerEvent("pointerup", {
      bubbles: true,
      pointerId: 7,
      pointerType: "touch",
    }),
  );

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("useTouchGesture", () => {
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    render(<Card />, host);
    onHold.mockClear();
  });

  afterEach(() => {
    render(null, host);
    host.remove();
    vi.restoreAllMocks();
  });

  it("does not capture the pointer at the press", () => {
    const capture = vi.spyOn(HTMLElement.prototype, "setPointerCapture");
    press(byId("text"));
    expect(capture).not.toHaveBeenCalled();
    release(byId("text"));
  });

  it("captures the pointer when the hold fires", async () => {
    const capture = vi.spyOn(HTMLElement.prototype, "setPointerCapture");
    press(byId("text"));
    await wait(HOLD_MS * 3);
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(7);
    release(byId("text"));
  });

  it("leaves a press on a control to the control", async () => {
    const capture = vi.spyOn(HTMLElement.prototype, "setPointerCapture");
    press(byId("icon"));
    await wait(HOLD_MS * 3);
    expect(onHold).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
    release(byId("icon"));
  });
});

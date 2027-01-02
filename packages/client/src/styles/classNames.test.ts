import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Tailwind reads class names out of the source as text. It does not see a name
 * that touches a `${`, so it makes no rule for it, unless another file has the
 * same name in a form that it can read. Nothing fails then: the class is on the
 * element and does nothing. The layer of the card popovers was lost in this
 * way, and their backdrop took each click.
 */
const TOUCHES_EXPRESSION = /class(?:Name)?=\{`[^`]*?[^\s`{}-]\$\{/g;

const src = new URL("../", import.meta.url);

function offenders(source: string): string[] {
  return source.match(TOUCHES_EXPRESSION) ?? [];
}

describe("class names in templates", () => {
  it("finds a class name that touches an expression", () => {
    const open = "$" + "{";
    expect(offenders(`class={\`fixed top-0${open}x}\`}`)).toHaveLength(1);
    expect(offenders(`class={\`fixed top-0 ${open}x}\`}`)).toHaveLength(0);
  });

  it("has a space between each class name and the expression after it", () => {
    const files = readdirSync(src, { recursive: true }).filter(
      (name) => name.endsWith(".tsx") && !name.includes(".test."),
    );
    expect(files.length).toBeGreaterThan(50);
    const found = files.flatMap((name) =>
      offenders(readFileSync(new URL(name, src), "utf8")).map(
        (text) => `${name}: ${text}`,
      ),
    );
    expect(found).toEqual([]);
  });
});

// The client has types without Node, which only its tests in the node project
// can reach. These are the only calls that they make. They read a stylesheet
// that Vitest would otherwise give them blank (see styles/styles.test.ts), and
// the source of the components (see styles/classNames.test.ts).
declare module "node:fs" {
  export function readFileSync(path: URL, encoding: "utf8"): string;
  export function readdirSync(
    path: URL,
    options: { recursive: true },
  ): string[];
}

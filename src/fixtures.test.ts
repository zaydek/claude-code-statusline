// Golden fixtures: every fixture renders byte-for-byte to its expected.txt
// (ANSI stripped) and satisfies every structural invariant with color intact.
//
// Regenerate after an intentional layout change:  bun run bless
// Look before you bless:                          bun run preview

import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { strip } from "./ansi";
import { checkInvariants } from "./invariants";
import { render } from "./render";
import type { Input, Options } from "./types";

const dir = join(import.meta.dir, "..", "fixtures");
const names = readdirSync(dir).sort();

test("the fixture corpus is present", () => expect(names.length).toBeGreaterThan(5));

for (const name of names) {
  const input = JSON.parse(readFileSync(join(dir, name, "input.json"), "utf8")) as Input;
  const opts = JSON.parse(readFileSync(join(dir, name, "options.json"), "utf8")) as Options;

  test(`${name} matches its golden output`, () => {
    const expected = readFileSync(join(dir, name, "expected.txt"), "utf8");
    expect(strip(render(input, opts))).toBe(expected);
  });

  test(`${name} satisfies every structural invariant`, () => {
    expect(checkInvariants(render(input, opts))).toEqual([]);
  });
}

// Renders a fixture (or live stdin) to the terminal so a layout change can be
// looked at before it is blessed into a golden file.
//
//   bun run scripts/preview.ts                 # every fixture
//   bun run scripts/preview.ts opus-fable      # one fixture
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "../src/render";
import { DIM, RESET } from "../src/ansi";

const dir = join(import.meta.dir, "..", "fixtures");
const only = process.argv[2];
for (const name of readdirSync(dir)) {
  if (only && name !== only) continue;
  const input = JSON.parse(readFileSync(join(dir, name, "input.json"), "utf8"));
  const opts = JSON.parse(readFileSync(join(dir, name, "options.json"), "utf8"));
  process.stdout.write(`${DIM}── ${name} ${"─".repeat(Math.max(0, 60 - name.length))}${RESET}\n`);
  process.stdout.write(render(input, opts));
  process.stdout.write("\n");
}

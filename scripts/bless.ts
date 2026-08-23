// Rewrites every fixture's expected.txt from the current renderer.
// Run this only after looking at `bun run preview` and agreeing with what it shows.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { strip } from "../src/ansi";
import { render } from "../src/render";

const dir = join(import.meta.dir, "..", "fixtures");
for (const name of readdirSync(dir)) {
  const input = JSON.parse(readFileSync(join(dir, name, "input.json"), "utf8"));
  const opts = JSON.parse(readFileSync(join(dir, name, "options.json"), "utf8"));
  writeFileSync(join(dir, name, "expected.txt"), strip(render(input, opts)));
  process.stdout.write(`blessed ${name}\n`);
}

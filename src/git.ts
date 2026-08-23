// Pure rendering of the dirty-files footer. Collection lives in collect.ts —
// this module must stay free of subprocesses so render.ts stays pure.
//
//   A src/render.ts          <- up to 5 entries, most recently modified first
//   M src/format.ts             A green, M yellow, D red, R blue, ? dim
//   D archive/old.ts
//   R old.ts → new.ts
//   ... 1,523 more files     <- tail rollup when the repo has more

import { BLUE, DIM, GREEN, RED, RESET, YELLOW } from "./ansi";
import { formatThousands } from "./format";
import type { GitFooter } from "./types";

export const TREE_CAP = 5;

const LETTER_COLOR: Record<string, string> = {
  A: GREEN, M: YELLOW, D: RED, R: BLUE,
};

export function renderGitFooter(g: GitFooter): string[] {
  const shown = g.entries.slice(0, TREE_CAP);
  const lines = shown.map((e) =>
    `${LETTER_COLOR[e.status] ?? DIM}${e.status}${RESET} ${e.path}`);
  const remaining = g.totalFiles - shown.length;
  if (remaining > 0) {
    lines.push(`${DIM}... ${formatThousands(remaining)} more files${RESET}`);
  }
  return lines;
}

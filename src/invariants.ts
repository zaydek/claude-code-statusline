// Structural properties every render must satisfy regardless of input. These
// are the checks that catch the failure modes a golden fixture cannot: color
// bleeding into the user's shell prompt, a render so wide the terminal reflows
// it and destroys every column alignment, a stray BEL that beeps on each tick.
//
// checkInvariants returns violations; an empty array means the render is sound.

import { strip, visibleWidth } from "./ansi";

/** Above this, the terminal lags noticeably on every Claude Code tick. */
export const MAX_OUTPUT_BYTES = 16 * 1024;

/**
 * Per-line visible-width cap. Beyond this the terminal reflows the line onto
 * the next visual row, which breaks every column alignment the renderer just
 * established. Pinned at 200 — wider than any common terminal default
 * (80/120/160/200) — so ordinary renders pass and only catastrophic widths trip.
 */
export const MAX_LINE_COLS = 200;

export type Violation = { rule: string; detail: string };

export function checkInvariants(out: string): Violation[] {
  const v: Violation[] = [];

  // 1. no BEL / NUL — beeps the terminal or truncates in some shells
  if (out.includes("\x07")) v.push({ rule: "no-bel", detail: "output contains BEL (0x07)" });
  if (out.includes("\x00")) v.push({ rule: "no-nul", detail: "output contains NUL (0x00)" });

  // 2. no line may end with color still active — that bleeds into the user's
  //    shell prompt and persists until they clear the terminal. Counting opens
  //    against resets would be wrong: one reset legitimately closes a run of
  //    overriding colors (a bar sets its band color, then dim, then resets
  //    once). What matters is the state at end of line.
  out.split("\n").forEach((line, i) => {
    const codes = line.match(/\x1b\[[0-9;]*m/g);
    if (codes && codes[codes.length - 1] !== "\x1b[0m") {
      v.push({ rule: "sgr-open-at-eol", detail: `line ${i + 1} ends with color active` });
    }
  });

  // 3. bounded length
  const bytes = Buffer.byteLength(out, "utf8");
  if (bytes >= MAX_OUTPUT_BYTES) {
    v.push({ rule: "bounded-length", detail: `${bytes} bytes >= ${MAX_OUTPUT_BYTES}` });
  }

  // 4. ends with exactly one newline
  if (!out.endsWith("\n")) v.push({ rule: "final-newline", detail: "output does not end with \\n" });
  if (out.endsWith("\n\n")) v.push({ rule: "final-newline", detail: "output ends with a blank line" });

  // 5. stripping escapes must not change the line count — catches a stripper
  //    that eats content along with the escapes
  if (out.split("\n").length !== strip(out).split("\n").length) {
    v.push({ rule: "strip-parity", detail: "line count changed after stripping SGR" });
  }

  const lines = strip(out).split("\n").filter((l) => l !== "");

  // 6. no line wide enough to reflow
  for (const line of lines) {
    const w = visibleWidth(line);
    if (w > MAX_LINE_COLS) {
      v.push({ rule: "no-reflow", detail: `line of ${w} cols exceeds ${MAX_LINE_COLS}` });
    }
  }

  // 7. alignment holds for everything LEFT of the reset segment: the label,
  //    bar and percent columns must start at the same offset on every row that
  //    carries a bar. The `(resets ...)` tail that follows is intentionally
  //    ragged — nothing is printed after it, so padding it would buy nothing.
  const barOffsets = new Set(
    lines.filter((l) => l.includes("·")).map((l) => l.indexOf("·")));
  if (barOffsets.size > 1) {
    v.push({ rule: "column-alignment",
             detail: `bar column starts at offsets ${[...barOffsets].join(", ")}` });
  }
  for (const l of lines) {
    if (l.includes(" )")) v.push({ rule: "no-space-before-close", detail: `space before ')': ${l.trim()}` });
  }

  // 8. no trailing whitespace — invisible, but it breaks copy/paste and diffs
  for (const line of lines) {
    if (/\s$/.test(line)) v.push({ rule: "no-trailing-space", detail: `trailing space: ${line}` });
  }

  return v;
}

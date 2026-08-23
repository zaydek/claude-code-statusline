import { RESET, DIM, bandColor } from "./ansi";

/** Glyphs in a bar unless a caller overrides. Matches the original renderer. */
export const DEFAULT_BAR_WIDTH = 10;

/**
 * A width-glyph braille bar: the filled portion in pct's band color, the
 * remainder dim, always closed with a reset so color never bleeds into the
 * user's prompt. pct is clamped to [0, 100].
 *
 * Each color run is emitted only when it has glyphs to paint — a full bar
 * carries no dim escape and an empty one carries no band escape, so the output
 * never contains an escape that colors nothing.
 */
export function bar(pct: number, width: number = DEFAULT_BAR_WIDTH): string {
  const p = Math.max(0, Math.min(100, Math.trunc(pct)));
  const filled = Math.floor((p * width) / 100);
  const empty = width - filled;
  let out = "";
  if (filled > 0) out += bandColor(p) + "⣿".repeat(filled);
  if (empty > 0) out += DIM + "⣿".repeat(empty);
  return out + RESET;
}

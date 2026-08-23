// ANSI color constants, the strip helper tests compare against, and the
// percentage -> band color mapping every bar and percent label shares.

export const RESET = "\x1b[0m";
export const DIM = "\x1b[38;5;240m";
export const GREEN = "\x1b[32m";
export const YELLOW = "\x1b[33m";
export const BLUE = "\x1b[34m";
export const RED = "\x1b[31m";

const SGR = /\x1b\[[0-9;]*m/g;

/** Removes every SGR escape. Golden fixtures are compared post-strip. */
export function strip(s: string): string {
  return s.replace(SGR, "");
}

/** Rune count with SGR escapes removed — the width a terminal actually shows. */
export function visibleWidth(s: string): number {
  return [...strip(s)].length;
}

/** <50 green, <75 yellow, >=75 red. */
export function bandColor(pct: number): string {
  if (pct < 50) return GREEN;
  if (pct < 75) return YELLOW;
  return RED;
}

/** Wraps s in the dim color with a trailing reset. */
export function dim(s: string): string {
  return DIM + s + RESET;
}

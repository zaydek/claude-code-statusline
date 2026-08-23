import { expect, test } from "bun:test";
import { DIM, GREEN, RED, RESET, strip, visibleWidth } from "./ansi";
import { bar } from "./bar";

test("bar is always exactly `width` glyphs wide", () => {
  for (const pct of [0, 1, 33, 50, 99, 100]) {
    expect(visibleWidth(bar(pct, 10))).toBe(10);
    expect(visibleWidth(bar(pct, 24))).toBe(24);
  }
});

test("fill is proportional and floors", () => {
  expect(strip(bar(0, 10))).toBe("⣿".repeat(10));
  expect(bar(35, 10).indexOf(DIM)).toBe(GREEN.length + 3 * "⣿".length);
});

test("out-of-range percentages clamp instead of throwing", () => {
  expect(visibleWidth(bar(-40, 10))).toBe(10);
  expect(visibleWidth(bar(999, 10))).toBe(10);
  expect(bar(999, 10).startsWith(RED)).toBe(true);
});

test("a full bar emits no dim run and an empty bar emits no band run", () => {
  expect(bar(100, 10)).toBe(`${RED}${"⣿".repeat(10)}${RESET}`);
  expect(bar(0, 10)).toBe(`${DIM}${"⣿".repeat(10)}${RESET}`);
});

test("every bar closes its color", () => {
  for (const pct of [0, 20, 60, 100]) expect(bar(pct).endsWith(RESET)).toBe(true);
});

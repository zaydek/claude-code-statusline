import { expect, test } from "bun:test";
import { GREEN, RED, RESET, YELLOW, bandColor, dim, strip, visibleWidth } from "./ansi";

test("band boundaries are <50 green, <75 yellow, >=75 red", () => {
  expect(bandColor(0)).toBe(GREEN);
  expect(bandColor(49)).toBe(GREEN);
  expect(bandColor(50)).toBe(YELLOW);
  expect(bandColor(74)).toBe(YELLOW);
  expect(bandColor(75)).toBe(RED);
  expect(bandColor(100)).toBe(RED);
});

test("strip removes escapes without touching content", () => {
  expect(strip(`${GREEN}43%${RESET}`)).toBe("43%");
  expect(strip("no escapes here")).toBe("no escapes here");
});

test("visibleWidth counts braille glyphs as one column each", () => {
  expect(visibleWidth(`${GREEN}⣿⣿⣿${RESET}`)).toBe(3);
});

test("dim always closes", () => expect(dim("x").endsWith(RESET)).toBe(true));

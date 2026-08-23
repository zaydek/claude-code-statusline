import { expect, test } from "bun:test";
import { DIM, GREEN, RESET } from "./ansi";
import { MAX_LINE_COLS, checkInvariants } from "./invariants";

const rules = (s: string) => checkInvariants(s).map((v) => v.rule);

test("a well-formed render has no violations", () => {
  expect(checkInvariants(`${GREEN}ok${RESET}\n`)).toEqual([]);
});

test("color left open at end of line is caught — it bleeds into the prompt", () => {
  expect(rules(`${GREEN}oops\n`)).toContain("sgr-open-at-eol");
  // one reset legitimately closing several overriding colors is NOT a violation
  expect(rules(`${GREEN}fill${DIM}rest${RESET}\n`)).toEqual([]);
});

test("control characters that beep or truncate are caught", () => {
  expect(rules("beep\x07\n")).toContain("no-bel");
  expect(rules("nul\x00\n")).toContain("no-nul");
});

test("a missing or doubled trailing newline is caught", () => {
  expect(rules("no newline")).toContain("final-newline");
  expect(rules("blank line after\n\n")).toContain("final-newline");
});

test("a line wide enough to reflow is caught", () => {
  expect(rules("x".repeat(MAX_LINE_COLS) + "\n")).toEqual([]);
  expect(rules("x".repeat(MAX_LINE_COLS + 1) + "\n")).toContain("no-reflow");
});

test("an over-long render is caught before it makes every tick lag", () => {
  expect(rules("x\n".repeat(20_000))).toContain("bounded-length");
});

test("misaligned bar columns are caught", () => {
  expect(rules("a  · x\nbb · x\n")).toEqual([]);
  expect(rules("a · x\nbb · x\n")).toContain("column-alignment");
});

test("trailing whitespace is caught", () => {
  expect(rules("trailing \n")).toContain("no-trailing-space");
});

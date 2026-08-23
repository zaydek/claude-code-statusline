import { expect, test } from "bun:test";
import { formatDate, formatThousands, humanizeContext,
         maxWidth, padEnd, until } from "./format";

const TZ = "America/Los_Angeles";
const AUG23 = Date.parse("2026-08-24T02:09:00Z") / 1000;  // Aug 23, 7:09 PM PT
const SEP5  = Date.parse("2026-09-05T16:05:00Z") / 1000;  // Sep  5, 9:05 AM PT
const SEP12 = Date.parse("2026-09-12T02:30:00Z") / 1000;  // Sep 11, 7:30 PM PT

test("context sizes render uppercase, with a decimal only when needed", () => {
  expect(humanizeContext(200_000)).toBe("200K");
  expect(humanizeContext(1_000_000)).toBe("1M");
  expect(humanizeContext(1_500_000)).toBe("1.5M");
  expect(humanizeContext(500)).toBe("500");
});

test("dates render in the requested zone, not the machine's", () => {
  expect(formatDate(AUG23, "America/Los_Angeles")).toBe("Aug 23 Sun 7:09 PM");
  expect(formatDate(AUG23, "UTC")).toBe("Aug 24 Mon 2:09 AM");
  expect(formatDate(0, TZ)).toBe("");
});

test("dates are rendered unpadded — the reset tail is deliberately ragged", () => {
  expect(formatDate(SEP5, TZ)).toBe("Sep 5 Sat 9:05 AM");
  expect(formatDate(SEP12, TZ)).toBe("Sep 11 Fri 7:30 PM");
});

test("countdowns spell out two units, largest first, with correct plurals", () => {
  const t = 1_000_000;
  expect(until(t + 5 * 86400 + 9 * 3600, t)).toBe("5 days 9 hours");
  expect(until(t + 86400 + 3600, t)).toBe("1 day 1 hour");
  expect(until(t + 3 * 3600 + 39 * 60, t)).toBe("3 hours 39 minutes");
  expect(until(t + 60, t)).toBe("1 minute");
  expect(until(t + 14 * 60, t)).toBe("14 minutes");
  expect(until(t, t)).toBe("now");
  expect(until(t - 500, t)).toBe("now");
});

test("padEnd and maxWidth measure visible width, not byte length", () => {
  expect(padEnd("ab", 5)).toBe("ab   ");
  expect(padEnd("abcdef", 3)).toBe("abcdef");
  expect(maxWidth(["a", "abc", "ab"])).toBe(3);
});

test("thousands separators", () => {
  expect(formatThousands(151)).toBe("151");
  expect(formatThousands(1523)).toBe("1,523");
  expect(formatThousands(1_500_000)).toBe("1,500,000");
  expect(formatThousands(-1500)).toBe("-1,500");
});

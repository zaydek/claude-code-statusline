import { expect, test } from "bun:test";
import { strip, visibleWidth } from "./ansi";
import { agentLabel, buildRows, render } from "./render";
import type { Input, Options } from "./types";

const TZ = "America/Los_Angeles";
const NOW = Date.parse("2026-08-23T22:20:00Z") / 1000;
const D = Date.parse("2026-08-24T02:09:00Z") / 1000;
const W = Date.parse("2026-08-29T04:00:00Z") / 1000;

const input: Input = {
  model: { display_name: "Opus 5 (1M context)" },
  effort: { level: "high" },
  context_window: { context_window_size: 1_000_000, used_percentage: 8 },
  rate_limits: {
    five_hour: { used_percentage: 43, resets_at: D },
    seven_day: { used_percentage: 35, resets_at: W },
  },
};

const opts = (over: Partial<Options> = {}): Options => ({
  now: NOW, timeZone: TZ,
  account: { email: "operator@example.com", tier: "5x" },
  scoped: [], extraUsage: null, gitFooter: null,
  ...over,
});

test("context size is derived from context_window_size, not the display name", () => {
  expect(agentLabel(input).plain).toBe("Opus 5 1M (high effort)");
  // the harness omits the paren for some models — same output either way
  expect(agentLabel({ ...input, model: { display_name: "Opus 5" } }).plain)
    .toBe("Opus 5 1M (high effort)");
  // and a wrong baked-in size loses to the real number
  expect(agentLabel({ ...input, model: { display_name: "Opus 5 (200k context)" } }).plain)
    .toBe("Opus 5 1M (high effort)");
});

test("a model without an effort level renders no effort suffix", () => {
  const { plain } = agentLabel({ ...input, effort: undefined });
  expect(plain).toBe("Opus 5 1M");
});

test("rows appear in concern order: agent, daily, weekly, scoped", () => {
  const rows = buildRows(input, opts({
    scoped: [{ displayName: "Fable", percent: 33, resetsAt: W }],
  }));
  expect(rows.map((r) => r.plain)).toEqual([
    "Opus 5 1M (high effort)", "Daily", "Weekly (all models)", "Weekly (Fable)",
  ]);
});

test("percentages round half-up, matching the harness's own display", () => {
  const rows = buildRows({ ...input,
    context_window: { context_window_size: 1_000_000, used_percentage: 8.5 } }, opts());
  expect(rows[0]!.pct).toBe(9);
});

test("a session with no rate_limits renders only account and agent", () => {
  const out = strip(render({ ...input, rate_limits: undefined }, opts()));
  expect(out.split("\n").filter(Boolean)).toHaveLength(2);
  expect(out).not.toContain("Daily");
});

test("no account means no account row, and the rest still renders", () => {
  const out = strip(render(input, opts({ account: null })));
  expect(out).not.toContain("@");
  expect(out).toContain("Daily");
});

test("bar and percent columns line up across every row", () => {
  const out = strip(render(input, opts({
    scoped: [{ displayName: "Fable", percent: 33, resetsAt: W }],
  })));
  const offsets = out.split("\n").filter((l) => l.includes("·")).map((l) => l.indexOf("·"));
  expect(new Set(offsets).size).toBe(1);
});

test("scoped rows need no layout change as models are added", () => {
  const out = strip(render(input, opts({ scoped: [
    { displayName: "Fable", percent: 33, resetsAt: W },
    { displayName: "Opus", percent: 71, resetsAt: W },
  ] })));
  expect(out).toContain("Weekly (Fable)");
  expect(out).toContain("Weekly (Opus)");
});

test("the credits row renders spend, not just a percentage", () => {
  const out = strip(render(input, opts({ extraUsage: {
    isEnabled: false, usedCredits: 4810, monthlyLimit: 5000,
    utilization: 96.2, currency: "USD", disabledReason: "out_of_credits",
  } })));
  expect(out).toContain("Usage credits");
  expect(out).toContain("($48.10 / $50.00; out_of_credits)");
});

test("output ends with exactly one newline", () => {
  const out = render(input, opts());
  expect(out.endsWith("\n")).toBe(true);
  expect(out.endsWith("\n\n")).toBe(false);
});

test("reset tails carry both the wall-clock time and the countdown", () => {
  const out = strip(render(input, opts()));
  expect(out).toContain("(resets Aug 23 Sun 7:09 PM; 3 hours 49 minutes)");
});

test("timeZone comes from Options, so a render is machine-independent", () => {
  const utc = strip(render(input, opts({ timeZone: "UTC" })));
  expect(utc).toContain("(resets Aug 24 Mon 2:09 AM;");
});

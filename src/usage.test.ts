import { expect, test } from "bun:test";
import { parseExtraUsage, parseScoped } from "./usage";

// Shape captured from a real GET /api/oauth/usage response.
const payload = {
  five_hour: { utilization: 41, resets_at: "2026-08-23T22:09:59.605537+00:00" },
  seven_day: { utilization: 33, resets_at: "2026-08-29T03:59:59.605561+00:00" },
  extra_usage: { is_enabled: false, monthly_limit: 5000, used_credits: 4810,
                 utilization: 96.2, currency: "USD", disabled_reason: "out_of_credits" },
  limits: [
    { kind: "session", group: "session", percent: 41, resets_at: "2026-08-23T22:09:59+00:00",
      scope: null },
    { kind: "weekly_all", group: "weekly", percent: 33, resets_at: "2026-08-29T03:59:59+00:00",
      scope: null },
    { kind: "weekly_scoped", group: "weekly", percent: 31, resets_at: "2026-08-29T03:59:59+00:00",
      scope: { model: { id: null, display_name: "Fable" }, surface: null } },
  ],
};

test("only model-scoped weekly windows become rows", () => {
  const scoped = parseScoped(payload);
  expect(scoped).toHaveLength(1);
  expect(scoped[0]!.displayName).toBe("Fable");
  expect(scoped[0]!.percent).toBe(31);
  expect(scoped[0]!.resetsAt).toBe(Date.parse("2026-08-29T03:59:59Z") / 1000);
});

test("a scoped window with no usable reset is dropped rather than shown as epoch 0", () => {
  expect(parseScoped({ limits: [
    { kind: "weekly_scoped", percent: 10, resets_at: null,
      scope: { model: { display_name: "Fable" } } }] })).toEqual([]);
});

test("a payload with no limits array does not throw", () => {
  expect(parseScoped({})).toEqual([]);
  expect(parseScoped(null)).toEqual([]);
  expect(parseScoped({ limits: "not an array" })).toEqual([]);
});

test("credits are carried through in minor units, with the disabled reason", () => {
  const e = parseExtraUsage(payload)!;
  expect(e.usedCredits).toBe(4810);
  expect(e.monthlyLimit).toBe(5000);
  expect(e.isEnabled).toBe(false);
  expect(e.disabledReason).toBe("out_of_credits");
});

test("absent extra_usage is null, not a zeroed object", () => {
  expect(parseExtraUsage({})).toBeNull();
});

test("an unfamiliar limit kind is ignored — new server rows must not crash a tick", () => {
  expect(parseScoped({ limits: [{ kind: "quarterly_scoped", percent: 5,
    resets_at: "2026-08-29T03:59:59+00:00", scope: { model: { display_name: "X" } } }] }))
    .toEqual([]);
});

import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DISCARD_TTL_SECONDS, REFRESH_TTL_SECONDS, readAccount, readUsageCache,
         resolveTimeZone, tierLabel, usageCachePath } from "./collect";
import type { UsageCache } from "./types";

const dir = mkdtempSync(join(tmpdir(), "statusline-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function claudeJson(body: unknown): string {
  const p = join(dir, `claude-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(p, JSON.stringify(body));
  return p;
}

test("plan tier is read off the rate-limit tier string", () => {
  expect(tierLabel("default_claude_max_5x", "max")).toBe("5x");
  expect(tierLabel("default_claude_max_20x", "max")).toBe("20x");
  expect(tierLabel("something_unrecognized", "pro")).toBe("pro");
  expect(tierLabel("", "")).toBe("?");
});

test("the live account comes from ~/.claude.json, which login rewrites", () => {
  const p = claudeJson({ oauthAccount: {
    emailAddress: "a@example.com", organizationRateLimitTier: "default_claude_max_20x" } });
  expect(readAccount(p)).toEqual({ email: "a@example.com", tier: "20x" });
});

test("a logged-out or unreadable file yields no account rather than throwing", () => {
  expect(readAccount(claudeJson({}))).toBeNull();
  expect(readAccount(claudeJson({ oauthAccount: { emailAddress: "" } }))).toBeNull();
  expect(readAccount(join(dir, "does-not-exist.json"))).toBeNull();
});

test("cache paths are per-account, so two logins never share a file", () => {
  expect(usageCachePath("a@example.com")).not.toBe(usageCachePath("b@example.com"));
  expect(usageCachePath("a+tag@example.com")).toMatch(/statusline-usage-a_tag_example\.com\.json$/);
});

test("a cache written by a different account is refused, not displayed", () => {
  // This is the multi-account guard: after a logout/login the stale file must
  // never render one account's numbers under the other account's name.
  const now = 1_800_000_000;
  const cache: UsageCache = { version: 1, email: "other@example.com", fetchedAt: now,
                              scoped: [], extraUsage: null };
  const path = usageCachePath("mine@example.com");
  writeFileSync(path, JSON.stringify(cache));
  try {
    expect(readUsageCache("mine@example.com", now).state).toBe("wrong-account");
  } finally {
    rmSync(path, { force: true });
  }
});

test("cache freshness has two thresholds: refresh, then discard", () => {
  const now = 1_800_000_000;
  const email = "ttl@example.com";
  const path = usageCachePath(email);
  const write = (fetchedAt: number) => writeFileSync(path, JSON.stringify(
    { version: 1, email, fetchedAt, scoped: [], extraUsage: null } satisfies UsageCache));
  try {
    write(now);
    expect(readUsageCache(email, now)).toMatchObject({ state: "ok", stale: false });
    write(now - REFRESH_TTL_SECONDS - 1);
    expect(readUsageCache(email, now)).toMatchObject({ state: "ok", stale: true });
    write(now - DISCARD_TTL_SECONDS - 1);
    expect(readUsageCache(email, now).state).toBe("expired");
  } finally {
    rmSync(path, { force: true });
  }
});

test("a missing cache reports missing, not a crash", () => {
  expect(readUsageCache("nobody-has-this@example.com", 0).state).toBe("missing");
});

test("STATUSLINE_TZ overrides the machine zone", () => {
  expect(resolveTimeZone({ STATUSLINE_TZ: "Asia/Tokyo" })).toBe("Asia/Tokyo");
  expect(resolveTimeZone({})).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
});

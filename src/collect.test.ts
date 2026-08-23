import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DISCARD_TTL_SECONDS, REFRESH_TTL_SECONDS, claudeDir, globalConfigPath,
         readAccount, readUsageCache, resolveTimeZone, tierLabel,
         usageCachePath } from "./collect";
import type { UsageCache } from "./types";

// Every path in this file is scoped to a temp directory. A test must never
// write into a real ~/.claude — that is what broke CI, where it does not exist.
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
  expect(usageCachePath("a@example.com", dir)).not.toBe(usageCachePath("b@example.com", dir));
  expect(usageCachePath("a+tag@example.com", dir))
    .toMatch(/statusline-usage-a_tag_example\.com\.json$/);
});

test("CLAUDE_CONFIG_DIR relocates the config directory", () => {
  expect(claudeDir({ CLAUDE_CONFIG_DIR: "/somewhere/else" })).toBe("/somewhere/else");
  expect(claudeDir({})).toMatch(/\.claude$/);
});

test("the account file falls back to .claude.json beside the config dir", () => {
  // No `.config.json` exists under a fresh temp dir, so resolution falls through.
  expect(globalConfigPath({ CLAUDE_CONFIG_DIR: dir })).toBe(join(dir, ".claude.json"));
});

test("a cache written by a different account is refused, not displayed", () => {
  // This is the multi-account guard: after a logout/login the stale file must
  // never render one account's numbers under the other account's name.
  const now = 1_800_000_000;
  const cache: UsageCache = { version: 1, email: "other@example.com", fetchedAt: now,
                              scoped: [], extraUsage: null };
  writeFileSync(usageCachePath("mine@example.com", dir), JSON.stringify(cache));
  expect(readUsageCache("mine@example.com", now, dir).state).toBe("wrong-account");
});

test("cache freshness has two thresholds: refresh, then discard", () => {
  const now = 1_800_000_000;
  const email = "ttl@example.com";
  const write = (fetchedAt: number) => writeFileSync(usageCachePath(email, dir), JSON.stringify(
    { version: 1, email, fetchedAt, scoped: [], extraUsage: null } satisfies UsageCache));

  write(now);
  expect(readUsageCache(email, now, dir)).toMatchObject({ state: "ok", stale: false });
  write(now - REFRESH_TTL_SECONDS - 1);
  expect(readUsageCache(email, now, dir)).toMatchObject({ state: "ok", stale: true });
  write(now - DISCARD_TTL_SECONDS - 1);
  expect(readUsageCache(email, now, dir).state).toBe("expired");
});

test("a missing cache reports missing, not a crash", () => {
  expect(readUsageCache("nobody-has-this@example.com", 0, dir).state).toBe("missing");
});

test("STATUSLINE_TZ overrides the machine zone", () => {
  expect(resolveTimeZone({ STATUSLINE_TZ: "Asia/Tokyo" })).toBe("Asia/Tokyo");
  expect(resolveTimeZone({})).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
});

// Every read the synchronous tick path performs. Nothing here blocks on the
// network: the usage endpoint is fetched by the async refresh path (usage.ts)
// and reaches us only through a cache file.

import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Account, GitEntry, GitFooter, UsageCache } from "./types";

/**
 * Claude Code's config directory. `CLAUDE_CONFIG_DIR` relocates it wholesale,
 * so honouring it is what makes this work for anyone who has set it — and it is
 * what lets the tests point at a temp directory instead of writing into a real
 * `~/.claude`.
 */
export function claudeDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
}

/**
 * The global config file that holds `oauthAccount`.
 *
 * Mirrors Claude Code's own resolution: `<configDir>/.config.json` when that
 * exists, otherwise `.claude.json` beside the config dir — which is
 * `$CLAUDE_CONFIG_DIR/.claude.json` when set and `~/.claude.json` when not.
 */
export function globalConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const scoped = join(claudeDir(env), ".config.json");
  if (existsSync(scoped)) return scoped;
  return join(env.CLAUDE_CONFIG_DIR || homedir(), ".claude.json");
}

/** Older than this, the tick path kicks off a background refresh. */
export const REFRESH_TTL_SECONDS = 120;

/** Older than this, the cache is treated as unusable and its rows disappear.
 *  Showing a day-old weekly percentage as if it were current is worse than
 *  showing nothing. */
export const DISCARD_TTL_SECONDS = 6 * 60 * 60;

/** `default_claude_max_5x` -> `5x`. Falls back to the plan name. */
export function tierLabel(rateLimitTier: string, subscriptionType: string): string {
  for (const suffix of ["20x", "5x"]) {
    if (rateLimitTier.endsWith(`_${suffix}`)) return suffix;
  }
  return (subscriptionType || "?").toLowerCase();
}

/**
 * Who this session is authenticated as.
 *
 * Read from `~/.claude.json`, which Claude Code rewrites on every login and
 * logout — so on a multi-account workflow this always names the account that
 * is live right now. This replaced shelling out to `claude auth status`, which
 * spawned the 325MB CLI on every tick and cost ~425ms.
 */
export function readAccount(claudeJsonPath = globalConfigPath()): Account | null {
  try {
    const raw = JSON.parse(readFileSync(claudeJsonPath, "utf8"));
    const acct = raw?.oauthAccount;
    const email = acct?.emailAddress;
    if (typeof email !== "string" || email === "") return null;
    return {
      email,
      tier: tierLabel(
        acct?.organizationRateLimitTier ?? acct?.userRateLimitTier ?? "",
        raw?.subscriptionType ?? acct?.organizationType ?? "",
      ),
    };
  } catch {
    return null;
  }
}

/** Cache path for one account. Keyed by email so switching accounts can never
 *  render one account's numbers under another's name. */
export function usageCachePath(email: string, dir = claudeDir()): string {
  const safe = email.replace(/[^A-Za-z0-9._-]/g, "_");
  return join(dir, `.statusline-usage-${safe}.json`);
}

export type CacheRead =
  | { state: "ok"; cache: UsageCache; stale: boolean }
  | { state: "missing" }
  | { state: "expired" }
  | { state: "wrong-account" };

/**
 * Reads one account's usage cache.
 *
 * The stored email is re-checked against the live account. A mismatch means the
 * file belongs to a different login and is refused outright — this is the guard
 * that keeps account A's Fable percentage from appearing under account B's name
 * after a logout/login cycle.
 */
export function readUsageCache(email: string, now: number, dir = claudeDir()): CacheRead {
  const path = usageCachePath(email, dir);
  if (!existsSync(path)) return { state: "missing" };
  try {
    const cache = JSON.parse(readFileSync(path, "utf8")) as UsageCache;
    if (cache.version !== 1 || cache.email !== email) return { state: "wrong-account" };
    const age = now - cache.fetchedAt;
    if (age > DISCARD_TTL_SECONDS) return { state: "expired" };
    return { state: "ok", cache, stale: age > REFRESH_TTL_SECONDS };
  } catch {
    return { state: "missing" };
  }
}

/** The zone reset timestamps are rendered in. Override with STATUSLINE_TZ. */
export function resolveTimeZone(env: NodeJS.ProcessEnv = process.env): string {
  return env.STATUSLINE_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** Dirty working tree, newest first. Returns null outside a git repo. */
export function collectGitFooter(cwd = process.cwd()): GitFooter | null {
  const top = Bun.spawnSync(["git", "rev-parse", "--show-toplevel"], { cwd });
  if (top.exitCode !== 0) return null;
  const root = top.stdout.toString().trim();

  const status = Bun.spawnSync(["git", "status", "--short", "-uall"], { cwd: root });
  if (status.exitCode !== 0) return null;

  const entries: Array<GitEntry & { mtime: number }> = [];
  for (const line of status.stdout.toString().split("\n")) {
    if (line.length < 4) continue;
    const code = line.slice(0, 2);
    const rest = line.slice(3);
    let status_: GitEntry["status"] = "?";
    if (code.includes("R")) status_ = "R";
    else if (code.includes("D")) status_ = "D";
    else if (code.includes("A") || code === "??") status_ = "A";
    else if (code.includes("M")) status_ = "M";
    const path = status_ === "R" ? rest.replace(" -> ", " → ") : rest;
    const probe = status_ === "R" ? rest.split(" -> ")[1] ?? rest : rest;
    let mtime = 0;
    try { mtime = statSync(join(root, probe)).mtimeMs; } catch { /* deleted */ }
    entries.push({ status: status_, path, mtime });
  }
  entries.sort((a, b) => b.mtime - a.mtime);
  return { totalFiles: entries.length, entries: entries.map(({ status, path }) => ({ status, path })) };
}

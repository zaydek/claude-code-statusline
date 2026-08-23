// The asynchronous refresh path: read the OAuth token, call the usage
// endpoint, write the cache the tick path reads. Runs detached, never on the
// render path, and is allowed to be slow or to fail.
//
// GET https://api.anthropic.com/api/oauth/usage is UNDOCUMENTED. It is what
// Claude Code's own /usage panel calls. It can change without notice; every
// failure here degrades to "the Weekly rows do not render", never to a broken
// statusline.

import { appendFileSync, closeSync, existsSync, openSync, readFileSync,
         renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { CLAUDE_DIR, usageCachePath } from "./collect";
import type { ExtraUsage, ScopedLimit, UsageCache } from "./types";

export const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const LOG_PATH = join(CLAUDE_DIR, "statusline-refresh.log");
const LOG_MAX_BYTES = 256 * 1024;
const LOCK_STALE_SECONDS = 60;

/** Appends one line to the refresh log, truncating it if it has grown large.
 *  Every refresh outcome is logged so a silently missing row is explainable. */
export function log(message: string): void {
  try {
    if (existsSync(LOG_PATH) && statSync(LOG_PATH).size > LOG_MAX_BYTES) rmSync(LOG_PATH);
    appendFileSync(LOG_PATH, `${new Date().toISOString()} ${message}\n`);
  } catch { /* logging must never break the caller */ }
}

/**
 * The OAuth access token, tried in the order Claude Code itself uses:
 *
 *   1. $CLAUDE_CODE_HOST_CREDS_FILE  — explicit override
 *   2. ~/.claude/.credentials.json   — the file-backed store (Linux, headless)
 *   3. macOS Keychain               — the default on this platform
 *
 * Returns null when no store yields a token; the caller logs and gives up.
 */
export function readAccessToken(): string | null {
  const fromFile = (path: string): string | null => {
    try {
      const raw = JSON.parse(readFileSync(path, "utf8"));
      return raw?.claudeAiOauth?.accessToken ?? null;
    } catch { return null; }
  };

  const override = process.env.CLAUDE_CODE_HOST_CREDS_FILE;
  if (override) {
    const t = fromFile(override);
    if (t) return t;
  }
  const credsFile = join(homedir(), ".claude", ".credentials.json");
  if (existsSync(credsFile)) {
    const t = fromFile(credsFile);
    if (t) return t;
  }
  if (process.platform === "darwin") {
    const out = Bun.spawnSync(
      ["security", "find-generic-password", "-s", "Claude Code-credentials", "-w"]);
    if (out.exitCode === 0) {
      try {
        return JSON.parse(out.stdout.toString())?.claudeAiOauth?.accessToken ?? null;
      } catch { return null; }
    }
  }
  return null;
}

function isoToEpoch(s: unknown): number {
  if (typeof s !== "string" || s === "") return 0;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000);
}

/** Extracts the model-scoped weekly windows — the `Weekly (Fable)` rows. */
export function parseScoped(payload: any): ScopedLimit[] {
  const limits = Array.isArray(payload?.limits) ? payload.limits : [];
  return limits
    .filter((l: any) => l?.kind === "weekly_scoped" && l?.scope?.model?.display_name)
    .map((l: any) => ({
      displayName: String(l.scope.model.display_name),
      percent: Number(l.percent ?? 0),
      resetsAt: isoToEpoch(l.resets_at),
    }))
    .filter((s: ScopedLimit) => s.resetsAt > 0);
}

export function parseExtraUsage(payload: any): ExtraUsage | null {
  const e = payload?.extra_usage;
  if (!e || typeof e !== "object") return null;
  return {
    isEnabled: Boolean(e.is_enabled),
    usedCredits: e.used_credits ?? null,
    monthlyLimit: e.monthly_limit ?? null,
    utilization: e.utilization ?? null,
    currency: e.currency ?? "USD",
    disabledReason: e.disabled_reason ?? null,
  };
}

/** Single-flight guard so N concurrent sessions issue one request, not N. */
function acquireLock(path: string): number | null {
  const tryOpen = (): number | null => {
    try { return openSync(path, "wx"); } catch { return null; }
  };
  const fd = tryOpen();
  if (fd !== null) return fd;
  try {
    const ageSeconds = (Date.now() - statSync(path).mtimeMs) / 1000;
    if (ageSeconds > LOCK_STALE_SECONDS) {
      rmSync(path, { force: true });
      return tryOpen();
    }
  } catch { /* lock vanished between calls; fall through */ }
  return null;
}

/**
 * Fetches usage for `email` and writes its cache. Returns true when the cache
 * was written. Never throws.
 */
export async function refresh(email: string, timeoutMs = 10_000): Promise<boolean> {
  const cachePath = usageCachePath(email);
  const lockPath = `${cachePath}.lock`;
  const fd = acquireLock(lockPath);
  if (fd === null) { log(`refresh ${email}: another refresh holds the lock, skipping`); return false; }

  try {
    const token = readAccessToken();
    if (!token) { log(`refresh ${email}: no access token in any credential store`); return false; }

    const res = await fetch(USAGE_URL, {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      // 401 means the token rotated or the account logged out. Leaving the
      // existing cache in place lets the tick path serve stale-but-real numbers
      // until the next successful refresh.
      log(`refresh ${email}: HTTP ${res.status}, keeping any existing cache`);
      return false;
    }
    const payload = await res.json();
    const cache: UsageCache = {
      version: 1,
      email,
      fetchedAt: Math.floor(Date.now() / 1000),
      scoped: parseScoped(payload),
      extraUsage: parseExtraUsage(payload),
    };
    // Atomic replace so a tick reading mid-write never sees a truncated file.
    const tmp = `${cachePath}.tmp`;
    writeFileSync(tmp, JSON.stringify(cache, null, 2), { mode: 0o600 });
    renameSync(tmp, cachePath);
    log(`refresh ${email}: ok, ${cache.scoped.length} scoped limit(s) ` +
        `[${cache.scoped.map((s) => `${s.displayName} ${Math.round(s.percent)}%`).join(", ")}]`);
    return true;
  } catch (err) {
    log(`refresh ${email}: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`);
    return false;
  } finally {
    try { closeSync(fd); } catch { /* already closed */ }
    rmSync(lockPath, { force: true });
  }
}

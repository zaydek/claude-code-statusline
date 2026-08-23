// Every shape that crosses a boundary: the harness stdin contract, the
// on-disk usage cache, and the Options bag the pure renderer consumes.

/** One rate-limit window as the harness reports it. */
export type Bucket = { used_percentage: number; resets_at: number };

/**
 * The JSON Claude Code writes to our stdin every tick. Every field is
 * optional in practice — a fresh session omits usage and rate_limits, and
 * API-key / Bedrock / Vertex sessions never send rate_limits at all.
 *
 * Only the fields this renderer reads are declared. The harness sends more
 * (workspace, cost, pr, worktree, vim, ...); adding one here is the only
 * change needed to start using it.
 */
export type Input = {
  model?: { id?: string; display_name?: string };
  effort?: { level?: string };
  context_window?: {
    context_window_size?: number;
    used_percentage?: number | null;
  };
  rate_limits?: {
    five_hour?: Bucket | null;
    seven_day?: Bucket | null;
  };
};

/** A model-scoped weekly window — the `Weekly (Fable)` row. */
export type ScopedLimit = {
  displayName: string;
  percent: number;
  resetsAt: number; // epoch seconds
};

/** Usage-credit spend, from extra_usage on the usage endpoint. */
export type ExtraUsage = {
  isEnabled: boolean;
  usedCredits: number | null;  // minor units (cents)
  monthlyLimit: number | null; // minor units (cents)
  utilization: number | null;
  currency: string;
  disabledReason: string | null;
};

/**
 * `~/.claude/.statusline-usage-<sanitized-email>.json`, written by the async
 * refresh path and read by the tick path.
 *
 * `email` is stored and re-checked on read: it is the guard that stops one
 * account's numbers rendering under another account's name after a logout /
 * login. A cache whose email does not match the live account is discarded,
 * never displayed.
 */
export type UsageCache = {
  version: 1;
  email: string;
  fetchedAt: number; // epoch seconds
  scoped: ScopedLimit[];
  extraUsage: ExtraUsage | null;
};

/** Who this session is authenticated as, from ~/.claude.json. */
export type Account = { email: string; tier: string };

/** One line of the git footer. */
export type GitEntry = { status: "A" | "M" | "D" | "R" | "?"; path: string };
export type GitFooter = { totalFiles: number; entries: GitEntry[] };

/** Everything the pure renderer needs that does not come from stdin. */
export type Options = {
  now: number;       // epoch seconds, injectable for tests
  timeZone: string;  // IANA zone; fixtures pin this for determinism
  account: Account | null;
  scoped: ScopedLimit[];
  extraUsage: ExtraUsage | null;
  gitFooter: GitFooter | null;
  barWidth?: number;
};

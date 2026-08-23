// The pure renderer: Input + Options -> ANSI string. No filesystem, no
// network, no subprocesses, no wall-clock reads. `now` and `timeZone` arrive
// through Options so every fixture renders identically on every machine.
//
// Layout — one concern per row:
//
//   operator@example.com (5x)          who + plan tier
//   Opus 5 1M (high effort)  · ⣿⣿ 8%           the agent + its context window
//   Daily                    · ⣿⣿ 43% (...)    the 5-hour session window
//   Weekly (all models)      · ⣿⣿ 35% (...)    the 7-day window, unscoped
//   Weekly (Fable)           · ⣿⣿ 33% (...)    one row per model-scoped window

import { DIM, RESET, bandColor, dim, visibleWidth } from "./ansi";
import { DEFAULT_BAR_WIDTH, bar } from "./bar";
import { formatDate, humanizeContext, maxWidth, padEnd, until } from "./format";
import { renderGitFooter } from "./git";
import type { Input, Options } from "./types";

/** A row that carries a bar: a label, a percentage, and an optional reset. */
type Row = {
  plain: string;   // uncolored label, for column math
  colored: string; // label as displayed
  pct: number;
  resetsAt: number; // 0 = no reset segment (the agent row)
};

/**
 * "Opus 5 1M (high effort)".
 *
 * The context size is always derived from `context_window_size`, never trusted
 * from `display_name` — the harness bakes `(1M context)` into the name for some
 * models and omits it entirely for others. Any baked-in suffix is stripped and
 * re-synthesized so every model renders the same way.
 */
export function agentLabel(input: Input): { plain: string; colored: string } {
  let name = input.model?.display_name ?? "unknown";
  if (name.includes("context)")) name = name.slice(0, name.lastIndexOf("(")).trimEnd();
  const size = input.context_window?.context_window_size ?? 0;
  const plainBase = size > 0 ? `${name} ${humanizeContext(size)}` : name;
  const effort = input.effort?.level;
  if (!effort) return { plain: plainBase, colored: plainBase };
  return {
    plain: `${plainBase} (${effort} effort)`,
    colored: `${plainBase} ${dim(`(${effort} effort)`)}`,
  };
}

function roundPct(v: number | null | undefined): number {
  if (v === null || v === undefined || Number.isNaN(v)) return 0;
  return Math.trunc(v >= 0 ? v + 0.5 : v - 0.5);
}

/** Builds every bar-carrying row in display order. Exported for tests. */
export function buildRows(input: Input, opts: Options): Row[] {
  const agent = agentLabel(input);
  const rows: Row[] = [{
    plain: agent.plain,
    colored: agent.colored,
    pct: roundPct(input.context_window?.used_percentage),
    resetsAt: 0,
  }];

  const five = input.rate_limits?.five_hour;
  if (five) {
    rows.push({ plain: "Daily", colored: "Daily", pct: roundPct(five.used_percentage),
                resetsAt: five.resets_at });
  }
  const seven = input.rate_limits?.seven_day;
  if (seven) {
    rows.push(scopedRow("all models", roundPct(seven.used_percentage), seven.resets_at));
  }
  for (const s of opts.scoped) {
    rows.push(scopedRow(s.displayName, roundPct(s.percent), s.resetsAt));
  }
  if (opts.extraUsage && opts.extraUsage.utilization !== null) {
    rows.push({ plain: "Usage credits", colored: "Usage credits",
                pct: roundPct(opts.extraUsage.utilization), resetsAt: 0 });
  }
  return rows;
}

/** `Weekly` bright, `(all models)` / `(Fable)` dim — same class as `(5x)`. */
function scopedRow(scope: string, pct: number, resetsAt: number): Row {
  return {
    plain: `Weekly (${scope})`,
    colored: `Weekly ${dim(`(${scope})`)}`,
    pct, resetsAt,
  };
}

/** Formats the credits tail: `($48.10 / $50.00; out_of_credits)`. */
function creditsTail(opts: Options): string {
  const e = opts.extraUsage!;
  const money = (minor: number | null) =>
    minor === null ? "—" : `$${(minor / 100).toLocaleString("en-US",
      { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const state = e.isEnabled ? "on" : (e.disabledReason ?? "off");
  return `(${money(e.usedCredits)} / ${money(e.monthlyLimit)}; ${state})`;
}

/** Input + Options -> the full multi-line ANSI string, one trailing newline. */
export function render(input: Input, opts: Options): string {
  const barWidth = opts.barWidth ?? DEFAULT_BAR_WIDTH;
  const rows = buildRows(input, opts);

  const labelW = maxWidth(rows.map((r) => r.plain));
  const pctW = maxWidth(rows.map((r) => `${r.pct}`));

  const out: string[] = [];
  if (opts.account) {
    out.push(`${opts.account.email} ${dim(`(${opts.account.tier})`)}`);
  }
  for (const r of rows) {
    const pctStr = `${r.pct}`.padStart(pctW);
    let line = `${padEnd(r.colored, labelW)} ${dim("·")} ${bar(r.pct, barWidth)} ` +
               `${bandColor(r.pct)}${pctStr}%${RESET}`;
    if (r.resetsAt > 0) {
      line += ` ${dim(`(resets ${formatDate(r.resetsAt, opts.timeZone)}; ` +
                       `${until(r.resetsAt, opts.now)})`)}`;
    } else if (r.plain === "Usage credits") {
      line += ` ${dim(creditsTail(opts))}`;
    }
    out.push(line);
  }

  if (opts.gitFooter) out.push(...renderGitFooter(opts.gitFooter));
  return out.join("\n") + "\n";
}

export { visibleWidth, DIM, RESET };

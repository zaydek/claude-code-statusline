// Pure formatting helpers: context-window sizes, reset timestamps, countdown
// durations, and the column-aware date padding that keeps the closing `)` of
// every row landing in the same terminal column.

import { visibleWidth } from "./ansi";

/** 200000 -> "200K", 1000000 -> "1M", 1500000 -> "1.5M". Uppercase to match
 *  the harness's own `(1M context)` display_name style. */
export function humanizeContext(n: number): string {
  if (n >= 1_000_000) {
    const v = n / 1_000_000;
    return Number.isInteger(v) ? `${v}M` : `${v.toFixed(1)}M`;
  }
  if (n >= 1_000) return `${Math.floor(n / 1_000)}K`;
  return `${n}`;
}

/** Right-pads to a visible width. Strings already at or over width pass through. */
export function padEnd(s: string, width: number): string {
  const w = visibleWidth(s);
  return w >= width ? s : s + " ".repeat(width - w);
}

/** Widest visible width across ss. */
export function maxWidth(ss: string[]): number {
  return ss.reduce((m, s) => Math.max(m, visibleWidth(s)), 0);
}

type DateParts = { month: string; day: number; weekday: string; hour: number;
                   minute: string; dayPeriod: string };

function partsOf(epoch: number, timeZone: string): DateParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone, month: "short", day: "numeric", weekday: "short",
    hour: "numeric", minute: "2-digit", hour12: true,
  });
  const p: Record<string, string> = {};
  for (const part of fmt.formatToParts(new Date(epoch * 1000))) p[part.type] = part.value;
  return {
    month: p.month!, day: Number(p.day), weekday: p.weekday!,
    hour: Number(p.hour), minute: p.minute!, dayPeriod: p.dayPeriod!.toUpperCase(),
  };
}

/**
 * "Aug 23 Sun 3:09 PM" in the given zone.
 *
 * Deliberately unpadded. The `(resets ...)` tail is the last field on its line
 * and nothing follows it, so a ragged right edge costs nothing; alignment is
 * spent where it is read — the label, bar and percent columns.
 */
export function formatDate(epoch: number, timeZone: string): string {
  if (!epoch) return "";
  const p = partsOf(epoch, timeZone);
  return `${p.month} ${p.day} ${p.weekday} ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/**
 * Time remaining, spelled out, two units max, largest first:
 * "5 days 9 hours", "3 hours 39 minutes", "14 minutes", "now".
 */
export function until(epoch: number, now: number): string {
  let s = Math.trunc(epoch - now);
  if (s <= 0) return "now";
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60);
  if (d) return `${plural(d, "day")} ${plural(h, "hour")}`;
  if (h) return `${plural(h, "hour")} ${plural(m, "minute")}`;
  return plural(m, "minute");
}

/** 1523 -> "1,523". Used by the git footer's tail rollup. */
export function formatThousands(n: number): string {
  const neg = n < 0;
  const s = `${Math.abs(n)}`;
  const grouped = s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return neg ? `-${grouped}` : grouped;
}

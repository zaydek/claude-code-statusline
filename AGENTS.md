# Agents

Claude Code per-tick statusline renderer. `AGENTS.md` is canonical; `CLAUDE.md` is a symlink to
this file.

## Read order

1. `README.md` — what it shows and how to install it. Kept deliberately short.
2. This file — where each number comes from, layout, invariants, multi-account behavior, and how
   to change things safely.

## Where the numbers come from

| Row | Source | Freshness |
|---|---|---|
| account + plan tier | global config (`~/.claude.json`, or under `CLAUDE_CONFIG_DIR`) | every tick |
| agent + context | harness stdin | every tick |
| Daily (5-hour window) | harness stdin `rate_limits.five_hour` | every tick |
| Weekly (all models) | harness stdin `rate_limits.seven_day` | every tick |
| Weekly (per model) | `GET /api/oauth/usage` → cache file | ≤ 2 min (`REFRESH_TTL_SECONDS`) |
| Usage credits | `GET /api/oauth/usage` → cache file | ≤ 2 min |

`STATUSLINE_NO_*` flags always beat `STATUSLINE_ENABLE_*`; the full list lives in `src/flags.ts`
and nowhere else.

## Multi-account behavior

Built for logout/login several times a day. The stdin-fed rows are never cached and always
describe the session's own account. The model-scoped rows come from a per-account cache file that
stores the email inside it, re-checked on read — a mismatched file is refused, never displayed.
Fresh under 2 minutes; stale up to 6 hours serves while a background refresh runs; older is
discarded. Right after a switch the scoped rows are absent for one tick, by design. Old cache
files (`.statusline-usage-*.json`) are never pruned; deleting them is safe.

Untested: two concurrent sessions authenticated as different accounts. The global config is one
file, so both would read the same `oauthAccount` for the account row.

## What is deployed

The `.ts` files **are** the artifact. Claude Code runs
`~/.claude/statusline-command.sh` → `bun statusline.ts render`, with the session JSON on stdin.
There is no build step and no compiled binary, so the source you read is the code that ran. This
is deliberate: the predecessor was a compiled Go binary that was gitignored, and an edit without a
reinstall silently debugged a stale artifact.

## Layout

```
src/
  ansi.ts        colors, strip, visibleWidth, bandColor        (pure)
  bar.ts         the braille bar                               (pure)
  format.ts      context sizes, dates, countdowns, padding     (pure)
  render.ts      Input + Options -> ANSI string                (pure)
  git.ts         git footer rendering                          (pure)
  invariants.ts  structural checks every render must satisfy   (pure)
  types.ts       every shape that crosses a boundary
  flags.ts       every runtime feature flag, in one place
  collect.ts     the tick path's filesystem reads
  usage.ts       the async refresh path: token, fetch, cache
  cli.ts         command dispatch and the live tick
statusline.ts    entry point
fixtures/        golden corpus: input.json + options.json + expected.txt
tools/           preview.ts (look), bless.ts (regenerate goldens),
                 screenshot.ts (regenerate the README images)
docs/            generated SVGs — never hand-edit; run `bun run screenshot`
```

## The one architectural rule

**`render.ts` is pure: `Input + Options -> string`.** No filesystem, no network, no subprocesses,
no `Date.now()`. `now` and `timeZone` arrive through `Options` so every fixture renders identically
on every machine in every zone. All I/O lives in `collect.ts`, `usage.ts` and `cli.ts`.

Breaking this makes fixtures machine-dependent and the fuzz test meaningless. If a new row needs
data, collect it in `collect.ts` and pass it through `Options`.

## Two paths, and why

- **Tick path** (`cli.ts:renderCmd`) is synchronous and runs several times a minute. It may read
  files. It must never touch the network.
- **Refresh path** (`usage.ts:refresh`) calls `GET /api/oauth/usage` and writes a cache file. It
  runs detached, is single-flight via a lock file, writes atomically via rename, and logs every
  outcome to `~/.claude/statusline-refresh.log`.

The tick spawns a refresh only when the cache is stale. Nothing on the render path ever waits for
the network.

## Invariants

`src/invariants.ts` asserts eight properties on every render, and the fuzz test checks them
against 2000 seeded random inputs:

1. no BEL — a beep on every tick
2. no NUL
3. no line ends with color still active (this is what bleeds into the user's shell prompt; do
   **not** replace it with a count of opens versus resets — one reset legitimately closes a run of
   overriding colors)
4. bounded total output
5. exactly one trailing newline
6. stripping escapes does not change the line count
7. the bar column starts at the same offset on every row that has a bar
8. no trailing whitespace

Invariant 7 is deliberately narrow. Alignment is enforced for everything **left of** the
`(resets ...)` tail — label, bar, percent. The tail itself is intentionally ragged: it is the last
field on its line, nothing follows it, and padding it only inserts runs of spaces.

## Changing the layout

```sh
bun run preview          # look at every fixture
bun run preview credits  # or just one
bun run bless            # rewrite goldens once you agree with what you saw
bun test                 # 70 tests must pass
```

Never bless without previewing. The golden files exist to make an unintended change loud.

## README images

`bun run screenshot` regenerates `docs/`. Both images come from the same pure renderer the tick
path uses, so they cannot drift from reality — CI fails if `docs/` is stale.

GitHub's markdown sanitizer strips style attributes, so colored HTML cannot work in a README. SVG
referenced as an image can, which is why the images are SVG rather than a block of markup. The
animated one uses SMIL with `calcMode="discrete"`; browsers run SMIL inside `<img>`, so it plays
with no JavaScript and no external assets.

Runs are pinned to their column with an explicit `x`. Only bar runs get a `textLength`, because
the braille glyph's advance width varies between fonts; forcing a length on text runs makes the
renderer stretch the letterforms.

## Adding a row

1. Add its data to `Options` in `types.ts`.
2. Collect it in `collect.ts` (tick path) or `usage.ts` (refresh path).
3. Push it in `buildRows` in `render.ts` — column math is derived, so nothing else needs editing.
4. Gate it in `flags.ts` if it costs anything or is not universally wanted.
5. Add a fixture, preview, bless, test.

## Things that will bite you

- `~/.claude.json` is the account source. Do **not** shell out to `claude auth status`; that
  spawns the 325MB CLI and measured ~425ms per tick, which is what this project replaced.
- The usage cache stores the account email and re-checks it on read. Keep that guard: it is the
  only thing stopping one account's numbers rendering under another's name after a login switch.
- `context_window_size` is authoritative for the context suffix. `display_name` carries
  `(1M context)` for some models and omits it entirely for others, so it is never trusted.
- The harness sends more fields than `types.ts` declares. Adding one is a one-line change; do not
  assume a field is unavailable because it is not in the type.

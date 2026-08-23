# claude-code-statusline

A [Claude Code](https://claude.com/claude-code) statusline that shows every usage limit that can
stop you — including the **per-model weekly limits** the built-in statusline does not report.

<img src="docs/screenshot.svg" alt="The statusline: account, agent, and three usage windows" width="880">

One row per concern: who you are, which agent is running, and each window of usage that can run
out. Bars turn yellow at 50% and red at 75%, so the colour alone answers "am I fine?".

<img src="docs/usage-over-time.svg" alt="A week of usage filling up, light to heavy" width="880">

*A week, sped up. The Daily bar empties every five hours; the two weekly bars only climb.*

## Why this exists

Claude Code hands its statusline a JSON payload on stdin, and that payload contains exactly two
rate-limit windows: `five_hour` and `seven_day`. If your plan also meters a **specific model**
separately — Fable, currently — that window is not in the payload. You can see it in the `/usage`
panel and nowhere else, which means you find out you are near the cap by hitting it.

This fetches those windows and puts them in the statusline, next to the two that were already
there.

## Reading it

```
claude@example.com (5x)                                          your account, and your plan tier
Opus 5 1M (high effort) · ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿ 34%                        the agent, and its context window
Daily                   · ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿ 58% (resets ...; 2h 15m)   the 5-hour session window
Weekly (all models)     · ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿ 46% (resets ...; 2d 6h)    the 7-day window
Weekly (Fable)          · ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿ 52% (resets ...; 2d 6h)    one row per model-scoped window
```

Reset times carry both a wall clock and a countdown, because "Friday 9:00 PM" and "two days from
now" answer different questions.

A `Weekly (<model>)` row appears only for models your account actually has a scoped window for. If
your plan has none, you see the first four rows and nothing is missing.

## Install

Requires [Bun](https://bun.sh). There is no build step — the `.ts` files are the deployed artifact.

```sh
git clone https://github.com/zaydek/claude-code-statusline
cd claude-code-statusline
bun statusline.ts install     # writes ~/.claude/statusline-command.sh, points settings.json at it
bun statusline.ts doctor      # confirms it can see your account, token and cache
```

`install` backs up any existing `~/.claude/statusline-command.sh` and `~/.claude/settings.json`
before touching them. To uninstall, restore the `.bak.*` file it printed.

## Where the numbers come from

| Row | Source | Freshness |
|---|---|---|
| account + plan tier | `~/.claude.json` → `oauthAccount` | every tick |
| agent + context | harness stdin | every tick |
| Daily (5-hour window) | harness stdin `rate_limits.five_hour` | every tick |
| Weekly (all models) | harness stdin `rate_limits.seven_day` | every tick |
| **Weekly (per model)** | `GET /api/oauth/usage` → cache file | ≤ 2 min |
| Usage credits | `GET /api/oauth/usage` → cache file | ≤ 2 min |

The network call never happens on the render path. A tick reads a cache file and, if it is older
than two minutes, detaches a background refresh on its way out. A slow or failing network delays
nothing and breaks nothing — at worst the model-scoped rows are absent for one frame.

A tick costs about **26 ms**.

## Optional rows

Both are off by default. Set them in `~/.claude/statusline-command.sh`; they take effect on the
next tick.

`STATUSLINE_ENABLE_CREDITS_ROW=1` adds overage spend against your monthly cap:

```
Usage credits           · ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿ 96% ($48.10 / $50.00; out_of_credits)
```

`STATUSLINE_ENABLE_GIT_FOOTER=1` adds the dirty working tree, newest first, capped at five entries
with a rollup. It costs two `git` subprocesses per tick, which is why it is off.

## Configuration

| Variable | Default | Effect |
|---|---|---|
| `STATUSLINE_ENABLE_CREDITS_ROW=1` | off | show the usage-credit spend row |
| `STATUSLINE_ENABLE_GIT_FOOTER=1` | off | show the dirty-files footer |
| `STATUSLINE_NO_USAGE_ROWS=1` | — | hide the model-scoped Weekly rows |
| `STATUSLINE_NO_REFRESH=1` | — | never call the usage endpoint |
| `STATUSLINE_TZ=America/Los_Angeles` | machine zone | zone for reset timestamps |

`STATUSLINE_NO_*` always beats `STATUSLINE_ENABLE_*`.

## Commands

| Command | Purpose |
|---|---|
| `bun statusline.ts render` | the tick path; reads harness JSON on stdin |
| `bun statusline.ts refresh` | fetch usage now, synchronously, and log the result |
| `bun statusline.ts doctor` | print what the tick path can and cannot see |
| `bun statusline.ts install` | write the wrapper and point `settings.json` at it |
| `bun test` | units, golden fixtures, invariants, seeded fuzz |
| `bun run preview` | render every fixture to the terminal |
| `bun run bless` | rewrite golden files after an intentional layout change |
| `bun run screenshot` | regenerate the images in this README |

Every refresh outcome is appended to `~/.claude/statusline-refresh.log`. If a row is missing, that
file and `doctor` will say why.

## Limitations

**macOS is the only platform this has been run on.** The renderer itself is portable, but reading
the OAuth token is not uniformly so. Three credential stores are tried in the order Claude Code
itself uses them — `$CLAUDE_CODE_HOST_CREDS_FILE`, then `~/.claude/.credentials.json`, then the
macOS Keychain via `security`. The file-backed stores are what Linux and headless installs use, so
Linux is *expected* to work; it is untested. Windows credential storage is not implemented, so on
Windows the model-scoped rows will not appear and everything else renders normally.

**`GET /api/oauth/usage` is undocumented.** It is the endpoint Claude Code's own `/usage` panel
calls. It can change or disappear without notice. Every failure degrades to "the model-scoped rows
are absent", never to a broken statusline — but do not file bugs with Anthropic about it.

**Model-scoped rows require a Claude.ai subscription.** API-key, Bedrock and Vertex sessions have
no plan rate limits; the harness sends no `rate_limits` and the endpoint returns nothing scoped.
Those sessions render the account and agent rows only, which is correct.

**Reset timestamps use the machine's zone**, or `STATUSLINE_TZ` if set. Travel across zones and the
displayed wall-clock time follows the machine, not the account.

### Multiple accounts

Built for a logout/login-several-times-a-day workflow. The account-sensitive parts behave as
follows.

*The account row, the Daily row and the Weekly (all models) row are always correct.* The first
comes from `~/.claude.json`, which Claude Code rewrites on login; the other two come from the
harness on stdin and describe the session's own authenticated account. None of them is cached.

*The model-scoped rows are cached, and the cache is keyed by email.* Each account gets its own
`~/.claude/.statusline-usage-<email>.json`, and the email is stored **inside** the file and
re-checked on read. A file whose stored email does not match the live account is refused outright
rather than displayed. That is the guard that keeps one account's Fable percentage from ever
appearing under another account's name.

*Right after a switch, the model-scoped rows are briefly absent.* The new account has no cache, so
the tick renders without them and detaches a refresh; they appear on the next tick, typically under
a second later. Showing nothing for one frame is intended — the alternative is showing the previous
account's numbers.

*A cache older than six hours is discarded rather than shown.* If you have not used an account
today, its stale weekly percentage does not reappear when you log back in; it is refetched.

*Old cache files are not pruned.* Each account you have ever used leaves one small JSON file in
`~/.claude/`. Delete `~/.claude/.statusline-usage-*.json` any time; they regenerate.

*Untested: two concurrent sessions authenticated as different accounts.* `~/.claude.json` is
global, so both sessions would read the same `oauthAccount` for the account row while each
session's stdin still describes its own account. If you work that way, run
`bun statusline.ts doctor` after switching and check that the reported account is the one you
expect.

## Contributing

`AGENTS.md` documents the architecture, the one rule that keeps the renderer testable, and how to
change the layout without silently breaking the golden files.

## License

MIT — see [LICENSE](LICENSE).

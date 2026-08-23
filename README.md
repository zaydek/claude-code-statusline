# claude-code-statusline

A [Claude Code](https://claude.com/claude-code) statusline that shows every usage limit that can
stop you — including the **per-model weekly limits** the built-in statusline does not report.

<img src="docs/screenshot.svg" alt="The statusline: account, agent, and three usage windows" width="880">

One row per concern: who you are, which agent is running, and each window of usage that can run
out. Bars turn yellow at 50% and red at 75%. Reset times carry a wall clock and a countdown.

<img src="docs/usage-over-time.svg" alt="A week of usage filling up, light to heavy" width="880">

*A week, sped up. The Daily bar empties every five hours; the weekly bars only climb.*

## Why

Claude Code hands its statusline exactly two rate-limit windows: `five_hour` and `seven_day`. If
your plan also meters a specific model separately — Fable, currently — that window only appears in
the `/usage` panel, which means you find out you're near the cap by hitting it.

This fetches those windows and puts them next to the two that were already there. The fetch never
runs on the render path: ticks read a small cache and refresh it in the background. A tick costs
about 26 ms.

## Install

Requires [Bun](https://bun.sh). No build step — the `.ts` files are the deployed artifact.

```sh
git clone https://github.com/zaydek/claude-code-statusline
cd claude-code-statusline
bun statusline.ts install     # writes ~/.claude/statusline-command.sh, points settings.json at it
bun statusline.ts doctor      # confirms it can see your account, token and cache
```

`install` backs up anything it touches. To uninstall, restore the `.bak.*` files it printed.

## Configuration

Optional. Set in `~/.claude/statusline-command.sh`; takes effect next tick.

| Variable | Effect |
|---|---|
| `STATUSLINE_ENABLE_CREDITS_ROW=1` | add overage spend: `Usage credits · ⣿ 96% ($48.10 / $50.00)` |
| `STATUSLINE_ENABLE_GIT_FOOTER=1` | add the dirty working tree, newest first |
| `STATUSLINE_NO_USAGE_ROWS=1` | hide the model-scoped Weekly rows |
| `STATUSLINE_NO_REFRESH=1` | never call the usage endpoint |
| `STATUSLINE_TZ=America/Los_Angeles` | zone for reset timestamps (default: machine zone) |

## Troubleshooting

`bun statusline.ts doctor` prints what the tick path can and cannot see. Every background refresh
logs to `~/.claude/statusline-refresh.log`. If a row is missing, those two will say why.

## Limitations

- **Tested on macOS only.** Linux is expected to work (the same credential-file fallbacks Claude
  Code uses are implemented) but untested. On Windows the model-scoped rows won't appear; the rest
  renders normally.
- **The usage endpoint is undocumented** (`GET /api/oauth/usage` — what the `/usage` panel calls).
  If it changes, the model-scoped rows disappear; nothing else breaks. Don't file bugs with
  Anthropic about it.
- **Model-scoped rows require a Claude.ai subscription.** API-key, Bedrock and Vertex sessions have
  no plan limits, so they correctly show only the account and agent rows.
- **Multiple accounts are supported.** The cache is keyed by email and re-checked on read, so a
  logout/login cycle can never show one account's numbers under another's name. After a switch, the
  model-scoped rows are absent for one tick while the new account's data is fetched.

Architecture, invariants, and how to change the layout safely: [AGENTS.md](AGENTS.md).

## License

MIT — see [LICENSE](LICENSE).

#!/usr/bin/env bun
// Entry point. Claude Code executes this through ~/.claude/statusline-command.sh
// with the session JSON on stdin and prints whatever lands on stdout.
//
// This file IS the deployed artifact. There is no build step and no compiled
// binary, so what you read here is exactly what ran.

import { main } from "./src/cli";

process.exitCode = await main(process.argv.slice(2));

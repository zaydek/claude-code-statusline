// Runtime feature flags. Every surface is named here and nowhere else, so
// `grep STATUSLINE_` in this file is the complete list of things that can
// change what the footer shows.
//
// Enable flags turn a surface on. NO_ flags force it off and always win.
// Changing one takes effect on the next tick — there is no build step.

export type Env = Record<string, string | undefined>;

function gate(env: Env, name: string, defaultOn: boolean): boolean {
  if (env[`STATUSLINE_NO_${name}`]) return false;
  const enable = env[`STATUSLINE_ENABLE_${name}`];
  if (enable !== undefined && enable !== "") return true;
  return defaultOn;
}

/** Model-scoped weekly rows (`Weekly (Fable)`). On by default — the reason
 *  this renderer exists. */
export const usageRowsEnabled = (env: Env = process.env) => gate(env, "USAGE_ROWS", true);

/** The `Usage credits` spend row. Off by default: it is only meaningful once
 *  overage credits are actually in use. */
export const creditsRowEnabled = (env: Env = process.env) => gate(env, "CREDITS_ROW", false);

/** The dirty-files git footer. Off by default: multi-thousand-file repos make
 *  it noisy and it costs two `git` subprocesses per tick. */
export const gitFooterEnabled = (env: Env = process.env) => gate(env, "GIT_FOOTER", false);

/** Whether a stale cache may spawn a background refresh. Off disables the only
 *  network call this renderer ever makes. */
export const refreshEnabled = (env: Env = process.env) => gate(env, "REFRESH", true);

// Generates every README image: static cards rendered from fixtures, and one
// animated card showing a week of usage filling up. No browser, no dependencies, no network — the same
// pure renderer the real tick path uses, with its ANSI escapes translated into
// <tspan> runs.
//
// GitHub's markdown sanitizer strips style attributes, so colored HTML cannot
// work in a README. An SVG referenced as an image can, which is why this
// exists rather than a block of <span style="color:...">.
//
//   bun run screenshot
//
// Every run is pinned to its column with an explicit x, so the image stays
// aligned in whatever monospace font the viewer has. Bar runs additionally get
// a textLength, because the braille glyph's advance width varies between fonts
// and a bar must occupy exactly ten cells. Text runs are left unconstrained —
// forcing a length on them makes the renderer stretch the letterforms.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { render } from "../src/render";
import type { Input, Options } from "../src/types";

const CELL_W = 8.4;         // advance width of one character cell, at FONT_SIZE
const LINE_H = 22;
const FONT_SIZE = 14;
const SECTION_GAP = 18;   // blank space between stacked statusline panels
const PAD_X = 20;
const PAD_Y = 18;
const CHROME_H = 38;        // title bar
const BAR_GLYPH = "⣿"; // the braille cell the bars are drawn with

/** SGR code -> color. Mirrors src/ansi.ts, in a palette tuned for a dark card. */
const PALETTE: Record<string, string> = {
  "0": "#c9d1d9",        // reset / default foreground
  "38;5;240": "#6e7681", // dim
  "32": "#7ee787",       // green   — under 50%
  "33": "#e3b341",       // yellow  — under 75%
  "31": "#ff7b72",       // red     — 75% and over
  "34": "#79c0ff",       // blue    — renamed files in the git footer
};

const BACKGROUND = "#0d1117";
const CHROME = "#161b22";
const BORDER = "#30363d";
const MUTED = "#8b949e";
const SANS = "ui-sans-serif, -apple-system, Segoe UI, Helvetica, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

type Run = { text: string; color: string; col: number };

/** Splits one ANSI line into color runs, tracking the column each starts at. */
function runsOf(line: string): Run[] {
  const runs: Run[] = [];
  let color = PALETTE["0"]!;
  let col = 0;
  const push = (text: string) => {
    if (text === "") return;
    runs.push({ text, color, col });
    col += [...text].length;
  };
  const pattern = /\x1b\[([0-9;]*)m/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line)) !== null) {
    push(line.slice(last, match.index));
    color = PALETTE[match[1] || "0"] ?? PALETTE["0"]!;
    last = pattern.lastIndex;
  }
  push(line.slice(last));
  return runs;
}

const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");
const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function lineSvg(line: string, y: number): string {
  const tspans = runsOf(line).map((r) => {
    const x = (PAD_X + r.col * CELL_W).toFixed(1);
    // `lengthAdjust="spacing"` moves glyphs apart without reshaping them.
    const fit = r.text.includes(BAR_GLYPH)
      ? ` textLength="${([...r.text].length * CELL_W).toFixed(1)}" lengthAdjust="spacing"`
      : "";
    return `<tspan x="${x}" y="${y}" fill="${r.color}"${fit}>${escapeXml(r.text)}</tspan>`;
  }).join("");
  return `    <text>${tspans}</text>`;
}

/** Stacks one or more rendered statuslines into a single terminal-window card.
 *  Panels carry no captions — what each one is showing is the README's job. */
export function toSvg(panels: string[], title: string): string {
  const blocks = panels.map((p) => p.replace(/\n$/, "").split("\n"));
  const cols = Math.max(...blocks.flat().map((l) => [...visible(l)].length));
  const width = Math.ceil(cols * CELL_W + PAD_X * 2);

  const body: string[] = [];
  let y = CHROME_H + PAD_Y;
  blocks.forEach((lines, i) => {
    if (i > 0) y += SECTION_GAP;
    for (const line of lines) {
      body.push(lineSvg(line, y + FONT_SIZE));
      y += LINE_H;
    }
  });
  const height = Math.ceil(y + PAD_Y);

  return card(width, height, title, body.join("\n"));
}

/** The terminal-window chrome every image shares. */
function card(width: number, height: number, title: string, body: string): string {
  const dots = ["#ff5f57", "#febc2e", "#28c840"]
    .map((fill, i) => `<circle cx="${20 + i * 18}" cy="${CHROME_H / 2}" r="6" fill="${fill}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" \
viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="10"
        fill="${BACKGROUND}" stroke="${BORDER}"/>
  <path d="M0.5 10a10 10 0 0 1 10-10h${width - 21}a10 10 0 0 1 10 10v${CHROME_H - 10}H0.5z"
        fill="${CHROME}"/>
  <line x1="0.5" y1="${CHROME_H}" x2="${width - 0.5}" y2="${CHROME_H}" stroke="${BORDER}"/>
  ${dots}
  <text x="${width / 2}" y="${CHROME_H / 2 + 4}" fill="${MUTED}" text-anchor="middle"
        font-family="${SANS}" font-size="12">${escapeXml(title)}</text>
  <g font-family="${MONO}" font-size="${FONT_SIZE}" xml:space="preserve">
${body}
  </g>
</svg>
`;
}

/**
 * A week of usage, as frames. The model never changes — only the numbers and
 * the countdowns — so the animation reads as time passing rather than as
 * unrelated screenshots.
 *
 * The weekly reset is a fixed point; each frame's `now` is derived by
 * subtracting the time left, which is what makes the countdown text tick down.
 */
function weekFrames(): string[] {
  const weeklyReset = Date.parse("2026-08-29T04:00:00Z") / 1000;
  const H = 3600, D = 86400;
  //          [time left in the week, context, daily, weekly, Fable, hours to the daily reset]
  const script: Array<[number, number, number, number, number, number]> = [
    [6 * D + 22 * H,  4,  6,  3,  2, 4.6],
    [6 * D + 11 * H, 19, 24,  8,  6, 2.9],
    [6 * D +  2 * H, 38, 41, 14, 11, 1.2],
    [5 * D + 16 * H,  7, 12, 21, 18, 4.8],
    [5 * D +  5 * H, 26, 39, 29, 27, 3.1],
    [4 * D + 18 * H, 51, 57, 36, 34, 1.6],
    [4 * D +  3 * H, 34, 58, 46, 52, 2.3],
    [3 * D +  9 * H, 62, 71, 55, 63, 4.0],
    [2 * D + 14 * H, 44, 66, 68, 74, 2.7],
    [1 * D + 20 * H, 73, 84, 79, 86, 1.9],
    [1 * D +  2 * H, 81, 91, 88, 93, 3.4],
    [0 * D +  6 * H, 92, 97, 96, 99, 0.6],
  ];
  return script.map(([left, ctx, daily, weekly, fable, dailyHours]) => {
    const now = weeklyReset - left;
    const input: Input = {
      model: { display_name: "Opus 5 (1M context)" },
      effort: { level: "high" },
      context_window: { context_window_size: 1_000_000, used_percentage: ctx },
      rate_limits: {
        five_hour: { used_percentage: daily, resets_at: now + Math.round(dailyHours * H) },
        seven_day: { used_percentage: weekly, resets_at: weeklyReset },
      },
    };
    const opts: Options = {
      now, timeZone: "America/Los_Angeles",
      account: { email: "claude@example.com", tier: "5x" },
      scoped: [{ displayName: "Fable", percent: fable, resetsAt: weeklyReset }],
      extraUsage: null, gitFooter: null,
    };
    return render(input, opts);
  });
}

/**
 * One card whose panels are swapped on a loop with SMIL, so the README shows
 * usage filling up rather than a still frame. `calcMode="discrete"` gives hard
 * cuts between frames instead of a cross-fade.
 *
 * GitHub serves the file as an image and browsers run SMIL inside <img>, so
 * this animates in the README with no JavaScript and no external assets.
 */
export function toAnimatedSvg(frames: string[], title: string,
                              secondsPerFrame = 2): string {
  const blocks = frames.map((f) => f.replace(/\n$/, "").split("\n"));
  const cols = Math.max(...blocks.flat().map((l) => [...visible(l)].length));
  const rows = Math.max(...blocks.map((b) => b.length));
  const width = Math.ceil(cols * CELL_W + PAD_X * 2);
  const height = Math.ceil(CHROME_H + PAD_Y * 2 + rows * LINE_H);
  const dur = frames.length * secondsPerFrame;

  const groups = blocks.map((lines, i) => {
    const values = blocks.map((_, j) => (i === j ? 1 : 0)).join(";");
    const keyTimes = blocks.map((_, j) => (j / blocks.length).toFixed(4)).join(";");
    const body = lines
      .map((line, row) => lineSvg(line, CHROME_H + PAD_Y + row * LINE_H + FONT_SIZE))
      .join("\n");
    return `    <g opacity="${i === 0 ? 1 : 0}">
      <animate attributeName="opacity" values="${values}" keyTimes="${keyTimes}"
               calcMode="discrete" dur="${dur}s" repeatCount="indefinite"/>
${body}
    </g>`;
  }).join("\n");

  return card(width, height, title, groups);
}

function renderFixture(name: string): string {
  const dir = join(import.meta.dir, "..", "fixtures", name);
  const input = JSON.parse(readFileSync(join(dir, "input.json"), "utf8")) as Input;
  const opts = JSON.parse(readFileSync(join(dir, "options.json"), "utf8")) as Options;
  return render(input, opts);
}

function write(relPath: string, svg: string): void {
  const out = join(import.meta.dir, "..", relPath);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, svg);
  process.stdout.write(`wrote ${relPath}\n`);
}

const TITLE = "claude code — statusline";

write("docs/screenshot.svg", toSvg([renderFixture("moderate")], TITLE));

// A week of usage, light to heavy, looping.
write("docs/usage-over-time.svg", toAnimatedSvg(weekFrames(), TITLE, 1.35));

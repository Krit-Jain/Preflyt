/**
 * Minimal SVG building blocks for the README charts. Each chart sits on its own
 * light card so it reads the same in GitHub's light and dark themes.
 */
export const INK = {
  surface: "#ffffff",
  border: "#e6e3dc",
  text: "#191919",
  muted: "#666666",
  grid: "#ecebe7",
  axis: "#bdbab2",
  // Categorical slots 1 and 2 of the validated reference palette.
  blue: "#257de0",
  orange: "#f47230",
  neutral: "#a7a39a",
} as const;

const FONT = `font-family="-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"`;

export function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function text(
  x: number,
  y: number,
  body: string,
  opts: { size?: number; fill?: string; anchor?: "start" | "middle" | "end"; weight?: number } = {},
): string {
  const { size = 12, fill = INK.muted, anchor = "start", weight = 400 } = opts;
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}" ${FONT}>${esc(body)}</text>`;
}

export function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke: string,
  width = 1,
  dash = "",
): string {
  return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
}

/** A bar with a 4px rounded data end and a square end on the baseline. */
export function bar(
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  horizontal = false,
): string {
  if (w <= 0 || h <= 0) return "";
  const r = Math.min(4, horizontal ? h / 2 : w / 2, horizontal ? w : h);
  const d = horizontal
    ? `M${x},${y} h${w - r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 -${r},${r} h-${w - r} z`
    : `M${x},${y + h} v-${h - r} a${r},${r} 0 0 1 ${r},-${r} h${w - 2 * r} a${r},${r} 0 0 1 ${r},${r} v${h - r} z`;
  return `<path d="${d}" fill="${fill}"/>`;
}

/** The card: title, one-line subtitle, the plot, and a source line. */
export function card(
  width: number,
  height: number,
  title: string,
  subtitle: string,
  source: string,
  body: string,
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${INK.surface}" stroke="${INK.border}"/>
${text(24, 36, title, { size: 17, fill: INK.text, weight: 600 })}
${text(24, 58, subtitle, { size: 13 })}
${body}
${text(24, height - 16, source, { size: 11 })}
</svg>
`;
}

export function pctLabel(fraction: number, digits = 0, signed = false): string {
  const v = (fraction * 100).toFixed(digits);
  return `${signed && fraction > 0 ? "+" : ""}${v.replace("-", "−")}%`;
}

// The encoding contract (UI concept "Against the Tape", notes/ui-audit/KONSEP.md §3.1-3.2):
// one quantity, one owner, one unit. The market is a price in cents, a call is a probability in
// percent, the distance between them is points. Every surface formats through these functions,
// so a call can never be read as a price, in the app, in Telegram or in a screen reader.

/** Market price: 3569 bps -> "36¢". */
export function marketText(bps: number): string {
  return `${Math.round(bps / 100)}¢`;
}

/** A call: 4331 bps -> "43%". */
export function callText(bps: number): string {
  return `${Math.round(bps / 100)}%`;
}

/** Signed whole points with a true minus: 8 -> "+8 pts", -4 -> "−4 pts", 0 -> "0 pts". */
export function ptsText(pts: number, digits = 0): string {
  const v = Number(pts.toFixed(digits));
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(digits)} pts`;
}

/** Points between a call and the market, both in bps: (5800, 3600) -> 22. */
export function gapPoints(callBps: number, marketBps: number): number {
  return Math.round((callBps - marketBps) / 100);
}

/** Who made a call; drives the mark and colour of the call on every surface. */
export type Voice = "agent" | "person" | "you";

export function voiceOf(kind: "house" | "user", authority: string, me: string | null): Voice {
  if (kind === "house") return "agent";
  return me !== null && authority === me ? "you" : "person";
}

// Every word on screen that carries meaning. Components import from here; nothing restates it.
// Banned on screen: Brier, skill, bond, signal, win, bet, guaranteed, beat the market, alpha.

import { scoreboard } from "@app/config/constants";

export const copy = {
  marketPrice: "Market price",
  yourCall: "Your call",
  makeCall: "Make your call",
  signToCall: "Sign to post your call",
  locked: "Locked for the final stretch",
  roomOpen: "Open",
  roomClosed: "Waiting for result",
  roomResolved: "Result in",
  roomVoid: "Void: no result",
  controlRoom: "Control room",
  openInWorld: "Open in World",
  openInSolflare: "Open in Solflare",
  lossesShown: "Losses included",
  late: "Joined late",
  methodology: "How scoring works",
  stake: "Stake (coming later)",
  labels: {
    insufficient: "Not enough calls yet",
    notSignificant: "Not significant yet",
    holdsUp: "Holds up so far",
  },
} as const;

/** "Right 14 of 20" */
export function rightOf(right: number, posted: number): string {
  return `Right ${right} of ${posted}`;
}

/** S x 1e8 from the program to signed points: 16000000 -> "+16 pts". */
export function points(sE8: number, digits = 0): string {
  const pts = (sE8 / 1e8) * scoreboard.pointsPerUnit;
  const rounded = Number(pts.toFixed(digits));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${Math.abs(rounded).toFixed(digits)} pts`;
}

/** Basis points to a whole percent: 6300 -> "63%". */
export function percent(bps: number): string {
  return `${Math.round(bps / 100)}%`;
}

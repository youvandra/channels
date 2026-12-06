// The scoring rule the room page previews before you sign (docs/spec/scoring.md). The program
// scores S = (1/T)·∫[(m−y)² − (q−y)²]dt over the room's window; one point is 0.01 of S.
// The preview holds the price flat from now to the lock, so it says what this one call would add
// "if the price holds": copying the price scores 0, distance from the result costs both ways.

/** The program clamps every call to this range (docs/spec/scoring.md, q in [0.02, 0.98]). */
export const CALL_MIN_BPS = 200;
export const CALL_MAX_BPS = 9800;

export function clampCall(bps: number): number {
  return Math.min(CALL_MAX_BPS, Math.max(CALL_MIN_BPS, bps));
}

/**
 * Points a call held from now to the lock would add, with the market flat at `mBps` and the
 * room resolving to `yBps`. `remS` is the time left to the lock, `windowS` the scored window.
 */
export function stakePts(qBps: number, mBps: number, yBps: number, remS: number, windowS: number): number {
  if (windowS <= 0 || remS <= 0) return 0;
  const q = clampCall(qBps) / 10_000;
  const m = mBps / 10_000;
  const y = yBps / 10_000;
  const share = Math.min(1, remS / windowS);
  return 100 * share * ((m - y) ** 2 - (q - y) ** 2);
}

/** The two outcomes of a binary room, as the review dialog shows them. */
export function stakePreview(qBps: number, mBps: number, remS: number, windowS: number) {
  return {
    yes: stakePts(qBps, mBps, 10_000, remS, windowS),
    no: stakePts(qBps, mBps, 0, remS, windowS),
  };
}

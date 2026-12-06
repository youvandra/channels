// The signing flow for Your Call as one pure reducer (KONSEP §5, expert-engineer §3.2). Every
// outcome is a state with one sentence and one next action, so nothing is ever left as "failed?"
// when the call may already be on chain. Side effects (wallet, relayer, polling) live in
// useCallFlow; this file only says which event is allowed where.

export type Step =
  | { k: "idle" }
  | { k: "review" }
  | { k: "connecting" }
  | { k: "signing" }
  | { k: "submitting" }
  | { k: "checking"; since: number }
  | { k: "onChain"; tx: string }
  | { k: "rejected" }
  | { k: "cooldown" }
  | { k: "limit" }
  | { k: "locked" }
  | { k: "expired" }
  | { k: "error"; code: string; retry: boolean };

/** `open`: the dialog is showing. Sending keeps running after it is closed. */
export type Flow = { step: Step; open: boolean; lastTx: string | null };

export type FlowEvent =
  | { t: "review" }
  | { t: "edit" }
  | { t: "close" }
  | { t: "confirm"; connected: boolean }
  | { t: "connected" }
  | { t: "signed" }
  | { t: "rejected" }
  | { t: "lockPassed" }
  | { t: "sent"; tx: string }
  | { t: "failed"; code: string }
  | { t: "noAnswer"; now: number }
  | { t: "found"; tx: string }
  | { t: "gaveUp" }
  | { t: "retry" };

export const initialFlow: Flow = { step: { k: "idle" }, open: false, lastTx: null };

/** The wallet's signing prompt is up: Esc and close must not orphan it. Connecting can be
 *  closed (there may be no wallet at all); a late connection is then ignored. */
export const walletBusy = (s: Step) => s.k === "signing";
/** Steps that run on with the dialog closed; the result lands in the dock. */
export const sending = (s: Step) => s.k === "submitting" || s.k === "checking";

const RETRY = new Set(["RelayerBusy", "Paused", "StalePrice", "Unknown", "Unreachable"]);

/** The relayer's error code, as the step it leads to. */
export function stepForCode(code: string): Step {
  if (code === "TooSoon") return { k: "cooldown" };
  if (code === "Expired") return { k: "expired" };
  if (code === "RoomLocked" || code === "OutsideWindow" || code === "RoomNotOpen") return { k: "locked" };
  if (code === "RateLimited" || code === "IpLimited") return { k: "limit" };
  return { k: "error", code, retry: RETRY.has(code) };
}

const at = (f: Flow, step: Step, open = f.open): Flow => ({ ...f, step, open });

export function flowReducer(f: Flow, e: FlowEvent): Flow {
  const s = f.step;
  switch (e.t) {
    case "review":
      // From the dock (idle) or back from a dead end; never in the middle of sending.
      return s.k === "idle" || s.k === "onChain" || s.k === "rejected" || s.k === "expired" || s.k === "error"
        ? at(f, { k: "review" }, true)
        : f;
    case "retry":
      return s.k === "rejected" || s.k === "expired" || (s.k === "error" && s.retry)
        ? at(f, { k: "review" })
        : f;
    case "edit":
      return s.k === "review" || s.k === "rejected" ? at(f, { k: "idle" }, false) : f;
    case "close":
      if (walletBusy(s)) return f;
      if (sending(s)) return { ...f, open: false };
      return at(f, { k: "idle" }, false);
    case "confirm":
      // Only from review: a second click while the wallet is up does nothing.
      return s.k === "review" ? at(f, e.connected ? { k: "signing" } : { k: "connecting" }) : f;
    case "connected":
      return s.k === "connecting" ? at(f, { k: "signing" }) : f;
    case "signed":
      return s.k === "signing" ? at(f, { k: "submitting" }) : f;
    case "rejected":
      return s.k === "connecting" || s.k === "signing" ? at(f, { k: "rejected" }) : f;
    case "lockPassed":
      // The lock watchdog: nothing is sent once the lock passes (a late signature is dropped).
      return s.k === "review" || s.k === "connecting" || s.k === "signing" ? at(f, { k: "locked" }) : f;
    case "sent":
    case "found":
      return sending(s) ? { step: { k: "onChain", tx: e.tx }, open: f.open, lastTx: e.tx } : f;
    case "failed":
      return s.k === "submitting" ? at(f, stepForCode(e.code)) : f;
    case "noAnswer":
      return s.k === "submitting" ? at(f, { k: "checking", since: e.now }) : f;
    case "gaveUp":
      return s.k === "checking" ? at(f, { k: "error", code: "Unknown", retry: true }) : f;
  }
}

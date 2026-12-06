import { describe, expect, it } from "vitest";
import { type Flow, type FlowEvent, flowReducer, initialFlow, stepForCode } from "./flow";

const run = (...events: FlowEvent[]): Flow => events.reduce(flowReducer, initialFlow);

describe("call flow", () => {
  it("goes review → signing → submitting → on chain with a wallet", () => {
    const f = run(
      { t: "review" },
      { t: "confirm", connected: true },
      { t: "signed" },
      { t: "sent", tx: "abc" },
    );
    expect(f.step).toEqual({ k: "onChain", tx: "abc" });
    expect(f.lastTx).toBe("abc");
  });

  it("connects first when no wallet is connected", () => {
    expect(run({ t: "review" }, { t: "confirm", connected: false }).step.k).toBe("connecting");
    expect(run({ t: "review" }, { t: "confirm", connected: false }, { t: "connected" }).step.k).toBe(
      "signing",
    );
  });

  it("ignores a second confirm", () => {
    const f = run({ t: "review" }, { t: "confirm", connected: true }, { t: "confirm", connected: true });
    expect(f.step.k).toBe("signing");
  });

  it("can be closed while connecting (there may be no wallet)", () => {
    const f = run({ t: "review" }, { t: "confirm", connected: false }, { t: "close" });
    expect(f).toMatchObject({ open: false, step: { k: "idle" } });
    expect(flowReducer(f, { t: "connected" }).step.k).toBe("idle");
  });

  it("cannot be closed while the wallet prompt is up", () => {
    const f = run({ t: "review" }, { t: "confirm", connected: true }, { t: "close" });
    expect(f).toMatchObject({ open: true, step: { k: "signing" } });
  });

  it("keeps sending after the dialog is closed", () => {
    const f = run({ t: "review" }, { t: "confirm", connected: true }, { t: "signed" }, { t: "close" });
    expect(f).toMatchObject({ open: false, step: { k: "submitting" } });
    expect(flowReducer(f, { t: "sent", tx: "x" })).toMatchObject({ open: false, step: { k: "onChain" } });
  });

  it("drops a signature that arrives after the lock", () => {
    const f = run({ t: "review" }, { t: "confirm", connected: true }, { t: "lockPassed" }, { t: "signed" });
    expect(f.step.k).toBe("locked");
  });

  it("checks the chain on no answer, then finds the post or gives up", () => {
    const base = run(
      { t: "review" },
      { t: "confirm", connected: true },
      { t: "signed" },
      { t: "noAnswer", now: 5 },
    );
    expect(base.step).toEqual({ k: "checking", since: 5 });
    expect(flowReducer(base, { t: "found", tx: "t" }).step.k).toBe("onChain");
    expect(flowReducer(base, { t: "gaveUp" }).step).toEqual({ k: "error", code: "Unknown", retry: true });
  });

  it("maps relayer codes to their step", () => {
    expect(stepForCode("TooSoon").k).toBe("cooldown");
    expect(stepForCode("Expired").k).toBe("expired");
    expect(stepForCode("RoomLocked").k).toBe("locked");
    expect(stepForCode("IpLimited").k).toBe("limit");
    expect(stepForCode("RelayerBusy")).toEqual({ k: "error", code: "RelayerBusy", retry: true });
    expect(stepForCode("BadSignature")).toEqual({ k: "error", code: "BadSignature", retry: false });
  });

  it("goes back to review from a dead end that can retry", () => {
    const rejected = run({ t: "review" }, { t: "confirm", connected: true }, { t: "rejected" });
    expect(flowReducer(rejected, { t: "retry" }).step.k).toBe("review");
    expect(flowReducer(rejected, { t: "edit" })).toMatchObject({ open: false, step: { k: "idle" } });
  });
});

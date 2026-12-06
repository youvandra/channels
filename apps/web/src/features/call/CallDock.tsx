import { protocol } from "@app/config/constants";
import { copy } from "@app/core/copy";
import { CALL_MAX_BPS, CALL_MIN_BPS } from "@app/core/score";
import { ArrowUpRight, Check, LoaderCircle, Lock } from "lucide-react";
import { type RefObject, useId, useRef } from "react";
import { Notch } from "../../components/ui/Notch";
import { Value } from "../../components/ui/Value";
import type { Room } from "../../lib/api";
import { untilText } from "../../lib/time";
import { sending } from "./flow";
import { ReviewDialog } from "./ReviewDialog";
import type { CallFlow } from "./useCallFlow";

// Your Call as a dock at the bottom of the room (KONSEP §3.4, §5): the action stays in thumb
// reach and never scrolls away while you read the evidence. The dock only drafts; signing
// happens in the review dialog, after you have seen exactly what will be scored.
const MIN = CALL_MIN_BPS / 100;
const MAX = CALL_MAX_BPS / 100;

const shell = "sticky bottom-0 z-10 rounded-card border border-line bg-white shadow-dock";

export function CallDock(props: { room: Room; now: number; c: CallFlow }) {
  const { room: r, now, c } = props;
  const trigger = useRef<HTMLButtonElement>(null);
  // The dialog keeps one place in the tree, so the lock passing while it is open does not
  // tear it down; the dock beside it changes from the form to its quiet line.
  const quiet = now < r.openTs || now >= r.lockTs;
  return (
    <>
      {quiet ? (
        <QuietDock room={r} now={now} c={c} />
      ) : (
        <ActiveDock room={r} now={now} c={c} trigger={trigger} />
      )}
      <ReviewDialog room={r} now={now} c={c} trigger={trigger} />
    </>
  );
}

/** Before the open and after the lock the dock says why it is quiet, and nothing else. */
function QuietDock(props: { room: Room; now: number; c: CallFlow }) {
  const { room: r, now, c } = props;
  return (
    <section id="your-call" tabIndex={-1} aria-label={copy.call.heading} className={`${shell} px-4 py-3`}>
      <p className="flex items-center gap-2 text-small text-ink-soft">
        <Lock size={15} strokeWidth={1.8} aria-hidden />
        {now < r.openTs ? `${copy.call.opensIn} ${untilText(r.openTs, now)}` : copy.call.closedDock}
      </p>
      <DockStatus c={c} />
    </section>
  );
}

function ActiveDock(props: {
  room: Room;
  now: number;
  c: CallFlow;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const { room: r, now, c, trigger } = props;
  const ids = { slider: useId(), reason: useId() };
  const { pct, claim } = c.draft;
  const busy = sending(c.flow.step);
  const blocked = busy || c.tooLong || c.waiting;
  const marketAt = (Math.min(MAX, Math.max(MIN, r.marketPriceBps / 100)) - MIN) / (MAX - MIN);

  return (
    <section
      id="your-call"
      tabIndex={-1}
      aria-labelledby={`${ids.slider}-h`}
      className={`${shell} px-4 pt-3 pb-3 max-sm:px-3`}
    >
      <form
        className="flex flex-wrap items-center gap-x-4 gap-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!blocked) c.send({ t: "review" });
        }}
      >
        <h2 id={`${ids.slider}-h`} className="text-label font-medium text-ink-soft">
          {copy.call.heading}
        </h2>
        <output htmlFor={ids.slider} className="w-14 text-title font-semibold">
          <Value kind="call" bps={pct * 100} voice="you" />
        </output>
        <div className="relative min-w-40 flex-1 max-sm:order-last max-sm:basis-full">
          <label htmlFor={ids.slider} className="sr-only">
            {copy.call.slider}
          </label>
          <input
            id={ids.slider}
            type="range"
            min={MIN}
            max={MAX}
            step={1}
            value={pct}
            disabled={busy}
            onChange={(e) => c.setDraft((d) => ({ ...d, pct: Number(e.target.value) }))}
            aria-valuetext={`${pct}% ${copy.call.yes}`}
            className="block w-full accent-persimmon"
          />
          {/* The thumb is ~16 px wide, so the track runs from 8 px to 100% − 8 px. */}
          <Notch left={`calc(8px + (100% - 16px) * ${marketAt})`} className="top-full mt-0.5" />
        </div>
        <span className="flex items-baseline gap-1 text-meta text-mute-text">
          {copy.room.vs} <Value kind="market" bps={r.marketPriceBps} />
        </span>
        <button
          ref={trigger}
          type="submit"
          disabled={blocked}
          className="inline-flex h-10 items-center gap-2 rounded-button border border-ink bg-ink px-4 text-nav font-medium text-paper transition-colors duration-150 hover:border-persimmon hover:bg-persimmon disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-paper-shade disabled:text-mute-text max-sm:ml-auto"
        >
          {c.waiting ? `${copy.call.nextIn} ${untilText(c.nextAt, now)}` : copy.call.review}
        </button>
      </form>

      <div className="mt-2.5 flex items-center gap-3">
        <label htmlFor={ids.reason} className="sr-only">
          {copy.call.reason}
        </label>
        <input
          id={ids.reason}
          value={claim}
          disabled={busy}
          onChange={(e) => c.setDraft((d) => ({ ...d, claim: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !blocked) c.send({ t: "review" });
          }}
          placeholder={`${copy.call.reason}: ${copy.call.reasonPlaceholder}`}
          aria-invalid={c.tooLong}
          className="min-w-0 flex-1 rounded-button border border-line bg-white px-3 py-1.5 text-small text-ink placeholder:text-mute-text focus-visible:border-line-strong"
        />
        <span className={`font-mono text-micro ${c.tooLong ? "text-persimmon-deep" : "text-mute-text"}`}>
          {c.bytes}/{protocol.claimMaxBytes}
        </span>
      </div>

      <DockStatus c={c} />
    </section>
  );
}

/** What a call sent with the dialog closed did: the result lands here, never as a lost popup. */
function DockStatus({ c }: { c: CallFlow }) {
  const s = c.flow.step;
  if (c.flow.open) return null;
  if (sending(s))
    return (
      <p role="status" className="mt-2 flex items-center gap-1.5 text-small text-ink-soft">
        <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" aria-hidden />
        {s.k === "checking" ? copy.call.checking : copy.call.submitting}
      </p>
    );
  if (s.k === "onChain" || (s.k === "idle" && c.flow.lastTx))
    return (
      <p role="status" className="mt-2 flex flex-wrap items-center gap-x-2 text-small text-ink-soft">
        <span className="flex items-center gap-1 font-medium text-yes-text">
          <Check size={14} strokeWidth={2.2} aria-hidden />
          {copy.call.onChain}
        </span>
        <a
          href={`https://solscan.io/tx/${c.flow.lastTx}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-0.5 underline decoration-line-strong underline-offset-2 hover:text-ink"
        >
          {copy.call.viewTx} <ArrowUpRight size={13} aria-hidden />
        </a>
      </p>
    );
  return null;
}

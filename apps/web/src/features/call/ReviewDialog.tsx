import { current } from "@app/config/deployments";
import { copy } from "@app/core/copy";
import { gapPoints, ptsText } from "@app/core/encoding";
import { sentenceFor } from "@app/core/errors";
import { shortId } from "@app/core/format";
import { clampCall, stakePreview } from "@app/core/score";
import { ArrowUpRight, Check, LoaderCircle, X } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { Notch } from "../../components/ui/Notch";
import { Value } from "../../components/ui/Value";
import type { Room } from "../../lib/api";
import { untilText } from "../../lib/time";
import { openInWallet } from "../../lib/wallets";
import { walletBusy } from "./flow";
import { callMessage } from "./message";
import type { CallFlow } from "./useCallFlow";

// The review dialog (KONSEP §5): a call is public, permanent and scored, so you see what will be
// scored, against what, and what it can cost, before the wallet's own opaque prompt. Every later
// state is one sentence and one next action. Native <dialog>: top layer, inert page, Esc; a
// sheet at the bottom on phones. Esc does nothing while the wallet prompt is up.

const ON_CHAIN_CLOSE_MS = 4000;

const btn =
  "inline-flex h-10 items-center justify-center gap-2 rounded-button border px-4 text-nav font-medium transition-colors duration-150 max-sm:w-full";
const primary = `${btn} border-ink bg-ink text-paper hover:border-persimmon hover:bg-persimmon disabled:cursor-not-allowed disabled:opacity-50`;
const secondary = `${btn} border-line-strong bg-white text-ink hover:bg-paper-shade`;

export function ReviewDialog(props: {
  room: Room;
  now: number;
  c: CallFlow;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const { room: r, now, c, trigger } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const ids = { title: useId(), status: useId() };
  const { open, step } = c.flow;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      d.querySelector<HTMLElement>("[data-primary]")?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  // Success closes itself after 4 s unless the pointer is resting on it.
  useEffect(() => {
    if (step.k !== "onChain" || !open) return;
    const id = setTimeout(() => {
      if (!ref.current?.matches(":hover")) c.send({ t: "close" });
    }, ON_CHAIN_CLOSE_MS);
    return () => clearTimeout(id);
  }, [step.k, open, c.send]);

  // Each step keeps the primary action in focus, so Enter always means the visible next step.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refocus when the step changes
  useEffect(() => {
    if (open) ref.current?.querySelector<HTMLElement>("[data-primary]")?.focus();
  }, [step.k, open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={ids.title}
      aria-describedby={ids.status}
      onCancel={(e) => {
        e.preventDefault();
        c.send({ t: "close" });
      }}
      onClose={() => {
        // Back to the button that opened it; if the lock replaced the form, to the dock.
        const back = trigger.current?.isConnected ? trigger.current : document.getElementById("your-call");
        back?.focus();
      }}
      className="m-auto w-full max-w-md rounded-card border border-line bg-white p-0 text-ink shadow-dock max-sm:mb-0 max-sm:max-h-(--sheet-max) max-sm:max-w-none max-sm:rounded-b-none"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3 max-sm:px-4">
        <h2 id={ids.title} className="text-title font-semibold">
          {copy.call.reviewTitle}
        </h2>
        <button
          type="button"
          aria-label={copy.call.close}
          disabled={walletBusy(step)}
          onClick={() => c.send({ t: "close" })}
          className="inline-flex size-8 items-center justify-center rounded-item text-ink-soft transition-colors duration-150 hover:bg-wash hover:text-ink disabled:opacity-40"
        >
          <X size={18} strokeWidth={1.6} aria-hidden />
        </button>
      </div>
      <div className="px-5 pt-4 pb-5 max-sm:px-4 max-sm:pb-(--safe-bottom)">
        {open ? <Body room={r} now={now} c={c} statusId={ids.status} /> : null}
      </div>
    </dialog>
  );
}

function Body(props: { room: Room; now: number; c: CallFlow; statusId: string }) {
  const { room: r, now, c, statusId } = props;
  const s = c.flow.step;
  const walletName = c.wallet?.name ?? "your wallet";
  const status = (text: string, tone: "ink" | "yes" | "alert" = "ink", icon?: ReactNode) => (
    <p
      id={statusId}
      role="status"
      className={`flex items-center gap-2 text-body ${tone === "yes" ? "text-yes-text" : tone === "alert" ? "text-persimmon-deep" : "text-ink-soft"}`}
    >
      {icon}
      {text}
    </p>
  );
  const spin = (
    <LoaderCircle size={18} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
  );
  const close = (
    <button type="button" data-primary className={primary} onClick={() => c.send({ t: "close" })}>
      {copy.call.close}
    </button>
  );

  switch (s.k) {
    case "review":
      return <Review room={r} now={now} c={c} statusId={statusId} />;
    case "connecting":
      return (
        <div className="flex flex-col gap-3">
          {c.wallets.length === 0 ? (
            <NoWallet statusId={statusId} />
          ) : c.wallets.length === 1 ? (
            status(copy.call.approve(c.wallets[0]?.name ?? walletName), "ink", spin)
          ) : (
            <>
              {status(copy.call.chooseWallet)}
              <ul className="flex flex-col gap-2">
                {c.wallets.map((w, i) => (
                  <li key={w.name}>
                    <button
                      type="button"
                      data-primary={i === 0 ? true : undefined}
                      onClick={() => c.confirm(w)}
                      className={`${secondary} w-full justify-start`}
                    >
                      <img src={w.icon} alt="" className="size-5 rounded-sm" />
                      {w.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      );
    case "signing":
      return status(copy.call.approve(walletName), "ink", spin);
    case "submitting":
      return status(copy.call.submitting, "ink", spin);
    case "checking":
      return status(copy.call.checking, "ink", spin);
    case "onChain":
      return (
        <div className="flex flex-col gap-4">
          {status(copy.call.onChain, "yes", <Check size={18} strokeWidth={2.2} aria-hidden />)}
          <Actions>
            <a
              href={`https://solscan.io/tx/${s.tx}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
              className={secondary}
            >
              {copy.call.viewTx} <ArrowUpRight size={15} aria-hidden />
            </a>
            <button
              type="button"
              data-primary
              className={primary}
              onClick={() => {
                c.send({ t: "close" });
                document.getElementById("room-feed")?.scrollIntoView({ block: "start" });
              }}
            >
              {copy.call.seeInFeed}
            </button>
          </Actions>
        </div>
      );
    case "rejected":
      return (
        <div className="flex flex-col gap-4">
          {status(copy.call.rejected)}
          <Actions>
            <button type="button" className={secondary} onClick={() => c.send({ t: "edit" })}>
              {copy.call.edit}
            </button>
            <button type="button" data-primary className={primary} onClick={() => c.send({ t: "retry" })}>
              {copy.call.tryAgain}
            </button>
          </Actions>
        </div>
      );
    case "expired":
      return (
        <div className="flex flex-col gap-4">
          {status(copy.call.expired)}
          <Actions>
            <button type="button" data-primary className={primary} onClick={() => c.send({ t: "retry" })}>
              {copy.call.signAgain}
            </button>
          </Actions>
        </div>
      );
    case "cooldown":
      return (
        <div className="flex flex-col gap-4">
          {status(
            c.waiting
              ? `${copy.call.cooldown} ${copy.call.nextIn} ${untilText(c.nextAt, now)}.`
              : copy.call.cooldown,
          )}
          <Actions>{close}</Actions>
        </div>
      );
    case "limit":
    case "locked":
      return (
        <div className="flex flex-col gap-4">
          {status(s.k === "limit" ? copy.call.limit : copy.call.locked)}
          <Actions>{close}</Actions>
        </div>
      );
    case "error":
      return (
        <div className="flex flex-col gap-4">
          {status(sentenceFor(s.code), "alert")}
          <Actions>
            {s.retry ? (
              <>
                <button type="button" className={secondary} onClick={() => c.send({ t: "close" })}>
                  {copy.call.close}
                </button>
                <button type="button" data-primary className={primary} onClick={() => c.send({ t: "retry" })}>
                  {copy.call.tryAgain}
                </button>
              </>
            ) : (
              close
            )}
          </Actions>
        </div>
      );
    case "idle":
      return null;
  }
}

function Actions({ children }: { children: ReactNode }) {
  // Phones: stacked full width, the primary last, in thumb reach.
  return <div className="flex justify-end gap-2 max-sm:flex-col">{children}</div>;
}

function Review(props: { room: Room; now: number; c: CallFlow; statusId: string }) {
  const { room: r, now, c, statusId } = props;
  const q = clampCall(c.draft.pct * 100);
  const m = r.marketPriceBps;
  const claim = c.draft.claim.trim();
  const stake = stakePreview(q, m, r.lockTs - now, r.lockTs - r.openTs);
  const pts = (v: number) => ptsText(v, Math.abs(v) >= 0.05 && Math.abs(v) < 10 ? 1 : 0);
  const message = useSignedText(r, q, claim);

  return (
    <div className="flex flex-col gap-4">
      <p className="truncate text-small text-mute-text">{r.market.title}</p>

      <div>
        <p className="flex items-baseline gap-3">
          <span className="text-display font-semibold">
            <Value kind="call" bps={q} voice="you" />
          </span>
          <span className="text-small text-mute-text">
            {copy.call.yes} · {copy.room.vs} <Value kind="market" bps={m} />
          </span>
          <span className="ml-auto font-mono text-small text-ink">{ptsText(gapPoints(q, m))}</span>
        </p>
        {/* One scale for both: your dot and the market's Notch, 0 to 100. */}
        <div aria-hidden className="relative mt-2 h-2">
          <span className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
          <Notch left={`${m / 100}%`} className="top-0" />
          <span
            className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-pill border-2 border-white bg-persimmon shadow-item"
            style={{ left: `${q / 100}%` }}
          />
        </div>
      </div>

      {claim ? <p className="font-serif text-quote text-ink italic">“{claim}”</p> : null}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-button border border-line bg-line">
        <div className="bg-white px-3 py-2">
          <dt className="text-label text-mute-text">{copy.call.ifYes}</dt>
          <dd className="font-mono text-title text-ink">{pts(stake.yes)}</dd>
        </div>
        <div className="bg-white px-3 py-2">
          <dt className="text-label text-mute-text">{copy.call.ifNo}</dt>
          <dd className="font-mono text-title text-ink">{pts(stake.no)}</dd>
        </div>
        <p className="col-span-2 bg-paper-shade px-3 py-1 text-micro text-mute-text">
          {copy.call.priceHolds}
        </p>
      </dl>

      <details className="group text-small">
        <summary className="cursor-pointer text-ink-soft hover:text-ink">{copy.call.whatYouSign}</summary>
        <p className="mt-2 rounded-item bg-paper-shade px-3 py-2 font-mono text-micro break-all text-ink-soft">
          {message}
        </p>
      </details>

      <div className="flex flex-col gap-1">
        {c.wallet && c.me ? (
          <p className="flex items-center gap-2 text-meta text-mute-text">
            <img src={c.wallet.icon} alt="" className="size-4 rounded-sm" />
            {copy.call.signingAs} <span className="font-mono text-ink">{shortId(c.me)}</span>
            <button
              type="button"
              onClick={c.signOut}
              className="underline decoration-line-strong underline-offset-2 hover:text-ink"
            >
              {copy.call.disconnect}
            </button>
          </p>
        ) : null}
        <p id={statusId} className="text-meta text-mute-text">
          {copy.call.reviewNote}
        </p>
      </div>

      <Actions>
        <button type="button" className={secondary} onClick={() => c.send({ t: "edit" })}>
          {copy.call.edit}
        </button>
        <button
          type="button"
          data-primary
          className={primary}
          disabled={c.tooLong}
          onClick={() => c.confirm()}
        >
          {copy.call.sign}
        </button>
      </Actions>
    </div>
  );
}

/** The message as the wallet will show it; nonce and expiry are set again at the moment you sign. */
function useSignedText(r: Room, pBps: number, claim: string): string {
  const [text, setText] = useState("");
  useEffect(() => {
    const programId = current.programs.noyna;
    const genesisHash = current.genesisHash;
    if (!programId || !genesisHash) return;
    let live = true;
    const nowS = Math.floor(Date.now() / 1000);
    callMessage({
      genesisHash,
      programId,
      room: r.address,
      pBps,
      claim,
      nonce: Date.now(),
      expiry: nowS + 300,
    })
      .then((t) => live && setText(t))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [r.address, pBps, claim]);
  return text;
}

function NoWallet({ statusId }: { statusId: string }) {
  const here = window.location.href;
  return (
    <div className="flex flex-col gap-3">
      <p id={statusId} role="status" className="text-body text-ink-soft">
        {copy.call.noWallet}
      </p>
      <Actions>
        <a data-primary href={openInWallet("phantom", here)} className={secondary}>
          Phantom <ArrowUpRight size={14} aria-hidden />
        </a>
        <a href={openInWallet("solflare", here)} className={secondary}>
          Solflare <ArrowUpRight size={14} aria-hidden />
        </a>
      </Actions>
    </div>
  );
}

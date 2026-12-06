import { protocol } from "@app/config/constants";
import { current } from "@app/config/deployments";
import { callSummary, copy } from "@app/core/copy";
import { shortId } from "@app/core/format";
import { useQueryClient } from "@tanstack/react-query";
import type { WalletAccount } from "@wallet-standard/base";
import { ArrowUpRight, Check, PenLine, Wallet } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { type Post, postCall, type Room } from "../../lib/api";
import { untilText } from "../../lib/time";
import {
  connect,
  disconnect,
  lastWallet,
  openInWallet,
  type SolanaWallet,
  signMessage,
  useSolanaWallets,
} from "../../lib/wallets";
import { base58, callMessage, claimBytes } from "./message";

// Your Call (T15): pick a probability, add a reason if you like, sign one plain message in the
// wallet. The relayer posts it to devnet and pays the fee (docs/spec/message.md). States: signing
// (wallet open), sent (relayer has it), on chain (confirmed, with its transaction), error.

type Phase =
  | { k: "idle" }
  | { k: "signing" }
  | { k: "sent" }
  | { k: "done"; signature: string }
  | { k: "error"; message: string };

/** A signed call lives this long; the program accepts up to protocol.sigMaxTtlS. */
const EXPIRY_S = 300;

export function YourCall(props: { room: Room; posts: Post[]; now: number }) {
  const { room: r, now } = props;
  const wallets = useSolanaWallets();
  const [wallet, setWallet] = useState<SolanaWallet | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [picking, setPicking] = useState(false);
  const [pct, setPct] = useState(() => Math.round(r.marketPriceBps / 100));
  const [claim, setClaim] = useState("");
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const [postedAt, setPostedAt] = useState<number | null>(null);
  const qc = useQueryClient();
  const ids = { slider: useId(), reason: useId(), status: useId() };

  // Reconnect quietly to the wallet used last time, if it still trusts this site.
  useEffect(() => {
    if (account) return;
    const w = lastWallet(wallets);
    if (!w) return;
    connect(w, true)
      .then((a) => {
        if (!a) return;
        setWallet(w);
        setAccount(a);
      })
      .catch(() => {});
  }, [wallets, account]);

  const address = account?.address ?? null;
  const lastTs = Math.max(
    postedAt ?? 0,
    ...props.posts.filter((p) => address && p.authority === address).map((p) => p.ts),
  );
  const nextAt = lastTs ? lastTs + protocol.minIntervalS : 0;
  const waiting = nextAt > now;
  const bytes = claimBytes(claim);
  const tooLong = bytes > protocol.claimMaxBytes;
  const busy = phase.k === "signing" || phase.k === "sent";

  async function pick(w: SolanaWallet) {
    setPicking(false);
    try {
      const a = await connect(w);
      if (!a) return;
      setWallet(w);
      setAccount(a);
      setPhase({ k: "idle" });
    } catch {
      setPhase({ k: "error", message: copy.call.cancelled });
    }
  }

  async function sign() {
    if (!wallet || !account || tooLong || waiting) return;
    const programId = current.programs.noyna;
    const genesisHash = current.genesisHash;
    if (!programId || !genesisHash) return;
    const nowS = Math.floor(Date.now() / 1000);
    const fields = {
      genesisHash,
      programId,
      room: r.address,
      pBps: pct * 100,
      claim: claim.trim(),
      nonce: Date.now(),
      expiry: nowS + EXPIRY_S,
    };
    setPhase({ k: "signing" });
    let signature: Uint8Array;
    try {
      signature = await signMessage(wallet, account, await callMessage(fields));
    } catch {
      setPhase({ k: "error", message: copy.call.cancelled });
      return;
    }
    setPhase({ k: "sent" });
    try {
      const reply = await postCall({ ...fields, authority: account.address, signature: base58(signature) });
      if ("signature" in reply) {
        setPhase({ k: "done", signature: reply.signature });
        setPostedAt(nowS);
        setClaim("");
        void qc.invalidateQueries({ queryKey: ["room", r.address] });
      } else {
        setPhase({ k: "error", message: reply.error });
      }
    } catch {
      setPhase({ k: "error", message: copy.call.unreachable });
    }
  }

  return (
    <section
      id="your-call"
      aria-labelledby={`${ids.slider}-h`}
      className="rounded-card border border-line bg-white p-4 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${ids.slider}-h`} className="flex items-center gap-1.5 text-title font-semibold text-ink">
          <PenLine size={16} strokeWidth={1.8} aria-hidden />
          {copy.call.heading}
        </h2>
        {wallet && account ? (
          <span className="flex items-center gap-2 text-meta text-mute-text">
            <img src={wallet.icon} alt="" className="size-4 rounded-sm" />
            <span className="font-mono text-ink">{shortId(account.address)}</span>
            <button
              type="button"
              className="underline decoration-line-strong underline-offset-2 hover:text-ink"
              onClick={() => {
                void disconnect(wallet);
                setWallet(null);
                setAccount(null);
                setPhase({ k: "idle" });
              }}
            >
              {copy.call.disconnect}
            </button>
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex items-end justify-between gap-4">
        <p className="flex items-baseline gap-2">
          <output htmlFor={ids.slider} className="text-display font-semibold text-ink tabular-nums">
            {pct}%
          </output>
          <span className="text-label font-medium tracking-wide text-mute-text">{copy.call.yes}</span>
        </p>
        <p className="pb-1.5 text-right font-mono text-meta text-mute-text">
          {copy.call.marketNow} <span className="text-market">{Math.round(r.marketPriceBps / 100)}%</span>
        </p>
      </div>

      <div className="relative mt-2">
        <label htmlFor={ids.slider} className="sr-only">
          {copy.call.slider}
        </label>
        <input
          id={ids.slider}
          type="range"
          min={0}
          max={100}
          step={1}
          value={pct}
          disabled={busy}
          onChange={(e) => setPct(Number(e.target.value))}
          aria-valuetext={`${pct}% ${copy.call.yes}`}
          className="block w-full accent-ink"
        />
        {/* Where the market sits on the same scale (the thumb is ~16px wide). */}
        <span
          aria-hidden
          className="pointer-events-none absolute top-full mt-0.5 h-1.5 w-0.5 -translate-x-1/2 rounded-pill bg-market"
          style={{ left: `calc(8px + (100% - 16px) * ${r.marketPriceBps / 10_000})` }}
        />
      </div>
      <div className="mt-2.5 flex justify-between font-mono text-micro text-mute-text" aria-hidden>
        <span>0%</span>
        <span>50%</span>
        <span>100%</span>
      </div>

      <div className="mt-4">
        <div className="flex items-baseline justify-between">
          <label htmlFor={ids.reason} className="text-label text-mute-text">
            {copy.call.reason}
          </label>
          <span className={`font-mono text-micro ${tooLong ? "text-persimmon-deep" : "text-mute-text"}`}>
            {bytes}/{protocol.claimMaxBytes}
          </span>
        </div>
        <textarea
          id={ids.reason}
          rows={2}
          value={claim}
          disabled={busy}
          onChange={(e) => setClaim(e.target.value)}
          placeholder={copy.call.reasonPlaceholder}
          aria-invalid={tooLong}
          className="mt-1 block w-full resize-none rounded-button border border-line bg-white px-3 py-2 text-body text-ink placeholder:text-mute-text focus-visible:border-line-strong"
        />
      </div>

      <p className="mt-3 text-small text-ink-soft">{callSummary(pct, r.market.title, claim.trim() !== "")}</p>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        {wallet && account ? (
          <button
            type="button"
            onClick={() => void sign()}
            disabled={busy || tooLong || waiting}
            aria-describedby={ids.status}
            className="flex items-center gap-1.5 rounded-button bg-ink px-4 py-2.5 text-nav font-medium text-white transition-colors duration-150 hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PenLine size={15} aria-hidden />
            {copy.signToCall}
          </button>
        ) : wallets.length ? (
          <button
            type="button"
            onClick={() =>
              wallets.length === 1 && wallets[0] ? void pick(wallets[0]) : setPicking((v) => !v)
            }
            aria-expanded={wallets.length > 1 ? picking : undefined}
            className="flex items-center gap-1.5 rounded-button bg-ink px-4 py-2.5 text-nav font-medium text-white transition-colors duration-150 hover:bg-ink-soft"
          >
            <Wallet size={15} aria-hidden />
            {copy.call.connect}
          </button>
        ) : null}
        <span className="text-meta text-mute-text">{copy.call.hint}</span>
      </div>

      {picking && !account ? (
        <ul aria-label={copy.call.chooseWallet} className="mt-3 flex flex-wrap gap-2">
          {wallets.map((w) => (
            <li key={w.name}>
              <button
                type="button"
                onClick={() => void pick(w)}
                className="flex items-center gap-2 rounded-button border border-line bg-white px-3 py-2 text-nav text-ink transition-colors duration-150 hover:bg-paper-shade"
              >
                <img src={w.icon} alt="" className="size-5 rounded-sm" />
                {w.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {!wallets.length ? <NoWallet /> : null}

      <p id={ids.status} role="status" className="mt-3 text-small empty:hidden">
        <Status phase={phase} waitText={waiting ? `${copy.call.nextIn} ${untilText(nextAt, now)}.` : null} />
      </p>
    </section>
  );
}

function Status(props: { phase: Phase; waitText: string | null }) {
  const { phase } = props;
  if (phase.k === "signing") return <span className="text-ink-soft">{copy.call.signing}</span>;
  if (phase.k === "sent") return <span className="text-ink-soft">{copy.call.sent}</span>;
  if (phase.k === "error") return <span className="text-persimmon-deep">{phase.message}</span>;
  if (phase.k === "done")
    return (
      <span className="flex flex-wrap items-center gap-x-2 text-ink">
        <span className="flex items-center gap-1 font-medium text-yes-text">
          <Check size={14} strokeWidth={2.2} aria-hidden />
          {copy.call.onChain}
        </span>
        <span className="text-ink-soft">{copy.call.inFeed}</span>
        <a
          href={`https://solscan.io/tx/${phase.signature}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-0.5 underline decoration-line-strong underline-offset-2 hover:text-ink"
        >
          {copy.call.viewTx} <ArrowUpRight size={13} aria-hidden />
        </a>
        {props.waitText ? <span className="text-mute-text">{props.waitText}</span> : null}
      </span>
    );
  return props.waitText ? <span className="text-mute-text">{props.waitText}</span> : null;
}

function NoWallet() {
  const here = typeof window === "undefined" ? "" : window.location.href;
  if (!here) return null;
  return (
    <div className="mt-3 flex flex-col gap-2">
      <p className="text-small text-ink-soft">{copy.call.noWallet}</p>
      <div className="flex flex-wrap gap-2">
        <a
          href={openInWallet("phantom", here)}
          className="flex items-center gap-1 rounded-button border border-line bg-white px-3 py-2 text-nav text-ink transition-colors duration-150 hover:bg-paper-shade"
        >
          Phantom <ArrowUpRight size={14} aria-hidden />
        </a>
        <a
          href={openInWallet("solflare", here)}
          className="flex items-center gap-1 rounded-button border border-line bg-white px-3 py-2 text-nav text-ink transition-colors duration-150 hover:bg-paper-shade"
        >
          Solflare <ArrowUpRight size={14} aria-hidden />
        </a>
      </div>
    </div>
  );
}

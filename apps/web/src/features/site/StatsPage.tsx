import { copy, points } from "@app/core/copy";
import { shortId } from "@app/core/format";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { useStats } from "../../lib/api";
import { SitePage } from "./SitePage";

const n = (v: number) => v.toLocaleString("en-US");
const utc = (ts: number) => `${new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

// /stats: the one source for every public number (api.md). Outside wallets first, linked to the
// program on Solscan so anyone can count the calls themselves.
export function StatsPage() {
  const q = useStats();
  const s = q.data;
  const solscan = s?.programId
    ? `https://solscan.io/account/${s.programId}${s.cluster === "devnet" ? "?cluster=devnet" : ""}`
    : null;
  return (
    <SitePage>
      <h1 className="text-display font-medium">{copy.stats.title}</h1>
      <p className="mt-4 max-w-150 text-body text-ink-soft">{copy.stats.lead}</p>
      {q.isError ? <p className="mt-8 text-small text-mute-text">{copy.stats.loadFailed}</p> : null}
      {s ? (
        <>
          <p className="mt-3 font-mono text-meta text-mute-text">
            {copy.stats.asOf} {utc(s.asOf)} · {s.cluster}
          </p>
          <section className="mt-10 rounded-card border border-line bg-white p-6 shadow-card">
            <p className="text-label text-mute-text">{copy.stats.outsideWallets}</p>
            <p className="mt-2 font-mono text-display text-ink tabular-nums">{n(s.outsideWallets)}</p>
            <p className="mt-2 max-w-150 text-small text-ink-soft">{copy.stats.outsideWalletsHint}</p>
            <p className="mt-1 text-small text-ink-soft">
              {copy.stats.outsideCalls}: <span className="font-mono text-ink">{n(s.outsideCalls)}</span>
            </p>
            {solscan ? (
              <a
                href={solscan}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1 text-small font-medium text-persimmon-deep underline underline-offset-2"
              >
                {copy.stats.program} {shortId(s.programId ?? "")} on Solscan{" "}
                <ArrowUpRight size={14} aria-hidden />
              </a>
            ) : null}
          </section>
          <dl className="mt-4 grid grid-cols-2 gap-4 max-sm:grid-cols-1 lg:grid-cols-3">
            <Figure label={copy.stats.roomsScored}>{n(s.roomsScored)}</Figure>
            <Figure label={copy.stats.roomsOpen}>{n(s.roomsOpen)}</Figure>
            <Figure label={copy.stats.posts}>{n(s.posts)}</Figure>
            <Figure label={copy.stats.housePostsScored}>{n(s.housePostsScored)}</Figure>
            <Figure label={copy.stats.ticks}>{n(s.ticks)}</Figure>
            <Figure label={copy.stats.controlMean} hint={copy.board.controlHint}>
              {s.controlMeanE8 === null ? "—" : points(s.controlMeanE8, 1)}
            </Figure>
          </dl>
        </>
      ) : null}
    </SitePage>
  );
}

function Figure(props: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="rounded-card border border-line bg-white p-5 shadow-card">
      <dt className="text-label text-mute-text">{props.label}</dt>
      <dd className="mt-2 font-mono text-title text-ink tabular-nums">{props.children}</dd>
      {props.hint ? <p className="mt-2 text-small text-mute-text">{props.hint}</p> : null}
    </div>
  );
}

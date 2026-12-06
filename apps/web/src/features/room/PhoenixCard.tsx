import { copy } from "@app/core/copy";
import type { Room } from "../../lib/api";
import { fundingText, isSolRoom, markText, oiText, phoenixSolUrl, usePhoenixSol } from "./phoenix";
import { VenueLinks } from "./TradeLinks";

// Phoenix action card, SOL rooms only (scope "Should"). The perp never resolves, so it is context
// next to the room, not something we score. Hidden wherever trade links are (same geofence:
// Phoenix restricts US, CA, UK and sanctioned regions; ours also covers ID).
export function PhoenixCard(props: { room: Room }) {
  const show = isSolRoom(props.room) && props.room.tradeLinks;
  const q = usePhoenixSol(show);
  if (!show) return null;
  const p = q.data;
  return (
    <section className="rounded-card border border-line bg-white p-4 shadow-card">
      <p className="text-label text-mute-text">{copy.phoenix.heading}</p>
      {p ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
          <dt className="text-mute-text">{copy.phoenix.mark}</dt>
          <dd className="text-right font-mono text-meta text-ink">{markText(p)}</dd>
          <dt className="text-mute-text">
            {copy.phoenix.funding}, {Math.round(p.fundingIntervalS / 3600)} h
          </dt>
          <dd className="text-right font-mono text-meta text-ink">{fundingText(p)}</dd>
          <dt className="text-mute-text">{copy.phoenix.openInterest}</dt>
          <dd className="text-right font-mono text-meta text-ink">{oiText(p)}</dd>
        </dl>
      ) : q.isError ? (
        <p className="mt-2 text-small text-mute-text">{copy.phoenix.unavailable}</p>
      ) : null}
      <p className="mt-3 text-small text-ink-soft">{copy.phoenix.hint}</p>
      <VenueLinks url={phoenixSolUrl} label={copy.phoenix.open} />
    </section>
  );
}

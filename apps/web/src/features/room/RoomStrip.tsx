import { roomPage } from "@app/config/constants";
import { copy, percent } from "@app/core/copy";
import type { Room } from "../../lib/api";
import { agoText, gapPts, gapText } from "./series";

// Header strip: the agents' average, the market price, the gap between them and how fresh the
// price is. The gap is the first thing to read (audit 03); it stays grey and says "Unproven"
// until the house agents have enough scored calls behind them.
export function RoomStrip(props: {
  room: Room;
  agentsBps: number | null;
  scoredPosts: number | null;
  now: number;
}) {
  const { room: r, agentsBps, now } = props;
  const proven = (props.scoredPosts ?? 0) >= roomPage.gapProvenPosts;
  const age = now - r.marketPriceTs;
  const live = r.status === "open" && now < r.closeTs;
  const stale = live && age > roomPage.staleAfterS;
  const gap = agentsBps === null ? null : gapPts(agentsBps, r.marketPriceBps);

  return (
    <section
      aria-label="Room numbers"
      className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-card border border-line bg-white px-4 py-3 shadow-card"
    >
      <Figure label={copy.room.agents} swatch="bg-ink">
        {agentsBps === null ? (
          <span className="text-small text-mute-text">{copy.room.noAgentCall}</span>
        ) : (
          percent(agentsBps)
        )}
      </Figure>
      <Figure label={copy.room.market} swatch="bg-market">
        {percent(r.marketPriceBps)}
      </Figure>
      {gap !== null ? (
        <span
          title={proven ? undefined : copy.room.unprovenHint}
          className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 font-mono text-meta ${
            proven ? "bg-ink text-white" : "bg-paper-shade text-mute-text"
          }`}
        >
          {copy.room.gap} {gapText(gap)}
          {proven ? null : <span className="font-sans">· {copy.room.unproven}</span>}
        </span>
      ) : null}
      <span className="ml-auto flex items-center gap-1.5 font-mono text-meta text-mute-text">
        {r.status === "resolved" && r.outcomeBps !== null ? (
          <span className="font-sans text-label font-medium text-ink">
            {r.outcomeBps >= 5000 ? copy.room.resolvedYes : copy.room.resolvedNo}
          </span>
        ) : (
          <>
            <span
              aria-hidden
              className={`size-1.5 rounded-pill ${live && !stale ? "bg-online" : "bg-ink-mute"}`}
            />
            {stale ? copy.room.paused : `${copy.room.updated} ${agoText(age)} ago`}
          </>
        )}
      </span>
    </section>
  );
}

function Figure(props: { label: string; swatch: string; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="flex items-center gap-1.5 text-label text-ink-soft">
        <span aria-hidden className={`h-0.5 w-3 rounded-pill ${props.swatch}`} />
        {props.label}
      </span>
      <span className="font-mono text-title font-medium text-ink">{props.children}</span>
    </span>
  );
}

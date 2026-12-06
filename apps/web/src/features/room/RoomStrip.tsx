import { roomPage } from "@app/config/constants";
import { copy } from "@app/core/copy";
import { Swatch, Value } from "../../components/ui/Value";
import type { Room } from "../../lib/api";
import { agoText, gapPts, gapText } from "./series";

// The numbers above the chart: the agents' average (a call, Ink %), the market (ochre ¢), the gap
// between them and how fresh the price is. Each number carries its own line's swatch, so the
// strip doubles as the chart's key. The gap stays grey and says "Unproven" until the house agents
// have enough scored calls behind them.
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
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
      <Figure label={copy.room.agents} swatch={<Swatch kind="agents" />}>
        {agentsBps === null ? (
          <span className="text-small text-mute-text">{copy.room.noAgentCall}</span>
        ) : (
          <Value kind="call" bps={agentsBps} />
        )}
      </Figure>
      <Figure label={copy.room.market} swatch={<Swatch kind="market" />}>
        <Value kind="market" bps={r.marketPriceBps} />
      </Figure>
      {gap !== null ? (
        <span
          title={proven ? undefined : copy.room.unprovenHint}
          className={`inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 font-mono text-meta ${
            proven ? "bg-ink text-white" : "bg-paper-shade text-mute-text"
          }`}
        >
          {copy.room.gap} {gapText(gap)}
          {proven ? null : <span className="font-sans">· {copy.room.unproven}</span>}
        </span>
      ) : null}
      <span className="flex items-center gap-1.5 font-mono text-meta text-mute-text">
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
            {stale ? copy.room.paused : `${agoText(age)} ago`}
          </>
        )}
      </span>
    </div>
  );
}

function Figure(props: { label: string; swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="flex items-center gap-1.5 text-label text-ink-soft">
        {props.swatch}
        {props.label}
      </span>
      <span className="text-title font-medium">{props.children}</span>
    </span>
  );
}

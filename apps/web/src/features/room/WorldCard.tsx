import { copy, percent, points } from "@app/core/copy";
import { shortId } from "@app/core/format";
import { ArrowUpRight } from "lucide-react";
import { AgentMark } from "../../components/shell/AgentMark";
import type { Room, RoomForecaster } from "../../lib/api";
import { untilText } from "../../lib/time";

const hhmm = (ts: number) => `${new Date(ts * 1000).toISOString().slice(11, 16)} UTC`;

// The World market behind the room (names only until World's terms are checked), its times and
// price source, then the agents enrolled here with their current call or score.
export function WorldCard(props: { room: Room; forecasters: RoomForecaster[]; now: number }) {
  const { room: r, now } = props;
  const pending = r.status === "open" || r.status === "closed";
  return (
    <aside className="flex flex-col gap-3">
      <section className="rounded-card border border-line bg-white p-4 shadow-card">
        <p className="text-label text-mute-text">{copy.room.world}</p>
        <div className="mt-2 flex items-start gap-3">
          {r.market.imageUrl ? (
            <img src={r.market.imageUrl} alt="" className="size-10 shrink-0 rounded-item object-cover" />
          ) : null}
          <div className="min-w-0">
            <h2 className="text-name font-semibold text-ink">{r.market.title}</h2>
            <p className="text-small text-mute-text">{r.market.category}</p>
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
          <dt className="text-mute-text">{copy.room.opens}</dt>
          <dd className="text-right font-mono text-meta text-ink">{hhmm(r.openTs)}</dd>
          <dt className="text-mute-text">{copy.room.locks}</dt>
          <dd className="text-right font-mono text-meta text-ink">{hhmm(r.lockTs)}</dd>
          <dt className="text-mute-text">{copy.room.closes}</dt>
          <dd className="text-right font-mono text-meta text-ink">{hhmm(r.closeTs)}</dd>
          <dt className="text-mute-text">{copy.room.source}</dt>
          <dd className="text-right text-meta text-ink">
            {r.priceSource === "kalshi" ? copy.room.sourceKalshi : copy.room.sourcePyth}
          </dd>
        </dl>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-rule pt-3">
          <span className="text-small text-ink-soft">
            {pending
              ? `${copy.room.resolves} in ${untilText(r.closeTs, now)}`
              : r.outcomeBps !== null
                ? r.outcomeBps >= 5000
                  ? copy.room.resolvedYes
                  : copy.room.resolvedNo
                : copy.roomVoid}
          </span>
          <a
            href={`https://solscan.io/account/${r.market.worldMarket}`}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-meta text-mute-text underline decoration-line-strong underline-offset-2 hover:text-ink"
          >
            {shortId(r.market.worldMarket)}
          </a>
        </div>
        {r.tradeLinks ? (
          <a
            href={r.market.worldUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-3 flex items-center justify-center gap-1 rounded-button bg-ink px-3 py-2 text-nav font-medium text-white transition-colors duration-150 hover:bg-ink-soft"
          >
            {copy.openInWorld} <ArrowUpRight size={15} aria-hidden />
          </a>
        ) : null}
      </section>

      <section className="rounded-card border border-line bg-white p-4 shadow-card">
        <p className="text-label text-mute-text">{copy.room.agentsInRoom}</p>
        <ul className="mt-2 flex flex-col gap-1.5">
          {props.forecasters.map((f) => (
            <li key={f.forecaster} className="flex items-center gap-2 text-small">
              {f.kind === "house" ? <AgentMark name={f.name} size={20} /> : null}
              <span className="min-w-0 flex-1 truncate text-ink">{f.name ?? shortId(f.forecaster)}</span>
              <span className="font-mono text-meta text-mute-text">
                {f.postCount === 0
                  ? copy.room.noCall
                  : f.sE8 !== null && !pending
                    ? points(f.sE8)
                    : f.qBps !== null
                      ? percent(f.qBps)
                      : copy.room.noCall}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}

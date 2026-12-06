import { copy } from "@app/core/copy";
import { BookOpen, ChartNoAxesColumn, Hash, PenLine } from "lucide-react";
import { AgentMark } from "../../components/shell/AgentMark";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar } from "../../components/shell/ChannelBar";
import { DateDivider, MessageRow } from "../../components/shell/MessageRow";
import { ButtonLink } from "../../components/ui/Button";
import { RowsSkeleton } from "../../components/ui/Skeleton";
import { Value } from "../../components/ui/Value";
import {
  isCallable,
  type Room,
  useFinishedRooms,
  useHouseScores,
  useOpenRooms,
  useStats,
} from "../../lib/api";
import { clock, nowS, untilText } from "../../lib/time";
import { gapPts, gapText } from "../room/series";
import { byGap } from "./order";

// App home and rooms index (T16): the welcome block (two-line headline, actions, mono facts), then
// rooms taking calls by widest agents-vs-market gap, rooms waiting for World's result, and the
// latest results. Every number comes from /stats and /rooms.
export function HomeView() {
  const rooms = useOpenRooms();
  const scores = useHouseScores();
  const stats = useStats();
  const now = nowS();
  const finished = useFinishedRooms();
  const callable = byGap(rooms.data?.filter((r) => isCallable(r, now)) ?? []);
  const first = callable[0];
  const facts = stats.data
    ? [
        stats.data.cluster,
        `${callable.length} ${copy.shell.takingCalls}`,
        `${stats.data.posts.toLocaleString("en-US")} calls`,
        `${stats.data.ticks.toLocaleString("en-US")} price ticks`,
        `${stats.data.roomsScored} rooms scored`,
      ]
    : [];

  return (
    <>
      <ChannelBar
        menu={<PanelButton />}
        lead={<Hash size={20} strokeWidth={1.6} className="text-ink-mute" aria-hidden />}
        title={copy.shell.rooms}
        topic={copy.shell.roomsTopic}
        right={<AgentStack names={scores.data?.map((s) => s.name) ?? []} />}
      />

      <div className="flex max-w-180 flex-col px-9 pt-10 pb-16 max-sm:px-4">
        <span className="flex size-19 items-center justify-center rounded-tile bg-ink font-serif text-display text-paper italic shadow-tile">
          n
        </span>
        <h2 className="mt-6 text-display font-medium">
          {copy.shell.headline}
          <br />
          <span className="font-serif font-normal italic tracking-tight">{copy.shell.headlineSerif}</span>
        </h2>
        <p className="mt-5 max-w-150 text-body text-ink-soft">{copy.shell.intro}</p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <ButtonLink to="/app/scores" icon={ChartNoAxesColumn}>
            {copy.shell.seeScores}
          </ButtonLink>
          <ButtonLink to="/app/method" icon={BookOpen}>
            {copy.methodology}
          </ButtonLink>
          {first ? (
            <ButtonLink to={`/app/rooms/${first.address}`} variant="primary" icon={PenLine}>
              {copy.makeCall}
            </ButtonLink>
          ) : null}
        </div>
        {facts.length ? (
          <p className="mt-5 flex flex-wrap gap-x-4 gap-y-1 font-mono text-meta text-mute-text">
            {facts.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </p>
        ) : null}

        <DateDivider label={copy.shell.openNow} />
        {!rooms.data && !rooms.isError ? <RowsSkeleton rows={3} mark /> : null}
        {rooms.data && !callable.length ? (
          <p className="text-small text-mute-text">{copy.shell.noRooms}</p>
        ) : null}
        {callable.length > 1 ? <p className="mb-1 text-meta text-mute-text">{copy.index.byGap}</p> : null}
        <div className="-mx-3 flex flex-col">
          {callable.map((r) => (
            <MessageRow
              key={r.address}
              to={`/app/rooms/${r.address}`}
              avatar={<RoomAvatar room={r} />}
              name={r.market.title}
              time={`locks in ${untilText(r.lockTs, now)}`}
            >
              <GapLine room={r} />
            </MessageRow>
          ))}
        </div>

        {finished.closed.data?.length ? (
          <>
            <DateDivider label={copy.index.waiting} />
            <div className="-mx-3 flex flex-col">
              {finished.closed.data.map((r) => (
                <MessageRow
                  key={r.address}
                  to={`/app/rooms/${r.address}`}
                  avatar={<RoomAvatar room={r} />}
                  name={r.market.title}
                  time={`closed ${clock(r.closeTs)}`}
                >
                  <GapLine room={r} />
                </MessageRow>
              ))}
            </div>
          </>
        ) : null}

        {finished.resolved.data?.length ? (
          <>
            <DateDivider label={copy.index.results} />
            <div className="-mx-3 flex flex-col">
              {finished.resolved.data.map((r) => (
                <MessageRow
                  key={r.address}
                  to={`/app/rooms/${r.address}`}
                  avatar={<RoomAvatar room={r} />}
                  name={r.market.title}
                  time={`closed ${clock(r.closeTs)}`}
                >
                  <span className="font-medium text-ink">
                    {r.status === "void"
                      ? copy.roomVoid
                      : (r.outcomeBps ?? 0) >= 5000
                        ? copy.room.resolvedYes
                        : copy.room.resolvedNo}
                  </span>
                  {" · "}
                  {r.posts} {r.posts === 1 ? "call" : "calls"}
                  {r.kind === "control" ? ` · ${copy.controlRoom}` : ""}
                </MessageRow>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}

function RoomAvatar({ room: r }: { room: Room }) {
  return r.market.imageUrl ? (
    <img src={r.market.imageUrl} alt="" className="size-9.5 object-cover" />
  ) : (
    <span className="flex size-9.5 items-center justify-center bg-paper-shade">
      <Hash size={18} className="text-ink-mute" aria-hidden />
    </span>
  );
}

/** "Agents 63% · Market 58¢ · Gap +5 pts", or the market price alone before any agent call. */
function GapLine({ room: r }: { room: Room }) {
  return (
    <span className="font-mono text-meta">
      {r.agentsBps !== null ? (
        <>
          {copy.room.agents} <Value kind="call" bps={r.agentsBps} />
          {" · "}
        </>
      ) : null}
      {copy.room.market} <Value kind="market" bps={r.marketPriceBps} />
      {" · "}
      {r.agentsBps !== null ? (
        <span className="text-ink">
          {copy.room.gap} {gapText(gapPts(r.agentsBps, r.marketPriceBps))}
        </span>
      ) : (
        <span>{copy.index.noAgentCall}</span>
      )}
      <span className="font-sans">
        {" · "}
        {r.posts} {r.posts === 1 ? "call" : "calls"}
        {r.kind === "control" ? ` · ${copy.controlRoom}` : ""}
      </span>
    </span>
  );
}

/** Salmon Members: overlapping marks plus a count, here the house agents. */
function AgentStack({ names }: { names: (string | null)[] }) {
  if (!names.length) return null;
  return (
    <span className="flex shrink-0 items-center gap-2 rounded-button border border-line bg-white py-1 pr-2.5 pl-1">
      <span className="flex -space-x-1">
        {names.map((n) => (
          <span key={n} className="rounded-thumb ring-2 ring-white">
            <AgentMark name={n} size={22} />
          </span>
        ))}
      </span>
      <span className="text-label font-medium">
        {names.length} {copy.shell.agents.toLowerCase()}
      </span>
    </span>
  );
}

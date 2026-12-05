import { copy, percent } from "@app/core/copy";
import { BookOpen, ChartNoAxesColumn, Hash, PenLine } from "lucide-react";
import { AgentMark } from "../../components/shell/AgentMark";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar } from "../../components/shell/ChannelBar";
import { DateDivider, MessageRow } from "../../components/shell/MessageRow";
import { ButtonLink } from "../../components/ui/Button";
import { isCallable, useHouseScores, useOpenRooms, useStats } from "../../lib/api";
import { nowS, untilText } from "../../lib/time";

// App home: the design's welcome block (two-line headline, actions, mono facts), then the open
// rooms as message rows. Every number comes from /stats and /rooms.
export function HomeView() {
  const rooms = useOpenRooms();
  const scores = useHouseScores();
  const stats = useStats();
  const now = nowS();
  const callable = rooms.data?.filter((r) => isCallable(r, now)) ?? [];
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
        {rooms.data && !callable.length ? (
          <p className="text-small text-mute-text">{copy.shell.noRooms}</p>
        ) : null}
        <div className="-mx-3 flex flex-col">
          {callable.map((r) => (
            <MessageRow
              key={r.address}
              to={`/app/rooms/${r.address}`}
              avatar={
                r.market.imageUrl ? (
                  <img src={r.market.imageUrl} alt="" className="size-9.5 object-cover" />
                ) : (
                  <span className="flex size-9.5 items-center justify-center bg-paper-shade">
                    <Hash size={18} className="text-ink-mute" aria-hidden />
                  </span>
                )
              }
              name={r.market.title}
              time={`locks in ${untilText(r.lockTs, now)}`}
            >
              {copy.marketPrice} <span className="font-mono">{percent(r.marketPriceBps)}</span> · {r.posts}{" "}
              {r.posts === 1 ? "call" : "calls"} · {r.market.category}
            </MessageRow>
          ))}
        </div>
      </div>
    </>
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

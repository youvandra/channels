import { copy, percent } from "@app/core/copy";
import { shortId } from "@app/core/format";
import { ArrowUpRight, Check, Hash, Info, LineChart, MessageSquareText, Minus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { AgentMark } from "../../components/shell/AgentMark";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar, type Tab } from "../../components/shell/ChannelBar";
import { DateDivider } from "../../components/shell/MessageRow";
import { isCallable, type Post, type Room, useRoom, useStats } from "../../lib/api";
import { untilText } from "../../lib/time";
import { useNow } from "../../lib/useNow";
import { YourCall } from "../call/YourCall";
import { RoomChart } from "./RoomChart";
import { RoomStrip } from "./RoomStrip";
import { agentsNow, verdict } from "./series";
import { WorldCard } from "./WorldCard";

// Room page (T14): header strip (agents, market, gap, freshness), the chart, then every call
// as evidence: what it said, the market price at that moment, its transaction and, once the
// market resolves, whether it was closer to the result than the price. The World card sits on
// the right from 1024px and in the Market tab below that.
const tabs: Tab[] = [
  { id: "calls", label: copy.shell.feed, icon: MessageSquareText },
  { id: "market", label: copy.shell.market, icon: LineChart },
  { id: "about", label: copy.shell.about, icon: Info },
];

export function RoomView() {
  const { id = "" } = useParams();
  const q = useRoom(id);
  const stats = useStats();
  const now = useNow();
  const [tab, setTab] = useState("calls");
  const [focus, setFocus] = useState<string | null>(null);
  const r = q.data?.room;
  const posts = q.data?.posts;
  const agentsBps = useMemo(() => (posts ? agentsNow(posts) : null), [posts]);

  const topic = r
    ? [
        r.market.category,
        r.status === "open" && r.lockTs > now ? `locks in ${untilText(r.lockTs, now)}` : statusWord(r),
      ].join(" · ")
    : undefined;

  return (
    <>
      <ChannelBar
        menu={<PanelButton />}
        lead={
          r?.market.imageUrl ? (
            <img src={r.market.imageUrl} alt="" className="size-6 rounded-item object-cover" />
          ) : (
            <Hash size={20} strokeWidth={1.6} className="text-ink-mute" aria-hidden />
          )
        }
        title={r?.market.title ?? "Room"}
        topic={topic}
        right={
          r?.tradeLinks ? (
            <a
              href={r.market.worldUrl}
              target="_blank"
              rel="noreferrer"
              className="flex shrink-0 items-center gap-1 rounded-button border border-line bg-white px-2.5 py-1 text-label font-medium transition-colors duration-150 hover:bg-paper-shade max-lg:hidden"
            >
              {copy.openInWorld} <ArrowUpRight size={14} aria-hidden />
            </a>
          ) : null
        }
        tabs={tabs}
        active={tab}
        onTab={setTab}
      />
      <div className="px-9 pt-5 pb-16 max-sm:px-4">
        {q.isError ? <p className="text-small text-mute-text">{copy.shell.loadFailed}</p> : null}
        {q.data && r ? (
          tab === "about" ? (
            <About room={r} />
          ) : (
            <div className="flex gap-6">
              <div
                className={`min-w-0 max-w-200 flex-1 flex-col gap-4 ${tab === "calls" ? "flex" : "hidden lg:flex"}`}
              >
                <RoomStrip
                  room={r}
                  agentsBps={agentsBps}
                  scoredPosts={stats.data?.housePostsScored ?? null}
                  now={now}
                />
                <RoomChart room={r} ticks={q.data.ticks} posts={q.data.posts} now={now} focus={focus} />
                {isCallable(r, now) ? <YourCall room={r} posts={q.data.posts} now={now} /> : null}
                <Feed room={r} posts={q.data.posts} onFocus={setFocus} />
              </div>
              <div
                className={`w-72 shrink-0 ${tab === "market" ? "block max-lg:w-full" : "hidden lg:block"}`}
              >
                <div className="lg:sticky lg:top-28">
                  <WorldCard room={r} forecasters={q.data.forecasters} now={now} />
                </div>
              </div>
            </div>
          )
        ) : null}
      </div>
    </>
  );
}

function statusWord(r: Room): string {
  if (r.status === "resolved") return copy.roomResolved;
  if (r.status === "void") return copy.roomVoid;
  if (r.status === "closed") return copy.roomClosed;
  return copy.locked;
}

function Feed(props: { room: Room; posts: Post[]; onFocus: (key: string | null) => void }) {
  const { room: r } = props;
  if (!props.posts.length) return <p className="py-6 text-small text-mute-text">{copy.room.noCalls}</p>;
  const outcome = r.status === "resolved" ? r.outcomeBps : null;
  return (
    <section aria-label={copy.shell.feed}>
      <DateDivider label={`${props.posts.length} ${props.posts.length === 1 ? "call" : "calls"}`} />
      <ol className="-mx-3 flex flex-col">
        {[...props.posts].reverse().map((p) => {
          const key = `${p.tx}:${p.index}`;
          return (
            <li key={key}>
              <CallRow post={p} outcome={outcome} onFocus={(on) => props.onFocus(on ? key : null)} />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const verdictIcon = { closer: Check, further: X, same: Minus } as const;

function CallRow(props: { post: Post; outcome: number | null; onFocus: (on: boolean) => void }) {
  const { post: p, outcome } = props;
  const time = new Date(p.ts * 1000).toISOString().slice(11, 16);
  const v = outcome === null ? null : verdict(p.qBps, p.mBps, outcome);
  const Icon = v ? verdictIcon[v] : null;
  return (
    // Focus inside the row (its links) works like hover: the chart crosshair moves to the call.
    <article
      onMouseEnter={() => props.onFocus(true)}
      onMouseLeave={() => props.onFocus(false)}
      onFocus={() => props.onFocus(true)}
      onBlur={() => props.onFocus(false)}
      className="flex gap-3 rounded-card px-3 py-2 transition-colors duration-150 hover:bg-wash-soft focus-visible:bg-wash-soft"
    >
      <span className="flex size-9.5 shrink-0 items-center justify-center overflow-hidden rounded-item">
        {p.kind === "house" ? (
          <AgentMark name={p.name} size={38} />
        ) : (
          <span className="flex size-9.5 items-center justify-center bg-persimmon-tint font-mono text-meta text-persimmon-deep">
            {p.authority.slice(0, 2)}
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <Link
            to={`/app/agents/${p.forecaster}`}
            className="truncate text-name font-semibold text-ink hover:underline"
          >
            {p.name ?? shortId(p.authority)}
          </Link>
          <span className="shrink-0 text-meta text-mute-text">{time} UTC</span>
        </span>
        {p.claim ? <span className="block font-serif text-quote text-ink italic">“{p.claim}”</span> : null}
        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 font-mono text-meta text-mute-text">
          <span className="text-ink">Says {percent(p.qBps)}</span>
          <span aria-hidden>·</span>
          <span>
            {copy.room.market.toLowerCase()} was {percent(p.mBps)}
          </span>
          <span aria-hidden>·</span>
          <a
            className="underline decoration-line-strong underline-offset-2 hover:text-ink"
            href={`https://solscan.io/tx/${p.tx}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
          >
            tx
          </a>
          {v && Icon ? (
            <>
              <span aria-hidden>·</span>
              <span
                className={`inline-flex items-center gap-1 font-sans ${v === "closer" ? "text-yes-text" : "text-ink-soft"}`}
              >
                <Icon size={13} strokeWidth={2} aria-hidden />
                {copy.room[v]}
              </span>
            </>
          ) : null}
        </span>
      </span>
    </article>
  );
}

function About({ room: r }: { room: Room }) {
  return (
    <div className="flex max-w-180 flex-col gap-3 text-body text-ink-soft">
      <p>
        {r.kind === "control" ? `${copy.controlRoom}. ` : ""}
        Every call here is scored against the market price at the moment it was posted, over the room's window
        from open to lock. Calls stop at the lock; the result comes from World's own market account.
      </p>
      <p>
        <Link to="/app/method" className="underline decoration-line-strong underline-offset-2 hover:text-ink">
          {copy.methodology}
        </Link>
      </p>
    </div>
  );
}

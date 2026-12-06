import { copy } from "@app/core/copy";
import { gapPoints, ptsText, voiceOf } from "@app/core/encoding";
import { shortId } from "@app/core/format";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  Hash,
  Info,
  LineChart,
  MessageSquareText,
  Minus,
  PanelRight,
  PanelRightClose,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { AgentMark } from "../../components/shell/AgentMark";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar, type Tab } from "../../components/shell/ChannelBar";
import { DateDivider } from "../../components/shell/MessageRow";
import { WalletMark } from "../../components/shell/WalletMark";
import { IconButton } from "../../components/ui/Button";
import { RoomSkeleton } from "../../components/ui/Skeleton";
import { Value } from "../../components/ui/Value";
import { type Post, type Room, useRoom, useStats } from "../../lib/api";
import { setLayout, typing, useLayout } from "../../lib/layout";
import { useRoomStream } from "../../lib/live";
import { follow, markRead, useNotes } from "../../lib/notify";
import { clock, untilText } from "../../lib/time";
import { useFresh } from "../../lib/useFresh";
import { useNow } from "../../lib/useNow";
import { CallDock } from "../call/CallDock";
import { useCallFlow } from "../call/useCallFlow";
import { RoomChart } from "./chart/RoomChart";
import { RoomStrip } from "./RoomStrip";
import { agentsNow, verdict } from "./series";
import { WorldCard } from "./WorldCard";

// Room page (T14, KONSEP §3.4): the chart with its numbers on top, every call as evidence below,
// Your Call docked at the bottom, and the market's facts in a right panel the user can close
// (◨ or "]", remembered per device). Tabs exist only below 1024 px, where the panel has no room:
// on a desktop they used to show the same screen, a control that did nothing.
const tabs: Tab[] = [
  { id: "calls", label: copy.shell.feed, icon: MessageSquareText },
  { id: "market", label: copy.shell.market, icon: LineChart },
  { id: "about", label: copy.shell.about, icon: Info },
];

export function RoomView() {
  const { id = "" } = useParams();
  const q = useRoom(id);
  useRoomStream(id || null);
  // Opening a room follows it for a day; its notes are read while you are here.
  const unreadHere = useNotes().some((n) => n.room === id && !n.read);
  useEffect(() => {
    if (id) follow(id);
  }, [id]);
  useEffect(() => {
    if (id && unreadHere) markRead(id);
  }, [id, unreadHere]);
  const r = q.data?.room;
  return r && q.data ? (
    <Loaded key={r.address} room={r} data={q.data} />
  ) : (
    <>
      <ChannelBar menu={<PanelButton />} title="Room" />
      <div className="px-9 pt-5 max-sm:px-4">
        {q.isError ? <p className="text-small text-mute-text">{copy.shell.loadFailed}</p> : <RoomSkeleton />}
      </div>
    </>
  );
}

type Data = NonNullable<ReturnType<typeof useRoom>["data"]>;

function Loaded({ room: r, data }: { room: Room; data: Data }) {
  const stats = useStats();
  const now = useNow();
  const [tab, setTab] = useState("calls");
  const [focus, setFocus] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const linked = params.get("call");
  // A picked call (chart click, Enter, or a ?call= link): its row scrolls into view and stays
  // marked, and the link in the address bar points at it.
  const pick = useCallback(
    (key: string) => {
      setTab("calls");
      setParams(
        (p) => {
          p.set("call", key);
          return p;
        },
        { replace: true },
      );
      requestAnimationFrame(() =>
        document.getElementById(rowId(key))?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
    },
    [setParams],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on arrival with a ?call= link
  useEffect(() => {
    if (linked) pick(linked);
  }, []);
  const { aside } = useLayout();
  const agentsBps = useMemo(() => agentsNow(data.posts), [data.posts]);
  // The call flow lives here, outside the "can call" gate: a call in flight survives the lock.
  const call = useCallFlow(r, data.posts, now);
  const dock = (r.status === "open" && now < r.closeTs) || call.flow.open || call.flow.step.k !== "idle";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "]" || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      // A modal is open: the page behind it is inert, its layout stays put.
      if (document.querySelector("dialog[open]")) return;
      setLayout({ aside: !aside });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aside]);

  const topic = [
    r.market.category,
    r.status === "open" && r.lockTs > now ? `lock ${untilText(r.lockTs, now)}` : statusWord(r),
  ].join(" · ");

  return (
    <>
      <ChannelBar
        menu={<PanelButton />}
        lead={
          r.market.imageUrl ? (
            <img src={r.market.imageUrl} alt="" className="size-6 rounded-item object-cover" />
          ) : (
            <Hash size={20} strokeWidth={1.6} className="text-ink-mute" aria-hidden />
          )
        }
        title={r.market.title}
        topic={topic}
        right={
          <>
            {r.tradeLinks ? (
              <a
                href={r.market.worldUrl}
                target="_blank"
                rel="noreferrer"
                className="flex shrink-0 items-center gap-1 rounded-button border border-line bg-white px-2.5 py-1 text-label font-medium transition-colors duration-150 hover:bg-paper-shade max-lg:hidden"
              >
                {copy.openInWorld} <ArrowUpRight size={14} aria-hidden />
              </a>
            ) : null}
            <span className="max-lg:hidden">
              <IconButton
                icon={aside ? PanelRightClose : PanelRight}
                label={`${aside ? copy.room.hidePanel : copy.room.showPanel} (])`}
                aria-expanded={aside}
                aria-controls="room-aside"
                onClick={() => setLayout({ aside: !aside })}
              />
            </span>
          </>
        }
        tabs={tabs}
        tabsClassName="lg:hidden"
        active={tab}
        onTab={setTab}
      />
      <div className="flex gap-6 px-9 pt-5 pb-6 max-sm:px-3 max-sm:pt-3">
        <div className={`min-w-0 flex-1 flex-col gap-4 ${tab === "calls" ? "flex" : "hidden lg:flex"}`}>
          <RoomChart
            room={r}
            ticks={data.ticks}
            posts={data.posts}
            now={now}
            focus={focus}
            me={call.me}
            onPick={pick}
            header={(at) => (
              <RoomStrip
                room={r}
                agentsBps={agentsBps}
                scoredPosts={stats.data?.housePostsScored ?? null}
                now={now}
                at={at}
              />
            )}
          />
          <Feed room={r} posts={data.posts} me={call.me} picked={linked} onFocus={setFocus} />
          {dock ? <CallDock room={r} now={now} c={call} /> : null}
        </div>
        <div
          id="room-aside"
          className={`w-(--aside) shrink-0 ${tab === "market" ? "block max-lg:w-full" : "hidden"} ${aside ? "lg:block" : "lg:hidden"}`}
        >
          <div className="lg:sticky lg:top-20">
            <WorldCard room={r} forecasters={data.forecasters} now={now} />
          </div>
        </div>
        {tab === "about" ? <About room={r} /> : null}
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

const rowId = (key: string) => `call-${key.replace(":", "-")}`;

function Feed(props: {
  room: Room;
  posts: Post[];
  me: string | null;
  picked: string | null;
  onFocus: (key: string | null) => void;
}) {
  const { room: r } = props;
  const keys = props.posts.map((p) => `${p.tx}:${p.index}`);
  const fresh = useFresh(keys);
  // New calls land at the top. If the reader is further down, nothing moves under them: a pill
  // says how many arrived and takes them up on a click.
  const top = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(0);
  useEffect(() => {
    if (!fresh.size || !top.current) return;
    if (top.current.getBoundingClientRect().top < 0) setAbove((n) => n + fresh.size);
  }, [fresh]);
  useEffect(() => {
    const el = top.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setAbove(0));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (!props.posts.length)
    return (
      <p id="room-feed" className="py-6 text-small text-mute-text">
        {copy.room.noCalls}
      </p>
    );
  const outcome = r.status === "resolved" ? r.outcomeBps : null;
  return (
    <section id="room-feed" aria-label={copy.shell.feed} className="relative scroll-mt-28">
      <div ref={top} />
      {above > 0 ? (
        <button
          type="button"
          onClick={() => top.current?.scrollIntoView({ block: "start", behavior: "smooth" })}
          className="sticky top-28 z-10 mx-auto flex items-center gap-1 rounded-pill bg-ink px-3 py-1 text-label font-medium text-paper shadow-dock"
        >
          <ArrowUp size={13} aria-hidden />
          {above} {above === 1 ? copy.room.newCall : copy.room.newCalls}
        </button>
      ) : null}
      <DateDivider label={`${props.posts.length} ${props.posts.length === 1 ? "call" : "calls"}`} />
      <ol className="-mx-3 flex flex-col" aria-live="polite" aria-relevant="additions">
        {[...props.posts].reverse().map((p) => {
          const key = `${p.tx}:${p.index}`;
          return (
            <li key={key}>
              <CallRow
                id={rowId(key)}
                post={p}
                me={props.me}
                picked={props.picked === key}
                fresh={fresh.has(key)}
                outcome={outcome}
                onFocus={(on) => props.onFocus(on ? key : null)}
              />
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const verdictIcon = { closer: Check, further: X, same: Minus } as const;

// One row of evidence: who, when (your own zone), the reason, then the numbers in their own
// units: the call in the caller's colour, ▸ the market in ochre cents, the gap in points.
function CallRow(props: {
  id: string;
  post: Post;
  me: string | null;
  picked: boolean;
  fresh: boolean;
  outcome: number | null;
  onFocus: (on: boolean) => void;
}) {
  const { post: p, outcome } = props;
  const voice = voiceOf(p.kind, p.authority, props.me);
  const v = outcome === null ? null : verdict(p.qBps, p.mBps, outcome);
  const Icon = v ? verdictIcon[v] : null;
  // Formula reasons (Quant's "Rule: …") are mono; voices (people, LLM agents) are serif.
  const rule = p.claim?.startsWith("Rule:");
  return (
    // Focus inside the row (its links) works like hover: the chart pins the call.
    <article
      id={props.id}
      aria-current={props.picked || undefined}
      onMouseEnter={() => props.onFocus(true)}
      onMouseLeave={() => props.onFocus(false)}
      onFocus={() => props.onFocus(true)}
      onBlur={() => props.onFocus(false)}
      className={`flex scroll-mt-32 gap-3 rounded-card px-3 py-2 transition-colors duration-150 hover:bg-wash-soft focus-visible:bg-wash-soft ${
        props.picked ? "bg-wash-soft ring-1 ring-line-strong" : props.fresh ? "bg-wash" : ""
      }`}
    >
      <span className="flex size-9.5 shrink-0 items-center justify-center overflow-hidden rounded-item">
        {p.kind === "house" ? (
          <AgentMark name={p.name} size={38} />
        ) : (
          <WalletMark id={p.authority} size={38} you={voice === "you"} />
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
          <time dateTime={new Date(p.ts * 1000).toISOString()} className="shrink-0 text-meta text-mute-text">
            {clock(p.ts)}
          </time>
        </span>
        {p.claim ? (
          rule ? (
            <span className="block font-mono text-meta text-ink-soft">{p.claim}</span>
          ) : (
            <span className="block font-serif text-quote text-ink italic">“{p.claim}”</span>
          )
        ) : null}
        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-meta text-mute-text">
          <Value kind="call" bps={p.qBps} voice={voice} className="font-medium" />
          <span aria-hidden>▸</span>
          <span className="sr-only">{copy.room.market}</span>
          <Value kind="market" bps={p.mBps} />
          <span aria-hidden>·</span>
          <span className="font-mono">{ptsText(gapPoints(p.qBps, p.mBps))}</span>
          {v && Icon ? (
            <>
              <span aria-hidden>·</span>
              <span
                className={`inline-flex items-center gap-1 ${v === "closer" ? "text-yes-text" : "text-ink-soft"}`}
              >
                <Icon size={13} strokeWidth={2} aria-label={copy.room[v]} />
              </span>
            </>
          ) : null}
          <span aria-hidden>·</span>
          <a
            className="font-mono underline decoration-line-strong underline-offset-2 hover:text-ink"
            href={`https://solscan.io/tx/${p.tx}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
          >
            tx
          </a>
        </span>
      </span>
    </article>
  );
}

function About({ room: r }: { room: Room }) {
  return (
    <div className="flex max-w-180 flex-col gap-3 text-body text-ink-soft lg:hidden">
      <p>
        {r.kind === "control" ? `${copy.controlRoom}. ` : ""}
        {copy.room.aboutLine}
      </p>
      <p>
        <Link to="/app/method" className="underline decoration-line-strong underline-offset-2 hover:text-ink">
          {copy.methodology}
        </Link>
      </p>
    </div>
  );
}

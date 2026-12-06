import { product } from "@app/config/constants";
import { copy, percent } from "@app/core/copy";
import { shortId } from "@app/core/format";
import { ArrowRight, ArrowUpRight, Hash } from "lucide-react";
import { Link } from "react-router";
import { AgentMark } from "../../components/shell/AgentMark";
import { WalletMark } from "../../components/shell/WalletMark";
import { ButtonLink } from "../../components/ui/Button";
import {
  isCallable,
  type Post,
  type Room,
  useFinishedRooms,
  useOpenRooms,
  useRoom,
  useStats,
} from "../../lib/api";
import { untilText } from "../../lib/time";
import { useNow } from "../../lib/useNow";
import { byGap } from "../home/order";
import { RoomChart } from "../room/RoomChart";
import { agentsNow, gapPts, gapText } from "../room/series";
import { SiteFooter } from "../site/SitePage";
import { pickShown } from "./pick";

// Landing (T19, direction B "one live room"): the headline, then one room shown live (numbers,
// chart, latest calls; which room: pick.ts), three steps and the public numbers from /stats. The
// main button goes to the room taking calls with the widest gap, whichever room is shown.
export function LandingPage() {
  const now = useNow(15_000);
  const open = useOpenRooms();
  const finished = useFinishedRooms();
  const callable = byGap(open.data?.filter((r) => isCallable(r, now)) ?? []);
  const stopped = [...(open.data?.filter((r) => !isCallable(r, now)) ?? []), ...(finished.closed.data ?? [])];
  const pick = pickShown(callable, stopped, finished.resolved.data ?? []);
  const call = callable[0];

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <Nav />
      <main className="mx-auto w-full max-w-300 flex-1 px-6 max-sm:px-4">
        <section className="pt-16 pb-9 text-center max-sm:pt-10">
          <h1 className="text-display font-medium sm:text-hero">
            {copy.shell.headline}{" "}
            <span className="font-serif font-normal italic">{copy.shell.headlineSerif}</span>
          </h1>
          <p className="mx-auto mt-5 max-w-150 text-lead text-ink-soft">{copy.landing.lead}</p>
          <div className="mt-7 flex flex-wrap justify-center gap-2.5">
            <ButtonLink to={call ? `/app/rooms/${call.address}` : "/app"} variant="primary">
              {call ? copy.makeCall : copy.site.openApp} <ArrowRight size={16} aria-hidden />
            </ButtonLink>
            <ButtonLink to="/app">{copy.landing.allRooms}</ButtonLink>
          </div>
        </section>

        {pick ? (
          <LiveRoom address={pick.address} now={now} />
        ) : open.data && finished.resolved.data ? (
          <p className="text-center text-small text-mute-text">{copy.landing.noRoom}</p>
        ) : null}

        <Steps />
        <Numbers />
      </main>
      <SiteFooter />
    </div>
  );
}

function Nav() {
  const links = [
    { to: "/app", label: copy.shell.rooms },
    { to: "/app/scores", label: copy.shell.scores },
    { to: "/stats", label: copy.site.stats },
  ];
  return (
    <header className="mx-auto flex h-18 w-full max-w-300 items-center justify-between px-6 max-sm:px-4">
      <Link to="/" className="flex items-center gap-2.5 text-title font-semibold text-ink">
        <span className="flex size-8 items-center justify-center rounded-item bg-ink pb-0.5 font-serif text-title text-paper italic">
          n
        </span>
        {product.name}
      </Link>
      <nav className="flex items-center gap-7 text-nav text-ink-soft">
        {links.map((l) => (
          <Link key={l.to} to={l.to} className="hover:text-ink max-sm:hidden">
            {l.label}
          </Link>
        ))}
        <ButtonLink to="/app" variant="primary">
          {copy.site.openApp}
        </ButtonLink>
      </nav>
    </header>
  );
}

function LiveRoom(props: { address: string; now: number }) {
  const q = useRoom(props.address);
  const r = q.data?.room;
  if (!q.data || !r) return <div className="h-80 rounded-card border border-line bg-white shadow-card" />;
  const posts = q.data.posts;
  const agentsBps = agentsNow(posts);
  const latest = [...posts].reverse().slice(0, 3);
  const live = isCallable(r, props.now);

  return (
    <section
      aria-label={r.market.title}
      className="flex overflow-hidden rounded-card border border-line bg-white shadow-card max-lg:flex-col"
    >
      <div className="min-w-0 flex-1 p-6 max-sm:p-4 lg:border-r lg:border-line">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to={`/app/rooms/${r.address}`} className="flex min-w-0 items-center gap-2.5 hover:underline">
            {r.market.imageUrl ? (
              <img src={r.market.imageUrl} alt="" className="size-6.5 rounded-pill object-cover" />
            ) : (
              <Hash size={20} className="text-ink-mute" aria-hidden />
            )}
            <span className="truncate text-title font-semibold text-ink">{r.market.title}</span>
          </Link>
          <RoomState room={r} live={live} now={props.now} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-7 gap-y-2">
          <Figure label={copy.room.agents} swatch="bg-ink">
            {agentsBps === null ? "—" : percent(agentsBps)}
          </Figure>
          <Figure label={copy.room.market} swatch="bg-market">
            {percent(r.marketPriceBps)}
          </Figure>
          {agentsBps !== null ? (
            <span className="rounded-pill bg-ink px-3 py-1 font-mono text-small text-white">
              {copy.room.gap} {gapText(gapPts(agentsBps, r.marketPriceBps))}
            </span>
          ) : null}
        </div>
        <div className="mt-4">
          <RoomChart room={r} ticks={q.data.ticks} posts={posts} now={props.now} focus={null} />
        </div>
      </div>
      <div className="flex shrink-0 flex-col bg-paper px-5 py-5 max-lg:border-t max-lg:border-line lg:w-88">
        <p className="text-label text-mute-text">{copy.landing.latestCalls}</p>
        {latest.length ? (
          <ol className="mt-1">
            {latest.map((p) => (
              <li key={`${p.tx}:${p.index}`} className="border-b border-rule py-3 last:border-0">
                <LatestCall post={p} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-small text-ink-soft">{copy.landing.noCalls}</p>
        )}
        <div className="mt-auto pt-3">
          <ButtonLink to={`/app/rooms/${r.address}`}>
            {live ? copy.landing.callRoom : copy.landing.seeRoom} <ArrowRight size={16} aria-hidden />
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

function RoomState(props: { room: Room; live: boolean; now: number }) {
  const r = props.room;
  if (props.live) {
    return (
      <span className="flex items-center gap-1.5 text-small text-ink-soft">
        <span aria-hidden className="size-1.5 rounded-pill bg-online" />
        {copy.landing.closesIn} {untilText(r.lockTs, props.now)}
      </span>
    );
  }
  const resolved = r.status === "resolved" && r.outcomeBps !== null;
  const result = !resolved
    ? copy.index.waiting
    : (r.outcomeBps ?? 0) >= 5000
      ? copy.room.resolvedYes
      : copy.room.resolvedNo;
  return (
    <span className="text-small text-ink-soft">
      {resolved ? copy.landing.lastResult : copy.landing.callsClosed} · {result}
    </span>
  );
}

function Figure(props: { label: string; swatch: string; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline gap-2 text-small text-mute-text">
      <span aria-hidden className={`h-0.5 w-3.5 -translate-y-1 rounded-pill ${props.swatch}`} />
      {props.label}
      <span className="font-mono text-lead text-ink max-sm:text-title">{props.children}</span>
    </span>
  );
}

function LatestCall({ post: p }: { post: Post }) {
  return (
    <article>
      <p className="flex items-center gap-2 text-name font-semibold text-ink">
        <span className="flex size-6.5 shrink-0 overflow-hidden rounded-item">
          {p.kind === "house" ? (
            <AgentMark name={p.name} size={26} />
          ) : (
            <WalletMark id={p.authority} size={26} />
          )}
        </span>
        <Link to={`/app/agents/${p.forecaster}`} className="truncate hover:underline">
          {p.name ?? shortId(p.authority)}
        </Link>
        <time className="font-mono text-meta font-normal text-mute-text">
          {new Date(p.ts * 1000).toISOString().slice(11, 16)}
        </time>
      </p>
      {p.claim ? <p className="mt-1.5 font-serif text-quote text-ink-soft italic">“{p.claim}”</p> : null}
      <p className="mt-1.5 font-mono text-meta text-mute-text">
        says {percent(p.qBps)} · {copy.room.market.toLowerCase()} was {percent(p.mBps)} ·{" "}
        <a
          href={`https://solscan.io/tx/${p.tx}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-line-strong underline-offset-2 hover:text-ink"
        >
          tx
        </a>
      </p>
    </article>
  );
}

function Steps() {
  return (
    <section className="grid gap-8 py-14 sm:grid-cols-3 sm:gap-0">
      {copy.landing.steps.map((s, i) => (
        <div key={s.n} className={i ? "sm:border-l sm:border-line sm:pl-7" : "sm:pr-7"}>
          <p className="font-mono text-small text-persimmon-deep">{s.n}</p>
          <h2 className="mt-2.5 text-title font-semibold text-ink">{s.h}</h2>
          <p className="mt-1.5 text-body text-ink-soft">{s.p}</p>
        </div>
      ))}
    </section>
  );
}

function Numbers() {
  const s = useStats().data;
  if (!s) return null;
  const n = (v: number) => v.toLocaleString("en-US");
  return (
    <p className="flex flex-wrap justify-center gap-x-7 gap-y-1 pb-12 font-mono text-small text-mute-text">
      <span>
        {n(s.posts)} {copy.landing.callsOnChain}
      </span>
      <span>
        {n(s.ticks)} {copy.landing.priceTicks}
      </span>
      <span>
        {n(s.roomsScored)} {copy.landing.roomsScored}
      </span>
      <Link to="/stats" className="inline-flex items-center gap-1 hover:text-ink">
        {n(s.outsideWallets)} {copy.landing.outsideWallets} <ArrowUpRight size={13} aria-hidden />
      </Link>
    </p>
  );
}

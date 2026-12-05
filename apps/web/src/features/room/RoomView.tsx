import { copy, percent } from "@app/core/copy";
import { shortId } from "@app/core/format";
import { ArrowUpRight, Hash, Info, LineChart, MessageSquareText } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router";
import { AgentMark } from "../../components/shell/AgentMark";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar, type Tab } from "../../components/shell/ChannelBar";
import { DateDivider, MessageRow } from "../../components/shell/MessageRow";
import { type Post, useRoom } from "../../lib/api";
import { nowS, untilText } from "../../lib/time";

// Room in the shell: Channel Bar with the market, then its calls as message rows. The chart,
// proof row and World card arrive with the room page (T14).
const tabs: Tab[] = [
  { id: "calls", label: copy.shell.feed, icon: MessageSquareText },
  { id: "market", label: copy.shell.market, icon: LineChart },
  { id: "about", label: copy.shell.about, icon: Info },
];

export function RoomView() {
  const { id = "" } = useParams();
  const q = useRoom(id);
  const [tab, setTab] = useState("calls");
  const r = q.data?.room;
  const now = nowS();
  const topic = r
    ? [
        r.market.category,
        r.lockTs > now ? `locks in ${untilText(r.lockTs, now)}` : copy.locked,
        `${copy.marketPrice} ${percent(r.marketPriceBps)}`,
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
              className="flex shrink-0 items-center gap-1 rounded-button border border-line bg-white px-2.5 py-1 text-label font-medium transition-colors duration-150 hover:bg-paper-shade"
            >
              {copy.openInWorld} <ArrowUpRight size={14} aria-hidden />
            </a>
          ) : null
        }
        tabs={tabs}
        active={tab}
        onTab={setTab}
      />
      <div className="max-w-180 px-9 pt-6 pb-16 max-sm:px-4">
        {q.isError ? <p className="text-small text-mute-text">{copy.shell.loadFailed}</p> : null}
        {q.data ? (
          <>
            <DateDivider label={`${q.data.posts.length} ${q.data.posts.length === 1 ? "call" : "calls"}`} />
            <div className="-mx-3 flex flex-col">
              {[...q.data.posts].reverse().map((p) => (
                <CallRow key={`${p.tx}:${p.index}`} post={p} />
              ))}
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}

function CallRow({ post: p }: { post: Post }) {
  const time = new Date(p.ts * 1000).toISOString().slice(11, 16);
  return (
    <MessageRow
      avatar={
        p.kind === "house" ? (
          <AgentMark name={p.name} size={38} />
        ) : (
          <span className="flex size-9.5 items-center justify-center bg-persimmon-tint font-mono text-meta text-persimmon-deep">
            {p.authority.slice(0, 2)}
          </span>
        )
      }
      name={p.name ?? shortId(p.authority)}
      time={`${time} UTC`}
    >
      {p.claim ? <span className="block font-serif text-quote text-ink italic">“{p.claim}”</span> : null}
      <span className="mt-1 block font-mono text-meta text-mute-text">
        Says {percent(p.qBps)} · {copy.marketPrice.toLowerCase()} was {percent(p.mBps)} ·{" "}
        <a
          className="underline decoration-line-strong underline-offset-2 hover:text-ink"
          href={`https://solscan.io/tx/${p.tx}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
        >
          tx
        </a>
      </span>
    </MessageRow>
  );
}

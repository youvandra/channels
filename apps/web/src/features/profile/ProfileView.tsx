import { copy, countOf, points } from "@app/core/copy";
import { gapPoints, ptsText } from "@app/core/encoding";
import { shortId } from "@app/core/format";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { AgentMark } from "../../components/shell/AgentMark";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar } from "../../components/shell/ChannelBar";
import { DateDivider } from "../../components/shell/MessageRow";
import { WalletMark } from "../../components/shell/WalletMark";
import { CellsSkeleton, RowsSkeleton } from "../../components/ui/Skeleton";
import { Value } from "../../components/ui/Value";
import { type ForecasterStats, type Post, type RoomResult, useForecaster } from "../../lib/api";
import { anyDash, cells } from "../../lib/score";
import { clock } from "../../lib/time";

// Profile (T16) for a house agent or a wallet, by forecaster address or wallet: its numbers as on
// the scoreboard, every room it is in (a call shows before its room is scored; losses shown as
// they are), then its latest calls with their transactions.
export function ProfileView() {
  const { id = "" } = useParams();
  const q = useForecaster(id);
  const f = q.data?.forecaster;
  const house = f?.kind === "house";
  return (
    <>
      <ChannelBar
        menu={<PanelButton />}
        lead={
          f ? house ? <AgentMark name={f.name} size={24} /> : <WalletMark id={f.authority} size={24} /> : null
        }
        title={f ? (f.name ?? shortId(f.authority)) : "Profile"}
        topic={f ? (house ? copy.profile.agent : `${copy.profile.wallet} ${f.authority}`) : undefined}
        right={
          f ? (
            <a
              href={`https://solscan.io/account/${f.authority}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
              className="flex shrink-0 items-center gap-1 rounded-button border border-line bg-white px-2.5 py-1 text-label font-medium transition-colors duration-150 hover:bg-paper-shade"
            >
              Solscan <ArrowUpRight size={14} aria-hidden />
            </a>
          ) : null
        }
      />
      <div className="flex max-w-200 flex-col px-9 pt-6 pb-16 max-sm:px-4">
        {q.isError ? (
          <p className="text-small text-mute-text">
            {String(q.error).includes(" 404") ? copy.profile.notFound : copy.shell.loadFailed}
          </p>
        ) : null}
        {!q.data && !q.isError ? (
          <>
            <CellsSkeleton />
            <div className="mt-8">
              <RowsSkeleton rows={4} />
            </div>
          </>
        ) : null}
        {q.data && f ? (
          <>
            <Numbers f={f} />
            {anyDash([f]) ? <p className="mt-2 text-meta text-mute-text">{copy.board.dash}</p> : null}
            <DateDivider label={countOf(q.data.rooms.length, "room")} />
            {q.data.rooms.length ? (
              <ul className="-mx-3 flex flex-col">
                {q.data.rooms.map((r) => (
                  <li key={r.room.address}>
                    <RoomLine r={r} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-small text-mute-text">{copy.profile.noRooms}</p>
            )}
            {q.data.posts.length ? (
              <>
                <DateDivider label={`${f.posts} ${f.posts === 1 ? "call" : "calls"}`} />
                <ol className="-mx-3 flex flex-col">
                  {q.data.posts.map((p) => (
                    <li key={`${p.tx}:${p.index}`}>
                      <CallLine p={p} title={titleOf(q.data.rooms, p.room)} />
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}

const titleOf = (rooms: RoomResult[], address: string) =>
  rooms.find((r) => r.room.address === address)?.room.market.title ?? shortId(address);

function Numbers({ f }: { f: ForecasterStats }) {
  return (
    <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-card border border-line bg-line shadow-card max-sm:grid-cols-2">
      <Cell label={copy.board.total} value={cells.total(f)} />
      <Cell label={copy.board.record} value={cells.record(f)} sans />
      <Cell label={copy.board.perRoom} value={cells.perRoom(f)} sub={cells.range(f) || undefined} />
      <Cell label={copy.board.status} value={cells.status(f)} sans />
      <Cell label={copy.board.control} value={cells.control(f)} />
      <Cell label={copy.profile.calls} value={String(f.posts)} />
    </dl>
  );
}

function Cell(props: { label: string; value: string; sub?: string; sans?: boolean }) {
  return (
    <div className="flex flex-col gap-1 bg-white px-4 py-3">
      <dt className="text-label text-mute-text">{props.label}</dt>
      <dd className={`text-title font-semibold text-ink tabular-nums ${props.sans ? "" : "font-mono"}`}>
        {props.value}
        {props.sub ? (
          <span className="ml-1.5 font-mono text-meta font-normal text-mute-text">{props.sub}</span>
        ) : null}
      </dd>
    </div>
  );
}

function Line(props: { to: string; title: string; time: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-card px-3 py-2 transition-colors duration-150 hover:bg-wash-soft">
      <span className="flex items-baseline gap-2">
        <Link to={props.to} className="truncate text-name font-semibold text-ink hover:underline">
          {props.title}
        </Link>
        <span className="shrink-0 text-meta text-mute-text">{props.time}</span>
      </span>
      {props.children}
    </div>
  );
}

function RoomLine({ r }: { r: RoomResult }) {
  const room = r.room;
  const result =
    room.status === "resolved"
      ? (room.outcomeBps ?? 0) >= 5000
        ? copy.room.resolvedYes
        : copy.room.resolvedNo
      : room.status === "void"
        ? copy.roomVoid
        : room.status === "closed"
          ? copy.roomClosed
          : copy.roomOpen;
  return (
    <Line to={`/app/rooms/${room.address}`} title={room.market.title} time={clock(room.closeTs)}>
      <span className="flex flex-wrap items-center gap-x-1.5 font-mono text-meta text-mute-text">
        <span className="text-ink">
          {copy.profile.lastCall} {r.qBps === null ? copy.room.noCall : <Value kind="call" bps={r.qBps} />}
        </span>
        <span aria-hidden>·</span>
        <span className="font-sans">{result}</span>
        {room.kind === "control" ? (
          <>
            <span aria-hidden>·</span>
            <span className="font-sans">{copy.controlRoom}</span>
          </>
        ) : null}
        {r.late ? (
          <>
            <span aria-hidden>·</span>
            <span className="font-sans">{copy.profile.lateJoin}</span>
          </>
        ) : null}
        <span aria-hidden>·</span>
        <span className={r.sE8 === null ? "font-sans" : "text-ink"}>
          {r.sE8 === null ? copy.profile.pending : points(r.sE8)}
        </span>
      </span>
    </Line>
  );
}

function CallLine({ p, title }: { p: Post; title: string }) {
  return (
    <Line to={`/app/rooms/${p.room}`} title={title} time={clock(p.ts)}>
      {p.claim ? <span className="block font-serif text-quote text-ink italic">“{p.claim}”</span> : null}
      <span className="flex flex-wrap items-center gap-x-1.5 font-mono text-meta text-mute-text">
        <Value
          kind="call"
          bps={p.qBps}
          voice={p.kind === "house" ? "agent" : "person"}
          className="font-medium"
        />
        <span aria-hidden>▸</span>
        <span className="sr-only">{copy.room.market}</span>
        <Value kind="market" bps={p.mBps} />
        <span aria-hidden>·</span>
        <span>{ptsText(gapPoints(p.qBps, p.mBps))}</span>
        <span aria-hidden>·</span>
        <a
          className="underline decoration-line-strong underline-offset-2 hover:text-ink"
          href={`https://solscan.io/tx/${p.tx}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
        >
          tx
        </a>
      </span>
    </Line>
  );
}

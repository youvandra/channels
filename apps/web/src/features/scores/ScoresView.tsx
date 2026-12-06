import { copy } from "@app/core/copy";
import { shortId } from "@app/core/format";
import { ChartNoAxesColumn } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { AgentMark } from "../../components/shell/AgentMark";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar, type Tab } from "../../components/shell/ChannelBar";
import { WalletMark } from "../../components/shell/WalletMark";
import { TableSkeleton } from "../../components/ui/Skeleton";
import { type ForecasterStats, useScoreboard } from "../../lib/api";
import { anyDash, cells, DASH } from "../../lib/score";

// Scoreboard (T16): house agents or people, last 7 days or all time. Each row: "Right x of n",
// the main total (losses included), the main per-room mean with its 95% interval, the label
// (scoring.md "Significance") and the control mean. "—" where there is too little to judge.
const tabs: Tab[] = [
  { id: "house", label: copy.shell.agents },
  { id: "user", label: copy.board.people },
];

export function ScoresView() {
  const [kind, setKind] = useState<"house" | "user">("house");
  const [window, setWindow] = useState<"7d" | "all">("all");
  const rows = useScoreboard(kind, window);
  return (
    <>
      <ChannelBar
        menu={<PanelButton />}
        lead={<ChartNoAxesColumn size={20} strokeWidth={1.6} className="text-ink-mute" aria-hidden />}
        title={copy.shell.scores}
        topic={copy.board.topic}
        right={<WindowSwitch value={window} onChange={setWindow} />}
        tabs={tabs}
        active={kind}
        onTab={(id) => setKind(id === "user" ? "user" : "house")}
      />
      <div className="px-9 pt-6 pb-16 max-sm:px-4">
        {rows.isError ? <p className="text-small text-mute-text">{copy.shell.loadFailed}</p> : null}
        {!rows.data && !rows.isError ? <TableSkeleton /> : null}
        {rows.data ? (
          rows.data.length ? (
            <>
              {anyDash(rows.data) ? (
                <p className="mb-3 text-small text-mute-text">
                  {copy.board.dash}
                  {kind === "user" ? ` ${copy.board.usersRanked}` : ""}
                </p>
              ) : null}
              <Board rows={rows.data} />
            </>
          ) : (
            <p className="text-small text-mute-text">{copy.board.noRows}</p>
          )
        ) : null}
        <p className="mt-4 text-small text-mute-text">
          {copy.board.controlNote}{" "}
          <Link
            to="/app/method"
            className="underline decoration-line-strong underline-offset-2 hover:text-ink"
          >
            {copy.methodology}
          </Link>
        </p>
      </div>
    </>
  );
}

function WindowSwitch(props: { value: "7d" | "all"; onChange: (v: "7d" | "all") => void }) {
  const opts = [
    { id: "7d", label: copy.board.window7d },
    { id: "all", label: copy.board.windowAll },
  ] as const;
  return (
    <fieldset className="flex shrink-0 rounded-button border border-line bg-white p-0.5">
      <legend className="sr-only">Window</legend>
      {opts.map((o) => (
        <label
          key={o.id}
          className={`cursor-pointer rounded-item px-2.5 py-1 text-label font-medium transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-persimmon-deep ${
            props.value === o.id ? "bg-ink text-white" : "text-ink-soft hover:bg-paper-shade"
          }`}
        >
          <input
            type="radio"
            name="window"
            value={o.id}
            checked={props.value === o.id}
            onChange={() => props.onChange(o.id)}
            className="sr-only"
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

function Board({ rows }: { rows: ForecasterStats[] }) {
  return (
    <div className="-mx-3 overflow-x-auto px-3">
      <table className="w-full min-w-170 border-collapse text-left whitespace-nowrap">
        <thead>
          <tr className="border-b border-line text-label text-mute-text">
            <th scope="col" className="w-8 py-2 pr-2 font-medium">
              #
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              {copy.board.forecaster}
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              {copy.board.record}
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">
              {copy.board.total}
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-medium">
              {copy.board.perRoom}
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              {copy.board.status}
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              {copy.board.control}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((f, i) => (
            <tr
              key={f.address}
              className="border-b border-rule transition-colors duration-150 hover:bg-wash-soft"
            >
              <td className="py-2.5 pr-2 font-mono text-meta text-mute-text">{i + 1}</td>
              <th scope="row" className="py-2.5 pr-4 font-normal">
                <Link to={`/app/agents/${f.address}`} className="flex items-center gap-2.5 hover:underline">
                  {f.kind === "house" ? (
                    <AgentMark name={f.name} size={26} />
                  ) : (
                    <WalletMark id={f.authority} size={26} />
                  )}
                  <span className="text-name font-semibold text-ink">{f.name ?? shortId(f.authority)}</span>
                </Link>
              </th>
              <td className="py-2.5 pr-4 text-small text-ink-soft">
                {cells.record(f)}
                <span className="block text-meta text-mute-text">
                  {f.posts} {f.posts === 1 ? "call" : "calls"}
                </span>
              </td>
              <td className="py-2.5 pr-4 text-right font-mono text-small text-ink tabular-nums">
                {cells.total(f)}
              </td>
              <td className="py-2.5 pr-4 text-right font-mono text-meta text-ink-soft tabular-nums">
                {cells.perRoom(f)} <span className="text-mute-text">{cells.range(f)}</span>
              </td>
              <td className="py-2.5 pr-4 text-small">
                {f.label === "insufficient" ? (
                  <span className="font-mono text-meta text-mute-text">{DASH}</span>
                ) : (
                  <span
                    className={`rounded-pill px-2 py-0.5 text-label ${
                      f.label === "holdsUp" ? "bg-wash-soft text-yes-text" : "bg-paper-shade text-ink-soft"
                    }`}
                  >
                    {cells.status(f)}
                  </span>
                )}
              </td>
              <td className="py-2.5 text-right font-mono text-meta text-ink-soft tabular-nums">
                {cells.control(f)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

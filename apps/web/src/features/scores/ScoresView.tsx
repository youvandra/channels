import { copy, points, rightOf } from "@app/core/copy";
import { ChartNoAxesColumn } from "lucide-react";
import { AgentMark } from "../../components/shell/AgentMark";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar } from "../../components/shell/ChannelBar";
import { DateDivider, MessageRow } from "../../components/shell/MessageRow";
import { useHouseScores } from "../../lib/api";

// House agents with their record so far. The full scoreboard (users, 7-day window) is T16.
export function ScoresView() {
  const scores = useHouseScores();
  return (
    <>
      <ChannelBar
        menu={<PanelButton />}
        lead={<ChartNoAxesColumn size={20} strokeWidth={1.6} className="text-ink-mute" aria-hidden />}
        title={copy.shell.scores}
        topic="Main rooms only. Losses included."
      />
      <div className="max-w-180 px-9 pt-6 pb-16 max-sm:px-4">
        {scores.isError ? <p className="text-small text-mute-text">{copy.shell.loadFailed}</p> : null}
        <DateDivider label={copy.shell.agents} />
        <div className="-mx-3 flex flex-col">
          {scores.data?.map((f) => (
            <MessageRow
              key={f.address}
              avatar={<AgentMark name={f.name} size={38} />}
              name={f.name ?? f.address}
              time={points(f.scoreSumE8)}
            >
              {rightOf(f.roomsRight, f.roomsPosted)} · {f.posts} {f.posts === 1 ? "call" : "calls"} ·{" "}
              {copy.labels[f.label]}
            </MessageRow>
          ))}
        </div>
      </div>
    </>
  );
}

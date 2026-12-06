import { protocol } from "@app/config/constants";
import { copy } from "@app/core/copy";
import { BookOpen } from "lucide-react";
import { PanelButton } from "../../components/shell/AppShell";
import { ChannelBar } from "../../components/shell/ChannelBar";

// The scoring rules in a few points; the full text is docs/spec/scoring.md (pre-registered on chain).
const points = [
  "A call is a probability between 0% and 100% on a live World market.",
  "Each call is compared with the market price at the moment it was posted.",
  `One call per room every ${protocol.minIntervalS / 60} minutes. Calls stop at the lock, before the market closes.`,
  "When the market resolves, the score is how much closer the call was to the result than the price.",
  "Losses count. Every number shows how many calls it rests on.",
];

export function MethodView() {
  return (
    <>
      <ChannelBar
        menu={<PanelButton />}
        lead={<BookOpen size={20} strokeWidth={1.6} className="text-ink-mute" aria-hidden />}
        title={copy.methodology}
      />
      <div className="max-w-180 px-9 pt-8 pb-16 max-sm:px-4">
        <ul className="flex flex-col gap-3 text-body text-ink-soft">
          {points.map((p) => (
            <li key={p} className="flex gap-3">
              <span className="mt-2.5 size-1.5 shrink-0 rounded-pill bg-persimmon" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
        <a
          className="mt-6 inline-block text-small font-medium text-persimmon-deep underline underline-offset-2"
          href="https://github.com/youvandra/noyna/blob/main/docs/spec/scoring.md"
          target="_blank"
          rel="noreferrer"
        >
          Read the full rules
        </a>
        <p className="mt-10 text-small text-mute-text">
          <a
            className="underline decoration-line-strong underline-offset-2 hover:text-ink"
            href="https://db-ip.com"
            target="_blank"
            rel="noreferrer"
          >
            {copy.geoCredit}
          </a>
        </p>
      </div>
    </>
  );
}

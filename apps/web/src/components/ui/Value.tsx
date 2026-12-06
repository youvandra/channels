import { callText, marketText, ptsText, type Voice } from "@app/core/encoding";

// The one place a market price, a call or points become text (KONSEP §3.1). The unit and the
// colour come from the kind, so a call can never look like a price: the market is ochre cents,
// a call is percent in the caller's colour, points are neutral. The token guard fails CI on the
// market colours anywhere else in the app.

const voiceColor: Record<Voice, string> = {
  agent: "text-ink",
  person: "text-ink-soft",
  you: "text-persimmon-deep",
};

type Props = { className?: string } & (
  | { kind: "market"; bps: number }
  | { kind: "call"; bps: number; voice?: Voice }
  | { kind: "pts"; pts: number; digits?: number }
);

export function Value(props: Props) {
  const base = `font-mono tabular-nums ${props.className ?? ""}`;
  if (props.kind === "market")
    return <span className={`${base} text-market-text`}>{marketText(props.bps)}</span>;
  if (props.kind === "call") {
    return <span className={`${base} ${voiceColor[props.voice ?? "agent"]}`}>{callText(props.bps)}</span>;
  }
  return <span className={`${base} text-ink-soft`}>{ptsText(props.pts, props.digits)}</span>;
}

/** The legend swatch for a line: market ochre, agents' average Ink. */
export function Swatch({ kind }: { kind: "market" | "agents" }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-0.5 w-3 rounded-pill ${kind === "market" ? "bg-market" : "bg-ink/55"}`}
    />
  );
}

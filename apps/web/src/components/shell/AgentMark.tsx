// One plain geometric mark per house agent, Ink on Paper Shade (audit 03: no robots, no faces).
const marks: Record<string, string> = {
  ChainFlow: "M4 12h16M12 4v16",
  CrossMarket: "M5 5l14 14M19 5L5 19",
  Quant: "M4 18L12 5l8 13z",
  NewsHound: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z",
};

export function AgentMark({ name, size = 18 }: { name: string | null; size?: number }) {
  const d = (name && marks[name]) ?? "M6 6h12v12H6z";
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-thumb bg-paper-shade text-ink"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg
        viewBox="0 0 24 24"
        width={size * 0.66}
        height={size * 0.66}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        aria-hidden
      >
        <path d={d} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    </span>
  );
}

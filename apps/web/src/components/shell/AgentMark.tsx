import { agentPath } from "../marks";

// A house agent's mark, Ink on Paper Shade. Same path as its mark on the chart (components/marks).
export function AgentMark({ name, size = 18 }: { name: string | null; size?: number }) {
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
        <path d={agentPath(name)} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    </span>
  );
}

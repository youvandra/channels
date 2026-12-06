// The Notch (KONSEP §2, the signature detail): a 2×8 ochre tick that marks where the market
// stood on any scale a call sits on: the slider, the review dialog, the chart's pinned call.
// One mark, one meaning, everywhere: "the price was here".
export function Notch(props: { left: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute h-2 w-0.5 -translate-x-1/2 rounded-pill bg-market ${props.className ?? ""}`}
      style={{ left: props.left }}
    />
  );
}

// A wallet: the first two characters of its address. Other people are Ink Soft on Paper Shade;
// your own wallet is the only Persimmon one (KONSEP §3.1: Persimmon means you or act).
export function WalletMark({ id, size = 18, you = false }: { id: string; size?: number; you?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-thumb font-mono ${
        you ? "bg-persimmon-tint text-persimmon-deep" : "bg-paper-shade text-ink-soft"
      }`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.34)) }}
      aria-hidden
    >
      {id.slice(0, 2)}
    </span>
  );
}

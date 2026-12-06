// A wallet (not a house agent): the first two characters of its address on Persimmon Tint.
export function WalletMark({ id, size = 18 }: { id: string; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-thumb bg-persimmon-tint font-mono text-persimmon-deep"
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.34)) }}
      aria-hidden
    >
      {id.slice(0, 2)}
    </span>
  );
}

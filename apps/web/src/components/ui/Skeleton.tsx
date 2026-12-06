// Skeletons the size of the content they stand in for (KONSEP §3.4): nothing jumps when data
// lands, and an empty page never looks broken. Hidden from screen readers; the page announces
// "Loading" once through aria-busy on the wrapper.

/** One grey block. Size and shape come from the caller's classes. */
function Bone({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`skeleton block ${className}`} />;
}

/** A list of two-line rows: title and meta, as on Home, Profile and Activity. */
export function RowsSkeleton({ rows = 4, mark = false }: { rows?: number; mark?: boolean }) {
  return (
    <ul aria-busy className="flex flex-col gap-1">
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders, never reordered
        <li key={i} className="flex items-center gap-3 py-2.5">
          {mark ? <Bone className="size-7 shrink-0 rounded-pill" /> : null}
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Bone className={`h-3.5 ${i % 2 ? "w-2/3" : "w-1/2"}`} />
            <Bone className="h-3 w-1/3" />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The scoreboard table: one bar per row, at the table's row height. */
export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-busy className="flex flex-col">
      <Bone className="mb-3 h-3 w-full max-w-120" />
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders, never reordered
        <div key={i} className="flex items-center gap-4 border-b border-rule py-3">
          <Bone className="size-6.5 shrink-0 rounded-pill" />
          <Bone className="h-3.5 w-28" />
          <span className="flex-1" />
          <Bone className="h-3.5 w-16" />
          <Bone className="h-3.5 w-24 max-sm:hidden" />
          <Bone className="h-3.5 w-14" />
        </div>
      ))}
    </div>
  );
}

/** The profile's six number cells. */
export function CellsSkeleton() {
  return (
    <div
      aria-busy
      className="grid grid-cols-3 gap-px overflow-hidden rounded-card border border-line bg-line max-sm:grid-cols-2"
    >
      {Array.from({ length: 6 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders, never reordered
        <div key={i} className="flex flex-col gap-2 bg-white px-4 py-3">
          <Bone className="h-3 w-16" />
          <Bone className="h-5 w-20" />
        </div>
      ))}
    </div>
  );
}

/** The room page: number strip, chart at its real height, then feed rows. */
export function RoomSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <div className="flex gap-5">
        <Bone className="h-4 w-24" />
        <Bone className="h-4 w-24" />
        <Bone className="h-4 w-16" />
      </div>
      <Bone className="h-56 w-full rounded-card sm:h-72 lg:h-80" />
      <RowsSkeleton rows={3} mark />
    </div>
  );
}

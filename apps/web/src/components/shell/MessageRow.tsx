import type { ReactNode } from "react";
import { Link } from "react-router";

// Salmon Message: 38px rounded-square avatar, name 15/600 with a mono time, body below.
// Hover is a faint wash. As a link it opens what the row describes.
export function MessageRow(props: {
  avatar: ReactNode;
  name: string;
  time?: string;
  to?: string;
  children: ReactNode;
}) {
  const body = (
    <>
      <span className="flex size-9.5 shrink-0 items-center justify-center overflow-hidden rounded-item">
        {props.avatar}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-name font-semibold">{props.name}</span>
          {props.time ? <span className="shrink-0 text-meta text-mute-text">{props.time}</span> : null}
        </span>
        <span className="text-body text-ink-soft">{props.children}</span>
      </span>
    </>
  );
  const cls = "flex gap-3 rounded-card px-3 py-2 transition-colors duration-150 hover:bg-wash-soft";
  return props.to ? (
    <Link to={props.to} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Salmon Date Divider: a pill label on a line. */
export function DateDivider({ label }: { label: string }) {
  return (
    <div className="relative my-3 flex items-center justify-center">
      <span className="absolute inset-x-0 top-1/2 h-px bg-line" aria-hidden />
      <span className="relative rounded-pill border border-line bg-paper px-2.5 py-0.5 text-label font-medium text-ink-soft">
        {label}
      </span>
    </div>
  );
}

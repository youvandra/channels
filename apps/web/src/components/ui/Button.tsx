import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Link } from "react-router";

// Salmon Button: Primary (Ink, Persimmon on hover, Persimmon Deep pressed) and Secondary
// (White with a Line Strong border). 40px tall, radius 10, lead icon 18px.
type Variant = "primary" | "secondary";

const base =
  "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-button border pr-4 pl-3.5 text-nav font-medium transition-colors duration-150 ease-out";
const variants: Record<Variant, string> = {
  primary:
    "border-ink bg-ink text-paper hover:border-persimmon hover:bg-persimmon active:border-persimmon-deep active:bg-persimmon-deep",
  secondary:
    "border-line-strong bg-white text-ink hover:border-edge hover:bg-paper-shade active:border-line-strong active:bg-paper-press",
};

type Common = { variant?: Variant; icon?: LucideIcon; children: ReactNode };

function Inner({ icon: Icon, children }: Pick<Common, "icon" | "children">) {
  return (
    <>
      {Icon ? <Icon size={18} strokeWidth={1.6} aria-hidden /> : null}
      {children}
    </>
  );
}

export function ButtonLink({ variant = "secondary", icon, children, to }: Common & { to: string }) {
  return (
    <Link to={to} className={`${base} ${variants[variant]}`}>
      <Inner icon={icon}>{children}</Inner>
    </Link>
  );
}

/** Square icon-only button with a visible-on-hover wash; the label is the accessible name. */
export function IconButton({
  icon: Icon,
  label,
  ...rest
}: { icon: LucideIcon; label: string } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="inline-flex size-8 items-center justify-center rounded-item text-ink-soft transition-colors duration-150 hover:bg-wash hover:text-ink"
      {...rest}
    >
      <Icon size={19} strokeWidth={1.6} aria-hidden />
    </button>
  );
}

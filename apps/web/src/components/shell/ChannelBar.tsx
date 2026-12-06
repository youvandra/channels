import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// Salmon Channel Bar: a 54px row (lead, title, separator, topic, right slot) and a 34px tab row.
// Paper at 86% with a 16px blur so content scrolls under it.
export type Tab = { id: string; label: string; icon?: LucideIcon };

export function ChannelBar(props: {
  lead?: ReactNode;
  title: string;
  topic?: string;
  right?: ReactNode;
  menu?: ReactNode;
  tabs?: Tab[];
  active?: string;
  onTab?: (id: string) => void;
  /** Where the tabs show, e.g. "lg:hidden" when a wider layout shows everything at once. */
  tabsClassName?: string;
}) {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-bar backdrop-blur-(--blur-bar)">
      <div className="flex h-(--bar-row) items-center gap-2.5 pr-5 pl-6 max-lg:pl-3">
        {props.menu}
        {props.lead}
        <h1 className="shrink-0 truncate text-title font-semibold max-sm:shrink">{props.title}</h1>
        {props.topic ? (
          <>
            <span className="h-4 w-px shrink-0 bg-line-strong max-md:hidden" aria-hidden />
            <p className="min-w-0 flex-1 truncate text-small text-mute-text max-md:hidden">{props.topic}</p>
          </>
        ) : (
          <span className="flex-1" />
        )}
        {props.right}
      </div>
      {props.tabs ? (
        <div
          role="tablist"
          className={`flex h-(--bar-tabs) items-end gap-5 px-6 max-lg:px-3 ${props.tabsClassName ?? ""}`}
        >
          {props.tabs.map(({ id, label, icon: Icon }) => {
            const on = id === props.active;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => props.onTab?.(id)}
                className={`-mb-px flex h-full items-center gap-1.5 border-b-2 px-0.5 text-nav font-medium transition-colors duration-150 ${
                  on ? "border-ink text-ink" : "border-transparent text-ink-soft hover:text-ink"
                }`}
              >
                {Icon ? <Icon size={18} strokeWidth={1.6} aria-hidden /> : null}
                {label}
              </button>
            );
          })}
        </div>
      ) : null}
    </header>
  );
}

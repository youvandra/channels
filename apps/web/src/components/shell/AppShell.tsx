import { copy } from "@app/core/copy";
import { Menu, X } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { Outlet } from "react-router";
import { IconButton } from "../ui/Button";
import { Notifier } from "./Notifier";
import { Rail, TabBar } from "./Rail";
import { SidePanel } from "./SidePanel";

// The app frame: Rail | Side Panel | main; on phones main over a bottom tab bar. The design's glass window over a photo is dropped
// (owner rule): Paper fills the viewport. Below 1024px the side panel opens over a scrim.
const PanelToggle = createContext<() => void>(() => {});

/** The menu button views put in their Channel Bar; it only shows below 1024px. */
export function PanelButton() {
  const open = useContext(PanelToggle);
  return (
    <span className="lg:hidden">
      <IconButton icon={Menu} label={copy.shell.menu} onClick={open} />
    </span>
  );
}

export function AppShell() {
  const [open, setOpen] = useState(false);
  return (
    <PanelToggle.Provider value={() => setOpen(true)}>
      <div className="flex h-dvh overflow-hidden bg-paper-shade max-md:flex-col">
        <Rail />
        <aside className="h-full shrink-0 max-lg:hidden">
          <SidePanel />
        </aside>
        {open ? (
          <div className="fixed inset-0 z-20 lg:hidden">
            <button
              type="button"
              aria-label="Close menu"
              className="absolute inset-0 bg-ink/16"
              onClick={() => setOpen(false)}
            />
            <aside className="absolute inset-y-0 left-0 bg-paper-shade shadow-dock">
              <span className="absolute top-3 right-2 z-10">
                <IconButton icon={X} label="Close menu" onClick={() => setOpen(false)} />
              </span>
              <SidePanel onNavigate={() => setOpen(false)} />
            </aside>
          </div>
        ) : null}
        <main className="my-2 mr-2 min-w-0 flex-1 overflow-y-auto rounded-card border border-line bg-paper max-sm:m-0 max-sm:rounded-none max-sm:border-0">
          <Outlet />
        </main>
        <TabBar />
        <Notifier />
      </div>
    </PanelToggle.Provider>
  );
}

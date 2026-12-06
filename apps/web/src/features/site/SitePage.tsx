import { product } from "@app/config/constants";
import { copy } from "@app/core/copy";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { ButtonLink } from "../../components/ui/Button";

// Public pages outside the app (stats, legal): paper background, the wordmark, one action, a footer
// that links the public pages to each other.
export function SitePage(props: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="mx-auto flex h-16 w-full max-w-300 items-center justify-between px-6">
        <Link to="/" className="text-title font-semibold text-ink">
          {product.name}
        </Link>
        <ButtonLink to="/app">{copy.site.openApp}</ButtonLink>
      </header>
      <main className="mx-auto w-full max-w-300 flex-1 px-6 pt-12 pb-20">{props.children}</main>
      <SiteFooter />
    </div>
  );
}

export function SiteFooter() {
  const links = [
    { to: "/stats", label: copy.site.stats },
    { to: "/app/method", label: copy.site.method },
    { to: "/legal", label: copy.site.legal },
  ];
  return (
    <footer className="border-t border-rule">
      <nav className="mx-auto flex w-full max-w-300 flex-wrap items-center gap-x-6 gap-y-2 px-6 py-6 text-small text-mute-text">
        <span className="font-semibold text-ink">{product.name}</span>
        {links.map((l) => (
          <Link key={l.to} to={l.to} className="hover:text-ink">
            {l.label}
          </Link>
        ))}
      </nav>
    </footer>
  );
}

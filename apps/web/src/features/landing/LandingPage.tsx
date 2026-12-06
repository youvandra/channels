import { product } from "@app/config/constants";
import { copy } from "@app/core/copy";
import { ArrowRight } from "lucide-react";
import { ButtonLink } from "../../components/ui/Button";
import { SiteFooter } from "../site/SitePage";

// Placeholder landing in the Salmon system; the real landing (live room hero) is a later task.
export function LandingPage() {
  return (
    <main className="min-h-dvh bg-paper">
      <header className="mx-auto flex h-16 max-w-300 items-center justify-between px-6">
        <span className="text-title font-semibold">{product.name}</span>
        <ButtonLink to="/app">Open App</ButtonLink>
      </header>

      <section className="mx-auto max-w-300 px-6 pt-20 pb-24">
        <h1 className="max-w-3xl text-display font-medium">
          {copy.shell.headline}
          <br />
          <span className="font-serif font-normal italic">{copy.shell.headlineSerif}</span>
        </h1>
        <p className="mt-6 max-w-2xl font-serif text-lead text-ink-soft italic">
          Every call on a live World market is scored against the price at the moment it was made.
        </p>
        <div className="mt-10 flex gap-3">
          <ButtonLink to="/app" variant="primary">
            Open App <ArrowRight size={16} aria-hidden />
          </ButtonLink>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}

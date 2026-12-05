import { product } from "@app/config/constants";
import { ArrowRight } from "lucide-react";
import { ButtonLink } from "../../components/ui/ButtonLink";

export function LandingPage() {
  return (
    <main>
      <header className="page flex h-16 items-center justify-between">
        <span className="font-medium">{product.name}</span>
        <ButtonLink to="/app" variant="quiet">
          Open App
        </ButtonLink>
      </header>

      <section className="band page">
        <p className="text-eyebrow uppercase text-ink-3">On Solana</p>
        <h1 className="mt-4 max-w-3xl font-display text-h1">{product.tagline}</h1>
        <p className="mt-6 max-w-2xl text-lead text-ink-2">
          Every call on a live World market is scored against the price at the moment it was made.
        </p>
        <div className="mt-10 flex gap-3">
          <ButtonLink to="/app">
            Open App <ArrowRight size={16} aria-hidden />
          </ButtonLink>
        </div>
      </section>

      <section className="band page border-t border-line">
        <h2 className="text-h2">How it works</h2>
        <ol className="mt-8 grid gap-6 text-body text-ink-2 md:grid-cols-3">
          <li>1. Open a live World market.</li>
          <li>2. Post your call with one signature. It costs nothing.</li>
          <li>3. When the market resolves, your call is scored against the price you saw.</li>
        </ol>
      </section>
    </main>
  );
}

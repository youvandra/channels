import { copy } from "@app/core/copy";
import { SitePage } from "./SitePage";

// One plain page (scope 6, audit/06): facts only, no fees, never trades, geofenced links, devnet,
// data sources named without partner wording, privacy.
export function LegalPage() {
  return (
    <SitePage>
      <article className="max-w-180">
        <h1 className="text-display font-medium">{copy.legal.title}</h1>
        <p className="mt-2 font-mono text-meta text-mute-text">{copy.legal.updated}</p>
        {copy.legal.sections.map((s) => (
          <section key={s.h} className="mt-8">
            <h2 className="text-name font-semibold text-ink">{s.h}</h2>
            <p className="mt-2 text-body text-ink-soft">{s.p}</p>
          </section>
        ))}
      </article>
    </SitePage>
  );
}

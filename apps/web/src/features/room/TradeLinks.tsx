import { copy } from "@app/core/copy";
import { ArrowUpRight } from "lucide-react";
import type { Room } from "../../lib/api";
import { openInWallet } from "../../lib/wallets";

// "Open in World" goes to the market page; "Open in Solflare" opens the same page in Solflare's
// in-app browser, so the trade is signed by the user's own wallet (scope D9, SP4). The API hides
// both for US, CA, GB, ID and sanctioned regions, and when it cannot tell the country.
export function TradeLinks(props: { room: Room }) {
  const r = props.room;
  if (!r.tradeLinks) {
    return <p className="mt-3 text-small text-mute-text">{copy.room.notInRegion}</p>;
  }
  return <VenueLinks url={r.market.worldUrl} label={copy.openInWorld} />;
}

/** A venue page, and the same page inside Solflare's in-app browser (ref = our site). */
export function VenueLinks(props: { url: string; label: string }) {
  const site = typeof window === "undefined" ? undefined : window.location.origin;
  return (
    <div className="mt-3 flex flex-col gap-2">
      <a
        href={props.url}
        target="_blank"
        rel="noreferrer"
        className="flex items-center justify-center gap-1 rounded-button bg-ink px-3 py-2 text-nav font-medium text-white transition-colors duration-150 hover:bg-ink-soft"
      >
        {props.label} <ArrowUpRight size={15} aria-hidden />
      </a>
      <a
        href={openInWallet("solflare", props.url, site)}
        target="_blank"
        rel="noreferrer"
        className="flex items-center justify-center gap-1 rounded-button border border-line bg-white px-3 py-2 text-nav font-medium text-ink transition-colors duration-150 hover:bg-paper-shade"
      >
        {copy.openInSolflare} <ArrowUpRight size={15} aria-hidden />
      </a>
    </div>
  );
}

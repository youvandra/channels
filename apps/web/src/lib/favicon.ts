// Unread dot on the favicon (KONSEP §6): the page's own /favicon.svg with a persimmon dot,
// set as a data URL while anything is unread, and the plain file again when nothing is.

/** The favicon markup with a dot in the top-right corner, ringed so it reads on any tab color. */
export function withDot(svg: string, color: string): string {
  const dot = `<circle cx="25" cy="7" r="7" fill="${color}" stroke="white" stroke-width="2"/>`;
  return svg.replace(/<\/svg>\s*$/, `${dot}</svg>`);
}

const HREF = "/favicon.svg";
let plain: Promise<string> | null = null;

function link(): HTMLLinkElement | null {
  return document.querySelector<HTMLLinkElement>('link[rel="icon"]');
}

/** Show or clear the dot. Leaves the favicon alone if it cannot be read. */
export async function setFaviconDot(on: boolean): Promise<void> {
  const el = link();
  if (!el) return;
  if (!on) {
    el.href = HREF;
    return;
  }
  plain ??= fetch(HREF).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
  try {
    const color = getComputedStyle(document.documentElement).getPropertyValue("--color-persimmon").trim();
    const svg = withDot(await plain, color || "currentColor");
    el.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  } catch {
    plain = null;
  }
}

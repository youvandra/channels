// Token colours as strings the canvas understands, resolved once per chart. Production CSS
// minifies tokens to hex, so the browser resolves each variable through a hidden probe.
export type Palette = Record<
  "ink" | "inkSoft" | "muteText" | "market" | "marketTint" | "persimmon" | "white" | "lineStrong" | "yesText",
  string
> & { alpha: (color: string, a: number) => string };

const names = {
  ink: "ink",
  inkSoft: "ink-soft",
  muteText: "mute-text",
  market: "market",
  marketTint: "market-tint",
  persimmon: "persimmon",
  white: "white",
  lineStrong: "line-strong",
  yesText: "yes-text",
} as const;

export function readPalette(): Palette {
  const probe = document.createElement("span");
  probe.style.display = "none";
  document.body.append(probe);
  const out = {} as Record<keyof typeof names, string>;
  for (const [key, token] of Object.entries(names) as [keyof typeof names, string][]) {
    probe.style.color = `var(--color-${token})`;
    const n = getComputedStyle(probe)
      .color.match(/[\d.]+/g)
      ?.slice(0, 3) ?? ["0", "0", "0"];
    out[key] = `rgb(${n.join(", ")})`;
  }
  probe.remove();
  return {
    ...out,
    alpha: (color, a) => color.replace("rgb(", "rgba(").replace(")", `, ${a})`),
  };
}

// One geometric mark per house agent (audit 03: no robots, no faces), drawn on a 24-unit box.
// The same path is the agent's avatar, its mark on the chart and its legend key, so a shape
// means the same forecaster on every surface (KONSEP §3.7). People get a ring, you a dot.
const agentPaths: Record<string, string> = {
  ChainFlow: "M4 12h16M12 4v16",
  CrossMarket: "M5 5l14 14M19 5L5 19",
  Quant: "M4 18L12 5l8 13z",
  NewsHound: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z",
};

const fallbackPath = "M6 6h12v12H6z";
export const ringPath = "M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z";

export function agentPath(name: string | null): string {
  return (name && agentPaths[name]) ?? fallbackPath;
}

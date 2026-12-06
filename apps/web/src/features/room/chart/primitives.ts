import type { Voice } from "@app/core/encoding";
import type {
  IChartApi,
  IPrimitivePaneRenderer,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import { agentPath, ringPath } from "../../../components/marks";
import type { Palette } from "./palette";

type Target = Parameters<IPrimitivePaneRenderer["draw"]>[0];
type MediaDraw = Parameters<Target["useMediaCoordinateSpace"]>[0];

/** Draw in CSS pixels. A canvas method, not a React hook, despite the name. */
// biome-ignore lint/correctness/useHookAtTopLevel: lightweight-charts' canvas API, not a React hook
const inMedia = (target: Target, draw: MediaDraw): unknown => target.useMediaCoordinateSpace(draw);

/** Primitives share the chart, the series they draw against and the palette. */
abstract class Layer implements ISeriesPrimitive<Time> {
  protected chart: IChartApi | null = null;
  protected series: ISeriesApi<"Area"> | null = null;
  private request: (() => void) | null = null;
  constructor(protected palette: Palette) {}
  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series as ISeriesApi<"Area">;
    this.request = p.requestUpdate;
  }
  detached() {
    this.chart = null;
    this.series = null;
    this.request = null;
  }
  protected redraw() {
    this.request?.();
  }
  protected x(ts: number): number | null {
    return this.chart?.timeScale().timeToCoordinate(ts as UTCTimestamp) ?? null;
  }
  protected y(pct: number): number | null {
    return this.series?.priceToCoordinate(pct) ?? null;
  }
  abstract paneViews(): readonly {
    zOrder?: () => "bottom" | "normal" | "top";
    renderer: () => IPrimitivePaneRenderer;
  }[];
}

/**
 * The room's deadlines: the final stretch (lock to close) shaded, the lock as a dashed rule.
 * No text inside the plot (it collided with lines near 100 %); the legend and the strip say it.
 */
export class StagesLayer extends Layer {
  private span: { lock: number; close: number } | null = null;
  constructor(
    palette: Palette,
    private labels: { lock: string; close: string },
  ) {
    super(palette);
  }
  set(lock: number, close: number) {
    this.span = { lock, close };
    this.redraw();
  }
  /** Lock and Close sit on the time axis, never inside the plot, so no zoom makes them collide. */
  timeAxisViews() {
    if (!this.span) return [];
    const p = this.palette;
    const view = (ts: number, text: string, back: string) => ({
      coordinate: () => this.x(ts) ?? -100,
      text: () => text,
      textColor: () => p.white,
      backColor: () => back,
      visible: () => this.x(ts) !== null,
    });
    return [
      view(this.span.lock, this.labels.lock, p.inkSoft),
      view(this.span.close, this.labels.close, p.ink),
    ];
  }
  paneViews() {
    return [
      {
        zOrder: () => "bottom" as const,
        renderer: () => ({
          draw: () => {},
          drawBackground: (target: Target) => {
            if (!this.span) return;
            const x0 = this.x(this.span.lock);
            const x1 = this.x(this.span.close);
            inMedia(target, ({ context: c, mediaSize }) => {
              if (x0 === null) return;
              const end = x1 ?? mediaSize.width;
              c.fillStyle = this.palette.alpha(this.palette.ink, 0.035);
              c.fillRect(x0, 0, Math.max(1, end - x0), mediaSize.height);
              c.strokeStyle = this.palette.lineStrong;
              c.setLineDash([3, 3]);
              c.beginPath();
              c.moveTo(Math.round(x0) + 0.5, 0);
              c.lineTo(Math.round(x0) + 0.5, mediaSize.height);
              c.stroke();
              c.setLineDash([]);
            });
          },
        }),
      },
    ];
  }
}

export type CallMark = {
  key: string;
  slot: number; // grid time the mark sits on
  qPct: number; // the call
  mPct: number; // the market at that second
  voice: Voice;
  name: string | null;
  verdict: "closer" | "further" | "same" | null;
};

/**
 * Every call as a mark at its own value, in its caller's shape: agents their glyph in Ink,
 * people a ring in Ink Soft, you a filled Persimmon dot (KONSEP §4 item 4). A call is an event,
 * never a line. The pinned call gets a dotted connector to the market at that second and an
 * ochre notch there: the distance that gets scored.
 */
export class CallsLayer extends Layer {
  private marks: CallMark[] = [];
  private pinned: string | null = null;
  private fresh = new Set<string>();
  set(marks: CallMark[]) {
    this.marks = marks;
    this.redraw();
  }
  /** Calls that just arrived get a soft ring for a few seconds: "this one is new". */
  setFresh(keys: Set<string>) {
    this.fresh = keys;
    this.redraw();
  }
  /** The mark under a point (CSS px), within `radius`: hover and click find calls by shape. */
  nearest(px: number, py: number, radius = 12): CallMark | null {
    let best: CallMark | null = null;
    let bestD = radius * radius;
    for (const m of this.marks) {
      const x = this.x(m.slot);
      const y = this.y(m.qPct);
      if (x === null || y === null) continue;
      const d = (x - px) ** 2 + (y - py) ** 2;
      if (d <= bestD) {
        best = m;
        bestD = d;
      }
    }
    return best;
  }
  pin(key: string | null) {
    this.pinned = key;
    this.redraw();
  }
  paneViews() {
    return [
      {
        zOrder: () => "top" as const,
        renderer: () => ({
          draw: (target: Target) => {
            inMedia(target, ({ context: c }) => {
              const p = this.palette;
              const pinned = this.marks.find((m) => m.key === this.pinned);
              if (pinned) this.connector(c, pinned);
              for (const m of this.marks) {
                const x = this.x(m.slot);
                const y = this.y(m.qPct);
                if (x === null || y === null) continue;
                const big = m.key === this.pinned;
                const s = big ? 13 : 10;
                if (this.fresh.has(m.key)) {
                  c.fillStyle = p.alpha(m.voice === "you" ? p.persimmon : p.ink, 0.12);
                  c.beginPath();
                  c.arc(x, y, s * 1.5, 0, Math.PI * 2);
                  c.fill();
                }
                c.fillStyle = p.white;
                c.beginPath();
                c.arc(x, y, s * 0.72, 0, Math.PI * 2);
                c.fill();
                const color = m.voice === "you" ? p.persimmon : m.voice === "person" ? p.inkSoft : p.ink;
                c.save();
                c.translate(x - s / 2, y - s / 2);
                c.scale(s / 24, s / 24);
                const path = new Path2D(m.voice === "agent" ? agentPath(m.name) : ringPath);
                c.lineWidth = 2.6 * (24 / s) * 0.62;
                c.lineJoin = "round";
                c.lineCap = "round";
                c.strokeStyle = color;
                if (m.voice === "you") {
                  c.fillStyle = color;
                  c.fill(path);
                }
                c.stroke(path);
                c.restore();
                // The verdict as a small dot at the mark's shoulder: green closer, grey further.
                // Not a ✓/✕ glyph, since ✕ is CrossMarket's own mark.
                if (m.verdict && m.verdict !== "same") {
                  c.fillStyle = m.verdict === "closer" ? p.yesText : p.muteText;
                  c.beginPath();
                  c.arc(x + s * 0.62, y - s * 0.62, 2.5, 0, Math.PI * 2);
                  c.fill();
                }
              }
            });
          },
        }),
      },
    ];
  }
  private connector(c: CanvasRenderingContext2D, m: CallMark) {
    const x = this.x(m.slot);
    const yq = this.y(m.qPct);
    const ym = this.y(m.mPct);
    if (x === null || yq === null || ym === null) return;
    c.strokeStyle = this.palette.ink;
    c.lineWidth = 1.2;
    c.setLineDash([2, 3]);
    c.beginPath();
    c.moveTo(x, yq);
    c.lineTo(x, ym);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = this.palette.market;
    c.fillRect(x - 1, ym - 4, 2, 8);
  }
}

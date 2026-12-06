import { copy } from "@app/core/copy";
import {
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPrimitivePaneRenderer,
  type ISeriesApi,
  type ISeriesPrimitive,
  LineSeries,
  LineType,
  type SeriesAttachedParameter,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from "lightweight-charts";
import { useEffect, useRef } from "react";
import type { Post, Room, Tick } from "../../lib/api";
import { agentsLine, grid, marketLine, sample, slotOf } from "./series";

// Room chart (audit 03): the agents' average call (Ink) against the market price (ochre) on a
// fixed 0-100% scale, a dot on the agents' line for every agent call, the final stretch shaded
// and the result drawn at the close. Times with no value yet (the rest of an open room) are
// whitespace, so the window always spans open to close.

type Row = { time: UTCTimestamp; value: number } | WhitespaceData<Time>;

/**
 * A token as a color string the chart library parses ("rgb(1, 2, 3)" or "rgba(...)"). The
 * * browser resolves the variable, since the production CSS minifies tokens to hex values.
 */
function token(name: string, alpha = 1): string {
  const probe = document.createElement("span");
  probe.style.color = `var(--color-${name})`;
  probe.style.display = "none";
  document.body.append(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  const n = resolved.match(/[\d.]+/g)?.slice(0, 3) ?? ["0", "0", "0"];
  return alpha === 1 ? `rgb(${n.join(", ")})` : `rgba(${n.join(", ")}, ${alpha})`;
}

/** One series on the grid: a value where there is one, whitespace elsewhere. */
function rows(values: (number | null)[], slots: number[]): Row[] {
  return slots.map((t, i) => {
    const v = values[i];
    const time = t as UTCTimestamp;
    return v === null || v === undefined ? { time } : { time, value: v };
  });
}

type Target = Parameters<NonNullable<IPrimitivePaneRenderer["drawBackground"]>>[0];

type Bands = {
  lockTs: number;
  closeTs: number;
  outcome: number | null;
  finalLabel: string;
  resultLabel: string;
};

/** Shades the final stretch (lock to close) and marks the result at the close. */
class BandPrimitive implements ISeriesPrimitive<Time> {
  private chart: IChartApi | null = null;
  private series: ISeriesApi<"Line"> | null = null;
  constructor(private bands: Bands) {}

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series as ISeriesApi<"Line">;
  }

  paneViews() {
    const { chart, series, bands } = this;
    return [
      {
        zOrder: () => "bottom" as const,
        renderer: () => ({
          draw: () => {},
          drawBackground: (target: Target) => {
            if (!chart || !series) return;
            const x0 = chart.timeScale().timeToCoordinate(bands.lockTs as UTCTimestamp);
            const x1 = chart.timeScale().timeToCoordinate(bands.closeTs as UTCTimestamp);
            if (x0 === null || x1 === null) return;
            // biome-ignore lint/correctness/useHookAtTopLevel: a canvas method, not a React hook
            target.useMediaCoordinateSpace(({ context: c, mediaSize }) => {
              c.fillStyle = token("ink", 0.045);
              c.fillRect(x0, 0, Math.max(1, x1 - x0), mediaSize.height);
              c.font = `11px ${getComputedStyle(document.documentElement).getPropertyValue("--font-sans")}`;
              c.fillStyle = token("mute-text");
              c.textBaseline = "top";
              if (x1 - x0 > 70) c.fillText(bands.finalLabel, x0 + 6, 6);
              if (bands.outcome === null) return;
              const y = series.priceToCoordinate(bands.outcome / 100);
              c.strokeStyle = token("ink");
              c.lineWidth = 1;
              c.setLineDash([3, 3]);
              c.beginPath();
              c.moveTo(x1, 0);
              c.lineTo(x1, mediaSize.height);
              c.stroke();
              c.setLineDash([]);
              if (y !== null) {
                c.fillStyle = token("ink");
                c.beginPath();
                c.arc(x1, y, 4, 0, Math.PI * 2);
                c.fill();
                c.textAlign = "right";
                c.textBaseline = bands.outcome >= 5000 ? "top" : "bottom";
                c.fillText(bands.resultLabel, x1 - 8, bands.outcome >= 5000 ? y + 6 : y - 6);
                c.textAlign = "left";
              }
            });
          },
        }),
      },
    ];
  }
}

export function RoomChart(props: {
  room: Room;
  ticks: Tick[];
  posts: Post[];
  now: number;
  focus: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<{
    chart: IChartApi;
    agents: ISeriesApi<"Line">;
    at: (ts: number) => UTCTimestamp;
  } | null>(null);
  const { room: r, ticks, posts } = props;
  // Lines run up to now, rounded to the minute, so the chart redraws once a minute (and on
  // every new tick or call), not every second.
  const until = r.status === "open" ? Math.min(Math.floor(props.now / 60) * 60, r.closeTs) : r.closeTs;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-mono");
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: token("white") },
        textColor: token("mute-text"),
        fontFamily: mono,
        fontSize: 11,
        attributionLogo: true,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: token("ink", 0.06) } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.06, bottom: 0.06 } },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        fixLeftEdge: true,
        rightOffset: 4,
      },
      crosshair: {
        vertLine: { color: token("ink", 0.25) },
        horzLine: { visible: false, labelVisible: false },
      },
      handleScroll: false,
      handleScale: false,
    });
    const scale = () => ({ priceRange: { minValue: 0, maxValue: 100 } });
    const fmt = { type: "custom" as const, formatter: (v: number) => `${Math.round(v)}%`, minMove: 1 };
    const market = chart.addSeries(LineSeries, {
      color: token("market"),
      lineWidth: 2,
      lineType: LineType.WithSteps,
      priceLineVisible: false,
      priceFormat: fmt,
      autoscaleInfoProvider: scale,
    });
    const agents = chart.addSeries(LineSeries, {
      color: token("ink"),
      lineWidth: 3,
      lineType: LineType.WithSteps,
      priceLineVisible: false,
      priceFormat: fmt,
      autoscaleInfoProvider: scale,
    });

    // The scored window starts at the open; before a room opens, show the price it already has.
    const from = until >= r.openTs ? r.openTs : Math.min(r.openTs, ticks[0]?.ts ?? r.openTs);
    const slots = grid(from, r.closeTs);
    const at = (ts: number) => slotOf(Math.max(ts, from), from) as UTCTimestamp;
    market.setData(rows(sample(marketLine(ticks), slots, until), slots));
    agents.setData(rows(sample(agentsLine(posts), slots, until), slots));

    createSeriesMarkers(
      agents,
      posts
        .filter((p) => p.kind === "house")
        .map((p) => ({
          time: at(p.ts),
          position: "inBar" as const,
          shape: "circle" as const,
          color: token("ink"),
          size: 0.6,
        })),
    );
    createSeriesMarkers(
      market,
      posts
        .filter((p) => p.kind === "user")
        .map((p) => ({
          time: at(p.ts),
          position: "inBar" as const,
          shape: "circle" as const,
          color: token("persimmon"),
          size: 0.6,
        })),
    );
    agents.attachPrimitive(
      new BandPrimitive({
        lockTs: at(r.lockTs),
        closeTs: at(r.closeTs),
        outcome: r.status === "resolved" ? r.outcomeBps : null,
        finalLabel: copy.room.finalStretch,
        resultLabel: (r.outcomeBps ?? 0) >= 5000 ? copy.room.resolvedYes : copy.room.resolvedNo,
      }),
    );
    chart.timeScale().fitContent();
    api.current = { chart, agents, at };
    return () => {
      api.current = null;
      chart.remove();
    };
  }, [r.openTs, r.lockTs, r.closeTs, r.status, r.outcomeBps, ticks, posts, until]);

  // A hovered or focused feed row puts the crosshair on its call.
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const p = posts.find((x) => `${x.tx}:${x.index}` === props.focus);
    if (!p) {
      a.chart.clearCrosshairPosition();
      return;
    }
    a.chart.setCrosshairPosition(p.qBps / 100, a.at(p.ts), a.agents);
  }, [props.focus, posts]);

  return (
    <figure className="m-0">
      <div ref={box} className="h-60 w-full" role="img" aria-label={copy.room.chartLabel} />
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-meta text-mute-text">
        <Key swatch="bg-ink">{copy.room.agents}</Key>
        <Key swatch="bg-market">{copy.room.market}</Key>
        <Key swatch="bg-ink/5 h-2.5 w-3">{copy.room.finalStretch}</Key>
      </figcaption>
    </figure>
  );
}

function Key(props: { swatch: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={`h-0.5 w-3 rounded-pill ${props.swatch}`} />
      {props.children}
    </span>
  );
}

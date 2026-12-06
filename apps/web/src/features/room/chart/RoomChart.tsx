import { copy } from "@app/core/copy";
import { voiceOf } from "@app/core/encoding";
import {
  AreaSeries,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  LineSeries,
  LineType,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from "lightweight-charts";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { agentPath, ringPath } from "../../../components/marks";
import type { Post, Room, Tick } from "../../../lib/api";
import {
  agentsLine,
  fitRange,
  grid,
  marketLine,
  type Range,
  ranges,
  sampleMarket,
  sampleSteps,
  slotOf,
  verdict,
  visibleSpan,
} from "../series";
import { readPalette } from "./palette";
import { type CallMark, CallsLayer, StagesLayer } from "./primitives";

// Room chart, "Against the Tape" (KONSEP §4). The market is the tape: one continuous ochre line
// with a faint area, held flat between real ticks exactly as scoring holds it. The agents' average is an Ink step line (it only
// moves when an agent calls). Every call is a mark at its own value in its caller's shape.
// The chart is created once per room and its data is updated in place, so hover and the pinned
// call survive every tick (it used to be destroyed and rebuilt each minute).

type Row = { time: UTCTimestamp; value: number } | WhitespaceData<Time>;

const rows = (values: (number | null)[], slots: number[]): Row[] =>
  slots.map((t, i) => {
    const v = values[i];
    return v === null || v === undefined
      ? { time: t as UTCTimestamp }
      : { time: t as UTCTimestamp, value: v };
  });

const hhmm = (ts: number) =>
  new Date(ts * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

type Api = {
  chart: IChartApi;
  market: ISeriesApi<"Area">;
  agents: ISeriesApi<"Line">;
  calls: CallsLayer;
  stages: StagesLayer;
  result: IPriceLine | null;
  palette: ReturnType<typeof readPalette>;
  fit: { min: number; max: number };
};

export function RoomChart(props: {
  room: Room;
  ticks: Tick[];
  posts: Post[];
  now: number;
  focus: string | null;
  me: string | null;
  header?: ReactNode;
}) {
  const { room: r, ticks, posts, me } = props;
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const options = useMemo(() => ranges(r.closeTs - r.openTs), [r.openTs, r.closeTs]);
  const open = r.status === "open" && props.now < r.closeTs;
  const [rangeId, setRangeId] = useState<string>(() => (open ? (options[1]?.id ?? "window") : "window"));
  const range = options.find((o) => o.id === rangeId) ?? (options.at(-1) as Range);
  // Lines run to now, rounded to the grid, so the chart updates on the grid, not every second.
  const until = open ? Math.min(slotOf(props.now, 0), r.closeTs) : r.closeTs;
  // Before a room opens, show the price it already has; the scored window starts at the open.
  const from = until >= r.openTs ? r.openTs : Math.min(r.openTs, ticks[0]?.ts ?? r.openTs);

  // Create once per room.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const p = readPalette();
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-mono");
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: p.white },
        textColor: p.muteText,
        fontFamily: mono,
        fontSize: 11,
        attributionLogo: false,
      },
      localization: { timeFormatter: (t: number) => hhmm(t) },
      grid: { vertLines: { visible: false }, horzLines: { color: p.alpha(p.ink, 0.06) } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.06 } },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (t: number) => hhmm(t),
      },
      crosshair: {
        vertLine: { color: p.alpha(p.ink, 0.2), labelBackgroundColor: p.ink },
        horzLine: { visible: false, labelVisible: false },
      },
      // Zoom and pan come with the "back to live" control (Phase 2); until then the range
      // buttons choose the view, and the page scrolls over the chart on a phone.
      handleScroll: false,
      handleScale: false,
    });
    const box2 = { min: 0, max: 100 };
    const scale = () => ({ priceRange: { minValue: box2.min, maxValue: box2.max } });
    // The agents' series is added first: the price axis takes its plain-number format, the
    // market's own label keeps its cents.
    const agents = chart.addSeries(LineSeries, {
      color: p.alpha(p.ink, 0.55),
      lineWidth: 2,
      lineType: LineType.WithSteps,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
      priceFormat: { type: "custom", formatter: (v: number) => `${Math.round(v)}`, minMove: 1 },
      autoscaleInfoProvider: scale,
    });
    const market = chart.addSeries(AreaSeries, {
      lineColor: p.market,
      topColor: p.alpha(p.market, 0.1),
      bottomColor: p.alpha(p.market, 0.01),
      lineWidth: 2,
      // Flat between ticks, as scoring holds the price (docs/spec/scoring.md).
      lineType: LineType.WithSteps,
      priceLineVisible: false,
      crosshairMarkerRadius: 3,
      crosshairMarkerBorderColor: p.white,
      crosshairMarkerBackgroundColor: p.market,
      priceFormat: { type: "custom", formatter: (v: number) => `${Math.round(v)}¢`, minMove: 1 },
      autoscaleInfoProvider: scale,
    });
    const stages = new StagesLayer(p);
    const calls = new CallsLayer(p);
    market.attachPrimitive(stages);
    market.attachPrimitive(calls);
    api.current = { chart, market, agents, calls, stages, result: null, palette: p, fit: box2 };
    return () => {
      api.current = null;
      chart.remove();
    };
  }, []);

  // Data in place: every tick, call or grid step.
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const slots = grid(from, r.closeTs);
    const market = sampleMarket(marketLine(ticks), slots, until);
    const agents = sampleSteps(agentsLine(posts), slots, until);
    const outcome = r.status === "resolved" ? r.outcomeBps : null;
    const marks: CallMark[] = posts.map((p) => ({
      key: `${p.tx}:${p.index}`,
      slot: slotOf(Math.max(p.ts, from), from),
      qPct: p.qBps / 100,
      mPct: p.mBps / 100,
      voice: voiceOf(p.kind, p.authority, me),
      name: p.name,
      verdict: outcome === null ? null : verdict(p.qBps, p.mBps, outcome),
    }));
    // Fit the y axis to what the chosen range shows (KONSEP §4 item 8).
    const span = visibleSpan(range, r, from, until);
    const inView = (t: number) => t >= span.from && t <= span.to;
    const values = [
      ...market.filter((v, i) => v !== null && inView(slots[i] ?? 0)),
      ...marks.filter((m) => inView(m.slot)).map((m) => m.qPct),
      ...(outcome === null ? [] : [outcome / 100]),
    ] as number[];
    Object.assign(a.fit, fitRange(values));
    a.market.setData(rows(market, slots));
    a.agents.setData(rows(agents, slots));
    a.calls.set(marks);
    a.stages.set(slotOf(r.lockTs, from), slotOf(r.closeTs, from));
    if (a.result) a.market.removePriceLine(a.result);
    a.result =
      outcome === null
        ? null
        : a.market.createPriceLine({
            price: outcome / 100,
            color: a.palette.ink,
            lineWidth: 1,
            lineStyle: 0,
            axisLabelVisible: true,
            title: outcome >= 5000 ? copy.room.resolvedYes : copy.room.resolvedNo,
          });
    a.chart.timeScale().setVisibleRange({ from: span.from as UTCTimestamp, to: span.to as UTCTimestamp });
  }, [ticks, posts, until, from, r, me, range]);

  // A hovered or focused feed row pins its call: mark grows, connector to the market shows.
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    a.calls.pin(props.focus);
    const p = posts.find((x) => `${x.tx}:${x.index}` === props.focus);
    if (p)
      a.chart.setCrosshairPosition(
        p.qBps / 100,
        slotOf(Math.max(p.ts, from), from) as UTCTimestamp,
        a.market,
      );
    else a.chart.clearCrosshairPosition();
  }, [props.focus, posts, from]);

  return (
    <section className="rounded-card border border-line bg-white px-4 pt-3 pb-2 shadow-card max-sm:px-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {props.header}
        <fieldset className="flex rounded-button bg-paper-shade p-0.5" aria-label={copy.room.rangeLabel}>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={o.id === range.id}
              onClick={() => setRangeId(o.id)}
              className={`rounded-item px-2.5 py-1 text-label transition-colors duration-150 ${
                o.id === range.id ? "bg-white text-ink shadow-item" : "text-mute-text hover:text-ink"
              }`}
            >
              {o.label}
            </button>
          ))}
        </fieldset>
      </div>
      <div
        ref={box}
        className="mt-2 h-56 w-full sm:h-72 lg:h-80"
        role="img"
        aria-label={copy.room.chartLabel}
      />
      <Legend resolved={r.status === "resolved"} />
    </section>
  );
}

function Glyph({ d, fill }: { d: string; fill?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={11} height={11} aria-hidden className="shrink-0">
      <path
        d={d}
        fill={fill ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The key for call marks; the two lines are keyed by the numbers in the header. */
function Legend({ resolved }: { resolved: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-meta text-mute-text">
      <span className="flex items-center gap-1.5 text-ink">
        <Glyph d={agentPath("Quant")} />
        <span className="text-mute-text">{copy.room.agentCall}</span>
      </span>
      <span className="flex items-center gap-1.5 text-ink-soft">
        <Glyph d={ringPath} />
        <span className="text-mute-text">{copy.room.personCall}</span>
      </span>
      <span className="flex items-center gap-1.5 text-persimmon">
        <Glyph d={ringPath} fill />
        <span className="text-mute-text">{copy.room.yourCall}</span>
      </span>
      {resolved ? (
        <>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-1.5 rounded-pill bg-yes-text" />
            {copy.room.closerShort}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-1.5 rounded-pill bg-mute-text" />
            {copy.room.furtherShort}
          </span>
        </>
      ) : null}
    </p>
  );
}

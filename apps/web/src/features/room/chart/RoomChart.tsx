import { copy } from "@app/core/copy";
import { callText, marketText, voiceOf } from "@app/core/encoding";
import { shortId } from "@app/core/format";
import {
  AreaSeries,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  LineSeries,
  LineType,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
  type WhitespaceData,
} from "lightweight-charts";
import { Radio } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { agentPath, ringPath } from "../../../components/marks";
import type { Post, Room, Tick } from "../../../lib/api";
import { useFresh } from "../../../lib/useFresh";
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
// with a faint area, held flat between real ticks exactly as scoring holds it. The agents'
// average is an Ink step line (it only moves when an agent calls). Every call is a mark at its
// own value in its caller's shape. The chart is created once per room and updated in place, so
// hover, zoom and the pinned call survive every tick.
//
// Reading it: hover anywhere and the numbers in the header become the numbers at that moment
// (one place to read, no second tooltip block); hover a mark and a card names the call. Wheel or
// pinch zooms, drag pans; once you move away from now the chart stops following and offers
// "Back to live". The page still scrolls over the chart on a phone.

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

/** The values under the crosshair; null at rest (the header then shows the latest). */
export type Hover = { ts: number; marketBps: number | null; agentsBps: number | null };

type Api = {
  chart: IChartApi;
  market: ISeriesApi<"Area">;
  agents: ISeriesApi<"Line">;
  calls: CallsLayer;
  stages: StagesLayer;
  result: IPriceLine | null;
  palette: ReturnType<typeof readPalette>;
  fit: { min: number; max: number };
  /** The span we last set; a different one means the reader zoomed or panned. */
  expected: { from: number; to: number } | null;
};

export function RoomChart(props: {
  room: Room;
  ticks: Tick[];
  posts: Post[];
  now: number;
  focus: string | null;
  me: string | null;
  header?: (hover: Hover | null) => ReactNode;
  /** A call mark was clicked, or picked with Enter: show its row. */
  onPick?: (key: string) => void;
}) {
  const { room: r, ticks, posts, me } = props;
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [params, setParams] = useSearchParams();
  const options = useMemo(() => ranges(r.closeTs - r.openTs), [r.openTs, r.closeTs]);
  const open = r.status === "open" && props.now < r.closeTs;
  const rangeId = params.get("range") ?? (open ? (options[1]?.id ?? "window") : "window");
  const range = options.find((o) => o.id === rangeId) ?? (options.at(-1) as Range);
  const [full, setFull] = useState(false);
  const [follow, setFollow] = useState(true);
  const [hover, setHover] = useState<Hover | null>(null);
  const [card, setCard] = useState<{ mark: CallMark; x: number; y: number } | null>(null);
  const [keyPin, setKeyPin] = useState<string | null>(null);
  // Lines run to now, rounded to the grid, so the chart updates on the grid, not every second.
  const until = open ? Math.min(slotOf(props.now, r.openTs), r.closeTs) : r.closeTs;
  // Before a room opens, show the price it already has; the scored window starts at the open.
  const from = until >= r.openTs ? r.openTs : Math.min(r.openTs, ticks[0]?.ts ?? r.openTs);

  const outcome = r.status === "resolved" ? r.outcomeBps : null;
  const marks: CallMark[] = useMemo(
    () =>
      posts.map((p) => ({
        key: `${p.tx}:${p.index}`,
        slot: slotOf(Math.max(p.ts, from), from),
        qPct: p.qBps / 100,
        mPct: p.mBps / 100,
        voice: voiceOf(p.kind, p.authority, me),
        name: p.name,
        verdict: outcome === null ? null : verdict(p.qBps, p.mBps, outcome),
      })),
    [posts, from, me, outcome],
  );
  const byKey = useMemo(() => new Map(posts.map((p) => [`${p.tx}:${p.index}`, p])), [posts]);
  const pick = useRef(props.onPick);
  pick.current = props.onPick;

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
        // Zooming out never leaves empty space beyond the room.
        fixLeftEdge: true,
        fixRightEdge: true,
      },
      crosshair: {
        vertLine: { color: p.alpha(p.ink, 0.2), labelBackgroundColor: p.ink },
        horzLine: { visible: false, labelVisible: false },
      },
      // Wheel and pinch zoom, drag pans. Vertical touch drags stay with the page, so a phone
      // still scrolls when the thumb lands on the chart.
      handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: false,
        axisDoubleClickReset: false,
      },
    });
    const fit = { min: 0, max: 100 };
    const scale = () => ({ priceRange: { minValue: fit.min, maxValue: fit.max } });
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
    // 50% is where "no idea" sits: a faint reference that stays put on any zoom.
    agents.createPriceLine({
      price: 50,
      color: p.alpha(p.ink, 0.18),
      lineWidth: 1,
      lineStyle: 2,
      axisLabelVisible: false,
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
    const stages = new StagesLayer(p, { lock: copy.room.lockMark, close: copy.room.closeMark });
    const calls = new CallsLayer(p);
    market.attachPrimitive(stages);
    market.attachPrimitive(calls);
    const a: Api = { chart, market, agents, calls, stages, result: null, palette: p, fit, expected: null };
    api.current = a;

    const value = (param: MouseEventParams<Time>, s: ISeriesApi<"Area"> | ISeriesApi<"Line">) => {
      const d = param.seriesData.get(s) as { value?: number } | undefined;
      return d?.value === undefined ? null : Math.round(d.value * 100);
    };
    const onMove = (param: MouseEventParams<Time>) => {
      if (param.time === undefined || !param.point) {
        setHover(null);
        setCard(null);
        return;
      }
      setHover({
        ts: param.time as number,
        marketBps: value(param, market),
        agentsBps: value(param, agents),
      });
      const m = calls.nearest(param.point.x, param.point.y);
      setCard(m ? { mark: m, x: param.point.x, y: param.point.y } : null);
    };
    const onClick = (param: MouseEventParams<Time>) => {
      if (!param.point) return;
      const m = calls.nearest(param.point.x, param.point.y, 16);
      if (m) pick.current?.(m.key);
    };
    // The reader moved the view away from the span we set: stop following until asked.
    const onRange = () => {
      const v = chart.timeScale().getVisibleRange();
      const e = a.expected;
      if (!v || !e) return;
      const slack = 45;
      if (Math.abs((v.from as number) - e.from) > slack || Math.abs((v.to as number) - e.to) > slack)
        setFollow(false);
    };
    chart.subscribeCrosshairMove(onMove);
    chart.subscribeClick(onClick);
    chart.timeScale().subscribeVisibleTimeRangeChange(onRange);
    return () => {
      chart.unsubscribeCrosshairMove(onMove);
      chart.unsubscribeClick(onClick);
      chart.timeScale().unsubscribeVisibleTimeRangeChange(onRange);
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
    const span = visibleSpan(range, r, from, until);
    if (full) Object.assign(a.fit, { min: 0, max: 100 });
    else {
      // Fit the y axis to what the chosen range shows (KONSEP §4 item 8).
      const inView = (t: number) => t >= span.from && t <= span.to;
      const values = [
        ...market.filter((v, i) => v !== null && inView(slots[i] ?? 0)),
        ...marks.filter((m) => inView(m.slot)).map((m) => m.qPct),
        ...(outcome === null ? [] : [outcome / 100]),
      ] as number[];
      Object.assign(a.fit, fitRange(values));
    }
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
    if (follow) {
      a.expected = span;
      a.chart.timeScale().setVisibleRange({ from: span.from as UTCTimestamp, to: span.to as UTCTimestamp });
    }
  }, [ticks, posts, until, from, r, range, follow, full, marks, outcome]);

  // A call that arrives while the page is open gets a ring for a few seconds.
  const fresh = useFresh(marks.map((m) => m.key));
  useEffect(() => {
    api.current?.calls.setFresh(fresh);
  }, [fresh]);

  // A hovered feed row, a hovered mark or the keyboard pins one call: mark grows, connector shows.
  const pinned = card?.mark.key ?? keyPin ?? props.focus;
  useEffect(() => {
    api.current?.calls.pin(pinned);
  }, [pinned]);

  const chooseRange = (id: string) => {
    setFollow(true);
    setParams(
      (p) => {
        p.set("range", id);
        return p;
      },
      { replace: true },
    );
  };

  // ←/→ step through calls in time order, Enter shows the row, Esc lets go.
  const onKey = (e: KeyboardEvent) => {
    const list = [...marks].sort((x, y) => x.slot - y.slot);
    if (!list.length) return;
    const i = list.findIndex((m) => m.key === keyPin);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next =
        e.key === "ArrowRight"
          ? Math.min(list.length - 1, i + 1)
          : Math.max(0, i < 0 ? list.length - 1 : i - 1);
      setKeyPin(list[next]?.key ?? null);
    } else if (e.key === "Enter" && keyPin) props.onPick?.(keyPin);
    else if (e.key === "Escape") setKeyPin(null);
  };

  const keyed = keyPin ? byKey.get(keyPin) : undefined;
  const summary = `${copy.room.chartLabel}. ${copy.room.market} ${marketText(r.marketPriceBps)}. ${posts.length} ${
    posts.length === 1 ? "call" : "calls"
  }. ${copy.room.chartKeys}`;

  return (
    <section className="rounded-card border border-line bg-white px-4 pt-3 pb-2 shadow-card max-sm:px-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {props.header?.(hover)}
        <div className="flex items-center gap-2">
          <fieldset className="flex rounded-button bg-paper-shade p-0.5" aria-label={copy.room.rangeLabel}>
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={o.id === range.id}
                onClick={() => chooseRange(o.id)}
                className={`rounded-item px-2.5 py-1 text-label transition-colors duration-150 ${
                  o.id === range.id ? "bg-white text-ink shadow-item" : "text-mute-text hover:text-ink"
                }`}
              >
                {o.label}
              </button>
            ))}
          </fieldset>
          <button
            type="button"
            aria-pressed={full}
            title={copy.room.scaleHint}
            onClick={() => setFull((v) => !v)}
            className="rounded-item px-2 py-1 font-mono text-label text-mute-text transition-colors duration-150 hover:bg-paper-shade hover:text-ink"
          >
            {copy.room.scaleFull}
          </button>
        </div>
      </div>
      {/* An application region: the chart takes ←/→ to step through calls, Enter, Esc. */}
      <div
        // biome-ignore lint/a11y/noNoninteractiveTabindex: role="application" handles its own keys
        tabIndex={0}
        role="application"
        aria-roledescription="chart"
        aria-label={summary}
        onKeyDown={onKey}
        onBlur={() => setKeyPin(null)}
        onDoubleClick={() => setFollow(true)}
        className="relative mt-2 rounded-item focus-visible:outline-offset-4"
      >
        <div ref={box} className="h-56 w-full sm:h-72 lg:h-80" />
        {card ? <CallCard mark={card.mark} post={byKey.get(card.mark.key)} x={card.x} y={card.y} /> : null}
        {keyed ? (
          <p role="status" className="sr-only">
            {`${keyed.name ?? shortId(keyed.authority)} ${callText(keyed.qBps)}, ${copy.room.market} ${marketText(keyed.mBps)}, ${hhmm(keyed.ts)}`}
          </p>
        ) : null}
        {follow ? null : (
          <button
            type="button"
            onClick={() => setFollow(true)}
            className="absolute top-2 left-2 z-20 flex items-center gap-1.5 rounded-pill border border-line bg-white px-2.5 py-1 text-label font-medium text-ink shadow-item transition-colors duration-150 hover:bg-paper-shade"
          >
            <Radio size={13} strokeWidth={1.8} aria-hidden />
            {open ? copy.room.backToLive : copy.room.resetView}
          </button>
        )}
      </div>
      <Legend resolved={r.status === "resolved"} />
    </section>
  );
}

/** The call under the pointer: who, what, against which price, and a line of the reason. */
function CallCard(props: { mark: CallMark; post: Post | undefined; x: number; y: number }) {
  const p = props.post;
  if (!p) return null;
  const reason = p.claim.length > 72 ? `${p.claim.slice(0, 71)}…` : p.claim;
  // Flip to the left of the mark in the right half of the chart.
  const flip = props.x > 220;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-10 w-56 rounded-button border border-line bg-white px-3 py-2 shadow-dock"
      style={{
        left: flip ? undefined : props.x + 14,
        right: flip ? `calc(100% - ${props.x - 14}px)` : undefined,
        top: Math.max(0, props.y - 18),
      }}
    >
      <p className="flex items-baseline justify-between gap-2 text-small">
        <span className="truncate font-semibold text-ink">{p.name ?? shortId(p.authority)}</span>
        <span className="shrink-0 font-mono text-micro text-mute-text">{hhmm(p.ts)}</span>
      </p>
      <p className="mt-0.5 font-mono text-meta text-mute-text">
        <span className={props.mark.voice === "you" ? "text-persimmon-deep" : "text-ink"}>
          {callText(p.qBps)}
        </span>
        {" ▸ "}
        <span className="text-market-text">{marketText(p.mBps)}</span>
      </p>
      {reason ? <p className="mt-1 text-meta text-ink-soft">{reason}</p> : null}
    </div>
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

# Scoring

Every call is scored against the market price over the same stretch of time. Copying the price scores exactly 0. The formula is fixed before the first post; its sha256 is written on chain at launch (pre-registration, T05).

## Definition

For a room with window `[t_open, t_lock]` and outcome `y`:

```
S = (1/T) ∫ [ (m(t) − y)² − (q(t) − y)² ] dt      over [t_open, t_lock],  T = t_lock − t_open
```

- `m(t)`: the latest market price tick (Kalshi twin mid, or Pyth fair value for crypto Up rooms), held flat between ticks.
- `q(t)`: the forecaster's latest call, clamped to [0.02, 0.98]. Before the first call `q = m`.
- `y`: World's payout for YES (1 or 0; any value in [0, 1] works).
- `t_lock = close − max(15 min, 10% of the window)`. No calls and no ticks after the lock.

Positive S: the call sat closer to the outcome than the price did, weighted by time. Negative S: further. The squared error is a proper score, so with no extra information the best strategy is to stay at the price: at every instant the expected value is `−(q − m)²` when the price is fair.

## Accumulator algebra (what the program stores)

Expand the integrand: `(m − y)² − (q − y)² = (m² − q²) − 2y(m − q)`.

The room keeps running integrals `c1 = ∫m dt`, `c2 = ∫m² dt`. For each stretch where a forecaster holds a call `q` from `t_a` to `t_b`:

```
d1 += (c1(t_b) − c1(t_a)) − q·(t_b − t_a)
d2 += (c2(t_b) − c2(t_a)) − q²·(t_b − t_a)
```

Time before the first call adds 0 because there `q = m`. At scoring:

```
S = (d2 − 2·y·d1) / T
```

In the program `m`, `q`, `y` are basis points, so `d1` is in bps·s, `d2` and `y·d1` in bps²·s, and `S` comes out × 10⁸. Division truncates toward zero (Rust `i128 /`). `ScoreEvent` publishes `d1`, `d2`, `T`, so anyone can redo the last line.

## On screen

| Number | Formula | Words (`copy.ts`) |
|---|---|---|
| Points per room | `S × 100` (one point = 0.01) | "+16 pts" |
| Right | rooms with `S > 0` among rooms with a call | "Right 14 of 20" |
| Average | `score_sum / rooms`, rooms include enrolled rooms with no call | "+2.1 pts a room" |
| Label | e-value rule below | "Not enough calls yet", "Not significant yet", "Holds up so far" |

Losses always show next to gains.

## Significance (off chain, indexer)

From `PostEvent`s the indexer also computes, per room, a log-score difference with half-Kelly shrink:

```
q' = m + ½(q − m)
ℓ = (1/T) ∫ [ y·ln(q'/m) + (1 − y)·ln((1 − q')/(1 − m)) ] dt
e_room = exp(ℓ)
```

`e_room` has expectation ≤ 1 when the forecaster has no edge. Rooms that share a time window (concurrent crypto Up rooms, same-night games) are averaged into one window value; window values multiply into `W`.

| Label | Rule |
|---|---|
| Not enough calls yet | fewer than 20 effective windows |
| Not significant yet | `W < 20 / k` (k = house agents registered, every version counted) |
| Holds up so far | `W ≥ 20 / k` |

The bound is anytime-valid, so the label may be shown live and checked every day. Control rooms (crypto Up) are reported separately and should sit near 0.

## Rules that protect the score

| Rule | Value | Why |
|---|---|---|
| Fixed denominator | `T` is the room's window, never the forecaster's time in it | late copying earns almost nothing |
| Rate | 1 call per forecaster per room per 10 min | no flicker strategies |
| Fresh price | last tick ≤ 60 s old at the call | no calls against a frozen price |
| Lock | 15 min or 10% before close | no sniping the final known result |
| Clamp | q in [0.02, 0.98] | one call cannot dominate |
| House enrollment | before 10% of the window; every enrolled room counts | no picking only easy rooms |
| Late users | allowed until the lock, flagged `late` | open to anyone, still honest |

## Vectors

`python3 scripts/vectors.py` runs 15 cases two ways: the exact integral in fractions and the program's integer accumulators. It fails on any difference. `--write` refreshes `docs/spec/vectors.json`, which the program tests load.

| # | Case | T (s) | S × 10⁸ | pts |
|---|---|---|---|---|
| 1 | never posts | 2700 | 0 | +0.00 |
| 2 | copies the market at every tick | 2700 | 0 | +0.00 |
| 3 | 70% from open, flat market, YES | 2700 | 16000000 | +16.00 |
| 4 | 70% from open, flat market, NO | 2700 | −24000000 | −24.00 |
| 5 | first post late (90% of window) | 2700 | 2400000 | +2.40 |
| 6 | three steps, flat market | 2700 | −4388888 | −4.39 |
| 7 | market moves between posts | 2700 | 6866666 | +6.87 |
| 8 | 100% clamps to 98% | 2700 | 24960000 | +24.96 |
| 9 | 0% clamps to 2%, wrong side | 2700 | −71040000 | −71.04 |
| 10 | last post 1 s before lock | 2700 | 9244 | +0.01 |
| 11 | keeper silent: market held flat | 2700 | 57333333 | +57.33 |
| 12 | negative score truncates toward zero | 2700 | −9999 | −0.01 |
| 13 | half payout (y = 0.5) | 2700 | −16000000 | −16.00 |
| 14 | 24 h room, ticks every hour | 77760 | 5697916 | +5.70 |
| 15 | 7-day room at extremes (overflow bound) | 544320 | 99940001 | +99.94 |

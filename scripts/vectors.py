#!/usr/bin/env python3
"""Score test vectors for docs/spec/scoring.md.

Each vector runs two ways:
  1. exact: S = (1/T) * integral of [(m - y)^2 - (q - y)^2] dt, in Fractions, probabilities in [0, 1]
  2. program: the integer accumulators from docs/spec/program.md (bps, i128-style ints, truncation toward zero)
The script fails if the two disagree by even one unit of S x 1e8.

Usage: python3 scripts/vectors.py            # print the table
       python3 scripts/vectors.py --write    # also write docs/spec/vectors.json for the program tests
"""

import hashlib
import json
import sys
from fractions import Fraction
from pathlib import Path

LOCK_MIN_S = 900
LOCK_FRAC_BPS = 1000
Q_MIN, Q_MAX = 200, 9800
I64_MAX = 2**63 - 1


def lock_ts(open_ts: int, close_ts: int) -> int:
    return close_ts - max(LOCK_MIN_S, (close_ts - open_ts) * LOCK_FRAC_BPS // 10000)


def clamp_q(p: int) -> int:
    return min(max(p, Q_MIN), Q_MAX)


def trunc_div(num: int, den: int) -> int:
    """Rust i128 division: rounds toward zero."""
    q = abs(num) // abs(den)
    return q if (num >= 0) == (den > 0) else -q


def program_score(v: dict) -> dict:
    """Integer emulation of the program, one instruction at a time."""
    open_ts, close_ts = v["open_ts"], v["close_ts"]
    lock = lock_ts(open_ts, close_ts)
    t_window = lock - open_ts
    clip = lambda t: min(max(t, open_ts), lock)  # noqa: E731

    room = {"last_m": v["first_m"], "acc_ts": v["created_ts"], "c1": 0, "c2": 0}

    def room_view(now: int) -> tuple[int, int]:
        delta = clip(now) - max(room["acc_ts"], open_ts)
        if delta <= 0:
            return room["c1"], room["c2"]
        m = room["last_m"]
        return room["c1"] + m * delta, room["c2"] + m * m * delta

    def integrate(now: int) -> None:
        room["c1"], room["c2"] = room_view(now)
        room["acc_ts"] = max(room["acc_ts"], clip(now))

    fr = {"posted": False, "q": 0, "seg_ts": 0, "seg_c1": 0, "seg_c2": 0, "d1": 0, "d2": 0}

    def close_segment(c1: int, c2: int, t: int) -> None:
        dt = t - fr["seg_ts"]
        fr["d1"] += (c1 - fr["seg_c1"]) - fr["q"] * dt
        fr["d2"] += (c2 - fr["seg_c2"]) - fr["q"] * fr["q"] * dt
        fr["seg_ts"], fr["seg_c1"], fr["seg_c2"] = t, c1, c2

    events = [(t, 0, m) for t, m in v["ticks"]] + [(t, 1, p) for t, p in v["posts"]]
    for t, kind, value in sorted(events):
        if kind == 0:  # update_price
            assert t < lock, "ticks stop at the lock"
            integrate(t)
            room["last_m"] = value
        else:  # post
            assert open_ts <= t < lock, "posts only inside the window"
            c1, c2 = room_view(t)
            if fr["posted"]:
                close_segment(c1, c2, t)
            else:
                fr.update(posted=True, seg_ts=t, seg_c1=c1, seg_c2=c2)
            fr["q"] = clamp_q(value)

    integrate(lock)  # finalize_room
    y = v["outcome_bps"]
    if fr["posted"]:
        close_segment(room["c1"], room["c2"], lock)
        s = trunc_div(fr["d2"] - 2 * y * fr["d1"], t_window)
    else:
        s = 0
    for name in ("c1", "c2"):
        assert 0 <= room[name] <= I64_MAX
    for name in ("d1", "d2"):
        assert -I64_MAX <= fr[name] <= I64_MAX
    return {"lock_ts": lock, "t": t_window, "c1": room["c1"], "c2": room["c2"], "d1": fr["d1"], "d2": fr["d2"], "s": s}


def exact_score(v: dict) -> Fraction:
    """Piecewise-constant integral in probability units, straight from the definition."""
    open_ts = v["open_ts"]
    lock = lock_ts(open_ts, v["close_ts"])
    y = Fraction(v["outcome_bps"], 10000)
    breaks = sorted({open_ts, lock, *(t for t, _ in v["ticks"]), *(t for t, _ in v["posts"])})
    breaks = [t for t in breaks if open_ts <= t <= lock]
    total = Fraction(0)
    for a, b in zip(breaks, breaks[1:]):
        m = Fraction(v["first_m"], 10000)
        for t, mm in sorted(v["ticks"]):
            if t <= a:
                m = Fraction(mm, 10000)
        q = m  # before the first post the call equals the market
        for t, p in sorted(v["posts"]):
            if t <= a:
                q = Fraction(clamp_q(p), 10000)
        total += ((m - y) ** 2 - (q - y) ** 2) * (b - a)
    return total / (lock - open_ts)


H = 3600
DAY = 86400


def control(**kw: object) -> dict:
    """60-min crypto Up room: open 0, close 3600, lock 2700."""
    return {"open_ts": 0, "close_ts": H, "created_ts": -600, "first_m": 5000, "ticks": [], "posts": [], **kw}


def main_room(**kw: object) -> dict:
    """24 h sports room: open 0, close 86400, lock 77760."""
    return {"open_ts": 0, "close_ts": DAY, "created_ts": 0, "first_m": 5000, "ticks": [], "posts": [], **kw}


VECTORS = [
    ("never posts", control(outcome_bps=10000)),
    ("copies the market at every tick", control(ticks=[(600, 6000), (1200, 7000)], posts=[(0, 5000), (600, 6000), (1200, 7000)], outcome_bps=10000)),
    ("70% from open, flat market, YES", control(posts=[(0, 7000)], outcome_bps=10000)),
    ("70% from open, flat market, NO", control(posts=[(0, 7000)], outcome_bps=0)),
    ("first post late (90% of window)", control(posts=[(2430, 9000)], outcome_bps=10000)),
    ("three steps, flat market", control(posts=[(0, 6000), (600, 7500), (1200, 4000)], outcome_bps=0)),
    ("market moves between posts", control(ticks=[(300, 5500), (900, 6500), (1500, 8000)], posts=[(60, 7000), (1200, 9000)], outcome_bps=10000)),
    ("100% clamps to 98%", control(posts=[(0, 10000)], outcome_bps=10000)),
    ("0% clamps to 2%, wrong side", control(posts=[(0, 0)], outcome_bps=10000)),
    ("last post 1 s before lock", control(posts=[(0, 5000), (2699, 9800)], outcome_bps=10000)),
    ("keeper silent: market held flat", control(ticks=[(60, 8000)], posts=[(120, 2000)], outcome_bps=0)),
    ("negative score truncates toward zero", control(first_m=5001, posts=[(1, 5002)], outcome_bps=0)),
    ("half payout (y = 0.5)", control(posts=[(0, 9000)], outcome_bps=5000)),
    ("24 h room, ticks every hour", main_room(ticks=[(h * H, 5000 + 150 * h) for h in range(1, 21)], posts=[(H, 6000), (6 * H, 8000), (18 * H, 9500)], outcome_bps=10000)),
    ("7-day room at extremes (overflow bound)", {"open_ts": 0, "close_ts": 7 * DAY, "created_ts": 0, "first_m": 9999, "ticks": [], "posts": [(0, 200)], "outcome_bps": 0}),
]

CLAIM = "Starting lineup posted; their center is out."


def main() -> None:
    out = []
    print(f"{'#':>2}  {'vector':<40} {'T':>7} {'S x 1e8':>12} {'S':>10}  pts")
    for i, (name, v) in enumerate(VECTORS, 1):
        prog = program_score(v)
        exact = exact_score(v)
        exact_int = int(exact * 10**8)  # int() truncates toward zero
        assert prog["s"] == exact_int, f"{name}: program {prog['s']} != exact {exact_int}"
        print(f"{i:>2}  {name:<40} {prog['t']:>7} {prog['s']:>12} {float(exact):>10.6f}  {prog['s'] / 10**6:+.2f}")
        out.append({"name": name, "input": v, "expected": prog, "exact": f"{exact.numerator}/{exact.denominator}"})
    print(f"\n{len(out)} vectors: program integers match the exact integral.")
    print(f"claim sha256: {hashlib.sha256(CLAIM.encode()).hexdigest()}  ({CLAIM!r})")
    if "--write" in sys.argv:
        path = Path(__file__).resolve().parent.parent / "docs/spec/vectors.json"
        path.write_text(json.dumps({"lock_min_s": LOCK_MIN_S, "lock_frac_bps": LOCK_FRAC_BPS, "q_min": Q_MIN, "q_max": Q_MAX, "vectors": out}, indent=2) + "\n")
        print(f"wrote {path.relative_to(path.parent.parent.parent)}")


if __name__ == "__main__":
    main()

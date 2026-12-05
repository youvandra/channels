//! Score math from docs/spec/scoring.md: integer accumulators, no floats, every step checked.
//!
//! Units: probabilities and the outcome in basis points, time in seconds,
//! `c1`/`d1` in bps·s, `c2`/`d2` in bps²·s, score `s` = S × 10⁸.

use crate::errors::ChannelsError;
use anchor_lang::prelude::*;

pub const BPS: i128 = 10_000;

fn narrow<T: TryFrom<i128>>(v: i128) -> Result<T> {
    T::try_from(v).map_err(|_| error!(ChannelsError::MathOverflow))
}

fn mul(a: i128, b: i128) -> Result<i128> {
    a.checked_mul(b)
        .ok_or_else(|| error!(ChannelsError::MathOverflow))
}

fn add(a: i128, b: i128) -> Result<i128> {
    a.checked_add(b)
        .ok_or_else(|| error!(ChannelsError::MathOverflow))
}

fn sub(a: i128, b: i128) -> Result<i128> {
    a.checked_sub(b)
        .ok_or_else(|| error!(ChannelsError::MathOverflow))
}

/// `close_ts − max(lock_min_s, window × lock_frac_bps / 10000)`.
pub fn lock_ts(open_ts: i64, close_ts: i64, lock_min_s: u32, lock_frac_bps: u16) -> Result<i64> {
    let window = sub(i128::from(close_ts), i128::from(open_ts))?;
    let frac = mul(window, i128::from(lock_frac_bps))? / BPS;
    let gap = frac.max(i128::from(lock_min_s));
    narrow(sub(i128::from(close_ts), gap)?)
}

/// `open_ts + T × enroll_frac_bps / 10000`, with `T = lock_ts − open_ts`.
pub fn enroll_deadline(open_ts: i64, lock_ts: i64, enroll_frac_bps: u16) -> Result<i64> {
    let t = sub(i128::from(lock_ts), i128::from(open_ts))?;
    narrow(add(
        i128::from(open_ts),
        mul(t, i128::from(enroll_frac_bps))? / BPS,
    )?)
}

pub fn clamp_q(p_bps: u16, q_min: u16, q_max: u16) -> u16 {
    p_bps.clamp(q_min, q_max)
}

/// The room's running integrals of `m` and `m²`, held flat at `last_m` since `acc_ts`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RoomClock {
    pub open_ts: i64,
    pub lock_ts: i64,
    pub last_m: u16,
    pub acc_ts: i64,
    pub c1: u64,
    pub c2: u64,
}

impl RoomClock {
    pub fn clip(&self, t: i64) -> i64 {
        t.max(self.open_ts).min(self.lock_ts)
    }

    /// `(c1, c2)` integrated to `clip(now)`, without writing.
    pub fn view(&self, now: i64) -> Result<(u64, u64)> {
        let delta = sub(
            i128::from(self.clip(now)),
            i128::from(self.acc_ts.max(self.open_ts)),
        )?;
        if delta <= 0 {
            return Ok((self.c1, self.c2));
        }
        let m = i128::from(self.last_m);
        let c1 = add(i128::from(self.c1), mul(m, delta)?)?;
        let c2 = add(i128::from(self.c2), mul(mul(m, m)?, delta)?)?;
        Ok((narrow(c1)?, narrow(c2)?))
    }

    /// Writes the integrals up to `clip(now)`.
    pub fn integrate(&mut self, now: i64) -> Result<()> {
        let (c1, c2) = self.view(now)?;
        self.c1 = c1;
        self.c2 = c2;
        self.acc_ts = self.acc_ts.max(self.clip(now));
        Ok(())
    }
}

/// One forecaster's open segment and closed-segment sums in one room.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Segment {
    pub q: u16,
    pub seg_ts: i64,
    pub seg_c1: u64,
    pub seg_c2: u64,
    pub d1: i64,
    pub d2: i64,
}

impl Segment {
    /// Starts the first segment at the first post.
    pub fn open(&mut self, c1: u64, c2: u64, t: i64) {
        self.seg_ts = t;
        self.seg_c1 = c1;
        self.seg_c2 = c2;
    }

    /// `d1 += Δc1 − q·Δt`, `d2 += Δc2 − q²·Δt`, then the open segment starts at `t`.
    pub fn close(&mut self, c1: u64, c2: u64, t: i64) -> Result<()> {
        let dt = sub(i128::from(t), i128::from(self.seg_ts))?;
        let q = i128::from(self.q);
        let dc1 = sub(i128::from(c1), i128::from(self.seg_c1))?;
        let dc2 = sub(i128::from(c2), i128::from(self.seg_c2))?;
        let d1 = add(i128::from(self.d1), sub(dc1, mul(q, dt)?)?)?;
        let d2 = add(i128::from(self.d2), sub(dc2, mul(mul(q, q)?, dt)?)?)?;
        self.d1 = narrow(d1)?;
        self.d2 = narrow(d2)?;
        self.open(c1, c2, t);
        Ok(())
    }
}

/// `S × 10⁸ = (d2 − 2·y·d1) / T`, truncated toward zero.
pub fn score(d1: i64, d2: i64, outcome_bps: u16, t: i64) -> Result<i64> {
    if t <= 0 {
        return err!(ChannelsError::MathOverflow);
    }
    let num = sub(
        i128::from(d2),
        mul(mul(2, i128::from(outcome_bps))?, i128::from(d1))?,
    )?;
    narrow(num / i128::from(t))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    #[derive(Deserialize)]
    struct File {
        lock_min_s: u32,
        lock_frac_bps: u16,
        q_min: u16,
        q_max: u16,
        vectors: Vec<Vector>,
    }

    #[derive(Deserialize)]
    struct Vector {
        name: String,
        input: Input,
        expected: Expected,
    }

    #[derive(Deserialize)]
    struct Input {
        open_ts: i64,
        close_ts: i64,
        created_ts: i64,
        first_m: u16,
        ticks: Vec<(i64, u16)>,
        posts: Vec<(i64, u16)>,
        outcome_bps: u16,
    }

    #[derive(Deserialize, Debug, PartialEq)]
    struct Expected {
        lock_ts: i64,
        t: i64,
        c1: u64,
        c2: u64,
        d1: i64,
        d2: i64,
        s: i64,
    }

    fn load() -> File {
        serde_json::from_str(include_str!("../../../docs/spec/vectors.json"))
            .expect("vectors.json parses")
    }

    /// Same instruction order as scripts/vectors.py: ticks before posts at equal times.
    fn run(f: &File, v: &Input) -> Expected {
        let lock = lock_ts(v.open_ts, v.close_ts, f.lock_min_s, f.lock_frac_bps).expect("lock");
        let mut room = RoomClock {
            open_ts: v.open_ts,
            lock_ts: lock,
            last_m: v.first_m,
            acc_ts: v.created_ts,
            c1: 0,
            c2: 0,
        };
        let mut seg = Segment::default();
        let mut posted = false;
        let mut events: Vec<(i64, u8, u16)> = v.ticks.iter().map(|&(t, m)| (t, 0, m)).collect();
        events.extend(v.posts.iter().map(|&(t, p)| (t, 1, p)));
        events.sort();
        for (t, kind, value) in events {
            if kind == 0 {
                room.integrate(t).expect("integrate");
                room.last_m = value;
            } else {
                let (c1, c2) = room.view(t).expect("view");
                if posted {
                    seg.close(c1, c2, t).expect("close");
                } else {
                    posted = true;
                    seg.open(c1, c2, t);
                }
                seg.q = clamp_q(value, f.q_min, f.q_max);
            }
        }
        room.integrate(lock).expect("finalize");
        let t = lock - v.open_ts;
        let s = if posted {
            seg.close(room.c1, room.c2, lock).expect("close at lock");
            score(seg.d1, seg.d2, v.outcome_bps, t).expect("score")
        } else {
            0
        };
        Expected {
            lock_ts: lock,
            t,
            c1: room.c1,
            c2: room.c2,
            d1: seg.d1,
            d2: seg.d2,
            s,
        }
    }

    #[test]
    fn every_vector_matches_the_spec() {
        let f = load();
        assert_eq!(f.vectors.len(), 15);
        for v in &f.vectors {
            assert_eq!(run(&f, &v.input), v.expected, "vector: {}", v.name);
        }
    }

    #[test]
    fn lock_uses_the_larger_gap() {
        assert_eq!(lock_ts(0, 3600, 900, 1000).expect("lock"), 2700);
        assert_eq!(lock_ts(0, 86_400, 900, 1000).expect("lock"), 77_760);
    }

    #[test]
    fn enroll_deadline_is_ten_percent_of_t() {
        assert_eq!(enroll_deadline(0, 2700, 1000).expect("deadline"), 270);
    }

    #[test]
    fn score_truncates_toward_zero() {
        assert_eq!(score(0, -26_999, 0, 2700).expect("s"), -9);
        assert_eq!(score(0, 26_999, 0, 2700).expect("s"), 9);
    }

    #[test]
    fn score_rejects_an_empty_window() {
        assert!(score(1, 1, 0, 0).is_err());
    }

    #[test]
    fn view_before_open_adds_nothing() {
        let room = RoomClock {
            open_ts: 100,
            lock_ts: 1000,
            last_m: 5000,
            acc_ts: 0,
            c1: 0,
            c2: 0,
        };
        assert_eq!(room.view(50).expect("view"), (0, 0));
        assert_eq!(room.view(110).expect("view"), (50_000, 250_000_000));
        assert_eq!(
            room.view(5000).expect("view"),
            room.view(1000).expect("view")
        );
    }

    #[test]
    fn overflow_is_an_error() {
        let mut seg = Segment {
            q: 10_000,
            d1: i64::MIN + 1,
            ..Segment::default()
        };
        assert!(seg.close(0, 0, i64::MAX).is_err());
    }
}

//! Every vector in docs/spec/vectors.json, run through the deployed program one instruction
//! at a time. Pacing rules (staleness, interval, tick spacing) are relaxed so each vector's
//! timeline is legal; those rules have their own tests.
mod common;

use common::*;
use serde::Deserialize;
use solana_sdk::signature::Signer;

#[derive(Deserialize)]
struct File {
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

#[derive(Deserialize)]
struct Expected {
    lock_ts: i64,
    t: i64,
    c1: u64,
    c2: u64,
    d1: i64,
    d2: i64,
    s: i64,
}

#[test]
fn every_vector_scores_the_same_on_chain() {
    let file: File = serde_json::from_str(include_str!("../../../docs/spec/vectors.json"))
        .expect("vectors.json");
    assert_eq!(file.vectors.len(), 15);
    for v in &file.vectors {
        let i = &v.input;
        let at = |t: i64| T0 + t;
        let mut env = Env::new();
        let admin = env.admin.insecure_clone();
        let mut p = env.params();
        p.max_stale_s = 30 * 86_400;
        p.min_interval_s = 1;
        p.tick_min_s = 1;
        assert_ok(env.set_config(&admin, p));
        let house = env.house("Quant");

        env.set_time(at(i.created_ts));
        let market = solana_sdk::pubkey::Pubkey::new_unique();
        let keeper = env.keeper.insecure_clone();
        assert_ok(env.create_room_with(
            &keeper,
            Env::args(market, at(i.open_ts), at(i.close_ts), i.first_m),
        ));
        let room = room_pda(&market);
        assert_ok(env.enroll(&house, &room));

        let mut events: Vec<(i64, u8, u16)> = i.ticks.iter().map(|&(t, m)| (t, 0, m)).collect();
        events.extend(i.posts.iter().map(|&(t, p)| (t, 1, p)));
        events.sort();
        for (t, kind, value) in events {
            env.set_time(at(t));
            let res = if kind == 0 {
                env.tick(&room, value)
            } else {
                env.post(&house, &room, value, "")
            };
            if let Err(f) = res {
                panic!(
                    "{}: {} at {t} failed: {:?}\n{:#?}",
                    v.name,
                    if kind == 0 { "tick" } else { "post" },
                    f.err,
                    f.meta.logs
                );
            }
        }

        env.set_time(at(v.expected.lock_ts));
        assert_ok(env.finalize(&room));
        assert_ok(env.resolve(&room, i.outcome_bps));
        assert_ok(env.score(&room, &house.pubkey()));

        let r = env.room(&room);
        let fr = env.fr(&room, &house.pubkey());
        assert_eq!(r.lock_ts - r.open_ts, v.expected.t, "{}: T", v.name);
        assert_eq!(
            (r.c1, r.c2),
            (v.expected.c1, v.expected.c2),
            "{}: c1, c2",
            v.name
        );
        assert_eq!(
            (fr.d1, fr.d2),
            (v.expected.d1, v.expected.d2),
            "{}: d1, d2",
            v.name
        );
        assert_eq!(fr.s, v.expected.s, "{}: s", v.name);
        let f = env.forecaster(&house.pubkey());
        assert_eq!(f.score_sum, v.expected.s, "{}: score_sum", v.name);
        assert_eq!(
            f.rooms_right,
            u32::from(v.expected.s > 0),
            "{}: rooms_right",
            v.name
        );
    }
}

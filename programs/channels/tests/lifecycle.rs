//! A room from creation to closed accounts, and the state and time rules on the way.
mod common;

use channels::errors::ChannelsError as E;
use channels::state::status;
use common::*;
use solana_sdk::signature::Signer;

#[test]
fn full_room_lifecycle_scores_and_returns_rent() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let b = env.house("Quant");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));
    assert_ok(env.enroll(&b, &room));
    assert_eq!(env.room(&room).forecasters, 2);

    env.set_time(T0);
    assert_ok(env.tick(&room, 5_000));
    assert_ok(env.post(&a, &room, 7_000, "Flows into YES."));
    // b stays enrolled with no post: scored 0.

    env.set_time(T0 + 2_700);
    assert_ok(env.finalize(&room));
    assert_eq!(env.room(&room).status, status::CLOSED);
    assert_ok(env.resolve(&room, 10_000));
    assert_ok(env.score(&room, &a.pubkey()));
    assert_ok(env.score(&room, &b.pubkey()));

    // Vector 3: 70% from open, flat 50% market, YES.
    assert_eq!(env.fr(&room, &a.pubkey()).s, 16_000_000);
    assert_eq!(env.fr(&room, &b.pubkey()).s, 0);
    let fa = env.forecaster(&a.pubkey());
    assert_eq!(
        (
            fa.rooms,
            fa.rooms_posted,
            fa.rooms_right,
            fa.posts,
            fa.score_sum
        ),
        (1, 1, 1, 1, 16_000_000)
    );
    let fb = env.forecaster(&b.pubkey());
    assert_eq!(
        (fb.rooms, fb.rooms_posted, fb.rooms_right, fb.score_sum),
        (1, 0, 0, 0)
    );

    let keeper = env.keeper.pubkey();
    let before = env.lamports(&a.pubkey());
    assert_ok(env.close_fr(&room, &a.pubkey(), &a.pubkey()));
    assert!(
        env.lamports(&a.pubkey()) > before,
        "rent back to the house that enrolled"
    );
    let before = env.lamports(&keeper);
    assert_ok(env.close_room(&room, &keeper));
    assert!(env.lamports(&keeper) > before, "rent back to the keeper");
    assert!(!env.exists(&room));

    // Every call was scored, so the room could close first; b's rent still comes back.
    let before = env.lamports(&b.pubkey());
    assert_ok(env.close_fr(&room, &b.pubkey(), &b.pubkey()));
    assert!(env.lamports(&b.pubkey()) > before);
}

#[test]
fn room_stays_open_while_calls_are_unscored() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let b = env.house("Quant");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));
    assert_ok(env.enroll(&b, &room));
    env.set_time(T0 + 2_700);
    assert_ok(env.finalize(&room));
    assert_ok(env.resolve(&room, 0));
    assert_ok(env.score(&room, &a.pubkey()));
    let keeper = env.keeper.pubkey();
    assert_err(env.close_room(&room, &keeper), E::OpenForecasters);
    assert_err(env.close_fr(&room, &b.pubkey(), &b.pubkey()), E::NotScored);
}

#[test]
fn close_sends_rent_only_to_the_payer() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));
    env.set_time(T0 + 2_700);
    assert_ok(env.finalize(&room));
    assert_ok(env.resolve(&room, 0));
    assert_ok(env.score(&room, &a.pubkey()));
    let thief = solana_sdk::pubkey::Pubkey::new_unique();
    assert!(env.close_fr(&room, &a.pubkey(), &thief).is_err());
    assert!(env.close_room(&room, &thief).is_err());
}

#[test]
fn create_room_rules() {
    let mut env = Env::new();
    let keeper = env.keeper.insecure_clone();
    let now = env.now();
    let m = solana_sdk::pubkey::Pubkey::new_unique;
    assert_err(
        env.create_room_with(&keeper, Env::args(m(), now - 301, now + 3_600, 5_000)),
        E::OpenInPast,
    );
    assert_err(
        env.create_room_with(&keeper, Env::args(m(), now, now + 604_801, 5_000)),
        E::WindowTooLong,
    );
    // 1 500 s window: lock = close − 900, T = 600 passes; 1 499 s gives 599.
    assert_ok(env.create_room_with(&keeper, Env::args(m(), now, now + 1_500, 5_000)));
    assert_err(
        env.create_room_with(&keeper, Env::args(m(), now, now + 1_499, 5_000)),
        E::WindowTooShort,
    );
    assert_err(
        env.create_room_with(&keeper, Env::args(m(), now, now - 10, 5_000)),
        E::WindowTooShort,
    );
    assert_err(
        env.create_room_with(&keeper, Env::args(m(), now, now + 3_600, 0)),
        E::PriceOutOfRange,
    );
    assert_err(
        env.create_room_with(&keeper, Env::args(m(), now, now + 3_600, 10_000)),
        E::PriceOutOfRange,
    );
    let mut bad = Env::args(m(), now, now + 3_600, 5_000);
    bad.kind = 2;
    assert_err(env.create_room_with(&keeper, bad), E::BadConfig);
    let mut long_ref = Env::args(m(), now, now + 3_600, 5_000);
    long_ref.source_ref = "x".repeat(65);
    assert_err(env.create_room_with(&keeper, long_ref), E::BadConfig);

    let admin = env.admin.insecure_clone();
    assert_ok(env.set_pause(&admin, false, true));
    assert_err(
        env.create_room_with(&keeper, Env::args(m(), now, now + 3_600, 5_000)),
        E::Paused,
    );
}

#[test]
fn create_room_twice_for_one_market_fails() {
    let mut env = Env::new();
    let keeper = env.keeper.insecure_clone();
    let market = solana_sdk::pubkey::Pubkey::new_unique();
    assert_ok(env.create_room_with(&keeper, Env::args(market, T0, T0 + 3_600, 5_000)));
    assert!(env
        .create_room_with(&keeper, Env::args(market, T0, T0 + 3_600, 5_000))
        .is_err());
}

#[test]
fn price_tick_rules() {
    let mut env = Env::new();
    let room = env.room_at(T0);
    let created = env.now();
    env.set_time(created + 4);
    assert_err(env.tick(&room, 5_100), E::TickTooSoon);
    env.set_time(created + 5);
    assert_ok(env.tick(&room, 5_100));
    env.set_time(created + 10);
    assert_err(env.tick(&room, 0), E::PriceOutOfRange);
    assert_err(env.tick(&room, 10_000), E::PriceOutOfRange);
    assert_ok(env.tick(&room, 9_999));
    env.set_time(T0 + 2_700);
    assert_err(env.tick(&room, 5_000), E::RoomLocked);
    assert_ok(env.finalize(&room));
    assert_err(env.tick(&room, 5_000), E::RoomNotOpen);
}

#[test]
fn ticks_before_open_do_not_count() {
    let mut env = Env::new();
    let room = env.room_at(T0);
    env.set_time(T0 - 600);
    assert_ok(env.tick(&room, 9_000));
    let r = env.room(&room);
    assert_eq!((r.c1, r.c2, r.acc_ts), (0, 0, T0));
    env.set_time(T0 + 100);
    assert_ok(env.tick(&room, 1_000));
    let r = env.room(&room);
    assert_eq!((r.c1, r.c2, r.acc_ts), (900_000, 8_100_000_000, T0 + 100));
}

#[test]
fn enroll_closes_at_ten_percent() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let b = env.house("Quant");
    let room = env.room_at(T0);
    // T = 2700, deadline = open + 270.
    env.set_time(T0 + 269);
    assert_ok(env.enroll(&a, &room));
    env.set_time(T0 + 270);
    assert_err(env.enroll(&b, &room), E::EnrollClosed);
}

#[test]
fn enroll_twice_fails() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));
    assert!(env.enroll(&a, &room).is_err());
    assert_eq!(env.room(&room).forecasters, 1);
}

#[test]
fn post_rules() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));

    env.set_time(T0 - 1);
    assert_ok(env.tick(&room, 5_000));
    assert_err(env.post(&a, &room, 6_000, ""), E::OutsideWindow);

    env.set_time(T0 + 61);
    assert_err(env.post(&a, &room, 6_000, ""), E::StalePrice);
    assert_ok(env.tick(&room, 5_000));
    assert_err(env.post(&a, &room, 10_001, ""), E::BadProbability);
    assert_err(
        env.post(&a, &room, 6_000, &"x".repeat(141)),
        E::ClaimTooLong,
    );
    assert_ok(env.post(&a, &room, 6_000, &"x".repeat(140)));

    env.set_time(T0 + 61 + 599);
    assert_ok(env.tick(&room, 5_000));
    assert_err(env.post(&a, &room, 6_500, ""), E::TooSoon);
    env.set_time(T0 + 61 + 600);
    assert_ok(env.post(&a, &room, 6_500, ""));

    let admin = env.admin.insecure_clone();
    assert_ok(env.set_pause(&admin, true, false));
    env.set_time(T0 + 61 + 1_200);
    assert_ok(env.tick(&room, 5_000));
    assert_err(env.post(&a, &room, 7_000, ""), E::Paused);
    assert_ok(env.set_pause(&admin, false, false));
    assert_ok(env.post(&a, &room, 7_000, ""));

    env.set_time(T0 + 2_699);
    assert_ok(env.tick(&room, 5_000));
    assert_ok(env.post(&a, &room, 7_100, ""));
    env.set_time(T0 + 2_700 + 600);
    assert_err(env.post(&a, &room, 7_200, ""), E::OutsideWindow);
    assert_eq!(env.fr(&room, &a.pubkey()).post_count, 4);
    assert_eq!(env.forecaster(&a.pubkey()).posts, 4);
}

#[test]
fn post_without_enrolling_fails() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let room = env.room_at(T0);
    env.set_time(T0);
    assert_ok(env.tick(&room, 5_000));
    assert!(env.post(&a, &room, 6_000, "").is_err());
}

#[test]
fn post_clamps_to_q_bounds() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));
    env.set_time(T0);
    assert_ok(env.tick(&room, 5_000));
    assert_ok(env.post(&a, &room, 10_000, ""));
    assert_eq!(env.fr(&room, &a.pubkey()).q, 9_800);
    env.set_time(T0 + 600);
    assert_ok(env.tick(&room, 5_000));
    assert_ok(env.post(&a, &room, 0, ""));
    assert_eq!(env.fr(&room, &a.pubkey()).q, 200);
}

#[test]
fn settle_order_is_enforced() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));

    env.set_time(T0 + 2_699);
    assert_err(env.finalize(&room), E::NotLocked);
    assert_err(env.resolve(&room, 10_000), E::NotClosed);
    assert_err(env.score(&room, &a.pubkey()), E::NotResolved);
    assert_err(env.close_fr(&room, &a.pubkey(), &a.pubkey()), E::NotScored);

    env.set_time(T0 + 2_700);
    assert_ok(env.finalize(&room));
    assert_err(env.finalize(&room), E::RoomNotOpen);
    assert_err(env.resolve(&room, 10_001), E::BadProbability);
    assert_ok(env.resolve(&room, 10_000));
    assert_err(env.resolve(&room, 0), E::NotClosed);
    assert_ok(env.score(&room, &a.pubkey()));
    assert_err(env.score(&room, &a.pubkey()), E::AlreadyScored);
    let r = env.room(&room);
    assert_eq!(
        (r.outcome_bps, r.resolved_slot, r.snapshot_hash, r.scored),
        (10_000, 7, [1u8; 32], 1)
    );
}

#[test]
fn void_after_six_hours_releases_every_account() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let b = env.house("Quant");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));
    assert_ok(env.enroll(&b, &room));
    let admin = env.admin.insecure_clone();

    env.set_time(T0 + 3_600 + 21_599);
    assert_err(env.void_with(&admin, &room, 1), E::VoidTooEarly);
    env.set_time(T0 + 3_600 + 21_600);
    assert_err(env.void_with(&admin, &room, 0), E::BadConfig);
    assert_ok(env.void_with(&admin, &room, 1));
    assert_eq!(env.room(&room).status, status::VOID);
    assert_err(env.void_with(&admin, &room, 1), E::RoomNotOpen);
    assert_err(env.score(&room, &a.pubkey()), E::NotResolved);

    let keeper = env.keeper.pubkey();
    assert_err(env.close_room(&room, &keeper), E::OpenForecasters);
    assert_ok(env.close_fr(&room, &a.pubkey(), &a.pubkey()));
    assert_ok(env.close_fr(&room, &b.pubkey(), &b.pubkey()));
    assert_ok(env.close_room(&room, &keeper));
}

#[test]
fn closed_room_can_be_voided_when_no_outcome_arrives() {
    let mut env = Env::new();
    let room = env.room_at(T0);
    env.set_time(T0 + 2_700);
    assert_ok(env.finalize(&room));
    env.set_time(T0 + 3_600 + 21_600);
    let admin = env.admin.insecure_clone();
    assert_ok(env.void_with(&admin, &room, 2));
    assert_err(env.resolve(&room, 10_000), E::NotClosed);
}

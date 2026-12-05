//! Your Call: a wallet signs a plain message; the relayer submits it after an Ed25519 verify.
mod common;

use anchor_lang::solana_program::hash::hash;
use channels::errors::ChannelsError as E;
use common::*;
use solana_sdk::signature::{Keypair, Signer};

fn setup() -> (Env, solana_sdk::pubkey::Pubkey, Keypair) {
    let mut env = Env::new();
    let room = env.room_at(T0);
    env.set_time(T0);
    assert_ok(env.tick(&room, 5_000));
    let user = Keypair::new();
    (env, room, user)
}

#[test]
fn signed_call_creates_the_user_and_posts() {
    let (mut env, room, user) = setup();
    let relayer = env.relayer.pubkey();
    let relayer_before = env.lamports(&relayer);
    assert_ok(env.post_signed(&user, &Call::new(room, 6_300, 1_765_000_000_000, T0 + 600)));
    assert!(
        env.lamports(&relayer) < relayer_before,
        "relayer pays rent and fee"
    );
    assert_eq!(env.lamports(&user.pubkey()), 0, "the wallet needs no SOL");

    let f = env.forecaster(&user.pubkey());
    assert_eq!(
        (f.kind, f.last_nonce, f.posts),
        (channels::state::kind::USER, 1_765_000_000_000, 1)
    );
    let fr = env.fr(&room, &user.pubkey());
    assert!(fr.posted && !fr.late);
    assert_eq!((fr.q, fr.payer, fr.joined_ts), (6_300, relayer, T0));
    assert_eq!(env.room(&room).forecasters, 1);
}

#[test]
fn signed_call_after_ten_percent_is_late() {
    let (mut env, room, user) = setup();
    env.set_time(T0 + 270);
    assert_ok(env.tick(&room, 5_000));
    assert_ok(env.post_signed(&user, &Call::new(room, 6_300, 1, T0 + 300)));
    assert!(env.fr(&room, &user.pubkey()).late);
}

#[test]
fn second_call_reuses_the_seat_and_scores() {
    let (mut env, room, user) = setup();
    assert_ok(env.post_signed(&user, &Call::new(room, 7_000, 1, T0 + 60)));
    env.set_time(T0 + 599);
    assert_ok(env.tick(&room, 5_000));
    assert_err(
        env.post_signed(&user, &Call::new(room, 7_000, 2, T0 + 599 + 60)),
        E::TooSoon,
    );
    env.set_time(T0 + 600);
    assert_ok(env.post_signed(&user, &Call::new(room, 7_000, 3, T0 + 600 + 60)));
    assert_eq!(env.room(&room).forecasters, 1);
    assert_eq!(env.fr(&room, &user.pubkey()).post_count, 2);

    env.set_time(T0 + 2_700);
    assert_ok(env.finalize(&room));
    assert_ok(env.resolve(&room, 10_000));
    assert_ok(env.score(&room, &user.pubkey()));
    // Same as vector 3: holding 70% from open on a flat 50% market, YES.
    assert_eq!(env.fr(&room, &user.pubkey()).s, 16_000_000);
    let relayer = env.relayer.pubkey();
    assert_ok(env.close_fr(&room, &user.pubkey(), &relayer));
}

#[test]
fn replayed_message_is_rejected() {
    let (mut env, room, user) = setup();
    let call = Call::new(room, 6_300, 5, T0 + 600);
    assert_ok(env.post_signed(&user, &call));
    assert_err(env.post_signed(&user, &call), E::Replay);
    env.set_time(T0 + 600);
    assert_ok(env.tick(&room, 5_000));
    assert_err(
        env.post_signed(&user, &Call::new(room, 6_300, 5, T0 + 1_000)),
        E::Replay,
    );
    assert_err(
        env.post_signed(&user, &Call::new(room, 6_300, 4, T0 + 1_000)),
        E::Replay,
    );
    assert_ok(env.post_signed(&user, &Call::new(room, 6_300, 6, T0 + 1_000)));
}

#[test]
fn expiry_window_is_enforced() {
    let (mut env, room, user) = setup();
    assert_err(
        env.post_signed(&user, &Call::new(room, 6_300, 1, T0 - 1)),
        E::Expired,
    );
    assert_err(
        env.post_signed(&user, &Call::new(room, 6_300, 1, T0 + 601)),
        E::Expired,
    );
    assert_ok(env.post_signed(&user, &Call::new(room, 6_300, 1, T0)));
}

#[test]
fn wrong_cluster_is_rejected() {
    let (mut env, room, user) = setup();
    let mut call = Call::new(room, 6_300, 1, T0 + 60);
    call.genesis = [8u8; 32];
    assert_err(env.post_signed(&user, &call), E::BadSignature);
}

#[test]
fn wrong_program_or_room_is_rejected() {
    let (mut env, room, user) = setup();
    let mut call = Call::new(room, 6_300, 1, T0 + 60);
    call.program = solana_sdk::pubkey::Pubkey::new_unique();
    assert_err(env.post_signed(&user, &call), E::BadSignature);

    let other = env.room_at(T0 + 10);
    let signed_for_other = Call::new(other, 6_300, 1, T0 + 60);
    let relayer = env.relayer.insecure_clone();
    let verify = ed25519_ix(&user, &signed_for_other.message());
    let post = env.post_signed_ix(
        &relayer.pubkey(),
        &room,
        signed_for_other.args(user.pubkey()),
    );
    assert_err(env.send(&[verify, post], &[&relayer]), E::BadSignature);
}

#[test]
fn arguments_must_match_what_was_signed() {
    let (mut env, room, user) = setup();
    let call = Call::new(room, 6_300, 1, T0 + 60);
    let relayer = env.relayer.insecure_clone();
    let tamper: Vec<fn(&mut channels::SignedCall)> = vec![
        |c| c.p_bps = 9_000,
        |c| c.claim = "Something else.".into(),
        |c| c.nonce = 2,
        |c| c.expiry = T0 + 61,
    ];
    for f in tamper {
        let mut args = call.args(user.pubkey());
        f(&mut args);
        let verify = ed25519_ix(&user, &call.message());
        let post = env.post_signed_ix(&relayer.pubkey(), &room, args);
        assert_err(env.send(&[verify, post], &[&relayer]), E::BadSignature);
    }
}

#[test]
fn signature_by_another_key_is_rejected() {
    let (mut env, room, user) = setup();
    let mallory = Keypair::new();
    let call = Call::new(room, 6_300, 1, T0 + 60);
    let relayer = env.relayer.insecure_clone();
    let verify = ed25519_ix(&mallory, &call.message());
    let post = env.post_signed_ix(&relayer.pubkey(), &room, call.args(user.pubkey()));
    assert_err(env.send(&[verify, post], &[&relayer]), E::BadSignature);
}

#[test]
fn missing_or_misplaced_verify_is_rejected() {
    let (mut env, room, user) = setup();
    let call = Call::new(room, 6_300, 1, T0 + 60);
    let relayer = env.relayer.insecure_clone();
    let post = env.post_signed_ix(&relayer.pubkey(), &room, call.args(user.pubkey()));
    assert_err(
        env.send(std::slice::from_ref(&post), &[&relayer]),
        E::BadSignature,
    );

    // The right verify exists, but not directly before post_signed.
    let verify = ed25519_ix(&user, &call.message());
    let other = ed25519_ix(&user, b"something else");
    assert_err(
        env.send(&[verify, other, post], &[&relayer]),
        E::BadSignature,
    );
}

#[test]
fn verify_must_point_into_its_own_instruction() {
    let (mut env, room, user) = setup();
    let call = Call::new(room, 6_300, 1, T0 + 60);
    let relayer = env.relayer.insecure_clone();
    // Signature, key and message live in instruction 0; the verify right before post_signed
    // points at them through instruction indexes.
    let real = ed25519_ix(&user, &call.message());
    let mut pointer = real.clone();
    for field in [1usize, 3, 6] {
        let at = 2 + 2 * field;
        pointer.data[at..at + 2].copy_from_slice(&0u16.to_le_bytes());
    }
    let post = env.post_signed_ix(&relayer.pubkey(), &room, call.args(user.pubkey()));
    assert_err(
        env.send(&[real, pointer, post], &[&relayer]),
        E::BadSignature,
    );
}

#[test]
fn only_the_relayer_submits() {
    let (mut env, room, user) = setup();
    let stranger = Keypair::new();
    env.fund(&stranger.pubkey());
    let call = Call::new(room, 6_300, 1, T0 + 60);
    let verify = ed25519_ix(&user, &call.message());
    let post = env.post_signed_ix(&stranger.pubkey(), &room, call.args(user.pubkey()));
    assert_err(env.send(&[verify, post], &[&stranger]), E::NotRelayer);
}

#[test]
fn house_keys_cannot_use_signed_calls() {
    let (mut env, room, _) = setup();
    let house = env.house("CrossMarket");
    assert_err(
        env.post_signed(&house, &Call::new(room, 6_300, 1, T0 + 60)),
        E::HouseKey,
    );
}

#[test]
fn signed_calls_follow_the_post_rules() {
    let (mut env, room, user) = setup();
    let mut long = Call::new(room, 6_300, 1, T0 + 60);
    long.claim = "x".repeat(141);
    assert_err(env.post_signed(&user, &long), E::ClaimTooLong);
    assert_err(
        env.post_signed(&user, &Call::new(room, 10_001, 1, T0 + 60)),
        E::BadProbability,
    );
    env.set_time(T0 + 61);
    assert_err(
        env.post_signed(&user, &Call::new(room, 6_300, 1, T0 + 120)),
        E::StalePrice,
    );
    env.set_time(T0 + 2_700);
    assert_err(
        env.post_signed(&user, &Call::new(room, 6_300, 1, T0 + 2_760)),
        E::OutsideWindow,
    );
}

#[test]
fn message_claim_hash_matches_the_spec_example() {
    let claim = "Starting lineup posted; their center is out.";
    let h = hash(claim.as_bytes()).to_bytes();
    let hex: String = h.iter().map(|b| format!("{b:02x}")).collect();
    assert_eq!(
        hex,
        "5e04f6bf33fce832cc4079aacfa12306ff632db243f5b93abeba6f0a8c8e5d68"
    );
}

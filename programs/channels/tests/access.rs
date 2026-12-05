//! Who may call what: every privileged instruction refuses every other key.
mod common;

use channels::errors::ChannelsError as E;
use common::*;
use solana_sdk::signature::{Keypair, Signer};

#[test]
fn initialize_needs_the_upgrade_authority() {
    let mut env = Env::bare();
    let stranger = Keypair::new();
    env.fund(&stranger.pubkey());
    assert_err(env.initialize_with(&stranger), E::NotUpgradeAuthority);
    let admin = env.admin.insecure_clone();
    assert_err(env.initialize_with(&admin), E::NotUpgradeAuthority);
    let upgrade = env.upgrade.insecure_clone();
    assert_ok(env.initialize_with(&upgrade));
    assert!(env.initialize_with(&upgrade).is_err(), "config exists once");

    let c = env.config();
    assert_eq!(c.admin, env.admin.pubkey());
    assert_eq!(c.genesis_hash, GENESIS);
    assert_eq!(
        (c.min_interval_s, c.max_stale_s, c.tick_min_s),
        (600, 60, 5)
    );
    assert_eq!(
        (c.q_min_bps, c.q_max_bps, c.m_min_bps, c.m_max_bps),
        (200, 9_800, 1, 9_999)
    );
    assert_eq!(
        (c.lock_min_s, c.lock_frac_bps, c.enroll_frac_bps),
        (900, 1_000, 1_000)
    );
    assert_eq!(
        (c.void_after_s, c.max_window_s, c.sig_max_ttl_s),
        (21_600, 604_800, 600)
    );
    assert!(!c.paused_posts && !c.paused_rooms);
}

#[test]
fn admin_only_instructions() {
    let mut env = Env::new();
    let keeper = env.keeper.insecure_clone();
    let params = env.params();
    assert_err(env.set_config(&keeper, params.clone()), E::NotAdmin);
    assert_err(env.set_pause(&keeper, true, true), E::NotAdmin);
    let k = Keypair::new().pubkey();
    assert_err(env.register_house_with(&keeper, &k, "Nope"), E::NotAdmin);
    let room = env.room_at(T0);
    env.set_time(T0 + 3_600 + 21_600);
    assert_err(env.void_with(&keeper, &room, 1), E::NotAdmin);
}

#[test]
fn set_config_checks_ranges_and_can_rotate_keys() {
    let mut env = Env::new();
    let admin = env.admin.insecure_clone();
    let base = env.params();
    let bad: Vec<fn(&mut channels::ConfigParams)> = vec![
        |p| p.q_min_bps = p.q_max_bps,
        |p| p.q_max_bps = 10_001,
        |p| (p.m_min_bps, p.m_max_bps) = (9_000, 8_000),
        |p| p.m_max_bps = 10_001,
        |p| p.lock_frac_bps = 5_001,
        |p| p.enroll_frac_bps = 10_001,
        |p| p.max_stale_s = 0,
        |p| p.max_window_s = 599,
        |p| p.sig_max_ttl_s = 0,
    ];
    for f in &bad {
        let mut p = base.clone();
        f(&mut p);
        assert_err(env.set_config(&admin, p), E::BadConfig);
    }

    let new_keeper = Keypair::new();
    let mut p = base.clone();
    p.keeper = new_keeper.pubkey();
    p.min_interval_s = 300;
    assert_ok(env.set_config(&admin, p));
    let c = env.config();
    assert_eq!(
        (c.keeper, c.min_interval_s, c.genesis_hash),
        (new_keeper.pubkey(), 300, GENESIS)
    );
    let old = env.keeper.insecure_clone();
    let market = solana_sdk::pubkey::Pubkey::new_unique();
    assert_err(
        env.create_room_with(&old, Env::args(market, T0, T0 + 3_600, 5_000)),
        E::NotKeeper,
    );
}

#[test]
fn register_house_checks_name() {
    let mut env = Env::new();
    let admin = env.admin.insecure_clone();
    let k = Keypair::new().pubkey();
    assert_err(
        env.register_house_with(&admin, &k, &"n".repeat(25)),
        E::NameTooLong,
    );
    assert_ok(env.register_house_with(&admin, &k, &"n".repeat(24)));
    let h = env.house("NewsHound");
    let f = env.forecaster(&h.pubkey());
    assert_eq!(f.kind, channels::state::kind::HOUSE);
    assert_eq!(&f.name[..9], b"NewsHound");
    assert!(f.name[9..].iter().all(|b| *b == 0));
}

#[test]
fn keeper_only_room_and_price() {
    let mut env = Env::new();
    let stranger = Keypair::new();
    env.fund(&stranger.pubkey());
    let market = solana_sdk::pubkey::Pubkey::new_unique();
    assert_err(
        env.create_room_with(&stranger, Env::args(market, T0, T0 + 3_600, 5_000)),
        E::NotKeeper,
    );
    let room = env.room_at(T0);
    env.set_time(env.now() + 10);
    assert_err(env.update_price_with(&stranger, &room, 5_100), E::NotKeeper);
    let resolver = env.resolver.insecure_clone();
    assert_err(env.update_price_with(&resolver, &room, 5_100), E::NotKeeper);
}

#[test]
fn resolver_only_outcome() {
    let mut env = Env::new();
    let room = env.room_at(T0);
    env.set_time(T0 + 2_700);
    assert_ok(env.finalize(&room));
    let keeper = env.keeper.insecure_clone();
    assert_err(env.resolve_with(&keeper, &room, 10_000), E::NotResolver);
    let admin = env.admin.insecure_clone();
    assert_err(env.resolve_with(&admin, &room, 10_000), E::NotResolver);
}

#[test]
fn only_houses_enroll_and_post_directly() {
    let mut env = Env::new();
    let room = env.room_at(T0);
    let user = Keypair::new();
    env.fund(&user.pubkey());
    env.set_time(T0);
    assert_ok(env.tick(&room, 5_000));
    assert_ok(env.post_signed(&user, &Call::new(room, 6_000, 1, T0 + 60)));

    let room2 = env.room_at(T0 + 100);
    assert_err(env.enroll(&user, &room2), E::NotHouse);
    env.set_time(T0 + 700);
    assert_ok(env.tick(&room, 5_000));
    assert_err(env.post(&user, &room, 6_500, ""), E::NotHouse);
}

#[test]
fn a_house_cannot_post_into_another_houses_seat() {
    let mut env = Env::new();
    let a = env.house("ChainFlow");
    let b = env.house("Quant");
    let room = env.room_at(T0);
    assert_ok(env.enroll(&a, &room));
    env.set_time(T0);
    assert_ok(env.tick(&room, 5_000));
    // b signs, but asks for a's accounts: the seeds tie them to the signer.
    let fc_a = fc_pda(&a.pubkey());
    let i = solana_sdk::instruction::Instruction {
        program_id: program_id(),
        accounts: anchor_lang::ToAccountMetas::to_account_metas(
            &channels::accounts::Post {
                config: config_pda(),
                room,
                forecaster: fc_a,
                forecaster_room: fr_pda(&room, &fc_a),
                authority: b.pubkey(),
                event_authority: event_authority(),
                program: program_id(),
            },
            None,
        ),
        data: anchor_lang::InstructionData::data(&channels::instruction::Post {
            p_bps: 9_000,
            claim: String::new(),
        }),
    };
    assert!(env.send(&[i], &[&b]).is_err());
    assert!(!env.fr(&room, &a.pubkey()).posted);
}

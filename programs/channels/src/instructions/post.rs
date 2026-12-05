use super::now;
use crate::errors::ChannelsError;
use crate::events::{EnrollEvent, PostEvent};
use crate::state::*;
use crate::{math, message};
use anchor_lang::prelude::*;
use anchor_lang::solana_program::hash::hash;
use anchor_lang::solana_program::sysvar::instructions as ix_sysvar;

fn enroll_deadline(cfg: &Config, room: &Room) -> Result<i64> {
    math::enroll_deadline(room.open_ts, room.lock_ts, cfg.enroll_frac_bps)
}

/// Checks shared by `post` and `post_signed`, in the spec's order.
fn check_post(
    cfg: &Config,
    room: &Room,
    fr: &ForecasterRoom,
    t: i64,
    p_bps: u16,
    claim: &str,
) -> Result<()> {
    require!(!cfg.paused_posts, ChannelsError::Paused);
    require!(room.status == status::OPEN, ChannelsError::RoomNotOpen);
    require!(
        room.open_ts <= t && t < room.lock_ts,
        ChannelsError::OutsideWindow
    );
    require!(
        t.saturating_sub(room.last_m_ts) <= i64::from(cfg.max_stale_s),
        ChannelsError::StalePrice
    );
    if fr.posted {
        require!(
            t.saturating_sub(fr.last_post_ts) >= i64::from(cfg.min_interval_s),
            ChannelsError::TooSoon
        );
    }
    require!(p_bps <= 10_000, ChannelsError::BadProbability);
    require!(claim.len() <= CLAIM_MAX, ChannelsError::ClaimTooLong);
    Ok(())
}

/// Post effect: close the held segment (or start the first), then hold the new call.
/// Returns `(q_prev, q)`.
fn apply_post(
    cfg: &Config,
    room: &Room,
    fr: &mut ForecasterRoom,
    fc: &mut Forecaster,
    t: i64,
    p_bps: u16,
) -> Result<(u16, u16)> {
    let (c1, c2) = room.clock().view(t)?;
    let mut seg = fr.segment();
    let q_prev = if fr.posted {
        seg.close(c1, c2, t)?;
        fr.q
    } else {
        fr.posted = true;
        seg.open(c1, c2, t);
        room.last_m
    };
    seg.q = math::clamp_q(p_bps, cfg.q_min_bps, cfg.q_max_bps);
    fr.set_segment(&seg);
    fr.last_post_ts = t;
    fr.post_count = fr
        .post_count
        .checked_add(1)
        .ok_or_else(|| error!(ChannelsError::MathOverflow))?;
    fc.posts = fc
        .posts
        .checked_add(1)
        .ok_or_else(|| error!(ChannelsError::MathOverflow))?;
    Ok((q_prev, seg.q))
}

fn bump_forecasters(room: &mut Room) -> Result<()> {
    room.forecasters = room
        .forecasters
        .checked_add(1)
        .ok_or_else(|| error!(ChannelsError::MathOverflow))?;
    Ok(())
}

#[event_cpi]
#[derive(Accounts)]
pub struct Enroll<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROOM_SEED, room.world_market.as_ref()], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(
        seeds = [FORECASTER_SEED, authority.key().as_ref()],
        bump = forecaster.bump,
        constraint = forecaster.kind == kind::HOUSE @ ChannelsError::NotHouse
    )]
    pub forecaster: Account<'info, Forecaster>,
    #[account(
        init,
        payer = authority,
        space = 8 + ForecasterRoom::INIT_SPACE,
        seeds = [FORECASTER_ROOM_SEED, room.key().as_ref(), forecaster.key().as_ref()],
        bump
    )]
    pub forecaster_room: Account<'info, ForecasterRoom>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_enroll(ctx: Context<Enroll>) -> Result<()> {
    let t = now()?;
    let room = &mut ctx.accounts.room;
    require!(room.status == status::OPEN, ChannelsError::RoomNotOpen);
    require!(
        t < enroll_deadline(&ctx.accounts.config, room)?,
        ChannelsError::EnrollClosed
    );
    bump_forecasters(room)?;

    let fr = &mut ctx.accounts.forecaster_room;
    fr.room = room.key();
    fr.forecaster = ctx.accounts.forecaster.key();
    fr.joined_ts = t;
    fr.payer = ctx.accounts.authority.key();
    fr.bump = ctx.bumps.forecaster_room;

    emit_cpi!(EnrollEvent {
        room: room.key(),
        forecaster: fr.forecaster,
        ts: t,
        late: false
    });
    Ok(())
}

#[event_cpi]
#[derive(Accounts)]
pub struct Post<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(seeds = [ROOM_SEED, room.world_market.as_ref()], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(
        mut,
        seeds = [FORECASTER_SEED, authority.key().as_ref()],
        bump = forecaster.bump,
        constraint = forecaster.kind == kind::HOUSE @ ChannelsError::NotHouse
    )]
    pub forecaster: Account<'info, Forecaster>,
    #[account(
        mut,
        seeds = [FORECASTER_ROOM_SEED, room.key().as_ref(), forecaster.key().as_ref()],
        bump = forecaster_room.bump
    )]
    pub forecaster_room: Account<'info, ForecasterRoom>,
    pub authority: Signer<'info>,
}

pub fn handle_post(ctx: Context<Post>, p_bps: u16, claim: String) -> Result<()> {
    let t = now()?;
    let cfg = &ctx.accounts.config;
    let room = &ctx.accounts.room;
    let fr = &mut ctx.accounts.forecaster_room;
    let fc = &mut ctx.accounts.forecaster;
    check_post(cfg, room, fr, t, p_bps, &claim)?;
    let post_index = fr.post_count;
    let (q_prev, q) = apply_post(cfg, room, fr, fc, t, p_bps)?;

    emit_cpi!(PostEvent {
        room: room.key(),
        forecaster: fc.key(),
        authority: fc.authority,
        kind: fc.kind,
        via: 0,
        ts: t,
        post_index,
        p_raw: p_bps,
        q,
        q_prev,
        m: room.last_m,
        m_ts: room.last_m_ts,
        claim_hash: hash(claim.as_bytes()).to_bytes(),
        claim,
        nonce: 0,
    });
    Ok(())
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct SignedCall {
    pub authority: Pubkey,
    pub p_bps: u16,
    pub claim: String,
    pub nonce: u64,
    pub expiry: i64,
}

#[event_cpi]
#[derive(Accounts)]
#[instruction(call: SignedCall)]
pub struct PostSigned<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = relayer @ ChannelsError::NotRelayer)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut)]
    pub relayer: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, room.world_market.as_ref()], bump = room.bump)]
    pub room: Box<Account<'info, Room>>,
    #[account(
        init_if_needed,
        payer = relayer,
        space = 8 + Forecaster::INIT_SPACE,
        seeds = [FORECASTER_SEED, call.authority.as_ref()],
        bump
    )]
    pub forecaster: Box<Account<'info, Forecaster>>,
    #[account(
        init_if_needed,
        payer = relayer,
        space = 8 + ForecasterRoom::INIT_SPACE,
        seeds = [FORECASTER_ROOM_SEED, room.key().as_ref(), forecaster.key().as_ref()],
        bump
    )]
    pub forecaster_room: Box<Account<'info, ForecasterRoom>>,
    /// CHECK: the instructions sysvar, pinned by address.
    #[account(address = ix_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_post_signed(mut ctx: Context<PostSigned>, call: SignedCall) -> Result<()> {
    let t = now()?;
    let a = &mut ctx.accounts;
    let fc_new = a.forecaster.authority == Pubkey::default();
    require!(
        fc_new || a.forecaster.kind == kind::USER,
        ChannelsError::HouseKey
    );

    let claim_hash = hash(call.claim.as_bytes()).to_bytes();
    let expected = message::build(
        &a.config.genesis_hash,
        &crate::ID,
        &a.room.key(),
        call.p_bps,
        &claim_hash,
        call.nonce,
        call.expiry,
    );
    message::verify_previous(
        &a.instructions.to_account_info(),
        &call.authority,
        &expected,
    )?;
    let horizon = t.saturating_add(i64::from(a.config.sig_max_ttl_s));
    require!(
        t <= call.expiry && call.expiry <= horizon,
        ChannelsError::Expired
    );
    require!(
        fc_new || call.nonce > a.forecaster.last_nonce,
        ChannelsError::Replay
    );

    if fc_new {
        let fc = &mut a.forecaster;
        fc.authority = call.authority;
        fc.kind = kind::USER;
        fc.created_ts = t;
        fc.bump = ctx.bumps.forecaster;
    }
    a.forecaster.last_nonce = call.nonce;

    let fr_new = a.forecaster_room.room == Pubkey::default();
    if fr_new {
        let late = t >= enroll_deadline(&a.config, &a.room)?;
        let fr = &mut a.forecaster_room;
        fr.room = a.room.key();
        fr.forecaster = a.forecaster.key();
        fr.joined_ts = t;
        fr.late = late;
        fr.payer = a.relayer.key();
        fr.bump = ctx.bumps.forecaster_room;
    }

    check_post(
        &a.config,
        &a.room,
        &a.forecaster_room,
        t,
        call.p_bps,
        &call.claim,
    )?;
    if fr_new {
        bump_forecasters(&mut a.room)?;
    }
    let post_index = a.forecaster_room.post_count;
    let (q_prev, q) = apply_post(
        &a.config,
        &a.room,
        &mut a.forecaster_room,
        &mut a.forecaster,
        t,
        call.p_bps,
    )?;

    let room_key = a.room.key();
    let fc_key = a.forecaster.key();
    let (late, m, m_ts) = (a.forecaster_room.late, a.room.last_m, a.room.last_m_ts);
    if fr_new {
        emit_cpi!(EnrollEvent {
            room: room_key,
            forecaster: fc_key,
            ts: t,
            late
        });
    }
    emit_cpi!(PostEvent {
        room: room_key,
        forecaster: fc_key,
        authority: call.authority,
        kind: kind::USER,
        via: 1,
        ts: t,
        post_index,
        p_raw: call.p_bps,
        q,
        q_prev,
        m,
        m_ts,
        claim: call.claim,
        claim_hash,
        nonce: call.nonce,
    });
    Ok(())
}

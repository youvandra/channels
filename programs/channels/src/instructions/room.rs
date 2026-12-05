use super::now;
use crate::errors::ChannelsError;
use crate::events::{PriceEvent, ResolveEvent, RoomCreated};
use crate::math;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CreateRoomArgs {
    pub world_market: Pubkey,
    pub kind: u8,
    pub price_source: u8,
    pub open_ts: i64,
    pub close_ts: i64,
    pub mainnet_slot: u64,
    pub first_m: u16,
    pub source_ref: String,
}

#[event_cpi]
#[derive(Accounts)]
#[instruction(args: CreateRoomArgs)]
pub struct CreateRoom<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = keeper @ ChannelsError::NotKeeper)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = keeper,
        space = 8 + Room::INIT_SPACE,
        seeds = [ROOM_SEED, args.world_market.as_ref()],
        bump
    )]
    pub room: Account<'info, Room>,
    #[account(mut)]
    pub keeper: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_room(ctx: Context<CreateRoom>, args: CreateRoomArgs) -> Result<()> {
    let cfg = &ctx.accounts.config;
    let t = now()?;
    require!(!cfg.paused_rooms, ChannelsError::Paused);
    require!(
        args.kind <= 1 && args.price_source <= 1,
        ChannelsError::BadConfig
    );
    require!(
        args.source_ref.len() <= SOURCE_REF_MAX,
        ChannelsError::BadConfig
    );
    require!(
        args.open_ts >= t.saturating_sub(300),
        ChannelsError::OpenInPast
    );
    require!(
        args.close_ts.saturating_sub(args.open_ts) <= i64::from(cfg.max_window_s),
        ChannelsError::WindowTooLong
    );
    let lock_ts = math::lock_ts(
        args.open_ts,
        args.close_ts,
        cfg.lock_min_s,
        cfg.lock_frac_bps,
    )?;
    require!(
        lock_ts.saturating_sub(args.open_ts) >= 600,
        ChannelsError::WindowTooShort
    );
    require!(
        (cfg.m_min_bps..=cfg.m_max_bps).contains(&args.first_m),
        ChannelsError::PriceOutOfRange
    );

    let room = &mut ctx.accounts.room;
    room.world_market = args.world_market;
    room.kind = args.kind;
    room.price_source = args.price_source;
    room.status = status::OPEN;
    room.open_ts = args.open_ts;
    room.lock_ts = lock_ts;
    room.close_ts = args.close_ts;
    room.created_slot = args.mainnet_slot;
    room.last_m = args.first_m;
    room.last_m_ts = t;
    room.acc_ts = t;
    room.payer = ctx.accounts.keeper.key();
    room.bump = ctx.bumps.room;

    emit_cpi!(RoomCreated {
        room: room.key(),
        world_market: args.world_market,
        kind: args.kind,
        price_source: args.price_source,
        open_ts: args.open_ts,
        lock_ts,
        close_ts: args.close_ts,
        mainnet_slot: args.mainnet_slot,
        first_m: args.first_m,
        source_ref: args.source_ref,
    });
    Ok(())
}

#[event_cpi]
#[derive(Accounts)]
pub struct UpdatePrice<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = keeper @ ChannelsError::NotKeeper)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROOM_SEED, room.world_market.as_ref()], bump = room.bump)]
    pub room: Account<'info, Room>,
    pub keeper: Signer<'info>,
}

pub fn handle_update_price(
    ctx: Context<UpdatePrice>,
    m_bps: u16,
    source_hash: [u8; 32],
) -> Result<()> {
    let cfg = &ctx.accounts.config;
    let room = &mut ctx.accounts.room;
    let t = now()?;
    require!(room.status == status::OPEN, ChannelsError::RoomNotOpen);
    require!(t < room.lock_ts, ChannelsError::RoomLocked);
    require!(
        t.saturating_sub(room.last_m_ts) >= i64::from(cfg.tick_min_s),
        ChannelsError::TickTooSoon
    );
    require!(
        (cfg.m_min_bps..=cfg.m_max_bps).contains(&m_bps),
        ChannelsError::PriceOutOfRange
    );

    let prev_m = room.last_m;
    let mut clock = room.clock();
    clock.integrate(t)?;
    clock.last_m = m_bps;
    room.set_clock(&clock);
    room.last_m_ts = t;

    emit_cpi!(PriceEvent {
        room: room.key(),
        ts: t,
        m: m_bps,
        prev_m,
        source_hash
    });
    Ok(())
}

#[derive(Accounts)]
pub struct FinalizeRoom<'info> {
    #[account(mut, seeds = [ROOM_SEED, room.world_market.as_ref()], bump = room.bump)]
    pub room: Account<'info, Room>,
}

pub fn handle_finalize_room(ctx: Context<FinalizeRoom>) -> Result<()> {
    let room = &mut ctx.accounts.room;
    let t = now()?;
    require!(room.status == status::OPEN, ChannelsError::RoomNotOpen);
    require!(t >= room.lock_ts, ChannelsError::NotLocked);
    let mut clock = room.clock();
    clock.integrate(room.lock_ts)?;
    room.set_clock(&clock);
    room.status = status::CLOSED;
    Ok(())
}

#[event_cpi]
#[derive(Accounts)]
pub struct Resolve<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = resolver @ ChannelsError::NotResolver)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROOM_SEED, room.world_market.as_ref()], bump = room.bump)]
    pub room: Account<'info, Room>,
    pub resolver: Signer<'info>,
}

pub fn handle_resolve(
    ctx: Context<Resolve>,
    outcome_bps: u16,
    mainnet_slot: u64,
    snapshot_hash: [u8; 32],
) -> Result<()> {
    let room = &mut ctx.accounts.room;
    require!(room.status == status::CLOSED, ChannelsError::NotClosed);
    require!(outcome_bps <= 10_000, ChannelsError::BadProbability);
    room.status = status::RESOLVED;
    room.outcome_bps = outcome_bps;
    room.resolved_slot = mainnet_slot;
    room.snapshot_hash = snapshot_hash;
    emit_cpi!(ResolveEvent {
        room: room.key(),
        ts: now()?,
        voided: false,
        outcome_bps,
        mainnet_slot,
        snapshot_hash,
        reason: 0,
    });
    Ok(())
}

#[event_cpi]
#[derive(Accounts)]
pub struct VoidRoom<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ ChannelsError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROOM_SEED, room.world_market.as_ref()], bump = room.bump)]
    pub room: Account<'info, Room>,
    pub admin: Signer<'info>,
}

/// `reason`: 1 = no outcome 6 h after close, 2 = market cancelled.
pub fn handle_void_room(ctx: Context<VoidRoom>, reason: u8) -> Result<()> {
    let cfg = &ctx.accounts.config;
    let room = &mut ctx.accounts.room;
    let t = now()?;
    require!(
        room.status == status::OPEN || room.status == status::CLOSED,
        ChannelsError::RoomNotOpen
    );
    require!((1..=2).contains(&reason), ChannelsError::BadConfig);
    require!(
        t >= room.close_ts.saturating_add(i64::from(cfg.void_after_s)),
        ChannelsError::VoidTooEarly
    );
    room.status = status::VOID;
    emit_cpi!(ResolveEvent {
        room: room.key(),
        ts: t,
        voided: true,
        outcome_bps: 0,
        mainnet_slot: 0,
        snapshot_hash: [0u8; 32],
        reason,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct CloseRoom<'info> {
    #[account(
        mut,
        close = payer,
        seeds = [ROOM_SEED, room.world_market.as_ref()],
        bump = room.bump,
        has_one = payer
    )]
    pub room: Account<'info, Room>,
    /// CHECK: rent goes back to the account that paid for the room.
    #[account(mut)]
    pub payer: UncheckedAccount<'info>,
}

pub fn handle_close_room(ctx: Context<CloseRoom>) -> Result<()> {
    let room = &ctx.accounts.room;
    require!(
        room.status == status::RESOLVED || room.status == status::VOID,
        ChannelsError::NotResolved
    );
    require!(
        room.scored == room.forecasters,
        ChannelsError::OpenForecasters
    );
    Ok(())
}

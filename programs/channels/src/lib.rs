//! Channels: every call on a live World market, scored on chain against the price at the
//! moment it was made. Spec: docs/spec/program.md.
#![cfg_attr(not(test), deny(clippy::unwrap_used, clippy::expect_used))]
#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;

pub mod errors;
pub mod events;
pub mod instructions;
pub mod math;
pub mod message;
pub mod state;

pub use instructions::*;
pub use state::ConfigParams;

declare_id!("2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD");

#[program]
pub mod channels {
    use super::*;

    pub fn initialize(
        ctx: Context<Initialize>,
        admin: Pubkey,
        keeper: Pubkey,
        resolver: Pubkey,
        relayer: Pubkey,
        genesis_hash: [u8; 32],
    ) -> Result<()> {
        instructions::admin::handle_initialize(ctx, admin, keeper, resolver, relayer, genesis_hash)
    }

    pub fn set_config(ctx: Context<AdminOnly>, params: ConfigParams) -> Result<()> {
        instructions::admin::handle_set_config(ctx, params)
    }

    pub fn set_pause(ctx: Context<AdminOnly>, posts: bool, rooms: bool) -> Result<()> {
        instructions::admin::handle_set_pause(ctx, posts, rooms)
    }

    pub fn register_house(
        ctx: Context<RegisterHouse>,
        authority: Pubkey,
        name: String,
    ) -> Result<()> {
        instructions::admin::handle_register_house(ctx, authority, name)
    }

    pub fn create_room(ctx: Context<CreateRoom>, args: CreateRoomArgs) -> Result<()> {
        instructions::room::handle_create_room(ctx, args)
    }

    pub fn update_price(
        ctx: Context<UpdatePrice>,
        m_bps: u16,
        source_hash: [u8; 32],
    ) -> Result<()> {
        instructions::room::handle_update_price(ctx, m_bps, source_hash)
    }

    pub fn enroll(ctx: Context<Enroll>) -> Result<()> {
        instructions::post::handle_enroll(ctx)
    }

    pub fn post(ctx: Context<Post>, p_bps: u16, claim: String) -> Result<()> {
        instructions::post::handle_post(ctx, p_bps, claim)
    }

    pub fn post_signed(ctx: Context<PostSigned>, call: SignedCall) -> Result<()> {
        instructions::post::handle_post_signed(ctx, call)
    }

    pub fn finalize_room(ctx: Context<FinalizeRoom>) -> Result<()> {
        instructions::room::handle_finalize_room(ctx)
    }

    pub fn resolve(
        ctx: Context<Resolve>,
        outcome_bps: u16,
        mainnet_slot: u64,
        snapshot_hash: [u8; 32],
    ) -> Result<()> {
        instructions::room::handle_resolve(ctx, outcome_bps, mainnet_slot, snapshot_hash)
    }

    pub fn void_room(ctx: Context<VoidRoom>, reason: u8) -> Result<()> {
        instructions::room::handle_void_room(ctx, reason)
    }

    pub fn score(ctx: Context<Score>) -> Result<()> {
        instructions::score::handle_score(ctx)
    }

    pub fn close_forecaster_room(ctx: Context<CloseForecasterRoom>) -> Result<()> {
        instructions::score::handle_close_forecaster_room(ctx)
    }

    pub fn close_room(ctx: Context<CloseRoom>) -> Result<()> {
        instructions::room::handle_close_room(ctx)
    }
}

use crate::errors::ChannelsError;
use crate::program::Channels;
use crate::state::*;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(init, payer = authority, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ ChannelsError::NotUpgradeAuthority)]
    pub program: Program<'info, Channels>,
    #[account(constraint = program_data.upgrade_authority_address == Some(authority.key()) @ ChannelsError::NotUpgradeAuthority)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize(
    ctx: Context<Initialize>,
    admin: Pubkey,
    keeper: Pubkey,
    resolver: Pubkey,
    relayer: Pubkey,
    genesis_hash: [u8; 32],
) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.apply(&ConfigParams::defaults(admin, keeper, resolver, relayer));
    config.genesis_hash = genesis_hash;
    config.paused_posts = false;
    config.paused_rooms = false;
    config.bump = ctx.bumps.config;
    Ok(())
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ ChannelsError::NotAdmin)]
    pub config: Account<'info, Config>,
    pub admin: Signer<'info>,
}

pub fn handle_set_config(ctx: Context<AdminOnly>, params: ConfigParams) -> Result<()> {
    require!(params.is_sane(), ChannelsError::BadConfig);
    ctx.accounts.config.apply(&params);
    Ok(())
}

pub fn handle_set_pause(ctx: Context<AdminOnly>, posts: bool, rooms: bool) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.paused_posts = posts;
    config.paused_rooms = rooms;
    Ok(())
}

#[derive(Accounts)]
#[instruction(authority: Pubkey)]
pub struct RegisterHouse<'info> {
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ ChannelsError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = admin,
        space = 8 + Forecaster::INIT_SPACE,
        seeds = [FORECASTER_SEED, authority.as_ref()],
        bump
    )]
    pub forecaster: Account<'info, Forecaster>,
    #[account(mut)]
    pub admin: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_register_house(
    ctx: Context<RegisterHouse>,
    authority: Pubkey,
    name: String,
) -> Result<()> {
    let bytes = name.as_bytes();
    require!(bytes.len() <= NAME_LEN, ChannelsError::NameTooLong);
    let fc = &mut ctx.accounts.forecaster;
    fc.authority = authority;
    fc.kind = kind::HOUSE;
    fc.name = [0u8; NAME_LEN];
    fc.name[..bytes.len()].copy_from_slice(bytes);
    fc.created_ts = super::now()?;
    fc.bump = ctx.bumps.forecaster;
    Ok(())
}

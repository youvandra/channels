use crate::errors::ChannelsError;
use crate::events::ScoreEvent;
use crate::math;
use crate::state::*;
use anchor_lang::prelude::*;

fn inc(v: u32) -> Result<u32> {
    v.checked_add(1)
        .ok_or_else(|| error!(ChannelsError::MathOverflow))
}

#[event_cpi]
#[derive(Accounts)]
pub struct Score<'info> {
    #[account(mut, seeds = [ROOM_SEED, room.world_market.as_ref()], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(mut, seeds = [FORECASTER_SEED, forecaster.authority.as_ref()], bump = forecaster.bump)]
    pub forecaster: Account<'info, Forecaster>,
    #[account(
        mut,
        seeds = [FORECASTER_ROOM_SEED, room.key().as_ref(), forecaster.key().as_ref()],
        bump = forecaster_room.bump
    )]
    pub forecaster_room: Account<'info, ForecasterRoom>,
}

pub fn handle_score(ctx: Context<Score>) -> Result<()> {
    let room = &mut ctx.accounts.room;
    let fc = &mut ctx.accounts.forecaster;
    let fr = &mut ctx.accounts.forecaster_room;
    require!(room.status == status::RESOLVED, ChannelsError::NotResolved);
    require!(!fr.scored, ChannelsError::AlreadyScored);

    let t = room.window();
    let y = room.outcome_bps;
    let s = if fr.posted {
        let mut seg = fr.segment();
        seg.close(room.c1, room.c2, room.lock_ts)?;
        fr.set_segment(&seg);
        math::score(seg.d1, seg.d2, y, t)?
    } else {
        0
    };
    let right = s > 0;

    fc.rooms = inc(fc.rooms)?;
    if fr.posted {
        fc.rooms_posted = inc(fc.rooms_posted)?;
    }
    if right {
        fc.rooms_right = inc(fc.rooms_right)?;
    }
    fc.score_sum = fc
        .score_sum
        .checked_add(s)
        .ok_or_else(|| error!(ChannelsError::MathOverflow))?;
    fr.s = s;
    fr.scored = true;
    room.scored = inc(room.scored)?;

    emit_cpi!(ScoreEvent {
        room: room.key(),
        forecaster: fc.key(),
        s,
        posted: fr.posted,
        right,
        d1: fr.d1,
        d2: fr.d2,
        t,
        outcome_bps: y,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct CloseForecasterRoom<'info> {
    /// CHECK: the room this call belongs to (`has_one` below). It may already be closed:
    /// once every call is scored anyone can close the room, and scored calls must still
    /// return their rent.
    #[account(mut)]
    pub room: UncheckedAccount<'info>,
    #[account(
        mut,
        close = payer,
        has_one = room,
        has_one = payer,
        seeds = [FORECASTER_ROOM_SEED, room.key().as_ref(), forecaster_room.forecaster.as_ref()],
        bump = forecaster_room.bump
    )]
    pub forecaster_room: Account<'info, ForecasterRoom>,
    /// CHECK: rent goes back to the account that paid for the forecaster room.
    #[account(mut)]
    pub payer: UncheckedAccount<'info>,
}

pub fn handle_close_forecaster_room(ctx: Context<CloseForecasterRoom>) -> Result<()> {
    let fr = &ctx.accounts.forecaster_room;
    let info = ctx.accounts.room.to_account_info();
    if info.data_is_empty() {
        require!(fr.scored, ChannelsError::NotScored);
        return Ok(());
    }
    require_keys_eq!(
        *info.owner,
        crate::ID,
        ErrorCode::AccountOwnedByWrongProgram
    );
    let mut room = Room::try_deserialize(&mut &info.try_borrow_data()?[..])?;
    require!(
        fr.scored || room.status == status::VOID,
        ChannelsError::NotScored
    );
    if !fr.scored {
        room.scored = inc(room.scored)?;
        room.try_serialize(&mut &mut info.try_borrow_mut_data()?[..])?;
    }
    Ok(())
}

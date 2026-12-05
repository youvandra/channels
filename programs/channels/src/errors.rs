use anchor_lang::prelude::*;

/// Codes 6000.. in this order; sentences live in @app/core/errors (docs/spec/program.md).
#[error_code]
pub enum ChannelsError {
    #[msg("Only the program's upgrade key can set it up.")]
    NotUpgradeAuthority,
    #[msg("Only the admin key can do that.")]
    NotAdmin,
    #[msg("Only the price keeper can do that.")]
    NotKeeper,
    #[msg("Only the resolver can do that.")]
    NotResolver,
    #[msg("Only the relayer can submit signed calls.")]
    NotRelayer,
    #[msg("Only house forecasters can enroll.")]
    NotHouse,
    #[msg("Those settings are out of range.")]
    BadConfig,
    #[msg("Calls are paused for a moment. Try again soon.")]
    Paused,
    #[msg("The name is longer than 24 bytes.")]
    NameTooLong,
    #[msg("The room cannot open in the past.")]
    OpenInPast,
    #[msg("That market closes too far out.")]
    WindowTooLong,
    #[msg("That market closes too soon to score.")]
    WindowTooShort,
    #[msg("The price is out of range.")]
    PriceOutOfRange,
    #[msg("This room is not open.")]
    RoomNotOpen,
    #[msg("This room is locked for the final stretch.")]
    RoomLocked,
    #[msg("A price tick arrived too soon after the last one.")]
    TickTooSoon,
    #[msg("Enrollment for this room has closed.")]
    EnrollClosed,
    #[msg("Calls open when the room opens and stop at the lock.")]
    OutsideWindow,
    #[msg("The market price is out of date. Try again in a minute.")]
    StalePrice,
    #[msg("One call per room every 10 minutes.")]
    TooSoon,
    #[msg("Your call must be between 0% and 100%.")]
    BadProbability,
    #[msg("Keep the reason to 140 bytes.")]
    ClaimTooLong,
    #[msg("The signature does not match this call.")]
    BadSignature,
    #[msg("This signed call has expired. Sign it again.")]
    Expired,
    #[msg("This signed call was already used.")]
    Replay,
    #[msg("The room has not reached its lock yet.")]
    NotLocked,
    #[msg("The room must be closed first.")]
    NotClosed,
    #[msg("A room can be voided only 6 hours after close.")]
    VoidTooEarly,
    #[msg("The room has no outcome yet.")]
    NotResolved,
    #[msg("This call is already scored.")]
    AlreadyScored,
    #[msg("Score this call before closing it.")]
    NotScored,
    #[msg("Some calls in this room are not scored yet.")]
    OpenForecasters,
    #[msg("A number ran out of range. Nothing changed.")]
    MathOverflow,
    #[msg("House forecasters post with their own key.")]
    HouseKey,
}

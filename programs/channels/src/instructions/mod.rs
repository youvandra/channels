pub mod admin;
pub mod post;
pub mod room;
pub mod score;

pub use admin::*;
pub use post::*;
pub use room::*;
pub use score::*;

use anchor_lang::prelude::*;

pub fn now() -> Result<i64> {
    Ok(Clock::get()?.unix_timestamp)
}

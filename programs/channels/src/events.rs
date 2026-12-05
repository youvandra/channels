use anchor_lang::prelude::*;

/// Field order is the Borsh order in docs/spec/events.md.
#[event]
pub struct RoomCreated {
    pub room: Pubkey,
    pub world_market: Pubkey,
    pub kind: u8,
    pub price_source: u8,
    pub open_ts: i64,
    pub lock_ts: i64,
    pub close_ts: i64,
    pub mainnet_slot: u64,
    pub first_m: u16,
    pub source_ref: String,
}

#[event]
pub struct PriceEvent {
    pub room: Pubkey,
    pub ts: i64,
    pub m: u16,
    pub prev_m: u16,
    pub source_hash: [u8; 32],
}

#[event]
pub struct PostEvent {
    pub room: Pubkey,
    pub forecaster: Pubkey,
    pub authority: Pubkey,
    pub kind: u8,
    pub via: u8,
    pub ts: i64,
    pub post_index: u32,
    pub p_raw: u16,
    pub q: u16,
    pub q_prev: u16,
    pub m: u16,
    pub m_ts: i64,
    pub claim: String,
    pub claim_hash: [u8; 32],
    pub nonce: u64,
}

#[event]
pub struct EnrollEvent {
    pub room: Pubkey,
    pub forecaster: Pubkey,
    pub ts: i64,
    pub late: bool,
}

#[event]
pub struct ResolveEvent {
    pub room: Pubkey,
    pub ts: i64,
    pub voided: bool,
    pub outcome_bps: u16,
    pub mainnet_slot: u64,
    pub snapshot_hash: [u8; 32],
    pub reason: u8,
}

#[event]
pub struct ScoreEvent {
    pub room: Pubkey,
    pub forecaster: Pubkey,
    pub s: i64,
    pub posted: bool,
    pub right: bool,
    pub d1: i64,
    pub d2: i64,
    pub t: i64,
    pub outcome_bps: u16,
}

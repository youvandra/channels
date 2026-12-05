use anchor_lang::prelude::*;

pub const CONFIG_SEED: &[u8] = b"config";
pub const ROOM_SEED: &[u8] = b"room";
pub const FORECASTER_SEED: &[u8] = b"fc";
pub const FORECASTER_ROOM_SEED: &[u8] = b"fr";

pub const NAME_LEN: usize = 24;
pub const CLAIM_MAX: usize = 140;
pub const SOURCE_REF_MAX: usize = 64;

pub mod status {
    pub const OPEN: u8 = 0;
    pub const CLOSED: u8 = 1;
    pub const RESOLVED: u8 = 2;
    pub const VOID: u8 = 3;
}

pub mod kind {
    pub const HOUSE: u8 = 0;
    pub const USER: u8 = 1;
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub keeper: Pubkey,
    pub resolver: Pubkey,
    pub relayer: Pubkey,
    pub genesis_hash: [u8; 32],
    pub paused_posts: bool,
    pub paused_rooms: bool,
    pub min_interval_s: u32,
    pub max_stale_s: u32,
    pub tick_min_s: u32,
    pub q_min_bps: u16,
    pub q_max_bps: u16,
    pub m_min_bps: u16,
    pub m_max_bps: u16,
    pub lock_min_s: u32,
    pub lock_frac_bps: u16,
    pub enroll_frac_bps: u16,
    pub void_after_s: u32,
    pub max_window_s: u32,
    pub sig_max_ttl_s: u32,
    pub bump: u8,
}

/// Every number `set_config` may change. Keys included; `genesis_hash` stays fixed.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct ConfigParams {
    pub admin: Pubkey,
    pub keeper: Pubkey,
    pub resolver: Pubkey,
    pub relayer: Pubkey,
    pub min_interval_s: u32,
    pub max_stale_s: u32,
    pub tick_min_s: u32,
    pub q_min_bps: u16,
    pub q_max_bps: u16,
    pub m_min_bps: u16,
    pub m_max_bps: u16,
    pub lock_min_s: u32,
    pub lock_frac_bps: u16,
    pub enroll_frac_bps: u16,
    pub void_after_s: u32,
    pub max_window_s: u32,
    pub sig_max_ttl_s: u32,
}

impl ConfigParams {
    pub fn defaults(admin: Pubkey, keeper: Pubkey, resolver: Pubkey, relayer: Pubkey) -> Self {
        Self {
            admin,
            keeper,
            resolver,
            relayer,
            min_interval_s: 600,
            max_stale_s: 60,
            tick_min_s: 5,
            q_min_bps: 200,
            q_max_bps: 9800,
            m_min_bps: 1,
            m_max_bps: 9999,
            lock_min_s: 900,
            lock_frac_bps: 1000,
            enroll_frac_bps: 1000,
            void_after_s: 21_600,
            max_window_s: 604_800,
            sig_max_ttl_s: 600,
        }
    }

    /// Ranges that keep every product inside `u64`/`i64` and every rule meaningful.
    pub fn is_sane(&self) -> bool {
        self.q_min_bps < self.q_max_bps
            && self.q_max_bps <= 10_000
            && self.m_min_bps <= self.m_max_bps
            && self.m_max_bps <= 10_000
            && self.lock_frac_bps <= 5_000
            && self.enroll_frac_bps <= 10_000
            && self.max_stale_s >= 1
            && (600..=30 * 86_400).contains(&self.max_window_s)
            && (1..=86_400).contains(&self.sig_max_ttl_s)
    }
}

impl Config {
    pub fn apply(&mut self, p: &ConfigParams) {
        self.admin = p.admin;
        self.keeper = p.keeper;
        self.resolver = p.resolver;
        self.relayer = p.relayer;
        self.min_interval_s = p.min_interval_s;
        self.max_stale_s = p.max_stale_s;
        self.tick_min_s = p.tick_min_s;
        self.q_min_bps = p.q_min_bps;
        self.q_max_bps = p.q_max_bps;
        self.m_min_bps = p.m_min_bps;
        self.m_max_bps = p.m_max_bps;
        self.lock_min_s = p.lock_min_s;
        self.lock_frac_bps = p.lock_frac_bps;
        self.enroll_frac_bps = p.enroll_frac_bps;
        self.void_after_s = p.void_after_s;
        self.max_window_s = p.max_window_s;
        self.sig_max_ttl_s = p.sig_max_ttl_s;
    }
}

#[account]
#[derive(InitSpace)]
pub struct Room {
    pub world_market: Pubkey,
    pub kind: u8,
    pub price_source: u8,
    pub status: u8,
    pub open_ts: i64,
    pub lock_ts: i64,
    pub close_ts: i64,
    pub created_slot: u64,
    pub last_m: u16,
    pub last_m_ts: i64,
    pub acc_ts: i64,
    pub c1: u64,
    pub c2: u64,
    pub outcome_bps: u16,
    pub resolved_slot: u64,
    pub snapshot_hash: [u8; 32],
    pub forecasters: u32,
    pub scored: u32,
    pub payer: Pubkey,
    pub bump: u8,
}

impl Room {
    pub fn clock(&self) -> crate::math::RoomClock {
        crate::math::RoomClock {
            open_ts: self.open_ts,
            lock_ts: self.lock_ts,
            last_m: self.last_m,
            acc_ts: self.acc_ts,
            c1: self.c1,
            c2: self.c2,
        }
    }

    pub fn set_clock(&mut self, c: &crate::math::RoomClock) {
        self.acc_ts = c.acc_ts;
        self.c1 = c.c1;
        self.c2 = c.c2;
        self.last_m = c.last_m;
    }

    pub fn window(&self) -> i64 {
        self.lock_ts.saturating_sub(self.open_ts)
    }
}

#[account]
#[derive(InitSpace)]
pub struct Forecaster {
    pub authority: Pubkey,
    pub kind: u8,
    pub name: [u8; NAME_LEN],
    pub last_nonce: u64,
    pub rooms: u32,
    pub rooms_posted: u32,
    pub rooms_right: u32,
    pub posts: u32,
    pub score_sum: i64,
    pub created_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct ForecasterRoom {
    pub room: Pubkey,
    pub forecaster: Pubkey,
    pub joined_ts: i64,
    pub late: bool,
    pub posted: bool,
    pub q: u16,
    pub last_post_ts: i64,
    pub seg_ts: i64,
    pub seg_c1: u64,
    pub seg_c2: u64,
    pub d1: i64,
    pub d2: i64,
    pub post_count: u32,
    pub s: i64,
    pub scored: bool,
    pub payer: Pubkey,
    pub bump: u8,
}

impl ForecasterRoom {
    pub fn segment(&self) -> crate::math::Segment {
        crate::math::Segment {
            q: self.q,
            seg_ts: self.seg_ts,
            seg_c1: self.seg_c1,
            seg_c2: self.seg_c2,
            d1: self.d1,
            d2: self.d2,
        }
    }

    pub fn set_segment(&mut self, s: &crate::math::Segment) {
        self.q = s.q;
        self.seg_ts = s.seg_ts;
        self.seg_c1 = s.seg_c1;
        self.seg_c2 = s.seg_c2;
        self.d1 = s.d1;
        self.d2 = s.d2;
    }
}

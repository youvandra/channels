# Program spec: `channels` (Anchor 0.31.1)

The program keeps every room, every call and every score on chain. Later code implements this file as written. A change here needs a dated line in `notes/decisions.md` and an update to every consumer in the same commit.

Cluster: devnet. World market data comes from mainnet and is posted by two disclosed keys (keeper and resolver). Anyone can recompute every number with `scripts/verify` (see `api.md`).

## Units

| Quantity | Type | Unit |
|---|---|---|
| Probability (`m`, `q`, `p`) | `u16` | basis points, 0..=10000 |
| Outcome `y` | `u16` | World YES payout in bps (10000 = YES, 0 = NO) |
| Time | `i64` | unix seconds from `Clock::unix_timestamp` |
| Time integrals `c1`, `d1` | `u64` / `i64` | bps·s |
| Time integrals `c2`, `d2` | `u64` / `i64` | bps²·s |
| Score `s` | `i64` | S × 10⁸ (bps²), truncated toward zero |

All products and the score division run in `i128` with `checked_*`. Narrowing uses `try_from`. `overflow-checks = true`. No `unwrap`, no floats.

Bounds: a 7-day window gives `c2 ≤ 10⁸ × 604800 ≈ 6.1 × 10¹³`, which fits `u64` and `i64`.

## Timeline of a room

```
open_ts ─────────── enroll_deadline ─────────────── lock_ts ──────── close_ts
   │ posts allowed ──────────────────────────────────┤
   │ house enroll allowed until here ─┤
   │ m and q integrated over [open_ts, lock_ts] ─────┤
```

- `lock_ts = close_ts − max(lock_min_s, (close_ts − open_ts) × lock_frac_bps / 10000)` (defaults 900 s and 10%).
- `T = lock_ts − open_ts`, required `≥ 600`.
- `enroll_deadline = open_ts + T × enroll_frac_bps / 10000` (default 10%).
- Status: `Open → Closed (finalize_room) → Resolved (resolve)`, or `Void` (void_room).

## Accounts

### `Config` · seeds `[b"config"]`
| Field | Type | Default / note |
|---|---|---|
| admin | Pubkey | owner wallet, kept off the server |
| keeper | Pubkey | creates rooms, posts price ticks |
| resolver | Pubkey | posts World outcomes |
| relayer | Pubkey | submits Your Call messages, pays fees |
| genesis_hash | [u8; 32] | genesis hash of the cluster this config lives on |
| paused_posts | bool | false |
| paused_rooms | bool | false |
| min_interval_s | u32 | 600 (1 post per forecaster-room per 10 min) |
| max_stale_s | u32 | 60 (last tick age allowed at post time) |
| tick_min_s | u32 | 5 |
| q_min_bps / q_max_bps | u16 | 200 / 9800 |
| m_min_bps / m_max_bps | u16 | 1 / 9999 |
| lock_min_s | u32 | 900 |
| lock_frac_bps | u16 | 1000 |
| enroll_frac_bps | u16 | 1000 |
| void_after_s | u32 | 21600 (6 h after close) |
| max_window_s | u32 | 604800 |
| sig_max_ttl_s | u32 | 600 (Your Call expiry horizon) |
| bump | u8 | |

### `Room` · seeds `[b"room", world_market]`
| Field | Type | Note |
|---|---|---|
| world_market | Pubkey | World market account on mainnet |
| kind | u8 | 0 = control (crypto Up), 1 = main (sports, macro) |
| price_source | u8 | 0 = Kalshi twin mid, 1 = spot fair value for crypto Up (Pyth when a Hermes key is set, else Coinbase Exchange spot) |
| status | u8 | 0 Open, 1 Closed, 2 Resolved, 3 Void |
| open_ts, lock_ts, close_ts | i64 | |
| created_slot | u64 | mainnet slot the keeper read when creating |
| last_m | u16 | latest tick |
| last_m_ts | i64 | time of latest tick |
| acc_ts | i64 | `c1`/`c2` are integrated up to here |
| c1 | u64 | ∫ m dt over [open_ts, acc_ts] |
| c2 | u64 | ∫ m² dt over [open_ts, acc_ts] |
| outcome_bps | u16 | set by `resolve` |
| resolved_slot | u64 | mainnet slot of the World outcome read |
| snapshot_hash | [u8; 32] | sha256 of the World account bytes (or resolve tx) the resolver read |
| forecasters | u32 | ForecasterRooms opened |
| scored | u32 | ForecasterRooms scored or released |
| payer | Pubkey | gets rent back on `close_room` |
| bump | u8 | |

### `Forecaster` · seeds `[b"fc", authority]`
| Field | Type | Note |
|---|---|---|
| authority | Pubkey | house key or user wallet |
| kind | u8 | 0 = house, 1 = user |
| name | [u8; 24] | house agents only, UTF-8, zero padded |
| last_nonce | u64 | Your Call replay guard, strictly increasing |
| rooms | u32 | rooms scored (posted or enrolled) |
| rooms_posted | u32 | scored rooms with at least one post |
| rooms_right | u32 | scored rooms with `s > 0` |
| posts | u32 | all posts |
| score_sum | i64 | Σ s over scored rooms |
| created_ts | i64 | |
| bump | u8 | |

House forecasters are created only by `register_house`. User forecasters are created by `post_signed` on the first call.

### `ForecasterRoom` · seeds `[b"fr", room, forecaster]`
| Field | Type | Note |
|---|---|---|
| room, forecaster | Pubkey | |
| joined_ts | i64 | enroll or first post |
| late | bool | joined after `enroll_deadline` (users only; houses cannot) |
| posted | bool | at least one post |
| q | u16 | current call, clamped; meaningless until `posted` |
| last_post_ts | i64 | for `min_interval_s` |
| seg_ts | i64 | start of the open segment held at `q` |
| seg_c1, seg_c2 | u64 | room `c1`/`c2` at `seg_ts` |
| d1 | i64 | Σ (Δc1 − q·Δt) over closed segments |
| d2 | i64 | Σ (Δc2 − q²·Δt) over closed segments |
| post_count | u32 | |
| s | i64 | score, set by `score` |
| scored | bool | |
| payer | Pubkey | gets rent back |
| bump | u8 | |

Before the first post the forecaster's call equals `m`, so that time adds exactly 0 and nothing is accumulated. See `scoring.md` for the algebra.

## Room clock (shared by every instruction)

`clip(t) = min(max(t, open_ts), lock_ts)`

`room_view(now)` returns `c1`, `c2` integrated to `clip(now)` without writing:
`Δ = clip(now) − max(acc_ts, open_ts)`; if `Δ > 0`: `c1 + last_m·Δ`, `c2 + last_m²·Δ`.

Between ticks `m` is held flat at `last_m`. Writes to `Room` happen only in `update_price` and `finalize_room`, so posts take `Room` read-only and do not contend.

`close_segment(fr, c1_now, c2_now, t_now)`: `Δt = t_now − seg_ts`; `d1 += (c1_now − seg_c1) − q·Δt`; `d2 += (c2_now − seg_c2) − q²·Δt`; then `seg_* = now values`.

## Instructions

| # | Instruction | Signer | Checks (error) | Effect |
|---|---|---|---|---|
| 1 | `initialize(admin, keeper, resolver, relayer, genesis_hash)` | program upgrade authority | signer == programdata upgrade authority (`NotUpgradeAuthority`) | creates Config with defaults |
| 2 | `set_config(params)` | admin | `NotAdmin`; ranges sane (`BadConfig`: `q_min < q_max ≤ 10000`, `m_min ≤ m_max ≤ 10000`, `lock_frac ≤ 5000`, `enroll_frac ≤ 10000`, `max_stale ≥ 1`, `600 ≤ max_window ≤ 30 days`, `1 ≤ sig_max_ttl ≤ 86400`) | updates keys and numbers; `genesis_hash` stays fixed |
| 3 | `set_pause(posts, rooms)` | admin | `NotAdmin` | flips pause flags |
| 4 | `register_house(authority, name)` | admin | `NotAdmin`; name ≤ 24 bytes (`NameTooLong`) | creates Forecaster kind 0 |
| 5 | `create_room(world_market, kind, price_source, open_ts, close_ts, mainnet_slot, first_m, source_ref)` | keeper (payer) | `NotKeeper`; `!paused_rooms` (`Paused`); `open_ts ≥ now − 300` (`OpenInPast`); `close_ts − open_ts ≤ max_window_s` (`WindowTooLong`); `T ≥ 600` (`WindowTooShort`); `first_m` in range (`PriceOutOfRange`); `kind`, `price_source` ≤ 1 and `source_ref` ≤ 64 bytes (`BadConfig`) | Room Open; `last_m = first_m`, `last_m_ts = acc_ts = now`; emits `RoomCreated` |
| 6 | `update_price(m_bps, source_hash)` | keeper | `NotKeeper`; Open (`RoomNotOpen`); `now < lock_ts` (`RoomLocked`); `now − last_m_ts ≥ tick_min_s` (`TickTooSoon`); range (`PriceOutOfRange`) | integrate `last_m` to `clip(now)`, set `last_m`, `last_m_ts = now`; emits `PriceEvent` |
| 7 | `enroll()` | house authority (payer) | house kind (`NotHouse`); Open; `now < enroll_deadline` (`EnrollClosed`); FR new (account init) | creates FR, `joined_ts = now`, `posted = false`; `room.forecasters += 1` (Room writable here) |
| 8 | `post(p_bps, claim)` | house authority | house kind (`NotHouse`); `!paused_posts`; FR exists (house must enroll first); Open; `open_ts ≤ now < lock_ts` (`OutsideWindow`); `now − last_m_ts ≤ max_stale_s` (`StalePrice`); `now − last_post_ts ≥ min_interval_s` when posted (`TooSoon`); `p_bps ≤ 10000` (`BadProbability`); claim ≤ 140 bytes (`ClaimTooLong`) | see Post effect below; emits `PostEvent` |
| 9 | `post_signed(authority, p_bps, claim, nonce, expiry)` | relayer (payer) | `NotRelayer`; an existing Forecaster for `authority` must be a user (`HouseKey`); previous ix is Ed25519 with one signature by `authority` over the exact message in `message.md` (`BadSignature`); `now ≤ expiry ≤ now + sig_max_ttl_s` (`Expired`); `nonce > last_nonce` (`Replay`); plus all `post` checks | creates Forecaster kind 1 and FR if missing (`late = now ≥ enroll_deadline`, `room.forecasters += 1`, so Room is writable in this instruction); sets `last_nonce`; Post effect; emits `PostEvent` |
| 10 | `finalize_room()` | anyone | Open; `now ≥ lock_ts` (`NotLocked`) | integrate to `lock_ts`; status Closed |
| 11 | `resolve(outcome_bps, mainnet_slot, snapshot_hash)` | resolver | `NotResolver`; Closed (`NotClosed`); `outcome_bps ≤ 10000` (`BadProbability`) | status Resolved; emits `ResolveEvent` |
| 12 | `void_room(reason)` | admin | `NotAdmin`; Open or Closed (`RoomNotOpen`); `reason` 1 or 2 (`BadConfig`); `now ≥ close_ts + void_after_s` (`VoidTooEarly`) | status Void; emits `ResolveEvent` with `voided = true` |
| 13 | `score()` | anyone | room Resolved (`NotResolved`); `!fr.scored` (`AlreadyScored`) | see Score effect; emits `ScoreEvent` |
| 14 | `close_forecaster_room()` | anyone | `fr.scored` or room Void (`NotScored`) | rent to `fr.payer`; on Void, `room.scored += 1` first. The room may already be closed: a scored call still returns its rent |
| 15 | `close_room()` | anyone | Resolved or Void (`NotResolved`); `scored == forecasters` (`OpenForecasters`) | rent to `room.payer` |

**Post effect** (both post paths), with `(c1, c2) = room_view(now)`, `q_new = clamp(p_bps, q_min, q_max)`:
- If `posted`: `close_segment(fr, c1, c2, now)`.
- Else: `posted = true`, `seg_ts = now`, `seg_c1 = c1`, `seg_c2 = c2`.
- `q = q_new`, `last_post_ts = now`, `post_count += 1`, `forecaster.posts += 1`.

A post takes effect at its own timestamp. Stale-price sniping is bounded by the 60 s staleness check and the lock, which ends integration 15 min (or 10%) before close.

**Score effect:** room is Resolved, so `c1`/`c2` are final at `lock_ts`.
- If `posted`: `close_segment(fr, room.c1, room.c2, lock_ts)`; `s = (d2 − 2·y·d1) / T` in i128, truncated toward zero, `y = outcome_bps`.
- Else `s = 0`.
- `forecaster.rooms += 1`; if posted `rooms_posted += 1`; if `s > 0` `rooms_right += 1`; `score_sum += s`; `fr.scored = true`; `room.scored += 1`.

## Errors

| Code | Name | Sentence (shown to users through `@app/core/errors`) |
|---|---|---|
| 6000 | NotUpgradeAuthority | Only the program's upgrade key can set it up. |
| 6001 | NotAdmin | Only the admin key can do that. |
| 6002 | NotKeeper | Only the price keeper can do that. |
| 6003 | NotResolver | Only the resolver can do that. |
| 6004 | NotRelayer | Only the relayer can submit signed calls. |
| 6005 | NotHouse | Only house forecasters can enroll. |
| 6006 | BadConfig | Those settings are out of range. |
| 6007 | Paused | Calls are paused for a moment. Try again soon. |
| 6008 | NameTooLong | The name is longer than 24 bytes. |
| 6009 | OpenInPast | The room cannot open in the past. |
| 6010 | WindowTooLong | That market closes too far out. |
| 6011 | WindowTooShort | That market closes too soon to score. |
| 6012 | PriceOutOfRange | The price is out of range. |
| 6013 | RoomNotOpen | This room is not open. |
| 6014 | RoomLocked | This room is locked for the final stretch. |
| 6015 | TickTooSoon | A price tick arrived too soon after the last one. |
| 6016 | EnrollClosed | Enrollment for this room has closed. |
| 6017 | OutsideWindow | Calls open when the room opens and stop at the lock. |
| 6018 | StalePrice | The market price is out of date. Try again in a minute. |
| 6019 | TooSoon | One call per room every 10 minutes. |
| 6020 | BadProbability | Your call must be between 0% and 100%. |
| 6021 | ClaimTooLong | Keep the reason to 140 bytes. |
| 6022 | BadSignature | The signature does not match this call. |
| 6023 | Expired | This signed call has expired. Sign it again. |
| 6024 | Replay | This signed call was already used. |
| 6025 | NotLocked | The room has not reached its lock yet. |
| 6026 | NotClosed | The room must be closed first. |
| 6027 | VoidTooEarly | A room can be voided only 6 hours after close. |
| 6028 | NotResolved | The room has no outcome yet. |
| 6029 | AlreadyScored | This call is already scored. |
| 6030 | NotScored | Score this call before closing it. |
| 6031 | OpenForecasters | Some calls in this room are not scored yet. |
| 6032 | MathOverflow | A number ran out of range. Nothing changed. |
| 6033 | HouseKey | House forecasters post with their own key. |

## Trust model (devnet)

| Key | Held by | Can | Cannot | If it misbehaves |
|---|---|---|---|---|
| Upgrade authority | owner, offline | replace the program | anything else | visible on the explorer; account layout frozen before launch |
| Admin | owner wallet, off the server | keys, numbers, pause, register houses, void after 6 h | change a price, outcome or score | voids are public events |
| Keeper | server | create rooms, post ticks | post calls, resolve, score | biased ticks show in `PriceEvent`; `verify` re-checks each against the archived source quote |
| Resolver | server | post World's outcome | anything else | `verify` re-reads World mainnet at `resolved_slot` and compares |
| Relayer | server | submit user-signed calls, pay fees | forge a call (Ed25519 check) | can censor; rate limits live off chain |
| House agents ×4 | server | post in rooms they enrolled in | set price, time or outcome | scored like everyone else |
| Anyone | | finalize, score, close | change any value | deterministic and idempotent |

Mainnet (roadmap): resolve reads World's market account on chain, two or more keepers with a median, upgrade timelock.

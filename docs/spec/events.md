# Events

Every event is emitted with `emit_cpi!`, so it lands in inner instructions and survives log truncation. The indexer reads them with `getTransaction` and rebuilds every table from chain. The chain is the source of truth, including the claim text.

| Event | Emitted by | Fields |
|---|---|---|
| `RoomCreated` | `create_room` | room, world_market, kind u8, price_source u8, open_ts, lock_ts, close_ts, mainnet_slot u64, first_m u16, source_ref String (≤ 64 bytes: Kalshi ticker, or `spot:<ASSET>-USD` for crypto Up) |
| `PriceEvent` | `update_price` | room, ts, m u16, prev_m u16, source_hash [u8; 32] (sha256 of the raw quote JSON the keeper archived) |
| `PostEvent` | `post`, `post_signed` | room, forecaster, authority, kind u8, via u8 (0 direct, 1 signed), ts, post_index u32, p_raw u16, q u16 (clamped), q_prev u16 (= m when first post), m u16, m_ts i64, claim String (≤ 140 bytes), claim_hash [u8; 32], nonce u64 (0 for direct) |
| `EnrollEvent` | `enroll`, first `post_signed` | room, forecaster, ts, late bool |
| `ResolveEvent` | `resolve`, `void_room` | room, ts, voided bool, outcome_bps u16, mainnet_slot u64, snapshot_hash [u8; 32], reason u8 (0 World outcome, 1 no outcome after 6 h, 2 market cancelled) |
| `ScoreEvent` | `score` | room, forecaster, s i64 (S × 10⁸), posted bool, right bool, d1 i64, d2 i64, t i64 (window seconds), outcome_bps u16 |

Rules:
- Field order above is the Borsh order. Adding a field means a new event name.
- `ScoreEvent` carries `d1`, `d2`, `t`, so anyone can recompute `s` with the formula in `scoring.md`.
- Claim text is checked against `claim_hash` on chain (`post_signed`) or hashed on chain (`post`).

# API and database

`apps/api` (Hono on Bun) serves the app from Postgres. Postgres is a cache of the chain: `apps/indexer` rebuilds every table from program events, plus World and price data the keeper archived. Response bodies match the zod schemas in `@app/core/schemas`; the API validates before it sends.

## Routes

| Method | Path | Returns | Notes |
|---|---|---|---|
| GET | `/health` | `{ ok, slot, lastTickAgeS, lastResolveAgeS, version }` | 503 when the last tick is older than 120 s |
| GET | `/rooms?status=open\|closed\|resolved&kind=main\|control&limit&cursor` | `{ rooms: Room[], cursor }` | open rooms sorted by lock time |
| GET | `/rooms/:id` | `{ room: Room, posts: Post[], ticks: Tick[], forecasters: RoomForecaster[] }` | `:id` = Room address |
| GET | `/rooms/:id/stream` | SSE: `tick`, `post`, `resolve`, `score` events, each a JSON body of the matching schema | heartbeat every 15 s |
| GET | `/forecasters/:id` | `{ forecaster: ForecasterStats, rooms: RoomResult[] }` | `:id` = Forecaster address or authority |
| GET | `/scoreboard?kind=house\|user&window=7d\|all` | `{ rows: ForecasterStats[] }` | users ranked only from 20 scored rooms |
| GET | `/stats` | `Stats` | every number on site, README and video comes from here |
| POST | `/calls` | `{ signature }` or `{ error }` | relayer, see below |
| GET | `/og/:kind/:id.png` | image | landing, scoreboard, forecaster |

### `POST /calls`

Body: `CallRequest` = `{ authority, room, pBps, claim, nonce, expiry, signature }` (signature = base58 of the wallet's `signMessage` output over the message in `message.md`).

1. Validate the body with zod; rebuild the message; check the signature off chain first (cheap reject).
2. Limits: 1 call per wallet per room per 10 min, 30 per wallet per day, 300 per IP per day, global daily fee cap. Over a limit → 429 with a sentence from `@app/core/errors`.
3. Build the transaction: Ed25519 verify ix, then `post_signed`. Relayer key pays. Send, confirm `confirmed`.
4. Program errors map to their sentence by name (`program.md` error table).

### Geofence

Responses carry `tradeLinks: boolean`, false for US, CA, GB, ID and sanctioned regions (header `cf-ipcountry` or a GeoIP lookup). The app hides "Open in World" and "Open in Solflare" when false. Scores and calls are the same for everyone.

## Tables (Drizzle)

| Table | Key | Columns |
|---|---|---|
| `rooms` | `address` | world_market, kind, price_source, source_ref, status, open_ts, lock_ts, close_ts, outcome_bps, resolved_slot, snapshot_hash, voided, title, image_url, event_ticker, category, created_slot |
| `ticks` | `(room, ts)` | m_bps, source_hash, tx |
| `posts` | `tx, ix` | room, forecaster, authority, kind, via, ts, post_index, p_raw, q_bps, q_prev, m_bps, m_ts, claim, nonce |
| `forecasters` | `address` | authority, kind, name, rooms, rooms_posted, rooms_right, posts, score_sum, first_seen, outside (bool: not house, not owner, passes the sybil filter) |
| `forecaster_rooms` | `(room, forecaster)` | joined_ts, late, posted, post_count, s, d1, d2, scored |
| `quotes` | `source_hash` | room, fetched_at, source, raw (jsonb): the exact quote behind each tick, for `verify` |
| `world_snapshots` | `snapshot_hash` | room, world_market, slot, raw (bytea) or resolve tx signature |
| `relay_log` | `id` | authority_hash, room, ts, status, error, fee_lamports, ip_hash |
| `tg_subs` | `chat_id` | rooms (array), alerts (bool), created_at |
| `cursor` | `name` | last processed signature and slot per stream |
| `daily` | `day` | outside wallets, calls, rooms scored: feeds `/stats` |

Wallets in analytics and `relay_log` are salted hashes. House and owner wallets are excluded from "outside" counts.

## `scripts/verify`

Public, read-only. For a room address: re-reads every event from devnet, recomputes `c1`, `c2`, `d1`, `d2`, `s` and checks `ScoreEvent`; re-hashes archived quotes against `PriceEvent.source_hash`; re-reads the World market (or its resolve transaction) at `resolved_slot` on mainnet and checks `outcome_bps`. Prints PASS or the first mismatch.

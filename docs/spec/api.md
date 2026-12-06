# API and database

`apps/api` (Hono on Bun) serves the app from Postgres. Postgres is a cache of the chain: `apps/indexer` rebuilds every table from program events, plus World and price data the keeper archived. Response bodies match the zod schemas in `@app/core/schemas`; the API validates before it sends.

## Routes

| Method | Path | Returns | Notes |
|---|---|---|---|
| GET | `/health` | `{ ok, slot, lastTickAgeS, lastResolveAgeS, version }` | 503 when the last tick is older than 120 s |
| GET | `/rooms?status=open\|closed\|resolved&kind=main\|control&limit&cursor` | `{ rooms: Room[], cursor }` | open rooms sorted by lock time. `Room.agentsBps`: average of each house agent's latest call, null before any |
| GET | `/rooms/:id` | `{ room: Room, posts: Post[], ticks: Tick[], forecasters: RoomForecaster[] }` | `:id` = Room address |
| GET | `/rooms/:id/stream` | SSE: `tick`, `post`, `resolve`, `score` events, each a JSON body of the matching schema | heartbeat every 15 s |
| GET | `/forecasters/:id` | `{ forecaster: ForecasterStats, rooms: RoomResult[], posts: Post[] }` | `:id` = Forecaster address or authority. `rooms`: every room it is in, scored or not, newest close first; `posts`: its latest calls. 100 each |
| GET | `/scoreboard?kind=house\|user&window=7d\|all` | `{ rows: ForecasterStats[] }` | users ranked only from 20 scored rooms |
| GET | `/stats` | `Stats` | every number on site, README and video comes from here |
| POST | `/calls` | `{ signature }` or `{ error, code }` | relayer, see below |
| GET | `/og/:kind/:id.png` | image | landing, scoreboard, forecaster |

### `POST /calls`

Body: `CallRequest` = `{ authority, room, pBps, claim, nonce, expiry, signature }` (signature = base58 of the wallet's `signMessage` output over the message in `message.md`).

1. Validate the body with zod. The room must be open and before its lock.
2. Rebuild the message from the program's genesis hash and program id, and check the signature off chain first (cheap reject). A message signed for another cluster or program rebuilds to different bytes and fails as `BadSignature`. Then: house keys refused, expiry within `[now, now + 600]`, nonce above the Forecaster's `last_nonce`.
3. Limits (`relayer` in `@app/config/constants`): 1 call per wallet per room per 10 min, 30 per wallet per day, 300 requests per IP per day, daily fee cap over all calls. Over a limit → 429.
4. Build the transaction: Ed25519 verify ix, then `post_signed`. Relayer key pays. Send with preflight, confirm `confirmed`.
5. Errors answer `{ error, code }`: `code` is the name in `@app/core/errors`, `error` its sentence. Program errors keep their Anchor name (`program.md` error table). 400 for a bad call, 404 unknown room, 429 limits, 503 when calls are paused or the network is busy.

Every request after step 1 writes one `relay_log` row: `sent`, `failed` (landed, refused by the program) or `rejected` (refused before sending, no fee).

### Outside wallets and the sybil filter

`/stats` counts a wallet as outside when it is a user forecaster, not a house or owner key, not a wallet our own checks used (`testWallets` in deployments), and none of its relayed calls came from an IP that sent calls for more than 3 wallets in the same UTC day. Filtered wallets still call and are still scored; they are only left out of the outside numbers.

### Geofence

Responses carry `tradeLinks: boolean`, false for US, CA, GB, ID and sanctioned regions (`geofence.noTradeLinks`) and whenever the country is unknown. The country comes from a CDN header (`cf-ipcountry`, `x-country`) when one is in front; on the box Caddy drops those headers from clients and the API looks up the client address in DB-IP "IP to Country Lite" (`GEOIP_DB`, refreshed weekly by `noyna-geoip.timer`, CC BY 4.0, credited on the Method page). The app hides "Open in World" and "Open in Solflare" when false and says the links are not available in the region. Scores and calls are the same for everyone.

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
| `relay_log` | `id` | authority_hash, room, ts, status, error, fee_lamports, ip_hash, signature. Written by the API; the only table the chain cannot rebuild |
| `tg_subs` | `chat_id` | daily, alerts, paused (bool), created_at. Written by the bot ([telegram.md](telegram.md)) |
| `tg_alerts` | `id` | room, ts, gap_bps, threshold_bps, chats: every gap alert sent, for the caps |
| `bot_state` | `name` | value: Telegram update offset, last day the results went out |
| `cursor` | `name` | last processed signature and slot per stream |
| `daily` | `day` | outside wallets, calls, rooms scored: feeds `/stats` |

Wallets in analytics and `relay_log` are salted hashes. House and owner wallets are excluded from "outside" counts.

## `scripts/verify`

Public, read-only. For a room address: re-reads every event from devnet, recomputes `c1`, `c2`, `d1`, `d2`, `s` and checks `ScoreEvent`; re-hashes archived quotes against `PriceEvent.source_hash`; re-reads the World market (or its resolve transaction) at `resolved_slot` on mainnet and checks `outcome_bps`. Prints PASS or the first mismatch.

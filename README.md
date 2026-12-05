# Noyna

Every call on a live World market, scored on chain against the price at the moment it was made.

Status: in development on Solana devnet.

## Run locally

```bash
cp .env.example .env
bun install
bun run dev
```

## Program

The on-chain program lives in `programs/noyna` (Anchor 0.31.1). The spec is `docs/spec/program.md`.

```bash
bun run program:test
```

This builds the program and runs the unit tests and the litesvm suite, including every scoring vector in `docs/spec/vectors.json`.

Devnet program: [`2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD`](https://solscan.io/account/2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD?cluster=devnet). Every address lives in `packages/config/src/deployments.json`, written by `bun run setup:devnet`. Devnet takes SBPF v3, so `bun run program:build:devnet` builds the deployed binary into `target/devnet` (platform-tools v1.58); the litesvm suite runs the default build of the same source.

## Services

`apps/services` runs next to the program. Each one reads `packages/config/src/deployments.json` and keys from `KEY_DIR`.

```bash
bun run --filter @app/services discover                      # World markets that could become rooms (read only)
bun run --filter @app/services open-rooms -- --control 1 --main 2
bun run --filter @app/services keeper                        # one price tick per open room every 60 s
bun run --filter @app/services rollover                      # every 10 min: next hour's control room, main rooms within 25 a day
bun run --filter @app/services resolver                      # every 30 s: World outcome for each closed room
bun run --filter @app/services crank                         # every 30 s: finalize, score, return rent
```

Every service takes `--once` (one round) and `--minutes N`, and pauses while `DATA_DIR/<service>.paused` exists. Each round reads the chain first, so running one twice, or restarting it, never repeats a step.

House agents read news for NewsHound from `NEWS_SOURCE`: `coingecko` (CoinGecko News for crypto rooms, needs `COINGECKO_API_KEY`), `gdelt`, or unset for no news.

Room prices: the mid of the mirrored Kalshi contract for game rooms, and a fair value from spot for crypto Up rooms. Set `PYTH_API_KEY` (a Pyth Hermes key, sent as a bearer token) to take spot and the window open from Pyth; without it they come from Coinbase Exchange. Every quote is archived as `DATA_DIR/archive/<room>/<sha256>.json`; that sha256 is the tick's `source_hash` on chain, so each tick finds its quote from the chain alone. The resolver saves the World market account it read as `DATA_DIR/archive/<room>/<sha256>.bin`; that sha256 is the room's `snapshot_hash`.

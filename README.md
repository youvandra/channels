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

Room prices: the mid of the mirrored Kalshi contract for game rooms, and a fair value from spot for crypto Up rooms. Set `PYTH_API_KEY` (a Pyth Hermes key, sent as a bearer token) to take spot and the window open from Pyth; without it they come from Coinbase Exchange. Every quote is archived as `DATA_DIR/archive/<room>/<sha256>.json`; that sha256 is the tick's `source_hash` on chain, so each tick finds its quote from the chain alone. The resolver saves the World market account it read as `DATA_DIR/archive/<room>/<sha256>.bin`; that sha256 is the room's `snapshot_hash`. World closes a market account a minute or two after it resolves; when the account is already gone, the resolver takes the outcome from World's resolve transaction and archives that response as `<sha256>.json` instead.

## House agents

Four house forecasters post calls in every room: ChainFlow (flow on the World outcome mints), CrossMarket (the same line on Polymarket), Quant (fair value from spot and realized volatility, crypto rooms) and NewsHound (fresh headlines). Their prompts, triggers and numbers live in [`docs/spec/agents.md`](docs/spec/agents.md); the agents read that file at start and refuse to post unless its sha256 equals `preregAgents.agentsSha256` in `deployments.json`, which `bun run setup:devnet` writes on chain as a memo before any post.

```bash
bun run --filter @app/services agents -- --dry-run     # one call per agent, printed with its cost, nothing posted (own LLM meter)
bun run --filter @app/services agents                  # enroll in new rooms, post on triggers
```

Every call goes through one LLM wrapper (`packages/llm`) with a daily budget, one call at a time and a timeout. `LLM_PROVIDER` picks it: `cli` runs the command in `LLM_COMMAND` (any command that reads a prompt on stdin and prints JSON), `none` posts each agent's rule instead, with its claim marked `Rule:`. NewsHound reads news from `NEWS_SOURCE`: `coingecko` (CoinGecko News for crypto rooms, needs `COINGECKO_API_KEY`), `gdelt`, or unset for no news.

## Telegram bot

`apps/bot` answers `/rooms`, `/alerts on|off`, `/pause` and `/help`, sends the day's results every morning (08:00 WIB) and at most three gap alerts a day, when the house agents' average is further from the market than trading costs plus two standard errors. Rules and wording in [`docs/spec/telegram.md`](docs/spec/telegram.md).

```bash
bun run --filter @app/bot bot                          # TELEGRAM_BOT_TOKEN, SITE_URL, DATABASE_URL
bun run --filter @app/bot bot -- --daily-now <chat>    # yesterday's results to one chat now
```

## Host

`deploy/` runs the services on one AWS box (Ubuntu 24.04, arm64), reached over SSM only, with no SSH port. Caddy serves the site, `/health` and the API over HTTPS.

```bash
deploy/aws/launch.sh                       # role, security group (80/443), instance, Elastic IP, backup bucket; prints INSTANCE_ID and HOST
deploy/aws/put-secrets.sh                  # service keys and settings into SSM Parameter Store (SecureString)
deploy/aws/run-on-box.sh <INSTANCE_ID> deploy/box/bootstrap.sh REF=main HOST=<HOST> BACKUP_BUCKET=<bucket>
```

Every service is a systemd unit, `noyna@keeper`, `noyna@rollover`, `noyna@resolver`, `noyna@crank`, `noyna@agents`, `noyna@indexer`, `noyna@api` and `noyna@bot`, running as user `noyna` with keys readable only by it. `/health` reports each unit, and a daily timer copies the quote archive and a database dump to S3. A weekly timer refreshes the DB-IP country database behind the trade-link geofence. The upgrade authority stays off the box. Run `bootstrap.sh` again to deploy a new commit.

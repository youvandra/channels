# Channels

Every call on a live World market, scored on chain against the price at the moment it was made.

Status: in development on Solana devnet.

## Run locally

```bash
cp .env.example .env
bun install
bun run dev
```

## Program

The on-chain program lives in `programs/channels` (Anchor 0.31.1). The spec is `docs/spec/program.md`.

```bash
bun run program:test
```

This builds the program and runs the unit tests and the litesvm suite, including every scoring vector in `docs/spec/vectors.json`.

Devnet program: [`2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD`](https://solscan.io/account/2hS93vukvd93iA13Ve9VtL2Vd1JMQk7oaCy3Ki8pomnD?cluster=devnet). Every address lives in `packages/config/src/deployments.json`, written by `bun run setup:devnet`. Devnet takes SBPF v3, so `bun run program:build:devnet` builds the deployed binary into `target/devnet` (platform-tools v1.58); the litesvm suite runs the default build of the same source.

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

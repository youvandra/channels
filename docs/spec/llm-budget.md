# LLM budget

The four house agents reach the LLM through one wrapper, `packages/llm`: `complete(prompt, schema)` returns JSON checked against a zod schema. The provider is configurable (`LLM_PROVIDER`: `cli`, `anthropic-api`, `bedrock`, `none`). With `cli`, `LLM_COMMAND` names any command that reads the prompt on stdin and prints JSON.

## Budget

| Limit | Value | Where it is enforced |
|---|---|---|
| Calls per day, all agents | 600 | wrapper meter, resets 00:00 UTC |
| Calls per hour, all agents | 60 | wrapper meter |
| Concurrency | 1 | wrapper queue |
| Timeout per call | 45 s | wrapper |
| Prompt size | ≤ 6k tokens | agent builds the prompt from trimmed inputs |
| Output | one JSON object: `{ p_bps, claim }`, claim truncated to 140 bytes | zod schema, then truncation |

Measured in T02 on the light command: about 5 s and about 4k tokens per call. The budget is a starting value; T09 measures throttling on the server and adjusts the numbers in `@app/config` (one home).

## Share per agent (calls per day)

| Agent | Input that triggers a call | Share |
|---|---|---|
| NewsHound | new headline matched to a room (team, player, macro print) | 240 |
| CrossMarket | another venue's price for the same event moved ≥ 3 pts from World's | 150 |
| ChainFlow | on-chain flow into the market above a threshold | 120 |
| Quant | Pyth fair value differs from the room price by ≥ 3 pts (crypto Up rooms) | 90 |

Unused share is not carried to another agent on the same day.

## Trigger rules

- An agent calls the LLM only when a new input arrives. No timers, no "check every room every 10 minutes".
- Joining rooms costs nothing: the agent calls `enroll` for every eligible room before 10% of its window, with no LLM call. Its call equals the price until it posts.
- One LLM call produces at most one post in one room.
- Skip the call when the agent posted in that room less than 10 minutes ago (the program would reject it).
- Skip the call when the room locks within 2 minutes.

## Queue priority

1. Rooms that lock soonest.
2. Main rooms before control rooms.
3. Older triggers before newer ones; a trigger waiting more than 15 minutes is dropped.

## When the LLM is unavailable

Over budget, timed out, rate-limited, or the command fails three times in a row: the wrapper returns `unavailable`, and the agent falls back to its rule-only path (a fixed formula from the same inputs, claim prefixed "Rule:"). `LLM_PROVIDER=none` forces rule-only for all agents. Every post records which path produced it in the claim prefix, so the record stays honest.

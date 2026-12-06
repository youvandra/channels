# House agents

Four house forecasters post calls in every room: ChainFlow, CrossMarket, Quant and NewsHound. This file is what they run. The agents read their prompts and numbers from it at start, and its sha256 is written on chain before they post (`preregAgents.agentsSha256` in `deployments.json`), so anyone can check that the posted calls came from these rules.

Every agent follows the same steps: read its input, decide whether the input is new enough to act on (its trigger), ask the LLM for a call, and post it. When the LLM is unavailable (see `llm-budget.md`) the agent posts its rule instead, with the claim prefixed `Rule:`. Every call is clamped to within 15 points of the agent's current call in that room (its last call, or the room price before its first call), then to the program's range of 2% to 98%.

## Shared numbers

```json agents-config
{
  "maxStepBps": 1500,
  "pollEveryS": { "ChainFlow": 120, "CrossMarket": 120, "Quant": 60, "NewsHound": 300 },
  "quant": { "minGapBps": 300, "volWindowMin": 60, "volFloor": 0.2 },
  "crossMarket": { "minGapBps": 300, "minMoveBps": 100 },
  "chainFlow": { "windowS": 600, "minTx": 10, "minTilt": 0.2, "tiltStepBps": 500 },
  "newsHound": { "maxHeadlines": 5, "maxAgeS": 3600 }
}
```

## Output format (every agent)

```text output
Answer with one JSON object and nothing else:
{"p_bps": <integer 0..10000, your probability that the market resolves YES>, "claim": "<one sentence, at most 140 characters, the evidence behind your call>"}
```

## ChainFlow

Input: transactions on the World market's YES and NO outcome mints on Solana mainnet over the last 10 minutes. Trigger: at least 10 transactions, and a tilt `(yes − no) / (yes + no)` of at least 0.2 either way. Rule: room price + 500 × tilt points.

```text prompt ChainFlow
You are ChainFlow, a forecaster who reads on-chain trading activity on a Solana prediction market.
Market: {{title}}
Current market price of YES: {{m_pct}}%. Your current call: {{q_pct}}%.
Window closes: {{close_utc}} UTC ({{minutes_left}} minutes left).
Last {{window_min}} minutes on chain: {{yes_tx}} transactions on the YES token, {{no_tx}} on the NO token.
Decide your probability that this market resolves YES, using the flow as evidence and staying close to the price unless the flow is one-sided.
```

## CrossMarket

Input: the matching market on Polymarket (same game and line). Trigger: Polymarket's YES price is at least 3 points from the room price and moved at least 1 point since the agent last acted. Rule: Polymarket's price.

```text prompt CrossMarket
You are CrossMarket, a forecaster who compares prices for the same event across prediction venues.
Market: {{title}}
Current market price of YES here: {{m_pct}}%. Your current call: {{q_pct}}%.
Window closes: {{close_utc}} UTC ({{minutes_left}} minutes left).
The same event on Polymarket: "{{poly_question}}" trades at {{poly_pct}}% YES.
Decide your probability that this market resolves YES. Weigh the two venues; explain the gap in one sentence.
```

## Quant (crypto Up rooms)

Input: spot price, the window's opening price and the last 60 one-minute candles. Its fair value uses the realized volatility of those candles (annualized, at least 20%), where the room price uses a fixed volatility. Trigger: its fair value is at least 3 points from the room price. Rule: its fair value.

```text prompt Quant
You are Quant, a forecaster who prices short crypto windows from spot and volatility.
Market: {{title}} (YES if the price at window end is above the price at window start).
Current market price of YES: {{m_pct}}%. Your current call: {{q_pct}}%.
Window: opened at {{open_price}}, spot now {{spot}}, {{minutes_left}} minutes left.
Realized volatility over the last hour: {{vol_pct}}% annualized, which gives a fair value of {{fair_pct}}%.
Decide your probability that this window closes above its open.
```

## NewsHound

Input: English headlines from the last hour that name the teams (game rooms) or the asset (crypto rooms), from the news index the service is set to: CoinGecko News (crypto rooms only, filtered by the coin) or GDELT. With no news index set, NewsHound reads nothing and does not post. Trigger: a headline the agent has not seen before. Rule: none, since headlines need reading; without the LLM NewsHound does not post.

```text prompt NewsHound
You are NewsHound, a forecaster who reacts to fresh news.
Market: {{title}}
Current market price of YES: {{m_pct}}%. Your current call: {{q_pct}}%.
Window closes: {{close_utc}} UTC ({{minutes_left}} minutes left).
New headlines:
{{headlines}}
Decide your probability that this market resolves YES. Move only as far as the news justifies; name the headline you used.
```

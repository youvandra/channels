# Telegram bot

`apps/bot`, unit `noyna@bot`. Long polls the Bot API (no inbound port), reads the indexer's tables and writes only `tg_subs`, `tg_alerts` and `bot_state`. Plain text messages, facts only: numbers, times and links, never advice. Constants live in `telegram` in `@app/config/constants`.

## Commands

| Command | Effect |
|---|---|
| `/start` | Subscribes the chat to the morning results (resumes after `/pause`) and lists the commands |
| `/rooms` | Rooms taking calls, widest agents-to-market gap first, each with its room link (Your Call) |
| `/alerts on` / `/alerts off` | Opt in or out of gap alerts. Off by default |
| `/pause` (or `/stop`) | Nothing more is sent to the chat until `/start` |
| `/help` | The list |

A chat that blocks the bot is removed from `tg_subs` on the next send.

## Morning results

At 01:00 UTC (08:00 WIB), for the UTC day before: rooms resolved and void, each house agent's scored rooms that day ("right x of n" and total points, losses included), and outside people's calls (wallets that pass the `/stats` filter). `bot_state.daily_day` is set before sending, so a restart never sends a day twice.

## Gap alerts

For each room still taking calls with a price under 120 s old and calls from at least 2 house agents (latest call of each):

    alert when |mean(q) − m| > fee + 2 · sd(q) / √n

`fee` = 200 bps: World has not published a fee; 200 is 2¢ a contract, the last published fee on the same rail (Phantom + Kalshi). `sd(q)/√n` is the standard error of the agents' average, so a gap made by agents who disagree with each other does not alert.

Caps, across all chats: at most 3 alerts per UTC day, 30 minutes apart, one alert per room ever. The strongest margin goes first. Every alert is logged in `tg_alerts`, even with no subscriber, so the caps are the same for everyone.

## Running

    bun run --filter @app/bot bot                          # needs TELEGRAM_BOT_TOKEN, SITE_URL, DATABASE_URL
    bun run --filter @app/bot bot -- --daily-now <chat>    # yesterday's results to one chat now
    bun run --filter @app/bot bot -- --test-alert <chat>   # the current best alert to one chat, ignoring caps, not logged

Without `TELEGRAM_BOT_TOKEN` the unit stays up and idle. `DATA_DIR/bot.paused` stops alerts and morning results; commands still answer. The token goes to SSM through `deploy/aws/put-secrets.sh` (from `apps/services/.env`).

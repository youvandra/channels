// The Telegram bot (docs/spec/telegram.md): answers commands, sends the morning results and
// capped gap alerts. Long polls Telegram, so the box opens no port for it.
//   bun run --filter @app/bot bot                       run
//   bun run --filter @app/bot bot -- --daily-now <chat> send yesterday's results to one chat now
//   bun run --filter @app/bot bot -- --test-alert <chat> send the current best alert (or a sample) to one chat
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { telegram as cfg } from "@app/config/constants";
import { connect, type Db } from "@app/db";
import { env } from "./env";
import {
  type Alert,
  alertText,
  canAlert,
  dailyDue,
  dailyText,
  helpText,
  parseCommand,
  pickAlert,
  roomsText,
  yesterday,
} from "./rules";
import * as store from "./store";
import { Telegram, TelegramError } from "./telegram";

const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);
const nowS = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const paused = () => existsSync(join(env.DATA_DIR, "bot.paused"));

/** Sends to each chat; drops chats that blocked the bot. Returns how many got it. */
async function broadcast(tg: Telegram, db: Db, ids: number[], text: string): Promise<number> {
  let sent = 0;
  for (const id of ids) {
    try {
      await tg.send(id, text);
      sent++;
    } catch (e) {
      if (e instanceof TelegramError && e.gone) await store.dropSub(db, id);
      else log(`send failed: ${String(e)}`);
    }
    await sleep(50); // well under Telegram's 30 messages a second
  }
  return sent;
}

async function reply(tg: Telegram, db: Db, chatId: number, text: string): Promise<void> {
  const now = nowS();
  const c = parseCommand(text);
  switch (c.kind) {
    case "start":
      await store.upsertSub(db, chatId, { paused: false, daily: true }, now);
      log(`start chat ${chatId}`); // the owner reads their chat id here for --daily-now
      return tg.send(chatId, helpText);
    case "help":
      return tg.send(chatId, helpText);
    case "rooms":
      return tg.send(chatId, roomsText(await store.openRooms(db, now), env.SITE_URL));
    case "pause":
      await store.upsertSub(db, chatId, { paused: true }, now);
      return tg.send(chatId, "Paused. Nothing more from me until you send /start.");
    case "alerts":
      if (c.on === null) return tg.send(chatId, "Send /alerts on or /alerts off.");
      await store.upsertSub(db, chatId, { alerts: c.on, paused: false }, now);
      return tg.send(
        chatId,
        c.on
          ? `Alerts on: at most ${cfg.alertsPerDay} a day, ${cfg.alertCooldownS / 60} minutes apart, when the house agents and the market are far apart. /alerts off to stop.`
          : "Alerts off. You still get the morning results; /pause stops those too.",
      );
    default:
      return tg.send(chatId, helpText);
  }
}

async function pollOnce(tg: Telegram, db: Db): Promise<void> {
  const offset = Number((await store.getState(db, "tg_offset")) ?? 0);
  const updates = await tg.updates(offset, cfg.pollTimeoutS);
  for (const u of updates) {
    const m = u.message;
    if (m?.text?.startsWith("/")) {
      await reply(tg, db, m.chat.id, m.text).catch((e: unknown) => log(`reply failed: ${String(e)}`));
    }
    await store.setState(db, "tg_offset", String(u.update_id + 1));
  }
}

async function bestAlert(db: Db, now: number): Promise<Alert | null> {
  const sent = await store.sentAlerts(db, now);
  if (!canAlert(sent.ts, now)) return null;
  return pickAlert(await store.openRooms(db, now), sent.rooms, now);
}

async function checkOnce(tg: Telegram, db: Db): Promise<void> {
  if (paused()) return;
  const now = nowS();
  if (dailyDue(now, await store.getState(db, "daily_day"))) {
    const y = yesterday(now);
    // Marked first: a crash mid-send never sends the same day twice.
    await store.setState(db, "daily_day", y.day);
    const text = dailyText(await store.dayResults(db, y.day, y.from, y.to), env.SITE_URL);
    const n = await broadcast(tg, db, await store.chats(db, "daily"), text);
    log(`daily ${y.day} sent to ${n}`);
  }
  const a = await bestAlert(db, now);
  if (a) {
    const ids = await store.chats(db, "alerts");
    // Logged even with no subscribers, so the cap and the one-per-room rule hold for everyone.
    await store.logAlert(db, {
      room: a.room.address,
      ts: now,
      gapBps: a.gapBps,
      thresholdBps: a.thresholdBps,
      chats: ids.length,
    });
    const n = await broadcast(tg, db, ids, alertText(a, env.SITE_URL));
    log(`alert ${a.room.address} gap ${a.gapBps} > ${a.thresholdBps} sent to ${n}`);
  }
}

async function main() {
  const { values } = parseArgs({
    options: { "daily-now": { type: "string" }, "test-alert": { type: "string" } },
  });
  if (!env.TELEGRAM_BOT_TOKEN) {
    log("bot idle: TELEGRAM_BOT_TOKEN is not set");
    for (;;) await sleep(3_600_000);
  }
  const tg = new Telegram(env.TELEGRAM_BOT_TOKEN);
  const { db, sql } = connect();

  if (values["daily-now"] || values["test-alert"]) {
    const now = nowS();
    if (values["daily-now"]) {
      const y = yesterday(now);
      await tg.send(
        Number(values["daily-now"]),
        dailyText(await store.dayResults(db, y.day, y.from, y.to), env.SITE_URL),
      );
      log(`daily ${y.day} sent to ${values["daily-now"]}`);
    }
    if (values["test-alert"]) {
      // Ignores the cap and logs nothing: a preview for one chat.
      const rooms = await store.openRooms(db, now);
      const a = pickAlert(rooms, new Set(), now);
      const text = a
        ? alertText(a, env.SITE_URL)
        : `No room passes the alert rule right now.\n\n${roomsText(rooms, env.SITE_URL, 3)}`;
      await tg.send(Number(values["test-alert"]), `[test] ${text}`);
      log(`test alert sent to ${values["test-alert"]}`);
    }
    await sql.end();
    return;
  }

  log(`bot on, links to ${env.SITE_URL}`);
  (async () => {
    for (;;) {
      await checkOnce(tg, db).catch((e: unknown) => log(`error check: ${String(e)}`));
      await sleep(cfg.checkEveryS * 1000);
    }
  })();
  for (;;) {
    await pollOnce(tg, db).catch(async (e: unknown) => {
      log(`error poll: ${String(e)}`);
      await sleep(5_000);
    });
  }
}

await main();

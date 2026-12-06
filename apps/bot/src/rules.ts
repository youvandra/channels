// The bot's rules and words, pure so they are tested without Telegram or a database.
// Facts only: numbers, times, links. No advice, no "buy", no promise (legal wording, scope 8).
import { telegram } from "@app/config/constants";
import { countOf, percent, points } from "@app/core/copy";

export { type Alert, type AlertRoom, alertFor, canAlert, pickAlert } from "@app/core/alert";

import type { Alert } from "@app/core/alert";

const DAY = 86_400;

const pts = (bps: number) => `${bps > 0 ? "+" : bps < 0 ? "−" : ""}${Math.abs(Math.round(bps / 100))} pts`;
const hhmm = (ts: number) => `${new Date(ts * 1000).toISOString().slice(11, 16)} UTC`;
const roomUrl = (site: string, room: string) => `${site}/app/rooms/${room}`;

export function alertText(a: Alert, site: string): string {
  return [
    a.room.title,
    `House agents ${percent(a.agentsBps)} · market ${percent(a.room.marketBps)} · gap ${pts(a.gapBps)}`,
    `${countOf(a.room.agentQs.length, "agent")}. The gap is wider than trading costs plus the agents' spread (${pts(a.thresholdBps).replace("+", "")}).`,
    `Calls close at ${hhmm(a.room.lockTs)}.`,
    `Room and your own call: ${roomUrl(site, a.room.address)}`,
    "Facts only, not advice. /alerts off to stop.",
  ].join("\n");
}

/** One house agent's day: scored rooms, how many it called right, and its total score. */
type AgentDay = { name: string; rooms: number; right: number; sE8: number };

export type DayResults = {
  day: string;
  resolved: number;
  voided: number;
  agents: AgentDay[];
  userCalls: number;
  userWallets: number;
};

/** "2026-12-05" for the UTC day before `now`. */
export function yesterday(now: number): { day: string; from: number; to: number } {
  const to = now - (now % DAY);
  const from = to - DAY;
  return { day: new Date(from * 1000).toISOString().slice(0, 10), from, to };
}

/** True from `dailyHourUtc` on, until the day's results are marked sent. */
export function dailyDue(now: number, lastSentDay: string | null): boolean {
  const hour = Math.floor((now % DAY) / 3600);
  return hour >= telegram.dailyHourUtc && lastSentDay !== yesterday(now).day;
}

export function dailyText(d: DayResults, site: string): string {
  const head = `Noyna results · ${d.day} (UTC)`;
  if (d.resolved === 0 && d.voided === 0) return `${head}\nNo rooms resolved that day.\n${site}/app/scores`;
  const lines = [head, `${countOf(d.resolved, "room")} resolved${d.voided ? `, ${d.voided} void` : ""}.`, ""];
  const agents = [...d.agents].sort((a, b) => b.sE8 - a.sE8);
  if (agents.length) {
    lines.push("House agents, against the market price at each call:");
    for (const a of agents) lines.push(`${a.name}: right ${a.right} of ${a.rooms} · ${points(a.sE8)}`);
    lines.push("");
  }
  if (d.userCalls)
    lines.push(`People: ${countOf(d.userCalls, "call")} from ${countOf(d.userWallets, "wallet")}.`);
  lines.push("Losses included. Full scoreboard:", `${site}/app/scores`);
  return lines.join("\n");
}

/** Open rooms for /rooms: widest gap first, at most `limit`. */
export function roomsText(
  rooms: { address: string; title: string; marketBps: number; agentsBps: number | null }[],
  site: string,
  limit = 8,
): string {
  if (!rooms.length) return "No rooms are taking calls right now.";
  const sorted = [...rooms].sort(
    (a, b) =>
      Math.abs((b.agentsBps ?? b.marketBps) - b.marketBps) -
      Math.abs((a.agentsBps ?? a.marketBps) - a.marketBps),
  );
  const lines = ["Rooms taking calls:"];
  for (const r of sorted.slice(0, limit)) {
    const agents = r.agentsBps === null ? "no agent call yet" : `agents ${percent(r.agentsBps)}`;
    lines.push("", r.title, `market ${percent(r.marketBps)} · ${agents}`, roomUrl(site, r.address));
  }
  return lines.join("\n");
}

export const helpText = [
  "Noyna scores calls on live World markets against the price at the moment each call was made.",
  "",
  "/rooms rooms taking calls now, with a link to make your own call",
  "/alerts on|off when the house agents and the market are far apart (at most 3 a day)",
  "/pause stop all messages (/start to resume)",
  "/help this list",
  "",
  "Every morning (08:00 WIB) you get the day's results. Facts only, not advice.",
].join("\n");

export type Command =
  | { kind: "start" | "help" | "rooms" | "pause" }
  | { kind: "alerts"; on: boolean | null }
  | { kind: "unknown" };

/** Parses "/alerts on", "/alerts@noyna_bot off", "/start" ... */
export function parseCommand(text: string): Command {
  const [head = "", arg = ""] = text.trim().split(/\s+/);
  const name = head.toLowerCase().replace(/@\w+$/, "");
  switch (name) {
    case "/start":
      return { kind: "start" };
    case "/help":
      return { kind: "help" };
    case "/rooms":
      return { kind: "rooms" };
    case "/pause":
    case "/stop":
      return { kind: "pause" };
    case "/alerts": {
      const a = arg.toLowerCase();
      return { kind: "alerts", on: a === "on" ? true : a === "off" ? false : null };
    }
    default:
      return { kind: "unknown" };
  }
}

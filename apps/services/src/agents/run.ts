// House agents (T08): every 60 s, enroll the four houses in new rooms (no LLM), read each
// agent's input where its poll interval is due, queue the triggers (llm-budget.md order), and
// post one call per trigger, from the LLM or from the agent's rule.
//   bun src/agents/run.ts [--once] [--minutes N]
//   bun src/agents/run.ts --dry-run      one call per agent, printed with its cost, nothing posted
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { llm as llmCfg, protocol } from "@app/config/constants";
import { current } from "@app/config/deployments";
import { llmFromEnv } from "@app/llm";
import { RoomStatus } from "@app/sdk";
import {
  newsSource,
  readCloses,
  readMintFlow,
  readNews,
  readSpot,
  readWindowOpen,
  readWorldMarket,
  searchPolymarket,
} from "@app/venues";
import { type Keypair, PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { clientFor, send } from "../chain";
import { env, loadKey, mainnet } from "../env";
import { guarded, log, retried, runLoop } from "../loop";
import { type RoomEntry, readRegistry } from "../registry";
import {
  clampCall,
  crossTrigger,
  fitClaim,
  flowRule,
  flowTrigger,
  matchPolymarket,
  newsQuery,
  quantFair,
  quantTrigger,
  queueOrder,
  unseen,
} from "./rules";
import { AGENTS, type AgentName, loadSpec, render } from "./spec";

const { values: args } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    once: { type: "boolean", default: false },
    minutes: { type: "string" },
  },
});
const dryRun = args["dry-run"];

const spec = loadSpec();
const cfg = spec.config;
const registered = current.preregAgents?.agentsSha256;
if (registered !== spec.sha256) {
  const msg = `agents.md sha256 ${spec.sha256} is not the pre-registered ${registered ?? "(none)"}`;
  if (!dryRun) throw new Error(`${msg}: run setup:devnet to register it before posting`);
  log(`${msg} (dry run continues)`);
}

const houses = Object.fromEntries(AGENTS.map((a) => [a, loadKey(`house-${a.toLowerCase()}`)])) as Record<
  AgentName,
  Keypair
>;
const reader = clientFor(houses.Quant);
const conn = mainnet();
// The dry run keeps its own meter, so trying prompts never spends the live agents' budget.
const llm = llmFromEnv(join(env.DATA_DIR, dryRun ? "llm-meter-dry.json" : "llm-meter.json"));
const answer = z.object({ p_bps: z.number().int().min(0).max(10_000), claim: z.string().min(1) });

// ---- state kept between rounds ----

type State = {
  lastPoll: Record<string, number>;
  seenNews: Record<string, string[]>;
  polyActed: Record<string, number>;
};
const STATE_PATH = join(env.DATA_DIR, "agents-state.json");
const state: State = existsSync(STATE_PATH)
  ? (JSON.parse(readFileSync(STATE_PATH, "utf8")) as State)
  : { lastPoll: {}, seenNews: {}, polyActed: {} };
/**
 * Keys of rooms that are locked or gone from the registry are dropped: no house posts there
 * again, and rollover adds rooms every hour. The registry is a local file, so a failed chain
 * read never prunes a live room's state.
 */
function pruneState(nowS: number): void {
  const open = new Set(
    readRegistry()
      .filter((e) => nowS < e.lockTs)
      .map((e) => e.room),
  );
  const keep = <V>(rec: Record<string, V>, room: (k: string) => string) => {
    for (const k of Object.keys(rec)) if (!open.has(room(k))) delete rec[k];
  };
  keep(state.lastPoll, (k) => k.split("|")[1] ?? "");
  keep(state.seenNews, (k) => k);
  keep(state.polyActed, (k) => k);
}

function saveState(): void {
  if (dryRun) return;
  pruneState(Math.floor(Date.now() / 1000));
  mkdirSync(env.DATA_DIR, { recursive: true });
  writeFileSync(`${STATE_PATH}.tmp`, `${JSON.stringify(state)}\n`);
  renameSync(`${STATE_PATH}.tmp`, STATE_PATH);
}

// ---- rooms ----

type LiveRoom = {
  entry: RoomEntry;
  key: PublicKey;
  m: number;
  openTs: number;
  lockTs: number;
  closeTs: number;
  enrollBy: number;
};

/**
 * Seconds between one forecaster's posts in a room, from the program's config. The program
 * measures it on the chain clock, which trails wall time by about a second, so a post sent
 * exactly on the boundary fails; the agents wait this margin longer.
 */
let minIntervalS: number = protocol.minIntervalS;
const POST_MARGIN_S = 30;

async function liveRooms(nowS: number): Promise<LiveRoom[]> {
  const config = await retried(() => reader.fetchConfig());
  minIntervalS = config.minIntervalS;
  const out: LiveRoom[] = [];
  for (const entry of readRegistry()) {
    if (nowS >= entry.lockTs) continue;
    const key = new PublicKey(entry.room);
    const r = await retried(() => reader.fetchRoom(key)).catch(() => null);
    if (!r || r.status !== RoomStatus.Open) continue;
    const openTs = r.openTs.toNumber();
    const lockTs = r.lockTs.toNumber();
    out.push({
      entry,
      key,
      m: r.lastM,
      openTs,
      lockTs,
      closeTs: r.closeTs.toNumber(),
      enrollBy: openTs + Math.floor(((lockTs - openTs) * config.enrollFracBps) / 10_000),
    });
  }
  return out;
}

/** `agent|room` pairs known to be enrolled, or known never to be (deadline passed without it). */
const member = new Map<string, boolean>();
const memberKey = (agent: AgentName, room: LiveRoom) => `${agent}|${room.entry.room}`;

/**
 * Joining costs no LLM call: each house enrolls in every room before its deadline. Settles
 * which rooms each house is in, so inputs are read only where it can post; one failed read
 * leaves that pair unsettled until the next round instead of stopping this one.
 */
async function enrollAll(rooms: LiveRoom[], nowS: number): Promise<void> {
  for (const room of rooms) {
    for (const agent of AGENTS) {
      const k = memberKey(agent, room);
      if (member.has(k)) continue;
      const house = houses[agent];
      await guarded(`${agent} enroll ${room.entry.title}`, async () => {
        if (await retried(() => reader.fetchForecasterRoom(room.key, house.publicKey))) {
          member.set(k, true);
          return;
        }
        if (nowS >= room.enrollBy) {
          member.set(k, false);
          return;
        }
        const client = clientFor(house);
        const sig = await send(client, [await client.enroll(house.publicKey, room.key)], house);
        member.set(k, true);
        log(`${agent} enrolled ${room.entry.title} ${sig}`);
      });
    }
  }
  const live = new Set(rooms.map((r) => r.entry.room));
  for (const k of member.keys()) if (!live.has(k.split("|")[1] ?? "")) member.delete(k);
}

// ---- inputs ----

type Input = {
  fired: boolean;
  slots: Record<string, string | number>;
  /** The rule's call, or null when the agent has no rule (NewsHound). */
  ruleBps: number | null;
  ruleClaim: string;
  commit?: () => void;
};

const pct = (bps: number) => (bps / 100).toFixed(1);
const worlds = new Map<string, { yesMint: string; noMint: string }>();

async function readInput(agent: AgentName, room: LiveRoom, nowS: number): Promise<Input | null> {
  const { entry } = room;
  const base = {
    title: entry.title,
    m_pct: pct(room.m),
    close_utc: new Date(room.closeTs * 1000).toISOString().slice(11, 16),
    minutes_left: Math.max(0, Math.round((room.closeTs - nowS) / 60)),
  };
  const source = entry.source;
  switch (agent) {
    case "Quant": {
      if (source.type !== "spot" || nowS < source.windowStartS) return null;
      const open = source.openPrice ?? (await readWindowOpen(source.asset, source.windowStartS)).price;
      const spot = (await readSpot(source.asset)).price;
      const closes = await readCloses(source.asset, nowS, cfg.quant.volWindowMin);
      const { vol, fairBps } = quantFair(cfg, { spot, open, secondsLeft: source.windowEndS - nowS, closes });
      return {
        fired: quantTrigger(cfg, fairBps, room.m),
        slots: { ...base, open_price: open, spot, vol_pct: (vol * 100).toFixed(0), fair_pct: pct(fairBps) },
        ruleBps: fairBps,
        ruleClaim: `Rule: realized vol ${(vol * 100).toFixed(0)}% puts fair value at ${pct(fairBps)}%.`,
      };
    }
    case "ChainFlow": {
      let w = worlds.get(entry.worldMarket);
      if (!w) {
        const read = await readWorldMarket(conn, entry.worldMarket);
        if (!read) return null;
        w = { yesMint: read.yesMint, noMint: read.noMint };
        worlds.set(entry.worldMarket, w);
      }
      const since = nowS - cfg.chainFlow.windowS;
      const yes = (await readMintFlow(conn, w.yesMint, since)).signatures;
      const no = (await readMintFlow(conn, w.noMint, since)).signatures;
      return {
        fired: flowTrigger(cfg, yes, no),
        slots: { ...base, window_min: cfg.chainFlow.windowS / 60, yes_tx: yes, no_tx: no },
        ruleBps: flowRule(cfg, room.m, yes, no),
        ruleClaim: `Rule: ${yes} YES vs ${no} NO token transactions in ${cfg.chainFlow.windowS / 60} min.`,
      };
    }
    case "CrossMarket": {
      if (source.type !== "kalshi") return null;
      const query = newsQuery(entry.title, null);
      if (!query) return null;
      const hit = matchPolymarket(
        entry.title,
        room.closeTs,
        await searchPolymarket(query.replaceAll('"', ""), 10),
      );
      if (!hit || hit.yesBps === null) return null;
      const polyBps = hit.yesBps;
      return {
        fired: crossTrigger(cfg, polyBps, room.m, state.polyActed[entry.room] ?? null),
        slots: { ...base, poly_question: hit.question, poly_pct: pct(polyBps) },
        ruleBps: polyBps,
        ruleClaim: `Rule: Polymarket prices the same line at ${pct(polyBps)}%.`,
        commit: () => {
          state.polyActed[entry.room] = polyBps;
        },
      };
    }
    case "NewsHound": {
      if (newsSource() === "none") return null;
      const asset = source.type === "spot" ? source.asset : null;
      const query = newsQuery(entry.title, asset);
      if (!query) return null;
      const items = await readNews(query, asset, 20, "1h");
      const seen = new Set(state.seenNews[entry.room] ?? []);
      const fresh = unseen(cfg, items, seen, nowS * 1000);
      return {
        fired: fresh.length > 0,
        slots: {
          ...base,
          headlines: fresh.map((h) => `- ${h.title} (${h.domain})`).join("\n") || "- (none)",
        },
        ruleBps: null,
        ruleClaim: "",
        commit: () => {
          state.seenNews[entry.room] = [...seen, ...fresh.map((h) => h.url)].slice(-200);
        },
      };
    }
  }
}

// ---- one call ----

type Job = { agent: AgentName; room: LiveRoom; input: Input; kind: 0 | 1; lockTs: number; createdS: number };

async function callFor(job: Job, currentBps: number) {
  const prompt = `${render(spec.prompts[job.agent], { ...job.input.slots, q_pct: pct(currentBps) })}\n\n${spec.output}`;
  const got = await llm.complete(job.agent, prompt, answer);
  if (got.ok) {
    return {
      path: "llm",
      pBps: got.value.p_bps,
      claim: fitClaim(got.value.claim),
      costUsd: got.costUsd,
      note: "",
      attempted: true,
    };
  }
  if (job.input.ruleBps === null) {
    return {
      path: "skip",
      pBps: 0,
      claim: "",
      costUsd: 0,
      note: got.reason,
      attempted: got.attempted === true,
    };
  }
  return {
    path: "rule",
    pBps: job.input.ruleBps,
    claim: fitClaim(job.input.ruleClaim),
    costUsd: 0,
    note: got.reason,
    attempted: got.attempted === true,
  };
}

async function runJob(job: Job, nowS: number): Promise<void> {
  const house = houses[job.agent];
  const fr = await reader.fetchForecasterRoom(job.room.key, house.publicKey);
  // Houses join only before the enroll deadline; a room they missed is not theirs to post in.
  // The dry run says why it skips; the live loop skips quietly every round.
  const skip = (why: string): void => {
    if (dryRun) log(`${job.agent} ${job.room.entry.title}: no post (${why})`);
  };
  if (!fr && !dryRun) return;
  if (fr?.posted && nowS - fr.lastPostTs.toNumber() < minIntervalS + POST_MARGIN_S) {
    return skip("posted here under 10 min ago");
  }
  if (job.room.lockTs - nowS < llmCfg.skipIfLockWithinS) return skip("too close to lock");
  const current = fr?.posted ? fr.q : job.room.m;
  const call = await callFor(job, current);
  if (call.path === "skip") {
    log(`${job.agent} ${job.room.entry.title}: no post (${call.note})`);
    // The LLM was asked and failed: these headlines had their chance, so a bad answer is not
    // paid for again every poll. A call refused up front (budget, cool-down) keeps them.
    if (call.attempted && !dryRun) job.input.commit?.();
    return;
  }
  const q = clampCall(call.pBps, current, cfg.maxStepBps);
  const tag = `${job.agent} ${job.room.entry.title} ${call.path} p=${call.pBps} → q=${q} (from ${current})`;
  if (dryRun) {
    log(`${tag} cost=$${call.costUsd.toFixed(4)}${call.note ? ` [${call.note}]` : ""}\n    "${call.claim}"`);
    return;
  }
  const client = clientFor(house);
  const sig = await send(client, [await client.post(house.publicKey, job.room.key, q, call.claim)], house);
  job.input.commit?.();
  log(`${tag} cost=$${call.costUsd.toFixed(4)} ${sig}\n    "${call.claim}"`);
}

// ---- rounds ----

function due(agent: AgentName, room: LiveRoom, nowS: number): boolean {
  const k = `${agent}|${room.entry.room}`;
  return nowS - (state.lastPoll[k] ?? 0) >= cfg.pollEveryS[agent];
}

async function round(): Promise<void> {
  const nowS = Math.floor(Date.now() / 1000);
  const rooms = await liveRooms(nowS);
  await enrollAll(rooms, nowS);
  const jobs: Job[] = [];
  for (const room of rooms) {
    // Rooms are created ahead of time; calls are refused until the room opens (OutsideWindow).
    if (nowS < room.openTs) continue;
    for (const agent of AGENTS) {
      // Only where the house can post: reads cost API calls, and a trigger it cannot post
      // would fire again every poll.
      if (member.get(memberKey(agent, room)) !== true) continue;
      if (!due(agent, room, nowS)) continue;
      state.lastPoll[`${agent}|${room.entry.room}`] = nowS;
      await guarded(`${agent} read ${room.entry.title}`, async () => {
        const input = await readInput(agent, room, nowS);
        if (input?.fired) {
          jobs.push({ agent, room, input, kind: room.entry.kind, lockTs: room.lockTs, createdS: nowS });
        } else if (input && agent === "NewsHound") input.commit?.();
      });
    }
  }
  for (const job of queueOrder(jobs, Math.floor(Date.now() / 1000), llmCfg.triggerMaxAgeS)) {
    // Each call can take up to the LLM timeout, so a trigger can go stale while it waits.
    const postS = Math.floor(Date.now() / 1000);
    if (postS - job.createdS > llmCfg.triggerMaxAgeS) {
      log(`${job.agent} ${job.room.entry.title}: no post (trigger ${postS - job.createdS} s old)`);
      continue;
    }
    await guarded(`${job.agent} post ${job.room.entry.title}`, () => runJob(job, postS));
  }
  saveState();
}

/** One call per agent in the first room its input applies to, triggers ignored, nothing posted. */
async function dryRunOnce(): Promise<void> {
  const nowS = Math.floor(Date.now() / 1000);
  const rooms = await liveRooms(nowS);
  log(`dry run: ${rooms.length} open rooms, LLM_PROVIDER=${process.env.LLM_PROVIDER ?? "none"}`);
  for (const agent of AGENTS) {
    let done = false;
    for (const room of rooms) {
      if (nowS < room.openTs) continue;
      const input = await readInput(agent, room, nowS).catch((e: unknown) => {
        log(`${agent} ${room.entry.title}: input failed ${String(e)}`);
        return null;
      });
      if (!input) continue;
      // NewsHound with no fresh headline has nothing to read, so look further.
      if (agent === "NewsHound" && !input.fired) continue;
      await runJob({ agent, room, input, kind: room.entry.kind, lockTs: room.lockTs, createdS: nowS }, nowS);
      done = true;
      break;
    }
    if (!done) log(`${agent}: no open room has its input right now`);
  }
  const u = llm.usage();
  log(`LLM today on the dry-run meter: ${u.dayCalls} calls, $${u.costUsd.toFixed(4)}`);
}

log(`agents ${AGENTS.join(", ")} spec ${spec.sha256.slice(0, 12)}${dryRun ? " (dry run)" : ""}`);
if (dryRun) await dryRunOnce();
else await runLoop("agents", 60, round);

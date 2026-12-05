// Rollover: every 10 min, open the next control room (one per hour, rotating asset, created up
// to 90 min ahead so houses enroll before the deadline) and main rooms within the daily budget.
// Existing rooms are skipped, so repeated rounds open nothing twice.
//   bun src/rollover.ts [--once] [--minutes N]
import { keeper as keeperCfg } from "@app/config/constants";
import { clientFor } from "./chain";
import { discover } from "./discover";
import { loadKey, mainnet } from "./env";
import { log, runLoop } from "./loop";
import { readRegistry } from "./registry";
import { mainBudget, openRooms, rolloverControl } from "./rooms";

const keeperKey = loadKey("keeper");
const client = clientFor(keeperKey);
const conn = mainnet();

async function round(): Promise<void> {
  const nowMs = Date.now();
  const nowS = Math.floor(nowMs / 1000);
  const found = await discover(conn, nowMs);
  const control = rolloverControl(found.control, nowS);
  const wantMain = mainBudget(readRegistry(), nowS);
  const n = await openRooms({
    client,
    keeperKey,
    mainnet: conn,
    found,
    control,
    wantControl: control.length,
    wantMain,
    nowMs,
    dryRun: false,
    log,
  });
  log(`rollover: ${n} rooms opened (control candidates ${control.length}, main budget ${wantMain})`);
}

log(`rollover ${keeperKey.publicKey.toBase58()} every ${keeperCfg.rolloverEveryS}s`);
await runLoop("rollover", keeperCfg.rolloverEveryS, round);

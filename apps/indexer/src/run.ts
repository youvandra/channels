// The indexer: program history into Postgres. A log subscription applies new transactions within
// seconds; a poll walks history from the last cursor so nothing is missed across restarts or a
// dropped socket. Both paths are idempotent. Run: bun run --filter @app/indexer indexer
import { connect, cursors, rooms } from "@app/db";
import { migrate } from "@app/db/migrate";
import { eventsIn, NoynaClient } from "@app/sdk";
import { readTokenNames, readWorldMarket, readWorldMetadata } from "@app/venues";
import { type ConfirmedSignatureInfo, PublicKey } from "@solana/web3.js";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { devnet, env, mainnet, programId } from "./env";
import { type Deps, type ForecasterInfo, ingestTx } from "./ingest";
import { readTitles } from "./meta";

const CURSOR = "program";
const FETCH_BATCH = 8;
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

await migrate();
const { db } = connect();
const conn = devnet();
const pid = programId();
const client = new NoynaClient(conn, new PublicKey(pid));

const deps: Deps = {
  dataDir: env.DATA_DIR,
  async lookupForecaster(address): Promise<ForecasterInfo | null> {
    const acc = await client.program.account.forecaster.fetchNullable(new PublicKey(address));
    if (!acc) return null;
    const name = Buffer.from(acc.name).toString("utf8").replace(/\0+$/, "").trim();
    return {
      authority: acc.authority.toBase58(),
      kind: acc.kind === 0 ? "house" : "user",
      name: name || null,
    };
  },
};

async function fetchEvents(signature: string) {
  const tx = await conn.getTransaction(signature, {
    maxSupportedTransactionVersion: 0,
    commitment: "confirmed",
  });
  return { signature, slot: tx?.slot ?? 0, events: eventsIn(tx, pid) };
}

/** Every program signature after the cursor, oldest first. */
async function newSignatures(): Promise<ConfirmedSignatureInfo[]> {
  const [c] = await db.select().from(cursors).where(eq(cursors.name, CURSOR));
  const out: ConfirmedSignatureInfo[] = [];
  let before: string | undefined;
  for (;;) {
    const page = await conn.getSignaturesForAddress(new PublicKey(pid), {
      until: c?.signature,
      before,
      limit: 1000,
    });
    out.push(...page);
    if (page.length < 1000) break;
    before = page.at(-1)?.signature;
  }
  return out.reverse();
}

let polling = false;
async function poll() {
  if (polling) return;
  polling = true;
  try {
    const sigs = await newSignatures();
    if (sigs.length > 50) log(`backfill ${sigs.length} transactions`);
    for (let i = 0; i < sigs.length; i += FETCH_BATCH) {
      const batch = sigs.slice(i, i + FETCH_BATCH);
      const fetched = await Promise.all(
        batch.map((s) =>
          s.err
            ? Promise.resolve({ signature: s.signature, slot: s.slot, events: [] })
            : fetchEvents(s.signature),
        ),
      );
      for (const t of fetched) await ingestTx(db, deps, t, CURSOR);
      if (sigs.length > 50 && (i / FETCH_BATCH) % 50 === 0)
        log(`backfill ${i + batch.length}/${sigs.length}`);
    }
  } catch (e) {
    log("poll error", (e as Error).message);
  } finally {
    polling = false;
  }
}

conn.onLogs(
  new PublicKey(pid),
  (l) => {
    if (l.err) return;
    fetchEvents(l.signature)
      .then((t) => ingestTx(db, deps, t))
      .then((live) => {
        if (live.length) log(`live ${l.signature.slice(0, 12)} ${live.map((e) => e.type).join(",")}`);
      })
      .catch((e: Error) => log("live error", l.signature.slice(0, 12), e.message));
  },
  "confirmed",
);

// Title from the registry, image from World's token metadata; tried once per room per run.
const tried = new Set<string>();
async function enrich() {
  const titles = readTitles(env.DATA_DIR);
  const missing = await db
    .select()
    .from(rooms)
    .where(and(isNull(rooms.imageUrl), inArray(rooms.status, ["open", "closed"])));
  const main = mainnet();
  for (const r of missing) {
    if (tried.has(r.address)) continue;
    tried.add(r.address);
    try {
      const title = r.title ?? titles.get(r.address) ?? null;
      const market = await readWorldMarket(main, r.worldMarket);
      const token = market ? (await readTokenNames(main, [market.yesMint])).get(market.yesMint) : undefined;
      const meta = token ? await readWorldMetadata(token.uri) : null;
      await db
        .update(rooms)
        .set({ title: title ?? token?.name ?? null, imageUrl: meta?.image ?? null })
        .where(eq(rooms.address, r.address));
    } catch (e) {
      log("enrich error", r.address.slice(0, 8), (e as Error).message);
    }
  }
}

log(`indexer ${pid} poll every ${env.INDEXER_POLL_S}s`);
await poll();
await enrich();
setInterval(poll, env.INDEXER_POLL_S * 1000);
setInterval(enrich, 60_000);

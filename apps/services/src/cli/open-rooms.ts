// Opens rooms on devnet by hand. The rollover service runs the same steps every 10 minutes.
//   bun src/cli/open-rooms.ts --control 1 --main 2 [--dry-run]
import { parseArgs } from "node:util";
import { clientFor } from "../chain";
import { discover } from "../discover";
import { loadKey, mainnet } from "../env";
import { openRooms } from "../rooms";

const { values } = parseArgs({
  options: {
    control: { type: "string", default: "1" },
    main: { type: "string", default: "2" },
    "dry-run": { type: "boolean", default: false },
  },
});

const keeperKey = loadKey("keeper");
const conn = mainnet();
const nowMs = Date.now();
const found = await discover(conn, nowMs);
const n = await openRooms({
  client: clientFor(keeperKey),
  keeperKey,
  mainnet: conn,
  found,
  control: found.control,
  wantControl: Number(values.control),
  wantMain: Number(values.main),
  nowMs,
  dryRun: values["dry-run"],
  log: console.log,
});
console.log(`${n} rooms ${values["dry-run"] ? "found" : "opened"}`);

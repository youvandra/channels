// Prints which World markets could become rooms right now. Read only.
import { discover, pickWorldMarket } from "../discover";
import { mainnet } from "../env";

const conn = mainnet();
const d = await discover(conn, Date.now());
console.log(`control candidates: ${d.control.length}`);
for (const c of d.control.slice(0, 6)) console.log(`  ${c.title}  ${c.worldMarket}`);
console.log(`Kalshi contracts with a World twin: ${d.main.length}`);
for (const g of d.main.slice(0, 8)) {
  const pick = await pickWorldMarket(conn, g);
  console.log(`  ${g.title}  m=${g.midBps}  ends ${new Date(g.endMs).toISOString()}  ${g.ticker}`);
  console.log(`    ${g.worldMarkets.length} World markets → ${pick ?? "no clear match"}`);
}
console.log(`game lines without a two-sided Kalshi twin: ${d.unmatched.length}`);

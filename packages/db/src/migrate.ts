// Applies the SQL in packages/db/drizzle. The indexer runs this at start; safe to run again.
import { migrate as run } from "drizzle-orm/postgres-js/migrator";
import { connect } from "./index";

export async function migrate(url?: string): Promise<void> {
  const { sql, db } = connect(url);
  try {
    await run(db, { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
  } finally {
    await sql.end();
  }
}

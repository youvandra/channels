// bun run --filter @app/db migrate
import { migrate } from "./migrate";

await migrate();
console.log("migrated");

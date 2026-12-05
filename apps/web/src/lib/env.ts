import * as z from "zod/mini";

// The only reader of import.meta.env. A missing or malformed variable fails at start.
// zod/mini keeps the landing bundle small; feature code may use full zod for forms and APIs.
const schema = z.object({
  VITE_SITE_URL: z._default(z.url(), "http://localhost:5173"),
  VITE_SOLANA_CLUSTER: z._default(z.enum(["devnet", "mainnet-beta"]), "devnet"),
});

export const env = schema.parse(import.meta.env);

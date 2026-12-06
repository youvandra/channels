import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/*/src/**/*.test.ts",
      "apps/web/src/**/*.test.{ts,tsx}",
      "apps/services/src/**/*.test.ts",
      "apps/api/src/**/*.test.ts",
      "apps/indexer/src/**/*.test.ts",
      "apps/bot/src/**/*.test.ts",
    ],
  },
});

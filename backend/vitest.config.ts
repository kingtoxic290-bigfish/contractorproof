import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    globalSetup: ["./test/qa/hardhat-global-setup.ts"],
    pool: "forks",
    fileParallelism: false,
    teardownTimeout: 10_000,
    hookTimeout: 60_000,
    env: {
      EMAIL_PROVIDER: "noop",
    },
  },
});

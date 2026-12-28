import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["test/unit/**/*.test.ts"] } },
      ...["integration", "package"].map((name) => ({
        test: {
          name,
          include: [`test/${name}/**/*.test.ts`],
          globalSetup: ["test/helpers/setup.ts"],
          restoreMocks: true,
          hookTimeout: 30_000,
          testTimeout: 30_000,
        },
      })),
    ],
  },
})

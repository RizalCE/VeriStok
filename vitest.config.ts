import "dotenv/config";
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Test memakai PostgreSQL asli, jadi jalannya berurutan dan tidak paralel.
    fileParallelism: false,
    // Jangan memanggil db.$disconnect() di afterAll: instance Prisma di-cache di
    // globalThis, jadi file test berikutnya memakai koneksi yang sudah diputus
    // dan gagal dengan "Server has closed the connection".
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});

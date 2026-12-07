import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// Windows: a lower-case drive letter in the working directory (VS Code's terminal opens in "c:\…") makes Node cache
// @nestjs/core twice, as "c:\…" and "C:\…". Nest then can't find Reflector for AccessGuard, depending on which file loads first.
// The test workers inherit this directory.
if (process.platform === "win32") process.chdir(process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase()));

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    setupFiles: ["./test/setup.ts"],
    pool: "forks",
    testTimeout: 20_000,
    // Each test file builds every model's indexes in a fresh database; with all files in parallel that outgrows 10 s.
    hookTimeout: 60_000,
  },
  plugins: [swc.vite({ module: { type: "es6" } })],
});

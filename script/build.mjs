import { build as buildServer } from "esbuild";
import { build as buildClient } from "vite";

process.env.NODE_ENV = "production";

await Promise.all([
  buildClient(),
  buildServer({
    entryPoints: ["server/index.ts"],
    platform: "node",
    packages: "external",
    bundle: true,
    format: "esm",
    outfile: "dist/index.js",
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "info",
  }),
]);

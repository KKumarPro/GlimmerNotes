import express, { type Express } from "express";
import fs from "fs";
import path from "path";

/** Serves the built client next to dist/index.js. */
export function serveStatic(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(`No client build in ${distPath}. Run "npm run build" first.`);
  }

  // File names in /assets contain a content hash, so they never change.
  app.use("/assets", express.static(path.join(distPath, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
  app.use(express.static(distPath, { index: false }));
  app.use("*", (_req, res) => {
    res.set("Cache-Control", "no-cache").sendFile(path.join(distPath, "index.html"));
  });
}

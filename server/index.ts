import { createApp } from "./app";
import { closeDatabase } from "./db";
import { env } from "./env";
import { startJobs } from "./jobs";
import { log, logError } from "./log";
import { reportMetrics } from "./metrics";
import { closeAllSockets } from "./realtime";
import { serveStatic } from "./static";

const { app, server, useErrorHandler } = createApp();

// The build replaces process.env.NODE_ENV, which leaves Vite out of the
// production bundle.
if (process.env.NODE_ENV !== "production") {
  const { setupVite } = await import("./vite");
  await setupVite(app, server);
} else {
  serveStatic(app);
}
useErrorHandler();

const stopJobs = startJobs();
const stopReports = reportMetrics();

let stopping = false;
async function stop(code: number) {
  if (stopping) return;
  stopping = true;
  // Finish requests in progress, but never hang on one.
  setTimeout(() => process.exit(code), 5000).unref();
  stopJobs();
  stopReports();
  closeAllSockets();
  if (server.listening) {
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeIdleConnections();
    });
  }
  await closeDatabase();
  process.exit(code);
}

process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));

// The state is unknown after a bug like this, so restart cleanly. Hosts start the app again.
for (const event of ["uncaughtException", "unhandledRejection"] as const) {
  process.on(event, (error) => {
    logError("Unexpected error, shutting down", error);
    void stop(1);
  });
}

server.on("error", (error: NodeJS.ErrnoException) => {
  logError(error.code === "EADDRINUSE"
    ? `Port ${env.port} is already in use. Set PORT in .env to use another one.`
    : "Server error", error);
  void stop(1);
});

server.listen(env.port, () => log(`Glimmer is running at http://localhost:${env.port}`));

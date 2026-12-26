import { AsyncLocalStorage } from "async_hooks";
import { isProduction } from "./env";

/** The id of the request being handled, added to everything it logs. */
export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

type Fields = Record<string, unknown>;

function write(level: "info" | "error", message: string, fields: Fields = {}) {
  const requestId = requestContext.getStore()?.requestId;
  const out = level === "error" ? console.error : console.log;
  if (isProduction) {
    // One JSON object per line, which hosts such as Render can search.
    out(JSON.stringify({ time: new Date().toISOString(), level, message, requestId, ...fields }));
    return;
  }
  const time = new Date().toLocaleTimeString("en-US");
  const extra = Object.entries(fields).map(([k, v]) => `${k}=${v}`).join(" ");
  out(`${time} ${message}${extra ? ` ${extra}` : ""}`);
}

export const log = (message: string, fields?: Fields) => write("info", message, fields);

export function logError(message: string, error: unknown, fields: Fields = {}) {
  const detail = error instanceof Error ? error.stack || error.message : String(error);
  write("error", message, { ...fields, error: detail });
}

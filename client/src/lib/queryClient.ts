import { QueryCache, QueryClient, type QueryFunction } from "@tanstack/react-query";

/** A failed request. The message comes from the server and can be shown as is. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function throwIfNotOk(res: Response) {
  if (res.ok) return;
  let message = "Something went wrong. Please try again.";
  try {
    message = (await res.json()).error ?? message;
  } catch {
    // Not JSON, for example an error page from a proxy.
  }
  throw new ApiError(res.status, message);
}

/** So that the server knows when a new day begins for this person. */
const TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

async function request(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: "include", signal: AbortSignal.timeout(30_000), ...init, headers: { "X-Timezone": TIMEZONE, ...init.headers },
    });
  } catch (error) {
    throw new ApiError(0, error instanceof DOMException && error.name === "TimeoutError"
      ? "Glimmer is taking too long to answer. Please try again."
      : "Can't reach Glimmer. Check your connection and try again.");
  }
  await throwIfNotOk(res);
  return res;
}

const RETRY_DELAYS = [500, 2000];
/** No connection, a restarting server, or our first try is still being handled. */
const WORTH_REPEATING = [0, 409, 502, 503, 504];

/** randomUUID only exists on https and localhost. */
const newKey = () =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join("-");

export async function apiRequest(method: string, url: string, data?: unknown): Promise<Response> {
  const headers: Record<string, string> = {};
  if (data !== undefined) headers["Content-Type"] = "application/json";
  // The server handles each key once, so a POST whose answer got lost can be
  // sent again without, say, posting a chat message twice.
  const repeatable = method === "POST" && !/^\/api\/(login|register|logout|contact|password)\b/.test(url);
  if (repeatable) headers["Idempotency-Key"] = newKey();

  for (let attempt = 0; ; attempt++) {
    try {
      return await request(url, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
    } catch (error) {
      const again = repeatable && attempt < RETRY_DELAYS.length
        && error instanceof ApiError && WORTH_REPEATING.includes(error.status);
      if (!again) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS[attempt]));
    }
  }
}

/** Fetches the URL made by joining the query key with "/". */
const fetchKey: QueryFunction = async ({ queryKey }) =>
  (await request(queryKey.join("/"), {})).json();

export const USER_KEY = ["/api/user"];

export async function fetchUser() {
  try {
    return await (await request(USER_KEY[0], {})).json();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    // The session ended: show the login page instead of a broken one.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        queryClient.setQueryData(USER_KEY, null);
      }
    },
  }),
  defaultOptions: {
    queries: {
      queryFn: fetchKey,
      staleTime: 30_000,
      retry: (failures, error) =>
        failures < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
    },
    mutations: { retry: false },
  },
});

import { createHash } from "crypto";
import { isTest } from "./env";
import { logError } from "./log";

const RANGE_URL = "https://api.pwnedpasswords.com/range/";

/**
 * Whether a password is known from a data leak at another website. Only the
 * first 5 of 40 signs of its hash are sent, which fit thousands of passwords,
 * so the service never learns which one was asked about.
 */
export async function isLeaked(password: string): Promise<boolean> {
  if (isTest) return password === "Known-Leak-77";
  const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const res = await fetch(RANGE_URL + hash.slice(0, 5), {
      headers: { "Add-Padding": "true", "User-Agent": "password-check" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    // Lines look like "<rest of the hash>:<how often>". Padding has a count of 0.
    return (await res.text()).split("\n").some((line) => {
      const [rest, count] = line.trim().split(":");
      return rest === hash.slice(5) && Number(count) > 0;
    });
  } catch (error) {
    // The other rules still hold, so nobody is locked out while the service is down.
    logError("Could not check for leaked passwords", error);
    return false;
  }
}

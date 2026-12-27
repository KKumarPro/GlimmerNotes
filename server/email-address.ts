import { Resolver } from "dns/promises";
import { isTest } from "./env";
import { HttpError } from "./http";
import { log, logError } from "./log";

/** Kept up to date by volunteers and free for everyone (CC0). It is only read, never sent anything. */
const LIST_URL = "https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf";
const SMALLEST_LIST = 1000;
const LARGEST_LIST = 5_000_000;

/** Used until the full list has been loaded, and when it can't be. */
const THROWAWAY = [
  "10minutemail.com", "10minutemail.net", "20minutemail.com", "33mail.com", "anonaddy.me", "burnermail.io", "byom.de",
  "cock.li", "discard.email", "dispostable.com", "dropmail.me", "emailondeck.com", "fakeinbox.com", "fakemail.net",
  "getairmail.com", "getnada.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com",
  "harakirimail.com", "inboxbear.com", "inboxkitten.com", "mail-temp.com", "mail.tm", "mailcatch.com", "maildrop.cc",
  "mailinator.com", "mailnesia.com", "mailpoof.com", "mailsac.com", "mintemail.com", "moakt.com", "mohmal.com", "mytemp.email",
  "nada.email", "sharklasers.com", "spam4.me", "spamgourmet.com", "temp-mail.io", "temp-mail.org", "tempail.com", "tempinbox.com",
  "tempmail.com", "tempmail.net", "tempmailo.com", "tempr.email", "throwawaymail.com", "trash-mail.com", "trashmail.com",
  "trashmail.de", "trbvm.com", "yopmail.com", "yopmail.fr", "yopmail.net",
];

/** Never blocked, whatever happens to the list. */
const TRUSTED = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "yahoo.in", "yahoo.co.in",
  "yahoo.co.uk", "ymail.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "gmx.com", "gmx.de", "gmx.net",
  "zoho.com", "zohomail.in", "rediffmail.com", "web.de", "mail.com", "fastmail.com",
]);

const TYPOS: Record<string, string> = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gmal.com": "gmail.com", "gmil.com": "gmail.com",
  "gnail.com": "gmail.com", "gmaill.com": "gmail.com", "gmail.co": "gmail.com", "gmail.con": "gmail.com", "gmail.cm": "gmail.com",
  "gmail.in": "gmail.com", "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yahoo.con": "yahoo.com", "hotmial.com": "hotmail.com",
  "hotmal.com": "hotmail.com", "hotmail.con": "hotmail.com", "outlok.com": "outlook.com", "outlook.con": "outlook.com",
  "iclod.com": "icloud.com", "icloud.con": "icloud.com",
};

let throwaway = new Set(THROWAWAY);

/** Loads the current list. New throwaway services appear all the time. */
export async function refreshThrowawayList(): Promise<void> {
  if (isTest) return;
  try {
    const res = await fetch(LIST_URL, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Status ${res.status}`);
    const text = await res.text();
    const domains = text.length > LARGEST_LIST ? [] : text.split("\n").map((line) => line.trim().toLowerCase())
      .filter((line) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(line));
    if (domains.length < SMALLEST_LIST) throw new Error("That doesn't look like the list");
    throwaway = new Set([...THROWAWAY, ...domains]);
    log("Loaded the list of throwaway email services", { domains: throwaway.size });
  } catch (error) {
    logError("Could not load the list of throwaway email services", error);
  }
}

/** Also finds mail.example.com when example.com is on the list. */
function isThrowaway(domain: string): boolean {
  const parts = domain.split(".");
  return parts.some((_, i) => i < parts.length - 1 && throwaway.has(parts.slice(i).join(".")));
}

const resolver = new Resolver({ timeout: 2500, tries: 2 });

/** The mail servers of a domain. The tests replace this, so they don't need the internet. */
export const mailServers = {
  find: async (domain: string): Promise<string[]> => (await resolver.resolveMx(domain)).map(({ exchange }) => exchange),
};

export const normalEmail = (email: string) => email.trim().toLowerCase();

/** Rejects addresses that can't belong to someone who wants to be reached. The code that is sent later proves the rest. */
export async function checkEmailAddress(email: string): Promise<void> {
  const domain = normalEmail(email).split("@").pop()!;
  if (TYPOS[domain]) throw new HttpError(400, `Did you mean ${TYPOS[domain]}? "${domain}" looks like a typing mistake.`);
  if (TRUSTED.has(domain)) return;
  const refuse = () => new HttpError(400, "Temporary email addresses can't be used here. Please use your own email address.");
  if (isThrowaway(domain)) throw refuse();

  let servers: string[];
  try {
    servers = (await mailServers.find(domain)).map((server) => server.toLowerCase().replace(/\.$/, "")).filter(Boolean);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    // Only "there is nothing" counts. A slow name server must not keep anyone out.
    if (code !== "ENOTFOUND" && code !== "ENODATA") return;
    servers = [];
  }
  if (servers.length === 0) throw new HttpError(400, `"${domain}" can't receive email. Please check your address.`);
  // Throwaway services keep adding new names, but those often lead to the same servers.
  if (servers.some(isThrowaway)) throw refuse();
}

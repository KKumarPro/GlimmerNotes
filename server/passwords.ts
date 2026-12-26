import { hash, verify } from "@node-rs/argon2";
import { scrypt, timingSafeEqual } from "crypto";
import { promisify } from "util";

const scryptAsync = promisify(scrypt);

/** Argon2id, the library's default algorithm. */
export const hashPassword = (password: string) => hash(password);

/** Hashes made before the move to Argon2id look like "<hex>.<salt>". */
export const isLegacyHash = (stored: string) => !stored.startsWith("$argon2");

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!isLegacyHash(stored)) return verify(stored, password);
  const [hashed, salt] = stored.split(".");
  if (!hashed || !salt) return false;
  const expected = Buffer.from(hashed, "hex");
  const supplied = (await scryptAsync(password, salt, 64)) as Buffer;
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

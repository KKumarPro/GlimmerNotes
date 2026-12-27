import { createHmac, randomBytes, randomInt, timingSafeEqual } from "crypto";
import type { EmailCode } from "@shared/schema";
import { env } from "./env";
import { HttpError } from "./http";
import { logError } from "./log";
import { sendMail } from "./mail";
import { storage } from "./storage";

export const CODE_MINUTES = 15;
const RESEND_SECONDS = 60;
export const MOST_TRIES = 5;

/** With 5 tries, 6 digits can't be guessed. The database only holds a fingerprint of the code. */
const fingerprint = (id: string, code: string) => createHmac("sha256", env.sessionSecret).update(`${id}:${code}`).digest("hex");

const MAILS: Record<EmailCode["purpose"], (username?: string) => { subject: string; lines: string[] }> = {
  signup: () => ({
    subject: "Your Glimmer code",
    lines: ["Welcome! Enter this code to finish creating your account.", "If you didn't sign up for Glimmer, you can ignore this email."],
  }),
  email: () => ({
    subject: "Confirm your email for Glimmer",
    lines: ["Enter this code to confirm that this email address is yours.", "If this wasn't you, you can ignore this email."],
  }),
  reset: (username) => ({
    subject: "Reset your Glimmer password",
    lines: [
      "Enter this code to choose a new password.", `Your username is ${username}.`,
      "If this wasn't you, you can ignore this email. Your password stays the same. Never give this code to anyone.",
    ],
  }),
};

type NewCode = Pick<EmailCode, "purpose" | "email" | "data">;

export const newCodeId = () => randomBytes(18).toString("base64url");

/** Emails a new code. The returned id belongs to the browser that asked, so the code alone is of no use to anyone. */
export async function sendCode(values: NewCode, id = newCodeId()): Promise<string> {
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await storage.saveEmailCode({
    ...values, id, codeHash: fingerprint(id, code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
  });
  const { subject, lines } = MAILS[values.purpose](values.data?.username);
  try {
    await sendMail({ to: values.email, subject, code, lines: [...lines, `The code works for ${CODE_MINUTES} minutes.`] });
  } catch (error) {
    logError("Could not send an email", error);
    await storage.deleteEmailCode(id);
    throw new HttpError(503, "We couldn't send the email right now. Please try again in a few minutes.");
  }
  return id;
}

export async function resendCode(id: string, purpose: EmailCode["purpose"]): Promise<void> {
  const entry = await storage.getEmailCode(id);
  if (!entry || entry.purpose !== purpose) throw new HttpError(400, "Please start again.");
  const wait = Math.ceil(RESEND_SECONDS - (Date.now() - entry.createdAt.getTime()) / 1000);
  if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before asking for another code.`);
  await sendCode(entry, id);
}

/** Checks a code and gives back what it was for. Each try counts, and a code works once. */
export async function useCode(id: string, purpose: EmailCode["purpose"], code: string, email?: string): Promise<EmailCode> {
  const entry = await storage.countCodeTry(id, purpose, MOST_TRIES);
  const wrong = new HttpError(400, "That code isn't right, or it's too old. Please check it or ask for a new one.");
  if (!entry || (email && entry.email !== email)) throw wrong;
  if (!timingSafeEqual(Buffer.from(entry.codeHash), Buffer.from(fingerprint(id, code)))) throw wrong;
  // Two requests at once: only the one that removes the code goes on.
  if (!(await storage.deleteEmailCode(id))) throw wrong;
  return entry;
}

import { env, isProduction, isTest } from "./env";
import { log } from "./log";

export interface Mail {
  to: string;
  subject: string;
  /** Short paragraphs of plain text. */
  lines: string[];
  code: string;
}

/** Emails that the tests would have sent. */
export const outbox: Mail[] = [];
/** Lets the tests see what happens while the mail service is down. */
export const mailService = { down: false };

/** Without a mail service, development prints codes instead, and production can't send any. */
export const canSendMail = () => Boolean(env.brevoApiKey && env.mailFrom) || !isProduction;

const escape = (text: string) => text.replace(/[&<>"]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[sign]!);

const html = ({ lines, code }: Mail) => `<!doctype html>
<html lang="en"><body style="margin:0;padding:32px 16px;background:#0f0a24;font-family:Arial,sans-serif">
<div style="max-width:440px;margin:auto;background:#1d1445;border-radius:16px;padding:32px;color:#f4f0ff;text-align:center">
<p style="font-size:24px;font-weight:bold;margin:0 0 20px;color:#c4b5fd">✨ Glimmer</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 20px">${escape(lines[0])}</p>
<p style="font-size:34px;font-weight:bold;letter-spacing:8px;background:#0f0a24;border-radius:12px;padding:16px 8px 16px 16px;margin:0 0 20px">${code}</p>
${lines.slice(1).map((line) => `<p style="font-size:14px;line-height:1.5;color:#b9aee0;margin:0 0 10px">${escape(line)}</p>`).join("\n")}
</div></body></html>`;

/** Sends an email through Brevo. It uses the web, because hosts often block mail ports. */
export async function sendMail(mail: Mail): Promise<void> {
  if (isTest) {
    if (mailService.down) throw new Error("The mail service is down");
    outbox.push(mail);
    return;
  }
  if (!env.brevoApiKey || !env.mailFrom) {
    if (isProduction) throw new Error("BREVO_API_KEY and MAIL_FROM are not set");
    log(`Email to ${mail.to}: ${mail.subject}. Code: ${mail.code}`);
    return;
  }
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "api-key": env.brevoApiKey },
    body: JSON.stringify({
      sender: { name: "Glimmer", email: env.mailFrom },
      to: [{ email: mail.to }],
      subject: mail.subject,
      htmlContent: html(mail),
      textContent: [mail.lines[0], mail.code, ...mail.lines.slice(1)].join("\n\n"),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Brevo answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

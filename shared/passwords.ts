/** Words and rows of keys that people choose first, and that attackers try first. */
const EASY = [
  "password", "passw0rd", "p@ssw0rd", "qwerty", "asdf", "zxcv", "letmein", "welcome", "iloveyou", "admin", "login",
  "monkey", "dragon", "football", "cricket", "krishna", "india", "glimmer", "nuvari",
];

const ROWS = ["abcdefghijklmnopqrstuvwxyz", "01234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"];

/** Whether four signs in a row follow the alphabet, the numbers or the keyboard, in either direction. */
function hasRow(password: string): boolean {
  for (let i = 0; i + 4 <= password.length; i++) {
    const part = password.slice(i, i + 4);
    const reversed = [...part].reverse().join("");
    if (ROWS.some((row) => row.includes(part) || row.includes(reversed))) return true;
  }
  return false;
}

export const PASSWORD_LENGTH = 10;

/**
 * What a strong password needs, and which of it is already there. `about` is
 * what others know about the person, such as their name and email address.
 */
export function passwordRules(password: string, about?: string[]): { label: string; ok: boolean }[] {
  const lower = password.toLowerCase();
  const personal = (about ?? [])
    .flatMap((text) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u))
    .filter((word) => word.length >= 4);
  const easy = EASY.some((word) => lower.includes(word)) || hasRow(lower) || /(.)\1\1/u.test(lower);
  return [
    { label: `At least ${PASSWORD_LENGTH} characters`, ok: password.length >= PASSWORD_LENGTH },
    { label: "Small and capital letters", ok: /\p{Ll}/u.test(password) && /\p{Lu}/u.test(password) },
    { label: "A number", ok: /\p{N}/u.test(password) },
    { label: "A symbol, such as ! ? # or _", ok: /[^\p{L}\p{N}\s]/u.test(password) },
    { label: "Nothing easy, such as 1234, qwerty, aaa or \"password\"", ok: password !== "" && !easy },
    // Nobody has to be told about a rule that can't be checked.
    ...(about ? [{ label: "Not your name, username or email", ok: password !== "" && !personal.some((word) => lower.includes(word)) }] : []),
  ];
}

export const passwordProblem = (password: string, about?: string[]): string | null => {
  const missing = passwordRules(password, about).find(({ ok }) => !ok);
  return missing ? `Your password isn't strong enough yet. It needs: ${missing.label.toLowerCase()}` : null;
};

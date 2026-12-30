// Imported first by every entry point so .env is loaded before other modules
// read process.env. Real environment variables win over .env values.
// Tests ignore .env, so they can never write to a real database.
export const isTest = process.env.NODE_ENV === "test";
if (!isTest) {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file: fine, the defaults below cover local development.
  }
}

export const isProduction = process.env.NODE_ENV === "production";

function sessionSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (isProduction) {
    throw new Error("SESSION_SECRET must be set in production.");
  }
  return "glimmer-local-development-only";
}

export const env = {
  port: parseInt(process.env.PORT || "5000", 10),
  // Where people open Glimmer, for links in search results and previews. Render sets its own address.
  publicUrl: (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:5000").replace(/\/+$/, ""),
  databaseUrl: isTest ? undefined : process.env.DATABASE_URL,
  sessionSecret: sessionSecret(),
  // Cookies are HTTPS-only in production. COOKIE_SECURE=false allows trying a
  // production build over plain http://localhost.
  cookieSecure: isProduction && process.env.COOKIE_SECURE !== "false",
  // Tests never call the real AI services.
  groqApiKey: isTest ? undefined : process.env.GROQ_API_KEY,
  groqModel: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  groqFallbackModel: process.env.GROQ_FALLBACK_MODEL || "openai/gpt-oss-20b",
  geminiApiKey: isTest ? undefined
    : process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  brevoApiKey: isTest ? undefined : process.env.BREVO_API_KEY,
  mailFrom: process.env.MAIL_FROM,
};

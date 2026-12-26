const DEFAULT_PROD_BASE_URL = "https://www.eventfoldstudio.com";
const PROD_HOST_PATTERNS = ["eventfoldstudio.com", "eventfold.vercel.app"];

/**
 * Returns true only when staging mode is explicitly opted in via APP_ENV=staging or STAGING_MODE=true.
 */
export function isStagingMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.APP_ENV === "staging" || env.STAGING_MODE === "true";
}

/**
 * Returns the public base URL for links in emails and notifications.
 * Outside staging, preserves defaultProdUrl verbatim without reading APP_BASE_URL/PUBLIC_APP_URL.
 * In staging mode, requires an explicit non-production APP_BASE_URL/PUBLIC_APP_URL.
 */
export function getPublicAppBaseUrl(
  env: NodeJS.ProcessEnv = process.env,
  defaultProdUrl: string = DEFAULT_PROD_BASE_URL
): string {
  if (!isStagingMode(env)) {
    return defaultProdUrl;
  }
  const configured = (env.APP_BASE_URL || env.PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (!configured) {
    throw new Error("Staging requires an explicit APP_BASE_URL (or PUBLIC_APP_URL) that is not a production domain.");
  }
  const lower = configured.toLowerCase();
  if (PROD_HOST_PATTERNS.some((host) => lower.includes(host))) {
    throw new Error(`Staging APP_BASE_URL cannot point to production domain (${configured}).`);
  }
  return configured;
}

/**
 * Non-throwing helper for email/notification templates.
 * Outside staging, preserves defaultProdUrl verbatim (including host differences like www vs apex).
 * In staging mode, refuses to emit production EventFold domains and falls back to localhost if unset.
 */
export function getSafeTemplateBaseUrl(
  defaultProdUrl: string = DEFAULT_PROD_BASE_URL,
  env: NodeJS.ProcessEnv = process.env
): string {
  if (!isStagingMode(env)) {
    return defaultProdUrl;
  }
  const configured = (env.APP_BASE_URL || env.PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (!configured) return "http://localhost:5000";
  const lower = configured.toLowerCase();
  if (PROD_HOST_PATTERNS.some((host) => lower.includes(host))) {
    throw new Error(`Staging APP_BASE_URL cannot point to production domain (${configured}).`);
  }
  return configured;
}

/**
 * Requires an explicit non-default SESSION_SECRET in staging mode; preserves legacy fallback outside staging.
 */
export function getSessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = (env.SESSION_SECRET || "").trim();
  if (!isStagingMode(env)) {
    return secret || "eventfold-secret-key";
  }
  if (!secret || secret === "eventfold-secret-key") {
    throw new Error("Staging requires an explicit non-default SESSION_SECRET.");
  }
  return secret;
}

export function isStagingEmailBlocked(env: NodeJS.ProcessEnv = process.env): boolean {
  return isStagingMode(env);
}

export function isStagingNotificationsBlocked(env: NodeJS.ProcessEnv = process.env): boolean {
  return isStagingMode(env);
}

export function getStagingCronBlock(
  env: NodeJS.ProcessEnv = process.env
): { status: number; error: string } | null {
  if (!isStagingMode(env)) return null;
  return { status: 403, error: "Cron cleanup and notifications are disabled in staging." };
}

export function getPaymentGatewayBlockError(env: NodeJS.ProcessEnv = process.env): string | null {
  if (!isStagingMode(env)) return null;
  return "Payments are disabled in staging.";
}

export function getRazorpayWebhookSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = (env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  if (!isStagingMode(env)) {
    return secret || "razorpay_secret";
  }
  if (!secret || secret === "razorpay_secret") {
    return null;
  }
  return secret;
}


/** Fail closed before connecting to any database from staging. */
export function assertStagingDatabaseUrl(url: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!isStagingMode(env)) return;
  const endpoint = env.STAGING_NEON_ENDPOINT_ID?.trim();
  if (!endpoint || !/^ep-[a-z0-9-]+$/.test(endpoint)) {
    throw new Error("Staging requires a valid STAGING_NEON_ENDPOINT_ID.");
  }
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error("Invalid staging database URL."); }
  const label = parsed.hostname.split(".")[0];
  if (!["postgres:", "postgresql:"].includes(parsed.protocol) ||
      !parsed.hostname.endsWith(".neon.tech") ||
      (label !== endpoint && label !== endpoint + "-pooler")) {
    throw new Error("Database URL is not the configured staging Neon endpoint.");
  }
}

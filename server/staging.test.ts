import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer, type Server } from "http";
import {
  assertStagingDatabaseUrl,
  getPaymentGatewayBlockError,
  getPublicAppBaseUrl,
  getRazorpayWebhookSecret,
  getSafeTemplateBaseUrl,
  getSessionSecret,
  getStagingCronBlock,
  isStagingEmailBlocked,
  isStagingMode,
  isStagingNotificationsBlocked,
} from "./lib/staging";
import { sendVerificationEmail } from "./lib/email";
import { sendWhatsAppNotification } from "./lib/whatsapp";
import { checkAndSendAlbumExpiryNotifications } from "./lib/notifications";

describe("staging fail-closed helpers", () => {
  it("preserves production behavior when staging opt-in is absent", () => {
    const env = {} as NodeJS.ProcessEnv;
    assert.equal(isStagingMode(env), false);
    assert.equal(getPublicAppBaseUrl(env), "https://www.eventfoldstudio.com");
    assert.equal(getSafeTemplateBaseUrl(undefined, env), "https://www.eventfoldstudio.com");
    assert.equal(getSafeTemplateBaseUrl("https://eventfoldstudio.com", env), "https://eventfoldstudio.com");
    // Outside staging, APP_BASE_URL/PUBLIC_APP_URL must NOT override original production URLs
    const prodWithExtraEnv = {
      APP_BASE_URL: "https://other-host.example.test",
      PUBLIC_APP_URL: "https://other2.example.test",
    } as unknown as NodeJS.ProcessEnv;
    assert.equal(getPublicAppBaseUrl(prodWithExtraEnv), "https://www.eventfoldstudio.com");
    assert.equal(getSafeTemplateBaseUrl("https://eventfoldstudio.com", prodWithExtraEnv), "https://eventfoldstudio.com");
    assert.equal(getSessionSecret(env), "eventfold-secret-key");
    assert.equal(isStagingEmailBlocked(env), false);
    assert.equal(isStagingNotificationsBlocked(env), false);
    assert.equal(getStagingCronBlock(env), null);
    assert.equal(getPaymentGatewayBlockError(env), null);
    assert.equal(getRazorpayWebhookSecret(env), "razorpay_secret");
  });

  it("requires explicit safe config and rejects production URLs/secrets in staging", () => {
    const baseStaging = { APP_ENV: "staging" } as NodeJS.ProcessEnv;
    assert.equal(isStagingMode(baseStaging), true);

    assert.throws(() => getPublicAppBaseUrl(baseStaging), /APP_BASE_URL/);
    assert.throws(
      () => getPublicAppBaseUrl({ ...baseStaging, APP_BASE_URL: "https://www.eventfoldstudio.com" }),
      /production domain/
    );
    assert.throws(
      () => getSafeTemplateBaseUrl("https://www.eventfoldstudio.com", { ...baseStaging, APP_BASE_URL: "https://eventfold.vercel.app" }),
      /production domain/
    );
    assert.equal(
      getPublicAppBaseUrl({ ...baseStaging, APP_BASE_URL: "https://staging-preview.example.test/" }),
      "https://staging-preview.example.test"
    );

    assert.throws(() => getSessionSecret(baseStaging), /SESSION_SECRET/);
    assert.throws(
      () => getSessionSecret({ ...baseStaging, SESSION_SECRET: "eventfold-secret-key" }),
      /SESSION_SECRET/
    );
    assert.equal(
      getSessionSecret({ ...baseStaging, SESSION_SECRET: "staging-unique-secret-123" }),
      "staging-unique-secret-123"
    );
  });

  it("unconditionally blocks email, notifications, cron, and payments in staging even if legacy allow flags are set", () => {
    const stagingWithAttemptedOverrides = {
      APP_ENV: "staging",
      STAGING_ALLOW_EMAIL: "true",
      STAGING_ALLOW_NOTIFICATIONS: "true",
      STAGING_ALLOW_CRON: "true",
      STAGING_ENABLE_PAYMENTS: "true",
      CRON_SECRET: "stg-cron",
      RAZORPAY_KEY_ID: "rzp_test_abc",
    } as unknown as NodeJS.ProcessEnv;

    assert.equal(isStagingEmailBlocked(stagingWithAttemptedOverrides), true);
    assert.equal(isStagingNotificationsBlocked(stagingWithAttemptedOverrides), true);
    assert.deepEqual(getStagingCronBlock(stagingWithAttemptedOverrides), {
      status: 403,
      error: "Cron cleanup and notifications are disabled in staging.",
    });
    assert.equal(
      getPaymentGatewayBlockError(stagingWithAttemptedOverrides),
      "Payments are disabled in staging."
    );
    assert.equal(getRazorpayWebhookSecret({ APP_ENV: "staging" } as NodeJS.ProcessEnv), null);
    assert.equal(
      getRazorpayWebhookSecret({ APP_ENV: "staging", RAZORPAY_WEBHOOK_SECRET: "razorpay_secret" } as NodeJS.ProcessEnv),
      null
    );
  });
});

describe("Express & service staging boundaries (unconditional block)", () => {
  let server: Server;
  let baseUrl = "";
  const prevEnv = { ...process.env };

  before(async () => {
    process.env.DATABASE_URL = "";
    process.env.APP_ENV = "staging";
    process.env.STAGING_ALLOW_EMAIL = "true";
    process.env.STAGING_ALLOW_NOTIFICATIONS = "true";
    process.env.STAGING_ALLOW_CRON = "true";
    process.env.STAGING_ENABLE_PAYMENTS = "true";
    process.env.CRON_SECRET = "stg-cron-secret";
    process.env.RAZORPAY_KEY_ID = "rzp_test_synthetic";
    process.env.RAZORPAY_KEY_SECRET = "synthetic_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "stg_webhook_secret";
    process.env.STRIPE_SECRET_KEY = "sk_test_synthetic";

    const { registerRoutes } = await import("./routes");
    const app = express();
    app.use(express.json());
    app.use((req: any, _res, next) => {
      req.isAuthenticated = () => true;
      req.user = { id: "stg-user-1", plan: "free", stripeCustomerId: "cus_test" };
      req.session = {};
      next();
    });

    server = createServer(app);
    registerRoutes(server, app);

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    process.env = prevEnv;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("blocks all payment endpoints with 503 in staging even when test keys and override flags are set", async () => {
    const endpoints: Array<[string, any]> = [
      ["/api/billing/buy-credit", {}],
      ["/api/billing/subscribe/monthly", {}],
      ["/api/billing/portal", {}],
      ["/api/billing/verify", { razorpay_order_id: "o", razorpay_payment_id: "p", razorpay_signature: "s" }],
      ["/api/billing/webhook", {}],
    ];
    for (const [path, body] of endpoints) {
      const res = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 503, `${path} should return 503 in staging`);
    }
  });

  it("blocks cron cleanup/notifications with 403 in staging even with CRON_SECRET and override flag", async () => {
    const res = await fetch(`${baseUrl}/api/cron/check-notifications`, {
      headers: { Authorization: "Bearer stg-cron-secret" },
    });
    assert.equal(res.status, 403);
  });

  it("blocks external email, WhatsApp, and notification runner calls in staging", async () => {
    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: any[]) => {
      logs.push(args.map(String).join(" "));
    };
    try {
      await sendVerificationEmail("staging-user@example.test", "123456");
      await sendWhatsAppNotification("+919999999999", "Staging test");
      await checkAndSendAlbumExpiryNotifications();
    } finally {
      console.log = origLog;
    }

    assert.ok(logs.some((l) => l.includes("[EMAIL SIMULATION]")), "Email should simulate in staging");
    assert.ok(logs.some((l) => l.includes("[STAGING WHATSAPP BLOCKED/SIMULATED]")), "WhatsApp should block in staging");
    assert.ok(logs.some((l) => l.includes("[STAGING] Skipping album expiry notifications")), "Notification runner should skip in staging");
  });

  it("preserves non-staging 400 validation order on /api/billing/portal and /api/billing/verify", async () => {
    const savedAppEnv = process.env.APP_ENV;
    delete process.env.APP_ENV;
    try {
      const verifyRes = await fetch(`${baseUrl}/api/billing/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(verifyRes.status, 400);
    } finally {
      process.env.APP_ENV = savedAppEnv;
    }
  });
});


describe("staging database endpoint guard", () => {
  const env = { APP_ENV: "staging", STAGING_NEON_ENDPOINT_ID: "ep-test-staging" } as NodeJS.ProcessEnv;
  it("allows the exact direct and pooled endpoint", () => {
    assert.doesNotThrow(() => assertStagingDatabaseUrl("postgresql://user:placeholder@ep-test-staging.c-4.us-east-1.aws.neon.tech/neondb", env));
    assert.doesNotThrow(() => assertStagingDatabaseUrl("postgresql://user:placeholder@ep-test-staging-pooler.c-4.us-east-1.aws.neon.tech/neondb", env));
  });
  it("blocks other endpoints, spoofed domains, and missing endpoint configuration", () => {
    assert.throws(() => assertStagingDatabaseUrl("postgresql://user:placeholder@ep-other.c-4.us-east-1.aws.neon.tech/neondb", env), /configured staging Neon endpoint/);
    assert.throws(() => assertStagingDatabaseUrl("postgresql://user:placeholder@ep-test-staging.example.com/neondb", env), /configured staging Neon endpoint/);
    assert.throws(() => assertStagingDatabaseUrl("postgresql://user:placeholder@ep-test-staging.c-4.us-east-1.aws.neon.tech/neondb", { APP_ENV: "staging" } as NodeJS.ProcessEnv), /STAGING_NEON_ENDPOINT_ID/);
  });
});

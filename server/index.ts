import "dotenv/config";
import { isStagingMode } from "./lib/staging";

import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupAuth } from "./auth";
import { serveStatic } from "./static";
import { createServer } from "http";

const app = express();
const httpServer = createServer(app);

import { db } from "./db";
import { sql } from "drizzle-orm";

const migrationPromise = (async () => {
  if (isStagingMode()) {
    console.log("Staging: startup migrations and subscription sweep disabled.");
    return;
  }
  try {
    console.log("Running auto-migrations...");
    await db.execute(sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_active_at" timestamp;`);
    await db.execute(sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "sub_near_expiry_notification_sent" integer DEFAULT 0 NOT NULL;`);
    await db.execute(sql`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "sub_expired_notification_sent" integer DEFAULT 0 NOT NULL;`);
    await db.execute(sql`ALTER TABLE "albums" ADD COLUMN IF NOT EXISTS "near_expiry_notification_sent" integer DEFAULT 0 NOT NULL;`);
    await db.execute(sql`ALTER TABLE "albums" ADD COLUMN IF NOT EXISTS "expiry_notification_sent" integer DEFAULT 0 NOT NULL;`);
    await db.execute(sql`ALTER TABLE "albums" ADD COLUMN IF NOT EXISTS "sheet_size" varchar(20) DEFAULT '12x36' NOT NULL;`);
    await db.execute(sql`ALTER TABLE "albums" ADD COLUMN IF NOT EXISTS "sheet_custom_width" integer;`);
    await db.execute(sql`ALTER TABLE "albums" ADD COLUMN IF NOT EXISTS "sheet_custom_height" integer;`);
    await db.execute(sql`ALTER TABLE "albums" ADD COLUMN IF NOT EXISTS "sheet_custom_mode" varchar(10) DEFAULT 'page';`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "studio_slug" text;`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "studio_bio" text;`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "studio_tagline" text;`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "studio_location" text;`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "studio_instagram" text;`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "studio_youtube" text;`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "studio_website" text;`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "studio_cover_url" text;`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "creator_type" varchar(20);`);
    await db.execute(sql`ALTER TABLE "settings" ADD COLUMN IF NOT EXISTS "is_directory_listed" integer DEFAULT 0 NOT NULL;`);
    await db.execute(sql`ALTER TABLE "settings" ALTER COLUMN "is_directory_listed" SET DEFAULT 0;`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS "settings_studio_slug_unique" ON "settings" ("studio_slug");`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "broadcasts" (
          "id" serial PRIMARY KEY NOT NULL,
          "message" text NOT NULL,
          "type" text DEFAULT 'info' NOT NULL,
          "is_active" integer DEFAULT 1 NOT NULL,
          "created_at" timestamp DEFAULT now()
      );
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "payments" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "order_id" varchar(100) UNIQUE NOT NULL,
          "payment_id" varchar(100),
          "user_id" varchar REFERENCES "users"("id") ON DELETE CASCADE,
          "type" varchar(50) NOT NULL,
          "plan" varchar(50),
          "amount" integer DEFAULT 0 NOT NULL,
          "status" varchar(20) DEFAULT 'captured' NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
      );
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "selection_projects" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "user_id" varchar NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "title" text NOT NULL,
          "client_name" text,
          "client_whatsapp" text,
          "pin_code" text,
          "max_selections" integer,
          "status" varchar(20) DEFAULT 'active' NOT NULL,
          "finalized_at" timestamp,
          "created_at" timestamp DEFAULT now() NOT NULL
      );
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS "selection_photos" (
          "id" varchar PRIMARY KEY DEFAULT gen_random_uuid(),
          "project_id" varchar NOT NULL REFERENCES "selection_projects"("id") ON DELETE CASCADE,
          "folder_name" text DEFAULT 'All Photos' NOT NULL,
          "original_filename" text NOT NULL,
          "file_path" text NOT NULL,
          "is_selected" integer DEFAULT 0 NOT NULL,
          "client_note" text,
          "order_index" integer DEFAULT 0 NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
      );
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS "selection_project_folder_idx" ON "selection_photos" ("project_id", "folder_name");`);
    await db.execute(sql`ALTER TABLE "selection_projects" ADD COLUMN IF NOT EXISTS "previews_expire_at" timestamp;`);
    await db.execute(sql`ALTER TABLE "selection_projects" ADD COLUMN IF NOT EXISTS "previews_cleared_at" timestamp;`);
    await db.execute(sql`
      UPDATE "selection_projects"
      SET "previews_expire_at" = CASE
        WHEN "status" = 'finalized' THEN COALESCE("finalized_at", "created_at") + INTERVAL '7 days'
        ELSE "created_at" + INTERVAL '7 days'
      END
      WHERE "previews_expire_at" IS NULL;
    `);
    await db.execute(sql`
      UPDATE "users"
      SET "plan" = 'free'
      WHERE "plan" != 'free'
        AND "subscription_expires_at" IS NOT NULL
        AND "subscription_expires_at" < NOW();
    `);
    console.log("Auto-migrations complete & expired subscriptions downgraded.");
  } catch (err: any) {
    console.error("Auto-migration failed (this is usually fine if columns exist):", err.message);
  }
})();

// Ensure auto-migrations finish before any API request queries new columns on cold start
app.use('/api', async (_req, _res, next) => {
  await migrationPromise;
  next();
});

// MIDDLEWARE (JSON Body Parser MUST be before setupAuth for passport-local to work)
app.use(
  express.json({
    limit: '30mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false, limit: '20mb' }));

try {
  log("Initializing Authentication system...");
  setupAuth(app);
} catch (e) {
  log(`Auth Initialization Critical failure: ${e instanceof Error ? e.message : String(e)}`, "error");
}

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      log(logLine);
    }
  });

  next();
});

// Register routes synchronously
try {
  log("Registering API routes...");
  registerRoutes(httpServer, app);
  log("API Routes registered successfully.");
} catch (e) {
  log(`Route Registration Crash: ${e instanceof Error ? (e.stack || e.message) : String(e)}`, "error");
}

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status || err.statusCode || 500;
  const message = err.message || "Internal Server Error. Please contact admin.";
  console.error("EXPRESS ERROR:", err);

  // Don't re-throw — in Vercel serverless, that can cause FUNCTION_INVOCATION_FAILED
  // even after the response is sent
  res.status(status).json({ message });
});

if (process.env.VERCEL) {
  serveStatic(app);
} else {
  serveStatic(app);
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(port, "0.0.0.0", () => {
    log(`serving compiled static assets on port ${port}`);
  })
    .on('error', (err: any) => {
      if (err.code === 'EADDRINUSE') {
        log(`Port ${port} already in use.`, 'warning');
      } else {
        log(`Server error: ${err.message}`);
      }
    });
}

// Background cleanup & notification task (Every hour on non-serverless servers; Vercel uses /api/cron/check-notifications)
import { storage } from "./storage";
import { checkAndSendAlbumExpiryNotifications, checkAndSendSubscriptionExpiryNotifications } from "./lib/notifications";

if (!process.env.VERCEL) {
  // Run initial checks on startup after 10s
  setTimeout(() => {
    log("Running startup checks for subscription expirations & reminders...");
    checkAndSendSubscriptionExpiryNotifications().catch(e => log(`Startup Subscription Notifications Check Failed: ${e.message}`, "error"));
  }, 10000);

  setInterval(() => {
    log("Running background cleanup for expired albums...");
    storage.cleanupExpiredAlbums().catch(e => log(`Cleanup Failed: ${e.message}`, "error"));
    
    log("Running background checks for free trial album expirations...");
    checkAndSendAlbumExpiryNotifications().catch(e => log(`Expiry Notifications Check Failed: ${e.message}`, "error"));

    log("Running background checks for subscription expirations & reminders...");
    checkAndSendSubscriptionExpiryNotifications().catch(e => log(`Subscription Notifications Check Failed: ${e.message}`, "error"));

    log("Running background sweep for expired subscriptions...");
    db.execute(sql`
      UPDATE "users"
      SET "plan" = 'free'
      WHERE "plan" != 'free'
        AND "subscription_expires_at" IS NOT NULL
        AND "subscription_expires_at" < NOW();
    `).catch((e: any) => log(`Subscription Expiration Sweep Failed: ${e.message}`, "error"));
  }, 60 * 60 * 1000);
}

export default app;

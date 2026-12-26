import { eq, asc, desc, lte, and, isNotNull, isNull, sql, inArray, gt, ne } from "drizzle-orm";
import { db, getDb } from "./db";
import express, { type Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import multer from "multer";
import path from "path";
import fs from "fs";
import { insertAlbumSchema, insertFileSchema, users, albums, files, settings, broadcasts, referrals, payments, selectionProjects, selectionPhotos } from "../shared/schema";
import { getPublicSelectionMutationError, isSelectionProjectExpired } from "../shared/selection";
import { ZodError } from "zod";
import Stripe from "stripe";
import Razorpay from "razorpay";
import crypto from "crypto";
import JSZip from "jszip";
import {
  getPaymentGatewayBlockError,
  getRazorpayWebhookSecret,
  getSafeTemplateBaseUrl,
  getStagingCronBlock,
} from "./lib/staging";

let _razorpay: Razorpay | null = null;
const getRazorpay = (): Razorpay | null => {
  if (getPaymentGatewayBlockError()) return null;
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!keyId || !keySecret) return null;
  if (!_razorpay) {
    _razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
  }
  return _razorpay;
};

let _stripe: Stripe | null = null;
const getStripe = () => {
  if (!_stripe) {
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "", {
      // Use standard API version to avoid preview-only crashes
      // @ts-ignore
      apiVersion: "2024-12-18.acacia",
    });
  }
  return _stripe;
};

const stripe = new Proxy({}, {
  get: (_target, prop) => {
    return (getStripe() as any)[prop];
  }
}) as Stripe;

// Use /tmp for uploads on Vercel, as the rest of the filesystem is read-only
const uploadDir = path.join(process.platform === 'win32' ? process.cwd() : '/tmp', "uploads");
if (!fs.existsSync(uploadDir)) {
  try {
    fs.mkdirSync(uploadDir, { recursive: true });
  } catch (e) {
    console.error("Warning: Could not create upload directory:", e);
  }
}

// ☁️ Smart Cloudinary Manager — Auto-rotates between multiple free accounts
// Silently switches accounts when one hits quota limit (>80% usage)
// ☁️ Smart Cloudinary Manager — Auto-rotates between multiple free accounts
// Silently switches accounts when one hits quota limit (>80% usage)
import { cloudinaryManager } from "./lib/cloudinary-manager";
import { generatePresignedUrl, uploadBufferToR2, listR2BucketStats, extractR2KeyFromUrl, deleteObjectsFromR2, deleteObjectsByUrlsFromR2 } from "./lib/s3-client";

// Use memory storage for Multer (Vercel has no writable disk)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // Increase to 50MB for raw panoramic sheets
});

// Helper to upload buffer — uses CloudinaryManager for auto account rotation
const streamUpload = (buffer: Buffer, options: any = {}) => {
  return cloudinaryManager.uploadBuffer(buffer, {
    folder: "flipbook_albums",
    resource_type: "auto",
    ...options,
  });
};

const ADMIN_EMAILS = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];

function isAdminUser(user: any): boolean {
  return Boolean(user && (user.role === "admin" || ADMIN_EMAILS.includes(user.email)));
}

function sanitizeBranding(branding: any) {
  if (!branding || typeof branding !== "object") return branding;
  const { adminPassword: _adminPassword, ...safeBranding } = branding;
  return safeBranding;
}

function pickDefined(source: any, allowedKeys: readonly string[]) {
  const result: Record<string, any> = {};
  if (!source || typeof source !== "object") return result;
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      result[key] = source[key];
    }
  }
  return result;
}

function slugifyStudioName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

type CreatorType = "studio" | "lab";

function resolveCreatorType(
  explicitType?: string | null,
  plan?: string | null,
  hasLabAlbums?: boolean
): CreatorType {
  if (explicitType === "lab") {
    return "lab";
  }
  if (explicitType === "studio" || explicitType === "photographer") {
    return "studio";
  }
  if ((plan && plan.startsWith("lab_")) || hasLabAlbums) {
    return "lab";
  }
  return "studio";
}

function summarizeFilesByAlbum(fileRows: Array<{ albumId: string; filePath: string; fileType: string }>) {
  const statsByAlbum = new Map<string, { coverUrl: string | null; fileCount: number }>();
  for (const f of fileRows) {
    let entry = statsByAlbum.get(f.albumId);
    if (!entry) {
      entry = { coverUrl: null, fileCount: 0 };
      statsByAlbum.set(f.albumId, entry);
    }
    if (f.fileType === "cover_front" && !entry.coverUrl) {
      entry.coverUrl = f.filePath;
    } else if (f.fileType === "sheet") {
      entry.fileCount++;
    }
  }
  return statsByAlbum;
}

export function registerRoutes(
  httpServer: Server,
  app: Express
) {
  // Get Cloudinary signature for client-side upload (Legacy/Fallback)
  // CloudinaryManager automatically picks the best available account
  app.get("/api/cloudinary-signature", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const timestamp = Math.round(new Date().getTime() / 1000);

      const params: any = {
        timestamp,
        folder: "flipbook_albums",
      };

      if (req.query.eager) {
        params.eager = req.query.eager;
      }

      // Auto-selects best available account
      const signatureData = await cloudinaryManager.getSignature(params);
      res.json(signatureData);
    } catch (e) {
      res.status(500).json({ error: "Failed to generate Cloudinary signature" });
    }
  });

  // Get S3 Presigned URL for direct browser-to-R2 uploads
  app.post("/api/s3-presigned-url", express.json(), async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      
      const { folder = "albums", contentType } = req.body;
      if (!contentType) return res.status(400).json({ error: "Content type is required" });

      const presignedData = await generatePresignedUrl(folder, contentType);
      res.json(presignedData);
    } catch (e: any) {
      console.error("Failed to generate presigned URL:", e);
      res.status(500).json({ error: "Failed to generate presigned URL" });
    }
  });

  // Bulk presigned URL generation — get all upload slots in ONE request
  // This eliminates the per-file server round-trip that was causing slow uploads
  app.post("/api/s3-presigned-urls/bulk", express.json(), async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });

      const { files } = req.body; // [{ folder, contentType }]
      if (!Array.isArray(files) || files.length === 0) {
        return res.status(400).json({ error: "files array is required" });
      }
      if (files.length > 120) {
        return res.status(400).json({ error: "Cannot request more than 120 presigned URLs at once" });
      }

      // Generate all presigned URLs in parallel
      const results = await Promise.all(
        files.map(({ folder = "albums", contentType }: { folder?: string; contentType: string }) =>
          generatePresignedUrl(folder, contentType)
        )
      );

      res.json({ urls: results });
    } catch (e: any) {
      console.error("Failed to generate bulk presigned URLs:", e);
      res.status(500).json({ error: "Failed to generate presigned URLs" });
    }
  });

  // Admin: View all Cloudinary account usage at a glance
  app.get("/api/admin/cloudinary-status", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      if (user.role !== 'admin' && user.email !== 'dilpreetsinghverma@gmail.com') {
        return res.status(403).json({ error: "Admin privilege required" });
      }
      const report = await cloudinaryManager.getStatusReport();
      res.json(report);
    } catch (e: any) {
      res.status(500).json({ error: "Failed to fetch Cloudinary status", details: e.message });
    }
  });

  // Get Business Settings
  app.get("/api/settings", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const reqUser = req.user as any;
      const userId = reqUser.id;
      const s = await storage.getSettings(userId);
      const fallbackSlug = slugifyStudioName(s?.businessName || "");
      const publicProfileSlug = s?.studioSlug || (fallbackSlug.length >= 3 ? fallbackSlug : userId);
      const creatorType = resolveCreatorType(s?.creatorType, reqUser?.plan);
      const isDirectoryListed = s?.isDirectoryListed === 1 ? 1 : 0;
      res.json({ ...s, creatorType, isDirectoryListed, publicProfileSlug });
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch settings" });
    }
  });

  // Get Referral Stats and History
  app.get("/api/referrals/stats", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const userId = (req.user as any).id;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ error: "User not found" });

      const referralsList = await storage.getReferralsByReferrer(userId);
      
      const totalReferred = referralsList.length;
      const pendingCount = referralsList.filter(r => r.status === 'joined').length;
      const verifiedCount = referralsList.filter(r => r.status === 'verified').length;
      const completedCount = referralsList.filter(r => r.status === 'completed').length;
      const rewardedCount = referralsList.filter(r => r.status === 'rewarded').length;

      const nextRewardProgress = completedCount % 2; 
      const totalCreditsEarned = Math.floor(rewardedCount / 2);

      const resolvedReferrals = await Promise.all(referralsList.map(async (r) => {
        const refereeUser = await storage.getUser(r.refereeId);
        return {
          id: r.id,
          email: refereeUser ? refereeUser.email : 'Unknown',
          name: refereeUser ? (refereeUser.name || refereeUser.email.split('@')[0]) : 'User Joined',
          status: r.status,
          createdAt: r.createdAt
        };
      }));

      res.json({
        success: true,
        referralCode: user.referralCode || '',
        totalReferred,
        pendingCount,
        verifiedCount,
        completedCount,
        rewardedCount,
        nextRewardProgress,
        totalCreditsEarned,
        referrals: resolvedReferrals
      });
    } catch (e: any) {
      console.error("Failed to fetch referral stats:", e);
      res.status(500).json({ error: "Failed to fetch referral statistics" });
    }
  });

  // Update Business Settings & Public Profile
  app.patch("/api/settings", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const userId = (req.user as any).id;
      const updates = pickDefined(req.body, [
        "businessName",
        "businessLogo",
        "contactWhatsApp",
        "adminPassword",
        "studioSlug",
        "studioBio",
        "studioTagline",
        "studioLocation",
        "studioInstagram",
        "studioYoutube",
        "studioWebsite",
        "studioCoverUrl",
        "creatorType",
        "isDirectoryListed",
      ]);
      if (Object.keys(updates).length === 0) {
        const current = await storage.getSettings(userId);
        const fallbackSlug = slugifyStudioName(current?.businessName || "");
        return res.json({ success: true, publicProfileSlug: current?.studioSlug || (fallbackSlug.length >= 3 ? fallbackSlug : userId) });
      }

      const database = getDb();
      const current = await storage.getSettings(userId);

      // Handle explicit custom handle update
      if (updates.studioSlug !== undefined) {
        const rawSlug = String(updates.studioSlug || "").trim();
        if (rawSlug === "") {
          updates.studioSlug = null;
        } else {
          const normalized = slugifyStudioName(rawSlug);
          if (normalized.length < 3) {
            return res.status(400).json({ error: "Profile handle must be at least 3 letters or numbers." });
          }
          if (database) {
            const [conflict] = await database
              .select({ userId: settings.userId })
              .from(settings)
              .where(and(eq(settings.studioSlug, normalized), ne(settings.userId, userId)))
              .limit(1);
            if (conflict) {
              return res.status(409).json({ error: "This studio URL handle is already taken. Try adding your city or suffix." });
            }
          }
          updates.studioSlug = normalized;
        }
      } else if (updates.businessName && !current?.studioSlug) {
        // Auto-generate a unique studio slug from businessName when user hasn't set one yet
        const base = slugifyStudioName(String(updates.businessName));
        if (base.length >= 3) {
          let candidate = base;
          if (database) {
            const [conflict] = await database
              .select({ userId: settings.userId })
              .from(settings)
              .where(and(eq(settings.studioSlug, candidate), ne(settings.userId, userId)))
              .limit(1);
            if (conflict) {
              candidate = `${base}-${userId.slice(0, 4).toLowerCase()}`;
            }
          }
          updates.studioSlug = candidate;
        }
      }

      // Normalize optional empty strings to null
      for (const optKey of [
        "studioBio",
        "studioTagline",
        "studioLocation",
        "studioInstagram",
        "studioYoutube",
        "studioWebsite",
        "studioCoverUrl",
      ]) {
        if (typeof updates[optKey] === "string" && updates[optKey].trim() === "") {
          updates[optKey] = null;
        }
      }

      if (updates.creatorType !== undefined) {
        const ct = String(updates.creatorType || "").toLowerCase().trim();
        if (ct === "lab") {
          updates.creatorType = "lab";
        } else if (ct === "studio" || ct === "photographer") {
          updates.creatorType = "studio";
        } else {
          delete updates.creatorType;
        }
      }

      if (updates.isDirectoryListed !== undefined) {
        updates.isDirectoryListed = updates.isDirectoryListed ? 1 : 0;
      }

      await storage.updateSettings(userId, updates);
      const updated = await storage.getSettings(userId);
      const fallbackSlug = slugifyStudioName(updated?.businessName || "");
      const publicProfileSlug = updated?.studioSlug || (fallbackSlug.length >= 3 ? fallbackSlug : userId);
      res.json({ success: true, publicProfileSlug, settings: updated });
    } catch (e: any) {
      console.error("Failed to update settings:", e);
      res.status(500).json({ error: "Failed to update settings" });
    }
  });

  // Upload Business Logo — uses Cloudflare R2
  app.post("/api/settings/logo", upload.single("logo"), async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      if (!req.file) return res.status(400).json({ error: "No logo file uploaded" });

      const logoUrl = await uploadBufferToR2(
        req.file.buffer,
        "eventfold_brand",
        req.file.mimetype
      );
      const userId = (req.user as any).id;

      await storage.updateSettings(userId, { businessLogo: logoUrl });
      res.json({ logoUrl });
    } catch (e: any) {
      console.error("Logo upload failed:", e);
      res.status(500).json({ error: "Failed to upload logo", details: e.message });
    }
  });

  // Upload custom client logo for a specific album (Lab Owners)
  app.post("/api/albums/:id/client-logo", upload.single("logo"), async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      if (!req.file) return res.status(400).json({ error: "No logo file uploaded" });

      const albumId = req.params.id;
      const userId = (req.user as any).id;
      const isAdmin = (req.user as any).role === 'admin' || ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"].includes((req.user as any).email || "");

      const album = await storage.getAlbum(albumId);
      if (!album) return res.status(404).json({ error: "Album not found" });
      if (album.userId !== userId && !isAdmin) return res.status(403).json({ error: "Forbidden" });

      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ error: "User not found" });
      const isUserSubscribed = user.plan !== 'free' && user.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt) > new Date();
      const isLabPlan = (isUserSubscribed && ['lab_monthly', 'lab_half_yearly', 'lab_yearly', 'lab_unlimited'].includes(user.plan)) || isAdmin;
      if (!isLabPlan) {
        return res.status(403).json({ error: "Active Lab Owner subscription required to set custom album branding" });
      }

      // 1. Upload logo buffer to R2 first (non-transactional)
      const logoUrl = await uploadBufferToR2(
        req.file.buffer,
        "eventfold_brand",
        req.file.mimetype
      );

      let creditDeducted = false;

      // Closure of loophole: Deduct credit and upgrade the album if it is a personal album and user is a Lab owner
      if (album.isLabAlbum !== 1 && !isAdmin) {
        // Try to deduct credit atomically
        const [updatedUser] = await db.update(users)
          .set({ credits: sql`${users.credits} - 1` })
          .where(and(eq(users.id, userId), gt(users.credits, 0)))
          .returning();

        if (!updatedUser) {
          return res.status(403).json({ error: "No credits remaining to upgrade this album to a Lab album" });
        }
        creditDeducted = true;
      }

      // Try to upgrade album atomically
      let updatedAlbum;
      if (creditDeducted) {
        const [row] = await db.update(albums)
          .set({ customBusinessLogo: logoUrl, isLabAlbum: 1 })
          .where(and(eq(albums.id, albumId), eq(albums.isLabAlbum, 0)))
          .returning();
        
        updatedAlbum = row;

        if (!updatedAlbum) {
          // Revert/refund credit because concurrent request already upgraded it
          await db.update(users)
            .set({ credits: sql`${users.credits} + 1` })
            .where(eq(users.id, userId));
          
          // Since it's already upgraded, we can update it now without charging credit
          const [row2] = await db.update(albums)
            .set({ customBusinessLogo: logoUrl })
            .where(eq(albums.id, albumId))
            .returning();
          updatedAlbum = row2;
        }
      } else {
        // Regular update (already upgraded or admin)
        const [row] = await db.update(albums)
          .set({ customBusinessLogo: logoUrl, isLabAlbum: 1 })
          .where(eq(albums.id, albumId))
          .returning();
        updatedAlbum = row;
      }

      res.json({ logoUrl, album: updatedAlbum });
    } catch (e: any) {
      console.error("Client logo upload failed:", e);
      res.status(500).json({ error: "Failed to upload logo", details: e.message });
    }
  });

  // Razorpay Billing: Buy 1 Album Credit (One-time)
  app.post("/api/billing/buy-credit", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const paymentBlock = getPaymentGatewayBlockError();
      if (paymentBlock) return res.status(503).json({ error: paymentBlock });
      const rzp = getRazorpay();
      if (!rzp) return res.status(503).json({ error: "Payment gateway is not configured." });
      const reqUser = req.user as any;
      const userId = reqUser.id;
      const { promoCode } = req.body || {};
      let amount = 9900; // ₹99 in paise
      let promoCodeId = null;

      if (promoCode) {
        const promo = await storage.getPromoCode(promoCode.trim().toUpperCase());
        if (promo && promo.type === 'discount' && promo.discountPercentage) {
          const isExpired = promo.expiresAt && new Date() > new Date(promo.expiresAt);
          if (!isExpired && promo.currentUses < promo.maxUses) {
            const hasUsed = await storage.hasUserRedeemedPromo(promo.id, userId);
            // First-purchase-only restriction: skip discount silently if user already purchased
            const isFirstPurchaseOnly = promo.affiliateName === 'FIRST_PURCHASE_ONLY';
            const hasPurchased = reqUser.plan !== 'free' || (reqUser.subscriptionExpiresAt && new Date(reqUser.subscriptionExpiresAt) > new Date());
            if (!hasUsed && (!isFirstPurchaseOnly || !hasPurchased)) {
              amount = Math.max(100, Math.floor(amount * (1 - promo.discountPercentage / 100))); // Min 1 INR
              promoCodeId = promo.id;
            }
          }
        }
      }

      const options = {
        amount,
        currency: "INR",
        receipt: `rct_${Date.now()}_${userId}`.slice(0, 40),
        notes: { userId, type: 'credit', promoCodeId }
      };

      const order = await rzp.orders.create(options);
      res.json({ orderId: order.id, amount: order.amount, key: process.env.RAZORPAY_KEY_ID });
    } catch (e: any) {
      console.error("Razorpay Order Error:", e);
      // Razorpay errors often contain details in a nested error object
      const errorMsg = e.description || e.error?.description || e.message || "Razorpay error";
      res.status(500).json({ error: errorMsg, details: e.error || e });
    }
  });

  // Razorpay Billing: Monthly & Yearly Subscriptions (using Orders for simplicity for now)
  app.post("/api/billing/subscribe/:plan", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const paymentBlock = getPaymentGatewayBlockError();
      if (paymentBlock) return res.status(503).json({ error: paymentBlock });
      const rzp = getRazorpay();
      if (!rzp) return res.status(503).json({ error: "Payment gateway is not configured." });
      const user = req.user as any;
      const { plan } = req.params;

      const { promoCode } = req.body || {};
      let amount = 19900; // default Pro Monthly (₹199)
      if (plan === 'yearly') {
        amount = 89900; // Elite Yearly (₹899)
      } else if (plan === 'lab_monthly') {
        amount = 96000; // Lab Monthly (₹960 - 20% discount from ₹1200)
      } else if (plan === 'lab_half_yearly') {
        amount = 480000; // Lab Half-Yearly (₹4800 - 20% discount from ₹6000)
      } else if (plan === 'lab_yearly') {
        amount = 960000; // Lab Yearly (₹9600 - 20% discount from ₹12000)
      }

      let promoCodeId = null;
      if (promoCode) {
        const promo = await storage.getPromoCode(promoCode.trim().toUpperCase());
        if (promo && promo.type === 'discount' && promo.discountPercentage) {
          const isExpired = promo.expiresAt && new Date() > new Date(promo.expiresAt);
          if (!isExpired && promo.currentUses < promo.maxUses) {
            const hasUsed = await storage.hasUserRedeemedPromo(promo.id, user.id);
            if (!hasUsed) {
              amount = Math.max(100, Math.floor(amount * (1 - promo.discountPercentage / 100))); // Min 1 INR
              promoCodeId = promo.id;
            }
          }
        }
      }

      const options = {
        amount,
        currency: "INR",
        receipt: `rct_${Date.now()}_${user.id}`.slice(0, 40),
        notes: { userId: user.id, type: 'subscription', plan, promoCodeId }
      };

      const order = await rzp.orders.create(options);
      res.json({ orderId: order.id, amount: order.amount, key: process.env.RAZORPAY_KEY_ID });
    } catch (e: any) {
      console.error("Razorpay Subscription Order Error:", e);
      const errorMsg = e.description || e.error?.description || e.message || "Razorpay error";
      res.status(500).json({ error: errorMsg, details: e.error || e });
    }
  });

  // Stripe Billing Portal Session (Keep as is or remove)
  app.post("/api/billing/portal", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const paymentBlock = getPaymentGatewayBlockError();
      if (paymentBlock) return res.status(503).json({ error: paymentBlock });
      const user = req.user as any;

      if (!user.stripeCustomerId) {
        return res.status(400).json({ error: "No active subscription or customer record found." });
      }
      if (!(process.env.STRIPE_SECRET_KEY || "").trim()) {
        return res.status(503).json({ error: "Billing portal is not configured." });
      }

      const session = await stripe.billingPortal.sessions.create({
        customer: user.stripeCustomerId,
        return_url: `${req.headers.origin}/settings`,
      });

      res.json({ url: session.url });
    } catch (e: any) {
      res.status(500).json({ error: "Stripe Portal error", details: e.message });
    }
  });

  // ─── Razorpay Unified Payment Fulfillment Helper (Strict Idempotency) ───
  async function fulfillPayment({
    orderId,
    paymentId,
    userId,
    type,
    plan,
    promoCodeId,
    amount,
    source,
  }: {
    orderId: string;
    paymentId?: string;
    userId: string;
    type: string;
    plan?: string;
    promoCodeId?: string;
    amount?: number;
    source: 'verify' | 'webhook';
  }) {
    // 1. Idempotency Check: if orderId is already recorded in payments, skip
    const existing = await db.select().from(payments).where(eq(payments.orderId, orderId)).limit(1);
    if (existing.length > 0) {
      console.log(`[PAYMENT] Order ${orderId} already fulfilled (${existing[0].status}). Skipping duplicate fulfillment from ${source}.`);
      const user = await storage.getUser(userId);
      return { alreadyFulfilled: true, user };
    }

    // 2. Mark promo code used if applicable
    if (promoCodeId) {
      try {
        await storage.markPromoCodeUsed(promoCodeId, userId);
      } catch (promoErr) {
        console.warn(`[PAYMENT] Promo mark error for promo ${promoCodeId}:`, promoErr);
      }
    }

    // 3. Fulfill credits or subscription plan
    if (type === 'credit') {
      await storage.addCredit(userId, 1);
      console.log(`[PAYMENT] Added 1 credit for user ${userId} via ${source} (Order: ${orderId})`);
    } else if (type === 'subscription') {
      let planType = plan || 'pro';
      const isYearly = plan === 'yearly' || plan === 'elite';
      if (isYearly) {
        planType = 'elite';
      } else if (plan === 'monthly') {
        planType = 'pro';
      }

      const startedAt = new Date();
      const expiresAt = new Date();
      let creditsToAdd = 0;

      if (planType === 'elite' || planType === 'lab_yearly') {
        expiresAt.setFullYear(expiresAt.getFullYear() + 1);
        if (planType === 'lab_yearly') creditsToAdd = 600;
      } else if (planType === 'lab_half_yearly') {
        expiresAt.setDate(expiresAt.getDate() + 180);
        creditsToAdd = 300;
      } else if (planType === 'lab_monthly') {
        expiresAt.setDate(expiresAt.getDate() + 30);
        creditsToAdd = 50;
      } else { // pro
        expiresAt.setDate(expiresAt.getDate() + 30);
      }

      const userToUpdate: any = {
        plan: planType,
        subscriptionStartedAt: startedAt,
        subscriptionExpiresAt: expiresAt,
        subNearExpiryNotificationSent: 0,
        subExpiredNotificationSent: 0,
      };
      if (paymentId) {
        userToUpdate.razorpayCustomerId = paymentId;
      }

      if (creditsToAdd > 0) {
        const currentUser = await storage.getUser(userId);
        userToUpdate.credits = (currentUser?.credits || 0) + creditsToAdd;
      }

      await storage.updateUser(userId, userToUpdate);

      // Make all existing albums permanent upon active subscription
      await db.update(albums)
        .set({ expiresAt: null })
        .where(eq(albums.userId, userId));

      // Send subscription confirmation email asynchronously
      const activatedUser = await storage.getUser(userId);
      if (activatedUser?.email) {
        const { sendSubscriptionConfirmationEmail } = await import("./lib/email");
        sendSubscriptionConfirmationEmail(
          activatedUser.email,
          activatedUser.name || '',
          planType,
          expiresAt
        ).catch(err => console.error("[PAYMENT] Failed to send subscription confirmation email:", err));
      }

      console.log(`[PAYMENT] User ${userId} upgraded to ${planType} via ${source}. Expiry: ${expiresAt.toISOString()}`);
    }

    // 4. Record payment in database to enforce idempotency
    try {
      await db.insert(payments).values({
        orderId,
        paymentId: paymentId || null,
        userId,
        type,
        plan: plan || null,
        amount: amount || 0,
        status: 'captured',
      });
    } catch (insertErr) {
      console.warn("[PAYMENT] Note inserting into payments table:", insertErr);
    }

    const updatedUser = await storage.getUser(userId);
    return { success: true, user: updatedUser };
  }

  // ─── Razorpay Client-Side Payment Verification (Instant & Synchronous) ───
  app.post("/api/billing/verify", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const paymentBlock = getPaymentGatewayBlockError();
      if (paymentBlock) return res.status(503).json({ error: paymentBlock });
      const currentUserId = (req.user as any).id;
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ error: "Missing required payment verification parameters" });
      }

      const secret = process.env.RAZORPAY_KEY_SECRET;
      if (!secret) {
        console.error("Missing RAZORPAY_KEY_SECRET in environment");
        return res.status(500).json({ error: "Server payment configuration error" });
      }

      // 1. Verify HMAC SHA256 Signature
      const hmac = crypto.createHmac("sha256", secret);
      hmac.update(`${razorpay_order_id}|${razorpay_payment_id}`);
      const generatedSignature = hmac.digest("hex");

      if (generatedSignature !== razorpay_signature) {
        console.error("[VERIFY] Signature mismatch for order", razorpay_order_id);
        return res.status(400).json({ error: "Invalid payment signature" });
      }

      // 2. Fetch order details from Razorpay to extract notes (source of truth)
      let notes: any = {};
      let orderAmount = 0;
      try {
        const rzp = getRazorpay();
        if (rzp) {
          const order = await rzp.orders.fetch(razorpay_order_id);
          notes = order?.notes || {};
          orderAmount = Number(order?.amount) || 0;
        }
      } catch (orderErr) {
        console.error("[VERIFY] Failed to fetch order from Razorpay API:", orderErr);
      }

      const userId = notes.userId || currentUserId;
      const type = notes.type || 'credit';
      const plan = notes.plan;
      const promoCodeId = notes.promoCodeId;

      const result = await fulfillPayment({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        userId,
        type,
        plan,
        promoCodeId,
        amount: orderAmount,
        source: 'verify',
      });

      res.json({ success: true, user: result.user });
    } catch (err: any) {
      console.error("[VERIFY] Payment verification failed:", err);
      res.status(500).json({ error: "Payment verification failed", message: err.message });
    }
  });

  // ─── Razorpay Webhook (Background Async Backup & Idempotent) ───
  app.post("/api/billing/webhook", async (req, res) => {
    const paymentBlock = getPaymentGatewayBlockError();
    if (paymentBlock) return res.status(503).json({ error: paymentBlock });
    const secret = getRazorpayWebhookSecret();
    if (!secret) return res.status(503).json({ error: "Staging webhook secret not configured." });
    const signature = req.headers["x-razorpay-signature"];

    try {
      const shasum = crypto.createHmac("sha256", secret);
      const bodyString = (req as any).rawBody ? ((req as any).rawBody as Buffer).toString('utf8') : JSON.stringify(req.body);
      shasum.update(bodyString);
      const digest = shasum.digest("hex");

      if (digest !== signature) {
        return res.status(400).json({ status: "invalid signature" });
      }

      const event = req.body;

      if (event.event === "payment.captured" || event.event === "order.paid") {
        const payment = event.payload.payment?.entity;
        const order = event.payload.order?.entity;

        const notes = order?.notes || payment?.notes || {};
        const { userId, type, plan, promoCodeId } = notes;

        if (!userId) {
          console.error(`[WEBHOOK] Ignored ${event.event} - missing userId in notes.`);
          return res.json({ status: "ok" });
        }

        const orderId = order?.id || payment?.order_id;
        const paymentId = payment?.id;
        const amount = Number(payment?.amount || order?.amount) || 0;

        if (orderId) {
          await fulfillPayment({
            orderId,
            paymentId,
            userId,
            type: type || 'credit',
            plan,
            promoCodeId,
            amount,
            source: 'webhook',
          });
        }
      }

      res.json({ status: "ok" });

    } catch (err: any) {
      console.error("Webhook execution error:", err);
      res.status(500).json({ error: "Webhook failed" });
    }
  });

  // Health check for cloud debugging
  app.get("/api/health", async (_req, res) => {
    try {
      const dbUrl = (process.env.DATABASE_URL || "").trim();
      const isMissing = !dbUrl || dbUrl === "" || dbUrl === "dummy_url";
      const isDummy = isMissing || dbUrl.includes("your-database-url");

      // Sanitized Diagnostic Data
      const envStatus = {
        DATABASE_URL_PRESENT: !!process.env.DATABASE_URL,
        DATABASE_URL_LENGTH: dbUrl.length,
        DATABASE_URL_START: dbUrl ? (dbUrl.substring(0, 10) + "****") : "EMPTY",
        DATABASE_URL_HAS_QUOTES: dbUrl.startsWith('"') || dbUrl.endsWith('"') || dbUrl.startsWith("'"),
        NODE_ENV: process.env.NODE_ENV,
        VERCEL_DETECTED: !!process.env.VERCEL,
        VERCEL_ENV: process.env.VERCEL_ENV || "unknown",
        DB_URL_CONTAINS_POSTGRES: dbUrl.toLowerCase().includes("postgres")
      };

      let dbStatus = "unknown";
      let error = null;

      if (isMissing) {
        dbStatus = "local_only";
      } else {
        try {
          // Verify connectivity with a 5s timeout
          const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("Database connection timeout (5s)")), 5000));
          await Promise.race([
            storage.getAlbums(),
            timeoutPromise
          ]);
          dbStatus = "connected";
        } catch (e: any) {
          console.error("DB_HEALTH_CHECK_FAILURE:", e);
          dbStatus = "disconnected";
          error = e.message || String(e);
        }
      }

      res.status(200).json({
        status: dbStatus === "connected" ? "ok" : "warning",
        database: dbStatus,
        error: error,
        env: envStatus,
        vercel: !!process.env.VERCEL,
        region: process.env.VERCEL_REGION || "local",
        timestamp: new Date().toISOString()
      });
    } catch (e: any) {
      console.error("System health check crashed:", e);
      res.status(500).json({ status: "error", message: e.message });
    }
  });


  // Create album (Metadata only)
  app.post("/api/albums", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const userId = (req.user as any).id;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ error: "User not found" });

      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      const isAdmin = user.email ? adminEmails.includes(user.email) : false;
      

      const isSubscribed = user.plan !== 'free' && user.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt) > new Date();

      // Studio name is required before any album can be created.
      // Validated: must be 4+ chars and contain at least 2 real letters.
      // Prevents bypassing with ".", "xyz", "123", or other junk inputs.
      if (!isAdmin) {
        const studioSettings = await storage.getSettings(userId);
        const rawName = studioSettings?.businessName?.trim() ?? '';
        const letterCount = (rawName.match(/[a-zA-Z]/g) || []).length;
        const hasStudioName =
          rawName !== '' &&
          rawName !== 'EventFold Studio' &&
          rawName.length >= 4 &&
          letterCount >= 2;
        if (!hasStudioName) {
          return res.status(403).json({
            error: "Studio name required",
            message: "Please set a valid studio name (at least 4 characters with real letters) before creating an album.",
            code: "STUDIO_NAME_REQUIRED"
          });
        }
      }

      const isLabPlan = (isSubscribed && ['lab_monthly', 'lab_half_yearly', 'lab_yearly', 'lab_unlimited'].includes(user.plan || '')) || isAdmin;
      const isCreatingLabAlbum = req.body.isLabAlbum === 1;

      if (isCreatingLabAlbum && !isLabPlan && !isAdmin) {
        return res.status(403).json({ error: "Lab subscription required to create Lab albums" });
      }

      // Check daily album creation limit (Max 3 per day, bypass for admins and Lab albums)
      if (!isAdmin && !isCreatingLabAlbum) {
        const userAlbums = await storage.getAlbumsByUser(userId);
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const albumsCreatedToday = userAlbums.filter(album => {
          const createdDate = new Date(album.createdAt);
          return createdDate >= startOfToday;
        });

        if (albumsCreatedToday.length >= 3) {
          return res.status(429).json({
            error: "Daily limit reached",
            message: "To prevent abuse, you can only create up to 3 albums per day. Please try again tomorrow."
          });
        }
      }

      // Check if user has enough credits:
      // - Free/expired users: must have credits
      // - Lab album creation: must have credits (Lab plans are credit-capped)
      // - Active Pro/Elite subscribers & Admins: unlimited (bypass credit check)
      const needsCredits = !isAdmin && (!isSubscribed || isCreatingLabAlbum);
      if (needsCredits && (user.credits || 0) <= 0) {
        return res.status(403).json({
          error: "No credits remaining",
          message: isCreatingLabAlbum
            ? "Your Lab subscription has run out of credits. Please renew or purchase extra credits to continue."
            : "Please purchase an album credit or subscribe to a plan to continue."
        });
      }

      // 7-Day Trial Logic for Free first album
      const userAlbums = await storage.getAlbumsByUser(userId);
      const isFirstFreeAlbum = !isSubscribed && userAlbums.length === 0;
      
      let expiresAt: Date | null = null;
      if (isFirstFreeAlbum) {
        expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7);
      }

      const data = insertAlbumSchema.parse({
        ...req.body,
        userId: userId,
        expiresAt: expiresAt,
        isLabAlbum: isCreatingLabAlbum ? 1 : 0,
        showInPortfolio: isCreatingLabAlbum ? 0 : (req.body?.showInPortfolio ? 1 : 0),
      });

      // Deduct credit if required (for Free/unsubscribed users or Lab Owners)
      if (needsCredits) {
        await storage.deductCredit(userId);
      }
      const album = await storage.createAlbum(data);

      // Referral System Trigger: Check if this is the referee's first album creation
      let referralCreditGranted = false;
      try {
        const refereeReferral = await storage.getReferralByReferee(userId);
        if (refereeReferral && ['joined', 'verified'].includes(refereeReferral.status)) {
          // Update status to 'completed' since they've now created their first album!
          await storage.updateReferral(refereeReferral.id, { status: 'completed' });
          await storage.addCredit(userId, 1);
          referralCreditGranted = true;

          const referrerId = refereeReferral.referrerId;
          // Concurrency-safe atomic check
          const completedReferrals = await db.select().from(referrals)
            .where(and(eq(referrals.referrerId, referrerId), eq(referrals.status, 'completed')))
            .limit(2);

          if (completedReferrals.length === 2) {
            // Atomic update matching only these specific rows to avoid double-claiming
            const updatedRows = await db.update(referrals)
              .set({ status: 'rewarded' })
              .where(and(
                inArray(referrals.id, [completedReferrals[0].id, completedReferrals[1].id]),
                eq(referrals.status, 'completed')
              ))
              .returning();

            // Reward the referrer ONLY if exactly 2 rows were successfully set to 'rewarded' by this thread
            if (updatedRows.length === 2) {
              await storage.addCredit(referrerId, 1);
              
              // Send congratulatory email to the referrer
              const referrerUser = await storage.getUser(referrerId);
              if (referrerUser && referrerUser.email) {
                import("./lib/email").then(({ sendReferralRewardEmail }) => {
                  sendReferralRewardEmail(referrerUser.email, referrerUser.name || referrerUser.email).catch(err => {
                    console.error("Failed to send referral reward email:", err);
                  });
                }).catch(err => {
                  console.error("Failed to dynamically import email library for referral reward:", err);
                });
              }
            }
          }
        }
      } catch (refErr) {
        console.error("Failed to process referral triggers:", refErr);
      }
      
      // Send Album Published confirmation email in the background
      import("./lib/email").then(({ sendAlbumPublishedEmail }) => {
        sendAlbumPublishedEmail(user.email, album.title, album.id).catch(err => {
          console.error("Failed to send album published email in background:", err);
        });
      }).catch(err => {
        console.error("Failed to dynamically import email library for creation alert:", err);
      });

      res.json({
        ...album,
        referralCreditGranted
      });
    } catch (e) {
      if (e instanceof ZodError) {
        return res.status(400).json({ error: "Invalid album data provided", details: e.errors });
      }
      console.error("Album creation failed:", e);
      res.status(500).json({
        message: "Album record creation failed",
        error: e instanceof Error ? e.message : String(e)
      });
    }
  });

  // Upgrade trial album to lifetime using 1 credit
  app.post("/api/albums/:id/lifetime", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const userId = (req.user as any).id;
      const albumId = req.params.id;

      const album = await storage.getAlbum(albumId);
      if (!album) return res.status(404).json({ error: "Album not found" });
      if (album.userId !== userId) return res.status(403).json({ error: "Forbidden" });
      if (!album.expiresAt) return res.status(400).json({ error: "Album already has lifetime hosting" });

      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ error: "User not found" });

      const isSubscribed = user.plan !== 'free' && user.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt) > new Date();

      let creditDeducted = false;

      // Deduct credit ONLY IF not subscribed
      if (!isSubscribed) {
        // Try to deduct credit atomically
        const [updatedUser] = await db.update(users)
          .set({ credits: sql`${users.credits} - 1` })
          .where(and(eq(users.id, userId), gt(users.credits, 0)))
          .returning();

        if (!updatedUser) {
          return res.status(403).json({ error: "No credits remaining to upgrade this album" });
        }
        creditDeducted = true;
      }

      // Try to atomically upgrade the album (only if it has not already been upgraded by a concurrent request)
      const [updatedAlbum] = await db.update(albums)
        .set({ expiresAt: null })
        .where(and(eq(albums.id, albumId), eq(albums.userId, userId), isNotNull(albums.expiresAt)))
        .returning();

      if (!updatedAlbum) {
        if (creditDeducted) {
          // Refund the credit
          await db.update(users)
            .set({ credits: sql`${users.credits} + 1` })
            .where(eq(users.id, userId));
        }
        return res.status(400).json({ error: "Album already has lifetime hosting" });
      }

      res.json({ success: true, message: "Album upgraded to Lifetime Hosting" });
    } catch (e) {
      console.error("Upgrade to lifetime failed:", e);
      res.status(500).json({ error: "Upgrade failed" });
    }
  });

  // Get all albums with their files
  app.get("/api/albums", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });

      const userAlbums = await storage.getAlbumsByUser((req.user as any).id);

      const albumsWithFiles = await Promise.all(
        userAlbums.map(async (album: any) => {
          const files = await storage.getFilesByAlbum(album.id);
          return { ...album, files };
        })
      );
      res.json(albumsWithFiles);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch albums" });
    }
  });

  // Get single album with files
  app.get("/api/albums/:id", async (req, res) => {
    try {
      const album = await storage.getAlbum(req.params.id);
      if (!album) return res.status(404).json({ error: "Album not found" });

      // Expiry Check for Trial Albums
      const isAdminUser = req.isAuthenticated() && ((req.user as any).role === 'admin' || ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"].includes((req.user as any).email));
      const isOwner = req.isAuthenticated() && (req.user as any).id === album.userId;
      
      const now = new Date();
      if (album.expiresAt && new Date(album.expiresAt) < now && !isOwner && !isAdminUser) {
        return res.status(403).json({ 
          error: "Trial Expired", 
          message: "This trial album has expired. Please contact the photographer or studio to renew the link." 
        });
      }

      // If there's a password and user hasn't unlocked it yet (and isn't the owner)
      const albumSessionKey = `unlocked_${album.id}`;
      const isUnlocked = (req.session as any)?.[albumSessionKey] || isOwner || isAdminUser;

      if (album.password && !isUnlocked) {
        // Return limited metadata if locked
        return res.json({
          id: album.id,
          title: album.title,
          isProtected: true,
          theme: album.theme
        });
      }

      // Increment view count for public viewers
      if (!isOwner) {
        await storage.incrementAlbumViews(album.id);
      }

      const files = await storage.getFilesByAlbum(req.params.id);
      
      // Fetch branding but only return if user is a paid customer (Subscribed or had credits)
      // Logic: If user was able to create this album, they are either an owner or viewer.
      // We check the plan of the album OWNER.
      const owner = await storage.getUser(album.userId!);
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      const isAdmin = owner?.email ? adminEmails.includes(owner.email) : false;
      const isOwnerSubscribed = owner && owner.plan !== 'free' && owner.subscriptionExpiresAt && new Date(owner.subscriptionExpiresAt) > new Date();
      // If owner is not a subscriber and was a free user when they created this (unlikely balance check), 
      // we only return branding if it's explicitly allowed. 
      // For now, let's keep it simple: subscribers & credit buyers get branding.
      // A free user has 1 credit by default. Let's say branding is for ELITE (paid).
      
      const branding = await storage.getSettings(album.userId!);
      
      // Override branding with album-specific custom values if configured (by Lab Owners)
      const brandingCopy = { ...branding };
      if (album.customBusinessName) {
        brandingCopy.businessName = album.customBusinessName;
      }
      if (album.customBusinessLogo) {
        brandingCopy.businessLogo = album.customBusinessLogo;
      }
      if (album.customContactWhatsApp) {
        brandingCopy.contactWhatsApp = album.customContactWhatsApp;
      }
      
      // Strip password and studio adminPassword from public viewer response
      const { password, ...albumSafe } = album as any;
      res.json({ ...albumSafe, files, branding: sanitizeBranding(brandingCopy), isProtected: !!album.password, isUnlocked: true, ownerPlan: owner?.plan || 'free' });
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch album" });
    }
  });
  
  // Get all public demo albums (No auth needed)
  app.get("/api/public-demos", async (_req, res) => {
    try {
      const demos = await storage.getPublicDemos();
      const demosWithFiles = await Promise.all(
        demos.map(async (demo: any) => {
          const files = await storage.getFilesByAlbum(demo.id);
          const branding = sanitizeBranding(await storage.getSettings(demo.userId!));
          return { ...demo, files, branding };
        })
      );
      res.json(demosWithFiles);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch public demos" });
    }
  });

  // Admin: Mark album as public demo
  app.patch("/api/albums/:id/demo-status", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"]; // Add user emails here
      if (!adminEmails.includes((req.user as any).email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      const { isPublicDemo, demoCategory } = req.body;
      const album = await storage.updateAlbum(req.params.id, { 
        isPublicDemo: isPublicDemo ? 'true' : 'false',
        demoCategory 
      });
      res.json(album);
    } catch (e) {
      res.status(500).json({ error: "Failed to update demo status" });
    }
  });

  // Admin: Sync Database Schema (Runs drizzle-kit push)
  app.post("/api/admin/db-sync", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (!adminEmails.includes((req.user as any).email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      console.log("ADMIN: Starting Direct SQL Database Sync...");
      
      // Force columns to exist in the albums table
      await db.execute(sql`ALTER TABLE albums ADD COLUMN IF NOT EXISTS is_public_demo TEXT NOT NULL DEFAULT 'false'`);
      await db.execute(sql`ALTER TABLE albums ADD COLUMN IF NOT EXISTS demo_category TEXT`);
      await db.execute(sql`ALTER TABLE albums ADD COLUMN IF NOT EXISTS bg_music_url TEXT`);
      await db.execute(sql`ALTER TABLE albums ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Uncategorized'`);
      await db.execute(sql`ALTER TABLE albums ADD COLUMN IF NOT EXISTS total_engagement_time INTEGER NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE albums ADD COLUMN IF NOT EXISTS show_in_portfolio INTEGER NOT NULL DEFAULT 0`);
      
      // Force columns to exist in the users table
      await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified INTEGER NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_code TEXT`);
      await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS password TEXT`);
      
      // Force columns to exist in the files table
      await db.execute(sql`ALTER TABLE files ADD COLUMN IF NOT EXISTS favorites_count INTEGER NOT NULL DEFAULT 0`);
      await db.execute(sql`ALTER TABLE files ADD COLUMN IF NOT EXISTS views INTEGER NOT NULL DEFAULT 0`);

      
      console.log("DB Sync Success: Columns added/verified via SQL.");
      res.json({ success: true, message: "Database columns verified/added successfully." });
    } catch (e: any) {
      console.error("Direct DB Sync Error:", e);
      res.status(500).json({ error: "Sync failed", details: e.message });
    }
  });

  // Admin: Get all users
  app.get("/api/admin/users", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      if (user.role !== 'admin' && user.email !== 'dilpreetsinghverma@gmail.com') {
        return res.status(403).json({ error: "Admin privilege required" });
      }
      const u = await storage.getUsers();
      res.json(u);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch users" });
    }
  });

  // Admin: Delete user
  app.delete("/api/admin/users/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      if (user.role !== 'admin' && user.email !== 'dilpreetsinghverma@gmail.com') {
        return res.status(403).json({ error: "Admin privilege required" });
      }
      await storage.deleteUser(req.params.id);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to delete user" });
    }
  });

  // Admin: Add credits to user
  app.post("/api/admin/users/:id/credits", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      if (user.role !== 'admin' && user.email !== 'dilpreetsinghverma@gmail.com') {
        return res.status(403).json({ error: "Admin privilege required" });
      }
      const { amount } = req.body;
      const u = await storage.addCredit(req.params.id, amount || 1);
      res.json(u);
    } catch (e) {
      res.status(500).json({ error: "Failed to add credits" });
    }
  });

  // Public: Studio Portfolio Showcase (supports studio handle slug OR user ID)
  app.get("/api/studios/:userId/portfolio", async (req, res) => {
    try {
      const identifier = decodeURIComponent(req.params.userId || "").trim();
      const normalizedSlug = slugifyStudioName(identifier);
      const database = getDb();

      let studioUser: any = undefined;
      let studioSettings: any = undefined;

      // 1. Try exact studioSlug match first
      if (database && normalizedSlug) {
        const [matchedSetting] = await database
          .select()
          .from(settings)
          .where(eq(sql`lower(${settings.studioSlug})`, normalizedSlug))
          .limit(1);
        if (matchedSetting) {
          studioUser = await storage.getUser(matchedSetting.userId);
          studioSettings = sanitizeBranding(matchedSetting);
        }
      }

      // 2. Fallback to direct user ID lookup (keeps UUID links working)
      if (!studioUser) {
        const byId = await storage.getUser(identifier);
        if (byId) {
          studioUser = byId;
          studioSettings = sanitizeBranding(await storage.getSettings(byId.id));
        }
      }

      // 3. Fallback to matching slugified businessName for studios without a saved slug yet
      if (!studioUser && database && normalizedSlug) {
        const allSettings = await database.select().from(settings);
        const nameMatch = allSettings.find(
          (row: any) => slugifyStudioName(row.businessName || "") === normalizedSlug
        );
        if (nameMatch) {
          studioUser = await storage.getUser(nameMatch.userId);
          studioSettings = sanitizeBranding(nameMatch);
        }
      }

      if (!studioUser) return res.status(404).json({ error: "Studio not found" });
      if (!studioSettings) {
        studioSettings = sanitizeBranding(await storage.getSettings(studioUser.id));
      }

      const viewer = req.isAuthenticated() ? (req.user as any) : null;
      const isViewerOwnerOrAdmin = Boolean(
        viewer && (viewer.id === studioUser.id || isAdminUser(viewer))
      );
      const isPublicEnabled = studioSettings?.isDirectoryListed === 1;

      if (!isPublicEnabled && !isViewerOwnerOrAdmin) {
        return res.status(403).json({
          error: "This studio's Public Profile is currently private.",
          isPrivate: true,
          businessName: studioSettings?.businessName || studioUser.name || "Photography Studio",
        });
      }

      const userAlbums = await storage.getAlbumsByUser(studioUser.id);
      const now = new Date();

      const portfolioAlbums = userAlbums
        .filter((a) => a.showInPortfolio === 1 && a.isLabAlbum !== 1 && (!a.expiresAt || new Date(a.expiresAt) > now))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      let statsByAlbum = new Map<string, { coverUrl: string | null; fileCount: number }>();
      if (portfolioAlbums.length > 0) {
        if (database) {
          const portfolioIds = portfolioAlbums.map((a) => a.id);
          const rows = await database
            .select({
              albumId: files.albumId,
              filePath: files.filePath,
              fileType: files.fileType,
            })
            .from(files)
            .where(inArray(files.albumId, portfolioIds));
          statsByAlbum = summarizeFilesByAlbum(rows);
        } else {
          const fallbackRows: Array<{ albumId: string; filePath: string; fileType: string }> = [];
          for (const a of portfolioAlbums) {
            const albumFiles = await storage.getFilesByAlbum(a.id);
            fallbackRows.push(...albumFiles);
          }
          statsByAlbum = summarizeFilesByAlbum(fallbackRows);
        }
      }

      const safeAlbums = portfolioAlbums.map((album) => {
        const { password, ...albumSafe } = album as any;
        const stats = statsByAlbum.get(album.id);
        return {
          ...albumSafe,
          isProtected: !!album.password,
          coverUrl: stats?.coverUrl || null,
          sheetCount: stats?.fileCount || 0,
        };
      });

      const totalViews = portfolioAlbums.reduce((sum, a) => sum + (a.views || 0), 0);
      const fallbackSlug = slugifyStudioName(studioSettings?.businessName || "");
      const publicSlug = studioSettings?.studioSlug || (fallbackSlug.length >= 3 ? fallbackSlug : studioUser.id);
      const hasLabAlbums = userAlbums.some((a) => a.isLabAlbum === 1);
      const creatorType = resolveCreatorType(studioSettings?.creatorType, studioUser.plan, hasLabAlbums);

      res.json({
        studio: {
          id: studioUser.id,
          businessName: studioSettings?.businessName || studioUser.name || "Photography Studio",
          businessLogo: studioSettings?.businessLogo || null,
          contactWhatsApp: studioSettings?.contactWhatsApp || null,
          studioSlug: publicSlug,
          studioBio: studioSettings?.studioBio || null,
          studioTagline: studioSettings?.studioTagline || null,
          studioLocation: studioSettings?.studioLocation || null,
          studioInstagram: studioSettings?.studioInstagram || null,
          studioYoutube: studioSettings?.studioYoutube || null,
          studioWebsite: studioSettings?.studioWebsite || null,
          studioCoverUrl: studioSettings?.studioCoverUrl || null,
          creatorType,
          isDirectoryListed: studioSettings?.isDirectoryListed === 1 ? 1 : 0,
          isVerifiedPartner: Boolean(studioUser.isVerified === 1 && studioUser.plan !== "free"),
          totalViews,
        },
        albums: safeAlbums,
      });
    } catch (e) {
      console.error("Failed to fetch studio portfolio:", e);
      res.status(500).json({ error: "Failed to fetch studio portfolio" });
    }
  });

  // Public: Searchable Directory for Photographers, Studios & Photo Labs
  app.get("/api/directory", async (req, res) => {
    try {
      const q = String(req.query.q || "").trim().toLowerCase();
      const rawType = String(req.query.type || "all").trim().toLowerCase();
      const typeFilter: "all" | CreatorType =
        rawType === "lab"
          ? "lab"
          : rawType === "studio" || rawType === "photographer"
            ? "studio"
            : "all";
      const cityFilter = String(req.query.city || "").trim().toLowerCase();
      const rawSort = String(req.query.sort || "featured").trim().toLowerCase();
      const sort =
        rawSort === "views" || rawSort === "albums" || rawSort === "newest" ? rawSort : "featured";
      const limit = Math.min(Math.max(parseInt(String(req.query.limit || "36"), 10) || 36, 1), 60);
      const offset = Math.max(parseInt(String(req.query.offset || "0"), 10) || 0, 0);

      const database = getDb();
      const now = new Date();

      let verifiedUsers: Array<{
        id: string;
        name: string | null;
        plan: string | null;
        isVerified: number;
        subscriptionExpiresAt: Date | null;
        createdAt: Date;
      }> = [];
      const settingsByUser = new Map<string, any>();
      const publicAlbumsByUser = new Map<string, any[]>();
      const labUserIds = new Set<string>();
      let statsByAlbum = new Map<string, { coverUrl: string | null; fileCount: number }>();

      if (database) {
        const [uRows, sRows, showcasedRows, labRows] = await Promise.all([
          database
            .select({
              id: users.id,
              name: users.name,
              plan: users.plan,
              isVerified: users.isVerified,
              subscriptionExpiresAt: users.subscriptionExpiresAt,
              createdAt: users.createdAt,
            })
            .from(users)
            .where(eq(users.isVerified, 1)),
          database
            .select({
              userId: settings.userId,
              businessName: settings.businessName,
              businessLogo: settings.businessLogo,
              contactWhatsApp: settings.contactWhatsApp,
              studioSlug: settings.studioSlug,
              studioBio: settings.studioBio,
              studioTagline: settings.studioTagline,
              studioLocation: settings.studioLocation,
              studioInstagram: settings.studioInstagram,
              studioYoutube: settings.studioYoutube,
              studioWebsite: settings.studioWebsite,
              studioCoverUrl: settings.studioCoverUrl,
              creatorType: settings.creatorType,
              isDirectoryListed: settings.isDirectoryListed,
            })
            .from(settings),
          database
            .select({
              id: albums.id,
              userId: albums.userId,
              title: albums.title,
              category: albums.category,
              views: albums.views,
              expiresAt: albums.expiresAt,
              isLabAlbum: albums.isLabAlbum,
              createdAt: albums.createdAt,
            })
            .from(albums)
            .where(and(eq(albums.showInPortfolio, 1), ne(albums.isLabAlbum, 1))),
          database
            .select({ userId: albums.userId })
            .from(albums)
            .where(eq(albums.isLabAlbum, 1)),
        ]);

        verifiedUsers = uRows;
        for (const row of sRows) settingsByUser.set(row.userId, row);
        for (const row of labRows) {
          if (row.userId) labUserIds.add(row.userId);
        }

        const typedShowcased = showcasedRows as Array<{
          id: string;
          userId: string | null;
          title: string;
          category: string;
          views: number;
          expiresAt: Date | null;
          isLabAlbum: number;
          createdAt: Date;
        }>;
        const activePublicAlbums = typedShowcased
          .filter((a) => a.userId && (!a.expiresAt || new Date(a.expiresAt) > now))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        for (const a of activePublicAlbums) {
          if (!a.userId) continue;
          const arr = publicAlbumsByUser.get(a.userId) || [];
          arr.push(a);
          publicAlbumsByUser.set(a.userId, arr);
        }

        if (activePublicAlbums.length > 0) {
          const publicIds = activePublicAlbums.map((a) => a.id);
          const fileRows = await database
            .select({
              albumId: files.albumId,
              filePath: files.filePath,
              fileType: files.fileType,
            })
            .from(files)
            .where(inArray(files.albumId, publicIds));
          statsByAlbum = summarizeFilesByAlbum(fileRows);
        }
      } else {
        const allUsers = await storage.getUsers();
        verifiedUsers = allUsers.filter((u) => u.isVerified === 1);
        for (const u of verifiedUsers) {
          settingsByUser.set(u.id, await storage.getSettings(u.id));
        }
        const allAlbums = await storage.getAllAlbums();
        const activePublicAlbums = allAlbums
          .filter((a) => {
            if (a.userId && a.isLabAlbum === 1) labUserIds.add(a.userId);
            return (
              a.userId &&
              a.showInPortfolio === 1 &&
              a.isLabAlbum !== 1 &&
              (!a.expiresAt || new Date(a.expiresAt) > now)
            );
          })
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

        const fallbackFileRows: Array<{ albumId: string; filePath: string; fileType: string }> = [];
        for (const a of activePublicAlbums) {
          if (!a.userId) continue;
          const arr = publicAlbumsByUser.get(a.userId) || [];
          arr.push(a);
          publicAlbumsByUser.set(a.userId, arr);
          fallbackFileRows.push(...(await storage.getFilesByAlbum(a.id)));
        }
        statsByAlbum = summarizeFilesByAlbum(fallbackFileRows);
      }

      // First pass: collect explicit + fallback slug usage to guarantee collision-free profile links
      const explicitSlugs = new Set<string>();
      const fallbackSlugCount = new Map<string, number>();

      for (const s of Array.from(settingsByUser.values())) {
        if (s?.studioSlug) explicitSlugs.add(String(s.studioSlug).toLowerCase());
      }

      const rawEntries: any[] = [];
      for (const u of verifiedUsers) {
        const s = sanitizeBranding(settingsByUser.get(u.id));
        if (s?.isDirectoryListed !== 1) continue;

        const userPublicAlbums = publicAlbumsByUser.get(u.id) || [];
        const rawBusinessName = String(s?.businessName || "").trim();
        const hasCustomName =
          rawBusinessName.length > 0 && rawBusinessName.toLowerCase() !== "eventfold studio";
        const hasProfileFields = Boolean(
          s?.studioBio?.trim() ||
            s?.studioTagline?.trim() ||
            s?.studioLocation?.trim() ||
            s?.studioSlug?.trim() ||
            s?.studioCoverUrl?.trim() ||
            s?.studioInstagram?.trim() ||
            s?.studioYoutube?.trim() ||
            s?.studioWebsite?.trim()
        );
        const hasBrandOrContact = Boolean(s?.businessLogo?.trim() || s?.contactWhatsApp?.trim());
        const isActivePaid =
          Boolean(u.plan && u.plan !== "free") &&
          (!u.subscriptionExpiresAt || new Date(u.subscriptionExpiresAt) > now);

        // Only exclude completely untouched default-named profiles with 0 content/fields
        if (userPublicAlbums.length === 0 && !hasCustomName && !hasProfileFields) {
          continue;
        }

        const creatorType = resolveCreatorType(s?.creatorType, u.plan, labUserIds.has(u.id));
        const fallbackName =
          u.name?.trim() ||
          (creatorType === "lab" ? "Photo Printing Lab" : "Photography Studio");
        const businessName = rawBusinessName || fallbackName;
        const candidateSlug = slugifyStudioName(businessName);

        if (!s?.studioSlug && candidateSlug.length >= 3) {
          fallbackSlugCount.set(candidateSlug, (fallbackSlugCount.get(candidateSlug) || 0) + 1);
        }

        const previewCovers = userPublicAlbums
          .map((a) => statsByAlbum.get(a.id)?.coverUrl)
          .filter((url): url is string => Boolean(url))
          .slice(0, 3);
        const categories = Array.from(
          new Set(
            userPublicAlbums
              .map((a) => String(a.category || "").trim())
              .filter((c) => c.length > 0 && c.toLowerCase() !== "uncategorized")
          )
        ).slice(0, 4);

        const totalViews = userPublicAlbums.reduce((sum, a) => sum + (a.views || 0), 0);
        const albumCount = userPublicAlbums.length;

        const featureScore =
          albumCount * 35 +
          (hasProfileFields ? 25 : 0) +
          (s?.studioSlug ? 20 : 0) +
          (s?.studioLocation ? 15 : 0) +
          (s?.studioCoverUrl ? 12 : 0) +
          (s?.businessLogo ? 8 : 0) +
          (s?.contactWhatsApp ? 6 : 0) +
          (isActivePaid ? 14 : 0) +
          Math.min(totalViews, 1000) * 0.05;

        const typeKeywords =
          creatorType === "lab"
            ? "lab photo lab printing album lab b2b"
            : "studio photographer photography studio wedding photographer candid photography";

        const searchHaystack = [
          businessName,
          s?.studioSlug,
          candidateSlug,
          s?.studioLocation,
          s?.studioTagline,
          s?.studioBio,
          typeKeywords,
          ...categories,
          ...userPublicAlbums.map((a) => a.title),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        rawEntries.push({
          id: u.id,
          businessName,
          businessLogo: s?.businessLogo || null,
          studioCoverUrl: s?.studioCoverUrl || null,
          explicitSlug: s?.studioSlug || null,
          candidateSlug,
          creatorType,
          isVerifiedPartner: isActivePaid || albumCount > 0,
          studioTagline: s?.studioTagline || null,
          studioBio: s?.studioBio || null,
          studioLocation: s?.studioLocation || null,
          contactWhatsApp: s?.contactWhatsApp || null,
          studioInstagram: s?.studioInstagram || null,
          studioYoutube: s?.studioYoutube || null,
          studioWebsite: s?.studioWebsite || null,
          albumCount,
          totalViews,
          previewCovers,
          categories,
          createdAt: u.createdAt,
          featureScore,
          searchHaystack,
        });
      }

      const cityCounts = new Map<string, { name: string; count: number }>();
      const prepared = rawEntries.map((entry) => {
        const useCandidate =
          !entry.explicitSlug &&
          entry.candidateSlug.length >= 3 &&
          !explicitSlugs.has(entry.candidateSlug) &&
          (fallbackSlugCount.get(entry.candidateSlug) || 0) === 1;
        const studioSlug = entry.explicitSlug || (useCandidate ? entry.candidateSlug : entry.id);

        if (entry.studioLocation) {
          const cleanLoc = String(entry.studioLocation).trim();
          const key = cleanLoc.toLowerCase();
          if (cleanLoc) {
            const existing = cityCounts.get(key);
            if (existing) {
              existing.count += 1;
            } else {
              cityCounts.set(key, { name: cleanLoc, count: 1 });
            }
          }
        }

        return {
          id: entry.id,
          businessName: entry.businessName,
          businessLogo: entry.businessLogo,
          studioCoverUrl: entry.studioCoverUrl,
          studioSlug,
          creatorType: entry.creatorType as CreatorType,
          isVerifiedPartner: entry.isVerifiedPartner,
          studioTagline: entry.studioTagline,
          studioBio: entry.studioBio,
          studioLocation: entry.studioLocation,
          contactWhatsApp: entry.contactWhatsApp,
          studioInstagram: entry.studioInstagram,
          studioYoutube: entry.studioYoutube,
          studioWebsite: entry.studioWebsite,
          albumCount: entry.albumCount,
          totalViews: entry.totalViews,
          previewCovers: entry.previewCovers,
          categories: entry.categories,
          createdAt: entry.createdAt,
          _score: entry.featureScore,
          _search: entry.searchHaystack,
        };
      });

      const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
      const matchingQueryAndCity = prepared.filter((item) => {
        if (tokens.length > 0 && !tokens.every((token) => item._search.includes(token))) {
          return false;
        }
        if (cityFilter) {
          const loc = (item.studioLocation || "").toLowerCase();
          if (!loc.includes(cityFilter)) return false;
        }
        return true;
      });

      const counts = {
        all: matchingQueryAndCity.length,
        studio: matchingQueryAndCity.filter((i) => i.creatorType === "studio").length,
        lab: matchingQueryAndCity.filter((i) => i.creatorType === "lab").length,
      };

      const filtered =
        typeFilter === "all"
          ? matchingQueryAndCity
          : matchingQueryAndCity.filter((i) => i.creatorType === typeFilter);

      filtered.sort((a, b) => {
        if (sort === "views") {
          return b.totalViews - a.totalViews || b.albumCount - a.albumCount;
        }
        if (sort === "albums") {
          return b.albumCount - a.albumCount || b.totalViews - a.totalViews;
        }
        if (sort === "newest") {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return b._score - a._score || b.totalViews - a.totalViews;
      });

      const cities = Array.from(cityCounts.values())
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .slice(0, 12);

      const items = filtered.slice(offset, offset + limit).map(({ _score, _search, ...pub }) => pub);

      res.json({
        items,
        total: filtered.length,
        counts,
        cities,
      });
    } catch (e) {
      console.error("Failed to search directory:", e);
      res.status(500).json({ error: "Failed to search directory" });
    }
  });

  // Album: Toggle Portfolio Visibility
  app.patch("/api/albums/:id/portfolio-status", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const existing = await storage.getAlbum(req.params.id);
      if (!existing) return res.status(404).json({ error: "Album not found" });
      const user = req.user as any;
      if (existing.userId !== user.id && !isAdminUser(user)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      const { showInPortfolio } = req.body;
      const album = await storage.updateAlbum(req.params.id, { 
        showInPortfolio: showInPortfolio ? 1 : 0
      });
      res.json(album);
    } catch (e) {
      res.status(500).json({ error: "Failed to update portfolio visibility" });
    }
  });

  // Admin: Get all albums across platform (with cover thumbnails)
  app.get("/api/admin/albums", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      if (!isAdminUser(req.user)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }
      const allAlbums = await storage.getAllAlbums();
      const database = getDb();
      if (database) {
        const allFiles = await database
          .select({
            albumId: files.albumId,
            filePath: files.filePath,
            fileType: files.fileType,
          })
          .from(files);

        const statsByAlbum = summarizeFilesByAlbum(allFiles);

        const albumsWithCovers = allAlbums.map((album) => {
          const stats = statsByAlbum.get(album.id);
          return {
            ...album,
            coverUrl: stats?.coverUrl || null,
            fileCount: stats?.fileCount || 0,
          };
        });
        return res.json(albumsWithCovers);
      }

      const albumsWithCovers = await Promise.all(
        allAlbums.map(async (album) => {
          const albumFiles = await storage.getFilesByAlbum(album.id);
          const coverFile = albumFiles.find(f => f.fileType === 'cover_front');
          return { ...album, coverUrl: coverFile?.filePath || null, fileCount: albumFiles.filter(f => f.fileType === 'sheet').length };
        })
      );
      res.json(albumsWithCovers);
    } catch (e) {
      res.status(500).json({ error: "Failed to fetch all albums" });
    }
  });

  // Admin: Change user role
  app.patch("/api/admin/users/:id/role", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      if (user.role !== 'admin' && user.email !== 'dilpreetsinghverma@gmail.com') {
        return res.status(403).json({ error: "Admin privilege required" });
      }
      const { role, plan } = req.body;
      let subscriptionExpiresAt = undefined;
      let subscriptionStartedAt = undefined;
      
      if (['pro', 'elite', 'lab_monthly', 'lab_half_yearly', 'lab_yearly', 'lab_unlimited'].includes(plan)) {
        const d = new Date();
        subscriptionStartedAt = d;
        
        const exp = new Date();
        if (plan === 'pro' || plan === 'lab_monthly') {
          exp.setDate(exp.getDate() + 30);
        } else if (plan === 'lab_half_yearly') {
          exp.setDate(exp.getDate() + 180);
        } else if (plan === 'lab_unlimited') {
          exp.setFullYear(exp.getFullYear() + 10);
        } else { // elite, lab_yearly
          exp.setFullYear(exp.getFullYear() + 1);
        }
        subscriptionExpiresAt = exp;
      } else if (plan === 'free') {
        subscriptionExpiresAt = null;
        subscriptionStartedAt = null;
      }

      const u = await storage.updateUser(req.params.id, { role, plan, subscriptionStartedAt, subscriptionExpiresAt });
      
      // If upgraded to paid plan, make all existing albums permanent
      if (['pro', 'elite', 'lab_monthly', 'lab_half_yearly', 'lab_yearly', 'lab_unlimited'].includes(plan)) {
        const userAlbums = await storage.getAlbumsByUser(req.params.id);
        const { db } = await import("./db");
        const { albums } = await import("../shared/schema");
        if (db) {
          await db.update(albums)
            .set({ expiresAt: null })
            .where(eq(albums.userId, req.params.id));
        }
        console.log(`Admin upgraded user ${req.params.id} to ${plan}. All albums made permanent.`);
      }

      res.json(u);
    } catch (e) {
      res.status(500).json({ error: "Failed to update user role" });
    }
  });

  // Admin: Dispatch Expiry Reminders (7-day window check)
  app.post("/api/admin/dispatch-reminders", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      if (user.role !== 'admin' && user.email !== 'dilpreetsinghverma@gmail.com') {
        return res.status(403).json({ error: "High-level clearing required" });
      }

      const allUsers = await storage.getUsers();
      const now = new Date();
      const sevenDaysFromNow = new Date();
      sevenDaysFromNow.setDate(now.getDate() + 8);
      const sixDaysFromNow = new Date();
      sixDaysFromNow.setDate(now.getDate() + 6);

      let sentCount = 0;
      const { sendSubscriptionReminder } = await import("./lib/email");

      for (const u of allUsers) {
        if (u.subscriptionExpiresAt && u.plan !== 'free') {
          const expiry = new Date(u.subscriptionExpiresAt);
          if (expiry > sixDaysFromNow && expiry < sevenDaysFromNow) {
            await sendSubscriptionReminder(u.email, 7, u.plan);
            sentCount++;
          }
        }
      }

      res.json({ success: true, count: sentCount });
    } catch (e) {
      console.error("Reminder dispatch failed:", e);
      res.status(500).json({ error: "Failed to dispatch reminders" });
    }
  });

  // Admin: Broadcast Email to cohorts or custom lists of leads
  app.post("/api/admin/broadcast-email", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const adminUser = req.user as any;
      if (adminUser.role !== 'admin' && adminUser.email !== 'dilpreetsinghverma@gmail.com') {
        return res.status(403).json({ error: "High-level clearing required" });
      }

      const { subject, message, target, customEmails } = req.body;
      if (!subject || !message || !target) {
        return res.status(400).json({ error: "Subject, message, and target cohort are required." });
      }

      let emailsToNotify: string[] = [];

      if (target === 'custom') {
        if (!Array.isArray(customEmails)) {
          return res.status(400).json({ error: "customEmails array is required when target is custom." });
        }
        emailsToNotify = customEmails
          .map(e => e.trim().toLowerCase())
          .filter(e => e.includes('@') && e.length > 3);
      } else {
        const allUsers = await storage.getUsers();
        if (target === 'all') {
          emailsToNotify = allUsers.map(u => u.email);
        } else if (target === 'free') {
          emailsToNotify = allUsers.filter(u => u.plan === 'free').map(u => u.email);
        } else if (target === 'photographers') {
          emailsToNotify = allUsers.filter(u => ['pro', 'elite'].includes(u.plan)).map(u => u.email);
        } else if (target === 'labs') {
          emailsToNotify = allUsers.filter(u => ['lab_monthly', 'lab_half_yearly', 'lab_yearly', 'lab_unlimited'].includes(u.plan)).map(u => u.email);
        }
      }

      // De-duplicate emails
      emailsToNotify = Array.from(new Set(emailsToNotify));

      if (emailsToNotify.length === 0) {
        return res.json({ success: true, count: 0, message: "No recipients match the target cohort." });
      }

      console.log(`[BROADCAST] Starting email broadcast of "${subject}" to ${emailsToNotify.length} targets.`);
      const { sendPromotionalEmail } = await import("./lib/email");

      // Execute dispatch in background (non-blocking)
      (async () => {
        for (let i = 0; i < emailsToNotify.length; i++) {
          const email = emailsToNotify[i];
          try {
            await sendPromotionalEmail(email, subject, message);
            // Throttle 500ms to be safe with SMTP servers
            await new Promise(resolve => setTimeout(resolve, 500));
          } catch (err) {
            console.error(`[BROADCAST] Failed to send to ${email}:`, err);
          }
        }
        console.log(`[BROADCAST] Completed email broadcast of "${subject}" to ${emailsToNotify.length} targets.`);
      })().catch(err => {
        console.error("[BROADCAST] Background error in queue loop:", err);
      });

      res.json({ success: true, count: emailsToNotify.length, message: `Broadcast started in the background to ${emailsToNotify.length} recipients.` });
    } catch (e) {
      console.error("Broadcast failed:", e);
      res.status(500).json({ error: "Failed to start email broadcast" });
    }
  });


  // Update album metadata
  app.patch("/api/albums/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const albumId = req.params.id;
      const userId = (req.user as any).id;
      const isAdmin = isAdminUser(req.user);

      const album = await storage.getAlbum(albumId);
      if (!album) return res.status(404).json({ error: "Album not found" });
      if (album.userId !== userId && !isAdmin) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const allowedFields = [
        "title",
        "date",
        "theme",
        "password",
        "category",
        "bgMusicUrl",
        "sheetSize",
        "sheetCustomWidth",
        "sheetCustomHeight",
        "sheetCustomMode",
        "showInPortfolio",
        "customBusinessName",
        "customBusinessLogo",
        "customContactWhatsApp",
        "isLabAlbum",
        ...(isAdmin ? ["expiresAt", "isPublicDemo", "demoCategory"] : []),
      ] as const;

      const albumUpdates = pickDefined(req.body, allowedFields);

      // Loophole closure & upgrade handler: If upgrading a personal album to a Lab Album (by setting branding or setting isLabAlbum: 1), deduct 1 credit.
      const isSettingBranding = 
        albumUpdates.customBusinessName !== undefined || 
        albumUpdates.customBusinessLogo !== undefined || 
        albumUpdates.customContactWhatsApp !== undefined;
      
      const isUpgradingToLab = albumUpdates.isLabAlbum === 1 && album.isLabAlbum !== 1;

      let creditDeducted = false;

      if ((isSettingBranding || isUpgradingToLab) && album.isLabAlbum !== 1 && !isAdmin) {
        const user = await storage.getUser(userId);
        if (!user) return res.status(404).json({ error: "User not found" });

        const isUserSubscribed = user.plan !== 'free' && user.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt) > new Date();
        const isLabPlan = isUserSubscribed && ['lab_monthly', 'lab_half_yearly', 'lab_yearly', 'lab_unlimited'].includes(user.plan);
        if (!isLabPlan) {
          return res.status(403).json({ 
            error: "Active Lab subscription required", 
            message: "To upgrade to a Lab album or apply custom branding, you need an active Lab subscription." 
          });
        }

        // Try to deduct credit atomically
        const [updatedUser] = await db.update(users)
          .set({ credits: sql`${users.credits} - 1` })
          .where(and(eq(users.id, userId), gt(users.credits, 0)))
          .returning();

        if (!updatedUser) {
          return res.status(403).json({ 
            error: "No credits remaining", 
            message: "You need 1 credit to upgrade this personal album to a Lab album." 
          });
        }
        creditDeducted = true;
      }

      if (Object.keys(albumUpdates).length === 0 && !creditDeducted) {
        return res.json(album);
      }

      let updatedAlbum;
      if (creditDeducted) {
        // Try to upgrade atomically (only if it was not already upgraded)
        const [row] = await db.update(albums)
          .set({ ...albumUpdates, isLabAlbum: 1 })
          .where(and(eq(albums.id, albumId), eq(albums.isLabAlbum, 0)))
          .returning();
        
        updatedAlbum = row;

        if (!updatedAlbum) {
          // Refund credit because concurrent request already upgraded it
          await db.update(users)
            .set({ credits: sql`${users.credits} + 1` })
            .where(eq(users.id, userId));

          // Run the regular update since isLabAlbum is already 1
          const [row2] = await db.update(albums)
            .set(albumUpdates)
            .where(eq(albums.id, albumId))
            .returning();
          updatedAlbum = row2;
        }
      } else {
        // Regular update (already upgraded, or not setting branding, or admin)
        const [row] = await db.update(albums)
          .set(albumUpdates)
          .where(eq(albums.id, albumId))
          .returning();
        updatedAlbum = row;
      }

      res.json(updatedAlbum);
    } catch (e) {
      console.error("Failed to update album:", e);
      res.status(500).json({ error: "Failed to update album" });
    }
  });

  // Track Slide View (Analytics)
  app.post("/api/files/:id/view", async (req, res) => {
    try {
      await storage.incrementFileViews(req.params.id);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to track view" });
    }
  });

  // Track Album Engagement (Timer)
  app.post("/api/albums/:id/engage", async (req, res) => {
    try {
      const { seconds } = req.body;
      if (typeof seconds !== 'number') return res.status(400).json({ error: "Invalid duration" });
      await storage.incrementEngagementTime(req.params.id, seconds);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to track duration" });
    }
  });

  // Re-arrange album sheets
  app.patch("/api/albums/:id/files/order", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const album = await storage.getAlbum(req.params.id);
      if (!album) return res.status(404).json({ error: "Album not found" });
      if (album.userId !== (req.user as any).id && !isAdminUser(req.user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const { fileOrders } = req.body; // Array of { id: string, orderIndex: number }
      if (!Array.isArray(fileOrders)) return res.status(400).json({ error: "Invalid order data" });

      const albumFiles = await storage.getFilesByAlbum(req.params.id);
      const validIds = new Set(albumFiles.map(f => f.id));
      const safeOrders = fileOrders.filter((f: any) => f && validIds.has(f.id) && typeof f.orderIndex === "number");

      await Promise.all(
        safeOrders.map((f: any) => storage.updateFile(f.id, { orderIndex: f.orderIndex }))
      );

      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to update sheet order" });
    }
  });


  // Unlock protected album
  app.post("/api/albums/:id/unlock", async (req, res) => {
    try {
      const album = await storage.getAlbum(req.params.id);
      if (!album) return res.status(404).json({ error: "Album not found" });

      if (!album.password || req.body.password === album.password) {
        (req.session as any)[`unlocked_${album.id}`] = true;
        return res.json({ success: true });
      }

      res.status(401).json({ error: "Incorrect password" });
    } catch (e) {
      res.status(500).json({ error: "Unlock failed" });
    }
  });

  // Delete album (Clean up database)
  app.delete("/api/albums/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const album = await storage.getAlbum(req.params.id);
      if (!album) return res.status(404).json({ error: "Album not found" });
      if (album.userId !== (req.user as any).id && !isAdminUser(req.user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      await storage.deleteFilesByAlbum(req.params.id);
      await storage.deleteAlbum(req.params.id);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to delete album" });
    }
  });

  // Delete sheet/file
  app.delete("/api/files/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const file = await storage.getFile(req.params.id);
      if (!file) return res.status(404).json({ error: "File not found" });

      const album = await storage.getAlbum(file.albumId);
      if (!album) return res.status(404).json({ error: "Album not found" });

      if (album.userId !== (req.user as any).id && !isAdminUser(req.user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      await storage.deleteFile(req.params.id);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Failed to delete file" });
    }
  });

  // Update file metadata (e.g. change cover image url)
  app.patch("/api/files/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const file = await storage.getFile(req.params.id);
      if (!file) return res.status(404).json({ error: "File not found" });

      const album = await storage.getAlbum(file.albumId);
      if (!album) return res.status(404).json({ error: "Album not found" });

      if (album.userId !== (req.user as any).id && !isAdminUser(req.user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const fileUpdates = pickDefined(req.body, ["filePath", "fileType", "orderIndex"]);
      if (Object.keys(fileUpdates).length === 0) {
        return res.json(file);
      }

      const updated = await storage.updateFile(req.params.id, fileUpdates);
      res.json(updated);
    } catch (e) {
      res.status(500).json({ error: "Failed to update file" });
    }
  });

  // Upload files (Supports both Direct Binary Upload & Meta-only Metadata)
  // We move multer INSIDE to allow JSON requests to pass through without being blocked
  app.post("/api/albums/:albumId/files", (req, res, next) => {
    if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
    // If it's a JSON batch from the client uploader, skip Multer
    if (req.headers["content-type"]?.includes("application/json")) {
      return next();
    }
    // Otherwise, use Multer for binary fallback
    upload.array("files", 100)(req, res, next);
  }, async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const album = await storage.getAlbum(req.params.albumId);
      if (!album) return res.status(404).json({ error: "Album not found" });
      if (album.userId !== (req.user as any).id && !isAdminUser(req.user)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      // HANDLE JSON BATCH UPLOAD (From Client-side direct Cloudinary uploads)
      if (req.body && req.body.files && Array.isArray(req.body.files)) {
        console.log(`Syncing ${req.body.files.length} remote assets from client for album ${req.params.albumId}`);
        const results = await Promise.all(
          req.body.files.map(async (f: any) => {
            return await storage.createFile({
              albumId: req.params.albumId,
              filePath: f.filePath,
              fileType: f.fileType || "sheet",
              orderIndex: f.orderIndex ?? 0,
            });
          })
        );
        return res.json(results);
      }

      // FALLBACK TO MULTIPART BINARY UPLOAD 
      const multerFiles = req.files as Express.Multer.File[];
      if (!multerFiles || multerFiles.length === 0) {
        return res.status(400).json({ error: "Sync Error: No data received. Use application/json for batch sync or multipart for direct upload." });
      }

      console.log(`Processing direct binary upload: ${multerFiles.length} files`);
      const useCloudinary = !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
      const startTime = Date.now();

      // Parallel processing with Concurrency Control (Batches of 5)
      const CONCURRENCY_LIMIT = 5;
      const uploadResults: any[] = [];

      for (let i = 0; i < multerFiles.length; i += CONCURRENCY_LIMIT) {
        const chunk = multerFiles.slice(i, i + CONCURRENCY_LIMIT);
        const chunkResults = await Promise.all(
          chunk.map(async (file, indexInChunk) => {
            const globalIndex = i + indexInChunk;
            const fileType = req.body[`fileType_${globalIndex}`] || "sheet";
            let bufferToUpload = file.buffer;

            // Optional Compression logic (Safe import for serverless)
            if (file.size > 5 * 1024 * 1024) {
              try {
                const sharp = (await import('sharp')).default;
                bufferToUpload = await sharp(file.buffer)
                  .resize(3000, 3000, { fit: 'inside', withoutEnlargement: true })
                  .jpeg({ quality: 80 })
                  .toBuffer();
              } catch (se) { /* skip compression */ }
            }

            let filePath = "";
            if (useCloudinary) {
              const cloudinaryResult = await streamUpload(bufferToUpload);
              filePath = cloudinaryResult.secure_url;
            } else {
              const filename = `${req.params.albumId}_${Date.now()}_${globalIndex}${path.extname(file.originalname)}`;
              const localPath = path.join(uploadDir, filename);
              fs.writeFileSync(localPath, file.buffer);
              filePath = `/uploads/${filename}`;
            }

            return await storage.createFile({
              albumId: req.params.albumId,
              filePath,
              fileType,
              orderIndex: globalIndex,
            });
          })
        );
        uploadResults.push(...chunkResults);
      }

      res.json(uploadResults);
    } catch (e) {
      console.error("Critical upload failure:", e);
      res.status(500).json({
        error: "Server synchronization failed",
        message: e instanceof Error ? e.message : "Internal error"
      });
    }
  });


  // Serve uploaded files
  app.get("/uploads/:filename", (req, res) => {
    const filePath = path.join(uploadDir, path.basename(req.params.filename));
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File not found" });
    }
    res.sendFile(filePath);
  });

  // Admin: Get Cloudflare R2 Storage Usage
  app.get("/api/admin/cloud-usage", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      if (!isAdminUser(req.user)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      const database = getDb();
      let r2Stats: Awaited<ReturnType<typeof listR2BucketStats>>;
      let albumCount = 0;
      let totalFiles = 0;
      let r2Files = 0;
      let cloudinaryFiles = 0;

      if (database) {
        const [stats, albumRows, fileRows] = await Promise.all([
          listR2BucketStats(),
          database.select({ id: albums.id }).from(albums),
          database.select({ filePath: files.filePath }).from(files),
        ]);
        r2Stats = stats;
        albumCount = albumRows.length;
        totalFiles = fileRows.length;
        for (const f of fileRows) {
          if (f.filePath?.includes('r2.dev') || f.filePath?.includes('r2.cloudflarestorage')) {
            r2Files++;
          } else if (f.filePath?.includes('cloudinary')) {
            cloudinaryFiles++;
          }
        }
      } else {
        r2Stats = await listR2BucketStats();
        const allAlbums = await storage.getAllAlbums();
        albumCount = allAlbums.length;
        for (const album of allAlbums) {
          const albumFiles = await storage.getFilesByAlbum(album.id);
          totalFiles += albumFiles.length;
          for (const f of albumFiles) {
            if (f.filePath?.includes('r2.dev') || f.filePath?.includes('r2.cloudflarestorage')) {
              r2Files++;
            } else if (f.filePath?.includes('cloudinary')) {
              cloudinaryFiles++;
            }
          }
        }
      }

      const FREE_TIER_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
      const usedPercent = (r2Stats.totalSize / FREE_TIER_BYTES) * 100;
      const avgAlbumSize = albumCount > 0 ? r2Stats.totalSize / albumCount : 300 * 1024 * 1024;
      const estimatedAlbumsRemaining = Math.max(0, Math.floor((FREE_TIER_BYTES - r2Stats.totalSize) / avgAlbumSize));

      res.json({
        provider: 'cloudflare_r2',
        bucket: process.env.R2_BUCKET_NAME || 'eventfold-media',
        storage: {
          used_bytes: r2Stats.totalSize,
          free_tier_bytes: FREE_TIER_BYTES,
          used_percent: Math.min(usedPercent, 100),
          cost_per_gb: 0.015,
        },
        bandwidth: {
          egress_cost: 0,
          note: 'Cloudflare R2 has ZERO egress fees',
        },
        objects: {
          total: r2Stats.totalObjects,
          folders: r2Stats.folderStats,
        },
        platform: {
          total_albums: albumCount,
          total_files: totalFiles,
          r2_files: r2Files,
          cloudinary_legacy_files: cloudinaryFiles,
          estimated_albums_remaining: estimatedAlbumsRemaining,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (e: any) {
      console.error("Cloud usage fetch failed:", e);
      res.status(500).json({ error: "Failed to fetch cloud usage", details: e.message });
    }
  });

  // Public: Submit album rating (Feedback Collector)
  app.post("/api/albums/:id/rate", async (req, res) => {
    try {
      const { rating } = req.body;
      if (typeof rating !== 'number' || rating < 1 || rating > 5) {
        return res.status(400).json({ error: "Rating must be 1-5" });
      }
      const album = await storage.getAlbum(req.params.id);
      if (!album) return res.status(404).json({ error: "Album not found" });

      const currentTotal = album.totalRatings || 0;
      const currentAvg = album.avgRating || 0;
      // avgRating is stored as 0-50 (multiply by 10 for precision)
      const ratingScaled = rating * 10;
      const newTotal = currentTotal + 1;
      const newAvg = Math.round((currentAvg * currentTotal + ratingScaled) / newTotal);

      await storage.updateAlbum(req.params.id, { avgRating: newAvg, totalRatings: newTotal });
      res.json({ success: true, avgRating: newAvg / 10, totalRatings: newTotal });
    } catch (e) {
      res.status(500).json({ error: "Failed to submit rating" });
    }
  });

  // Admin: Storage Cleanup Scanner (find orphan files in Cloudinary)
  app.get("/api/admin/storage-cleanup", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      if (!isAdminUser(req.user)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
      const apiKey = process.env.CLOUDINARY_API_KEY;
      const apiSecret = process.env.CLOUDINARY_API_SECRET;

      if (!cloudName || !apiKey || !apiSecret) {
        return res.status(500).json({ error: "Cloudinary credentials not configured" });
      }

      const auth = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');

      const fetchCloudinaryResources = async (resourceType: 'image' | 'video', maxPages: number) => {
        const resources: any[] = [];
        let nextCursor: string | undefined;
        for (let page = 0; page < maxPages; page++) {
          const params = new URLSearchParams({ max_results: '500' });
          if (nextCursor) params.append('next_cursor', nextCursor);

          const cloudRes = await fetch(
            `https://api.cloudinary.com/v1_1/${cloudName}/resources/${resourceType}?${params}`,
            { headers: { Authorization: `Basic ${auth}` } }
          );

          if (!cloudRes.ok) {
            if (page === 0) {
              const errBody = await cloudRes.json().catch(() => null);
              throw new Error(errBody?.error?.message || `Cloudinary ${resourceType} API returned HTTP ${cloudRes.status}`);
            }
            break;
          }
          const data = await cloudRes.json();
          resources.push(...(data.resources || []));
          nextCursor = data.next_cursor;
          if (!nextCursor) break;
        }
        return resources;
      };

      const loadDbPaths = async () => {
        const allDbPaths = new Set<string>();
        const database = getDb();

        if (database) {
          const [dbFiles, dbAlbums, dbSettings, dbUsers] = await Promise.all([
            database.select({ filePath: files.filePath }).from(files),
            database.select({ bgMusicUrl: albums.bgMusicUrl, customBusinessLogo: albums.customBusinessLogo }).from(albums),
            database.select({ businessLogo: settings.businessLogo }).from(settings),
            database.select({ avatar: users.avatar }).from(users),
          ]);

          for (const f of dbFiles) {
            if (f.filePath) allDbPaths.add(f.filePath);
          }
          for (const a of dbAlbums) {
            if (a.bgMusicUrl) allDbPaths.add(a.bgMusicUrl);
            if (a.customBusinessLogo) allDbPaths.add(a.customBusinessLogo);
          }
          for (const s of dbSettings) {
            if (s.businessLogo && s.businessLogo.includes('cloudinary')) {
              allDbPaths.add(s.businessLogo);
            }
          }
          for (const u of dbUsers) {
            if (u.avatar && u.avatar.includes('cloudinary')) {
              allDbPaths.add(u.avatar);
            }
          }
          return allDbPaths;
        }

        const allAlbums = await storage.getAllAlbums();
        for (const album of allAlbums) {
          const albumFiles = await storage.getFilesByAlbum(album.id);
          for (const f of albumFiles) {
            allDbPaths.add(f.filePath);
          }
          if (album.bgMusicUrl) allDbPaths.add(album.bgMusicUrl);
          if (album.customBusinessLogo) allDbPaths.add(album.customBusinessLogo);
        }

        const allUsers = await storage.getUsers();
        for (const u of allUsers) {
          try {
            const s = await storage.getSettings(u.id);
            if (s?.businessLogo && s.businessLogo.includes('cloudinary')) {
              allDbPaths.add(s.businessLogo);
            }
          } catch (e) {}
          if (u.avatar && u.avatar.includes('cloudinary')) {
            allDbPaths.add(u.avatar);
          }
        }
        return allDbPaths;
      };

      const [imageResources, videoResources, allDbPaths] = await Promise.all([
        fetchCloudinaryResources('image', 10),
        fetchCloudinaryResources('video', 5),
        loadDbPaths(),
      ]);

      const allCloudResources = [...imageResources, ...videoResources];
      const dbPathsList = Array.from(allDbPaths);

      // Find orphans (in Cloudinary but NOT referenced ANYWHERE in the platform)
      const orphans = allCloudResources.filter(r => {
        if (allDbPaths.has(r.secure_url)) return false;
        return !dbPathsList.some(dbPath => dbPath.includes(r.public_id));
      });

      const orphanSize = orphans.reduce((acc: number, r: any) => acc + (r.bytes || 0), 0);

      res.json({
        total_cloud_resources: allCloudResources.length,
        total_db_files: allDbPaths.size,
        orphan_count: orphans.length,
        orphan_size_bytes: orphanSize,
        orphans: orphans.slice(0, 50).map(r => ({
          public_id: r.public_id,
          url: r.secure_url,
          format: r.format,
          bytes: r.bytes,
          created_at: r.created_at,
          resource_type: r.resource_type,
        })),
      });
    } catch (e: any) {
      console.error("Storage cleanup scan failed:", e);
      res.status(500).json({ error: e.message || "Cleanup scan failed", details: e.message });
    }
  });

  // Admin: Delete orphan file from Cloudinary (supports slashes via query param or wildcard path)
  const handleDeleteOrphan = async (req: Request, res: Response) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      if (!isAdminUser(req.user)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
      const apiKey = process.env.CLOUDINARY_API_KEY;
      const apiSecret = process.env.CLOUDINARY_API_SECRET;
      if (!cloudName || !apiKey || !apiSecret) {
        return res.status(500).json({ error: "Cloudinary credentials not configured" });
      }

      const rawId = typeof req.query.publicId === 'string' ? req.query.publicId : (req.params[0] || req.params.publicId || '');
      const publicId = decodeURIComponent(rawId);
      if (!publicId) {
        return res.status(400).json({ error: "Missing publicId" });
      }

      const resourceType = req.query.resourceType === 'video' ? 'video' : 'image';
      const auth = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');

      const delRes = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/resources/${resourceType}/upload?public_ids=${encodeURIComponent(publicId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Basic ${auth}` }
        }
      );

      if (!delRes.ok) {
        const errBody = await delRes.json().catch(() => null);
        return res.status(500).json({ error: errBody?.error?.message || "Failed to delete from Cloudinary" });
      }

      res.json({ success: true, deleted: publicId });
    } catch (e: any) {
      res.status(500).json({ error: "Delete failed", details: e.message });
    }
  };
  app.delete("/api/admin/storage-cleanup", handleDeleteOrphan);
  app.delete("/api/admin/storage-cleanup/*", handleDeleteOrphan);
  // (Legacy Stripe Methods removed - now using /api/billing routes)

  // Admin: Export Users to CSV
  app.get("/api/admin/export-users", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      const allUsers = await storage.getUsers();
      
      const { filter } = req.query;
      let targetUsers = allUsers;
      let filename = "eventfold_users.csv";

      if (filter === 'studio') {
        targetUsers = allUsers.filter(u => ['pro', 'elite'].includes(u.plan || ''));
        filename = "eventfold_studio_users.csv";
      } else if (filter === 'labs') {
        targetUsers = allUsers.filter(u => ['lab_monthly', 'lab_half_yearly', 'lab_yearly', 'lab_unlimited'].includes(u.plan || ''));
        filename = "eventfold_labs_users.csv";
      } else if (filter === 'free') {
        targetUsers = allUsers.filter(u => (u.plan || 'free') === 'free');
        filename = "eventfold_free_users.csv";
      }

      const csvHeader = "ID,Name,Email,Plan,Credits,Role,Verified,Joined Date\n";
      const csvRows = targetUsers.map(u => {
        const name = `"${(u.name || "").replace(/"/g, '""')}"`;
        const email = `"${(u.email || "").replace(/"/g, '""')}"`;
        const plan = u.plan || 'free';
        const joined = u.createdAt ? new Date(u.createdAt).toISOString() : '';
        return `${u.id},${name},${email},${plan},${u.credits},${u.role},${u.isVerified ? 'Yes' : 'No'},${joined}`;
      }).join('\n');

      const csvData = csvHeader + csvRows;

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csvData);
    } catch (e: any) {
      console.error("CSV Export failed:", e);
      res.status(500).json({ error: "Export failed", details: e.message });
    }
  });

  // Client: Get Active Broadcast
  app.get("/api/broadcasts/active", async (req, res) => {
    try {
      const activeBroadcasts = await db.select().from(broadcasts).where(eq(broadcasts.isActive, 1)).orderBy(desc(broadcasts.createdAt)).limit(1);
      if (activeBroadcasts.length > 0) {
        res.json({ success: true, broadcast: activeBroadcasts[0] });
      } else {
        res.json({ success: true, broadcast: null });
      }
    } catch (e: any) {
      console.error("Failed to fetch broadcast:", e);
      res.status(500).json({ error: "Fetch failed", details: e.message });
    }
  });

  // Admin: Manage Broadcasts
  app.post("/api/admin/broadcasts", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      const { message, type, isActive } = req.body;

      // Always deactivate all other broadcasts first
      await db.update(broadcasts).set({ isActive: 0 });

      if (isActive && message) {
        // Create new broadcast
        await db.insert(broadcasts).values({ message, type: type || 'info', isActive: 1 });
      }

      res.json({ success: true });
    } catch (e: any) {
      console.error("Broadcast update failed:", e);
      res.status(500).json({ error: "Update failed", details: e.message });
    }
  });

  // Admin: Analytics Dashboard Data
  app.get("/api/admin/analytics", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      // Calculate the date 30 days ago
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      // Fetch users and albums from the last 30 days
      const recentUsers = await db.select({ createdAt: users.createdAt }).from(users);
      const recentAlbums = await db.select({ createdAt: albums.createdAt }).from(albums);

      // Initialize map for the last 30 days
      const chartDataMap = new Map<string, { date: string; signups: number; albums: number }>();
      for (let i = 29; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        chartDataMap.set(dateStr, { date: dateStr, signups: 0, albums: 0 });
      }

      // Group users
      recentUsers.forEach((u: any) => {
        if (!u.createdAt) return;
        const dateStr = new Date(u.createdAt).toISOString().split('T')[0];
        if (chartDataMap.has(dateStr)) {
          chartDataMap.get(dateStr)!.signups += 1;
        }
      });

      // Group albums
      recentAlbums.forEach((a: any) => {
        if (!a.createdAt) return;
        const dateStr = new Date(a.createdAt).toISOString().split('T')[0];
        if (chartDataMap.has(dateStr)) {
          chartDataMap.get(dateStr)!.albums += 1;
        }
      });

      const chartData = Array.from(chartDataMap.values());

      // Get some top line stats
      const totalUsers = recentUsers.length;
      const totalAlbums = recentAlbums.length;

      // Get referral program metrics
      const totalReferralsList = await db.select().from(referrals);
      const referralStats = {
        total: totalReferralsList.length,
        joined: totalReferralsList.filter((r: any) => r.status === 'joined').length,
        verified: totalReferralsList.filter((r: any) => r.status === 'verified').length,
        completed: totalReferralsList.filter((r: any) => r.status === 'completed').length,
        rewarded: totalReferralsList.filter((r: any) => r.status === 'rewarded').length,
      };

      res.json({
        success: true,
        chartData,
        stats: {
          totalUsers,
          totalAlbums,
          referralStats,
        }
      });

    } catch (e: any) {
      console.error("Analytics fetch failed:", e);
      res.status(500).json({ error: "Analytics fetch failed", details: e.message });
    }
  });

  // Cron: Trigger album expiry notifications and cleanup
  app.get("/api/cron/check-notifications", async (req, res) => {
    const stagingCronBlock = getStagingCronBlock();
    if (stagingCronBlock) {
      return res.status(stagingCronBlock.status).json({ error: stagingCronBlock.error });
    }
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = req.headers.authorization;
    
    // Allow execution if CRON_SECRET is not configured (for easy testing/local dev)
    // or if it matches the Vercel Cron header / secret query param
    const token = authHeader ? authHeader.replace("Bearer ", "") : req.query.secret;
    
    if (cronSecret && token !== cronSecret) {
      return res.status(401).json({ error: "Unauthorized cron trigger" });
    }

    console.log("[CRON] Expiry notification and cleanup cron trigger initiated.");
    try {
      const { checkAndSendAlbumExpiryNotifications, checkAndSendSubscriptionExpiryNotifications } = await import("./lib/notifications");
      await checkAndSendAlbumExpiryNotifications();
      await checkAndSendSubscriptionExpiryNotifications();
      await storage.cleanupExpiredAlbums();
      res.json({ success: true, message: "Notifications and cleanup successfully processed." });
    } catch (err: any) {
      console.error("[CRON] Cron execution failed:", err);
      res.status(500).json({ error: "Cron execution failed", details: err.message });
    }
  });

  // --- Kiosk & Promo Code Endpoints ---

  app.post("/api/admin/exhibitions", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      const { name, prefix } = req.body;
      if (!name || !prefix) return res.status(400).json({ error: "Name and prefix required" });

      const exhibition = await storage.createExhibition(name, prefix);
      res.json({ success: true, exhibition });
    } catch (e: any) {
      console.error("Failed to create exhibition:", e);
      res.status(500).json({ error: "Failed to create exhibition" });
    }
  });

  app.get("/api/admin/exhibitions", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      if (!isAdminUser(req.user)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }
      const exhibitions = await storage.getExhibitions();
      res.json({ success: true, exhibitions });
    } catch (e: any) {
      res.status(500).json({ error: "Failed to fetch exhibitions" });
    }
  });

  app.get("/api/admin/exhibitions/:id", async (req, res) => {
    try {
      const exhibition = await storage.getExhibition(req.params.id);
      if (!exhibition) return res.status(404).json({ error: "Exhibition not found" });
      res.json({ success: true, exhibition });
    } catch (e: any) {
      res.status(500).json({ error: "Failed to fetch exhibition" });
    }
  });

  app.get("/api/admin/exhibitions/:id/leads", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }
      const leads = await storage.getKioskLeads(req.params.id);
      res.json({ success: true, leads });
    } catch (e: any) {
      res.status(500).json({ error: "Failed to fetch leads" });
    }
  });

  app.post("/api/admin/leads", async (req, res) => {
    try {
      const { exhibitionId, name, email } = req.body;
      if (!exhibitionId || !name || !email) return res.status(400).json({ error: "Exhibition ID, name, and email required" });

      const lead = await storage.createKioskLead({ exhibitionId, name, email });
      res.json({ success: true, lead });
    } catch (e: any) {
      console.error("Failed to capture lead:", e);
      res.status(500).json({ error: "Failed to capture lead" });
    }
  });

  app.delete("/api/admin/leads/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      await storage.deleteKioskLead(req.params.id);
      res.json({ success: true, message: "Lead deleted successfully" });
    } catch (e: any) {
      console.error("Failed to delete lead:", e);
      res.status(500).json({ error: "Failed to delete lead" });
    }
  });

  app.post("/api/admin/exhibitions/:id/promo/send", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Admin privilege required" });
      }

      const exhibition = await storage.getExhibition(req.params.id);
      if (!exhibition) return res.status(404).json({ error: "Exhibition not found" });

      const leads = await storage.getKioskLeads(req.params.id);
      let sentCount = 0;

      // Import the mass mailer
      const { sendPromotionalEmail } = await import("./lib/email");

      for (const lead of leads) {
        // Generate a unique 8 character promo code using exhibition prefix
        const code = `${exhibition.prefix.toUpperCase()}-` + crypto.randomBytes(4).toString("hex").toUpperCase();
        await storage.createPromoCode(code);

        const emailHtml = `
          <h2 style="color: white; font-size: 24px;">Thank you for visiting EventFold Studio!</h2>
          <p>It was great meeting you at the exhibition. As promised, here is your exclusive promo code to get <strong>1 FREE Album Credit</strong>.</p>
          <div style="background: #1e1e2e; padding: 20px; border-radius: 12px; text-align: center; margin: 20px 0;">
            <span style="font-size: 32px; font-weight: bold; letter-spacing: 5px; color: #8b5cf6;">${code}</span>
          </div>
          <p>Sign up at <a href="${getSafeTemplateBaseUrl("https://eventfoldstudio.com")}" style="color: #8b5cf6;">${getSafeTemplateBaseUrl("https://eventfoldstudio.com").replace(/^https?:\/\//, "")}</a>, head to your Dashboard, and redeem this code instantly.</p>
        `;

        await sendPromotionalEmail(lead.email, "Your Free EventFold Studio Credit! 🎁", emailHtml);
        sentCount++;
        
        // 1.5 second delay to avoid spam/rate limits
        await new Promise(resolve => setTimeout(resolve, 1500));
      }

      res.json({ success: true, message: `Sent ${sentCount} promo codes successfully.` });
    } catch (e: any) {
      console.error("Failed to send promos:", e);
      res.status(500).json({ error: "Failed to send promo codes" });
    }
  });

  // Validate a discount promo code (no redemption, just check)
  app.post("/api/billing/validate-promo", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const reqUser = req.user as any;
      const userId = reqUser.id;
      const { code } = req.body;
      if (!code) return res.status(400).json({ error: "Code required" });

      const promo = await storage.getPromoCode(code.trim().toUpperCase());
      if (!promo) return res.status(404).json({ error: "Invalid code. Please check and try again." });
      if (promo.type !== 'discount') return res.status(400).json({ error: "This is a gift code, not a discount code. Use 'Claim Free Credits' instead.", isGiftCode: true });
      if (promo.isUsed === 1 || promo.currentUses >= promo.maxUses) return res.status(400).json({ error: "This code has expired or reached its usage limit." });
      if (promo.expiresAt && new Date(promo.expiresAt) < new Date()) return res.status(400).json({ error: "This discount code has expired." });

      const hasRedeemed = await storage.hasUserRedeemedPromo(promo.id, userId);
      if (hasRedeemed) return res.status(400).json({ error: "You have already used this discount code on a previous purchase." });

      // First-purchase-only restriction: reject if user already has an active plan/subscription
      if (promo.affiliateName === 'FIRST_PURCHASE_ONLY') {
        const hasPurchased = reqUser.plan !== 'free' || (reqUser.subscriptionExpiresAt && new Date(reqUser.subscriptionExpiresAt) > new Date());
        if (hasPurchased) {
          return res.status(400).json({ error: "This offer is only available for first-time buyers who haven't purchased a plan yet." });
        }
      }

      res.json({
        valid: true,
        discountPercentage: promo.discountPercentage,
        affiliateName: promo.affiliateName,
      });
    } catch (e: any) {
      console.error("validate-promo error:", e);
      res.status(500).json({ error: "Failed to validate code" });
    }
  });

  app.post("/api/billing/redeem-promo", async (req, res) => {

    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const userId = (req.user as any).id;
      const { code } = req.body;

      if (!code) return res.status(400).json({ error: "Promo code is required" });

      const promo = await storage.getPromoCode(code.trim().toUpperCase());
      if (!promo) {
        return res.status(404).json({ error: "Invalid promo code" });
      }

      if (promo.type === 'discount') {
        return res.status(400).json({ error: "This is a discount code. Please apply it during checkout." });
      }

      if (promo.isUsed === 1 || promo.currentUses >= promo.maxUses) {
        return res.status(400).json({ error: "This promo code has reached its maximum number of uses" });
      }

      const hasRedeemed = await storage.hasUserRedeemedPromo(promo.id, userId);
      if (hasRedeemed) {
        return res.status(400).json({ error: "You have already redeemed this promo code" });
      }

      if (promo.expiresAt && new Date(promo.expiresAt) < new Date()) {
        return res.status(400).json({ error: "This promo code has expired" });
      }

      // Mark used and add credit
      const creditsToAdd = promo.credits || 1;
      await storage.markPromoCodeUsed(promo.id, userId);
      await storage.addCredit(userId, creditsToAdd);

      res.json({ success: true, message: `${creditsToAdd} Free Album Credit${creditsToAdd > 1 ? 's' : ''} added to your account!` });
    } catch (e: any) {
      console.error("Failed to redeem promo:", e);
      res.status(500).json({ error: "Failed to redeem promo code" });
    }
  });

  app.get("/api/admin/promo/redemptions", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      
      const redemptions = await storage.getPromoRedemptionsWithDetails();
      res.json(redemptions);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Failed to fetch redemptions" });
    }
  });

  app.post("/api/admin/promo/generate", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      
      const { prefix, count, expiresAt, credits, isGlobal, maxUses, type, discountPercentage, affiliateName } = req.body;
      const numCodes = parseInt(count) || 1;
      const creds = parseInt(credits) || 1;
      const mUses = parseInt(maxUses) || 1;
      const promoType = type === 'discount' ? 'discount' : 'credits';
      const discPct = type === 'discount' ? parseInt(discountPercentage) || 0 : null;
      const affName = type === 'discount' && affiliateName ? affiliateName : null;
      const prefixStr = (prefix || "PROMO").toUpperCase().replace(/[^A-Z0-9,]/g, '');
      
      let expiryDate: Date | null = null;
      if (expiresAt) {
        expiryDate = new Date(expiresAt);
      }

      const generatedCodes: string[] = [];
      const skippedCodes: string[] = [];
      
      if (isGlobal && prefixStr) {
        // Global mode: exactly one or multiple comma-separated codes, with maxUses
        const names = prefixStr.split(',').map((n: string) => n.trim()).filter(Boolean);
        for (const name of names) {
          // Check if code already exists — return it instead of failing
          const existing = await storage.getPromoCode(name);
          if (existing) {
            skippedCodes.push(name);
            generatedCodes.push(name); // still return it so user can copy
          } else {
            await storage.createPromoCode(name, expiryDate, creds, mUses, promoType, discPct, affName);
            generatedCodes.push(name);
          }
        }
      } else {
        // Bulk random mode
        for (let i = 0; i < numCodes; i++) {
          const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
          const codeString = prefixStr ? `${prefixStr}-${randomPart}` : randomPart;
          await storage.createPromoCode(codeString, expiryDate, creds, 1, promoType, discPct, affName);
          generatedCodes.push(codeString);
        }
      }

      res.json({ success: true, codes: generatedCodes, alreadyExisted: skippedCodes });
    } catch (e: any) {
      console.error("Failed to generate promo codes:", e);
      res.status(500).json({ error: "Failed to generate promo codes" });
    }
  });

  // List all promo codes (admin)
  app.get("/api/admin/promo/list", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      const codes = await storage.getAllPromoCodes();
      res.json(codes);
    } catch (e: any) {
      console.error("Failed to list promo codes:", e);
      res.status(500).json({ error: "Failed to list promo codes" });
    }
  });

  // Delete a promo code (admin)
  app.delete("/api/admin/promo/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      await storage.deletePromoCode(req.params.id);
      res.json({ success: true });
    } catch (e: any) {
      console.error("Failed to delete promo code:", e);
      res.status(500).json({ error: "Failed to delete promo code" });
    }
  });

  // Set a promo code to unlimited uses (admin)
  app.patch("/api/admin/promo/:id/max-uses", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
      if (user.role !== 'admin' && !adminEmails.includes(user.email)) {
        return res.status(403).json({ error: "Forbidden" });
      }
      const maxUses = parseInt(req.body.maxUses) || 99999;
      await storage.updatePromoMaxUses(req.params.id, maxUses);
      res.json({ success: true });
    } catch (e: any) {
      console.error("Failed to update promo max uses:", e);
      res.status(500).json({ error: "Failed to update" });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PHOTO SELECTION & ORIGINAL FILE SORTER SCRIPT APIs
  // ══════════════════════════════════════════════════════════════════════════

  const sanitizeScriptPathSegment = (value: string): string =>
    String(value || "")
      .replace(/["%&|<>^!\r\n`$;]/g, "")
      .replace(/[\\/]+/g, "")
      .trim();

  const RAW_EXTENSIONS = ["CR2", "CR3", "NEF", "ARW", "DNG", "RAF", "ORF", "RW2"];
  const ACTIVE_PREVIEW_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days for client selection
  const FINALIZED_PREVIEW_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days after finalization for script download

  // Auto-clean expired compressed R2 previews while preserving project + filename list + sorter scripts
  const cleanupExpiredSelectionPreviews = async (database: any, specificProjectId?: string) => {
    try {
      const now = new Date();
      const conditions = [
        isNull(selectionProjects.previewsClearedAt),
        isNotNull(selectionProjects.previewsExpireAt),
        lte(selectionProjects.previewsExpireAt, now),
      ];
      if (specificProjectId) {
        conditions.push(eq(selectionProjects.id, specificProjectId));
      }

      const expiredProjects = await database
        .select({ id: selectionProjects.id })
        .from(selectionProjects)
        .where(and(...conditions))
        .limit(20);

      if (expiredProjects.length === 0) return;

      const expiredIds = expiredProjects.map((p: any) => p.id);
      const photoRows = await database
        .select({ filePath: selectionPhotos.filePath })
        .from(selectionPhotos)
        .where(inArray(selectionPhotos.projectId, expiredIds));

      const urls = photoRows.map((r: any) => String(r.filePath || "")).filter(Boolean);
      if (urls.length > 0) {
        await deleteObjectsByUrlsFromR2(urls);
      }

      await database
        .update(selectionPhotos)
        .set({ filePath: "" })
        .where(inArray(selectionPhotos.projectId, expiredIds));

      await database
        .update(selectionProjects)
        .set({ previewsClearedAt: now })
        .where(inArray(selectionProjects.id, expiredIds));
    } catch (err) {
      console.error("Failed auto-cleaning expired selection previews:", err);
    }
  };

  // Photographer: List my selection projects with counts
  app.get("/api/selection/projects", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const userId = (req.user as any).id;
      const database = getDb();
      if (!database) return res.json([]);

      await cleanupExpiredSelectionPreviews(database);

      const projects = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.userId, userId))
        .orderBy(desc(selectionProjects.createdAt));

      if (projects.length === 0) return res.json([]);

      const projectIds = projects.map((p: any) => p.id);
      const photoRows = await database
        .select({
          projectId: selectionPhotos.projectId,
          folderName: selectionPhotos.folderName,
          filePath: selectionPhotos.filePath,
          isSelected: selectionPhotos.isSelected,
        })
        .from(selectionPhotos)
        .where(inArray(selectionPhotos.projectId, projectIds));

      const statsMap = new Map<
        string,
        { totalPhotos: number; selectedCount: number; folders: Set<string>; previewUrl: string | null }
      >();

      for (const row of photoRows) {
        let entry = statsMap.get(row.projectId);
        if (!entry) {
          entry = { totalPhotos: 0, selectedCount: 0, folders: new Set(), previewUrl: null };
          statsMap.set(row.projectId, entry);
        }
        entry.totalPhotos++;
        if (row.isSelected === 1) entry.selectedCount++;
        if (row.folderName) entry.folders.add(row.folderName);
        if (!entry.previewUrl && row.filePath) entry.previewUrl = row.filePath;
      }

      const enriched = projects.map((p: any) => {
        const s = statsMap.get(p.id);
        return {
          ...p,
          totalPhotos: s?.totalPhotos || 0,
          selectedCount: s?.selectedCount || 0,
          folderCount: s?.folders.size || 0,
          previewUrl: s?.previewUrl || null,
        };
      });

      res.json(enriched);
    } catch (e: any) {
      console.error("Failed to fetch selection projects:", e);
      res.status(500).json({ error: "Failed to fetch selection projects" });
    }
  });

  // Photographer: Create a new selection project
  app.post("/api/selection/projects", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const userId = (req.user as any).id;
      const user = await storage.getUser(userId);
      if (!user) return res.status(404).json({ error: "User not found" });

      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      const isAdmin = isAdminUser(user);
      const isSubscribed =
        user.plan !== "free" &&
        user.subscriptionExpiresAt &&
        new Date(user.subscriptionExpiresAt) > new Date();

      if (!isAdmin && !isSubscribed) {
        const existing = await database
          .select({ id: selectionProjects.id })
          .from(selectionProjects)
          .where(eq(selectionProjects.userId, userId));
        if (existing.length >= 1) {
          return res.status(403).json({
            error: "Free trial limit reached",
            message:
              "Free accounts include 1 trial Photo Selection event (up to 100 photos). Upgrade to any Monthly or Yearly EventFold Studio subscription for unlimited events!",
          });
        }
      }

      const title = String(req.body?.title || "").trim();
      if (title.length < 2) {
        return res.status(400).json({ error: "Project title is required." });
      }

      const maxSelectionsRaw = req.body?.maxSelections ? parseInt(String(req.body.maxSelections), 10) : null;
      const maxSelections = maxSelectionsRaw && maxSelectionsRaw > 0 ? maxSelectionsRaw : null;

      const [created] = await database
        .insert(selectionProjects)
        .values({
          userId,
          title,
          clientName: req.body?.clientName ? String(req.body.clientName).trim() : null,
          clientWhatsApp: req.body?.clientWhatsApp ? String(req.body.clientWhatsApp).trim() : null,
          pinCode: req.body?.pinCode ? String(req.body.pinCode).trim() : null,
          maxSelections,
          status: "active",
          previewsExpireAt: new Date(Date.now() + ACTIVE_PREVIEW_TTL_MS),
        })
        .returning();

      res.json(created);
    } catch (e: any) {
      console.error("Failed to create selection project:", e);
      res.status(500).json({ error: "Failed to create selection project" });
    }
  });

  // Photographer: Get single selection project with all photos
  app.get("/api/selection/projects/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      await cleanupExpiredSelectionPreviews(database, req.params.id);

      const [project] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!project) return res.status(404).json({ error: "Selection project not found" });
      if (project.userId !== user.id && !isAdminUser(user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const photos = await database
        .select()
        .from(selectionPhotos)
        .where(eq(selectionPhotos.projectId, project.id))
        .orderBy(asc(selectionPhotos.folderName), asc(selectionPhotos.orderIndex), asc(selectionPhotos.createdAt));

      res.json({ project, photos });
    } catch (e: any) {
      console.error("Failed to load selection project:", e);
      res.status(500).json({ error: "Failed to load selection project" });
    }
  });

  // Photographer: Update selection project (unlock/finalize/edit metadata)
  app.patch("/api/selection/projects/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      const [existing] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!existing) return res.status(404).json({ error: "Selection project not found" });
      if (existing.userId !== user.id && !isAdminUser(user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const updates: Record<string, any> = {};
      if (req.body?.title !== undefined) updates.title = String(req.body.title).trim() || existing.title;
      if (req.body?.clientName !== undefined) {
        updates.clientName = String(req.body.clientName || "").trim() || null;
      }
      if (req.body?.clientWhatsApp !== undefined) {
        updates.clientWhatsApp = String(req.body.clientWhatsApp || "").trim() || null;
      }
      if (req.body?.pinCode !== undefined) {
        updates.pinCode = String(req.body.pinCode || "").trim() || null;
      }
      if (req.body?.maxSelections !== undefined) {
        const val = parseInt(String(req.body.maxSelections), 10);
        updates.maxSelections = val > 0 ? val : null;
      }
      if (req.body?.status === "active" || req.body?.status === "finalized") {
        updates.status = req.body.status;
        updates.finalizedAt = req.body.status === "finalized" ? new Date() : null;
        if (!existing.previewsClearedAt) {
          updates.previewsExpireAt = new Date(
            Date.now() + (req.body.status === "finalized" ? FINALIZED_PREVIEW_TTL_MS : ACTIVE_PREVIEW_TTL_MS)
          );
        }
      }

      const [updated] = await database
        .update(selectionProjects)
        .set(updates)
        .where(eq(selectionProjects.id, existing.id))
        .returning();

      res.json(updated);
    } catch (e: any) {
      console.error("Failed to update selection project:", e);
      res.status(500).json({ error: "Failed to update selection project" });
    }
  });

  // Photographer: Delete selection project
  app.delete("/api/selection/projects/:id", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      const [existing] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!existing) return res.status(404).json({ error: "Selection project not found" });
      if (existing.userId !== user.id && !isAdminUser(user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const photoRows = await database
        .select({ filePath: selectionPhotos.filePath })
        .from(selectionPhotos)
        .where(eq(selectionPhotos.projectId, existing.id));

      await database.delete(selectionProjects).where(eq(selectionProjects.id, existing.id));

      const urls = photoRows.map((r: any) => String(r.filePath || "")).filter(Boolean);
      if (urls.length > 0) {
        deleteObjectsByUrlsFromR2(urls).catch((err) =>
          console.error("Failed to cleanup selection R2 objects:", err)
        );
      }

      res.json({ success: true });
    } catch (e: any) {
      console.error("Failed to delete selection project:", e);
      res.status(500).json({ error: "Failed to delete selection project" });
    }
  });

  // Photographer: Bulk add compressed selection photos
  app.post("/api/selection/projects/:id/photos", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const reqUser = req.user as any;
      const user = await storage.getUser(reqUser.id);
      if (!user) return res.status(404).json({ error: "User not found" });

      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      await cleanupExpiredSelectionPreviews(database, req.params.id);

      const [project] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!project) return res.status(404).json({ error: "Selection project not found" });
      if (project.userId !== user.id && !isAdminUser(user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const incoming = req.body?.photos;
      if (!Array.isArray(incoming) || incoming.length === 0) {
        return res.status(400).json({ error: "photos array is required" });
      }
      if (incoming.length > 200) {
        return res.status(400).json({ error: "Upload at most 200 photos per batch" });
      }

      const isAdmin = isAdminUser(user);
      const isSubscribed =
        user.plan !== "free" &&
        user.subscriptionExpiresAt &&
        new Date(user.subscriptionExpiresAt) > new Date();
      const maxPhotosPerProject = isAdmin || isSubscribed ? 3000 : 100;

      const existingPhotos = await database
        .select({ id: selectionPhotos.id })
        .from(selectionPhotos)
        .where(eq(selectionPhotos.projectId, project.id));

      if (existingPhotos.length + incoming.length > maxPhotosPerProject) {
        return res.status(403).json({
          error: "Photo limit reached",
          message: isSubscribed || isAdmin
            ? `This event allows up to ${maxPhotosPerProject} photos.`
            : "Free trial allows up to 100 photos. Upgrade to any Monthly or Yearly subscription for up to 3,000 photos per event!",
        });
      }

      const rowsToInsert = incoming.map((item: any, idx: number) => ({
        projectId: project.id,
        folderName: String(item.folderName || "All Photos").trim() || "All Photos",
        originalFilename: String(item.originalFilename || `photo_${idx + 1}.jpg`).trim(),
        filePath: String(item.filePath || ""),
        isSelected: 0,
        orderIndex: Number.isFinite(item.orderIndex) ? Number(item.orderIndex) : existingPhotos.length + idx,
      }));

      const inserted = await database.insert(selectionPhotos).values(rowsToInsert).returning();
      await database
        .update(selectionProjects)
        .set({
          previewsClearedAt: null,
          previewsExpireAt: new Date(
            Date.now() + (project.status === "finalized" ? FINALIZED_PREVIEW_TTL_MS : ACTIVE_PREVIEW_TTL_MS)
          ),
        })
        .where(eq(selectionProjects.id, project.id));

      res.json({ insertedCount: inserted.length, photos: inserted });
    } catch (e: any) {
      console.error("Failed to save selection photos:", e);
      res.status(500).json({ error: "Failed to save selection photos" });
    }
  });

  // Photographer: Delete a single photo from selection project
  app.delete("/api/selection/projects/:id/photos/:photoId", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      await cleanupExpiredSelectionPreviews(database, req.params.id);

      const [project] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!project) return res.status(404).json({ error: "Project not found" });
      if (project.userId !== user.id && !isAdminUser(user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const [photo] = await database
        .select({ filePath: selectionPhotos.filePath })
        .from(selectionPhotos)
        .where(and(eq(selectionPhotos.id, req.params.photoId), eq(selectionPhotos.projectId, project.id)))
        .limit(1);

      await database
        .delete(selectionPhotos)
        .where(and(eq(selectionPhotos.id, req.params.photoId), eq(selectionPhotos.projectId, project.id)));

      if (photo?.filePath) {
        deleteObjectsByUrlsFromR2([photo.filePath]).catch((err) =>
          console.error("Failed to delete selection photo from R2:", err)
        );
      }

      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: "Failed to delete photo" });
    }
  });

  // Photographer: Clear compressed R2 preview files while keeping filename list & sorter script working
  app.post("/api/selection/projects/:id/clear-previews", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      await cleanupExpiredSelectionPreviews(database, req.params.id);

      const [project] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!project) return res.status(404).json({ error: "Project not found" });
      if (project.userId !== user.id && !isAdminUser(user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const photoRows = await database
        .select({ filePath: selectionPhotos.filePath })
        .from(selectionPhotos)
        .where(eq(selectionPhotos.projectId, project.id));

      const urls = photoRows.map((r: any) => String(r.filePath || "")).filter(Boolean);
      const deletedFromR2 = urls.length > 0 ? await deleteObjectsByUrlsFromR2(urls) : 0;

      await database
        .update(selectionPhotos)
        .set({ filePath: "" })
        .where(eq(selectionPhotos.projectId, project.id));

      await database
        .update(selectionProjects)
        .set({ previewsClearedAt: new Date() })
        .where(eq(selectionProjects.id, project.id));

      res.json({ success: true, clearedCount: photoRows.length, deletedFromR2 });
    } catch (e: any) {
      console.error("Failed to clear selection previews:", e);
      res.status(500).json({ error: "Failed to clear cloud previews" });
    }
  });

  // Photographer: Download Original Photo Sorter Script (.bat / .command / .txt)
  app.get("/api/selection/projects/:id/script", async (req, res) => {
    try {
      if (!req.isAuthenticated()) return res.status(401).json({ error: "Unauthorized" });
      const user = req.user as any;
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      await cleanupExpiredSelectionPreviews(database, req.params.id);

      const [project] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!project) return res.status(404).json({ error: "Project not found" });
      if (project.userId !== user.id && !isAdminUser(user)) {
        return res.status(403).json({ error: "Forbidden" });
      }

      const format = String(req.query.format || "bat").toLowerCase();
      const includeRaw = String(req.query.includeRaw ?? "1") !== "0";

      const allPhotos = await database
        .select()
        .from(selectionPhotos)
        .where(eq(selectionPhotos.projectId, project.id))
        .orderBy(asc(selectionPhotos.folderName), asc(selectionPhotos.orderIndex));

      const selectedPhotos = allPhotos.filter((p: any) => p.isSelected === 1);
      const safeTitleSlug = slugifyStudioName(project.title) || "selection";

      const buildPlainTxt = (titleLabel: string, picks: any[], totalCount: number) =>
        [
          `EventFold Photo Selection - ${titleLabel}`,
          `Selected: ${picks.length} / ${totalCount}`,
          "",
          ...picks.map((p: any) =>
            p.folderName && p.folderName !== "All Photos"
              ? `${p.folderName}/${p.originalFilename}`
              : p.originalFilename
          ),
        ].join("\r\n");

      const buildMacCommand = (titleLabel: string, picks: any[], totalCount: number) => {
        const lines: string[] = [
          "#!/bin/bash",
          `# EventFold Original Photo Sorter - ${titleLabel}`,
          `# Selected: ${picks.length} / ${totalCount}`,
          'cd "$(dirname "$0")" || exit 1',
          "",
          "# Safety check: verify this script is inside the right event folder before touching any files",
          "MATCH_FOUND=0",
          "check_match() {",
          '  local folder="$1"',
          '  local file="$2"',
          '  if [ -n "$folder" ] && [ "$folder" != "All Photos" ] && [ -f "$folder/$file" ]; then MATCH_FOUND=$((MATCH_FOUND+1)); fi',
          '  if [ -f "$file" ]; then MATCH_FOUND=$((MATCH_FOUND+1)); fi',
          "}",
        ];

        for (const p of picks) {
          const folder = sanitizeScriptPathSegment(p.folderName);
          const file = sanitizeScriptPathSegment(p.originalFilename);
          if (!file) continue;
          lines.push(`check_match "${folder}" "${file}"`);
        }

        lines.push(
          "",
          'if [ "$MATCH_FOUND" -eq 0 ]; then',
          '  echo "========================================"',
          '  echo "ERROR: Wrong folder!"',
          '  echo "None of the selected photos for this event were found in:"',
          "  pwd",
          '  echo "Please move this file into your Original Photos folder and run it again."',
          '  echo "Nothing was moved."',
          '  echo "========================================"',
          "  exit 1",
          "fi",
          "",
          'mkdir -p "Selected"',
          "SELECTED_COPIED=0",
          "",
          "copy_selected() {",
          '  local folder="$1"',
          '  local file="$2"',
          '  if [ -n "$folder" ] && [ "$folder" != "All Photos" ] && [ -f "$folder/$file" ]; then',
          '    mkdir -p "Selected/$folder"',
          '    cp -n "$folder/$file" "Selected/$folder/" && SELECTED_COPIED=$((SELECTED_COPIED+1))',
          '  elif [ -f "$file" ]; then',
          '    cp -n "$file" "Selected/" && SELECTED_COPIED=$((SELECTED_COPIED+1))',
          "  fi",
          "}",
          ""
        );

        for (const p of picks) {
          const folder = sanitizeScriptPathSegment(p.folderName);
          const file = sanitizeScriptPathSegment(p.originalFilename);
          if (!file) continue;
          lines.push(`copy_selected "${folder}" "${file}"`);
          if (includeRaw) {
            const stem = file.replace(/\.[^.]+$/, "");
            for (const ext of RAW_EXTENSIONS) {
              lines.push(`copy_selected "${folder}" "${stem}.${ext}"`);
              lines.push(`copy_selected "${folder}" "${stem}.${ext.toLowerCase()}"`);
            }
          }
        }

        lines.push(
          "",
          'echo "========================================"',
          'echo "EventFold Photo Sorter Complete!"',
          'echo "Copied to Selected/: $SELECTED_COPIED (originals untouched)"',
          'echo "========================================"'
        );
        return lines.join("\n");
      };

      const buildWindowsBat = (titleLabel: string, picks: any[], totalCount: number) => {
        const bat: string[] = [
          "@echo off",
          "chcp 65001 >nul",
          "setlocal EnableExtensions",
          'cd /d "%~dp0"',
          "echo ========================================================",
          `echo   EventFold Original Photo Sorter - ${sanitizeScriptPathSegment(titleLabel)}`,
          `echo   Client Selected: ${picks.length} of ${totalCount} photos`,
          "echo ========================================================",
          "echo.",
          "REM Safety check: verify this script is inside the right event folder before copying anything",
          "set /a MATCH_FOUND=0",
        ];

        for (const p of picks) {
          const folder = sanitizeScriptPathSegment(p.folderName);
          const file = sanitizeScriptPathSegment(p.originalFilename);
          if (!file) continue;
          if (folder && folder !== "All Photos") {
            bat.push(`if exist "${folder}\\${file}" set /a MATCH_FOUND+=1`);
          }
          bat.push(`if exist "${file}" set /a MATCH_FOUND+=1`);
        }

        bat.push(
          "if %MATCH_FOUND% EQU 0 (",
          "  echo [ERROR] Wrong folder! None of this event's photos were found here:",
          "  echo         %CD%",
          "  echo.",
          "  echo Please copy this script INSIDE your Original Photos folder for:",
          `  echo   "${sanitizeScriptPathSegment(titleLabel)}"`,
          "  echo and double-click it again. Nothing was copied!",
          "  echo.",
          "  pause",
          "  exit /b 1",
          ")",
          "",
          'if not exist "Selected" mkdir "Selected"',
          "set /a SEL_COUNT=0",
          "",
          "echo Copying selected photos to Selected folder..."
        );

        for (const p of picks) {
          const folder = sanitizeScriptPathSegment(p.folderName);
          const file = sanitizeScriptPathSegment(p.originalFilename);
          if (!file) continue;

          if (folder && folder !== "All Photos") {
            bat.push(
              `if exist "${folder}\\${file}" (`,
              `  if not exist "Selected\\${folder}" mkdir "Selected\\${folder}"`,
              `  copy /Y "${folder}\\${file}" "Selected\\${folder}\\" >nul && set /a SEL_COUNT+=1`,
              `) else if exist "${file}" (`,
              `  copy /Y "${file}" "Selected\\" >nul && set /a SEL_COUNT+=1`,
              ")"
            );
          } else {
            bat.push(`if exist "${file}" copy /Y "${file}" "Selected\\" >nul && set /a SEL_COUNT+=1`);
          }

          if (includeRaw) {
            const stem = file.replace(/\.[^.]+$/, "");
            for (const ext of RAW_EXTENSIONS) {
              if (folder && folder !== "All Photos") {
                bat.push(
                  `if exist "${folder}\\${stem}.${ext}" (`,
                  `  if not exist "Selected\\${folder}" mkdir "Selected\\${folder}"`,
                  `  copy /Y "${folder}\\${stem}.${ext}" "Selected\\${folder}\\" >nul`,
                  `) else if exist "${stem}.${ext}" (`,
                  `  copy /Y "${stem}.${ext}" "Selected\\" >nul`,
                  ")"
                );
              } else {
                bat.push(`if exist "${stem}.${ext}" copy /Y "${stem}.${ext}" "Selected\\" >nul`);
              }
            }
          }
        }

        bat.push(
          "",
          "echo.",
          "echo ========================================================",
          "echo   Done! Copied %SEL_COUNT% photo(s) to Selected\\",
          "echo   (Original photos remain untouched)",
          "echo ========================================================",
          "pause"
        );
        return bat.join("\r\n");
      };

      // Group selected photos by folder name; if multiple folders have picks, bundle per-folder scripts into a ZIP
      const folderGroups = new Map<string, any[]>();
      for (const p of selectedPhotos) {
        const key = String(p.folderName || "All Photos").trim() || "All Photos";
        const arr = folderGroups.get(key) || [];
        arr.push(p);
        folderGroups.set(key, arr);
      }

      if (folderGroups.size > 1) {
        const zip = new JSZip();
        const readmeLines = [
          `EventFold Photo Selection - ${project.title}`,
          `Total Selected: ${selectedPhotos.length} / ${allPhotos.length}`,
          "",
          "HOW TO USE (MULTIPLE FOLDERS):",
          "1. Extract this ZIP file.",
          "2. Copy each folder's script file into its matching Original Photos folder",
          "   (for example, put Sort_haldi.bat inside your Haldi folder, Sort_wedding.bat inside your Wedding folder).",
          "3. Double-click the script — it copies only that folder's selected photos (and RAWs) into a Selected/ folder!",
          "",
          "Included folders:",
        ];

        for (const [folderLabel, folderPicks] of Array.from(folderGroups.entries())) {
          const folderSlug = slugifyStudioName(folderLabel) || "folder";
          const folderTotal = allPhotos.filter(
            (p: any) => (String(p.folderName || "All Photos").trim() || "All Photos") === folderLabel
          ).length;
          const titleLabel = `${project.title} (${folderLabel})`;

          if (format === "txt") {
            zip.file(`Selected_${folderSlug}.txt`, buildPlainTxt(titleLabel, folderPicks, folderTotal));
            readmeLines.push(`- ${folderLabel}: Selected_${folderSlug}.txt (${folderPicks.length} selected)`);
          } else if (format === "sh" || format === "mac") {
            zip.file(`Sort_${folderSlug}.command`, buildMacCommand(titleLabel, folderPicks, folderTotal), {
              unixPermissions: "755",
            });
            readmeLines.push(`- ${folderLabel}: Sort_${folderSlug}.command (${folderPicks.length} selected)`);
          } else {
            zip.file(`Sort_${folderSlug}.bat`, buildWindowsBat(titleLabel, folderPicks, folderTotal));
            readmeLines.push(`- ${folderLabel}: Sort_${folderSlug}.bat (${folderPicks.length} selected)`);
          }
        }

        zip.file("README_HOW_TO_USE.txt", readmeLines.join("\r\n"));
        const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
        res.setHeader("Content-Type", "application/zip");
        res.setHeader("Content-Disposition", `attachment; filename="Sort_${safeTitleSlug}_Folders.zip"`);
        return res.send(zipBuffer);
      }

      if (format === "txt") {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="Selected_${safeTitleSlug}.txt"`);
        return res.send(buildPlainTxt(project.title, selectedPhotos, allPhotos.length));
      }

      if (format === "sh" || format === "mac") {
        res.setHeader("Content-Type", "application/x-sh; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="Sort_${safeTitleSlug}.command"`);
        return res.send(buildMacCommand(project.title, selectedPhotos, allPhotos.length));
      }

      res.setHeader("Content-Type", "application/bat; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="Sort_${safeTitleSlug}.bat"`);
      res.send(buildWindowsBat(project.title, selectedPhotos, allPhotos.length));
    } catch (e: any) {
      console.error("Failed to generate sorter script:", e);
      res.status(500).json({ error: "Failed to generate sorter script" });
    }
  });

  // Public Client: Fetch selection gallery (with optional PIN check)
  app.get("/api/public/selection/:id", async (req, res) => {
    try {
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      await cleanupExpiredSelectionPreviews(database, req.params.id);

      const [project] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!project) return res.status(404).json({ error: "Selection gallery not found" });

      const studioSettings = sanitizeBranding(await storage.getSettings(project.userId));
      const studio = {
        businessName: studioSettings?.businessName || "Photography Studio",
        businessLogo: studioSettings?.businessLogo || null,
        contactWhatsApp: studioSettings?.contactWhatsApp || null,
      };

      const providedPin = String(req.query.pin || "").trim();
      const requiresPin = Boolean(project.pinCode && project.pinCode.trim() !== "");

      if (requiresPin && providedPin !== project.pinCode) {
        return res.json({
          requiresPin: true,
          invalidPin: providedPin.length > 0,
          project: {
            id: project.id,
            title: project.title,
            clientName: project.clientName,
            status: project.status,
          },
          studio,
          photos: [],
        });
      }

      const photos = await database
        .select()
        .from(selectionPhotos)
        .where(eq(selectionPhotos.projectId, project.id))
        .orderBy(asc(selectionPhotos.folderName), asc(selectionPhotos.orderIndex), asc(selectionPhotos.createdAt));

      res.json({
        requiresPin: false,
        project: {
          id: project.id,
          title: project.title,
          clientName: project.clientName,
          maxSelections: project.maxSelections,
          status: project.status,
          finalizedAt: project.finalizedAt,
          previewsExpireAt: project.previewsExpireAt,
          previewsClearedAt: project.previewsClearedAt,
          isExpired: isSelectionProjectExpired(project),
        },
        studio,
        photos,
      });
    } catch (e: any) {
      console.error("Failed to load public selection gallery:", e);
      res.status(500).json({ error: "Failed to load selection gallery" });
    }
  });

  // Public Client: Toggle photo selection or save note
  app.patch("/api/public/selection/:id/photos/:photoId", async (req, res) => {
    try {
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      await cleanupExpiredSelectionPreviews(database, req.params.id);

      const [project] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!project) return res.status(404).json({ error: "Gallery not found" });
      const mutationError = getPublicSelectionMutationError(project, req.body?.pin, {
        finalizedMessage: "This selection has already been finalized. Contact your studio if you need changes.",
      });
      if (mutationError) {
        return res.status(mutationError.status).json({ error: mutationError.error });
      }

      const [photo] = await database
        .select()
        .from(selectionPhotos)
        .where(and(eq(selectionPhotos.id, req.params.photoId), eq(selectionPhotos.projectId, project.id)))
        .limit(1);

      if (!photo) return res.status(404).json({ error: "Photo not found" });

      const updates: Record<string, any> = {};
      if (req.body?.isSelected !== undefined) {
        const nextSelected = req.body.isSelected ? 1 : 0;
        if (nextSelected === 1 && photo.isSelected !== 1 && project.maxSelections) {
          const selectedRows = await database
            .select({ id: selectionPhotos.id })
            .from(selectionPhotos)
            .where(and(eq(selectionPhotos.projectId, project.id), eq(selectionPhotos.isSelected, 1)));
          if (selectedRows.length >= project.maxSelections) {
            return res.status(400).json({
              error: `You can select up to ${project.maxSelections} photos for this project.`,
            });
          }
        }
        updates.isSelected = nextSelected;
      }

      if (req.body?.clientNote !== undefined) {
        updates.clientNote = String(req.body.clientNote || "").trim() || null;
      }

      if (Object.keys(updates).length === 0) return res.json(photo);

      const [updated] = await database
        .update(selectionPhotos)
        .set(updates)
        .where(eq(selectionPhotos.id, photo.id))
        .returning();

      res.json(updated);
    } catch (e: any) {
      console.error("Failed to update photo selection:", e);
      res.status(500).json({ error: "Failed to update photo selection" });
    }
  });

  // Public Client: Finalize selection
  app.post("/api/public/selection/:id/finalize", async (req, res) => {
    try {
      const database = getDb();
      if (!database) return res.status(500).json({ error: "Database not connected" });

      await cleanupExpiredSelectionPreviews(database, req.params.id);

      const [project] = await database
        .select()
        .from(selectionProjects)
        .where(eq(selectionProjects.id, req.params.id))
        .limit(1);

      if (!project) return res.status(404).json({ error: "Gallery not found" });
      const mutationError = getPublicSelectionMutationError(project, req.body?.pin, {
        finalizedMessage: "This selection has already been finalized.",
      });
      if (mutationError) {
        return res.status(mutationError.status).json({ error: mutationError.error });
      }

      const photos = await database
        .select({
          isSelected: selectionPhotos.isSelected,
          folderName: selectionPhotos.folderName,
        })
        .from(selectionPhotos)
        .where(eq(selectionPhotos.projectId, project.id));

      const selectedCount = photos.filter((p: any) => p.isSelected === 1).length;
      if (selectedCount === 0) {
        return res.status(400).json({ error: "Please select at least 1 photo before finalizing." });
      }

      const now = new Date();
      const [updated] = await database
        .update(selectionProjects)
        .set({
          status: "finalized",
          finalizedAt: now,
          previewsExpireAt: new Date(now.getTime() + FINALIZED_PREVIEW_TTL_MS),
        })
        .where(eq(selectionProjects.id, project.id))
        .returning();

      // Notify studio owner asynchronously; never block or fail the client's finalize response
      (async () => {
        const [owner] = await database
          .select({ email: users.email })
          .from(users)
          .where(eq(users.id, project.userId))
          .limit(1);

        if (!owner?.email) return;

        const studioSettings = sanitizeBranding(await storage.getSettings(project.userId));
        const folderCounts = new Map<string, { selectedCount: number; totalCount: number }>();
        for (const p of photos) {
          const folder = (p.folderName || "All Photos").trim() || "All Photos";
          const entry = folderCounts.get(folder) || { selectedCount: 0, totalCount: 0 };
          entry.totalCount += 1;
          if (p.isSelected === 1) entry.selectedCount += 1;
          folderCounts.set(folder, entry);
        }

        const folderBreakdown = Array.from(folderCounts.entries())
          .filter(([, counts]) => counts.selectedCount > 0)
          .map(([folderName, counts]) => ({
            folderName,
            selectedCount: counts.selectedCount,
            totalCount: counts.totalCount,
          }));

        const { sendSelectionFinalizedEmail } = await import("./lib/email");
        await sendSelectionFinalizedEmail({
          email: owner.email,
          studioName: studioSettings?.businessName || null,
          projectTitle: project.title,
          clientName: project.clientName,
          selectedCount,
          totalCount: photos.length,
          folderBreakdown,
        });
      })().catch((err) => {
        console.error("Failed to send selection finalized email in background:", err);
      });

      res.json({
        success: true,
        project: updated,
        selectedCount,
        totalCount: photos.length,
      });
    } catch (e: any) {
      console.error("Failed to finalize selection:", e);
      res.status(500).json({ error: "Failed to finalize selection" });
    }
  });
}

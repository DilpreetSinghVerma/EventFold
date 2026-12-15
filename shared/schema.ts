import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  googleId: text("google_id").unique(),
  email: text("email").notNull().unique(),
  name: text("name"),
  avatar: text("avatar"),
  plan: varchar("plan", { length: 20 }).notNull().default('free'), // 'free', 'pro'
  credits: integer("credits").notNull().default(1), // Starts with 1 free album
  stripeCustomerId: text("stripe_customer_id"),
  subscriptionId: text("subscription_id"),
  razorpayCustomerId: text("razorpay_customer_id"),
  razorpaySubscriptionId: text("razorpay_subscription_id"),
  password: text("password"),
  isVerified: integer("is_verified").notNull().default(0), // 0: No, 1: Yes
  verificationCode: text("verification_code"),
  role: varchar("role", { length: 20 }).notNull().default('user'), // 'user', 'admin'
  subscriptionStartedAt: timestamp("subscription_started_at"),
  subscriptionExpiresAt: timestamp("subscription_expires_at"),
  subNearExpiryNotificationSent: integer("sub_near_expiry_notification_sent").notNull().default(0),
  subExpiredNotificationSent: integer("sub_expired_notification_sent").notNull().default(0),
  lastActiveAt: timestamp("last_active_at"),
  referralCode: text("referral_code").unique(),
  referredById: varchar("referred_by_id").references((): any => users.id, { onDelete: 'set null' }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const albums = pgTable("albums", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").references(() => users.id, { onDelete: 'cascade' }),
  title: text("title").notNull(),
  date: text("date").notNull(),
  theme: varchar("theme", { length: 20 }).notNull().default('royal'),
  password: text("password"), // Optional password for protected albums
  views: integer("views").notNull().default(0), // View tracker for analytics
  expiresAt: timestamp("expires_at"), // For 7-day trials or 1-year credits
  isPublicDemo: text("is_public_demo").notNull().default('false'), // 'true' or 'false'
  demoCategory: text("demo_category"), // 'Wedding', 'Pre-Wedding', 'Birthday', etc.
  category: text("category").notNull().default('Uncategorized'), // User-defined folders
  bgMusicUrl: text("bg_music_url"),
  sheetSize: varchar("sheet_size", { length: 20 }).notNull().default('12x36'), // e.g. '12x36', '12x12', '10x10', '12x18', '8x12', 'custom'
  sheetCustomWidth: integer("sheet_custom_width"), // Custom width in inches (only used when sheetSize = 'custom')
  sheetCustomHeight: integer("sheet_custom_height"), // Custom height in inches (only used when sheetSize = 'custom')
  sheetCustomMode: varchar("sheet_custom_mode", { length: 10 }).default('page'), // 'page' = single page dims, 'spread' = full spread dims
  showInPortfolio: integer("show_in_portfolio").notNull().default(0), // 0: Hide, 1: Show in Studio Gallery
  totalEngagementTime: integer("total_engagement_time").notNull().default(0), // Total seconds spent by viewers
  avgRating: integer("avg_rating").notNull().default(0), // 0-50 scaled (divide by 10 for 0-5 stars)
  totalRatings: integer("total_ratings").notNull().default(0), // Number of ratings received
  customBusinessName: text("custom_business_name"),
  customBusinessLogo: text("custom_business_logo"),
  customContactWhatsApp: text("custom_contact_whatsapp"),
  isLabAlbum: integer("is_lab_album").notNull().default(0), // 0: No, 1: Yes
  nearExpiryNotificationSent: integer("near_expiry_notification_sent").notNull().default(0), // 0: No, 1: Yes
  expiryNotificationSent: integer("expiry_notification_sent").notNull().default(0), // 0: No, 1: Yes
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => {
  return {
    nearExpiryIdx: index("near_expiry_idx").on(table.nearExpiryNotificationSent, table.expiresAt),
    expiryIdx: index("expiry_idx").on(table.expiryNotificationSent, table.expiresAt),
  };
});

export const files = pgTable("files", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  albumId: varchar("album_id").notNull().references(() => albums.id, { onDelete: 'cascade' }),
  filePath: text("file_path").notNull(),
  fileType: varchar("file_type", { length: 20 }).notNull(), // 'sheet', 'video', 'cover_front', 'cover_back', 'audio'
  orderIndex: integer("order_index").notNull().default(0),
  favoritesCount: integer("favorites_count").notNull().default(0),
  views: integer("views").notNull().default(0), // Slide-specific analytics
});

export const settings = pgTable("settings", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  businessName: text("business_name").notNull().default("EventFold Studio"),
  businessLogo: text("business_logo"),
  contactWhatsApp: text("contact_whatsapp"),
  adminPassword: text("admin_password").notNull().default("admin123"),
  studioSlug: text("studio_slug").unique(),
  studioBio: text("studio_bio"),
  studioTagline: text("studio_tagline"),
  studioLocation: text("studio_location"),
  studioInstagram: text("studio_instagram"),
  studioYoutube: text("studio_youtube"),
  studioWebsite: text("studio_website"),
  studioCoverUrl: text("studio_cover_url"),
  creatorType: varchar("creator_type", { length: 20 }), // 'studio' (Photographers & Studios), 'lab' (Photo Labs)
  isDirectoryListed: integer("is_directory_listed").notNull().default(0), // 0: Off/Private (default), 1: Publicly enabled
});


export const broadcasts = pgTable("broadcasts", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  message: text("message").notNull(),
  type: varchar("type", { length: 20 }).notNull().default('info'), // info, warning, success
  isActive: integer("is_active").notNull().default(1), // 1 active, 0 inactive
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const referrals = pgTable("referrals", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  referrerId: varchar("referrer_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  refereeId: varchar("referee_id").notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  status: varchar("status", { length: 20 }).notNull().default('joined'), // 'joined', 'verified', 'completed', 'rewarded'
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => {
  return {
    referrerIdx: index("referrer_idx").on(table.referrerId, table.status),
  };
});

export const exhibitions = pgTable("exhibitions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  prefix: varchar("prefix", { length: 20 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const kioskLeads = pgTable("kiosk_leads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  exhibitionId: varchar("exhibition_id").references(() => exhibitions.id, { onDelete: 'cascade' }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const promoCodes = pgTable("promo_codes", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  code: varchar("code", { length: 20 }).notNull().unique(),
  isUsed: integer("is_used").notNull().default(0), // 0: no, 1: yes
  usedById: varchar("used_by_id").references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  usedAt: timestamp("used_at"),
  expiresAt: timestamp("expires_at"),
  credits: integer("credits").notNull().default(1),
  maxUses: integer("max_uses").notNull().default(1),
  currentUses: integer("current_uses").notNull().default(0),
  type: varchar("type", { length: 20 }).notNull().default('credits'), // 'credits' or 'discount'
  discountPercentage: integer("discount_percentage"), // e.g., 20 for 20%
  affiliateName: text("affiliate_name"), // e.g., 'Swarnendu', 'Umar'
});

export const promoRedemptions = pgTable("promo_redemptions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  promoCodeId: varchar("promo_code_id").references(() => promoCodes.id, { onDelete: 'cascade' }).notNull(),
  userId: varchar("user_id").references(() => users.id, { onDelete: 'cascade' }).notNull(),
  redeemedAt: timestamp("redeemed_at").defaultNow().notNull(),
}, (t) => ({
  unq: uniqueIndex("promo_user_unq").on(t.promoCodeId, t.userId),
}));

export const payments = pgTable("payments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  orderId: varchar("order_id", { length: 100 }).notNull().unique(),
  paymentId: varchar("payment_id", { length: 100 }),
  userId: varchar("user_id").references(() => users.id, { onDelete: 'cascade' }),
  type: varchar("type", { length: 50 }).notNull(), // 'credit', 'subscription'
  plan: varchar("plan", { length: 50 }),
  amount: integer("amount").notNull().default(0), // in paise
  status: varchar("status", { length: 20 }).notNull().default('captured'),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const selectionProjects = pgTable("selection_projects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text("title").notNull(),
  clientName: text("client_name"),
  clientWhatsApp: text("client_whatsapp"),
  pinCode: text("pin_code"),
  maxSelections: integer("max_selections"),
  status: varchar("status", { length: 20 }).notNull().default('active'), // 'active' | 'finalized'
  finalizedAt: timestamp("finalized_at"),
  previewsExpireAt: timestamp("previews_expire_at"),
  previewsClearedAt: timestamp("previews_cleared_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const selectionPhotos = pgTable("selection_photos", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").notNull().references(() => selectionProjects.id, { onDelete: 'cascade' }),
  folderName: text("folder_name").notNull().default('All Photos'),
  originalFilename: text("original_filename").notNull(),
  filePath: text("file_path").notNull(),
  isSelected: integer("is_selected").notNull().default(0), // 0: unselected, 1: selected
  clientNote: text("client_note"),
  orderIndex: integer("order_index").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  projectFolderIdx: index("selection_project_folder_idx").on(t.projectId, t.folderName),
}));

export const insertAlbumSchema = createInsertSchema(albums).omit({
  id: true,
  createdAt: true,
});

export const insertFileSchema = createInsertSchema(files).omit({
  id: true,
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
});

export const insertReferralSchema = createInsertSchema(referrals).omit({
  id: true,
  createdAt: true,
});

export type InsertAlbum = z.infer<typeof insertAlbumSchema>;
export type Album = typeof albums.$inferSelect;
export type InsertFile = z.infer<typeof insertFileSchema>;
export type File = typeof files.$inferSelect;
export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type Broadcast = typeof broadcasts.$inferSelect;
export type Referral = typeof referrals.$inferSelect;
export type InsertReferral = z.infer<typeof insertReferralSchema>;
export type Exhibition = typeof exhibitions.$inferSelect;
export type KioskLead = typeof kioskLeads.$inferSelect;
export type SelectionProject = typeof selectionProjects.$inferSelect;
export type SelectionPhoto = typeof selectionPhotos.$inferSelect;
export type PromoCode = typeof promoCodes.$inferSelect;
export type Payment = typeof payments.$inferSelect;

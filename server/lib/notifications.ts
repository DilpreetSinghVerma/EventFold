import { db } from "../db";
import { albums, users, settings } from "../../shared/schema";
import { and, eq, isNotNull, lte, gt, ne } from "drizzle-orm";
import { sendAlbumNearExpiryEmail, sendAlbumExpiredEmail, sendSubscriptionReminder, sendSubscriptionExpiredEmail } from "./email";
import { sendWhatsAppNotification } from "./whatsapp";
import { getSafeTemplateBaseUrl, isStagingNotificationsBlocked } from "./staging";

export async function checkAndSendAlbumExpiryNotifications() {
  if (isStagingNotificationsBlocked()) {
    console.log('[STAGING] Skipping album expiry notifications');
    return;
  }
  if (!db) {
    console.log('[NOTIFICATIONS] Database connection not available for expiry checks');
    return;
  }

  const now = new Date();
  const oneDayFromNow = new Date(now.getTime() + (24 * 60 * 60 * 1000));

  console.log(`[NOTIFICATIONS] Running free trial album expiry check...`);

  try {
    // 1. Near Expiration check (expires in <= 24 hours, still in future, nearExpiryNotificationSent = 0)
    const nearExpiryAlbums = await db.select({
      album: albums,
      user: users,
      setting: settings,
    })
    .from(albums)
    .innerJoin(users, eq(albums.userId, users.id))
    .leftJoin(settings, eq(users.id, settings.userId))
    .where(
      and(
        isNotNull(albums.expiresAt),
        lte(albums.expiresAt, oneDayFromNow),
        eq(albums.nearExpiryNotificationSent, 0)
      )
    );

    for (const record of nearExpiryAlbums) {
      const { album, user, setting } = record;
      
      const msLeft = new Date(album.expiresAt!).getTime() - now.getTime();
      const hoursLeft = Math.max(0, Math.round(msLeft / (1000 * 60 * 60)));

      // If the album already expired, let the expired block handle it
      if (msLeft <= 0) {
        continue;
      }

      console.log(`[NOTIFICATIONS] Album "${album.title}" by ${user.email} expires in ${hoursLeft} hours. Sending alert...`);

      // 1. Email Alert
      await sendAlbumNearExpiryEmail(user.email, album.title, hoursLeft);

      // 2. WhatsApp Alert
      const phone = setting?.contactWhatsApp || album.customContactWhatsApp;
      if (phone) {
        const baseUrl = getSafeTemplateBaseUrl();
        const message = `Hello! Action Required: Your free trial album "${album.title}" is expiring in ${hoursLeft} hours. Upgrade to permanent hosting now to keep it active for your clients! ${baseUrl}/dashboard`;
        const template = process.env.WHATSAPP_TEMPLATE_NEAR_EXPIRY;
        const params = [
          { type: 'text', text: album.title },
          { type: 'text', text: String(hoursLeft) }
        ];
        await sendWhatsAppNotification(phone, message, album.title, template, params);
      } else {
        console.log(`[NOTIFICATIONS] No WhatsApp contact configured for user ${user.email}`);
      }

      // 3. Mark sent
      await db.update(albums)
        .set({ nearExpiryNotificationSent: 1 })
        .where(eq(albums.id, album.id));
    }

    // 2. Already Expired check (expiresAt <= now, expiryNotificationSent = 0)
    const expiredAlbums = await db.select({
      album: albums,
      user: users,
      setting: settings,
    })
    .from(albums)
    .innerJoin(users, eq(albums.userId, users.id))
    .leftJoin(settings, eq(users.id, settings.userId))
    .where(
      and(
        isNotNull(albums.expiresAt),
        lte(albums.expiresAt, now),
        eq(albums.expiryNotificationSent, 0)
      )
    );

    for (const record of expiredAlbums) {
      const { album, user, setting } = record;

      console.log(`[NOTIFICATIONS] Album "${album.title}" by ${user.email} has expired. Sending alert...`);

      // 1. Email Alert
      await sendAlbumExpiredEmail(user.email, album.title);

      // 2. WhatsApp Alert
      const phone = setting?.contactWhatsApp || album.customContactWhatsApp;
      if (phone) {
        const baseUrl = getSafeTemplateBaseUrl();
        const message = `Notice: Your free trial album "${album.title}" has expired and client access is paused. Upgrade to permanent hosting now to restore it instantly! ${baseUrl}/dashboard`;
        const template = process.env.WHATSAPP_TEMPLATE_EXPIRED;
        const params = [
          { type: 'text', text: album.title }
        ];
        await sendWhatsAppNotification(phone, message, album.title, template, params);
      } else {
        console.log(`[NOTIFICATIONS] No WhatsApp contact configured for user ${user.email}`);
      }

      // 3. Mark sent
      await db.update(albums)
        .set({ expiryNotificationSent: 1 })
        .where(eq(albums.id, album.id));
    }

  } catch (err) {
    console.error('[NOTIFICATIONS] Error running background notifications:', err);
  }
}

export async function checkAndSendSubscriptionExpiryNotifications() {
  if (isStagingNotificationsBlocked()) {
    console.log('[STAGING] Skipping subscription expiry notifications');
    return;
  }
  if (!db) {
    console.log('[NOTIFICATIONS] Database connection not available for subscription expiry checks');
    return;
  }

  const now = new Date();
  const threeDaysFromNow = new Date(now.getTime() + (3 * 24 * 60 * 60 * 1000));

  console.log(`[NOTIFICATIONS] Running subscription expiry checks...`);

  try {
    // 1. Near Expiration check (subscriptionExpiresAt <= now + 3 days, > now, subNearExpiryNotificationSent = 0, plan != 'free')
    const nearExpiryUsers = await db.select({
      user: users,
      setting: settings,
    })
    .from(users)
    .leftJoin(settings, eq(users.id, settings.userId))
    .where(
      and(
        isNotNull(users.subscriptionExpiresAt),
        lte(users.subscriptionExpiresAt, threeDaysFromNow),
        gt(users.subscriptionExpiresAt, now),
        eq(users.subNearExpiryNotificationSent, 0),
        ne(users.plan, 'free')
      )
    );

    for (const record of nearExpiryUsers) {
      const { user, setting } = record;
      const msLeft = new Date(user.subscriptionExpiresAt!).getTime() - now.getTime();
      const daysLeft = Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));

      console.log(`[NOTIFICATIONS] User ${user.email} subscription (${user.plan}) expires in ${daysLeft} days. Sending alert...`);

      // 1. Email Alert
      await sendSubscriptionReminder(user.email, daysLeft, user.plan, user.name || undefined);

      // 2. WhatsApp Alert
      const phone = setting?.contactWhatsApp;
      if (phone) {
        const baseUrl = getSafeTemplateBaseUrl();
        const message = `Hello ${user.name || 'there'}! Reminder: Your EventFold ${user.plan.toUpperCase()} subscription will expire in ${daysLeft} days. Renew your subscription now to maintain uninterrupted access and unlimited album creation: ${baseUrl}/dashboard`;
        await sendWhatsAppNotification(phone, message, 'Subscription Renewal');
      }

      // 3. Mark sent
      await db.update(users)
        .set({ subNearExpiryNotificationSent: 1 })
        .where(eq(users.id, user.id));
    }

    // 2. Already Expired check (subscriptionExpiresAt <= now, subExpiredNotificationSent = 0)
    const expiredUsers = await db.select({
      user: users,
      setting: settings,
    })
    .from(users)
    .leftJoin(settings, eq(users.id, settings.userId))
    .where(
      and(
        isNotNull(users.subscriptionExpiresAt),
        lte(users.subscriptionExpiresAt, now),
        eq(users.subExpiredNotificationSent, 0)
      )
    );

    for (const record of expiredUsers) {
      const { user, setting } = record;
      const originalPlan = user.plan !== 'free' ? user.plan : 'Pro';

      console.log(`[NOTIFICATIONS] User ${user.email} subscription has expired. Sending expiration notice and downgrading...`);

      // 1. Email Alert
      await sendSubscriptionExpiredEmail(user.email, originalPlan, user.name || undefined);

      // 2. WhatsApp Alert
      const phone = setting?.contactWhatsApp;
      if (phone) {
        const baseUrl = getSafeTemplateBaseUrl();
        const message = `Notice: Your EventFold ${originalPlan.toUpperCase()} subscription has expired and your account has transitioned to Basic mode. Your existing albums are safe. Renew now to restore full features: ${baseUrl}/dashboard`;
        await sendWhatsAppNotification(phone, message, 'Subscription Expired');
      }

      // 3. Downgrade plan to 'free' and mark notification sent
      await db.update(users)
        .set({
          plan: 'free',
          subExpiredNotificationSent: 1
        })
        .where(eq(users.id, user.id));
    }
  } catch (err) {
    console.error('[NOTIFICATIONS] Error running subscription expiry notifications:', err);
  }
}


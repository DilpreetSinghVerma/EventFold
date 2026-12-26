import nodemailer from 'nodemailer';
import { getSafeTemplateBaseUrl, isStagingEmailBlocked } from './staging';

// Priorities: GMAIL_APP_PASSWORD -> RESEND_API_KEY -> SIMULATION
const GMAIL_EMAIL = process.env.GMAIL_EMAIL || 'eventfoldstudio@gmail.com';
const GMAIL_PASSWORD = process.env.GMAIL_APP_PASSWORD;
const RESEND_API_KEY = process.env.RESEND_API_KEY;

// Create shared transporter for Gmail (optimization)
const gmailTransporter = GMAIL_PASSWORD ? nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: GMAIL_EMAIL,
        pass: GMAIL_PASSWORD,
    },
    // Add connection pool for better concurrency
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
}) : null;

const getGmailTransporter = () => (isStagingEmailBlocked() ? null : gmailTransporter);
const getResendApiKey = () => (isStagingEmailBlocked() ? undefined : RESEND_API_KEY);


export async function sendVerificationEmail(email: string, code: string) {
    let sentVia = '';

    // 1. Try Nodemailer/Gmail (Reliable for free accounts)
    if (getGmailTransporter()) {
        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: 'Verify your EventFold account',
            html: verificationTemplate(code),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Verification email sent to ${email}`);
            sentVia = 'GMAIL';
        } catch (error) {
            console.error('[GMAIL] Deployment Error / Send Failed:', error);
            // Fallback to check other providers
        }
    }

    // 2. Try Resend (If no Gmail password set or Gmail failed)
    if (!sentVia && getResendApiKey()) {
        const { Resend } = await import('resend');
        const resend = new Resend(getResendApiKey());
        try {
            await resend.emails.send({
                from: 'EventFold <onboarding@resend.dev>',
                to: email,
                subject: 'Verify your EventFold account',
                html: verificationTemplate(code),
            });
            console.log(`[RESEND] Verification email sent to ${email}`);
            sentVia = 'RESEND';
        } catch (error) {
            console.error('[RESEND] Failed to send email:', error);
        }
    }

    // 3. Last Resort: Simulation Mode
    if (!sentVia) {
        console.log(`[EMAIL SIMULATION] Verification code for ${email}: ${code}`);
    }
}

export async function sendSubscriptionReminder(email: string, daysLeft: number, plan: string, name?: string) {
    const subject = `Action Required: Your EventFold ${plan.toUpperCase()} Access Expires in ${daysLeft} Days ⏳`;
    const html = reminderTemplate(daysLeft, plan, name);

    if (getGmailTransporter()) {
        try {
            await getGmailTransporter()!.sendMail({
                from: `"EventFold" <${GMAIL_EMAIL}>`,
                to: email,
                subject,
                html,
            });
            console.log(`[GMAIL] Reminder sent to ${email}`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send reminder:', error);
        }
    } else if (getResendApiKey()) {
        try {
            const { Resend } = await import('resend');
            const resend = new Resend(getResendApiKey());
            await resend.emails.send({
                from: 'EventFold <notifications@resend.dev>',
                to: email,
                subject,
                html,
            });
            console.log(`[RESEND] Reminder sent to ${email}`);
            return true;
        } catch (error) {
            console.error('[RESEND] Failed to send reminder via Resend:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Subscription reminder for ${email}: ${daysLeft} days left (Plan: ${plan})`);
    }
    return false;
}

export async function sendSubscriptionExpiredEmail(email: string, plan: string, name?: string) {
    const subject = `Notice: Your EventFold ${plan.toUpperCase()} Subscription Has Expired ⚠️`;
    const html = subscriptionExpiredTemplate(plan, name);

    if (getGmailTransporter()) {
        try {
            await getGmailTransporter()!.sendMail({
                from: `"EventFold" <${GMAIL_EMAIL}>`,
                to: email,
                subject,
                html,
            });
            console.log(`[GMAIL] Subscription Expired email sent to ${email}`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send subscription expired email:', error);
        }
    } else if (getResendApiKey()) {
        try {
            const { Resend } = await import('resend');
            const resend = new Resend(getResendApiKey());
            await resend.emails.send({
                from: 'EventFold <notifications@resend.dev>',
                to: email,
                subject,
                html,
            });
            console.log(`[RESEND] Subscription Expired email sent to ${email}`);
            return true;
        } catch (error) {
            console.error('[RESEND] Failed to send subscription expired email via Resend:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Subscription Expired notification for ${email} (Plan: ${plan})`);
    }
    return false;
}

export async function sendPasswordResetEmail(email: string, code: string) {
    let sentVia = '';

    if (getGmailTransporter()) {
        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: 'Reset your EventFold password',
            html: resetTemplate(code),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Password reset email sent to ${email}`);
            sentVia = 'GMAIL';
        } catch (error) {
            console.error('[GMAIL] Failed to send reset email:', error);
        }
    }

    // Fallback: Simulation
    if (!sentVia) {
        console.log(`[EMAIL SIMULATION] Password reset code for ${email}: ${code}`);
    }
}



function reminderTemplate(daysLeft: number, plan: string, name?: string) {
    const greeting = name ? `Hello ${name},` : 'Hello,';
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Elite Platform Access</p>
            </div>
            
            <div style="background: rgba(139, 92, 246, 0.1); border: 1px solid rgba(139, 92, 246, 0.2); padding: 30px; border-radius: 16px; text-align: center; margin-bottom: 30px;">
                <p style="font-size: 14px; margin: 0; color: rgba(255,255,255,0.6);">YOUR COLLECTION ACCESS IS EXPIRING</p>
                <h2 style="font-size: 48px; margin: 10px 0; color: white;">${daysLeft} DAYS</h2>
                <p style="font-size: 14px; margin: 0; font-weight: bold; color: #8b5cf6;">${plan.toUpperCase()} UNLIMITED</p>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.8); text-align: center;">${greeting}</p>
            <p style="line-height: 1.6; color: rgba(255,255,255,0.7); text-align: center;">Your professional cinematic workspace and all shared client albums will move to a limited state in ${daysLeft} days. Renew now to maintain your elite standing and unlimited cloud delivery.</p>
            
            <div style="text-align: center; margin-top: 40px;">
                <a href="${getSafeTemplateBaseUrl()}/dashboard" style="background: #8b5cf6; color: white; padding: 18px 40px; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 10px 20px rgba(139, 92, 246, 0.3);">RENEW ACCESS NOW</a>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 10px; text-align: center; margin-top: 50px; text-transform: uppercase; letter-spacing: 2px;">Automated Security Notification · Do not reply</p>
        </div>
    `;
}

function subscriptionExpiredTemplate(plan: string, name?: string) {
    const greeting = name ? `Hello ${name},` : 'Hello,';
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Subscription Status Notice</p>
            </div>
            
            <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); padding: 30px; border-radius: 16px; text-align: center; margin-bottom: 30px;">
                <p style="font-size: 14px; margin: 0; color: rgba(255,255,255,0.6); text-transform: uppercase;">SUBSCRIPTION PERIOD ENDED</p>
                <h2 style="font-size: 32px; margin: 10px 0; color: #ef4444;">PLAN EXPIRED</h2>
                <p style="font-size: 14px; margin: 0; font-weight: bold; color: white;">${plan.toUpperCase()}</p>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.8);">${greeting}</p>
            <p style="line-height: 1.6; color: rgba(255,255,255,0.7);">Your subscription to <strong>EventFold ${plan.toUpperCase()}</strong> has ended. Your account has transitioned to Basic mode.</p>
            <p style="line-height: 1.6; color: rgba(255,255,255,0.7);">Don't worry — your existing hosted albums are safe! However, unlimited album creation and custom studio branding features are paused until renewal.</p>
            
            <div style="text-align: center; margin-top: 40px;">
                <a href="${getSafeTemplateBaseUrl()}/dashboard" style="background: #8b5cf6; color: white; padding: 18px 40px; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 10px 20px rgba(139, 92, 246, 0.3);">RENEW SUBSCRIPTION NOW</a>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 10px; text-align: center; margin-top: 50px; text-transform: uppercase; letter-spacing: 2px;">Automated Security Notification · Do not reply</p>
        </div>
    `;
}

function verificationTemplate(code: string) {
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
            <h1 style="color: #6366f1; text-align: center;">Welcome to EventFold</h1>
            <p>Thank you for joining the elite standard of album delivery. Please use the following code to verify your account:</p>
            <div style="background: #f4f4f5; padding: 20px; text-align: center; border-radius: 8px; margin: 20px 0;">
                <span style="font-size: 32px; font-weight: bold; letter-spacing: 10px; color: #18181b;">${code}</span>
            </div>
            <p>This code will expire in 10 minutes.</p>
            <p style="color: #71717a; font-size: 12px; text-align: center;">If you didn't create an account, you can safely ignore this email.</p>

            <div style="margin-top: 30px; padding: 20px; background: linear-gradient(135deg, #25d36618, #25d36608); border: 1px solid #25d36640; border-radius: 16px; text-align: center;">
                <p style="font-size: 14px; font-weight: bold; color: #25d366; margin: 0 0 8px 0;">📱 Join Our Photographer Community</p>
                <p style="font-size: 12px; color: #555; margin: 0 0 14px 0;">Get exclusive tips, free coupons, giveaways &amp; connect with other photographers on WhatsApp.</p>
                <a href="https://chat.whatsapp.com/KZE9TKpwjCmFY5SP7UDAdf" style="background: #25d366; color: white; padding: 12px 28px; border-radius: 10px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block;">JOIN WHATSAPP GROUP →</a>
            </div>
        </div>
    `;
}

function resetTemplate(code: string) {
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 2px solid #8b5cf6; border-radius: 20px; background: #030303; color: white;">
            <h1 style="color: #8b5cf6; text-align: center; font-size: 28px;">Password Reset</h1>
            <p style="text-align: center; color: rgba(255,255,255,0.6);">You requested a password reset for your EventFold account. Please use the following security code:</p>
            <div style="background: rgba(139, 92, 246, 0.1); padding: 30px; text-align: center; border-radius: 16px; margin: 30px 0; border: 1px solid rgba(139, 92, 246, 0.2);">
                <span style="font-size: 42px; font-weight: bold; letter-spacing: 15px; color: #8b5cf6;">${code}</span>
            </div>
            <p style="text-align: center; color: rgba(255,255,255,0.4); font-size: 12px;">This security code is temporary and will expire in 15 minutes.</p>
            <p style="text-align: center; color: rgba(255,255,255,0.2); font-size: 10px; margin-top: 40px;">If you did not request this, please change your password immediately.</p>
        </div>
    `;
}

export async function sendAlbumNearExpiryEmail(email: string, albumTitle: string, hoursRemaining: number) {
    if (getGmailTransporter()) {
        const dashboardUrl = `${getSafeTemplateBaseUrl()}/dashboard`;
        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: `Action Required: Your Free Trial Album "${albumTitle}" Expires in ${hoursRemaining} Hours`,
            html: nearExpiryAlbumTemplate(albumTitle, hoursRemaining, dashboardUrl),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Album Near Expiry email sent to ${email} for "${albumTitle}"`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send album near-expiry email:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Album Near Expiry reminder for ${email} - Album "${albumTitle}" expires in ${hoursRemaining} hours.`);
    }
    return false;
}

export async function sendAlbumExpiredEmail(email: string, albumTitle: string) {
    if (getGmailTransporter()) {
        const dashboardUrl = `${getSafeTemplateBaseUrl()}/dashboard`;
        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: `Expired: Your Free Trial Album "${albumTitle}" has Expired`,
            html: expiredAlbumTemplate(albumTitle, dashboardUrl),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Album Expired email sent to ${email} for "${albumTitle}"`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send album expired email:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Album Expired notification for ${email} - Album "${albumTitle}" has expired.`);
    }
    return false;
}

function nearExpiryAlbumTemplate(albumTitle: string, hoursRemaining: number, dashboardUrl: string) {
    const timeText = hoursRemaining <= 1 ? "1 hour" : `${hoursRemaining} hours`;
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Trial Album Expiration</p>
            </div>
            
            <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); padding: 30px; border-radius: 16px; text-align: center; margin-bottom: 30px;">
                <p style="font-size: 14px; margin: 0; color: rgba(255,255,255,0.6); text-transform: uppercase;">FREE TRIAL ALBUM EXPIRING SOON</p>
                <h2 style="font-size: 28px; margin: 10px 0; color: #ef4444;">${timeText.toUpperCase()} REMAINING</h2>
                <p style="font-size: 16px; margin: 0; font-weight: bold; color: white;">"${albumTitle}"</p>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.7); text-align: center;">Your free 7-day trial album is about to expire. Once expired, client access will be paused and viewers won't be able to flip through the album. Upgrade this album to permanent hosting now to keep it active forever.</p>
            
            <div style="text-align: center; margin-top: 40px;">
                <a href="${dashboardUrl}" style="background: #8b5cf6; color: white; padding: 18px 40px; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 10px 20px rgba(139, 92, 246, 0.3);">UPGRADE ALBUM NOW</a>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 10px; text-align: center; margin-top: 50px; text-transform: uppercase; letter-spacing: 2px;">Automated Security Notification · Do not reply</p>
        </div>
    `;
}

function expiredAlbumTemplate(albumTitle: string, dashboardUrl: string) {
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Trial Album Expired</p>
            </div>
            
            <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); padding: 30px; border-radius: 16px; text-align: center; margin-bottom: 30px;">
                <p style="font-size: 14px; margin: 0; color: rgba(255,255,255,0.6); text-transform: uppercase;">FREE TRIAL ALBUM HAS EXPIRED</p>
                <h2 style="font-size: 28px; margin: 10px 0; color: #ef4444;">EXPIRED</h2>
                <p style="font-size: 16px; margin: 0; font-weight: bold; color: white;">"${albumTitle}"</p>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.7); text-align: center;">The free trial period for your album has ended. The album has been paused, and viewers can no longer open it. Your files are safe in our grace archive for 30 days. You can restore lifetime hosting and re-enable it immediately by upgrading the album from your dashboard.</p>
            
            <div style="text-align: center; margin-top: 40px;">
                <a href="${dashboardUrl}" style="background: #8b5cf6; color: white; padding: 18px 40px; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 10px 20px rgba(139, 92, 246, 0.3);">RESTORE & UPGRADE NOW</a>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 10px; text-align: center; margin-top: 50px; text-transform: uppercase; letter-spacing: 2px;">Automated Security Notification · Do not reply</p>
        </div>
    `;
}

export async function sendAlbumPublishedEmail(email: string, albumTitle: string, albumId: string) {
    if (getGmailTransporter()) {
        const albumUrl = `${getSafeTemplateBaseUrl()}/album/${albumId}?shared=true`;
        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: `Published: Your Cinematic Album "${albumTitle}" is Live!`,
            html: albumPublishedTemplate(albumTitle, albumUrl),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Album Published email sent to ${email} for "${albumTitle}"`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send album published email:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Album Published notification for ${email} - Album "${albumTitle}" is live. Link: https://www.eventfoldstudio.com/viewer/${albumId}`);
    }
    return false;
}

export async function sendAlbumMilestoneEmail(email: string, albumTitle: string, viewCount: number) {
    if (getGmailTransporter()) {
        const dashboardUrl = `${getSafeTemplateBaseUrl()}/dashboard`;
        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: `Congratulations! "${albumTitle}" reached ${viewCount} Views!`,
            html: albumMilestoneTemplate(albumTitle, viewCount, dashboardUrl),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Album Milestone email sent to ${email} for "${albumTitle}" (${viewCount} views)`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send album milestone email:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Album Milestone alert for ${email} - Album "${albumTitle}" reached ${viewCount} views.`);
    }
    return false;
}

function albumPublishedTemplate(albumTitle: string, albumUrl: string) {
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Album Successfully Published</p>
            </div>
            
            <div style="background: rgba(139, 92, 246, 0.1); border: 1px solid rgba(139, 92, 246, 0.2); padding: 30px; border-radius: 16px; text-align: center; margin-bottom: 30px;">
                <p style="font-size: 14px; margin: 0; color: rgba(255,255,255,0.6);">YOUR ALBUM IS NOW LIVE</p>
                <h2 style="font-size: 24px; margin: 10px 0; color: white;">"${albumTitle}"</h2>
                <p style="font-size: 13px; margin: 0; color: #8b5cf6; font-weight: bold;">SHARE WITH YOUR CLIENTS</p>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.7); text-align: center;">Congratulations! Your premium 3D flipbook album has been compiled and is ready for client delivery. Below is your direct viewer link and a scan-ready QR code that you can copy and print on wedding materials or cards.</p>
            
            <div style="text-align: center; margin: 30px 0;">
                <div style="margin-bottom: 20px;">
                    <a href="${albumUrl}" style="background: #8b5cf6; color: white; padding: 16px 36px; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block; box-shadow: 0 10px 20px rgba(139, 92, 246, 0.3);">OPEN 3D VIEW ALBUM</a>
                </div>
                <div style="margin-top: 10px; color: rgba(255,255,255,0.4); font-size: 12px; font-family: monospace; word-break: break-all;">
                    ${albumUrl}
                </div>
            </div>

            <div style="text-align: center; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05); padding: 30px; border-radius: 20px; margin-top: 30px;">
                <p style="font-size: 12px; font-weight: bold; color: rgba(255,255,255,0.6); margin-top: 0; text-transform: uppercase; letter-spacing: 2px;">Your Shareable QR Code</p>
                <img src="https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(albumUrl)}" alt="Album QR Code" style="width: 200px; height: 200px; display: inline-block; margin-top: 10px; border: 4px solid #8b5cf6; border-radius: 16px; background: white; padding: 5px;" />
                <p style="font-size: 10px; color: rgba(255,255,255,0.3); margin-bottom: 0; margin-top: 15px;">Clients scan this QR to open the album instantly on mobile screens.</p>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 10px; text-align: center; margin-top: 50px; text-transform: uppercase; letter-spacing: 2px;">Automated Workspace Notification · Do not reply</p>
        </div>
    `;
}

function albumMilestoneTemplate(albumTitle: string, viewCount: number, dashboardUrl: string) {
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Viewer Engagement Milestone</p>
            </div>
            
            <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.2); padding: 30px; border-radius: 16px; text-align: center; margin-bottom: 30px;">
                <p style="font-size: 14px; margin: 0; color: rgba(255,255,255,0.6); text-transform: uppercase; letter-spacing: 1px;">CONGRATULATIONS!</p>
                <h2 style="font-size: 36px; margin: 10px 0; color: #10b981; font-weight: 900;">${viewCount} VIEWS</h2>
                <p style="font-size: 16px; margin: 0; font-weight: bold; color: white;">"${albumTitle}"</p>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.7); text-align: center;">Amazing! Your album has reached a new viewer milestone. Clients and families are actively flipping, reviewing, and sharing your cinematic project.</p>
            
            <div style="text-align: center; margin-top: 40px;">
                <a href="${dashboardUrl}" style="background: #10b981; color: white; padding: 18px 40px; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 10px 20px rgba(16, 185, 129, 0.3);">VIEW REAL-TIME ANALYTICS</a>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 10px; text-align: center; margin-top: 50px; text-transform: uppercase; letter-spacing: 2px;">Automated Analytics Notification · Do not reply</p>
        </div>
    `;
}

export async function sendPromotionalEmail(email: string, subject: string, messageHtml: string) {
    if (getGmailTransporter()) {
        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: subject,
            html: promotionalEmailTemplate(messageHtml),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Promotional email sent to ${email} - Subject: "${subject}"`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send promotional email:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Promotional email to ${email} - Subject: "${subject}"`);
    }
    return false;
}

function promotionalEmailTemplate(messageHtml: string) {
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Official Announcement</p>
            </div>
            
            <div style="line-height: 1.8; color: rgba(255,255,255,0.85); font-size: 15px; margin-bottom: 30px;">
                ${messageHtml}
            </div>

            <hr style="border: 0; border-top: 1px solid rgba(255,255,255,0.1); margin: 35px 0;" />
            
            <p style="line-height: 1.6; color: rgba(255,255,255,0.6); text-align: center; font-size: 13px;">
                Have questions or want to see it in action? Visit our studio homepage to discover how we help creators succeed.
            </p>

            <div style="text-align: center; margin-top: 25px;">
                <a href="https://www.eventfoldstudio.com" style="background: #8b5cf6; color: white; padding: 15px 32px; border-radius: 10px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block; box-shadow: 0 10px 20px rgba(139, 92, 246, 0.2);">VISIT EVENTFOLD STUDIO</a>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 9px; text-align: center; margin-top: 50px; text-transform: uppercase; letter-spacing: 2px;">
                Sent to select photographers and print labs.
            </p>
        </div>
    `;
}

export async function sendSubscriptionConfirmationEmail(
    email: string,
    name: string,
    plan: string,
    expiresAt: Date
) {
    if (getGmailTransporter()) {
        const planLabel =
            plan === 'pro' ? 'Studio Monthly' :
            plan === 'elite' ? 'Elite Yearly' :
            plan === 'lab_monthly' ? 'Lab Monthly' :
            plan === 'lab_half_yearly' ? 'Lab Half-Yearly' :
            plan === 'lab_yearly' ? 'Lab Yearly' : plan;

        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: `🎉 Your ${planLabel} subscription is now active!`,
            html: subscriptionConfirmationTemplate(name, planLabel, expiresAt),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Subscription confirmation email sent to ${email} (${planLabel})`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send subscription confirmation email:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Subscription confirmation for ${email} - Plan: ${plan}`);
    }
    return false;
}

function subscriptionConfirmationTemplate(name: string, planLabel: string, expiresAt: Date) {
    const dashboardUrl = '${getSafeTemplateBaseUrl()}/dashboard';
    const expiryStr = expiresAt.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
    const isYearly = planLabel.toLowerCase().includes('yearly');
    const accentColor = isYearly ? '#f59e0b' : '#8b5cf6';
    const accentShadow = isYearly ? 'rgba(245, 158, 11, 0.3)' : 'rgba(139, 92, 246, 0.3)';

    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Subscription Confirmed</p>
            </div>

            <div style="background: linear-gradient(135deg, ${accentColor}18, ${accentColor}08); border: 1px solid ${accentColor}40; padding: 30px; border-radius: 20px; text-align: center; margin-bottom: 30px;">
                <div style="font-size: 48px; margin-bottom: 10px;">🎉</div>
                <h2 style="font-size: 26px; margin: 0 0 8px 0; color: white;">Welcome to ${planLabel}!</h2>
                <p style="font-size: 14px; margin: 0; color: ${accentColor}; font-weight: bold; text-transform: uppercase; letter-spacing: 2px;">Your Account is Now Unlimited</p>
            </div>

            <p style="line-height: 1.7; color: rgba(255,255,255,0.75); font-size: 15px;">
                Hi ${name || 'there'},<br /><br />
                Thank you for subscribing to EventFold Studio! Your payment has been confirmed and your <strong>${planLabel}</strong> plan is now fully active. You can start creating unlimited cinematic flipbook albums right away.
            </p>

            <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 16px; padding: 24px; margin: 28px 0;">
                <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                        <td style="padding: 10px 0; color: rgba(255,255,255,0.4); font-size: 12px; text-transform: uppercase; letter-spacing: 1px; border-bottom: 1px solid rgba(255,255,255,0.05);">Plan</td>
                        <td style="padding: 10px 0; color: white; font-weight: bold; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.05);">${planLabel}</td>
                    </tr>
                    <tr>
                        <td style="padding: 10px 0; color: rgba(255,255,255,0.4); font-size: 12px; text-transform: uppercase; letter-spacing: 1px; border-bottom: 1px solid rgba(255,255,255,0.05);">Status</td>
                        <td style="padding: 10px 0; color: #10b981; font-weight: bold; text-align: right; border-bottom: 1px solid rgba(255,255,255,0.05);">✅ Active</td>
                    </tr>
                    <tr>
                        <td style="padding: 10px 0; color: rgba(255,255,255,0.4); font-size: 12px; text-transform: uppercase; letter-spacing: 1px;">Valid Until</td>
                        <td style="padding: 10px 0; color: white; font-weight: bold; text-align: right;">${expiryStr}</td>
                    </tr>
                </table>
            </div>

            <div style="background: rgba(255,255,255,0.02); border-radius: 14px; padding: 20px; margin-bottom: 28px;">
                <p style="font-size: 13px; font-weight: bold; color: rgba(255,255,255,0.6); margin: 0 0 12px 0; text-transform: uppercase; letter-spacing: 1px;">What's Unlocked</p>
                <p style="margin: 6px 0; color: rgba(255,255,255,0.7); font-size: 14px;">✅ Unlimited cinematic 3D flipbook albums</p>
                <p style="margin: 6px 0; color: rgba(255,255,255,0.7); font-size: 14px;">✅ All existing albums are now permanent</p>
                <p style="margin: 6px 0; color: rgba(255,255,255,0.7); font-size: 14px;">✅ Password protection for all albums</p>
                <p style="margin: 6px 0; color: rgba(255,255,255,0.7); font-size: 14px;">✅ Custom studio branding</p>
                <p style="margin: 6px 0; color: rgba(255,255,255,0.7); font-size: 14px;">✅ Client view analytics & engagement tracking</p>
            </div>

            <div style="text-align: center; margin: 36px 0;">
                <a href="${dashboardUrl}" style="background: ${accentColor}; color: ${isYearly ? 'black' : 'white'}; padding: 18px 48px; border-radius: 14px; text-decoration: none; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 10px 30px ${accentShadow};">
                    GO TO MY DASHBOARD →
                </a>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.4); font-size: 12px; text-align: center;">
                If you have any questions, simply reply to this email and our team will get back to you.<br />
                Thank you for choosing EventFold Studio.
            </p>

            <div style="margin-top: 28px; padding: 20px; background: linear-gradient(135deg, #25d36618, #25d36608); border: 1px solid #25d36640; border-radius: 16px; text-align: center;">
                <p style="font-size: 14px; font-weight: bold; color: #25d366; margin: 0 0 6px 0;">📱 Join Our Exclusive Photographer Community</p>
                <p style="font-size: 12px; color: rgba(255,255,255,0.5); margin: 0 0 14px 0;">Get free coupons, giveaways, tips &amp; connect with fellow photographers on WhatsApp.</p>
                <a href="https://chat.whatsapp.com/KZE9TKpwjCmFY5SP7UDAdf" style="background: #25d366; color: white; padding: 12px 28px; border-radius: 10px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block;">JOIN WHATSAPP GROUP →</a>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 10px; text-align: center; margin-top: 40px; text-transform: uppercase; letter-spacing: 2px;">Automated Payment Confirmation · Do not reply</p>
        </div>
    `;
}

export async function sendReferralRewardEmail(email: string, name: string) {
    if (getGmailTransporter()) {
        const mailOptions = {
            from: `"EventFold" <${GMAIL_EMAIL}>`,
            to: email,
            subject: "Congratulations! You've earned 1 free album credit 🎉",
            html: referralRewardEmailTemplate(name),
        };

        try {
            await getGmailTransporter()!.sendMail(mailOptions);
            console.log(`[GMAIL] Referral reward email sent to ${email}`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send referral reward email:', error);
        }
    } else {
        console.log(`[EMAIL SIMULATION] Referral reward email to ${email} - Name: ${name}`);
    }
    return false;
}

function referralRewardEmailTemplate(name: string) {
    const dashboardUrl = "${getSafeTemplateBaseUrl()}/dashboard";
    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #c084fc; border-radius: 24px; background: #030303; color: white; box-shadow: 0 10px 30px rgba(192, 132, 252, 0.15);">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: #a78bfa; font-weight: bold;">Referral Program Reward</p>
            </div>
            
            <h2 style="font-size: 22px; color: white; text-align: center; margin-bottom: 20px;">Free Credit Earned! 🎁</h2>
            
            <p style="line-height: 1.6; color: rgba(255,255,255,0.8); font-size: 15px;">Hi ${name},</p>
            
            <p style="line-height: 1.6; color: rgba(255,255,255,0.8); font-size: 15px;">Congratulations! Two of your referred friends have successfully verified their accounts and published their first 3D flipbook albums.</p>
            
            <p style="line-height: 1.6; color: rgba(255,255,255,0.8); font-size: 15px;">As promised, we have automatically added <strong>1 free album credit</strong> to your account! You can check your updated balance on your dashboard at any time.</p>
            
            <div style="text-align: center; margin-top: 40px; margin-bottom: 40px;">
                <a href="${dashboardUrl}" style="background: #a78bfa; color: black; padding: 18px 40px; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 16px; display: inline-block; box-shadow: 0 10px 20px rgba(167, 139, 250, 0.3);">GO TO MY DASHBOARD</a>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.7); text-align: center; font-size: 14px;">
                Keep sharing your unique referral link to earn more free credits! Every 2 successful referrals gets you another credit.
            </p>

            <hr style="border: 0; border-top: 1px solid rgba(255,255,255,0.1); margin: 35px 0;" />
            
            <p style="color: rgba(255,255,255,0.2); font-size: 9px; text-align: center; margin-top: 20px; text-transform: uppercase; letter-spacing: 2px;">
                Automated Referral System Notification · Do not reply
            </p>
        </div>
    `;
}

export interface SelectionFinalizedFolderBreakdown {
    folderName: string;
    selectedCount: number;
    totalCount?: number;
}

export interface SelectionFinalizedEmailParams {
    email: string;
    studioName?: string | null;
    projectTitle: string;
    clientName?: string | null;
    selectedCount: number;
    totalCount: number;
    folderBreakdown: SelectionFinalizedFolderBreakdown[];
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export async function sendSelectionFinalizedEmail(params: SelectionFinalizedEmailParams): Promise<boolean> {
    const { email, projectTitle, clientName, selectedCount, totalCount } = params;
    const subject = `Selection Finalized: "${projectTitle}" (${selectedCount}/${totalCount} photos)`;
    const html = selectionFinalizedTemplate(params);

    if (getGmailTransporter()) {
        try {
            await getGmailTransporter()!.sendMail({
                from: `"EventFold" <${GMAIL_EMAIL}>`,
                to: email,
                subject,
                html,
            });
            console.log(`[GMAIL] Selection finalized email sent to ${email} for "${projectTitle}"`);
            return true;
        } catch (error) {
            console.error('[GMAIL] Failed to send selection finalized email:', error);
        }
    } else if (getResendApiKey()) {
        try {
            const { Resend } = await import('resend');
            const resend = new Resend(getResendApiKey());
            await resend.emails.send({
                from: 'EventFold <notifications@resend.dev>',
                to: email,
                subject,
                html,
            });
            console.log(`[RESEND] Selection finalized email sent to ${email} for "${projectTitle}"`);
            return true;
        } catch (error) {
            console.error('[RESEND] Failed to send selection finalized email via Resend:', error);
        }
    } else {
        const clientPart = clientName ? ` by ${clientName}` : '';
        console.log(`[EMAIL SIMULATION] Selection finalized for ${email} - "${projectTitle}"${clientPart} (${selectedCount}/${totalCount} photos)`);
    }

    return false;
}

function selectionFinalizedTemplate(params: SelectionFinalizedEmailParams): string {
    const { studioName, projectTitle, clientName, selectedCount, totalCount, folderBreakdown } = params;
    const sorterUrl = '${getSafeTemplateBaseUrl()}/selection';
    const greeting = studioName ? `Hi ${escapeHtml(studioName)},` : 'Hello,';
    const safeTitle = escapeHtml(projectTitle);
    const safeClient = clientName ? escapeHtml(clientName) : null;

    const folderRowsHtml = folderBreakdown.length > 0
        ? folderBreakdown
            .map((folder, index) => {
                const isLast = index === folderBreakdown.length - 1;
                const borderStyle = isLast ? '' : 'border-bottom: 1px solid rgba(255,255,255,0.06);';
                const totalSuffix = typeof folder.totalCount === 'number' ? ` <span style="color: rgba(255,255,255,0.4); font-weight: normal;">/ ${folder.totalCount}</span>` : '';
                return `
                    <tr>
                        <td style="padding: 10px 0; color: rgba(255,255,255,0.8); font-size: 14px; ${borderStyle}">${escapeHtml(folder.folderName)}</td>
                        <td style="padding: 10px 0; color: #a78bfa; font-weight: bold; font-size: 14px; text-align: right; ${borderStyle}">${folder.selectedCount}${totalSuffix}</td>
                    </tr>
                `;
            })
            .join('')
        : `
            <tr>
                <td style="padding: 10px 0; color: rgba(255,255,255,0.7); font-size: 14px;">All Photos</td>
                <td style="padding: 10px 0; color: #a78bfa; font-weight: bold; font-size: 14px; text-align: right;">${selectedCount}</td>
            </tr>
        `;

    return `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 40px; border: 1px solid #1e1e2e; border-radius: 24px; background: #030303; color: white;">
            <div style="text-align: center; margin-bottom: 30px;">
                <img src="https://eventfoldstudio.com/branding%20material/without%20bg%20version.png" alt="EventFold Logo" style="height: 60px; margin-bottom: 10px; display: inline-block;" />
                <p style="text-transform: uppercase; letter-spacing: 5px; font-size: 10px; color: rgba(255,255,255,0.4);">Client Selection Finalized</p>
            </div>

            <div style="background: rgba(139, 92, 246, 0.1); border: 1px solid rgba(139, 92, 246, 0.25); padding: 28px; border-radius: 18px; text-align: center; margin-bottom: 28px;">
                <p style="font-size: 12px; margin: 0; color: rgba(255,255,255,0.55); text-transform: uppercase; letter-spacing: 2px;">Selection Ready</p>
                <h2 style="font-size: 24px; margin: 10px 0 8px 0; color: white;">"${safeTitle}"</h2>
                ${safeClient ? `<p style="font-size: 14px; margin: 0 0 12px 0; color: rgba(255,255,255,0.75);">Client: <strong style="color: white;">${safeClient}</strong></p>` : ''}
                <p style="font-size: 28px; margin: 8px 0 0 0; font-weight: 800; color: #a78bfa;">${selectedCount} <span style="font-size: 15px; font-weight: normal; color: rgba(255,255,255,0.55);">of ${totalCount} photos selected</span></p>
            </div>

            <p style="line-height: 1.6; color: rgba(255,255,255,0.8); font-size: 15px;">${greeting}</p>
            <p style="line-height: 1.6; color: rgba(255,255,255,0.7); font-size: 14px;">Your client has finalized their photo selection. Review the folder-by-folder breakdown below and download your sorter script from EventFold Studio.</p>

            <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 16px; padding: 20px 24px; margin: 24px 0;">
                <p style="font-size: 11px; font-weight: bold; color: rgba(255,255,255,0.45); margin: 0 0 12px 0; text-transform: uppercase; letter-spacing: 2px;">Folder Breakdown</p>
                <table style="width: 100%; border-collapse: collapse;">
                    ${folderRowsHtml}
                </table>
            </div>

            <div style="text-align: center; margin: 36px 0 24px 0;">
                <a href="${sorterUrl}" style="background: #8b5cf6; color: white; padding: 16px 38px; border-radius: 12px; text-decoration: none; font-weight: bold; font-size: 15px; display: inline-block; box-shadow: 0 10px 24px rgba(139, 92, 246, 0.35);">Download Sorter Script</a>
            </div>

            <p style="color: rgba(255,255,255,0.2); font-size: 10px; text-align: center; margin-top: 40px; text-transform: uppercase; letter-spacing: 2px;">Automated Selection Notification · Do not reply</p>
        </div>
    `;
}

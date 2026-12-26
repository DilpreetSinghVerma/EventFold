import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { Strategy as LocalStrategy } from "passport-local";
import { type Express } from "express";
import cookieSession from "cookie-session";
import { storage } from "./storage";
import { getSessionSecret } from "./lib/staging";
import { type User } from "../shared/schema";
import { scrypt, randomBytes, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { sendVerificationEmail, sendPasswordResetEmail } from "./lib/email";



const scryptAsync = promisify(scrypt);

async function hashPassword(password: string) {
    const salt = randomBytes(16).toString("hex");
    const buf = (await scryptAsync(password, salt, 64)) as Buffer;
    return `${buf.toString("hex")}.${salt}`;
}

async function comparePasswords(supplied: string, stored: string) {
    const [hashed, salt] = stored.split(".");
    const hashedBuf = Buffer.from(hashed, "hex");
    const suppliedBuf = (await scryptAsync(supplied, salt, 64)) as Buffer;
    return timingSafeEqual(hashedBuf, suppliedBuf);
}


export function setupAuth(app: Express) {
    if (app.get("env") === "production") {
        app.set("trust proxy", 1);
    }


    app.use(cookieSession({
        name: 'session',
        keys: [getSessionSecret()],
        maxAge: 24 * 60 * 60 * 1000,
        secure: false, // Changed to false for easier testing on Vercel preview/proxied domains
        sameSite: 'lax',
    }));

    // COOKIE-SESSION PASSPORT SHIM
    // cookie-session doesn't have regenerate() or save() but passport expects them.
    app.use((req: any, _res, next) => {
        if (req.session && !req.session.regenerate) {
            req.session.regenerate = (cb: any) => cb();
        }
        if (req.session && !req.session.save) {
            req.session.save = (cb: any) => cb();
        }
        next();
    });

    app.use(passport.initialize());
    app.use(passport.session());

    // Google Strategy (Main)
    passport.use(
        new GoogleStrategy(
            {
                clientID: process.env.GOOGLE_CLIENT_ID || "dummy",
                clientSecret: process.env.GOOGLE_CLIENT_SECRET || "dummy",
                callbackURL: "/api/auth/google/callback",
                proxy: true,
                passReqToCallback: true,
            },
            async (req, _accessToken, _refreshToken, profile, done) => {
                try {
                    const email = profile.emails?.[0].value;
                    if (!email) return done(new Error("No email found from Google"));

                    let user = await storage.getUserByGoogleId(profile.id);
                    if (!user) {
                        user = await storage.getUserByEmail(email);
                        if (user) {
                            // Link Google account and ensure verified
                            user = await storage.updateUser(user.id, { 
                                googleId: profile.id,
                                isVerified: 1,
                                avatar: user.avatar || profile.photos?.[0].value || null
                            });
                        } else {
                            // Unique referral code generation loop
                            let newReferralCode = "";
                            let codeExists = true;
                            while (codeExists) {
                                const clean = email.split('@')[0].replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                                const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
                                newReferralCode = `${clean || 'USER'}-${rand}`;
                                const checkUser = await storage.getUserByReferralCode(newReferralCode);
                                if (!checkUser) codeExists = false;
                            }

                            // Retrieve referrer from session cookie if present
                            const sessionRefCode = (req.session as any)?.referralCode;
                            let referredById: string | null = null;
                            if (sessionRefCode) {
                                const referrerUser = await storage.getUserByReferralCode(sessionRefCode.trim().toUpperCase());
                                if (referrerUser && referrerUser.email.toLowerCase().trim() !== email.toLowerCase().trim()) {
                                    referredById = referrerUser.id;
                                }
                            }

                            user = await storage.createUser({
                                googleId: profile.id,
                                email: email,
                                name: profile.displayName,
                                avatar: profile.photos?.[0].value || null,
                                plan: 'free',
                                stripeCustomerId: null,
                                subscriptionId: null,
                                razorpayCustomerId: null,
                                razorpaySubscriptionId: null,
                                password: null,
                                isVerified: 1, // Google users are pre-verified
                                verificationCode: null,
                                referralCode: newReferralCode,
                                referredById: referredById,
                            });

                            if (referredById) {
                                await storage.createReferral({
                                    referrerId: referredById,
                                    refereeId: user.id,
                                    status: 'verified', // Google accounts are auto-verified
                                });
                                // Clean up the session reference
                                delete (req.session as any).referralCode;
                            }
                        }
                    }
                    return done(null, user);
                } catch (err) {
                    return done(err);
                }
            }
        )
    );

    // Local Strategy
    passport.use(
        new LocalStrategy(
            { usernameField: "email" },
            async (email, password, done) => {
                try {
                    // Logic for the specific test account given to Razorpay
                    if (email === "dilpreetsinghverma@gmail.com" && password === "eventfold_secure_secret_2026") {
                        let user = await storage.getUserByEmail(email);
                        if (!user) {
                            user = await storage.createUser({
                                googleId: null,
                                email: email,
                                name: "Admin Reviewer",
                                avatar: null,
                                plan: 'free',
                                stripeCustomerId: null,
                                subscriptionId: null,
                                password: null, // Test account doesn't need hashed password for this check
                                razorpayCustomerId: null,
                                razorpaySubscriptionId: null,
                                isVerified: 1, // Admin is auto-verified
                                verificationCode: null,
                            });
                        }

                        return done(null, user);
                    }

                    const user = await storage.getUserByEmail(email);
                    if (!user || !user.password) {
                        return done(null, false, { message: "Invalid credentials" });
                    }

                    const isMatch = await comparePasswords(password, user.password);
                    if (!isMatch) {
                        return done(null, false, { message: "Invalid credentials" });
                    }

                    return done(null, user);
                } catch (e) {
                    return done(e);
                }
            }
        )
    );

    passport.serializeUser((user, done) => {
        done(null, (user as User).id);
    });

    passport.deserializeUser(async (id: string, done) => {
        try {
            const user = await storage.getUser(id);
            if (user && user.plan !== 'free' && user.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt) < new Date()) {
                try {
                    await storage.updateUser(user.id, { plan: 'free' });
                    user.plan = 'free';
                } catch (downgradeErr) {
                    console.error("Failed to auto-downgrade expired user in deserializeUser:", downgradeErr);
                }
            }
            done(null, user);
        } catch (err) {
            done(err);
        }
    });

    // Auth Routes
    app.get("/api/auth/google", (req: any, res, next) => {
        if (req.query.ref) {
            req.session.referralCode = req.query.ref;
        }
        passport.authenticate("google", { scope: ["profile", "email"] })(req, res, next);
    });

    app.get(
        "/api/auth/google/callback",
        passport.authenticate("google", { failureRedirect: "/login" }),
        (req, res) => {
            res.redirect("/dashboard");
        }
    );

    // Local Login Route
    app.post("/api/auth/login", (req, res, next) => {
        passport.authenticate("local", (err: any, user: any, info: any) => {
            if (err) return next(err);
            if (!user) return res.status(401).json({ error: info?.message || "Login failed" });
            req.logIn(user, (err) => {
                if (err) return next(err);
                res.json(user);
            });
        })(req, res, next);
    });


    // Register Route
    app.post("/api/auth/register", async (req, res, next) => {
        try {
            const { email, password, name, referralCode } = req.body;
            if (!email || !password) {
                return res.status(400).json({ error: "Email and password are required" });
            }

            const cleanEmail = email.toLowerCase().trim();
            const existingUser = await storage.getUserByEmail(cleanEmail);
            if (existingUser) {
                return res.status(400).json({ error: "User already exists" });
            }

            // Generate a 6-digit OTP
            const otp = Math.floor(100000 + Math.random() * 900000).toString();
            const hashedPassword = await hashPassword(password);

            // Generate unique referral code
            let newReferralCode = "";
            let codeExists = true;
            while (codeExists) {
                const clean = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
                const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
                newReferralCode = `${clean || 'USER'}-${rand}`;
                const checkUser = await storage.getUserByReferralCode(newReferralCode);
                if (!checkUser) codeExists = false;
            }

            // Look up referrer user
            let referredById: string | null = null;
            if (referralCode) {
                const referrerUser = await storage.getUserByReferralCode(referralCode.trim().toUpperCase());
                if (referrerUser && referrerUser.email.toLowerCase().trim() !== cleanEmail) {
                    referredById = referrerUser.id;
                }
            }

            const user = await storage.createUser({
                googleId: null,
                email: cleanEmail,
                name: name || cleanEmail.split('@')[0],
                avatar: null,
                plan: 'free',
                stripeCustomerId: null,
                subscriptionId: null,
                password: hashedPassword,
                razorpayCustomerId: null,
                razorpaySubscriptionId: null,
                isVerified: 0,
                verificationCode: otp,
                referralCode: newReferralCode,
                referredById: referredById,
            });

            if (referredById) {
                await storage.createReferral({
                    referrerId: referredById,
                    refereeId: user.id,
                    status: 'joined',
                });
            }

            await sendVerificationEmail(cleanEmail, otp);

            req.logIn(user, (err) => {
                if (err) return next(err);
                res.status(201).json({ ...user, requiresVerification: true });
            });
        } catch (e) {
            next(e);
        }
    });

    // Verification Route
    app.post("/api/auth/verify", async (req, res) => {
        if (!req.isAuthenticated()) return res.status(401).json({ error: "Not authenticated" });
        const { code } = req.body;
        const user = req.user as User;

        if (user.isVerified === 1) {
            return res.json({ success: true, message: "Already verified" });
        }

        if (user.verificationCode === code) {
            const updatedUser = await storage.updateUser(user.id, { isVerified: 1, verificationCode: null });
            
            // Update referral status to 'verified' if joined
            try {
                const referral = await storage.getReferralByReferee(user.id);
                if (referral && referral.status === 'joined') {
                    await storage.updateReferral(referral.id, { status: 'verified' });
                }
            } catch (err) {
                console.error("Failed to update referral on verification:", err);
            }

            // Update session user
            Object.assign(req.user as any, updatedUser);
            return res.json({ success: true, user: updatedUser });
        }

        res.status(400).json({ error: "Invalid verification code" });
    });

    // Resend Code Route
    app.post("/api/auth/resend-code", async (req, res) => {
        if (!req.isAuthenticated()) return res.status(401).json({ error: "Not authenticated" });
        const user = req.user as User;

        if (user.isVerified === 1) {
            return res.json({ success: true, message: "Already verified" });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        await storage.updateUser(user.id, { verificationCode: otp });
        
        if (user.email) {
            await sendVerificationEmail(user.email, otp);
        }
        res.json({ success: true, message: "New code sent" });
    });

    // Forgot Password - Send OTP
    app.post("/api/auth/forgot-password", async (req, res) => {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: "Email is required" });

        const user = await storage.getUserByEmail(email.toLowerCase().trim());
        if (!user) {
            // Return success even if user doesn't exist for security (avoid enumeration)
            return res.json({ success: true, message: "If an account exists, a reset code has been sent." });
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        await storage.updateUser(user.id, { verificationCode: otp });
        await sendPasswordResetEmail(user.email, otp);

        res.json({ success: true, message: "Reset code sent to your email." });
    });

    // Reset Password - Verify OTP & Change
    app.post("/api/auth/reset-password", async (req, res) => {
        const { email, code, newPassword } = req.body;
        if (!email || !code || !newPassword) {
            return res.status(400).json({ error: "All fields are required" });
        }

        const user = await storage.getUserByEmail(email.toLowerCase().trim());
        if (!user || user.verificationCode !== code) {
            return res.status(400).json({ error: "Invalid email or reset code" });
        }

        const hashedPassword = await hashPassword(newPassword);
        await storage.updateUser(user.id, { 
            password: hashedPassword, 
            verificationCode: null 
        });

        res.json({ success: true, message: "Password updated successfully. Please login." });
    });


    app.get("/api/auth/me", async (req, res) => {
        if (!req.isAuthenticated()) return res.status(401).json({ error: "Not authenticated" });

        const user = req.user as User;

        // Auto-downgrade check if subscription expired
        if (user.plan !== 'free' && user.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt) < new Date()) {
            try {
                await storage.updateUser(user.id, { plan: 'free' });
                user.plan = 'free';
            } catch (e) {
                console.error("Failed to update expired plan in /api/auth/me:", e);
            }
        }

        // Active Session Tracking: Throttled update of lastActiveAt
        // Only update if lastActiveAt is null or more than 5 minutes old to avoid DB spam
        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
        if (!user.lastActiveAt || new Date(user.lastActiveAt) < fiveMinutesAgo) {
            try {
                await storage.updateUser(user.id, { lastActiveAt: new Date() });
                user.lastActiveAt = new Date();
            } catch (e) {
                console.error("Failed to update lastActiveAt:", e);
            }
        }

        const isImpersonating = !!(req.session as any).originalAdminId;

        res.json({ ...user, isImpersonating });
    });

    app.post("/api/auth/logout", (req, res, next) => {
        req.logout((err) => {
            if (err) return next(err);
            res.json({ success: true });
        });
    });

    // Admin: Revert Impersonation
    app.post("/api/admin/impersonate/revert", async (req, res, next) => {
        if (!req.isAuthenticated()) return res.status(401).json({ error: "Not authenticated" });
        
        const originalAdminId = (req.session as any).originalAdminId;
        if (!originalAdminId) {
            return res.status(400).json({ error: "Not currently impersonating" });
        }

        try {
            const adminUser = await storage.getUser(originalAdminId);
            if (!adminUser) return res.status(404).json({ error: "Admin user not found" });

            delete (req.session as any).originalAdminId;

            req.logIn(adminUser, (err) => {
                if (err) return next(err);
                req.session.save((saveErr) => {
                    if (saveErr) return next(saveErr);
                    res.json({ success: true, user: adminUser });
                });
            });
        } catch (e) {
            next(e);
        }
    });

    // Admin: Impersonate User
    app.post("/api/admin/impersonate/:userId", async (req, res, next) => {
        if (!req.isAuthenticated()) return res.status(401).json({ error: "Not authenticated" });
        const adminUser = req.user as User;
        
        const adminEmails = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"];
        if (adminUser.role !== 'admin' && !adminEmails.includes(adminUser.email)) {
            return res.status(403).json({ error: "Admin privilege required" });
        }

        try {
            const targetUser = await storage.getUser(req.params.userId);
            if (!targetUser) return res.status(404).json({ error: "User not found" });

            // Store the admin ID in session before impersonating
            (req.session as any).originalAdminId = adminUser.id;

            req.logIn(targetUser, (err) => {
                if (err) return next(err);
                req.session.save((saveErr) => {
                    if (saveErr) return next(saveErr);
                    res.json({ success: true, user: targetUser });
                });
            });
        } catch (e) {
            next(e);
        }
    });
}

import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LogIn, Globe, ShieldCheck, Zap, Sparkles, ImagePlus, ArrowRight, Mail, Lock } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";

export default function Login() {
    const [, setLocation] = useLocation();
    const { toast } = useToast();
    const [showEmailLogin, setShowEmailLogin] = useState(false);
    const [isRegister, setIsRegister] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [name, setName] = useState("");
    const [loading, setLoading] = useState(false);
    const [resetMode, setResetMode] = useState<'none' | 'forgot' | 'reset'>('none');
    const [resetEmail, setResetEmail] = useState("");
    const [resetCode, setResetCode] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [isSelectionContext, setIsSelectionContext] = useState(() => {
        const nextParam = new URLSearchParams(window.location.search).get("next");
        return nextParam === "/selection" || sessionStorage.getItem("postLoginRedirect") === "/selection";
    });

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const nextParam = params.get("next");
        if (nextParam === "/selection") {
            sessionStorage.setItem("postLoginRedirect", "/selection");
            setIsSelectionContext(true);
        }
        const ref = params.get("ref");
        if (ref) {
            sessionStorage.setItem("referralCode", ref);
            setIsRegister(true);
            setShowEmailLogin(true);
            toast({
                title: "Referral Link Applied",
                description: "Complete your signup to claim your benefits.",
            });
        }
    }, [toast]);

    const handleGoogleLogin = () => {
        const storedRef = sessionStorage.getItem("referralCode");
        if (storedRef) {
            window.location.href = `/api/auth/google?ref=${encodeURIComponent(storedRef)}`;
        } else {
            window.location.href = "/api/auth/google";
        }
    };

    const handleEmailAuth = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
            const storedRef = sessionStorage.getItem("referralCode") || undefined;
            const payload = isRegister ? { email, password, name, referralCode: storedRef } : { email, password };
            
            const res = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            if (res.ok) {
                toast({ 
                    title: isRegister ? "Account created!" : "Welcome back!", 
                    description: isRegister ? "Your premium account is ready." : "Successfully logged in." 
                });
                if (isRegister) {
                    sessionStorage.removeItem("referralCode");
                    sessionStorage.setItem("showNewUserWelcome", "true");
                }
                const nextDest = sessionStorage.getItem("postLoginRedirect") === "/selection" ? "/selection" : "/dashboard";
                sessionStorage.removeItem("postLoginRedirect");
                window.location.href = nextDest;
            } else {
                const data = await res.json();
                toast({ 
                    variant: "destructive", 
                    title: isRegister ? "Registration Failed" : "Login Failed", 
                    description: data.error || data.message || "Authentication failed." 
                });
            }
        } catch (err) {
            toast({ variant: "destructive", title: "Error", description: "Something went wrong. Please try again." });
        } finally {
            setLoading(false);
        }
    };

    const handleForgotPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const res = await fetch("/api/auth/forgot-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: resetEmail }),
            });
            const data = await res.json();
            if (res.ok) {
                toast({ title: "Code Sent", description: data.message });
                setResetMode('reset');
            } else {
                toast({ variant: "destructive", title: "Error", description: data.error });
            }
        } catch (err) {
            toast({ variant: "destructive", title: "Error", description: "Request failed." });
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const res = await fetch("/api/auth/reset-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: resetEmail, code: resetCode, newPassword }),
            });
            const data = await res.json();
            if (res.ok) {
                toast({ title: "Success", description: "Password updated! You can now login." });
                setResetMode('none');
                setShowEmailLogin(true);
            } else {
                toast({ variant: "destructive", title: "Error", description: data.error });
            }
        } catch (err) {
            toast({ variant: "destructive", title: "Error", description: "Reset failed." });
        } finally {
            setLoading(false);
        }
    };


    return (
        <div className="min-h-screen bg-[#030303] text-white flex flex-col items-center justify-center p-6 relative overflow-hidden font-sans">
            {/* Cinematic Background Elements */}
            <div className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] bg-primary/20 rounded-full blur-[160px] animate-pulse pointer-events-none opacity-40" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-indigo-500/20 rounded-full blur-[160px] animate-pulse pointer-events-none opacity-40" />
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.03)_0%,transparent_70%)] pointer-events-none" />

            {/* Grid Overlay */}
            <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 pointer-events-none contrast-150 brightness-150" />

            <motion.div
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
                className="w-full max-w-[500px] relative z-10"
            >
                {/* Brand Header */}
                <div className="text-center mb-12">
                    <motion.div
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ delay: 0.2, duration: 0.8 }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 text-primary text-[10px] font-bold tracking-[0.3em] uppercase mb-8 backdrop-blur-md"
                    >
                        <Sparkles className="w-3 h-3" /> Digital Excellence
                    </motion.div>

                    <div className="flex items-center justify-center gap-4 mb-6">
                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-indigo-600 flex items-center justify-center shadow-2xl shadow-primary/40 rotate-3">
                            <ImagePlus className="w-8 h-8 text-white" />
                        </div>
                        <h1 className="text-5xl font-display font-bold tracking-tighter">EventFold</h1>
                    </div>
                    <p className="text-white/40 text-lg max-w-xs mx-auto leading-relaxed">
                        {isSelectionContext
                            ? "Pendrive-free client photo selection with 1-click Selected/ sorting."
                            : "The elite standard for professional cinematic album delivery."}
                    </p>
                </div>

                {isSelectionContext && (
                    <div className="mb-5 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-primary/15 to-transparent border border-emerald-500/30 p-4 text-center space-y-1">
                        <p className="text-[11px] font-black uppercase tracking-widest text-emerald-300 flex items-center justify-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" /> Photo Selection Studio · 1 Free Event Included
                        </p>
                        <p className="text-xs text-white/70">
                            Sign in or create a free account to open Photo Selection directly.
                        </p>
                    </div>
                )}

                <Card className="glass border-white/5 rounded-[3rem] overflow-hidden shadow-[0_32px_80px_-16px_rgba(0,0,0,0.8)]">
                    <CardContent className="p-10 space-y-8">
                        <div className="text-center space-y-2">
                            <h2 className="text-2xl font-bold tracking-tight">
                                {resetMode !== 'none'
                                    ? "Reset Password"
                                    : isRegister
                                        ? "Create Account"
                                        : isSelectionContext
                                            ? "Open Photo Selection"
                                            : "Studio Portal"}
                            </h2>
                            <p className="text-white/40 text-sm">
                                {resetMode === 'forgot' ? "Enter your email to receive a reset code." : 
                                 resetMode === 'reset' ? "Check your email for the security code." :
                                 isRegister ? "Join the elite standard of album delivery." : "Sign in to manage your premium collections."}
                            </p>
                        </div>


                        {resetMode === 'forgot' && (
                            <motion.form
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                onSubmit={handleForgotPassword}
                                className="space-y-4"
                            >
                                <div className="relative group">
                                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                                    <Input
                                        type="email"
                                        placeholder="Email Address"
                                        value={resetEmail}
                                        onChange={(e) => setResetEmail(e.target.value)}
                                        className="h-14 pl-12 bg-white/5 border-white/5 focus:border-primary/50 rounded-xl"
                                        required
                                    />
                                </div>
                                <Button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full h-14 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold gap-2"
                                >
                                    {loading ? "Sending..." : "Send Reset Code"}
                                </Button>
                                <button
                                    type="button"
                                    onClick={() => setResetMode('none')}
                                    className="w-full text-center text-white/40 hover:text-white/60 text-xs font-bold uppercase tracking-widest"
                                >
                                    Cancel
                                </button>
                            </motion.form>
                        )}

                        {resetMode === 'reset' && (
                            <motion.form
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                onSubmit={handleResetPassword}
                                className="space-y-4"
                            >
                                <div className="space-y-4">
                                    <div className="relative group">
                                        <Zap className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                                        <Input
                                            type="text"
                                            placeholder="6-digit Code"
                                            value={resetCode}
                                            onChange={(e) => setResetCode(e.target.value)}
                                            className="h-14 pl-12 bg-white/5 border-white/5 focus:border-primary/50 rounded-xl"
                                            required
                                            maxLength={6}
                                        />
                                    </div>
                                    <div className="relative group">
                                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                                        <Input
                                            type="password"
                                            placeholder="New Password"
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            className="h-14 pl-12 bg-white/5 border-white/5 focus:border-primary/50 rounded-xl"
                                            required
                                        />
                                    </div>
                                </div>
                                <Button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full h-14 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold gap-2"
                                >
                                    {loading ? "Resetting..." : "Update Password"}
                                </Button>
                                <button
                                    type="button"
                                    onClick={() => setResetMode('forgot')}
                                    className="w-full text-center text-white/40 hover:text-white/60 text-xs font-bold uppercase tracking-widest"
                                >
                                    Resend Code
                                </button>
                            </motion.form>
                        )}


                        {resetMode === 'none' && !showEmailLogin ? (
                            <div className="space-y-4">
                                <Button
                                    onClick={handleGoogleLogin}
                                    className="w-full h-18 rounded-2xl bg-white text-black hover:bg-neutral-200 transition-all duration-300 font-bold text-lg gap-4 shadow-2xl group overflow-hidden relative"
                                >
                                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
                                    <svg className="w-6 h-6 z-10" viewBox="0 0 24 24">
                                        <path
                                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                            fill="#4285F4"
                                        />
                                        <path
                                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                            fill="#34A853"
                                        />
                                        <path
                                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.26.81-.58z"
                                            fill="#FBBC05"
                                        />
                                        <path
                                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                                            fill="#EA4335"
                                        />
                                    </svg>
                                    <span className="z-10">Continue with Google</span>
                                </Button>

                                <button
                                    onClick={() => setShowEmailLogin(true)}
                                    className="w-full text-center text-white/20 hover:text-white/60 transition-colors text-xs font-semibold uppercase tracking-widest pt-2"
                                >
                                    {isRegister ? "Sign up with email" : "Sign in with email"}
                                </button>
                            </div>
                        ) : resetMode === 'none' && (
                            <motion.form
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                onSubmit={handleEmailAuth}
                                className="space-y-4"
                            >
                                <Button
                                    type="button"
                                    onClick={handleGoogleLogin}
                                    className="w-full h-14 rounded-xl bg-white text-black hover:bg-neutral-200 transition-all duration-300 font-bold text-sm gap-3 shadow-md group overflow-hidden relative"
                                >
                                    <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
                                    <svg className="w-5 h-5 z-10" viewBox="0 0 24 24">
                                        <path
                                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                            fill="#4285F4"
                                        />
                                        <path
                                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                            fill="#34A853"
                                        />
                                        <path
                                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.26.81-.58z"
                                            fill="#FBBC05"
                                        />
                                        <path
                                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                                            fill="#EA4335"
                                        />
                                    </svg>
                                    <span className="z-10">Continue with Google</span>
                                </Button>

                                <div className="flex items-center my-2">
                                    <div className="flex-grow border-t border-white/10"></div>
                                    <span className="mx-4 text-[10px] text-white/30 uppercase font-bold tracking-widest">or</span>
                                    <div className="flex-grow border-t border-white/10"></div>
                                </div>
                                <div className="space-y-4">
                                    {isRegister && (
                                        <div className="relative group">
                                            <LogIn className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                                            <Input
                                                type="text"
                                                placeholder="Full Name"
                                                value={name}
                                                onChange={(e) => setName(e.target.value)}
                                                className="h-14 pl-12 bg-white/5 border-white/5 focus:border-primary/50 rounded-xl"
                                                required={isRegister}
                                            />
                                        </div>
                                    )}
                                    <div className="relative group">
                                        <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                                        <Input
                                            type="email"
                                            placeholder="Email Address"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className="h-14 pl-12 bg-white/5 border-white/5 focus:border-primary/50 rounded-xl"
                                            required
                                        />
                                    </div>
                                    <div className="relative group">
                                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                                        <Input
                                            type="password"
                                            placeholder="Password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="h-14 pl-12 bg-white/5 border-white/5 focus:border-primary/50 rounded-xl"
                                            required
                                        />
                                    </div>
                                </div>
                                <div className="flex flex-col gap-4 pt-2">
                                    <div className="flex items-center justify-between px-1">
                                         {!isRegister && (
                                            <button
                                                type="button"
                                                onClick={() => { setResetMode('forgot'); setResetEmail(email); }}
                                                className="text-white/30 hover:text-primary transition-colors text-[10px] font-bold uppercase tracking-wider"
                                            >
                                                Forgot Password?
                                            </button>
                                         )}
                                    </div>
                                    <Button
                                        type="submit"
                                        disabled={loading}
                                        className="h-14 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold gap-2"
                                    >
                                        {loading ? "Authenticating..." : (isRegister ? "Create Account" : "Sign In")}
                                        {!loading && <ArrowRight className="w-4 h-4" />}
                                    </Button>
                                    
                                    <div className="flex flex-col items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setIsRegister(!isRegister)}
                                            className="text-primary hover:text-primary/80 transition-colors text-xs font-bold uppercase tracking-widest"
                                        >
                                            {isRegister ? "Already have an account? Sign In" : "New Customer? Create Account"}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setShowEmailLogin(false)}
                                            className="text-white/20 hover:text-white/60 transition-colors text-[10px] uppercase font-bold tracking-widest"
                                        >
                                            Back to Google Login
                                        </button>
                                    </div>
                                </div>
                            </motion.form>

                        )}


                        <div className="grid grid-cols-3 gap-6 pt-4">
                            <div className="flex flex-col items-center gap-3 group/item cursor-help">
                                <div className="p-3 rounded-xl bg-white/5 border border-white/5 group-hover/item:border-primary/30 group-hover/item:bg-primary/5 transition-all">
                                    <Globe className="w-5 h-5 text-white/40 group-hover/item:text-primary" />
                                </div>
                                <span className="text-[10px] uppercase font-bold tracking-widest text-white/20">Global</span>
                            </div>
                            <div className="flex flex-col items-center gap-3 group/item cursor-help">
                                <div className="p-3 rounded-xl bg-white/5 border border-white/5 group-hover/item:border-green-500/30 group-hover/item:bg-green-500/5 transition-all">
                                    <ShieldCheck className="w-5 h-5 text-white/40 group-hover/item:text-green-500" />
                                </div>
                                <span className="text-[10px] uppercase font-bold tracking-widest text-white/20">Secure</span>
                            </div>
                            <div className="flex flex-col items-center gap-3 group/item cursor-help">
                                <div className="p-3 rounded-xl bg-white/5 border border-white/5 group-hover/item:border-amber-500/30 group-hover/item:bg-amber-500/5 transition-all">
                                    <Zap className="w-5 h-5 text-white/40 group-hover/item:text-amber-500" />
                                </div>
                                <span className="text-[10px] uppercase font-bold tracking-widest text-white/20">Fast</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 1, duration: 1 }}
                    className="mt-12 text-center space-y-4"
                >
                    <p className="text-white/20 text-[10px] uppercase tracking-widest font-bold">
                        Trusted by premium photography studios worldwide.
                    </p>
                </motion.div>
            </motion.div>

            <footer className="absolute bottom-6 left-0 right-0 text-center space-y-4">
                <div className="flex items-center justify-center gap-4 text-[10px] uppercase font-bold tracking-widest text-white/20">
                    <Link href="/terms" className="hover:text-primary transition-colors">Terms</Link>
                    <span className="w-1 h-1 rounded-full bg-white/10" />
                    <Link href="/privacy" className="hover:text-primary transition-colors">Privacy</Link>
                </div>
                <p className="text-white/10 text-[10px] uppercase tracking-[0.4em]">
                    &copy; 2026 EventFold &bull; Crafted with Precision
                </p>
            </footer>
        </div>
    );
}

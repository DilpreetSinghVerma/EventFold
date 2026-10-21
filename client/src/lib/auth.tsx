import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { User } from "../../../shared/schema";
import { toast } from "@/hooks/use-toast";

interface AuthContextType {
    user: User | null;
    isLoading: boolean;
    logout: () => void;
    startRazorpayCheckout: (plan?: string, promoCode?: string) => Promise<void>;
    buyAlbumCredit: (promoCode?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const queryClient = useQueryClient();

    const { data: user, isLoading, error } = useQuery<User>({
        queryKey: ["/api/auth/me"],
    });

    const logoutMutation = useMutation({
        mutationFn: async () => {
            await fetch("/api/auth/logout", { method: "POST" });
        },
        onSuccess: () => {
            queryClient.setQueryData(["/api/auth/me"], null);
            window.location.href = "/";
        },
    });

    const startRazorpayCheckout = async (plan: string = 'monthly', promoCode?: string) => {
        try {
            const res = await fetch(`/api/billing/subscribe/${plan}`, { 
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ promoCode })
            });
            const data = await res.json();

            if (!res.ok || !data.orderId) {
                toast({
                    title: "Checkout Error",
                    description: data.error || "Unable to initiate payment. Please try again.",
                    variant: "destructive"
                });
                return;
            }

            const options = {
                key: data.key,
                amount: data.amount,
                currency: "INR",
                name: "EventFold Studio",
                description: 
                    plan === 'yearly' ? 'Yearly Elite Subscription' :
                    plan === 'lab_monthly' ? 'Lab Monthly Subscription (50 credits)' :
                    plan === 'lab_half_yearly' ? 'Lab Half-Yearly Subscription (300 credits)' :
                    plan === 'lab_yearly' ? 'Lab Yearly Subscription (600 credits)' :
                    plan === 'lab_unlimited' ? 'Lab Unlimited Subscription' :
                    'Monthly Elite Subscription',
                order_id: data.orderId,
                handler: async function (response: any) {
                    try {
                        const verifyRes = await fetch("/api/billing/verify", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_signature: response.razorpay_signature
                            })
                        });
                        const verifyData = await verifyRes.json();
                        if (verifyRes.ok && verifyData.success) {
                            await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
                            await queryClient.invalidateQueries({ queryKey: ["/api/albums"] });
                            toast({
                                title: "Subscription Activated! 🎉",
                                description: `You have successfully subscribed to the ${plan.replace('_', ' ')} plan.`
                            });
                            window.location.href = "/dashboard?success=true";
                        } else {
                            toast({
                                title: "Verification Error",
                                description: verifyData.error || "Payment received, but verification failed. Support has been notified.",
                                variant: "destructive"
                            });
                        }
                    } catch (err: any) {
                        console.error("Verification call failed:", err);
                        await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
                        window.location.href = "/dashboard?success=true";
                    }
                },
                prefill: {
                    name: user?.name,
                    email: user?.email,
                },
                theme: {
                    color: "#6366f1",
                },
            };
            const rzp = new (window as any).Razorpay(options);
            rzp.open();
        } catch (e: any) {
            console.error("Subscription failed", e);
            toast({
                title: "Error",
                description: e.message || "Failed to start checkout. Please try again.",
                variant: "destructive"
            });
        }
    };

    const buyAlbumCredit = async (promoCode?: string) => {
        try {
            const res = await fetch("/api/billing/buy-credit", { 
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ promoCode })
            });
            const data = await res.json();

            if (!res.ok || !data.orderId) {
                toast({
                    title: "Purchase Error",
                    description: data.error || "Unable to initiate credit purchase. Please try again.",
                    variant: "destructive"
                });
                return;
            }

            const options = {
                key: data.key,
                amount: data.amount,
                currency: "INR",
                name: "EventFold Studio",
                description: "1 Album Credit",
                order_id: data.orderId,
                handler: async function (response: any) {
                    try {
                        const verifyRes = await fetch("/api/billing/verify", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_signature: response.razorpay_signature
                            })
                        });
                        const verifyData = await verifyRes.json();
                        if (verifyRes.ok && verifyData.success) {
                            await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
                            await queryClient.invalidateQueries({ queryKey: ["/api/albums"] });
                            toast({
                                title: "Credit Added! 🎉",
                                description: "1 Album Credit has been added to your account."
                            });
                            window.location.href = "/dashboard?success=true";
                        } else {
                            toast({
                                title: "Verification Error",
                                description: verifyData.error || "Payment received, but verification failed.",
                                variant: "destructive"
                            });
                        }
                    } catch (err: any) {
                        console.error("Verification call failed:", err);
                        await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
                        window.location.href = "/dashboard?success=true";
                    }
                },
                prefill: {
                    name: user?.name,
                    email: user?.email,
                },
                theme: {
                    color: "#6366f1",
                },
            };
            const rzp = new (window as any).Razorpay(options);
            rzp.open();
        } catch (e: any) {
            console.error("Credit purchase failed", e);
            toast({
                title: "Error",
                description: e.message || "Failed to start purchase. Please try again.",
                variant: "destructive"
            });
        }
    };

    return (
        <AuthContext.Provider
            value={{
                user: user || null,
                isLoading,
                logout: () => logoutMutation.mutate(),
                startRazorpayCheckout,
                buyAlbumCredit,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}

import { motion } from "framer-motion";
import { Link } from "wouter";
import { ArrowLeft, Book, ShieldCheck, Scale, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Terms() {
    return (
        <div className="min-h-screen bg-[#030303] text-white selection:bg-primary/30 p-8 pb-32">
            <div className="fixed top-0 left-0 w-[500px] h-[500px] bg-primary/5 rounded-full blur-[120px] pointer-events-none" />
            
            <header className="max-w-4xl mx-auto flex items-center justify-between mb-16 relative z-10">
                <Link href="/">
                    <Button variant="ghost" className="gap-2 text-white/50 hover:text-white glass rounded-xl pr-6 pl-4">
                        <ArrowLeft className="w-4 h-4" /> Back Home
                    </Button>
                </Link>
                <div className="flex flex-col items-end text-right">
                    <h1 className="text-2xl font-bold font-display tracking-tight text-white/40 uppercase tracking-widest leading-none">Legal</h1>
                    <p className="text-[10px] text-primary font-bold uppercase tracking-[0.3em] mt-2">Terms of Service</p>
                </div>
            </header>

            <main className="max-w-3xl mx-auto relative z-10">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6 }}
                    className="space-y-12"
                >
                    <section className="space-y-6">
                        <div className="flex items-center gap-4 mb-8">
                            <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
                                <Scale className="w-6 h-6 text-primary" />
                            </div>
                            <h2 className="text-3xl font-display font-bold">Terms of Service</h2>
                        </div>
                        <p className="text-white/60 leading-relaxed">
                            Welcome to EventFold Studio. By using our services, you agree to comply with and be bound by the following terms and conditions of use. Please read these terms carefully.
                        </p>
                        <p className="text-xs text-white/30 italic">Last Updated: December 2026 (Effective December 2026)</p>
                    </section>

                    <div className="space-y-8 prose prose-invert max-w-none">
                        <div className="space-y-4">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                <span className="text-primary text-sm font-mono">01.</span> Account Registration
                            </h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                To access EventFold Studio, you must register through Google Authentication. You are responsible for maintaining the confidentiality of your account information and for all activities that occur under your account.
                            </p>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                <span className="text-primary text-sm font-mono">02.</span> Subscription & Payments
                            </h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                All payments are processed through Razorpay. Fees are non-refundable unless stated otherwise. 
                                High-resolution cloud storage and hosting are provided based on your active plan (Trial, Credit, Pro, Elite, or Lab Suite).
                            </p>
                            <ul className="text-white/50 space-y-2 text-sm list-disc pl-5">
                                <li>Trial albums are hosted free for 7 days.</li>
                                <li>Credit-based single-purchase albums include secure lifetime hosting.</li>
                                <li>Photographer plans (Pro Monthly, Elite Yearly) include unlimited creation and lifetime hosting, subject to a daily upload limit of 3 albums.</li>
                                <li>Lab Owner plans (Lab Monthly, Lab Half-Yearly, Lab Yearly) include a quota of monthly/cycles credits, bypass the daily upload limit, and allow per-album custom client branding.</li>
                                <li>Personal albums can be upgraded/transferred to the Lab dashboard at the cost of **1 Lab credit**. This transfer preserves the existing album URL and QR code. Subsequent modifications to the branding of a Lab album cost **0 credits**.</li>
                            </ul>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                <span className="text-primary text-sm font-mono">03.</span> Photo Selection Studio
                            </h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                EventFold Studio provides a Photo Selection workflow for photographers and studios to share compressed image previews with clients for culling and album finalization.
                            </p>
                            <ul className="text-white/50 space-y-2 text-sm list-disc pl-5">
                                <li><strong className="text-white/80">Free Trial:</strong> New accounts receive 1 free trial selection event supporting up to 100 photos.</li>
                                <li><strong className="text-white/80">Active Plans:</strong> Active monthly and yearly plans include unlimited selection events with up to 3,000 photos per event.</li>
                                <li><strong className="text-white/80">Retention &amp; Auto-Deletion:</strong> Each selection event includes a 7-day client selection window, followed by a 7-day post-finalization script window for downloading and running selection scripts. After this window expires, temporary compressed previews are automatically and permanently deleted from storage.</li>
                            </ul>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                <span className="text-primary text-sm font-mono">04.</span> Public Studio Profiles &amp; Explore Directory
                            </h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                Studios may optionally list their brand in the public <code className="text-white/70">/explore</code> directory.
                            </p>
                            <ul className="text-white/50 space-y-2 text-sm list-disc pl-5">
                                <li><strong className="text-white/80">Opt-In Visibility:</strong> Studio profiles are private by default and are only published to the <code className="text-white/70">/explore</code> directory when you explicitly enable the Public Profile switch in your dashboard.</li>
                                <li><strong className="text-white/80">Studio Responsibility:</strong> Studio owners are solely responsible for the accuracy, licensing, and legality of all portfolio images, business details, and direct client or WhatsApp lead interactions.</li>
                                <li><strong className="text-white/80">Zero Commission:</strong> EventFold Studio charges 0% platform commission on inquiries, bookings, or leads generated through your public profile.</li>
                            </ul>
                        </div>

                        <div id="refunds" className="space-y-4 scroll-mt-24">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                <span className="text-primary text-sm font-mono">05.</span> Refund &amp; Cancellation Policy
                            </h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                All digital credits and subscription plans purchased via Razorpay are subject to the following terms:
                            </p>
                            <ul className="text-white/50 space-y-2 text-sm list-disc pl-5">
                                <li><strong className="text-white/80">Non-Refundable Once Used or Activated:</strong> Digital album credits and recurring or fixed-term subscriptions are non-refundable once any credit has been consumed or a subscription period has been activated.</li>
                                <li><strong className="text-white/80">Subscription Cancellation:</strong> You may cancel your subscription at any time to prevent future billing renewals; access continues until the end of the current paid billing cycle without partial-period refunds.</li>
                                <li><strong className="text-white/80">Duplicate or Failed Technical Charges:</strong> If you experience a duplicate payment, accidental double debit, or failed transaction where funds were deducted without credit/plan activation, contact us at <a href="mailto:eventfoldstudio@gmail.com" className="text-primary hover:underline">eventfoldstudio@gmail.com</a> with your Razorpay payment ID. Verified technical or duplicate charges are refunded to the original payment method within 5–7 business days.</li>
                            </ul>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                <span className="text-primary text-sm font-mono">06.</span> Content Ownership
                            </h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                You (the Studio) retain all intellectual property rights to the photographs and media you upload. EventFold Studio does not claim ownership over your content. You grant us a limited license to host and transform your media for the sole purpose of providing the 3D viewer service.
                            </p>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                <span className="text-primary text-sm font-mono">07.</span> Acceptable Use
                            </h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                You agree not to upload content that is illegal, harmful, threatening, abusive, or otherwise objectionable. We reserve the right to remove any content or terminate accounts that violate these terms.
                            </p>
                        </div>

                        <div className="space-y-4">
                            <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                <span className="text-primary text-sm font-mono">08.</span> Limitation of Liability
                            </h3>
                            <p className="text-white/50 leading-relaxed text-sm italic">
                                EventFold Studio is provided "as is" without warranty of any kind. In no event shall we be liable for any damages arising out of the use or inability to use our services.
                            </p>
                        </div>

                        <div className="space-y-4 pt-12 border-t border-white/5">
                            <h3 className="text-xl font-bold text-white">Contact Us</h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                If you have any questions about these Terms, please contact us at:
                            </p>
                            <a href="mailto:eventfoldstudio@gmail.com" className="text-primary font-bold hover:underline mb-8 block">eventfoldstudio@gmail.com</a>
                        </div>

                        <div className="space-y-4 pt-12 border-t border-white/5">
                            <h3 className="text-xl font-bold text-white leading-none">Governing Law</h3>
                            <p className="text-white/50 leading-relaxed text-sm">
                                These terms shall be governed by and construed in accordance with the laws of India. Any disputes shall be subject to the exclusive jurisdiction of the courts in India.
                            </p>
                        </div>
                    </div>
                </motion.div>
            </main>
        </div>
    );
}

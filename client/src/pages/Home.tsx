import { Link, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { motion } from 'framer-motion';
import { Sparkles, ImagePlus, Eye, Smartphone, Zap, ArrowRight, LayoutGrid, CheckCircle2, ShoppingCart, ShieldCheck, Upload, Share2, BookOpen, Crown, CreditCard, Rocket, Play, Linkedin, Youtube, Palette, MessageCircle, Star, Quote, Camera, Search, Layers, FolderHeart, FileCode2, Heart } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useI18n, LanguageToggle } from "@/lib/i18n";
import weddingCover from '@assets/generated_images/wedding_album_cover_art.png';
import { ContactForm } from '@/components/ContactForm';
import { Footer } from '@/components/Footer';
import { DemoVideoPlayer } from '@/components/DemoVideoPlayer';
import { useState, useEffect } from 'react';

// Local demo assets
import demoFront from '@assets/demo_album/cover_front.png';
import demoBack from '@assets/demo_album/cover_back.png';
import demoSheet1L from '@assets/demo_album/sheet1_l.png';
import demoSheet1R from '@assets/demo_album/sheet1_r.png';
import demoSheet2L from '@assets/demo_album/sheet2_l.png';
import demoSheet2R from '@assets/demo_album/sheet2_r.png';

export default function Home() {
  const { user, startRazorpayCheckout, buyAlbumCredit } = useAuth();
  const { t } = useI18n();
  const [, setLocation] = useLocation();
  const [pricingTab, setPricingTab] = useState<'studio' | 'lab'>('studio');
  const [heroToolTab, setHeroToolTab] = useState<'albums' | 'selection'>('albums');
  const [promoCode, setPromoCode] = useState('');
  const [directoryQuery, setDirectoryQuery] = useState('');

  useEffect(() => {
    document.title = "EventFold Studio | Elite 3D Digital Albums for Photographers";
  }, []);

  const organizationLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "EventFold Studio",
    "url": "https://eventfoldstudio.com",
    "logo": "https://eventfoldstudio.com/branding material/without bg version.png",
    "sameAs": [
      "https://www.instagram.com/eventfoldstudio/"
    ]
  };

  const productLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": "EventFold Digital Album Engine",
    "description": "Transform traditional albums into cinematic 3D digital flipbooks with secure lifetime hosting.",
    "brand": {
      "@type": "Brand",
      "name": "EventFold"
    },
    "offers": {
      "@type": "Offer",
      "priceCurrency": "INR",
      "price": "99",
      "availability": "https://schema.org/InStock",
      "url": "https://eventfoldstudio.com"
    }
  };

  const handleSubscribe = (plan: string) => {
    if (user) {
      startRazorpayCheckout(plan, promoCode);
    } else {
      setLocation('/login');
    }
  };



  return (
    <div className="min-h-screen bg-[#030303] text-white selection:bg-primary/30 selection:text-white overflow-x-hidden">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productLd) }}
      />

      {/* Royal Background Elements */}
      <div className="fixed top-0 left-0 w-full h-full pointer-events-none overflow-hidden">
        {/* Top Right Decorative Intricate Mandala */}
        <div className="absolute top-[-15%] right-[-10%] w-[900px] h-[900px] opacity-10 animate-slow-spin pointer-events-none">
          <svg viewBox="0 0 100 100" className="w-full h-full text-primary">
            <defs>
              <pattern id="mandala-petal" width="10" height="10" patternUnits="userSpaceOnUse">
                <path d="M5 0 Q10 5 5 10 Q0 5 5 0" fill="currentColor" opacity="0.5" />
              </pattern>
            </defs>
            <circle cx="50" cy="50" r="48" fill="none" stroke="currentColor" strokeWidth="0.2" strokeDasharray="1 1" />
            <circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" strokeWidth="0.5" />
            {/* Layers of petals */}
            {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
              <g key={angle} transform={`rotate(${angle} 50 50)`}>
                <path d="M50 10 Q60 25 50 40 Q40 25 50 10" fill="currentColor" opacity="0.3" />
                <path d="M50 5 Q65 25 50 45 Q35 25 50 5" fill="none" stroke="currentColor" strokeWidth="0.2" />
              </g>
            ))}
            {[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map((angle) => (
              <g key={angle} transform={`rotate(${angle} 50 50)`}>
                <path d="M50 15 Q55 25 50 35 Q45 25 50 15" fill="currentColor" opacity="0.2" />
              </g>
            ))}
            <circle cx="50" cy="50" r="8" fill="none" stroke="currentColor" strokeWidth="1" />
            <path d="M50 42 A8 8 0 0 1 50 58 A8 8 0 0 1 50 42" fill="none" stroke="currentColor" strokeWidth="0.1" strokeDasharray="0.5 0.5" />
          </svg>
        </div>

        {/* Bottom Left Decorative Intricate Mandala */}
        <div className="absolute bottom-[-20%] left-[-15%] w-[1200px] h-[1200px] opacity-[0.08] animate-slow-spin pointer-events-none [animation-direction:reverse]">
          <svg viewBox="0 0 100 100" className="w-full h-full text-[#FF9933]">
            <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="0.1" />
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((angle) => (
              <g key={angle} transform={`rotate(${angle} 50 50)`}>
                <path d="M50 5 C60 15 65 30 50 45 C35 30 40 15 50 5" fill="currentColor" opacity="0.15" />
                <circle cx="50" cy="15" r="1.5" fill="currentColor" />
              </g>
            ))}
            <circle cx="50" cy="50" r="12" fill="none" stroke="currentColor" strokeWidth="0.5" />
            <circle cx="50" cy="50" r="18" fill="none" stroke="currentColor" strokeWidth="0.2" strokeDasharray="2 1" />
          </svg>
        </div>
      </div>

      <div className="fixed top-0 left-0 w-[500px] h-[500px] bg-[#FF9933]/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="fixed bottom-0 right-0 w-[500px] h-[500px] bg-primary/10 rounded-full blur-[120px] pointer-events-none" />

      {/* Navigation */}
      <nav className="relative z-50 flex items-center justify-between px-8 py-6 max-w-7xl mx-auto">
        <div className="flex items-center gap-12">
          <Link href="/">
            <div className="h-20 cursor-pointer group">
              <img
                src="/branding material/without bg version.png"
                alt="EventFold Studio Logo - Elite 3D Digital Albums"
                className="h-full w-auto object-contain transition-transform duration-500 group-hover:scale-110"
              />
            </div>
          </Link>

        </div>

        <div className="flex items-center gap-6 md:gap-8">
          <LanguageToggle className="hidden md:flex" />
          <button
            type="button"
            onClick={() => {
              setHeroToolTab('selection');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-sm font-medium text-white/75 hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FolderHeart className="w-3.5 h-3.5 text-primary" /> Photo Selection
          </button>
          <Link href="/explore" className="text-sm font-medium text-white/70 hover:text-white transition-colors inline-flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-emerald-400" /> Find Creators
          </Link>
          <a href="#pricing" className="text-sm font-medium text-white/50 hover:text-white transition-colors cursor-pointer hidden md:block">
            {t('pricing')}
          </a>
          <Link href="/dashboard" className="text-sm font-medium text-white/50 hover:text-white transition-colors">
            {user ? t('dashboard') : t('studioLogin')}
          </Link>
          <Link href="/create">
            <Button className="rounded-2xl px-6 bg-primary hover:bg-primary/90 text-white border-none shadow-lg shadow-primary/20 font-bold">
              {user ? t('newProject') : t('startFree')}
            </Button>
          </Link>
        </div>
      </nav>


      {/* Hero Section */}
          <main className="relative pt-6 md:pt-10 pb-16 overflow-hidden">
            <div className="max-w-7xl mx-auto px-4 md:px-8">
              {/* Product Tool Switcher Tabs */}
              <div className="flex justify-center mb-8">
                <div className="inline-flex bg-white/[0.04] border border-white/10 rounded-2xl p-1.5 gap-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={() => setHeroToolTab('albums')}
                    className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                      heroToolTab === 'albums'
                        ? 'bg-primary text-white shadow-lg shadow-primary/25'
                        : 'text-white/55 hover:text-white'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" /> 3D Digital Albums
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroToolTab('selection')}
                    className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                      heroToolTab === 'selection'
                        ? 'bg-primary text-white shadow-lg shadow-primary/25'
                        : 'text-white/55 hover:text-white'
                    }`}
                  >
                    <FolderHeart className="w-3.5 h-3.5" /> Photo Selection
                    <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase ${heroToolTab === 'selection' ? 'bg-white/20 text-white' : 'bg-emerald-500/20 text-emerald-300'}`}>
                      New
                    </span>
                  </button>
                </div>
              </div>

              {heroToolTab === 'albums' ? (
              <div className="flex flex-col items-center text-center gap-6">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.8 }}
                  className="max-w-3xl"
                >
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#FF9933]/10 border border-[#FF9933]/20 text-[#FF9933] text-[10px] font-bold tracking-[0.2em] uppercase mb-4 shadow-[0_0_20px_rgba(255,153,51,0.1)]">
                    <Sparkles className="w-3 h-3" /> {t('heroTag')}
                  </div>
                  <h1 className="text-5xl md:text-7xl lg:text-8xl font-display font-bold leading-[1.0] mb-4 tracking-tighter">
                    {t('heroTitle1')} <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#FF9933] via-primary to-indigo-400">{t('heroTitle2')}</span> {t('heroTitle3')}
                  </h1>
                  <p className="text-lg md:text-xl text-white/50 mb-8 leading-relaxed max-w-2xl mx-auto italic">
                    {t('heroDesc')} <strong>{t('heroDescBold')}</strong> {t('heroDescEnd')}
                  </p>

                  <div className="flex flex-col sm:flex-row gap-5 justify-center">
                    <Link href="/create">
                      <Button size="lg" className="rounded-[1.25rem] h-16 px-10 text-lg bg-primary hover:bg-primary/90 text-white font-bold group">
                        {t('heroBtn1')} <ArrowRight className="w-5 h-5 ml-2 group-hover:translate-x-1 transition-transform" />
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => setLocation('/demos')}
                      className="rounded-[1.25rem] h-16 px-10 text-lg border-white/10 hover:bg-white/5 text-white font-bold group"
                    >
                      <Eye className="w-5 h-5 mr-3" /> {t('heroBtn2')}
                    </Button>
                  </div>
                </motion.div>

                {/* Static Visual Representation of the Experience */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.4, duration: 1.2, ease: "easeOut" }}
                  className="w-full relative py-6 md:py-12"
                >
                  {/* Cinematic Studio Environment - Simplified for better flow */}
                  <div
                    onClick={() => setLocation('/demos')}
                    className="h-[350px] md:h-[500px] w-full max-w-6xl mx-auto flex items-center justify-center relative rounded-[2rem] md:rounded-[4rem] bg-[#080808] border border-white/5 shadow-[0_0_100px_rgba(0,0,0,1)] overflow-hidden group cursor-pointer"
                  >
                    {/* Dynamic Spotlight */}
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(139,92,246,0.15),transparent_60%)] pointer-events-none" />

                    <div className="relative z-10 flex flex-col items-center gap-8 group-hover:scale-110 transition-transform duration-700">
                      <div className="relative">
                        <img
                          src={demoFront}
                          alt="Demo Album"
                          className="w-64 md:w-80 h-auto rounded-lg shadow-2xl transition-all duration-500 group-hover:shadow-primary/20 rotate-[-4deg] group-hover:rotate-0"
                        />
                        <div className="absolute inset-0 rounded-lg bg-primary/20 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>

                      <div className="flex flex-col items-center gap-2">
                        <div className="px-6 py-2 rounded-full bg-primary text-white font-bold flex items-center gap-3 shadow-lg shadow-primary/40">
                          <Play className="w-4 h-4 fill-current" /> Play 3D Experience
                        </div>
                        <p className="text-white/40 text-xs font-bold uppercase tracking-[0.3em]">Click to launch immersive viewer</p>
                      </div>
                    </div>

                    {/* Minimal Mesh Floor */}
                    <div className="absolute bottom-0 w-full h-[30%] opacity-[0.05] pointer-events-none"
                      style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, white 1px, transparent 0)', backgroundSize: '40px 40px' }} />
                  </div>
                </motion.div>
              </div>
              ) : (
              <div className="flex flex-col items-center text-center gap-10">
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="max-w-3xl"
                >
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[10px] font-bold tracking-[0.2em] uppercase mb-4">
                    <Sparkles className="w-3 h-3" /> No Pendrives · Zero Cloud Bloat
                  </div>
                  <h1 className="text-5xl md:text-7xl font-display font-bold leading-[1.05] mb-5 tracking-tighter">
                    Client Photo Selection{' '}
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#FF9933] via-primary to-emerald-400">
                      Made Effortless.
                    </span>
                  </h1>
                  <p className="text-base md:text-xl text-white/55 mb-8 leading-relaxed max-w-2xl mx-auto">
                    Upload event folders (auto-compressed ~95% in your browser), let couples select favorites online, and run our 1-click{' '}
                    <strong className="text-white">.bat sorter script</strong> to separate your original high-res/RAW photos into{' '}
                    <strong className="text-emerald-400">Selected</strong> &amp; <strong className="text-white/80">Unselected</strong> folders.
                  </p>

                  <div className="flex flex-col sm:flex-row gap-4 justify-center">
                    <Link href={user ? '/selection' : '/login'}>
                      <Button size="lg" className="rounded-[1.25rem] h-14 px-9 text-base bg-primary hover:bg-primary/90 text-white font-bold gap-2 shadow-xl shadow-primary/25">
                        {user ? 'Open Photo Selection' : 'Try Photo Selection Free'} <ArrowRight className="w-5 h-5" />
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => setHeroToolTab('albums')}
                      className="rounded-[1.25rem] h-14 px-8 text-base border-white/10 hover:bg-white/5 text-white font-bold"
                    >
                      Explore 3D Digital Albums
                    </Button>
                  </div>
                </motion.div>

                {/* 3-Step Visual Workflow */}
                <div className="grid md:grid-cols-3 gap-6 w-full max-w-5xl text-left">
                  <div className="glass rounded-[2rem] border border-white/10 p-7 space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
                      <Upload className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold">1. Upload Event Folders</h3>
                    <p className="text-xs text-white/55 leading-relaxed">
                      Pick folders like <em>Haldi</em>, <em>Mehendi</em>, or <em>Wedding</em>. Photos compress automatically in your browser while preserving exact original filenames.
                    </p>
                  </div>

                  <div className="glass rounded-[2rem] border border-white/10 p-7 space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <Heart className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold">2. Couple Selects Online</h3>
                    <p className="text-xs text-white/55 leading-relaxed">
                      Send 1 WhatsApp link (optional PIN &amp; limit). Couples tap ❤️ to pick favorites from any phone, add retouch notes, and click <strong>Finalize</strong>.
                    </p>
                  </div>

                  <div className="glass rounded-[2rem] border border-white/10 p-7 space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-[#FF9933]/15 border border-[#FF9933]/30 flex items-center justify-center text-[#FF9933]">
                      <FileCode2 className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold">3. 1-Click .bat Original Sorter</h3>
                    <p className="text-xs text-white/55 leading-relaxed">
                      Download your tiny sorter script, drop it into your original PC folder, and double-click — originals &amp; RAWs sort into <strong>Selected/</strong> and <strong>Unselected/</strong>.
                    </p>
                  </div>
                </div>
              </div>
              )}
            </div>
          </main>

          {/* Trust Banner - Social Proof */}
          <div className="max-w-7xl mx-auto px-4 md:px-8 mb-12">
            <div className="py-12 border-y border-white/5 flex flex-col md:flex-row items-center justify-between gap-8 opacity-60">
              <p className="text-[10px] font-black uppercase tracking-[0.4em] text-white/40 text-center md:text-left">
                {t('trustedBy')} <span className="text-white">{t('eliteStudios')}</span> {t('acrossIndia')}
              </p>
              <div className="flex flex-wrap justify-center gap-12 items-center grayscale opacity-50">
                {/* Abstract labels representing the elite standard */}
                <span className="text-sm font-display font-medium tracking-widest italic select-none">Wedding Film Awards</span>
                <span className="text-sm font-display font-medium tracking-widest italic select-none">Modern Studio Tech</span>
                <span className="text-sm font-display font-medium tracking-widest italic select-none">Royal Cinematic Standard</span>
              </div>
            </div>
          </div>

          {/* Searchable Creators & Labs Directory Banner */}
          <section className="max-w-7xl mx-auto px-4 md:px-8 py-8">
            <div className="glass rounded-[2.5rem] border border-white/10 p-6 sm:p-10 bg-gradient-to-br from-primary/10 via-[#07070c] to-emerald-500/10 relative overflow-hidden">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                <div className="space-y-3 max-w-xl">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-emerald-300 text-[10px] font-black uppercase tracking-[0.2em]">
                    <Search className="w-3 h-3" /> Creators &amp; Labs Network
                  </div>
                  <h2 className="text-2xl sm:text-4xl font-display font-bold tracking-tight">
                    Find Photographers, Studios &amp; Labs Near You
                  </h2>
                  <p className="text-sm text-white/55 leading-relaxed">
                    Browse verified wedding photographers, studios, and 3D album printing labs by name or city — preview their live albums and message directly on WhatsApp.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Link href="/explore?type=studio">
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/30 text-xs font-bold text-purple-300 cursor-pointer transition-colors">
                        <Camera className="w-3.5 h-3.5" /> Photographers &amp; Studios
                      </span>
                    </Link>
                    <Link href="/explore?type=lab">
                      <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-bold text-emerald-300 cursor-pointer transition-colors">
                        <Layers className="w-3.5 h-3.5" /> Photo Labs
                      </span>
                    </Link>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = directoryQuery.trim();
                    setLocation(trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : '/explore');
                  }}
                  className="w-full lg:max-w-md space-y-3"
                >
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-white/35 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <Input
                        value={directoryQuery}
                        onChange={(e) => setDirectoryQuery(e.target.value)}
                        placeholder="City, studio, photographer, or lab..."
                        className="h-12 pl-10 rounded-xl bg-black/60 border-white/15 text-sm text-white placeholder:text-white/35"
                      />
                    </div>
                    <Button type="submit" className="h-12 px-6 rounded-xl bg-primary hover:bg-primary/90 font-bold text-xs shrink-0 gap-1.5">
                      Search <ArrowRight className="w-4 h-4" />
                    </Button>
                  </div>
                  <p className="text-[11px] text-white/40">
                    Want your brand listed? Create a free account and customize your{' '}
                    <Link href={user ? '/dashboard' : '/login'} className="text-emerald-400 hover:underline font-semibold">
                      Public Profile
                    </Link>.
                  </p>
                </form>
              </div>
            </div>
          </section>

          {/* How it Works Section */}
          <section className="py-24 relative overflow-hidden">
            <div className="max-w-7xl mx-auto px-4 md:px-8">
              <div className="flex flex-col md:flex-row items-center justify-between gap-16">
                <div className="max-w-md space-y-8">
                  <h2 className="text-4xl md:text-5xl font-display font-bold leading-tight">
                    {t('howItWorksTitle1')} <br />
                    <span className="text-primary italic">{t('howItWorksTitle2')}</span>
                  </h2>
                  <p className="text-white/40 text-lg">
                    {t('howItWorksDesc')}
                  </p>
                  <Link href="/create">
                    <Button className="rounded-2xl h-14 px-8 bg-white/5 border border-white/10 hover:bg-white/10 text-white font-bold group">
                      {t('tryItYourself')} <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" />
                    </Button>
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 flex-1">
                  {[
                    {
                      icon: <Upload className="w-8 h-8" />,
                      title: t('step1Title'),
                      desc: t('step1Desc')
                    },
                    {
                      icon: <Palette className="w-8 h-8" />,
                      title: t('step2Title'),
                      desc: t('step2Desc')
                    },
                    {
                      icon: <Share2 className="w-8 h-8" />,
                      title: t('step3Title'),
                      desc: t('step3Desc')
                    }
                  ].map((step, i) => (
                    <div key={i} className="glass p-8 rounded-[2.5rem] border-white/5 space-y-6 relative group hover:border-primary/20 transition-all duration-500">
                      <div className="absolute top-4 right-4 text-4xl font-black text-white/5 italic select-none">0{i + 1}</div>
                      <div className="w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary group-hover:scale-110 transition-transform duration-500">
                        {step.icon}
                      </div>
                      <div className="space-y-2">
                        <h3 className="text-xl font-bold">{step.title}</h3>
                        <p className="text-xs text-white/40 leading-relaxed">{step.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <motion.div
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.7 }}
                className="mt-16 max-w-4xl mx-auto space-y-6"
              >
                <div className="text-center space-y-2">
                  <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-[10px] font-black uppercase tracking-[0.25em]">
                    <Youtube className="w-3.5 h-3.5" /> {t('watchWalkthrough')}
                  </span>
                  <p className="text-sm text-white/40">{t('walkthroughSubtitle')}</p>
                </div>
                <DemoVideoPlayer
                  videoId="tj3D99ivEjg"
                  badgeText={t('watchWalkthrough')}
                  subtitleText={t('walkthroughSubtitle')}
                />
              </motion.div>
            </div>
          </section>

          {/* Wall of Love - Testimonials */}
          <section className="py-24 relative overflow-hidden bg-white/[0.01]">
            <div className="max-w-7xl mx-auto px-4 md:px-8">
              <div className="text-center mb-16 space-y-4">
                <h2 className="text-4xl md:text-5xl font-display font-bold">Wall of <span className="text-primary italic">Love.</span></h2>
                <p className="text-white/40 text-[10px] uppercase tracking-[0.3em] font-bold">Trusted by India's most creative minds</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {[
                  {
                    name: "Rahul Sharma",
                    role: "Lead Photographer",
                    studio: "RS Films, Mumbai",
                    quote: "This changed how we deliver weddings. Our clients love the 3D flip effect! It feels more personal than a standard gallery."
                  },
                  {
                    name: "Priya Varma",
                    role: "Creative Director",
                    studio: "Lux Wedding Studio, Delhi",
                    quote: "The easiest way to share cinematic links. The WhatsApp booking feature inside the album is a total game changer for us."
                  },
                  {
                    name: "Amit Singh",
                    role: "Founder",
                    studio: "Royal Memories, Punjab",
                    quote: "EventFold is truly international standard for Indian weddings. It has become our default delivery tool for every premium client."
                  }
                ].map((testimonial, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.1 }}
                    viewport={{ once: true }}
                    className="glass p-10 rounded-[2.5rem] border-white/5 space-y-6 relative group hover:border-primary/20 transition-all duration-500"
                  >
                    <div className="flex gap-1 text-[#FF9933]">
                      {[...Array(5)].map((_, i) => <Star key={i} className="w-4 h-4 fill-current" />)}
                    </div>

                    <Quote className="absolute top-10 right-10 w-12 h-12 text-white/5 -z-10" />

                    <p className="text-white/70 text-lg leading-relaxed italic font-medium">
                      "{testimonial.quote}"
                    </p>

                    <div className="pt-4 flex items-center gap-4">
                      <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary/20 to-[#FF9933]/20 border border-white/10 flex items-center justify-center text-primary font-bold text-xl">
                        {testimonial.name[0]}
                      </div>
                      <div>
                        <h4 className="font-bold text-white text-sm">{testimonial.name}</h4>
                        <p className="text-[10px] text-white/40 uppercase tracking-widest font-bold">{testimonial.role} @ {testimonial.studio}</p>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          </section>

          {/* Pricing / Plan Section */}
          <section id="pricing" className="py-24 md:py-32 relative scroll-mt-24">
            <div className="max-w-7xl mx-auto px-4 md:px-8">
              <div className="text-center mb-20">
                <h2 className="text-5xl md:text-6xl font-display font-bold mb-6 tracking-tight">{t('simplePricing')} <span className="text-primary">{t('pricingWord')}</span></h2>
                <p className="text-white/40 text-lg max-w-2xl mx-auto leading-relaxed">
                  {t('pricingDesc')}
                </p>
              </div>

              <div className="flex justify-center mb-16">
                <div className="flex bg-white/5 rounded-2xl p-1 border border-white/5 shadow-inner">
                  <button
                    onClick={() => setPricingTab('studio')}
                    className={`rounded-xl px-6 py-2.5 text-xs font-black uppercase tracking-widest transition-all ${pricingTab === 'studio' ? 'bg-primary text-white shadow-lg shadow-primary/20' : 'text-white/40 hover:text-white'}`}
                  >
                    Studio Version
                  </button>
                  <button
                    onClick={() => setPricingTab('lab')}
                    className={`rounded-xl px-6 py-2.5 text-xs font-black uppercase tracking-widest transition-all ${pricingTab === 'lab' ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/20' : 'text-white/40 hover:text-white'}`}
                  >
                    Lab Version
                  </button>
                </div>
              </div>

              <div className="max-w-xs mx-auto mb-12">
                <div className="relative group">
                  <div className="absolute -inset-1 bg-gradient-to-r from-primary/20 to-purple-500/20 rounded-xl blur opacity-25 group-hover:opacity-50 transition duration-1000 group-hover:duration-200"></div>
                  <Input 
                    placeholder="Have a promo code?" 
                    className="relative bg-black/60 border-white/10 text-center uppercase tracking-widest font-mono text-sm h-12"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  />
                </div>
              </div>

              {pricingTab === 'studio' ? (
                <div className="grid md:grid-cols-3 gap-8 items-start mb-32">
                  {/* Pay Per Album (Mid-Tier) */}
                  <div className="glass p-8 rounded-[2.5rem] border-white/5 relative overflow-hidden group hover:border-primary/20 transition-all duration-500">
                    <div className="space-y-6">
                      <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-white/40">Studio Credit</span>
                      <h3 className="text-2xl font-bold">Single Project</h3>
                      <div className="flex items-baseline gap-2">
                        <span className="text-4xl font-display font-bold text-white">₹99</span>
                        <span className="text-xl text-white/20 line-through">₹199</span>
                        <span className="text-sm font-medium text-white/20">/ album</span>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-primary" /> 1 3D Digital Album Credit</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-primary" /> 1 Free Selection Trial (100 photos)</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-primary" /> Theme-Specific Soundtracks</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-primary" /> Secure Lifetime Hosting</div>
                      </div>
                      <Button onClick={() => user ? buyAlbumCredit(promoCode) : setLocation('/login')} className="w-full h-12 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 font-bold">
                        Purchase 1 Credit
                      </Button>
                    </div>
                  </div>

                  {/* Pro Monthly */}
                  <div className="p-8 rounded-[2.5rem] bg-gradient-to-b from-primary/20 to-indigo-600/10 border border-primary/40 relative shadow-2xl overflow-hidden scale-105 z-10">
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-1 bg-primary rounded-full text-[10px] font-bold uppercase tracking-widest shadow-xl">Most Popular</div>
                    <div className="space-y-6 pt-6">
                      <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-primary">Studio Monthly</span>
                      <h3 className="text-2xl font-bold">Elite Studio</h3>
                      <div className="flex flex-col mb-4">
                        <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-display font-bold text-white">₹199</span>
                          <span className="text-sm font-medium text-white/40 line-through">₹499</span>
                          <span className="text-sm font-medium text-white/20">/mo</span>
                        </div>
                        <div className="flex flex-col gap-0.5 mt-1">
                          <span className="text-[10px] text-primary font-black uppercase tracking-widest">Only ~₹20 / project</span>
                          <span className="text-[9px] text-white/40 font-bold uppercase">Save 60% vs. Single Credit</span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-xs text-white/80"><CheckCircle2 className="w-4 h-4 text-primary" /> Up to <strong>3</strong> 3D Projects/day (Lifetime hosting)</div>
                        <div className="flex items-center gap-2 text-xs text-white/80"><CheckCircle2 className="w-4 h-4 text-primary" /> <strong>Unlimited</strong> Photo Selection (3,000/event)</div>
                        <div className="flex items-center gap-2 text-xs text-white/80"><CheckCircle2 className="w-4 h-4 text-primary" /> Custom Business Logo</div>
                        <div className="flex items-center gap-2 text-xs text-white/80"><CheckCircle2 className="w-4 h-4 text-primary" /> Direct WhatsApp Booking</div>
                      </div>
                      <Button onClick={() => handleSubscribe('monthly')} className="w-full h-14 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold shadow-lg shadow-primary/20">
                        Select Studio Monthly
                      </Button>
                    </div>
                  </div>

                  {/* Yearly */}
                  <div className="glass p-8 rounded-[2.5rem] border-white/5 relative overflow-hidden group hover:border-primary/20 transition-all duration-500">
                    <div className="space-y-6">
                      <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-white/40">Studio Yearly</span>
                      <h3 className="text-2xl font-bold">Elite Studio</h3>
                      <div className="flex flex-col mb-4">
                        <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-display font-bold text-white">₹899</span>
                          <span className="text-sm font-medium text-white/40 line-through">₹3,999</span>
                          <span className="text-sm font-medium text-white/20">/yr</span>
                        </div>
                        <div className="flex flex-col gap-0.5 mt-1">
                          <span className="text-[10px] text-primary font-black uppercase tracking-widest">Only ~₹7 / project</span>
                          <span className="text-[9px] text-white/40 font-bold uppercase">Save 85% vs. Single Credit</span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-primary" /> Up to <strong>3</strong> 3D Projects/day + Everything in Monthly</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-primary" /> <strong>Unlimited</strong> Photo Selection (3,000/event)</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-primary" /> Priority Customer Support</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-primary" /> White-Labeling Ready</div>
                      </div>
                      <Button onClick={() => handleSubscribe('yearly')} className="w-full h-12 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 font-bold">
                        Select Studio Yearly
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid md:grid-cols-3 gap-8 items-start mb-32">
                  {/* Lab Monthly */}
                  <div className="glass p-8 rounded-[2.5rem] border-white/5 relative overflow-hidden group hover:border-emerald-500/20 transition-all duration-500">
                    <div className="space-y-6">
                      <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-400">Lab Suite</span>
                      <h3 className="text-2xl font-bold">Lab Monthly</h3>
                      <div className="flex flex-col mb-4">
                        <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-display font-bold text-white">₹960</span>
                          <span className="text-sm font-medium text-white/40 line-through">₹1,200</span>
                          <span className="text-sm font-medium text-white/20">/mo</span>
                        </div>
                        <div className="flex flex-col gap-0.5 mt-1">
                          <span className="text-[10px] text-emerald-400 font-black uppercase tracking-widest">Special 20% Discount</span>
                          <span className="text-[9px] text-white/40 font-bold uppercase">Only ~₹19 / credit</span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> <strong>50 credits</strong> added/month</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> <strong>Unlimited</strong> Photo Selection (3,000/event)</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Custom branding per client album</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Secure Lifetime Hosting</div>
                      </div>
                      <Button onClick={() => handleSubscribe('lab_monthly')} className="w-full h-12 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 font-bold">
                        Select Lab Monthly
                      </Button>
                    </div>
                  </div>

                  {/* Lab Half-Yearly */}
                  <div className="p-8 rounded-[2.5rem] bg-gradient-to-b from-emerald-500/20 to-teal-600/10 border border-emerald-500/40 relative shadow-2xl overflow-hidden scale-105 z-10">
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-1 bg-emerald-500 rounded-full text-[10px] font-bold uppercase tracking-widest shadow-xl text-black font-black">Best Value</div>
                    <div className="space-y-6 pt-6">
                      <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-400">Lab Suite</span>
                      <h3 className="text-2xl font-bold">Lab Half-Yearly</h3>
                      <div className="flex flex-col mb-4">
                        <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-display font-bold text-white">₹4,800</span>
                          <span className="text-sm font-medium text-white/40 line-through">₹6,000</span>
                          <span className="text-sm font-medium text-white/20">/6mo</span>
                        </div>
                        <div className="flex flex-col gap-0.5 mt-1">
                          <span className="text-[10px] text-emerald-400 font-black uppercase tracking-widest">Special 20% Discount</span>
                          <span className="text-[9px] text-white/60 font-bold uppercase">Only ~₹16 / credit</span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-xs text-white/80"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> <strong>300 credits</strong> added instantly</div>
                        <div className="flex items-center gap-2 text-xs text-white/80"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> <strong>Unlimited</strong> Photo Selection (3,000/event)</div>
                        <div className="flex items-center gap-2 text-xs text-white/80"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Custom branding per client album</div>
                        <div className="flex items-center gap-2 text-xs text-white/80"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Secure Lifetime Hosting</div>
                      </div>
                      <Button onClick={() => handleSubscribe('lab_half_yearly')} className="w-full h-14 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold shadow-lg shadow-emerald-500/20 border-none">
                        Select Lab Half-Yearly
                      </Button>
                    </div>
                  </div>

                  {/* Lab Yearly */}
                  <div className="glass p-8 rounded-[2.5rem] border-white/5 relative overflow-hidden group hover:border-emerald-500/20 transition-all duration-500">
                    <div className="space-y-6">
                      <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-white/40">Lab Suite</span>
                      <h3 className="text-2xl font-bold">Lab Yearly</h3>
                      <div className="flex flex-col mb-4">
                        <div className="flex items-baseline gap-2">
                          <span className="text-4xl font-display font-bold text-white">₹9,600</span>
                          <span className="text-sm font-medium text-white/40 line-through">₹12,000</span>
                          <span className="text-sm font-medium text-white/20">/yr</span>
                        </div>
                        <div className="flex flex-col gap-0.5 mt-1">
                          <span className="text-[10px] text-emerald-400 font-black uppercase tracking-widest">Special 20% Discount</span>
                          <span className="text-[9px] text-white/40 font-bold uppercase">Only ~₹16 / credit</span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> <strong>600 credits</strong> added instantly</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> <strong>Unlimited</strong> Photo Selection (3,000/event)</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Custom branding per client album</div>
                        <div className="flex items-center gap-2 text-xs text-white/60"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Secure Lifetime Hosting</div>
                      </div>
                      <Button onClick={() => handleSubscribe('lab_yearly')} className="w-full h-12 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 font-bold">
                        Select Lab Yearly
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

      <Footer>
        <div className="w-full max-w-xl mx-auto px-4">
          <ContactForm />
        </div>
      </Footer>

      {/* Floating WhatsApp Button */}
      <a
        href="https://wa.me/919464377328?text=Hello%20EventFold%20Studio!%20I'm%20interested%20in%20creating%20digital%20albums."
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-8 right-8 z-[100] group"
      >
        <div className="absolute inset-0 bg-green-500 rounded-full blur-[20px] opacity-0 group-hover:opacity-40 transition-opacity duration-500" />
        <div className="relative h-16 w-16 bg-green-500 rounded-[20px] flex items-center justify-center text-white shadow-2xl shadow-green-500/20 transform transition-all duration-500 group-hover:scale-110 group-active:scale-95 group-hover:rotate-[360deg]">
          <MessageCircle className="w-8 h-8 fill-current" />
          <div className="absolute right-full mr-4 top-1/2 -translate-y-1/2 px-4 py-2 bg-white text-black text-[10px] font-black uppercase tracking-widest rounded-xl whitespace-nowrap opacity-0 group-hover:opacity-100 transition-all duration-500 translate-x-4 group-hover:translate-x-0 pointer-events-none shadow-xl border border-black/5">
            Chat with Experts
          </div>
        </div>
      </a>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useRoute } from 'wouter';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Play,
  Loader2,
  Sparkles,
  LayoutGrid,
  MessageCircle,
  Copy,
  Check,
  Lock,
  Calendar,
  BookOpen,
  MapPin,
  Instagram,
  Youtube,
  Globe,
  Pencil,
  Eye,
  Camera,
  Layers,
  Search,
  BadgeCheck,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { PublicProfileEditorDialog } from '@/components/PublicProfileEditorDialog';

interface PortfolioStudio {
  id: string;
  businessName: string;
  businessLogo: string | null;
  contactWhatsApp: string | null;
  studioSlug: string;
  studioBio: string | null;
  studioTagline: string | null;
  studioLocation: string | null;
  studioInstagram: string | null;
  studioYoutube: string | null;
  studioWebsite: string | null;
  studioCoverUrl: string | null;
  creatorType?: 'photographer' | 'studio' | 'lab';
  isDirectoryListed?: number;
  isVerifiedPartner?: boolean;
  totalViews: number;
}

interface PortfolioAlbum {
  id: string;
  title: string;
  date: string;
  category: string;
  coverUrl: string | null;
  sheetCount: number;
  isProtected: boolean;
}

function buildWhatsAppUrl(rawPhone: string, studioName: string): string {
  let digits = rawPhone.replace(/[^0-9]/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  const text = encodeURIComponent(
    `Hello ${studioName}! I viewed your 3D album profile and would like to inquire about booking.`
  );
  return `https://wa.me/${digits}?text=${text}`;
}

function normalizeSocialUrl(value: string, platform: 'instagram' | 'youtube' | 'website'): string {
  const trimmed = value.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (platform === 'instagram') {
    const handle = trimmed.replace(/^@/, '').replace(/^instagram\.com\//i, '');
    return `https://instagram.com/${handle}`;
  }
  if (platform === 'youtube') {
    if (trimmed.startsWith('@')) return `https://youtube.com/${trimmed}`;
    return `https://${trimmed}`;
  }
  return `https://${trimmed}`;
}

export default function StudioPortfolio() {
  const [, params] = useRoute('/studio/:id');
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const studioIdentifier = params?.id;

  const [studio, setStudio] = useState<PortfolioStudio | null>(null);
  const [albums, setAlbums] = useState<PortfolioAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [privateProfileName, setPrivateProfileName] = useState<string | null>(null);
  const [enablingPublic, setEnablingPublic] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [copied, setCopied] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);

  const loadPortfolio = useCallback(async (identifier: string) => {
    setLoading(true);
    setNotFound(false);
    setPrivateProfileName(null);
    try {
      const res = await fetch(`/api/studios/${encodeURIComponent(identifier)}/portfolio`);
      if (!res.ok) {
        if (res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          setPrivateProfileName(errData.businessName || 'Studio');
        } else if (res.status === 404) {
          setNotFound(true);
        }
        return;
      }
      const data = await res.json();
      setStudio(data.studio);
      setAlbums(data.albums || []);
      if (data.studio?.businessName) {
        document.title = `${data.studio.businessName} | Public Profile`;
      }
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleTurnPublicOn = async () => {
    if (!studio) return;
    setEnablingPublic(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isDirectoryListed: 1 }),
      });
      if (res.ok) {
        setStudio((prev) => (prev ? { ...prev, isDirectoryListed: 1 } : prev));
      }
    } finally {
      setEnablingPublic(false);
    }
  };

  useEffect(() => {
    if (!studioIdentifier) return;
    loadPortfolio(studioIdentifier);
  }, [studioIdentifier, loadPortfolio]);

  const categories = ['All', ...Array.from(new Set(albums.map((a) => a.category).filter(Boolean)))];
  const filteredAlbums =
    selectedCategory === 'All' ? albums : albums.filter((a) => a.category === selectedCategory);

  const isOwner = Boolean(user && studio && user.id === studio.id);
  const totalSpreads = albums.reduce((sum, a) => sum + (a.sheetCount || 0), 0);

  const handleCopyLink = () => {
    const cleanUrl = studio?.studioSlug
      ? `${window.location.origin}/studio/${studio.studioSlug}`
      : window.location.href;
    navigator.clipboard.writeText(cleanUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#030303] flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-primary opacity-40" />
      </div>
    );
  }

  if (privateProfileName) {
    return (
      <div className="min-h-screen bg-[#030303] text-white flex flex-col items-center justify-center p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-5 text-white/40">
          <Lock className="w-8 h-8" />
        </div>
        <h1 className="text-3xl font-display font-bold mb-2">This Public Profile Is Private</h1>
        <p className="text-white/45 max-w-md mb-8">
          <span className="text-white font-semibold">{privateProfileName}</span> hasn&apos;t turned on their Public Profile yet.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link href="/explore">
            <Button className="rounded-2xl px-8 h-12 bg-primary hover:bg-primary/90 font-bold">
              Browse Public Directory
            </Button>
          </Link>
          <Link href="/">
            <Button variant="outline" className="rounded-2xl px-6 h-12 border-white/10 bg-white/5 hover:bg-white/10 font-bold">
              Home
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (notFound || !studio) {
    return (
      <div className="min-h-screen bg-[#030303] text-white flex flex-col items-center justify-center p-8 text-center">
        <BookOpen className="w-14 h-14 text-white/15 mb-4" />
        <h1 className="text-3xl font-display font-bold mb-2">Studio Profile Not Found</h1>
        <p className="text-white/40 max-w-md mb-8">
          This studio profile link doesn't exist or is no longer available.
        </p>
        <Link href="/">
          <Button className="rounded-2xl px-8 h-12 bg-primary hover:bg-primary/90 font-bold">
            Explore EventFold Studio
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#030303] text-white selection:bg-primary/30 overflow-x-hidden flex flex-col">
      {/* Ambient Background */}
      <div className="fixed top-0 left-0 w-[500px] h-[500px] bg-primary/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="fixed bottom-0 right-0 w-[500px] h-[500px] bg-[#FF9933]/10 rounded-full blur-[130px] pointer-events-none" />

      {/* Top Navigation */}
      <nav className="relative z-20 max-w-5xl w-full mx-auto px-5 md:px-8 pt-6 pb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <Link
            href={isOwner ? '/dashboard' : '/'}
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-white/50 hover:text-white transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            {isOwner ? 'Back to Dashboard' : 'EventFold Studio'}
          </Link>
          <Link
            href="/explore"
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-bold text-white/45 hover:text-white transition-colors"
          >
            <Search className="w-3.5 h-3.5 text-emerald-400" />
            Explore Directory
          </Link>
        </div>
        <div className="flex items-center gap-2">
          {isOwner && (
            <Button
              onClick={() => setEditorOpen(true)}
              variant="outline"
              className="rounded-xl border-primary/40 bg-primary/15 hover:bg-primary/25 text-white text-xs font-bold h-9 px-3.5 gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5" /> Customize Profile
            </Button>
          )}
          <Button
            onClick={handleCopyLink}
            variant="outline"
            className="rounded-xl border-white/10 bg-white/5 hover:bg-white/10 text-white text-xs font-bold h-9 px-3.5 gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Link Copied' : 'Share Profile'}
          </Button>
        </div>
      </nav>

      {/* Instagram-style Profile Header Card */}
      <header className="relative z-10 max-w-5xl w-full mx-auto px-5 md:px-8 pb-8">
        {isOwner && studio.isDirectoryListed !== 1 && (
          <div className="mb-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-amber-200">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Private Preview:</strong> Your Public Profile toggle is currently <strong>OFF</strong> — only you can see this page right now.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={handleTurnPublicOn}
              disabled={enablingPublic}
              className="h-9 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs px-4 shrink-0"
            >
              {enablingPublic ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
              Turn Public Profile ON
            </Button>
          </div>
        )}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-[2.25rem] border border-white/10 overflow-hidden shadow-2xl"
        >
          {/* Cover Banner */}
          <div className="relative h-36 sm:h-48 w-full bg-gradient-to-r from-primary/25 via-[#111118] to-[#FF9933]/20 overflow-hidden">
            {studio.studioCoverUrl && (
              <img
                src={studio.studioCoverUrl}
                alt={`${studio.businessName} banner`}
                className="w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#08080c] via-black/25 to-transparent" />
          </div>

          {/* Profile Identity */}
          <div className="px-6 sm:px-10 pb-8 -mt-14 sm:-mt-16 relative z-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              {/* Avatar + Name */}
              <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 text-center sm:text-left">
                <div className="p-1 rounded-full bg-gradient-to-tr from-[#FF9933] via-primary to-indigo-500 shadow-2xl shrink-0">
                  <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#0a0a0f] border-4 border-[#0a0a0f] overflow-hidden flex items-center justify-center">
                    {studio.businessLogo ? (
                      <img
                        src={studio.businessLogo}
                        alt={studio.businessName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-4xl font-display font-bold text-white">
                        {studio.businessName.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 pb-1">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                    <h1 className="text-2xl sm:text-4xl font-display font-bold tracking-tight">
                      {studio.businessName}
                    </h1>
                    {(() => {
                      const ct = studio.creatorType === 'lab' ? 'lab' : 'studio';
                      const badge =
                        ct === 'lab'
                          ? { label: 'Photo Lab', icon: Layers, cls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' }
                          : { label: 'Photographer / Studio', icon: Camera, cls: 'bg-primary/15 border-primary/30 text-purple-300' };
                      const Icon = badge.icon;
                      return (
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider ${badge.cls}`}>
                          <Icon className="w-3 h-3" /> {badge.label}
                        </span>
                      );
                    })()}
                    {studio.isVerifiedPartner && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-sky-500/10 border border-sky-500/25 text-[10px] font-bold text-sky-300">
                        <BadgeCheck className="w-3 h-3" /> Verified
                      </span>
                    )}
                    {studio.studioLocation && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] text-white/60">
                        <MapPin className="w-3 h-3 text-[#FF9933]" /> {studio.studioLocation}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-primary/90">@{studio.studioSlug}</p>
                  {studio.studioTagline && (
                    <p className="text-sm font-medium text-white/80">{studio.studioTagline}</p>
                  )}
                </div>
              </div>

              {/* Primary Action Buttons */}
              <div className="flex flex-wrap items-center justify-center md:justify-end gap-3">
                {studio.contactWhatsApp && (
                  <a
                    href={buildWhatsAppUrl(studio.contactWhatsApp, studio.businessName)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button className="h-11 px-6 rounded-xl bg-[#25d366] hover:bg-[#20bd5a] text-white font-bold text-xs shadow-lg shadow-[#25d366]/20 gap-2">
                      <MessageCircle className="w-4 h-4 fill-current" /> WhatsApp Booking
                    </Button>
                  </a>
                )}
                {isOwner && (
                  <Button
                    onClick={() => setEditorOpen(true)}
                    variant="secondary"
                    className="h-11 px-5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white font-bold text-xs gap-2"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit Profile
                  </Button>
                )}
              </div>
            </div>

            {/* Bio + Stats + Social Links */}
            <div className="mt-6 pt-6 border-t border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-3 max-w-2xl text-center sm:text-left">
                {studio.studioBio ? (
                  <p className="text-sm text-white/70 whitespace-pre-line leading-relaxed">
                    {studio.studioBio}
                  </p>
                ) : isOwner ? (
                  <button
                    type="button"
                    onClick={() => setEditorOpen(true)}
                    className="text-xs text-white/35 hover:text-primary transition-colors underline underline-offset-4"
                  >
                    + Add a studio bio, tagline, and social links
                  </button>
                ) : null}

                {(studio.studioInstagram || studio.studioYoutube || studio.studioWebsite) && (
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                    {studio.studioInstagram && (
                      <a
                        href={normalizeSocialUrl(studio.studioInstagram, 'instagram')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-pink-500/15 border border-white/10 hover:border-pink-500/30 text-xs font-medium text-white/75 hover:text-white transition-colors"
                      >
                        <Instagram className="w-3.5 h-3.5 text-pink-400" /> Instagram
                      </a>
                    )}
                    {studio.studioYoutube && (
                      <a
                        href={normalizeSocialUrl(studio.studioYoutube, 'youtube')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-red-500/15 border border-white/10 hover:border-red-500/30 text-xs font-medium text-white/75 hover:text-white transition-colors"
                      >
                        <Youtube className="w-3.5 h-3.5 text-red-400" /> YouTube
                      </a>
                    )}
                    {studio.studioWebsite && (
                      <a
                        href={normalizeSocialUrl(studio.studioWebsite, 'website')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-primary/15 border border-white/10 hover:border-primary/30 text-xs font-medium text-white/75 hover:text-white transition-colors"
                      >
                        <Globe className="w-3.5 h-3.5 text-primary" /> Website
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Instagram-style Counters */}
              <div className="flex items-center justify-center gap-6 sm:gap-8 bg-white/[0.03] border border-white/5 rounded-2xl px-6 py-3.5 shrink-0">
                <div className="text-center">
                  <p className="text-xl font-black text-white">{albums.length}</p>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">Albums</p>
                </div>
                <div className="w-px h-7 bg-white/10" />
                <div className="text-center">
                  <p className="text-xl font-black text-white flex items-center justify-center gap-1">
                    {studio.totalViews.toLocaleString()}
                  </p>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/40 inline-flex items-center gap-1">
                    <Eye className="w-3 h-3" /> Views
                  </p>
                </div>
                <div className="w-px h-7 bg-white/10" />
                <div className="text-center">
                  <p className="text-xl font-black text-white">{totalSpreads}</p>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">Spreads</p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {categories.length > 2 && (
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 mt-7">
            {categories.map((cat) => (
              <Button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-5 h-9 text-xs font-bold transition-all ${
                  selectedCategory === cat
                    ? 'bg-primary text-white shadow-lg shadow-primary/20'
                    : 'bg-white/5 text-white/50 hover:text-white border border-white/5'
                }`}
              >
                {cat}
              </Button>
            ))}
          </div>
        )}
      </header>

      {/* Albums Showcase Grid */}
      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-5 md:px-8 pb-20">
        {filteredAlbums.length === 0 ? (
          <div className="text-center py-24 glass rounded-[2rem] border border-dashed border-white/10 px-6">
            <LayoutGrid className="w-12 h-12 text-white/15 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-white/80 mb-2">No Showcased Albums Yet</h2>
            <p className="text-sm text-white/40 max-w-md mx-auto mb-6">
              {isOwner
                ? 'Go to your Dashboard and click "Add to Public Profile" on any album you want visitors to see here.'
                : "This studio hasn't featured any public albums yet."}
            </p>
            {isOwner && (
              <Link href="/dashboard">
                <Button className="rounded-xl px-6 h-11 bg-primary hover:bg-primary/90 font-bold text-xs">
                  Choose Albums in Dashboard
                </Button>
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6">
            <AnimatePresence mode="popLayout">
              {filteredAlbums.map((album, index) => {
                const coverUrl = album.coverUrl
                  ? album.coverUrl.startsWith('/') || album.coverUrl.startsWith('http')
                    ? album.coverUrl
                    : `/${album.coverUrl}`
                  : '';

                return (
                  <motion.div
                    key={album.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ delay: index * 0.05 }}
                    className="group"
                  >
                    <Link href={`/album/${album.id}?shared=true`}>
                      <Card className="overflow-hidden border-white/10 bg-white/[0.03] hover:bg-white/[0.07] transition-all duration-500 shadow-2xl rounded-2xl sm:rounded-[1.75rem] cursor-pointer hover:border-primary/40">
                        <div className="relative aspect-[4/5] overflow-hidden">
                          {coverUrl ? (
                            <img
                              src={coverUrl}
                              alt={album.title}
                              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-white/5 text-white/20">
                              <LayoutGrid className="w-10 h-10" />
                            </div>
                          )}

                          <div className="absolute top-3 left-3 flex items-center gap-1.5">
                            <span className="px-2.5 py-0.5 bg-black/65 backdrop-blur-md border border-white/10 rounded-full text-[9px] font-bold uppercase tracking-widest text-primary">
                              {album.category || 'Showcase'}
                            </span>
                            {album.isProtected && (
                              <span className="px-2 py-0.5 bg-black/65 backdrop-blur-md border border-white/10 rounded-full text-[9px] font-bold text-amber-400 inline-flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>

                          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-transparent flex flex-col justify-end p-4 sm:p-5">
                            <h3 className="text-sm sm:text-lg font-bold text-white leading-snug mb-1 truncate">
                              {album.title}
                            </h3>
                            <div className="flex items-center gap-2 text-[10px] text-white/50 font-medium mb-3">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3" /> {album.date}
                              </span>
                              <span>·</span>
                              <span>{album.sheetCount} Spreads</span>
                            </div>
                            <Button className="w-full h-9 sm:h-10 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold text-xs shadow-lg shadow-primary/20">
                              <Play className="w-3.5 h-3.5 mr-1.5 fill-current" /> Open 3D Album
                            </Button>
                          </div>
                        </div>
                      </Card>
                    </Link>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </main>

      {/* Footer CTA */}
      <footer className="relative z-10 border-t border-white/5 py-8 px-6 text-center">
        <Link href="/">
          <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white/60 hover:text-white transition-all cursor-pointer">
            <Sparkles className="w-3.5 h-3.5 text-[#FF9933]" />
            Powered by EventFold Studio · Create Your Public Profile →
          </span>
        </Link>
      </footer>

      {isOwner && (
        <PublicProfileEditorDialog
          open={editorOpen}
          onOpenChange={setEditorOpen}
          onSaved={(newSlug) => {
            if (newSlug && newSlug !== studioIdentifier) {
              setLocation(`/studio/${newSlug}`);
            } else if (studioIdentifier) {
              loadPortfolio(studioIdentifier);
            }
          }}
        />
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, useRoute } from 'wouter';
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
} from 'lucide-react';

interface PortfolioStudio {
  id: string;
  businessName: string;
  businessLogo: string | null;
  contactWhatsApp: string | null;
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
    `Hello ${studioName}! I loved your 3D wedding album portfolio and would like to inquire about booking.`
  );
  return `https://wa.me/${digits}?text=${text}`;
}

export default function StudioPortfolio() {
  const [, params] = useRoute('/studio/:id');
  const studioId = params?.id;

  const [studio, setStudio] = useState<PortfolioStudio | null>(null);
  const [albums, setAlbums] = useState<PortfolioAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!studioId) return;
    let active = true;
    setLoading(true);
    setNotFound(false);

    fetch(`/api/studios/${encodeURIComponent(studioId)}/portfolio`)
      .then(async (res) => {
        if (!res.ok) {
          if (res.status === 404 && active) setNotFound(true);
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        setStudio(data.studio);
        setAlbums(data.albums || []);
        if (data.studio?.businessName) {
          document.title = `${data.studio.businessName} | 3D Album Portfolio`;
        }
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [studioId]);

  const categories = ['All', ...Array.from(new Set(albums.map((a) => a.category).filter(Boolean)))];
  const filteredAlbums =
    selectedCategory === 'All' ? albums : albums.filter((a) => a.category === selectedCategory);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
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

  if (notFound || !studio) {
    return (
      <div className="min-h-screen bg-[#030303] text-white flex flex-col items-center justify-center p-8 text-center">
        <BookOpen className="w-14 h-14 text-white/15 mb-4" />
        <h1 className="text-3xl font-display font-bold mb-2">Studio Not Found</h1>
        <p className="text-white/40 max-w-md mb-8">
          This studio portfolio link doesn't exist or is no longer available.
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

      {/* Header */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-6 md:px-8 pt-10 pb-12">
        <div className="flex items-center justify-between mb-10">
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-white/40 hover:text-white transition-colors">
            <Sparkles className="w-3.5 h-3.5 text-primary" /> EventFold Showcase
          </Link>
          <Button
            onClick={handleCopyLink}
            variant="outline"
            className="rounded-xl border-white/10 bg-white/5 hover:bg-white/10 text-white text-xs font-bold h-9 px-4 gap-2"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Link Copied' : 'Share Portfolio'}
          </Button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass rounded-[2.5rem] border-white/10 p-8 md:p-12 flex flex-col md:flex-row items-center justify-between gap-8 text-center md:text-left"
        >
          <div className="flex flex-col md:flex-row items-center gap-6">
            {studio.businessLogo ? (
              <div className="w-24 h-24 rounded-3xl bg-black/50 border border-white/10 p-3 flex items-center justify-center shrink-0 overflow-hidden shadow-2xl">
                <img
                  src={studio.businessLogo}
                  alt={studio.businessName}
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-primary/30 to-[#FF9933]/20 border border-white/15 flex items-center justify-center shrink-0 text-3xl font-display font-bold text-white shadow-2xl">
                {studio.businessName.charAt(0).toUpperCase()}
              </div>
            )}

            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-[10px] font-black uppercase tracking-[0.2em]">
                Official 3D Album Gallery
              </div>
              <h1 className="text-3xl md:text-5xl font-display font-bold tracking-tight">
                {studio.businessName}
              </h1>
              <p className="text-white/40 text-sm">
                {albums.length} curated 3D digital {albums.length === 1 ? 'story' : 'stories'} ready to flip
              </p>
            </div>
          </div>

          {studio.contactWhatsApp && (
            <a
              href={buildWhatsAppUrl(studio.contactWhatsApp, studio.businessName)}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0"
            >
              <Button className="h-14 px-8 rounded-2xl bg-[#25d366] hover:bg-[#20bd5a] text-white font-bold text-sm shadow-xl shadow-[#25d366]/20 gap-2.5">
                <MessageCircle className="w-5 h-5 fill-current" /> Book This Studio on WhatsApp
              </Button>
            </a>
          )}
        </motion.div>

        {categories.length > 2 && (
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 mt-8">
            {categories.map((cat) => (
              <Button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-5 h-10 text-xs font-bold transition-all ${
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

      {/* Albums Grid */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-6 md:px-8 pb-20">
        {filteredAlbums.length === 0 ? (
          <div className="text-center py-28 glass rounded-[2.5rem] border border-dashed border-white/10">
            <LayoutGrid className="w-12 h-12 text-white/15 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-white/70 mb-2">No Showcased Albums Yet</h2>
            <p className="text-sm text-white/40 max-w-md mx-auto">
              This studio hasn't added public albums to their portfolio showcase yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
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
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ delay: index * 0.06 }}
                    className="group"
                  >
                    <Link href={`/album/${album.id}?shared=true`}>
                      <Card className="overflow-hidden border-white/10 bg-white/[0.03] hover:bg-white/[0.07] transition-all duration-500 shadow-2xl rounded-[2rem] cursor-pointer hover:border-primary/40">
                        <div className="relative aspect-[4/5] overflow-hidden">
                          {coverUrl ? (
                            <img
                              src={coverUrl}
                              alt={album.title}
                              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-white/5 text-white/20">
                              <LayoutGrid className="w-12 h-12" />
                            </div>
                          )}

                          <div className="absolute top-4 left-4 flex items-center gap-2">
                            <span className="px-3 py-1 bg-black/65 backdrop-blur-md border border-white/10 rounded-full text-[10px] font-bold uppercase tracking-widest text-primary">
                              {album.category || 'Showcase'}
                            </span>
                            {album.isProtected && (
                              <span className="px-2.5 py-1 bg-black/65 backdrop-blur-md border border-white/10 rounded-full text-[10px] font-bold text-amber-400 inline-flex items-center gap-1">
                                <Lock className="w-3 h-3" /> Private
                              </span>
                            )}
                          </div>

                          <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent flex flex-col justify-end p-6">
                            <h3 className="text-xl font-bold text-white leading-snug mb-1.5">
                              {album.title}
                            </h3>
                            <div className="flex items-center gap-3 text-[11px] text-white/50 font-medium mb-4">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3" /> {album.date}
                              </span>
                              <span>·</span>
                              <span>{album.sheetCount} Spreads</span>
                            </div>
                            <Button className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold shadow-lg shadow-primary/20">
                              <Play className="w-4 h-4 mr-2 fill-current" /> Open 3D Album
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

      {/* Footer Viral CTA */}
      <footer className="relative z-10 border-t border-white/5 py-8 px-6 text-center">
        <Link href="/">
          <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white/60 hover:text-white transition-all cursor-pointer">
            <Sparkles className="w-3.5 h-3.5 text-[#FF9933]" />
            Powered by EventFold Studio · Create Your Own 3D Portfolio →
          </span>
        </Link>
      </footer>
    </div>
  );
}

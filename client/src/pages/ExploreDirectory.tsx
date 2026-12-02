import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/lib/auth';
import {
  Search,
  MapPin,
  Camera,
  Building2,
  Layers,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  Eye,
  BookOpen,
  MessageCircle,
  ExternalLink,
  X,
  BadgeCheck,
  LayoutGrid,
  Loader2,
  Instagram,
  Globe,
} from 'lucide-react';

type CreatorType = 'photographer' | 'studio' | 'lab';
type FilterType = 'all' | CreatorType;
type SortOption = 'featured' | 'views' | 'albums' | 'newest';

interface DirectoryItem {
  id: string;
  businessName: string;
  businessLogo: string | null;
  studioCoverUrl: string | null;
  studioSlug: string;
  creatorType: CreatorType;
  isVerifiedPartner: boolean;
  studioTagline: string | null;
  studioBio: string | null;
  studioLocation: string | null;
  contactWhatsApp: string | null;
  studioInstagram: string | null;
  studioYoutube: string | null;
  studioWebsite: string | null;
  albumCount: number;
  totalViews: number;
  previewCovers: string[];
  categories: string[];
}

interface DirectoryResponse {
  items: DirectoryItem[];
  total: number;
  counts: {
    all: number;
    photographer: number;
    studio: number;
    lab: number;
  };
  cities: Array<{ name: string; count: number }>;
}

const CREATOR_META: Record<
  CreatorType,
  {
    label: string;
    pluralLabel: string;
    badgeClass: string;
    bannerGradient: string;
    icon: typeof Building2;
  }
> = {
  photographer: {
    label: 'Photographer',
    pluralLabel: 'Photographers',
    badgeClass: 'bg-[#FF9933]/15 text-[#FF9933] border-[#FF9933]/30',
    bannerGradient: 'from-[#FF9933]/25 via-[#141118] to-primary/20',
    icon: Camera,
  },
  studio: {
    label: 'Studio',
    pluralLabel: 'Studios',
    badgeClass: 'bg-primary/20 text-purple-300 border-primary/35',
    bannerGradient: 'from-primary/30 via-[#101018] to-indigo-500/20',
    icon: Building2,
  },
  lab: {
    label: 'Photo Lab',
    pluralLabel: 'Photo Labs',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    bannerGradient: 'from-emerald-500/25 via-[#0d1614] to-teal-500/20',
    icon: Layers,
  },
};

function buildDirectoryWhatsAppUrl(phone: string, item: DirectoryItem): string {
  let digits = phone.replace(/[^0-9]/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  const inquiry =
    item.creatorType === 'lab'
      ? `Hello ${item.businessName}! I found your Photo Lab on EventFold Directory and would like to connect regarding album services.`
      : `Hello ${item.businessName}! I found your profile on EventFold Directory and would like to inquire about booking.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(inquiry)}`;
}

export default function ExploreDirectory() {
  const { user } = useAuth();

  const initialParams = new URLSearchParams(window.location.search);
  const initialTypeParam = initialParams.get('type')?.toLowerCase();
  const initialType: FilterType =
    initialTypeParam === 'photographer' || initialTypeParam === 'studio' || initialTypeParam === 'lab'
      ? initialTypeParam
      : 'all';
  const initialSortParam = initialParams.get('sort')?.toLowerCase();
  const initialSort: SortOption =
    initialSortParam === 'views' || initialSortParam === 'albums' || initialSortParam === 'newest'
      ? initialSortParam
      : 'featured';

  const [searchInput, setSearchInput] = useState(initialParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(initialParams.get('q') || '');
  const [typeFilter, setTypeFilter] = useState<FilterType>(initialType);
  const [cityFilter, setCityFilter] = useState(initialParams.get('city') || '');
  const [debouncedCity, setDebouncedCity] = useState(initialParams.get('city') || '');
  const [sort, setSort] = useState<SortOption>(initialSort);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<DirectoryResponse>({
    items: [],
    total: 0,
    counts: { all: 0, photographer: 0, studio: 0, lab: 0 },
    cities: [],
  });

  useEffect(() => {
    document.title = 'Explore Photographers, Studios & Photo Labs | EventFold';
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchInput.trim()), 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedCity(cityFilter.trim()), 220);
    return () => clearTimeout(timer);
  }, [cityFilter]);

  // Keep shareable URL query string synced
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (typeFilter !== 'all') params.set('type', typeFilter);
    if (debouncedCity) params.set('city', debouncedCity);
    if (sort !== 'featured') params.set('sort', sort);
    const qs = params.toString();
    const nextUrl = qs ? `/explore?${qs}` : '/explore';
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, [debouncedQuery, typeFilter, debouncedCity, sort]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (typeFilter !== 'all') params.set('type', typeFilter);
    if (debouncedCity) params.set('city', debouncedCity);
    if (sort !== 'featured') params.set('sort', sort);

    fetch(`/api/directory?${params.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json) setData(json);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          console.error('Failed to search directory', err);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [debouncedQuery, typeFilter, debouncedCity, sort]);

  const clearAllFilters = () => {
    setSearchInput('');
    setCityFilter('');
    setTypeFilter('all');
    setSort('featured');
  };

  const hasActiveFilters = Boolean(searchInput || cityFilter || typeFilter !== 'all');

  return (
    <div className="min-h-screen bg-[#030303] text-white selection:bg-primary/30 overflow-x-hidden flex flex-col">
      {/* Ambient Background */}
      <div className="fixed top-0 left-0 w-[520px] h-[520px] bg-primary/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="fixed bottom-0 right-0 w-[520px] h-[520px] bg-emerald-500/10 rounded-full blur-[130px] pointer-events-none" />

      {/* Header Navigation */}
      <nav className="relative z-20 max-w-7xl w-full mx-auto px-5 md:px-8 py-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/">
            <Button
              variant="ghost"
              className="rounded-xl text-white/50 hover:text-white glass border-none h-10 px-3.5 text-xs font-bold gap-2"
            >
              <ArrowLeft className="w-4 h-4" /> Home
            </Button>
          </Link>
          <Link href="/" className="hidden sm:flex items-center gap-2.5">
            <img
              src="/branding material/without bg version.png"
              alt="EventFold Studio"
              className="h-10 w-auto object-contain"
            />
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <Link href="/demos">
            <Button
              variant="ghost"
              className="rounded-xl text-white/60 hover:text-white text-xs font-bold h-10 px-4 hidden sm:inline-flex"
            >
              3D Demos
            </Button>
          </Link>
          <Link href={user ? '/dashboard' : '/login'}>
            <Button className="rounded-xl bg-primary hover:bg-primary/90 text-white text-xs font-bold h-10 px-5 shadow-lg shadow-primary/20">
              {user ? 'My Studio Dashboard' : 'List Your Studio Free'}
            </Button>
          </Link>
        </div>
      </nav>

      {/* Hero & Search Controls */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-5 md:px-8 pt-4 pb-10">
        <div className="text-center max-w-3xl mx-auto mb-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/10 border border-primary/25 text-primary text-[10px] font-black tracking-[0.22em] uppercase mb-5"
          >
            <Sparkles className="w-3.5 h-3.5" /> Photographers · Studios · Printing Labs
          </motion.div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-display font-bold tracking-tight mb-4">
            Find Your Ideal{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#FF9933] via-primary to-emerald-400">
              Creator or Lab
            </span>
          </h1>
          <p className="text-white/50 text-sm sm:text-base max-w-2xl mx-auto leading-relaxed">
            Search verified wedding photographers, creative photography studios, and album printing labs.
            Explore real 3D flipbook portfolios and connect directly on WhatsApp.
          </p>
        </div>

        {/* Search & Filter Dock */}
        <div className="glass rounded-[2rem] border border-white/10 p-4 sm:p-6 shadow-2xl space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Keyword Search */}
            <div className="relative md:col-span-6">
              <Search className="w-4 h-4 text-white/35 absolute left-4 top-1/2 -translate-y-1/2" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search studio name, @handle, candid wedding, pre-wedding, photo lab..."
                className="h-12 pl-11 pr-10 rounded-xl bg-black/50 border-white/10 text-sm text-white placeholder:text-white/30"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* City / Location Filter */}
            <div className="relative md:col-span-3">
              <MapPin className="w-4 h-4 text-[#FF9933]/80 absolute left-4 top-1/2 -translate-y-1/2" />
              <Input
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                placeholder="City (e.g. Chandigarh, Delhi)"
                className="h-12 pl-10 pr-9 rounded-xl bg-black/50 border-white/10 text-sm text-white placeholder:text-white/30"
              />
              {cityFilter && (
                <button
                  type="button"
                  onClick={() => setCityFilter('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1"
                  aria-label="Clear city filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sort Select */}
            <div className="md:col-span-3">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortOption)}
                aria-label="Sort directory results"
                className="w-full h-12 rounded-xl bg-black/50 border border-white/10 px-4 text-sm text-white/85 focus:outline-none focus:ring-2 focus:ring-primary/50"
              >
                <option value="featured" className="bg-[#0b0b10]">Sort: Featured Profiles</option>
                <option value="views" className="bg-[#0b0b10]">Sort: Most Viewed</option>
                <option value="albums" className="bg-[#0b0b10]">Sort: Most 3D Albums</option>
                <option value="newest" className="bg-[#0b0b10]">Sort: Newly Joined</option>
              </select>
            </div>
          </div>

          {/* Type Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: 'all' as const, label: 'All Creators', count: data.counts.all, icon: LayoutGrid },
                { key: 'photographer' as const, label: 'Photographers', count: data.counts.photographer, icon: Camera },
                { key: 'studio' as const, label: 'Studios', count: data.counts.studio, icon: Building2 },
                { key: 'lab' as const, label: 'Photo Labs', count: data.counts.lab, icon: Layers },
              ].map((tab) => {
                const TabIcon = tab.icon;
                const active = typeFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTypeFilter(tab.key)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
                      active
                        ? 'bg-primary text-white border-primary shadow-lg shadow-primary/25'
                        : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10 border-white/10'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-white/5 text-white/40'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearAllFilters}
                className="text-xs text-white/50 hover:text-white rounded-xl h-9"
              >
                Reset filters
              </Button>
            )}
          </div>

          {/* Popular City Chips */}
          {data.cities.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/5">
              <span className="text-[10px] font-black uppercase tracking-widest text-white/35 mr-1">
                Cities:
              </span>
              <button
                type="button"
                onClick={() => setCityFilter('')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors border ${
                  cityFilter === ''
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-white/[0.03] text-white/50 hover:text-white border-white/5'
                }`}
              >
                All Locations
              </button>
              {data.cities.map((c) => {
                const isSelected = cityFilter.toLowerCase() === c.name.toLowerCase();
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setCityFilter(isSelected ? '' : c.name)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors border ${
                      isSelected
                        ? 'bg-[#FF9933]/20 text-[#FF9933] border-[#FF9933]/40'
                        : 'bg-white/[0.03] text-white/55 hover:text-white border-white/5'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* Directory Grid */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-5 md:px-8 pb-20">
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-9 h-9 animate-spin text-primary/70" />
            <p className="text-xs uppercase tracking-widest text-white/35 font-bold">
              Searching creators...
            </p>
          </div>
        ) : data.items.length === 0 ? (
          <div className="glass rounded-[2.25rem] border border-dashed border-white/10 py-20 px-6 text-center max-w-2xl mx-auto">
            <Search className="w-12 h-12 text-white/15 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-white mb-2">No Matching Profiles Found</h2>
            <p className="text-sm text-white/45 mb-6">
              {hasActiveFilters
                ? 'Try clearing your city or keyword filters, or switch between Photographers, Studios, and Photo Labs.'
                : 'Creators who customize their studio name, location, or showcase albums will appear right here.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {hasActiveFilters && (
                <Button
                  type="button"
                  onClick={clearAllFilters}
                  variant="secondary"
                  className="rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs h-10 px-5"
                >
                  Show All Creators
                </Button>
              )}
              <Link href={user ? '/dashboard' : '/login'}>
                <Button className="rounded-xl bg-primary hover:bg-primary/90 text-white font-bold text-xs h-10 px-5">
                  List Your Studio or Lab
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.items.map((item, idx) => (
              <DirectoryCard key={item.id} item={item} index={idx} />
            ))}
          </div>
        )}

        {/* Bottom Acquisition / Growth Banner */}
        <section className="mt-16 glass rounded-[2.25rem] border border-primary/20 bg-gradient-to-r from-primary/10 via-[#0b0b12] to-emerald-500/10 p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 text-center md:text-left">
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-primary">
              Grow With EventFold
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold">
              Are you a Photographer, Studio, or Photo Lab?
            </h2>
            <p className="text-sm text-white/55 max-w-xl">
              Claim your custom <span className="font-mono text-white/80">/studio/your-name</span> profile,
              showcase interactive 3D albums, and let couples &amp; partner studios discover you directly.
            </p>
          </div>
          <Link href={user ? '/dashboard' : '/login'}>
            <Button className="h-12 px-7 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold text-sm gap-2 shrink-0 shadow-xl shadow-primary/20">
              {user ? 'Customize My Profile' : 'Create Free Profile'}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </section>
      </main>

      <Footer />
    </div>
  );
}

function DirectoryCard({ item, index }: { item: DirectoryItem; index: number }) {
  const meta = CREATOR_META[item.creatorType] || CREATOR_META.studio;
  const TypeIcon = meta.icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.25) }}
      className="glass rounded-[2rem] border border-white/10 hover:border-primary/40 overflow-hidden flex flex-col justify-between transition-all duration-300 group bg-[#09090d]"
    >
      <div>
        {/* Card Banner */}
        <div className={`relative h-28 bg-gradient-to-r ${meta.bannerGradient} overflow-hidden`}>
          {item.studioCoverUrl && (
            <img
              src={item.studioCoverUrl}
              alt={`${item.businessName} cover`}
              className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-700"
              loading="lazy"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090d] via-black/30 to-transparent" />

          {/* Category Pill & Verified Badge */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border backdrop-blur-md ${meta.badgeClass}`}
            >
              <TypeIcon className="w-3 h-3" />
              {meta.label}
            </span>
            {item.isVerifiedPartner && (
              <span
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/60 border border-white/15 text-[10px] font-bold text-white/85 backdrop-blur-md"
                title="Verified Creator"
              >
                <BadgeCheck className="w-3 h-3 text-sky-400" /> Verified
              </span>
            )}
          </div>
        </div>

        {/* Avatar + Header Identity */}
        <div className="px-5 -mt-8 relative z-10 flex items-end gap-3.5">
          <div className="p-0.5 rounded-full bg-gradient-to-tr from-[#FF9933] via-primary to-emerald-400 shrink-0 shadow-lg">
            <div className="w-16 h-16 rounded-full bg-[#0a0a0f] border-2 border-[#0a0a0f] overflow-hidden flex items-center justify-center">
              {item.businessLogo ? (
                <img
                  src={item.businessLogo}
                  alt={item.businessName}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              ) : (
                <span className="text-xl font-display font-bold text-white">
                  {item.businessName.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
          </div>

          <div className="min-w-0 pb-1">
            <Link href={`/studio/${item.studioSlug}`}>
              <h3 className="text-lg font-display font-bold text-white truncate hover:text-primary transition-colors cursor-pointer">
                {item.businessName}
              </h3>
            </Link>
            <div className="flex items-center gap-2 text-[11px] text-white/45 truncate">
              <span className="font-mono text-primary/85 truncate">@{item.studioSlug}</span>
            </div>
          </div>
        </div>

        {/* Location, Tagline, Bio */}
        <div className="px-5 pt-4 space-y-2.5">
          {item.studioLocation && (
            <div className="inline-flex items-center gap-1.5 text-xs text-white/65">
              <MapPin className="w-3.5 h-3.5 text-[#FF9933] shrink-0" />
              <span className="truncate">{item.studioLocation}</span>
            </div>
          )}

          {item.studioTagline && (
            <p className="text-xs font-semibold text-white/85 line-clamp-1">{item.studioTagline}</p>
          )}

          {item.studioBio && (
            <p className="text-xs text-white/50 leading-relaxed line-clamp-2">{item.studioBio}</p>
          )}

          {item.categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {item.categories.map((cat) => (
                <span
                  key={cat}
                  className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-[10px] font-medium text-white/60"
                >
                  {cat}
                </span>
              ))}
            </div>
          )}

          {/* Mini 3-Album Collage */}
          {item.previewCovers.length > 0 ? (
            <Link href={`/studio/${item.studioSlug}`}>
              <div className="grid grid-cols-3 gap-1.5 pt-2 cursor-pointer">
                {item.previewCovers.map((url, i) => (
                  <div
                    key={i}
                    className="aspect-[4/3] rounded-xl overflow-hidden bg-black/50 border border-white/10"
                  >
                    <img
                      src={url}
                      alt={`${item.businessName} work ${i + 1}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                  </div>
                ))}
              </div>
            </Link>
          ) : (
            <div className="mt-2 rounded-xl bg-white/[0.025] border border-white/5 px-3.5 py-2.5 flex items-center gap-2 text-[11px] text-white/45">
              <BookOpen className="w-3.5 h-3.5 text-white/30 shrink-0" />
              <span>
                {item.creatorType === 'lab'
                  ? '3D Album Printing & Designing Partner'
                  : 'Profile live & open for client inquiries'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Footer Metrics + Action Buttons */}
      <div className="px-5 pt-4 pb-5 mt-4 border-t border-white/5 space-y-3">
        <div className="flex items-center justify-between text-[11px] text-white/45">
          <div className="flex items-center gap-3">
            <span>
              <strong className="text-white/80">{item.albumCount}</strong>{' '}
              {item.albumCount === 1 ? 'Album' : 'Albums'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Eye className="w-3 h-3" />
              <strong className="text-white/80">{item.totalViews.toLocaleString()}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            {item.studioInstagram && (
              <span title="Instagram connected" className="inline-flex">
                <Instagram className="w-3.5 h-3.5 text-pink-400/75" />
              </span>
            )}
            {item.studioWebsite && (
              <span title="Website connected" className="inline-flex">
                <Globe className="w-3.5 h-3.5 text-primary/75" />
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link href={`/studio/${item.studioSlug}`} className="flex-1">
            <Button className="w-full h-10 rounded-xl bg-white/10 hover:bg-primary text-white font-bold text-xs gap-1.5 border border-white/10 hover:border-primary transition-colors">
              View Profile <ExternalLink className="w-3.5 h-3.5" />
            </Button>
          </Link>
          {item.contactWhatsApp && (
            <a
              href={buildDirectoryWhatsAppUrl(item.contactWhatsApp, item)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Button
                type="button"
                className="h-10 px-3.5 rounded-xl bg-[#25d366] hover:bg-[#20bd5a] text-white font-bold text-xs gap-1.5"
                title="Message on WhatsApp"
              >
                <MessageCircle className="w-3.5 h-3.5 fill-current" /> Chat
              </Button>
            </a>
          )}
        </div>
      </div>
    </motion.div>
  );
}

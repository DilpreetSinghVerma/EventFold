import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useRoute } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Heart,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageCircle,
  RotateCcw,
  Sparkles,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface PublicProject {
  id: string;
  title: string;
  clientName: string | null;
  maxSelections?: number | null;
  status: 'active' | 'finalized';
  finalizedAt?: string | null;
  previewsExpireAt?: string | null;
}

interface PublicStudio {
  businessName: string;
  businessLogo: string | null;
  contactWhatsApp: string | null;
}

interface PublicPhoto {
  id: string;
  folderName: string;
  originalFilename: string;
  filePath: string;
  isSelected: number;
  clientNote: string | null;
}

export default function ClientSelection() {
  const [, params] = useRoute('/select/:id');
  const projectId = params?.id;
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [requiresPin, setRequiresPin] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [activePin, setActivePin] = useState('');
  const [pinError, setPinError] = useState(false);

  const [project, setProject] = useState<PublicProject | null>(null);
  const [studio, setStudio] = useState<PublicStudio | null>(null);
  const [photos, setPhotos] = useState<PublicPhoto[]>([]);

  const [activeFolder, setActiveFolder] = useState('All');
  const [filterMode, setFilterMode] = useState<'all' | 'selected' | 'unselected'>('all');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [swipeAnim, setSwipeAnim] = useState<'none' | 'accept' | 'reject'>('none');
  const [swipeDragX, setSwipeDragX] = useState(0);
  const dragStateRef = useRef<{
    isDragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    pinchStartDist: number | null;
    pinchStartScale: number;
  }>({
    isDragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
    pinchStartDist: null,
    pinchStartScale: 1,
  });
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  const loadGallery = useCallback(async (id: string, pin = '') => {
    setLoading(true);
    setNotFound(false);
    setPinError(false);
    try {
      const qs = pin ? `?pin=${encodeURIComponent(pin)}` : '';
      const res = await fetch(`/api/public/selection/${encodeURIComponent(id)}${qs}`);
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) throw new Error('Failed to load');
      const data = await res.json();
      setProject(data.project);
      setStudio(data.studio);
      if (data.requiresPin) {
        setRequiresPin(true);
        setPinError(Boolean(data.invalidPin));
      } else {
        setRequiresPin(false);
        setActivePin(pin);
        setPhotos(data.photos || []);
        if (data.project?.title) {
          document.title = `${data.project.title} | Photo Selection`;
        }
      }
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (projectId) loadGallery(projectId);
  }, [projectId, loadGallery]);

  const folderNames = useMemo(
    () => ['All', ...Array.from(new Set(photos.map((p) => p.folderName).filter(Boolean)))],
    [photos]
  );

  const folderCounts = useMemo(() => {
    const map = new Map<string, { total: number; selected: number }>();
    for (const p of photos) {
      const cur = map.get(p.folderName) || { total: 0, selected: 0 };
      cur.total++;
      if (p.isSelected === 1) cur.selected++;
      map.set(p.folderName, cur);
    }
    return map;
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    return photos.filter((p) => {
      if (activeFolder !== 'All' && p.folderName !== activeFolder) return false;
      if (filterMode === 'selected' && p.isSelected !== 1) return false;
      if (filterMode === 'unselected' && p.isSelected === 1) return false;
      return true;
    });
  }, [photos, activeFolder, filterMode]);

  const selectedCount = useMemo(() => photos.filter((p) => p.isSelected === 1).length, [photos]);
  const isFinalized = project?.status === 'finalized';

  const selectionWindow = useMemo(() => {
    if (!project?.previewsExpireAt) return null;
    const totalMs = 7 * 24 * 60 * 60 * 1000;
    const diffMs = new Date(project.previewsExpireAt).getTime() - Date.now();
    if (diffMs <= 0) return { label: 'Expired', pct: 0, expired: true };
    const pct = Math.min(100, Math.max(4, Math.round((diffMs / totalMs) * 100)));
    const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    const label = days > 0 ? `${days}d ${hours}h left` : `${Math.max(1, hours)}h left`;
    return { label, pct, expired: false };
  }, [project?.previewsExpireAt]);

  const lightboxPhoto =
    lightboxIndex !== null && filteredPhotos[lightboxIndex] ? filteredPhotos[lightboxIndex] : null;

  useEffect(() => {
    if (lightboxPhoto) {
      setNoteDraft(lightboxPhoto.clientNote || '');
    }
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  }, [lightboxPhoto?.id]);

  const resetZoom = () => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const adjustZoom = (delta: number) => {
    setZoomScale((prev) => {
      const next = Math.min(3.5, Math.max(1, Number((prev + delta).toFixed(2))));
      if (next === 1) setPanOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const toggleTapZoom = () => {
    if (zoomScale > 1.05) {
      resetZoom();
    } else {
      setZoomScale(2.2);
      setPanOffset({ x: 0, y: 0 });
    }
  };

  const setPhotoSelection = useCallback(
    async (photo: PublicPhoto, nextVal: 0 | 1): Promise<boolean> => {
      if (!projectId || isFinalized) {
        if (isFinalized) {
          toast({
            title: 'Selection Already Finalized',
            description: 'Contact your studio if you need to unlock and change photos.',
          });
        }
        return false;
      }

      if (photo.isSelected === nextVal) return true;

      setPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, isSelected: nextVal } : p)));

      try {
        const res = await fetch(
          `/api/public/selection/${encodeURIComponent(projectId)}/photos/${encodeURIComponent(photo.id)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isSelected: nextVal === 1, pin: activePin || undefined }),
          }
        );
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          setPhotos((prev) =>
            prev.map((p) => (p.id === photo.id ? { ...p, isSelected: photo.isSelected } : p))
          );
          toast({
            title: err.error || 'Could not update selection',
            variant: 'destructive',
          });
          return false;
        }
        return true;
      } catch {
        setPhotos((prev) =>
          prev.map((p) => (p.id === photo.id ? { ...p, isSelected: photo.isSelected } : p))
        );
        return false;
      }
    },
    [projectId, isFinalized, activePin, toast]
  );

  const toggleSelectPhoto = useCallback(
    async (photo: PublicPhoto) => {
      const nextVal: 0 | 1 = photo.isSelected === 1 ? 0 : 1;
      await setPhotoSelection(photo, nextVal);
    },
    [setPhotoSelection]
  );

  const handleTinderDecision = useCallback(
    async (decision: 'accept' | 'reject') => {
      if (!lightboxPhoto || lightboxIndex === null || swipeAnim !== 'none') return;
      if (isFinalized) return;

      const targetVal: 0 | 1 = decision === 'accept' ? 1 : 0;
      const willLeaveFilteredList =
        (filterMode === 'unselected' && targetVal === 1 && lightboxPhoto.isSelected !== 1) ||
        (filterMode === 'selected' && targetVal === 0 && lightboxPhoto.isSelected === 1);
      const currentFilteredLen = filteredPhotos.length;

      setSwipeAnim(decision);
      setSwipeDragX(0);

      const ok = await setPhotoSelection(lightboxPhoto, targetVal);
      if (!ok) {
        setSwipeAnim('none');
        return;
      }

      setTimeout(() => {
        setSwipeAnim('none');
        setSwipeDragX(0);
        if (willLeaveFilteredList) {
          const nextLen = currentFilteredLen - 1;
          if (nextLen <= 0) {
            setLightboxIndex(null);
            toast({ title: 'All caught up in this view!' });
          } else {
            setLightboxIndex(Math.min(lightboxIndex, nextLen - 1));
          }
        } else if (lightboxIndex < currentFilteredLen - 1) {
          setLightboxIndex(lightboxIndex + 1);
        } else {
          setLightboxIndex(null);
          toast({ title: 'Finished reviewing all photos!' });
        }
      }, 260);
    },
    [lightboxPhoto, lightboxIndex, swipeAnim, isFinalized, filterMode, filteredPhotos.length, setPhotoSelection, toast]
  );

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') setLightboxIndex(null);
      if (e.key === 'ArrowRight') {
        setLightboxIndex((i) => (i !== null && i < filteredPhotos.length - 1 ? i + 1 : i));
      }
      if (e.key === 'ArrowLeft') {
        setLightboxIndex((i) => (i !== null && i > 0 ? i - 1 : i));
      }
      if (e.key === ' ' && lightboxPhoto) {
        e.preventDefault();
        toggleSelectPhoto(lightboxPhoto);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, filteredPhotos.length, lightboxPhoto, toggleSelectPhoto]);

  const handleSaveNote = async () => {
    if (!projectId || !lightboxPhoto || isFinalized) return;
    setSavingNote(true);
    try {
      const res = await fetch(
        `/api/public/selection/${encodeURIComponent(projectId)}/photos/${encodeURIComponent(lightboxPhoto.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientNote: noteDraft, pin: activePin || undefined }),
        }
      );
      if (res.ok) {
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === lightboxPhoto.id ? { ...p, clientNote: noteDraft.trim() || null } : p
          )
        );
        toast({ title: 'Note saved' });
      }
    } finally {
      setSavingNote(false);
    }
  };

  const handleFinalize = async () => {
    if (!projectId) return;
    setFinalizing(true);
    try {
      const res = await fetch(`/api/public/selection/${encodeURIComponent(projectId)}/finalize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: activePin || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error || 'Could not finalize', variant: 'destructive' });
        return;
      }
      setProject(data.project);
      setConfirmOpen(false);
      toast({
        title: 'Selection Finalized!',
        description: `Your ${data.selectedCount} selected photos are locked in for ${studio?.businessName || 'your studio'}.`,
      });
    } finally {
      setFinalizing(false);
    }
  };

  const buildStudioWhatsAppUrl = () => {
    if (!studio?.contactWhatsApp || !project) return '#';
    let digits = studio.contactWhatsApp.replace(/[^0-9]/g, '');
    if (digits.length === 10) digits = `91${digits}`;
    const msg = `Hello ${studio.businessName}! We have finalized our photo selection (${selectedCount} of ${photos.length} photos) for "${project.title}".`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#030303] flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-primary opacity-40" />
      </div>
    );
  }

  if (notFound || !project) {
    return (
      <div className="min-h-screen bg-[#030303] text-white flex flex-col items-center justify-center p-8 text-center">
        <ImageIcon className="w-12 h-12 text-white/15 mb-4" />
        <h1 className="text-2xl font-display font-bold mb-2">Selection Gallery Not Found</h1>
        <p className="text-sm text-white/45 max-w-md mb-6">
          This photo selection link may have expired or been removed by the studio.
        </p>
        <Link href="/">
          <Button className="rounded-xl bg-primary hover:bg-primary/90 font-bold text-xs h-10 px-6">
            Explore EventFold Studio
          </Button>
        </Link>
      </div>
    );
  }

  if (requiresPin) {
    return (
      <div className="min-h-screen bg-[#030303] text-white flex items-center justify-center p-6">
        <div className="glass max-w-sm w-full rounded-3xl border border-white/10 p-7 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center mx-auto text-primary">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-primary">
              {studio?.businessName || 'EventFold Studio'}
            </p>
            <h1 className="text-xl font-display font-bold">{project.title}</h1>
            <p className="text-xs text-white/45">Enter your gallery PIN to select photos</p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (projectId && pinInput.trim()) loadGallery(projectId, pinInput.trim());
            }}
            className="space-y-3"
          >
            <Input
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter PIN..."
              className="h-12 text-center font-mono text-lg tracking-widest bg-white/5 border-white/10 rounded-xl"
              autoFocus
            />
            {pinError && <p className="text-xs text-red-400">Incorrect PIN. Please try again.</p>}
            <Button type="submit" className="w-full h-11 rounded-xl bg-primary hover:bg-primary/90 font-bold">
              Open Gallery
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#030303] text-white selection:bg-primary/30 pb-28">
      {/* Sticky Studio & Progress Header */}
      <header className="sticky top-0 z-30 bg-[#050508]/90 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {studio?.businessLogo ? (
              <img
                src={studio.businessLogo}
                alt={studio.businessName}
                className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center font-bold text-primary shrink-0">
                {(studio?.businessName || 'E').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-primary truncate">
                {studio?.businessName || 'Photography Studio'}
              </p>
              <h1 className="text-base sm:text-lg font-display font-bold truncate">{project.title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/10 text-xs font-bold">
              <span className="text-emerald-400">{selectedCount}</span>
              {project.maxSelections ? (
                <span className="text-white/45"> / {project.maxSelections}</span>
              ) : (
                <span className="text-white/45"> / {photos.length}</span>
              )}{' '}
              <span className="hidden sm:inline text-white/50">Selected</span>
            </div>

            {isFinalized ? (
              studio?.contactWhatsApp ? (
                <a href={buildStudioWhatsAppUrl()} target="_blank" rel="noopener noreferrer">
                  <Button className="h-10 px-4 rounded-xl bg-[#25d366] hover:bg-[#20bd5a] text-white font-bold text-xs gap-1.5">
                    <MessageCircle className="w-4 h-4 fill-current" /> Notify Studio
                  </Button>
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4" /> Finalized
                </span>
              )
            ) : (
              <Button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setConfirmOpen(true)}
                className="h-10 px-4 sm:px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs gap-1.5 disabled:opacity-40"
              >
                <CheckCircle2 className="w-4 h-4" /> Finalize Selection
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 md:px-8 pt-6 space-y-6">
        {!isFinalized && selectionWindow && (
          <div className="glass rounded-2xl border border-white/10 px-4 py-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-white/65 font-medium">
                Please complete your photo selection within 7 days
              </span>
              <span className="font-bold text-amber-300">{selectionWindow.label}</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-primary transition-all duration-500"
                style={{ width: `${selectionWindow.pct}%` }}
              />
            </div>
          </div>
        )}

        {isFinalized && (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>
                <strong>Selection Finalized!</strong> You selected <strong>{selectedCount}</strong> photos.{' '}
                {studio?.businessName || 'Your studio'} can now sort your originals automatically.
              </span>
            </div>
            {studio?.contactWhatsApp && (
              <a href={buildStudioWhatsAppUrl()} target="_blank" rel="noopener noreferrer">
                <Button size="sm" className="h-9 rounded-xl bg-[#25d366] hover:bg-[#20bd5a] text-white font-bold text-xs gap-1.5 shrink-0">
                  <MessageCircle className="w-3.5 h-3.5 fill-current" /> Send Confirmation on WhatsApp
                </Button>
              </a>
            )}
          </div>
        )}

        {/* Folder Tabs + Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 glass rounded-2xl border border-white/10 p-3.5">
          <div className="flex flex-wrap gap-1.5">
            {folderNames.map((fn) => {
              const fc = folderCounts.get(fn);
              return (
                <button
                  key={fn}
                  type="button"
                  onClick={() => setActiveFolder(fn)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    activeFolder === fn
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white/5 text-white/60 hover:text-white border-white/10'
                  }`}
                >
                  {fn}
                  {fn !== 'All' && fc ? (
                    <span className="ml-1.5 text-[10px] opacity-75">
                      ({fc.selected}/{fc.total})
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'selected', 'unselected'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setFilterMode(m)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold capitalize border cursor-pointer ${
                  filterMode === m
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                    : 'bg-white/5 text-white/50 hover:text-white border-white/10'
                }`}
              >
                {m}
              </button>
            ))}
            {!isFinalized && filteredPhotos.length > 0 && (
              <button
                type="button"
                onClick={() => setLightboxIndex(0)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-500 to-primary text-white shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer hover:opacity-95"
              >
                <Zap className="w-3.5 h-3.5 fill-current" /> Swipe Mode
              </button>
            )}
          </div>
        </div>

        {/* Photo Grid */}
        {filteredPhotos.length === 0 ? (
          <div className="py-24 text-center text-white/40 text-sm glass rounded-3xl border border-white/10">
            No photos in this view yet.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {filteredPhotos.map((photo, idx) => {
              const selected = photo.isSelected === 1;
              return (
                <div
                  key={photo.id}
                  className={`group relative rounded-2xl overflow-hidden border bg-[#0b0b10] transition-all ${
                    selected
                      ? 'border-emerald-500 ring-2 ring-emerald-500/35'
                      : 'border-white/10 hover:border-white/25'
                  }`}
                >
                  <div
                    onClick={() => photo.filePath && setLightboxIndex(idx)}
                    className={`aspect-[4/5] overflow-hidden flex items-center justify-center bg-white/[0.03] ${photo.filePath ? 'cursor-pointer' : ''}`}
                  >
                    {photo.filePath ? (
                      <img
                        src={photo.filePath}
                        alt={photo.originalFilename}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    ) : (
                      <span className="text-[11px] text-white/35 px-3 text-center">
                        Selection window expired
                      </span>
                    )}
                  </div>

                  {/* Select / Heart Button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectPhoto(photo);
                    }}
                    className={`absolute top-2.5 right-2.5 h-9 px-3 rounded-full text-xs font-bold flex items-center gap-1.5 shadow-lg transition-all cursor-pointer ${
                      selected
                        ? 'bg-emerald-500 text-black'
                        : 'bg-black/65 hover:bg-black/85 text-white border border-white/20 backdrop-blur-md'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${selected ? 'fill-current' : ''}`} />
                    {selected ? 'Selected' : 'Select'}
                  </button>

                  <div className="px-2.5 py-2 bg-black/80 border-t border-white/5 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-white/60 truncate">
                      {photo.originalFilename}
                    </span>
                    {photo.clientNote && (
                      <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" title={photo.clientNote} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Lightbox Modal */}
      {lightboxPhoto && lightboxIndex !== null && (
        <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col">
          <div className="px-4 sm:px-6 py-4 flex items-center justify-between border-b border-white/10">
            <div className="min-w-0">
              <p className="text-xs font-mono text-white/80 truncate">{lightboxPhoto.originalFilename}</p>
              <p className="text-[11px] text-white/40">
                {lightboxPhoto.folderName} · {lightboxIndex + 1} of {filteredPhotos.length}
              </p>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="flex items-center bg-white/10 rounded-xl p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.5)}
                  disabled={zoomScale <= 1}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-white/80 hover:text-white disabled:opacity-35 cursor-pointer"
                  title="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono text-white/80 px-1.5 min-w-[40px] text-center">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.6)}
                  disabled={zoomScale >= 3.5}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-white/80 hover:text-white disabled:opacity-35 cursor-pointer"
                  title="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                {zoomScale > 1 && (
                  <button
                    type="button"
                    onClick={resetZoom}
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-amber-300 hover:text-amber-200 cursor-pointer"
                    title="Reset zoom"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <Button
                type="button"
                onClick={() => toggleSelectPhoto(lightboxPhoto)}
                className={`h-10 px-3 sm:px-4 rounded-xl font-bold text-xs gap-1.5 ${
                  lightboxPhoto.isSelected === 1
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-black'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <Heart className={`w-4 h-4 ${lightboxPhoto.isSelected === 1 ? 'fill-current' : ''}`} />
                <span className="hidden sm:inline">{lightboxPhoto.isSelected === 1 ? 'Selected' : 'Select Photo'}</span>
                <span className="sm:hidden">{lightboxPhoto.isSelected === 1 ? 'Picked' : 'Select'}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setLightboxIndex(null)}
                className="h-10 w-10 p-0 rounded-xl text-white/70 hover:text-white"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
          </div>

          <div
            className="flex-1 relative flex items-center justify-center p-2 sm:p-4 overflow-hidden touch-none select-none"
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                dragStateRef.current.pinchStartDist = Math.hypot(dx, dy);
                dragStateRef.current.pinchStartScale = zoomScale;
                dragStateRef.current.isDragging = false;
              } else if (e.touches.length === 1) {
                dragStateRef.current.isDragging = true;
                dragStateRef.current.moved = false;
                dragStateRef.current.startX = e.touches[0].clientX;
                dragStateRef.current.startY = e.touches[0].clientY;
                dragStateRef.current.originX = panOffset.x;
                dragStateRef.current.originY = panOffset.y;
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && dragStateRef.current.pinchStartDist) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                const nextScale = Math.min(
                  3.5,
                  Math.max(1, Number((dragStateRef.current.pinchStartScale * (dist / dragStateRef.current.pinchStartDist)).toFixed(2)))
                );
                setZoomScale(nextScale);
                if (nextScale === 1) setPanOffset({ x: 0, y: 0 });
              } else if (e.touches.length === 1 && dragStateRef.current.isDragging) {
                const dx = e.touches[0].clientX - dragStateRef.current.startX;
                const dy = e.touches[0].clientY - dragStateRef.current.startY;
                if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragStateRef.current.moved = true;
                if (zoomScale > 1) {
                  setPanOffset({
                    x: dragStateRef.current.originX + dx,
                    y: dragStateRef.current.originY + dy,
                  });
                } else if (!isFinalized && Math.abs(dx) > Math.abs(dy)) {
                  setSwipeDragX(dx);
                }
              }
            }}
            onTouchEnd={() => {
              dragStateRef.current.pinchStartDist = null;
              dragStateRef.current.isDragging = false;
              if (zoomScale === 1 && !isFinalized) {
                if (swipeDragX > 85) {
                  handleTinderDecision('accept');
                } else if (swipeDragX < -85) {
                  handleTinderDecision('reject');
                } else {
                  setSwipeDragX(0);
                }
              }
            }}
            onMouseDown={(e) => {
              if (zoomScale <= 1) return;
              dragStateRef.current.isDragging = true;
              dragStateRef.current.moved = false;
              dragStateRef.current.startX = e.clientX;
              dragStateRef.current.startY = e.clientY;
              dragStateRef.current.originX = panOffset.x;
              dragStateRef.current.originY = panOffset.y;
            }}
            onMouseMove={(e) => {
              if (!dragStateRef.current.isDragging || zoomScale <= 1) return;
              const dx = e.clientX - dragStateRef.current.startX;
              const dy = e.clientY - dragStateRef.current.startY;
              if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragStateRef.current.moved = true;
              setPanOffset({
                x: dragStateRef.current.originX + dx,
                y: dragStateRef.current.originY + dy,
              });
            }}
            onMouseUp={() => {
              dragStateRef.current.isDragging = false;
            }}
          >
            {lightboxIndex > 0 && zoomScale === 1 && (
              <button
                type="button"
                onClick={() => setLightboxIndex(lightboxIndex - 1)}
                className="absolute left-3 sm:left-6 w-11 h-11 rounded-full bg-black/60 hover:bg-black border border-white/15 flex items-center justify-center text-white z-10 cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <div
              className={`relative max-h-full max-w-full flex items-center justify-center rounded-2xl transition-all ${
                swipeAnim === 'accept'
                  ? 'duration-250 ease-out opacity-0 ring-4 ring-emerald-400 shadow-[0_0_95px_rgba(16,185,129,0.95)]'
                  : swipeAnim === 'reject'
                    ? 'duration-250 ease-out opacity-0 ring-4 ring-red-500 shadow-[0_0_95px_rgba(239,68,68,0.95)]'
                    : swipeDragX > 35
                      ? 'ring-2 ring-emerald-400/70 shadow-[0_0_50px_rgba(16,185,129,0.45)]'
                      : swipeDragX < -35
                        ? 'ring-2 ring-red-500/70 shadow-[0_0_50px_rgba(239,68,68,0.45)]'
                        : 'duration-150'
              }`}
              style={
                zoomScale === 1
                  ? {
                      transform:
                        swipeAnim === 'accept'
                          ? 'translate3d(160px, -18px, 0) rotate(12deg) scale(0.94)'
                          : swipeAnim === 'reject'
                            ? 'translate3d(-160px, -18px, 0) rotate(-12deg) scale(0.94)'
                            : `translate3d(${swipeDragX}px, 0, 0) rotate(${(swipeDragX / 24).toFixed(1)}deg)`,
                    }
                  : undefined
              }
            >
              <img
                src={lightboxPhoto.filePath}
                alt={lightboxPhoto.originalFilename}
                onClick={() => {
                  if (dragStateRef.current.moved) {
                    dragStateRef.current.moved = false;
                    return;
                  }
                  toggleTapZoom();
                }}
                draggable={false}
                style={
                  zoomScale > 1
                    ? {
                        transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
                      }
                    : undefined
                }
                className={`max-h-[66vh] sm:max-h-[72vh] max-w-full object-contain rounded-2xl select-none transition-transform duration-150 ${
                  zoomScale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                }`}
              />

              {/* Green / Red Electric Lightning Flash Overlay */}
              {(swipeAnim === 'accept' || swipeDragX > 55) && (
                <div className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-tr from-emerald-500/35 via-emerald-400/15 to-transparent flex items-center justify-center">
                  <div className="w-20 h-20 rounded-full bg-emerald-500/90 text-black flex items-center justify-center shadow-[0_0_50px_rgba(16,185,129,1)] animate-pulse">
                    <Zap className="w-9 h-9 fill-current" />
                  </div>
                </div>
              )}

              {(swipeAnim === 'reject' || swipeDragX < -55) && (
                <div className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-tl from-red-500/35 via-red-400/15 to-transparent flex items-center justify-center">
                  <div className="w-20 h-20 rounded-full bg-red-500/90 text-white flex items-center justify-center shadow-[0_0_50px_rgba(239,68,68,1)] animate-pulse">
                    <Zap className="w-9 h-9 fill-current" />
                  </div>
                </div>
              )}
            </div>

            {zoomScale === 1 && swipeAnim === 'none' && swipeDragX === 0 && (
              <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/65 border border-white/10 text-[10px] text-white/65 backdrop-blur-md whitespace-nowrap">
                Tap/pinch to zoom · Swipe or tap ✕ / ✓ below
              </div>
            )}

            {lightboxIndex < filteredPhotos.length - 1 && zoomScale === 1 && (
              <button
                type="button"
                onClick={() => setLightboxIndex(lightboxIndex + 1)}
                className="absolute right-3 sm:right-6 w-11 h-11 rounded-full bg-black/60 hover:bg-black border border-white/15 flex items-center justify-center text-white z-10 cursor-pointer"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          {!isFinalized && (
            <div className="px-4 sm:px-6 pb-4 pt-2 border-t border-white/10 bg-black/90 space-y-3 max-w-2xl w-full mx-auto">
              {/* Thumb-Friendly Tinder Action Buttons */}
              <div className="flex items-center justify-center gap-6">
                <button
                  type="button"
                  disabled={swipeAnim !== 'none'}
                  onClick={() => handleTinderDecision('reject')}
                  className="w-16 h-16 rounded-full bg-red-500/15 hover:bg-red-500/30 active:scale-95 border-2 border-red-500/60 text-red-400 flex items-center justify-center shadow-[0_0_28px_rgba(239,68,68,0.28)] transition-all cursor-pointer disabled:opacity-50"
                  title="Skip / Reject (Left)"
                >
                  <X className="w-7 h-7 stroke-[2.75]" />
                </button>

                <div className="text-center min-w-[72px]">
                  <p className="text-[11px] font-bold text-white/80">
                    {lightboxIndex + 1} / {filteredPhotos.length}
                  </p>
                  <p className={`text-[10px] font-bold ${lightboxPhoto.isSelected === 1 ? 'text-emerald-400' : 'text-white/40'}`}>
                    {lightboxPhoto.isSelected === 1 ? 'Selected ✓' : 'Not picked'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={swipeAnim !== 'none'}
                  onClick={() => handleTinderDecision('accept')}
                  className="w-16 h-16 rounded-full bg-emerald-500/20 hover:bg-emerald-500/35 active:scale-95 border-2 border-emerald-400/70 text-emerald-300 flex items-center justify-center shadow-[0_0_28px_rgba(16,185,129,0.35)] transition-all cursor-pointer disabled:opacity-50"
                  title="Select Photo (Right)"
                >
                  <Check className="w-7 h-7 stroke-[3]" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <Input
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Optional note (e.g. retouch, B&W, print large)..."
                  className="h-9 bg-white/5 border-white/10 rounded-xl text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={savingNote}
                  onClick={handleSaveNote}
                  className="h-9 px-4 rounded-xl bg-primary hover:bg-primary/90 font-bold text-xs shrink-0"
                >
                  {savingNote ? 'Saving...' : 'Save'}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Finalize Confirmation Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md bg-[#0a0a0d] border-white/10 text-white rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-400" /> Finalize Your Photo Selection?
            </DialogTitle>
            <DialogDescription className="text-xs text-white/55">
              You have selected <strong className="text-white">{selectedCount}</strong> out of{' '}
              <strong className="text-white">{photos.length}</strong> photos. Once finalized, your studio will be ready to sort and process your original files.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2.5 pt-4">
            <Button type="button" variant="ghost" onClick={() => setConfirmOpen(false)} className="rounded-xl text-white/50">
              Keep Reviewing
            </Button>
            <Button
              type="button"
              disabled={finalizing}
              onClick={handleFinalize}
              className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold px-6"
            >
              {finalizing ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Yes, Finalize ({selectedCount})
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

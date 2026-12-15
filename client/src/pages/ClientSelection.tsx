import { useCallback, useEffect, useMemo, useState } from 'react';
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
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Heart,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageCircle,
  Sparkles,
  X,
} from 'lucide-react';

interface PublicProject {
  id: string;
  title: string;
  clientName: string | null;
  maxSelections?: number | null;
  status: 'active' | 'finalized';
  finalizedAt?: string | null;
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

  const lightboxPhoto =
    lightboxIndex !== null && filteredPhotos[lightboxIndex] ? filteredPhotos[lightboxIndex] : null;

  useEffect(() => {
    if (lightboxPhoto) {
      setNoteDraft(lightboxPhoto.clientNote || '');
    }
  }, [lightboxPhoto?.id]);

  const toggleSelectPhoto = useCallback(
    async (photo: PublicPhoto) => {
      if (!projectId || isFinalized) {
        if (isFinalized) {
          toast({
            title: 'Selection Already Finalized',
            description: 'Contact your studio if you need to unlock and change photos.',
          });
        }
        return;
      }

      const nextVal = photo.isSelected === 1 ? 0 : 1;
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
        }
      } catch {
        setPhotos((prev) =>
          prev.map((p) => (p.id === photo.id ? { ...p, isSelected: photo.isSelected } : p))
        );
      }
    },
    [projectId, isFinalized, activePin, toast]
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-9 h-9 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (notFound || !project) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col items-center justify-center p-8 text-center">
        <ImageIcon className="w-12 h-12 text-slate-300 mb-4" />
        <h1 className="text-2xl font-bold mb-2">Selection Gallery Not Found</h1>
        <p className="text-sm text-slate-500 max-w-md mb-6">
          This photo selection link may have expired or been removed by the studio.
        </p>
        <Link href="/">
          <Button className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs h-10 px-6">
            Explore EventFold Studio
          </Button>
        </Link>
      </div>
    );
  }

  if (requiresPin) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-slate-100 text-slate-900 flex items-center justify-center p-6">
        <div className="bg-white max-w-sm w-full rounded-2xl shadow-xl border border-slate-200 p-7 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center mx-auto text-indigo-600">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-600">
              {studio?.businessName || 'EventFold Studio'}
            </p>
            <h1 className="text-xl font-bold text-slate-900">{project.title}</h1>
            <p className="text-xs text-slate-500">Enter your gallery PIN to select photos</p>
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
              className="h-12 text-center font-mono text-lg tracking-widest bg-white border-slate-300 text-slate-900 rounded-lg"
              autoFocus
            />
            {pinError && <p className="text-xs text-red-600 font-medium">Incorrect PIN. Please try again.</p>}
            <Button type="submit" className="w-full h-11 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold">
              Open Gallery
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24">
      {/* Sticky Crisp White Studio Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {studio?.businessLogo ? (
              <img
                src={studio.businessLogo}
                alt={studio.businessName}
                className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold shrink-0">
                {(studio?.businessName || 'E').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 truncate">
                {studio?.businessName || 'Photography Studio'}
              </p>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">{project.title}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-3.5 py-2 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700">
              <span className="text-emerald-600">{selectedCount}</span>
              {project.maxSelections ? (
                <span className="text-slate-500"> / {project.maxSelections}</span>
              ) : (
                <span className="text-slate-500"> / {photos.length}</span>
              )}{' '}
              <span className="hidden sm:inline text-slate-500">Selected</span>
            </div>

            {isFinalized ? (
              studio?.contactWhatsApp ? (
                <a href={buildStudioWhatsAppUrl()} target="_blank" rel="noopener noreferrer">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-[#25d366] hover:bg-[#20bd5a] text-white font-semibold text-xs cursor-pointer shadow-xs"
                  >
                    <MessageCircle className="w-4 h-4 fill-current" /> Notify Studio
                  </button>
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4" /> Finalized
                </span>
              )
            ) : (
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 h-10 px-4 sm:px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold text-xs cursor-pointer shadow-xs"
              >
                <CheckCircle2 className="w-4 h-4" /> Finalize Selection
              </button>
            )}
          </div>
        </div>

        {/* Folder Tabs Sub-bar (matching ID Card Collector Class Tabs) */}
        {photos.length > 0 && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              {folderNames.map((fn) => {
                const fc = folderCounts.get(fn);
                const active = activeFolder === fn;
                return (
                  <button
                    key={fn}
                    type="button"
                    onClick={() => setActiveFolder(fn)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition cursor-pointer ${
                      active
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>{fn}</span>
                    {fn !== 'All' && fc ? (
                      <span
                        className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                          active ? 'bg-indigo-200/70 text-indigo-900' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {fc.selected}/{fc.total}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(['all', 'selected', 'unselected'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFilterMode(m)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border transition cursor-pointer ${
                    filterMode === m
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-white text-slate-600 hover:bg-slate-50 border-slate-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {isFinalized && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>
                <strong>Selection Finalized!</strong> You selected <strong>{selectedCount}</strong> photos.{' '}
                {studio?.businessName || 'Your studio'} can now sort your original photos automatically.
              </span>
            </div>
            {studio?.contactWhatsApp && (
              <a href={buildStudioWhatsAppUrl()} target="_blank" rel="noopener noreferrer">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#25d366] hover:bg-[#20bd5a] text-white font-semibold text-xs shrink-0 cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5 fill-current" /> Send Confirmation on WhatsApp
                </button>
              </a>
            )}
          </div>
        )}

        {/* Photo Grid */}
        {filteredPhotos.length === 0 ? (
          <div className="py-24 text-center text-slate-400 text-sm bg-white rounded-2xl border border-slate-200 shadow-xs">
            No photos in this view yet.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {filteredPhotos.map((photo, idx) => {
              const selected = photo.isSelected === 1;
              return (
                <div
                  key={photo.id}
                  className={`group relative rounded-xl overflow-hidden border bg-white transition-all ${
                    selected
                      ? 'border-emerald-500 ring-2 ring-emerald-500/30 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 shadow-xs'
                  }`}
                >
                  <div
                    onClick={() => photo.filePath && setLightboxIndex(idx)}
                    className={`aspect-[4/5] overflow-hidden flex items-center justify-center bg-slate-100 ${photo.filePath ? 'cursor-pointer' : ''}`}
                  >
                    {photo.filePath ? (
                      <img
                        src={photo.filePath}
                        alt={photo.originalFilename}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400 px-3 text-center">
                        Preview archived by studio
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
                    className={`absolute top-2.5 right-2.5 h-8 px-3 rounded-full text-xs font-bold flex items-center gap-1.5 shadow-md transition-all cursor-pointer ${
                      selected
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/90 hover:bg-white text-slate-800 border border-slate-200 backdrop-blur-xs'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${selected ? 'fill-current' : ''}`} />
                    {selected ? 'Selected' : 'Select'}
                  </button>

                  <div className="px-2.5 py-2 bg-white border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-slate-600 truncate">
                      {photo.originalFilename}
                    </span>
                    {photo.clientNote && (
                      <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" title={photo.clientNote} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Fullscreen Lightbox (dark backdrop for accurate photo viewing) */}
      {lightboxPhoto && lightboxIndex !== null && (
        <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col text-white">
          <div className="px-4 sm:px-6 py-4 flex items-center justify-between border-b border-white/10">
            <div className="min-w-0">
              <p className="text-xs font-mono text-white/85 truncate">{lightboxPhoto.originalFilename}</p>
              <p className="text-[11px] text-white/50">
                {lightboxPhoto.folderName} · {lightboxIndex + 1} of {filteredPhotos.length}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={() => toggleSelectPhoto(lightboxPhoto)}
                className={`h-10 px-4 rounded-lg font-bold text-xs gap-1.5 ${
                  lightboxPhoto.isSelected === 1
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-white text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Heart className={`w-4 h-4 ${lightboxPhoto.isSelected === 1 ? 'fill-current' : ''}`} />
                {lightboxPhoto.isSelected === 1 ? 'Selected' : 'Select Photo'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setLightboxIndex(null)}
                className="h-10 w-10 p-0 rounded-lg text-white/75 hover:text-white"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
          </div>

          <div className="flex-1 relative flex items-center justify-center p-4 overflow-hidden">
            {lightboxIndex > 0 && (
              <button
                type="button"
                onClick={() => setLightboxIndex(lightboxIndex - 1)}
                className="absolute left-3 sm:left-6 w-11 h-11 rounded-full bg-black/60 hover:bg-black border border-white/15 flex items-center justify-center text-white z-10 cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <img
              src={lightboxPhoto.filePath}
              alt={lightboxPhoto.originalFilename}
              className="max-h-full max-w-full object-contain rounded-lg select-none"
            />

            {lightboxIndex < filteredPhotos.length - 1 && (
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
            <div className="px-4 sm:px-6 py-3 border-t border-white/10 bg-black/70 flex flex-col sm:flex-row items-center gap-2 max-w-2xl w-full mx-auto">
              <Input
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Optional note for studio (e.g. retouch, black & white, print large)..."
                className="h-10 bg-white/10 border-white/20 text-white placeholder:text-white/50 rounded-lg text-xs"
              />
              <Button
                type="button"
                size="sm"
                disabled={savingNote}
                onClick={handleSaveNote}
                className="h-10 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shrink-0 w-full sm:w-auto"
              >
                {savingNote ? 'Saving...' : 'Save Note'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Finalize Confirmation Dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md bg-white border-slate-200 text-slate-900 rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-600" /> Finalize Your Photo Selection?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              You have selected <strong className="text-slate-900">{selectedCount}</strong> out of{' '}
              <strong className="text-slate-900">{photos.length}</strong> photos. Once finalized, your studio will be ready to sort and process your original files.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2.5 pt-4">
            <Button type="button" variant="ghost" onClick={() => setConfirmOpen(false)} className="rounded-lg text-slate-500 hover:text-slate-900">
              Keep Reviewing
            </Button>
            <Button
              type="button"
              disabled={finalizing}
              onClick={handleFinalize}
              className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6"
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

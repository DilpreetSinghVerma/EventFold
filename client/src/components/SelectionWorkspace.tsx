import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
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
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  FolderPlus,
  Heart,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';

interface SelectionProjectSummary {
  id: string;
  title: string;
  clientName: string | null;
  clientWhatsApp: string | null;
  pinCode: string | null;
  maxSelections: number | null;
  status: 'active' | 'finalized';
  finalizedAt: string | null;
  createdAt: string;
  totalPhotos: number;
  selectedCount: number;
  folderCount: number;
  previewUrl: string | null;
}

interface SelectionPhotoItem {
  id: string;
  projectId: string;
  folderName: string;
  originalFilename: string;
  filePath: string;
  isSelected: number;
  clientNote: string | null;
  orderIndex: number;
}

const FOLDER_PRESETS = ['Haldi', 'Mehendi', 'Sangeet', 'Wedding', 'Reception', 'Pre-Wedding', 'All Photos'];

async function compressPhotoForSelection(file: File): Promise<{ blob: Blob; originalBytes: number; compressedBytes: number }> {
  const originalBytes = file.size;
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const MAX_DIM = 1200;
      let { width, height } = img;
      if (width > height) {
        if (width > MAX_DIM) {
          height = Math.round((height * MAX_DIM) / width);
          width = MAX_DIM;
        }
      } else if (height > MAX_DIM) {
        width = Math.round((width * MAX_DIM) / height);
        height = MAX_DIM;
      }

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(width, 1);
      canvas.height = Math.max(height, 1);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ blob: file, originalBytes, compressedBytes: file.size });
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve({ blob, originalBytes, compressedBytes: blob.size });
          } else {
            resolve({ blob: file, originalBytes, compressedBytes: file.size });
          }
        },
        'image/jpeg',
        0.72
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: file, originalBytes, compressedBytes: file.size });
    };
    img.src = objectUrl;
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SelectionWorkspace({
  openCreateSignal = 0,
}: {
  openCreateSignal?: number;
}) {
  const { toast } = useToast();

  const [projects, setProjects] = useState<SelectionProjectSummary[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<SelectionProjectSummary | null>(null);
  const [photos, setPhotos] = useState<SelectionPhotoItem[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newForm, setNewForm] = useState({
    title: '',
    clientName: '',
    clientWhatsApp: '',
    maxSelections: '',
    pinCode: '',
  });

  const [folderName, setFolderName] = useState('Haldi');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number; savedBytes: number; origBytes: number } | null>(null);

  const [activeFolderTab, setActiveFolderTab] = useState('All');
  const [filterMode, setFilterMode] = useState<'all' | 'selected' | 'unselected'>('all');
  const [copiedLink, setCopiedLink] = useState(false);
  const [scriptModalOpen, setScriptModalOpen] = useState(false);
  const [includeRaw, setIncludeRaw] = useState(true);
  const [clearingPreviews, setClearingPreviews] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (openCreateSignal > 0) {
      setCreateOpen(true);
    }
  }, [openCreateSignal]);

  const loadProjects = useCallback(async (selectId?: string) => {
    setLoadingProjects(true);
    try {
      const res = await fetch('/api/selection/projects');
      if (!res.ok) return;
      const list: SelectionProjectSummary[] = await res.json();
      setProjects(list);
      if (selectId) {
        setActiveProjectId(selectId);
      } else if (list.length > 0 && !activeProjectId) {
        setActiveProjectId(list[0].id);
      }
    } finally {
      setLoadingProjects(false);
    }
  }, [activeProjectId]);

  const loadProjectDetail = useCallback(async (projectId: string) => {
    setLoadingPhotos(true);
    try {
      const res = await fetch(`/api/selection/projects/${projectId}`);
      if (!res.ok) return;
      const data = await res.json();
      setActiveProject(data.project);
      setPhotos(data.photos || []);
      setActiveFolderTab('All');
    } finally {
      setLoadingPhotos(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, []);

  useEffect(() => {
    if (activeProjectId) {
      loadProjectDetail(activeProjectId);
    } else {
      setActiveProject(null);
      setPhotos([]);
    }
  }, [activeProjectId, loadProjectDetail]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.title.trim()) return;
    setCreating(true);
    try {
      const res = await fetch('/api/selection/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newForm.title.trim(),
          clientName: newForm.clientName.trim() || null,
          clientWhatsApp: newForm.clientWhatsApp.trim() || null,
          maxSelections: newForm.maxSelections ? parseInt(newForm.maxSelections, 10) : null,
          pinCode: newForm.pinCode.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: data.error || 'Could not create project',
          description: data.message,
          variant: 'destructive',
        });
        return;
      }
      setCreateOpen(false);
      setNewForm({ title: '', clientName: '', clientWhatsApp: '', maxSelections: '', pinCode: '' });
      toast({ title: 'Selection project created!' });
      await loadProjects(data.id);
    } finally {
      setCreating(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | null, fromFolderUpload = false) => {
    if (!fileList || fileList.length === 0 || !activeProjectId) return;

    const imageFiles = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(f.name)
    );

    if (imageFiles.length === 0) {
      toast({ title: 'No supported image files found', variant: 'destructive' });
      return;
    }

    setUploading(true);
    let done = 0;
    let totalOrigBytes = 0;
    let totalCompressedBytes = 0;
    const total = imageFiles.length;
    setUploadProgress({ done: 0, total, savedBytes: 0, origBytes: 0 });

    try {
      const BATCH_SIZE = 50;
      for (let start = 0; start < imageFiles.length; start += BATCH_SIZE) {
        const batch = imageFiles.slice(start, start + BATCH_SIZE);

        const compressedBatch = await Promise.all(
          batch.map(async (file, idx) => {
            const { blob, originalBytes, compressedBytes } = await compressPhotoForSelection(file);
            totalOrigBytes += originalBytes;
            totalCompressedBytes += compressedBytes;

            let detectedFolder = folderName.trim() || 'All Photos';
            if (fromFolderUpload && (file as any).webkitRelativePath) {
              const parts = String((file as any).webkitRelativePath).split('/').filter(Boolean);
              if (parts.length >= 2) {
                detectedFolder = parts.length >= 3 ? parts[parts.length - 2] : parts[0];
              }
            }

            return {
              blob,
              originalFilename: file.name,
              folderName: detectedFolder,
              orderIndex: photos.length + start + idx,
            };
          })
        );

        const presignRes = await fetch('/api/s3-presigned-urls/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: compressedBatch.map(() => ({
              folder: `selection/${activeProjectId}`,
              contentType: 'image/jpeg',
            })),
          }),
        });
        if (!presignRes.ok) throw new Error('Failed to get upload URLs');
        const { urls } = await presignRes.json();

        await Promise.all(
          compressedBatch.map(async (item, i) => {
            const { uploadUrl } = urls[i];
            const putRes = await fetch(uploadUrl, {
              method: 'PUT',
              body: item.blob,
              headers: { 'Content-Type': 'image/jpeg' },
            });
            if (!putRes.ok) throw new Error(`Upload failed for ${item.originalFilename}`);
            done++;
            setUploadProgress({
              done,
              total,
              origBytes: totalOrigBytes,
              savedBytes: Math.max(0, totalOrigBytes - totalCompressedBytes),
            });
          })
        );

        const saveRes = await fetch(`/api/selection/projects/${activeProjectId}/photos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            photos: compressedBatch.map((item, i) => ({
              folderName: item.folderName,
              originalFilename: item.originalFilename,
              filePath: urls[i].finalUrl,
              orderIndex: item.orderIndex,
            })),
          }),
        });
        if (!saveRes.ok) {
          const err = await saveRes.json().catch(() => ({}));
          throw new Error(err.message || err.error || 'Failed to save uploaded photos');
        }
      }

      const savedPct = totalOrigBytes > 0 ? Math.round(((totalOrigBytes - totalCompressedBytes) / totalOrigBytes) * 100) : 0;
      toast({
        title: `Uploaded ${imageFiles.length} compressed photos`,
        description: `Space saved: ${savedPct}% (${formatBytes(totalOrigBytes)} → ${formatBytes(totalCompressedBytes)})`,
      });
      await Promise.all([loadProjectDetail(activeProjectId), loadProjects(activeProjectId)]);
    } catch (err: any) {
      toast({
        title: 'Upload interrupted',
        description: err?.message || 'Could not finish uploading all photos.',
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
    }
  };

  const handleToggleLockStatus = async () => {
    if (!activeProject) return;
    const nextStatus = activeProject.status === 'finalized' ? 'active' : 'finalized';
    const res = await fetch(`/api/selection/projects/${activeProject.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      toast({
        title: nextStatus === 'active' ? 'Gallery Re-opened for Client' : 'Gallery Marked Finalized',
      });
      await Promise.all([loadProjectDetail(activeProject.id), loadProjects(activeProject.id)]);
    }
  };

  const handleDeleteProject = async (id: string) => {
    if (!window.confirm('Delete this selection project and all its compressed previews?')) return;
    const res = await fetch(`/api/selection/projects/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast({ title: 'Selection project deleted' });
      const remaining = projects.filter((p) => p.id !== id);
      setProjects(remaining);
      setActiveProjectId(remaining[0]?.id || null);
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    if (!activeProjectId) return;
    const res = await fetch(`/api/selection/projects/${activeProjectId}/photos/${photoId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      loadProjects(activeProjectId);
    }
  };

  const folderNames = useMemo(
    () => ['All', ...Array.from(new Set(photos.map((p) => p.folderName).filter(Boolean)))],
    [photos]
  );

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of photos) {
      map.set(p.folderName, (map.get(p.folderName) || 0) + 1);
    }
    return map;
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    return photos.filter((p) => {
      if (activeFolderTab !== 'All' && p.folderName !== activeFolderTab) return false;
      if (filterMode === 'selected' && p.isSelected !== 1) return false;
      if (filterMode === 'unselected' && p.isSelected === 1) return false;
      return true;
    });
  }, [photos, activeFolderTab, filterMode]);

  const selectedCount = useMemo(() => photos.filter((p) => p.isSelected === 1).length, [photos]);
  const clientShareUrl = activeProject ? `${window.location.origin}/select/${activeProject.id}` : '';
  const hasCloudPreviews = photos.some((p) => Boolean(p.filePath));

  const openWhatsAppClientShare = () => {
    if (!activeProject) return;
    const pinPart = activeProject.pinCode ? `\nPIN: ${activeProject.pinCode}` : '';
    const limitPart = activeProject.maxSelections ? `\nPlease select up to ${activeProject.maxSelections} photos.` : '';
    const msg = `Hello${activeProject.clientName ? ` ${activeProject.clientName}` : ''}! Your photo selection gallery for "${activeProject.title}" is ready.${limitPart}${pinPart}\n\nOpen here to select your favorite photos:\n${clientShareUrl}`;
    let phone = (activeProject.clientWhatsApp || '').replace(/[^0-9]/g, '');
    if (phone.length === 10) phone = `91${phone}`;
    const url = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const downloadSorterScript = (format: 'bat' | 'sh' | 'txt') => {
    if (!activeProject) return;
    const url = `/api/selection/projects/${activeProject.id}/script?format=${format}&includeRaw=${includeRaw ? '1' : '0'}`;
    window.location.href = url;
  };

  const handleClearCloudPreviews = async () => {
    if (!activeProject) return;
    if (
      !window.confirm(
        'Delete compressed cloud previews from R2 to free storage?\n\nYour finalized selection list and .bat/.command sorter script will keep working!'
      )
    ) {
      return;
    }
    setClearingPreviews(true);
    try {
      const res = await fetch(`/api/selection/projects/${activeProject.id}/clear-previews`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to clear previews');
      setPhotos((prev) => prev.map((p) => ({ ...p, filePath: '' })));
      toast({
        title: 'Cloud Space Freed!',
        description: `Removed ${data.deletedFromR2 || 0} preview images from cloud. Sorter scripts remain ready.`,
      });
    } catch (err: any) {
      toast({
        title: 'Could not clear previews',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setClearingPreviews(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold mb-1.5">Photo Selection Studio</h1>
          <p className="text-white/45 text-sm">
            Upload compressed event folders, let couples pick favorites online, and sort originals in 1 click.
          </p>
        </div>
        <Button
          onClick={() => setCreateOpen(true)}
          className="h-11 px-6 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold text-xs gap-2 shadow-lg shadow-primary/20 shrink-0"
        >
          <Plus className="w-4 h-4" /> New Selection Event
        </Button>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left Sidebar: Projects List */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-black uppercase tracking-widest text-white/40">
              Your Selection Events ({projects.length})
            </h2>
          </div>

          {loadingProjects ? (
            <div className="glass rounded-2xl p-10 flex justify-center border border-white/10">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : projects.length === 0 ? (
            <Card className="glass border-dashed border-white/10 p-6 text-center rounded-2xl space-y-3">
              <FolderOpen className="w-10 h-10 text-white/20 mx-auto" />
              <p className="text-sm font-bold text-white/80">No Photo Selection Events Yet</p>
              <p className="text-xs text-white/45 leading-relaxed">
                Create an event, drop event folders (compressed ~95% automatically), send the link to your couple, and sort your original files with one `.bat` click.
              </p>
              <Button onClick={() => setCreateOpen(true)} className="rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold h-10 px-5">
                Create First Event
              </Button>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {projects.map((p) => {
                const isActive = p.id === activeProjectId;
                return (
                  <div
                    key={p.id}
                    onClick={() => setActiveProjectId(p.id)}
                    className={`glass rounded-2xl p-4 border cursor-pointer transition-all ${
                      isActive
                        ? 'border-primary bg-primary/10 shadow-lg shadow-primary/10'
                        : 'border-white/10 hover:border-white/25 bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm text-white truncate">{p.title}</h3>
                        {p.clientName && (
                          <p className="text-[11px] text-white/50 truncate">{p.clientName}</p>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 ${
                          p.status === 'finalized'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                        }`}
                      >
                        {p.status === 'finalized' ? 'Finalized ✓' : 'In Progress'}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between text-[11px] text-white/55">
                      <span>
                        <strong className="text-white">{p.selectedCount}</strong> / {p.totalPhotos} selected
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteProject(p.id);
                        }}
                        className="text-white/30 hover:text-red-400 p-1 rounded"
                        title="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Main Panel: Selected Project Workspace */}
        <section className="lg:col-span-8 space-y-6">
          {!activeProject ? (
            <div className="glass rounded-3xl border border-white/10 p-12 text-center">
              <ImagePlus className="w-12 h-12 text-white/15 mx-auto mb-3" />
              <p className="text-white/50 text-sm">Select or create an event project to upload photos.</p>
            </div>
          ) : (
            <>
              {/* Project Action Header */}
              <div className="glass rounded-3xl border border-white/10 p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-2xl font-display font-bold">{activeProject.title}</h2>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          activeProject.status === 'finalized'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                        }`}
                      >
                        {activeProject.status === 'finalized' ? 'Finalized by Client' : 'Client Selecting'}
                      </span>
                      {activeProject.pinCode && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-mono text-white/60">
                          <Lock className="w-2.5 h-2.5" /> PIN: {activeProject.pinCode}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-white/50 mt-1">
                      <strong className="text-white">{selectedCount}</strong> of{' '}
                      <strong className="text-white">{photos.length}</strong> photos selected
                      {activeProject.maxSelections ? ` (Target limit: ${activeProject.maxSelections})` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(clientShareUrl);
                        setCopiedLink(true);
                        toast({ title: 'Client selection link copied!' });
                        setTimeout(() => setCopiedLink(false), 2000);
                      }}
                      className="h-9 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold gap-1.5"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedLink ? 'Copied' : 'Copy Client Link'}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      onClick={openWhatsAppClientShare}
                      className="h-9 rounded-xl bg-[#25d366] hover:bg-[#20bd5a] text-white text-xs font-bold gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5 fill-current" /> Send on WhatsApp
                    </Button>

                    <Link href={`/select/${activeProject.id}`}>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open Link
                      </Button>
                    </Link>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleToggleLockStatus}
                      className="h-9 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold gap-1.5"
                    >
                      {activeProject.status === 'finalized' ? (
                        <>
                          <Unlock className="w-3.5 h-3.5 text-amber-400" /> Re-open
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Mark Finalized
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                {/* Download Sorter Script & R2 Cleanup Bar */}
                <div className="rounded-2xl bg-gradient-to-r from-emerald-500/15 via-emerald-500/5 to-primary/10 border border-emerald-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-black uppercase tracking-widest text-emerald-300 flex items-center gap-1.5">
                      <FileCode2 className="w-4 h-4" /> Sort Original High-Res / RAW Photos Locally
                    </p>
                    <p className="text-xs text-white/65">
                      Download the tiny sorter script, paste it inside your original photos folder, and double-click — it moves originals into <strong>Selected/</strong> and <strong>Unselected/</strong> folders instantly.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasCloudPreviews && activeProject.status === 'finalized' && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={clearingPreviews}
                        onClick={handleClearCloudPreviews}
                        className="h-11 px-4 rounded-xl border-white/15 bg-white/5 hover:bg-red-500/15 hover:border-red-500/35 text-white text-xs font-bold gap-1.5"
                      >
                        {clearingPreviews ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5 text-amber-400" />}
                        Free Cloud Space
                      </Button>
                    )}
                    <Button
                      type="button"
                      disabled={selectedCount === 0}
                      onClick={() => setScriptModalOpen(true)}
                      className="h-11 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs gap-2 shrink-0 disabled:opacity-40"
                    >
                      <Download className="w-4 h-4" /> Download Sorter Script ({selectedCount})
                    </Button>
                  </div>
                </div>
              </div>

              {/* Upload Photos by Event Folder */}
              <div className="glass rounded-3xl border border-white/10 p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <FolderPlus className="w-4 h-4 text-primary" /> Upload Compressed Event Photos
                  </h3>
                  <p className="text-xs text-white/45">
                    Photos are auto-compressed in your browser (~95% smaller) while keeping exact filenames for sorting.
                  </p>
                </div>

                {/* Folder Presets + Custom Folder Name */}
                <div className="space-y-2.5">
                  <Label className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                    Event / Folder Name
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {FOLDER_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setFolderName(preset)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                          folderName === preset
                            ? 'bg-primary text-white border-primary'
                            : 'bg-white/5 text-white/55 hover:text-white border-white/10'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <Input
                    value={folderName}
                    onChange={(e) => setFolderName(e.target.value)}
                    placeholder="Or type custom folder name (e.g. Ring Ceremony)"
                    className="h-10 bg-white/5 border-white/10 rounded-xl text-sm max-w-sm"
                  />
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleFilesSelected(e.target.files, false)}
                  />
                  <input
                    ref={folderInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    {...({ webkitdirectory: '', directory: '' } as any)}
                    className="hidden"
                    onChange={(e) => handleFilesSelected(e.target.files, true)}
                  />

                  <Button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-11 px-5 rounded-xl bg-primary hover:bg-primary/90 font-bold text-xs gap-2"
                  >
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Select Photos into &ldquo;{folderName || 'All Photos'}&rdquo;
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={uploading}
                    onClick={() => folderInputRef.current?.click()}
                    className="h-11 px-5 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-white font-bold text-xs gap-2"
                  >
                    <FolderOpen className="w-4 h-4 text-[#FF9933]" />
                    Upload Whole Folder
                  </Button>
                </div>

                {uploadProgress && (
                  <div className="rounded-xl bg-black/50 border border-primary/30 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-primary">
                        Compressing &amp; Uploading {uploadProgress.done} / {uploadProgress.total}...
                      </span>
                      <span className="text-emerald-400 font-mono">
                        Saved {formatBytes(uploadProgress.savedBytes)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-300"
                        style={{ width: `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Photos Grid */}
              <div className="glass rounded-3xl border border-white/10 p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {folderNames.map((fn) => {
                      const count = fn === 'All' ? photos.length : folderCounts.get(fn) || 0;
                      return (
                        <button
                          key={fn}
                          type="button"
                          onClick={() => setActiveFolderTab(fn)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                            activeFolderTab === fn
                              ? 'bg-white/15 text-white border-white/30'
                              : 'bg-white/[0.03] text-white/50 hover:text-white border-white/5'
                          }`}
                        >
                          {fn} ({count})
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['all', 'selected', 'unselected'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setFilterMode(m)}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold capitalize border ${
                          filterMode === m
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                            : 'bg-white/5 text-white/45 hover:text-white border-white/10'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {loadingPhotos ? (
                  <div className="py-16 flex justify-center">
                    <Loader2 className="w-7 h-7 animate-spin text-primary" />
                  </div>
                ) : filteredPhotos.length === 0 ? (
                  <div className="py-16 text-center text-white/40 text-sm">
                    {photos.length === 0
                      ? 'Upload event photos above so your client can start selecting.'
                      : 'No photos match this filter.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {filteredPhotos.map((photo) => (
                      <div
                        key={photo.id}
                        className={`group relative rounded-xl overflow-hidden border bg-black/50 ${
                          photo.isSelected === 1 ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'border-white/10'
                        }`}
                      >
                        <div className="aspect-square overflow-hidden flex items-center justify-center bg-white/[0.03]">
                          {photo.filePath ? (
                            <img
                              src={photo.filePath}
                              alt={photo.originalFilename}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <span className="text-[10px] text-white/35 px-2 text-center">
                              Cloud preview cleared
                            </span>
                          )}
                        </div>

                        {photo.isSelected === 1 && (
                          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-500 text-black text-[10px] font-black flex items-center gap-1 shadow">
                            <Heart className="w-2.5 h-2.5 fill-current" /> Selected
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeletePhoto(photo.id)}
                          className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/75 hover:bg-red-500 text-white/75 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                          title="Remove photo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        <div className="p-2 bg-black/80 border-t border-white/5 space-y-0.5">
                          <p className="text-[11px] font-mono text-white/85 truncate" title={photo.originalFilename}>
                            {photo.originalFilename}
                          </p>
                          <p className="text-[10px] text-white/40 truncate">{photo.folderName}</p>
                          {photo.clientNote && (
                            <p className="text-[10px] text-amber-300 truncate" title={photo.clientNote}>
                              Note: {photo.clientNote}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Create Selection Event Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md bg-[#0a0a0d] border-white/10 text-white rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">New Photo Selection Event</DialogTitle>
            <DialogDescription className="text-xs text-white/45">
              Create a proofing project to share with your couple instead of sending pendrives.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateProject} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-white/50">Event / Project Title *</Label>
              <Input
                value={newForm.title}
                onChange={(e) => setNewForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Rahul & Priya — Wedding"
                className="bg-white/5 border-white/10 rounded-xl h-11"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-white/50">Client Name</Label>
                <Input
                  value={newForm.clientName}
                  onChange={(e) => setNewForm((p) => ({ ...p, clientName: e.target.value }))}
                  placeholder="Optional"
                  className="bg-white/5 border-white/10 rounded-xl h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-white/50">Client WhatsApp</Label>
                <Input
                  value={newForm.clientWhatsApp}
                  onChange={(e) => setNewForm((p) => ({ ...p, clientWhatsApp: e.target.value }))}
                  placeholder="+91..."
                  className="bg-white/5 border-white/10 rounded-xl h-10"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-white/50">Selection Limit</Label>
                <Input
                  type="number"
                  min={1}
                  value={newForm.maxSelections}
                  onChange={(e) => setNewForm((p) => ({ ...p, maxSelections: e.target.value }))}
                  placeholder="e.g. 200 (optional)"
                  className="bg-white/5 border-white/10 rounded-xl h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-white/50">Client PIN</Label>
                <Input
                  value={newForm.pinCode}
                  onChange={(e) => setNewForm((p) => ({ ...p, pinCode: e.target.value }))}
                  placeholder="e.g. 1234 (optional)"
                  className="bg-white/5 border-white/10 rounded-xl h-10"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)} className="rounded-xl text-white/50">
                Cancel
              </Button>
              <Button type="submit" disabled={creating} className="rounded-xl bg-primary hover:bg-primary/90 font-bold px-6">
                {creating ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Create Project
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Download Sorter Script Guide Dialog */}
      <Dialog open={scriptModalOpen} onOpenChange={setScriptModalOpen}>
        <DialogContent className="sm:max-w-lg bg-[#0a0a0d] border-white/10 text-white rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <FileCode2 className="w-5 h-5 text-emerald-400" /> Download Original Photo Sorter
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              Sort your full-resolution original &amp; RAW photos locally without downloading gigabytes from the cloud.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 pt-2">
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2 text-xs text-white/75 leading-relaxed">
              <p className="font-bold text-white uppercase tracking-wider text-[11px]">How to use (3 quick steps):</p>
              <ol className="list-decimal list-inside space-y-1.5">
                <li>Download the sorter script below (Windows <code className="text-emerald-300">.bat</code> or Mac <code className="text-emerald-300">.command</code>).</li>
                <li>Copy &amp; paste the file inside your <strong>Original Photos folder</strong> (or parent event folder).</li>
                <li>Double-click it — it creates <strong>Selected/</strong> and <strong>Unselected/</strong> folders and moves your original files automatically!</li>
              </ol>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRaw}
                onChange={(e) => setIncludeRaw(e.target.checked)}
                className="h-4 w-4 accent-emerald-500 rounded"
              />
              <span>Also move matching RAW files (.CR2, .CR3, .NEF, .ARW, .DNG, .RAF)</span>
            </label>

            <div className="grid sm:grid-cols-2 gap-3">
              <Button
                type="button"
                onClick={() => downloadSorterScript('bat')}
                className="h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs gap-2"
              >
                <Download className="w-4 h-4" /> Windows Sorter (.bat)
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => downloadSorterScript('sh')}
                className="h-12 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-white font-bold text-xs gap-2"
              >
                <Download className="w-4 h-4" /> Mac Script (.command)
              </Button>
            </div>

            <Button
              type="button"
              variant="ghost"
              onClick={() => downloadSorterScript('txt')}
              className="w-full h-9 rounded-xl text-xs text-white/55 hover:text-white"
            >
              Or download plain filenames list (.txt)
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

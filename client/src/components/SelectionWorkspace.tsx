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
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Crown,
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
  Pencil,
  Plus,
  Share2,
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
  previewsExpireAt?: string | null;
  previewsClearedAt?: string | null;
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
  const MAX_DIM = 1000;
  const QUALITY = 0.68;

  // Fast off-main-thread decode via createImageBitmap when supported
  if (typeof createImageBitmap === 'function') {
    try {
      const probe = await createImageBitmap(file);
      let width = probe.width;
      let height = probe.height;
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
      if (ctx) {
        ctx.drawImage(probe, 0, 0, canvas.width, canvas.height);
        probe.close();
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', QUALITY));
        if (blob) {
          return { blob, originalBytes, compressedBytes: blob.size };
        }
      } else {
        probe.close();
      }
    } catch {
      // Fall back to Image() below
    }
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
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
        QUALITY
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

function getSevenDayWindow(iso?: string | null): { label: string; pct: number; expired: boolean } | null {
  if (!iso) return null;
  const totalMs = 7 * 24 * 60 * 60 * 1000;
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return { label: 'Expired', pct: 0, expired: true };
  const pct = Math.min(100, Math.max(4, Math.round((diffMs / totalMs) * 100)));
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const label = days > 0 ? `${days}d ${hours}h left` : `${Math.max(1, hours)}h left`;
  return { label, pct, expired: false };
}

export function SelectionWorkspace({
  openCreateSignal = 0,
  onOpenUpgrade,
  maxPhotosPerProject = 100,
  isSubscribedUser = false,
}: {
  openCreateSignal?: number;
  onOpenUpgrade?: () => void;
  maxPhotosPerProject?: number;
  isSubscribedUser?: boolean;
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
  const [editOpen, setEditOpen] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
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
  const [workspaceStep, setWorkspaceStep] = useState<'upload' | 'share' | 'sort'>('upload');
  const [copiedLink, setCopiedLink] = useState(false);
  const [includeRaw, setIncludeRaw] = useState(true);
  const [upgradePrompt, setUpgradePrompt] = useState<{
    title: string;
    description: string;
  } | null>(null);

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

  const loadProjectDetail = useCallback(async (projectId: string, preserveStep = false) => {
    setLoadingPhotos(true);
    try {
      const res = await fetch(`/api/selection/projects/${projectId}`);
      if (!res.ok) return;
      const data = await res.json();
      setActiveProject(data.project);
      setPhotos(data.photos || []);
      setActiveFolderTab('All');
      if (!preserveStep) {
        const fetchedPhotos: SelectionPhotoItem[] = data.photos || [];
        if (data.project?.status === 'finalized') {
          setWorkspaceStep('sort');
        } else if (fetchedPhotos.length > 0) {
          setWorkspaceStep('share');
        } else {
          setWorkspaceStep('upload');
        }
      }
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
        if (res.status === 403) {
          setCreateOpen(false);
          setUpgradePrompt({
            title: 'Unlock Unlimited Selection Events',
            description:
              data.message ||
              'Free accounts include 1 trial event (up to 100 photos). Upgrade to any Monthly or Yearly plan for unlimited events.',
          });
          return;
        }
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

    if (photos.length + imageFiles.length > maxPhotosPerProject) {
      setUpgradePrompt({
        title: isSubscribedUser
          ? `Max ${maxPhotosPerProject.toLocaleString()} Photos Per Event`
          : 'Upload Up to 3,000 Photos Per Event',
        description: isSubscribedUser
          ? `This event has ${photos.length} photos and you selected ${imageFiles.length} more, which exceeds the ${maxPhotosPerProject.toLocaleString()} photo limit.`
          : `Free trial allows up to 100 photos per event (currently ${photos.length}/100, you selected ${imageFiles.length}). Upgrade to any Monthly or Yearly subscription for up to 3,000 photos per event!`,
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
      return;
    }

    setUploading(true);
    let done = 0;
    let totalOrigBytes = 0;
    let totalCompressedBytes = 0;
    const total = imageFiles.length;
    setUploadProgress({ done: 0, total, savedBytes: 0, origBytes: 0 });

    try {
      // 1. Fetch all presigned R2 URLs upfront in parallel chunks of 120
      const PRESIGN_CHUNK = 120;
      const presignChunks: Promise<{ uploadUrl: string; finalUrl: string }[]>[] = [];
      for (let start = 0; start < imageFiles.length; start += PRESIGN_CHUNK) {
        const count = Math.min(PRESIGN_CHUNK, imageFiles.length - start);
        presignChunks.push(
          fetch('/api/s3-presigned-urls/bulk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              files: Array.from({ length: count }, () => ({
                folder: `selection/${activeProjectId}`,
                contentType: 'image/jpeg',
              })),
            }),
          }).then(async (r) => {
            if (!r.ok) throw new Error('Failed to get upload URLs');
            const d = await r.json();
            return d.urls;
          })
        );
      }
      const allUrls = (await Promise.all(presignChunks)).flat();

      // 2. Streaming 8-worker pool: each worker compresses 1 photo and immediately uploads it to R2
      const uploadedRecords: {
        folderName: string;
        originalFilename: string;
        filePath: string;
        orderIndex: number;
      }[] = new Array(imageFiles.length);

      let cursor = 0;
      const CONCURRENCY = Math.min(8, imageFiles.length);
      const baseOrder = photos.length;

      const worker = async () => {
        while (true) {
          const idx = cursor++;
          if (idx >= imageFiles.length) return;
          const file = imageFiles[idx];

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

          const { uploadUrl, finalUrl } = allUrls[idx];
          const putRes = await fetch(uploadUrl, {
            method: 'PUT',
            body: blob,
            headers: { 'Content-Type': 'image/jpeg' },
          });
          if (!putRes.ok) throw new Error(`Upload failed for ${file.name}`);

          uploadedRecords[idx] = {
            folderName: detectedFolder,
            originalFilename: file.name,
            filePath: finalUrl,
            orderIndex: baseOrder + idx,
          };

          done++;
          setUploadProgress({
            done,
            total,
            origBytes: totalOrigBytes,
            savedBytes: Math.max(0, totalOrigBytes - totalCompressedBytes),
          });
        }
      };

      await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

      // 3. Save metadata to DB in chunks of 150
      const SAVE_CHUNK = 150;
      for (let start = 0; start < uploadedRecords.length; start += SAVE_CHUNK) {
        const chunk = uploadedRecords.slice(start, start + SAVE_CHUNK);
        const saveRes = await fetch(`/api/selection/projects/${activeProjectId}/photos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photos: chunk }),
        });
        if (!saveRes.ok) {
          const err = await saveRes.json().catch(() => ({}));
          if (saveRes.status === 403) {
            setUpgradePrompt({
              title: 'Upload Up to 3,000 Photos Per Event',
              description:
                err.message ||
                'Free trial allows up to 100 photos. Upgrade to any Monthly or Yearly subscription to upload up to 3,000 photos per event.',
            });
            return;
          }
          throw new Error(err.message || err.error || 'Failed to save uploaded photos');
        }
      }

      const savedPct = totalOrigBytes > 0 ? Math.round(((totalOrigBytes - totalCompressedBytes) / totalOrigBytes) * 100) : 0;
      toast({
        title: `Uploaded ${imageFiles.length} compressed photos`,
        description: `Space saved: ${savedPct}% (${formatBytes(totalOrigBytes)} → ${formatBytes(totalCompressedBytes)})`,
      });
      await Promise.all([loadProjectDetail(activeProjectId, true), loadProjects(activeProjectId)]);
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

  const openEditDialog = () => {
    if (!activeProject) return;
    setEditForm({
      title: activeProject.title || '',
      clientName: activeProject.clientName || '',
      clientWhatsApp: activeProject.clientWhatsApp || '',
      maxSelections: activeProject.maxSelections ? String(activeProject.maxSelections) : '',
      pinCode: activeProject.pinCode || '',
    });
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !editForm.title.trim()) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/selection/projects/${activeProject.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editForm.title.trim(),
          clientName: editForm.clientName.trim() || null,
          clientWhatsApp: editForm.clientWhatsApp.trim() || null,
          maxSelections: editForm.maxSelections ? parseInt(editForm.maxSelections, 10) : null,
          pinCode: editForm.pinCode.trim() || null,
        }),
      });
      if (!res.ok) {
        toast({ title: 'Could not update event settings', variant: 'destructive' });
        return;
      }
      setEditOpen(false);
      toast({ title: 'Event settings & limit updated!' });
      await Promise.all([loadProjectDetail(activeProject.id, true), loadProjects(activeProject.id)]);
    } finally {
      setSavingEdit(false);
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
  const selectedFolderCount = useMemo(
    () => new Set(photos.filter((p) => p.isSelected === 1).map((p) => p.folderName || 'All Photos')).size,
    [photos]
  );
  const isMultiFolderZip = selectedFolderCount > 1;
  const clientShareUrl = activeProject ? `${window.location.origin}/select/${activeProject.id}` : '';
  const windowCountdown = useMemo(
    () => getSevenDayWindow(activeProject?.previewsExpireAt),
    [activeProject?.previewsExpireAt]
  );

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

  return (
    <div className="space-y-6 pb-20 pt-4">
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Clean Event Switcher */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-black uppercase tracking-widest text-white/45">
              Events ({projects.length})
            </h2>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreateOpen(true)}
              className="h-8 px-3 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/30 text-purple-200 font-bold text-xs gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> New Event
            </Button>
          </div>

          {loadingProjects ? (
            <div className="glass rounded-2xl p-10 flex justify-center border border-white/10">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : projects.length === 0 ? (
            <Card className="glass border-dashed border-white/10 p-6 text-center rounded-2xl space-y-3">
              <FolderOpen className="w-10 h-10 text-white/20 mx-auto" />
              <p className="text-sm font-bold text-white/85">No Selection Events Yet</p>
              <p className="text-xs text-white/45 leading-relaxed">
                Create an event, upload compressed folders, and let couples pick favorites online.
              </p>
              <Button onClick={() => setCreateOpen(true)} className="rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold h-10 px-5">
                Create First Event
              </Button>
            </Card>
          ) : (
            <div className="space-y-2">
              {projects.map((p) => {
                const isActive = p.id === activeProjectId;
                return (
                  <div
                    key={p.id}
                    onClick={() => setActiveProjectId(p.id)}
                    className={`glass rounded-2xl p-3.5 border cursor-pointer transition-all ${
                      isActive
                        ? 'border-primary bg-primary/10 shadow-lg shadow-primary/10'
                        : 'border-white/10 hover:border-white/25 bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm text-white truncate">{p.title}</h3>
                        {p.clientName && (
                          <p className="text-[11px] text-white/45 truncate">{p.clientName}</p>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 ${
                          p.status === 'finalized'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
                        }`}
                      >
                        {p.status === 'finalized' ? 'Done ✓' : 'Active'}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-white/55">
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
                        title="Delete event"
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

        {/* Right Main Panel: Clean 3-Step Guided Workspace */}
        <section className="lg:col-span-8 space-y-5">
          {!activeProject ? (
            <div className="glass rounded-3xl border border-white/10 p-12 text-center space-y-3">
              <ImagePlus className="w-12 h-12 text-white/15 mx-auto" />
              <h3 className="text-lg font-bold">Start a Photo Selection Event</h3>
              <p className="text-white/45 text-xs max-w-md mx-auto">
                1. Upload event photos (auto-compressed ~95%) → 2. Share link with your client → 3. Download 1-click original photo sorter.
              </p>
              <Button onClick={() => setCreateOpen(true)} className="rounded-xl bg-primary hover:bg-primary/90 text-xs font-bold h-10 px-5 mt-2">
                <Plus className="w-4 h-4 mr-1.5" /> New Selection Event
              </Button>
            </div>
          ) : (
            <>
              {/* Compact Event Summary + 3-Step Switcher */}
              <div className="glass rounded-3xl border border-white/10 p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl sm:text-2xl font-display font-bold">{activeProject.title}</h2>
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
                      <strong className="text-white">{photos.length}</strong> selected
                      {' · '}
                      <button
                        type="button"
                        onClick={openEditDialog}
                        className="text-primary hover:underline font-semibold cursor-pointer"
                      >
                        {activeProject.maxSelections ? `Limit: ${activeProject.maxSelections} (Edit)` : 'No limit (Set limit)'}
                      </button>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={openEditDialog}
                      className="h-9 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit Limit
                    </Button>
                    <Link href={`/select/${activeProject.id}`}>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Preview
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

                {/* Simple 3-Step Tabs */}
                <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-black/40 border border-white/10">
                  <button
                    type="button"
                    onClick={() => setWorkspaceStep('upload')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      workspaceStep === 'upload'
                        ? 'bg-primary text-white shadow-lg shadow-primary/25'
                        : 'text-white/55 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">1. Upload ({photos.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWorkspaceStep('share')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      workspaceStep === 'share'
                        ? 'bg-primary text-white shadow-lg shadow-primary/25'
                        : 'text-white/55 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Share2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">2. Share Link</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWorkspaceStep('sort')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      workspaceStep === 'sort'
                        ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/25'
                        : 'text-white/55 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">3. Sort ({selectedCount})</span>
                  </button>
                </div>

                {/* Step 1: Upload Photos */}
                {workspaceStep === 'upload' && (
                  <div className="rounded-2xl bg-white/[0.02] border border-white/10 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <FolderPlus className="w-4 h-4 text-primary" /> Add Event Photos
                        </h3>
                        <p className="text-xs text-white/45">
                          Auto-compressed in browser (~95% smaller) while keeping exact filenames.
                        </p>
                      </div>
                      {photos.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setWorkspaceStep('share')}
                          className="text-xs text-primary hover:text-primary hover:bg-primary/10 font-bold gap-1 self-start sm:self-auto"
                        >
                          Next: Share with Client <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-[10px] font-bold uppercase tracking-widest text-white/40">
                        Select Event / Folder to Upload Into (Add as many as you want)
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
                        className="h-9 bg-white/5 border-white/10 rounded-xl text-xs max-w-xs"
                      />
                    </div>

                    {folderCounts.size > 0 && (
                      <div className="rounded-xl bg-black/35 border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-white/50 font-semibold">Added Folders:</span>
                        {Array.from(folderCounts.entries()).map(([fn, cnt]) => (
                          <button
                            key={fn}
                            type="button"
                            onClick={() => setFolderName(fn)}
                            className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold hover:bg-emerald-500/25 cursor-pointer"
                          >
                            {fn} ({cnt})
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2.5 pt-1">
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
                )}

                {/* Step 2: Share with Client */}
                {workspaceStep === 'share' && (
                  <div className="rounded-2xl bg-white/[0.02] border border-white/10 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <Share2 className="w-4 h-4 text-primary" /> Send Gallery Link to Couple
                        </h3>
                        <p className="text-xs text-white/45">
                          Client taps hearts on their favorite photos and submits when done.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setWorkspaceStep('sort')}
                        className="text-xs text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10 font-bold gap-1 self-start sm:self-auto"
                      >
                        Next: Sort Originals <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="flex-1 h-11 px-3.5 rounded-xl bg-black/40 border border-white/10 flex items-center text-xs font-mono text-white/70 truncate">
                        {clientShareUrl}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          navigator.clipboard.writeText(clientShareUrl);
                          setCopiedLink(true);
                          toast({ title: 'Client selection link copied!' });
                          setTimeout(() => setCopiedLink(false), 2000);
                        }}
                        className="h-11 px-4 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold gap-1.5 shrink-0"
                      >
                        {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                        {copiedLink ? 'Copied' : 'Copy Link'}
                      </Button>
                      <Button
                        type="button"
                        onClick={openWhatsAppClientShare}
                        className="h-11 px-5 rounded-xl bg-[#25d366] hover:bg-[#20bd5a] text-white text-xs font-bold gap-1.5 shrink-0"
                      >
                        <MessageCircle className="w-4 h-4 fill-current" /> Send on WhatsApp
                      </Button>
                    </div>

                    {activeProject.status === 'active' && windowCountdown && (
                      <div className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-white/60 font-medium">7-Day Client Selection Window</span>
                          <span className="font-bold text-amber-300">{windowCountdown.label}</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-primary transition-all duration-500"
                            style={{ width: `${windowCountdown.pct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Step 3: Download 1-Click Sorter & 7-Day Script Window */}
                {workspaceStep === 'sort' && (
                  <div className="rounded-2xl bg-gradient-to-br from-emerald-500/10 via-transparent to-primary/10 border border-emerald-500/25 p-4 sm:p-5 space-y-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                        <FileCode2 className="w-4 h-4" /> Sort Original High-Res / RAW Photos Locally
                      </h3>
                      <p className="text-xs text-white/60 leading-relaxed">
                        1. Download the script → 2. Paste it inside your original photos folder → 3. Double-click to copy your picks into a <strong>Selected/</strong> folder without touching originals.
                      </p>
                    </div>

                    {/* 7-Day Line Countdown */}
                    <div className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-2">
                      {activeProject.status === 'finalized' && windowCountdown ? (
                        <>
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-white/65 font-medium">7-Day Sorter Script Window</span>
                            <span className="font-bold text-emerald-300">{windowCountdown.label}</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                              style={{ width: `${windowCountdown.pct}%` }}
                            />
                          </div>
                        </>
                      ) : (
                        <p className="text-[11px] text-white/55">
                          7-day script download countdown starts once client finalizes selection.
                        </p>
                      )}
                    </div>

                    <label className="flex items-center gap-2 text-xs text-white/75 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeRaw}
                        onChange={(e) => setIncludeRaw(e.target.checked)}
                        className="h-4 w-4 accent-emerald-500 rounded"
                      />
                      <span>Also copy matching RAW files (.CR2, .CR3, .NEF, .ARW, .DNG, .RAF)</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <Button
                        type="button"
                        disabled={selectedCount === 0}
                        onClick={() => downloadSorterScript('bat')}
                        className="h-11 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs gap-2 disabled:opacity-40"
                      >
                        <Download className="w-4 h-4" />{' '}
                        {isMultiFolderZip ? `Windows Sorter ZIP (${selectedFolderCount} folders)` : 'Windows Sorter (.bat)'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={selectedCount === 0}
                        onClick={() => downloadSorterScript('sh')}
                        className="h-11 px-5 rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-white font-bold text-xs gap-2 disabled:opacity-40"
                      >
                        <Download className="w-4 h-4" />{' '}
                        {isMultiFolderZip ? `Mac Sorter ZIP (${selectedFolderCount} folders)` : 'Mac Script (.command)'}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={selectedCount === 0}
                        onClick={() => downloadSorterScript('txt')}
                        className="h-11 px-3 rounded-xl text-xs text-white/55 hover:text-white disabled:opacity-40"
                      >
                        {isMultiFolderZip ? 'Lists ZIP (.zip)' : 'List (.txt)'}
                      </Button>
                    </div>
                    {isMultiFolderZip && (
                      <p className="text-[11px] text-emerald-300/85">
                        Includes {selectedFolderCount} separate script files named after each folder inside one ZIP.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Clean Photos Grid (only shown when photos exist) */}
              {photos.length > 0 && (
                <div className="glass rounded-3xl border border-white/10 p-5 space-y-4">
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
                    <div className="py-12 flex justify-center">
                      <Loader2 className="w-7 h-7 animate-spin text-primary" />
                    </div>
                  ) : filteredPhotos.length === 0 ? (
                    <div className="py-12 text-center text-white/40 text-sm">
                      No photos match this filter.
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
                                Gallery archived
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
              )}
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

      {/* Edit Event & Selection Limit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md bg-[#0a0a0d] border-white/10 text-white rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Edit Event &amp; Selection Limit</DialogTitle>
            <DialogDescription className="text-xs text-white/45">
              Increase or remove the client&apos;s selection limit anytime — changes take effect immediately.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-white/50">Selection Limit (Leave blank for Unlimited)</Label>
              <Input
                type="number"
                min={1}
                value={editForm.maxSelections}
                onChange={(e) => setEditForm((p) => ({ ...p, maxSelections: e.target.value }))}
                placeholder="e.g. 200 (or blank for unlimited)"
                className="bg-white/5 border-white/10 rounded-xl h-11"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-white/50">Event / Project Title *</Label>
              <Input
                value={editForm.title}
                onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                className="bg-white/5 border-white/10 rounded-xl h-10"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-white/50">Client Name</Label>
                <Input
                  value={editForm.clientName}
                  onChange={(e) => setEditForm((p) => ({ ...p, clientName: e.target.value }))}
                  placeholder="Optional"
                  className="bg-white/5 border-white/10 rounded-xl h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-white/50">Client WhatsApp</Label>
                <Input
                  value={editForm.clientWhatsApp}
                  onChange={(e) => setEditForm((p) => ({ ...p, clientWhatsApp: e.target.value }))}
                  placeholder="+91..."
                  className="bg-white/5 border-white/10 rounded-xl h-10"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-white/50">Client PIN</Label>
              <Input
                value={editForm.pinCode}
                onChange={(e) => setEditForm((p) => ({ ...p, pinCode: e.target.value }))}
                placeholder="Optional PIN"
                className="bg-white/5 border-white/10 rounded-xl h-10"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setEditOpen(false)} className="rounded-xl text-white/50">
                Cancel
              </Button>
              <Button type="submit" disabled={savingEdit} className="rounded-xl bg-primary hover:bg-primary/90 font-bold px-6">
                {savingEdit ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Save Changes
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Friendly Upgrade Prompt Dialog */}
      <Dialog open={Boolean(upgradePrompt)} onOpenChange={(open) => { if (!open) setUpgradePrompt(null); }}>
        <DialogContent className="sm:max-w-md bg-[#0a0a0d] border border-amber-500/25 text-white rounded-3xl p-6 shadow-[0_20px_60px_rgba(245,158,11,0.12)]">
          <div className="flex flex-col items-center text-center space-y-4 pt-2">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400/25 to-primary/25 border border-amber-400/30 flex items-center justify-center">
              <Crown className="w-7 h-7 text-amber-400" />
            </div>

            <div className="space-y-1.5">
              <DialogTitle className="text-xl font-display font-bold">
                {upgradePrompt?.title || 'Upgrade Your Studio Plan'}
              </DialogTitle>
              <DialogDescription className="text-xs text-white/60 leading-relaxed">
                {upgradePrompt?.description}
              </DialogDescription>
            </div>

            <div className="w-full rounded-2xl bg-white/[0.03] border border-white/10 p-4 text-left space-y-2 text-xs text-white/80">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span><strong>Unlimited</strong> Photo Selection Events</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Up to <strong>3,000 photos</strong> per event</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Up to <strong>3 3D Digital Albums/day</strong> included</span>
              </div>
            </div>

            <div className="w-full flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setUpgradePrompt(null)}
                className="sm:flex-1 h-11 rounded-xl text-white/55 hover:text-white"
              >
                Maybe Later
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setUpgradePrompt(null);
                  onOpenUpgrade?.();
                }}
                className="sm:flex-[1.5] h-11 rounded-xl bg-gradient-to-r from-amber-500 to-primary hover:opacity-95 text-white font-bold text-xs gap-2 shadow-lg shadow-primary/20"
              >
                <Crown className="w-4 h-4" /> Upgrade Subscription
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

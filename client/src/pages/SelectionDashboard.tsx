import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  ArrowLeft,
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
  Layers,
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

export default function SelectionDashboard() {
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
    document.title = 'Photo Selection Studio | EventFold';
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
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Sticky Crisp White Header (matching ID Card Collector workspace vibe) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/dashboard">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-medium rounded-lg transition cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">3D Album Maker</span>
              </button>
            </Link>
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight truncate">
                Photo Selection Studio
              </h1>
              <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                EventFold Suite · Online Proofing &amp; `.bat` Original File Sorter
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium rounded-lg shadow-xs transition cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              New Selection Event
            </button>
          </div>
        </div>

        {/* Event Folder Tabs Bar (when active project has folders) */}
        {activeProject && photos.length > 0 && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 border-t border-slate-100 flex items-center gap-2 overflow-x-auto py-2">
            {folderNames.map((fn) => {
              const count = fn === 'All' ? photos.length : folderCounts.get(fn) || 0;
              const isActive = fn === activeFolderTab;
              return (
                <button
                  key={fn}
                  type="button"
                  onClick={() => setActiveFolderTab(fn)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap border transition cursor-pointer ${
                    isActive
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>{fn}</span>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-full ${
                      isActive ? 'bg-indigo-200/70 text-indigo-900' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 grid lg:grid-cols-12 gap-6">
        {/* Left Sidebar: Selection Projects List */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Selection Projects ({projects.length})
            </h2>
          </div>

          {loadingProjects ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 flex justify-center shadow-xs">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
            </div>
          ) : projects.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center space-y-3 shadow-xs">
              <FolderOpen className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-800">No Photo Selection Events Yet</p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Create an event, drop event folders (compressed ~95% automatically), send the link to your couple, and sort your original files with one `.bat` click.
              </p>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Create First Event
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {projects.map((p) => {
                const isActive = p.id === activeProjectId;
                return (
                  <div
                    key={p.id}
                    onClick={() => setActiveProjectId(p.id)}
                    className={`rounded-2xl p-4 border cursor-pointer transition-all bg-white ${
                      isActive
                        ? 'border-indigo-500 ring-2 ring-indigo-500/15 shadow-sm'
                        : 'border-slate-200 hover:border-slate-300 shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm text-slate-900 truncate">{p.title}</h3>
                        {p.clientName && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">{p.clientName}</p>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 border ${
                          p.status === 'finalized'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {p.status === 'finalized' ? 'Finalized ✓' : 'In Progress'}
                      </span>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        <strong className="text-slate-900">{p.selectedCount}</strong> / {p.totalPhotos} selected
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteProject(p.id);
                        }}
                        className="text-slate-400 hover:text-red-600 p-1 rounded transition-colors cursor-pointer"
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
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
              <ImagePlus className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-slate-500 text-sm">Select or create an event project to upload photos.</p>
            </div>
          ) : (
            <>
              {/* Project Status & Action Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl sm:text-2xl font-bold text-slate-900">{activeProject.title}</h2>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                          activeProject.status === 'finalized'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {activeProject.status === 'finalized' ? 'Finalized by Client' : 'Client Selecting'}
                      </span>
                      {activeProject.pinCode && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-600">
                          <Lock className="w-3 h-3" /> PIN: {activeProject.pinCode}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      <strong className="text-slate-900">{selectedCount}</strong> of{' '}
                      <strong className="text-slate-900">{photos.length}</strong> photos selected
                      {activeProject.maxSelections ? ` (Target limit: ${activeProject.maxSelections})` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(clientShareUrl);
                        setCopiedLink(true);
                        toast({ title: 'Client selection link copied!' });
                        setTimeout(() => setCopiedLink(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedLink ? 'Copied' : 'Copy Client Link'}
                    </button>

                    <button
                      type="button"
                      onClick={openWhatsAppClientShare}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#25d366] hover:bg-[#20bd5a] text-white text-xs font-semibold transition cursor-pointer shadow-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5 fill-current" /> Send on WhatsApp
                    </button>

                    <Link href={`/select/${activeProject.id}`}>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open Link
                      </button>
                    </Link>

                    <button
                      type="button"
                      onClick={handleToggleLockStatus}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
                    >
                      {activeProject.status === 'finalized' ? (
                        <>
                          <Unlock className="w-3.5 h-3.5 text-amber-600" /> Re-open
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Mark Finalized
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Download Sorter Script & R2 Cleanup Bar */}
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                      <FileCode2 className="w-4 h-4" /> Sort Original High-Res / RAW Photos Locally
                    </p>
                    <p className="text-xs text-emerald-900/75">
                      Download the tiny sorter script, paste it inside your original photos folder, and double-click — it moves originals into <strong>Selected/</strong> and <strong>Unselected/</strong> folders instantly.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasCloudPreviews && activeProject.status === 'finalized' && (
                      <button
                        type="button"
                        disabled={clearingPreviews}
                        onClick={handleClearCloudPreviews}
                        className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-red-50 hover:border-red-300 hover:text-red-700 text-slate-700 text-xs font-semibold transition cursor-pointer"
                      >
                        {clearingPreviews ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5 text-amber-600" />}
                        Free Cloud Space
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={selectedCount === 0}
                      onClick={() => setScriptModalOpen(true)}
                      className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold text-xs transition cursor-pointer shadow-xs"
                    >
                      <Download className="w-4 h-4" /> Download Sorter Script ({selectedCount})
                    </button>
                  </div>
                </div>
              </div>

              {/* Upload Photos by Event Folder */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <FolderPlus className="w-4 h-4 text-indigo-600" /> Upload Compressed Event Photos
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Photos are auto-compressed in your browser (~95% smaller) while keeping exact filenames for sorting.
                  </p>
                </div>

                {/* Folder Presets + Custom Folder Name */}
                <div className="space-y-2.5">
                  <Label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Event / Folder Name
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {FOLDER_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setFolderName(preset)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                          folderName === preset
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200'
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
                    className="h-10 bg-white border-slate-300 text-slate-900 rounded-lg text-sm max-w-sm focus-visible:ring-indigo-500"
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

                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-xs transition cursor-pointer shadow-xs"
                  >
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Select Photos into &ldquo;{folderName || 'All Photos'}&rdquo;
                  </button>

                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-xs transition cursor-pointer shadow-xs"
                  >
                    <FolderOpen className="w-4 h-4 text-amber-400" />
                    Upload Whole Folder
                  </button>
                </div>

                {uploadProgress && (
                  <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-indigo-800">
                        Compressing &amp; Uploading {uploadProgress.done} / {uploadProgress.total}...
                      </span>
                      <span className="text-emerald-700 font-mono font-semibold">
                        Saved {formatBytes(uploadProgress.savedBytes)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-indigo-200/70 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 transition-all duration-300"
                        style={{ width: `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Photos Grid Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {activeFolderTab === 'All' ? 'All Uploaded Photos' : activeFolderTab} ({filteredPhotos.length})
                  </p>

                  <div className="flex items-center gap-1.5">
                    {(['all', 'selected', 'unselected'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setFilterMode(m)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border transition cursor-pointer ${
                          filterMode === m
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                            : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border-slate-200'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {loadingPhotos ? (
                  <div className="py-16 flex justify-center">
                    <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
                  </div>
                ) : filteredPhotos.length === 0 ? (
                  <div className="py-16 text-center text-slate-400 text-sm">
                    {photos.length === 0
                      ? 'Upload event photos above so your client can start selecting.'
                      : 'No photos match this filter.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {filteredPhotos.map((photo) => (
                      <div
                        key={photo.id}
                        className={`group relative rounded-xl overflow-hidden border bg-white transition-all ${
                          photo.isSelected === 1
                            ? 'border-emerald-500 ring-2 ring-emerald-500/25 shadow-sm'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="aspect-square overflow-hidden flex items-center justify-center bg-slate-100">
                          {photo.filePath ? (
                            <img
                              src={photo.filePath}
                              alt={photo.originalFilename}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <span className="text-[11px] text-slate-400 px-2 text-center">
                              Cloud preview cleared
                            </span>
                          )}
                        </div>

                        {photo.isSelected === 1 && (
                          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center gap-1 shadow-xs">
                            <Heart className="w-2.5 h-2.5 fill-current" /> Selected
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeletePhoto(photo.id)}
                          className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-white/90 hover:bg-red-600 text-slate-600 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center shadow-xs border border-slate-200 cursor-pointer"
                          title="Remove photo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>

                        <div className="p-2.5 bg-white border-t border-slate-100 space-y-0.5">
                          <p className="text-[11px] font-mono font-medium text-slate-800 truncate" title={photo.originalFilename}>
                            {photo.originalFilename}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">{photo.folderName}</p>
                          {photo.clientNote && (
                            <p className="text-[10px] text-amber-700 font-medium truncate" title={photo.clientNote}>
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
      </main>

      {/* Create Selection Event Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md bg-white border-slate-200 text-slate-900 rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">New Photo Selection Event</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Create a proofing project to share with your couple instead of sending pendrives.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateProject} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Event / Project Title *</Label>
              <Input
                value={newForm.title}
                onChange={(e) => setNewForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Rahul & Priya — Wedding"
                className="bg-white border-slate-300 text-slate-900 rounded-lg h-10"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Client Name</Label>
                <Input
                  value={newForm.clientName}
                  onChange={(e) => setNewForm((p) => ({ ...p, clientName: e.target.value }))}
                  placeholder="Optional"
                  className="bg-white border-slate-300 text-slate-900 rounded-lg h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Client WhatsApp</Label>
                <Input
                  value={newForm.clientWhatsApp}
                  onChange={(e) => setNewForm((p) => ({ ...p, clientWhatsApp: e.target.value }))}
                  placeholder="+91..."
                  className="bg-white border-slate-300 text-slate-900 rounded-lg h-10"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Selection Limit</Label>
                <Input
                  type="number"
                  min={1}
                  value={newForm.maxSelections}
                  onChange={(e) => setNewForm((p) => ({ ...p, maxSelections: e.target.value }))}
                  placeholder="e.g. 200 (optional)"
                  className="bg-white border-slate-300 text-slate-900 rounded-lg h-10"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Client PIN</Label>
                <Input
                  value={newForm.pinCode}
                  onChange={(e) => setNewForm((p) => ({ ...p, pinCode: e.target.value }))}
                  placeholder="e.g. 1234 (optional)"
                  className="bg-white border-slate-300 text-slate-900 rounded-lg h-10"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)} className="rounded-lg text-slate-500 hover:text-slate-900">
                Cancel
              </Button>
              <Button type="submit" disabled={creating} className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-5">
                {creating ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                Create Project
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Download Sorter Script Guide Dialog */}
      <Dialog open={scriptModalOpen} onOpenChange={setScriptModalOpen}>
        <DialogContent className="sm:max-w-lg bg-white border-slate-200 text-slate-900 rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileCode2 className="w-5 h-5 text-emerald-600" /> Download Original Photo Sorter
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Sort your full-resolution original &amp; RAW photos locally without downloading gigabytes from the cloud.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 pt-2">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-700 leading-relaxed">
              <p className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">How to use (3 quick steps):</p>
              <ol className="list-decimal list-inside space-y-1.5">
                <li>Download the sorter script below (Windows <code className="text-indigo-700 font-semibold">.bat</code> or Mac <code className="text-indigo-700 font-semibold">.command</code>).</li>
                <li>Copy &amp; paste the file inside your <strong>Original Photos folder</strong> (or parent event folder).</li>
                <li>Double-click it — it creates <strong>Selected/</strong> and <strong>Unselected/</strong> folders and moves your original files automatically!</li>
              </ol>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeRaw}
                onChange={(e) => setIncludeRaw(e.target.checked)}
                className="h-4 w-4 accent-emerald-600 rounded"
              />
              <span>Also move matching RAW files (.CR2, .CR3, .NEF, .ARW, .DNG, .RAF)</span>
            </label>

            <div className="grid sm:grid-cols-2 gap-3">
              <Button
                type="button"
                onClick={() => downloadSorterScript('bat')}
                className="h-11 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs gap-2"
              >
                <Download className="w-4 h-4" /> Windows Sorter (.bat)
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => downloadSorterScript('sh')}
                className="h-11 rounded-lg border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs gap-2"
              >
                <Download className="w-4 h-4" /> Mac Script (.command)
              </Button>
            </div>

            <Button
              type="button"
              variant="ghost"
              onClick={() => downloadSorterScript('txt')}
              className="w-full h-9 rounded-lg text-xs text-slate-500 hover:text-slate-900"
            >
              Or download plain filenames list (.txt)
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

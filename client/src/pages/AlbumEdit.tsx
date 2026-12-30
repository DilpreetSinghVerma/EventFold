import React, { useState, useEffect } from 'react';
import { useParams, useLocation, Link } from 'wouter';
import { motion, Reorder, AnimatePresence } from 'framer-motion';
import { 
  ChevronLeft, 
  Save, 
  GripHorizontal, 
  Calendar, 
  Type, 
  Music, 
  Loader2, 
  Check, 
  ArrowLeft,
  LayoutGrid,
  ShieldCheck,
  Music2,
  Image as ImageIcon,
  CloudUpload,
  Trash2,
  Volume2,
  FolderHeart,
  ImagePlus,
  Video,
  RefreshCw
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { buildEditableSpreads, buildMediaOrders, replaceAlbumMedia, validateReplacement, type EditableSpread, type AlbumMedia } from '@shared/album-media';

export default function AlbumEdit() {
  const { id } = useParams();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [album, setAlbum] = useState<any>(null);
  const [files, setFiles] = useState<EditableSpread[]>([]);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const replacementRef = React.useRef<HTMLInputElement>(null);
  const replacementTarget = React.useRef<AlbumMedia | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [theme, setTheme] = useState('');
  const [bgMusicUrl, setBgMusicUrl] = useState('');
  const [category, setCategory] = useState('');

  const musicInputRef = React.useRef<HTMLInputElement>(null);
  const [uploadingMusic, setUploadingMusic] = useState(false);

  const sheetInputRef = React.useRef<HTMLInputElement>(null);
  const [uploadingSheets, setUploadingSheets] = useState(false);

  const [frontCover, setFrontCover] = useState<any>(null);
  const [backCover, setBackCover] = useState<any>(null);
  const [uploadingFront, setUploadingFront] = useState(false);
  const [uploadingBack, setUploadingBack] = useState(false);
  
  const frontInputRef = React.useRef<HTMLInputElement>(null);
  const backInputRef = React.useRef<HTMLInputElement>(null);

  const compressImage = async (file: File): Promise<File> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_WIDTH = 2500;
        const MAX_HEIGHT = 2500;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(file);

        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) return resolve(file);
            const compressedFile = new File([blob], file.name.replace(/\.[^/.]+$/, ".jpg"), {
              type: "image/jpeg",
              lastModified: Date.now(),
            });
            resolve(compressedFile);
          },
          "image/jpeg",
          0.85
        );
      };
      img.onerror = () => resolve(file);
      img.src = URL.createObjectURL(file);
    });
  };

  const handleSheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length === 0) return;

    setUploadingSheets(true);
    try {
      const uploadToR2 = async (file: File) => {
        const sigRes = await fetch('/api/s3-presigned-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ folder: 'albums', contentType: file.type || 'image/jpeg' })
        });
        if (!sigRes.ok) {
          const errBody = await sigRes.json().catch(() => ({}));
          throw new Error(errBody.error || "Failed to get upload URL from server.");
        }
        const { uploadUrl, finalUrl } = await sigRes.json();

        const res = await fetch(uploadUrl, {
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': file.type || 'image/jpeg' },
        });

        if (!res.ok) {
          throw new Error("Upload failed with status " + res.status);
        }
        return finalUrl;
      };

      const startIdx = files.reduce((max, f) => Math.max(max, f.orderIndex), -1) + 1;
      const newFilesUploaded = [];

      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const compressed = await compressImage(file);
        const url = await uploadToR2(compressed);
        newFilesUploaded.push({
          filePath: url,
          fileType: 'sheet',
          orderIndex: startIdx + i
        });
      }

      const syncRes = await fetch(`/api/albums/${id}/files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: newFilesUploaded }),
      });

      if (!syncRes.ok) {
        throw new Error("Failed to synchronize uploaded sheets with server database.");
      }

      const syncedFiles = await syncRes.json();
      
      setFiles(prev => [...prev, ...syncedFiles.map((f: AlbumMedia) => ({ ...f, videos: [] }))]);

      toast({ 
        title: "Sheets Added!", 
        description: `Successfully uploaded ${selectedFiles.length} new sheet(s).`, 
        className: "bg-green-500 text-white" 
      });

    } catch (err: any) {
      toast({ title: "Upload Failed", description: err.message, variant: "destructive" });
    } finally {
      setUploadingSheets(false);
      if (sheetInputRef.current) sheetInputRef.current.value = '';
    }
  };

  const chooseReplacement = (target: AlbumMedia) => {
    if (replacingId || uploadingSheets || saving) return;
    replacementTarget.current = target;
    const input = replacementRef.current;
    if (!input) return;
    input.accept = target.fileType === 'video' ? 'video/*' : 'image/*';
    input.value = '';
    input.click();
  };

  const handleMediaReplacement = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const target = replacementTarget.current;
    const selected = e.target.files?.[0];
    if (!target || !selected || replacingId) return;
    const validation = validateReplacement(target.fileType, selected);
    if (validation) {
      toast({ title: 'Invalid replacement', description: validation, variant: 'destructive' });
      e.target.value = '';
      return;
    }
    setReplacingId(target.id);
    try {
      const replacement = target.fileType === 'sheet' ? await compressImage(selected) : selected;
      const newMedia = await replaceAlbumMedia(target, replacement);
      setFiles(prev => prev.map(spread => spread.id === target.id
        ? { ...spread, ...newMedia }
        : { ...spread, videos: spread.videos.map(video => video.id === target.id ? { ...video, ...newMedia } : video) }));
      toast({ title: target.fileType === 'video' ? 'Video replaced' : 'Sheet replaced', description: 'Your existing album link and placement are unchanged.' });
    } catch (err: any) {
      toast({ title: 'Replacement failed', description: err.message || 'Please refresh and try again.', variant: 'destructive' });
    } finally {
      setReplacingId(null);
      replacementTarget.current = null;
      if (replacementRef.current) replacementRef.current.value = '';
    }
  };

  const handleRemoveVideo = async (videoId: string) => {
    if (replacingId || saving || uploadingSheets) return;
    if (!window.confirm("Remove this video from the album? The sheet will remain unchanged.")) return;
    setReplacingId(videoId);
    try {
      const response = await fetch('/api/files/' + encodeURIComponent(videoId), { method: 'DELETE' });
      if (!response.ok) throw new Error('Unable to remove video.');
      setFiles(prev => prev.map(spread => ({ ...spread, videos: spread.videos.filter(video => video.id !== videoId) })));
      toast({ title: 'Video removed', description: 'The album sheet remains unchanged.' });
    } catch (err: any) {
      toast({ title: 'Remove failed', description: err.message, variant: 'destructive' });
    } finally {
      setReplacingId(null);
    }
  };

  const handleDeleteSheet = async (fileId: string) => {
    if (files.some(f => f.id === fileId && f.videos.length > 0)) {
      toast({ title: 'This spread contains a video', description: 'Replace the sheet, or remove its video before deleting the spread.', variant: 'destructive' });
      return;
    }
    if (!window.confirm("Are you sure you want to delete this sheet? This action cannot be undone.")) return;
    try {
      const res = await fetch(`/api/files/${fileId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error("Failed to delete sheet from server");
      
      const updatedSheets = files.filter(f => f.id !== fileId);
      setFiles(updatedSheets);
      
      toast({ title: "Sheet Deleted", description: "Sheet has been removed from the album.", className: "bg-green-500 text-white" });
    } catch (err: any) {
      toast({ title: "Delete Failed", description: err.message, variant: "destructive" });
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'front' | 'back') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (type === 'front') setUploadingFront(true);
    else setUploadingBack(true);

    try {
      const compressed = await compressImage(file);

      const sigRes = await fetch('/api/s3-presigned-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: 'albums', contentType: compressed.type || 'image/jpeg' })
      });
      if (!sigRes.ok) throw new Error("Failed to generate upload URL on server.");
      const { uploadUrl, finalUrl } = await sigRes.json();

      const cloudRes = await fetch(uploadUrl, {
        method: 'PUT',
        body: compressed,
        headers: { 'Content-Type': compressed.type || 'image/jpeg' },
      });

      if (!cloudRes.ok) {
        throw new Error("Upload failed");
      }
      const url = finalUrl;

      const currentCover = type === 'front' ? frontCover : backCover;
      if (currentCover) {
        const updateRes = await fetch(`/api/files/${currentCover.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filePath: url }),
        });

        if (!updateRes.ok) {
          throw new Error("Failed to update cover on server.");
        }

        const updatedFile = await updateRes.json();
        if (type === 'front') setFrontCover(updatedFile);
        else setBackCover(updatedFile);
      } else {
        const syncRes = await fetch(`/api/albums/${id}/files`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files: [{
              filePath: url,
              fileType: type === 'front' ? 'cover_front' : 'cover_back',
              orderIndex: type === 'front' ? 0 : 1
            }]
          }),
        });

        if (!syncRes.ok) {
          throw new Error("Failed to link new cover on server.");
        }

        const syncedFiles = await syncRes.json();
        const newCover = syncedFiles[0];
        if (type === 'front') setFrontCover(newCover);
        else setBackCover(newCover);
      }

      toast({
        title: `${type === 'front' ? 'Front' : 'Back'} Cover Updated!`,
        description: "Your album cover has been refreshed successfully.",
        className: "bg-green-500 text-white"
      });

    } catch (err: any) {
      toast({ title: "Upload Failed", description: err.message, variant: "destructive" });
    } finally {
      if (type === 'front') {
        setUploadingFront(false);
        if (frontInputRef.current) frontInputRef.current.value = '';
      } else {
        setUploadingBack(false);
        if (backInputRef.current) backInputRef.current.value = '';
      }
    }
  };

  const handleMusicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      toast({ title: "File too large", description: "Please upload music under 15MB", variant: "destructive" });
      return;
    }

    setUploadingMusic(true);
    try {
      let sigRes;
      try {
        sigRes = await fetch('/api/s3-presigned-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ folder: 'albums', contentType: file.type || 'audio/mpeg' })
        });
      } catch (e: any) {
        throw new Error("Failed to secure cloud connection. The backend server is unreachable.");
      }

      if (!sigRes.ok) {
        const errBody = await sigRes.json().catch(() => ({}));
        throw new Error(errBody.error || "Failed to generate upload URL on server.");
      }

      const { uploadUrl, finalUrl } = await sigRes.json();

      let res;
      try {
        res = await fetch(uploadUrl, {
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': file.type || 'audio/mpeg' },
        });
      } catch (fetchErr: any) {
        console.error("R2 fetch rejected:", fetchErr);
        throw new Error("Upload failed. Please verify your internet connection.");
      }

      if (res.ok) {
        setBgMusicUrl(finalUrl);
        toast({ title: "Music Uploaded!", description: "Save changes to apply this track to the album.", className: "bg-green-500 text-white" });
      } else {
        throw new Error("Upload failed with status: " + res.status);
      }
    } catch (err: any) {
      toast({ title: "Upload Failed", description: err.message, variant: "destructive" });
    } finally {
      setUploadingMusic(false);
      if (musicInputRef.current) musicInputRef.current.value = '';
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await fetch(`/api/albums/${id}`);
        if (!res.ok) throw new Error('Not found');

        const data = await res.json();

        setAlbum(data);
        setTitle(data.title);
        setDate(data.date);
        setTheme(data.theme);
        setBgMusicUrl(data.bgMusicUrl || '');
        setCategory(data.category || 'Uncategorized');
        
        // Use files included in the main album response
        const filesData = data.files || [];
        setFiles(buildEditableSpreads(filesData));
        
        const front = filesData.find((f: any) => f.fileType === 'cover_front');
        const back = filesData.find((f: any) => f.fileType === 'cover_back');
        setFrontCover(front || null);
        setBackCover(back || null);
      } catch (err) {
        toast({ title: "Error", description: "Failed to load album data", variant: "destructive" });
        setLocation('/dashboard');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id]);

  const handleSave = async () => {
    setSaving(true);
    try {
      // 1. Update metadata
      const detailsRes = await fetch(`/api/albums/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, date, theme, bgMusicUrl, category })
      });

      // 2. Update sheet order
      if (!detailsRes.ok) throw new Error('Unable to save album details');
      const fileOrders = buildMediaOrders(files);
      const orderRes = await fetch(`/api/albums/${id}/files/order`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileOrders })
      });

      if (!orderRes.ok) throw new Error("Unable to save sheet and video order");
      toast({ title: "Success", description: "Album details and order updated!", className: "bg-green-500 text-white" });
    } catch (err) {
      toast({ title: "Error", description: "Failed to save changes", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#030303] flex items-center justify-center">
        <Loader2 className="w-10 h-10 animate-spin text-primary opacity-20" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#030303] text-white">
      {/* Premium Header */}
      <header className="sticky top-0 z-50 glass-dark border-b border-white/5 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-6">
            <Link href="/dashboard">
              <Button variant="ghost" size="icon" className="rounded-xl hover:bg-white/5">
                <ArrowLeft className="w-5 h-5 text-white/60" />
              </Button>
            </Link>
            <div>
               <h1 className="text-xl font-display font-bold">Studio Editor</h1>
               <p className="text-[10px] text-primary font-bold uppercase tracking-widest">{album.title}</p>
            </div>
          </div>
          <Button 
            onClick={handleSave} 
            disabled={saving || !!replacingId || uploadingSheets}
            className="rounded-xl px-6 bg-primary hover:bg-primary/90 text-white font-bold gap-2 shadow-lg shadow-primary/20"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Changes
          </Button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          
          {/* Settings Side */}
          <div className="lg:col-span-1 space-y-8">
            <section className="glass p-8 rounded-[2rem] border-white/5 space-y-6">
               <div className="flex items-center gap-3 mb-2">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                     <ShieldCheck className="w-4 h-4" />
                  </div>
                  <h2 className="text-lg font-bold">Project Info</h2>
               </div>

               <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs text-white/40 uppercase font-bold tracking-widest">Album Title</Label>
                    <div className="relative group">
                      <Type className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                      <Input 
                        value={title} 
                        onChange={(e) => setTitle(e.target.value)}
                        className="bg-white/5 border-white/10 rounded-xl h-12 pl-12 focus:border-primary/50 transition-all font-medium"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs text-white/40 uppercase font-bold tracking-widest">Event Date</Label>
                    <div className="relative group">
                      <Calendar className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                      <Input 
                        type="date"
                        value={date} 
                        onChange={(e) => setDate(e.target.value)}
                        className="bg-white/5 border-white/10 rounded-xl h-12 pl-12 focus:border-primary/50 transition-all font-medium"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs text-white/40 uppercase font-bold tracking-widest">Project Category / Folder</Label>
                    <div className="relative group">
                      <FolderHeart className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/20 group-focus-within:text-primary transition-colors" />
                      <Input 
                        value={category} 
                        onChange={(e) => setCategory(e.target.value)}
                        placeholder="e.g. Wedding 2026, Pre-Wedding..."
                        className="bg-white/5 border-white/10 rounded-xl h-12 pl-12 focus:border-primary/50 transition-all font-medium"
                      />
                    </div>
                  </div>
               </div>
            </section>

            <section className="glass p-8 rounded-[2rem] border-white/5 space-y-6">
               <div className="flex items-center gap-3 mb-2">
                  <div className="w-8 h-8 rounded-lg bg-[#FF9933]/10 flex items-center justify-center text-[#FF9933]">
                     <Music2 className="w-4 h-4" />
                  </div>
                  <h2 className="text-lg font-bold italic">Soundtrack Settings</h2>
               </div>

                <div className="space-y-4">
                  <input
                    type="file"
                    ref={musicInputRef}
                    onChange={handleMusicUpload}
                    accept="audio/*"
                    className="hidden"
                  />
                  
                  {bgMusicUrl ? (
                    <div className="space-y-4">
                      <div className="p-4 rounded-2xl bg-primary/5 border border-primary/20 flex items-center justify-between">
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="w-10 h-10 shrink-0 rounded-xl bg-primary/10 flex items-center justify-center">
                            <Volume2 className="w-5 h-5 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-white truncate">Project Soundtrack</p>
                            <p className="text-[10px] text-white/40 uppercase tracking-widest truncate">{bgMusicUrl.split('/').pop()?.split('?')[0] || 'Custom Audio Active'}</p>
                          </div>
                        </div>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          onClick={() => setBgMusicUrl('')}
                          className="text-red-400 hover:text-red-500 hover:bg-red-500/10 rounded-xl shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                      
                      <Button
                        onClick={() => musicInputRef.current?.click()}
                        disabled={uploadingMusic}
                        className="w-full h-12 rounded-xl border border-white/5 bg-white/5 hover:bg-white/10 text-white/60 font-bold text-xs gap-2"
                      >
                        {uploadingMusic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
                        Change Soundtrack
                      </Button>
                    </div>
                  ) : (
                    <div 
                      onClick={() => musicInputRef.current?.click()}
                      className="group cursor-pointer border-2 border-dashed border-white/10 hover:border-primary/50 rounded-[1.5rem] p-10 text-center transition-all bg-white/[0.02] hover:bg-primary/5"
                    >
                      {uploadingMusic ? (
                        <div className="space-y-4">
                          <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto" />
                          <p className="text-xs font-bold uppercase tracking-widest text-primary">Uploading track...</p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center mx-auto text-white/20 group-hover:bg-primary/10 group-hover:text-primary transition-all">
                             <CloudUpload className="w-6 h-6" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-white/60 group-hover:text-white transition-colors">Upload Custom Audio</p>
                            <p className="text-[10px] text-white/20 uppercase tracking-widest mt-1">MP3, WAV under 15MB</p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
            </section>

            <section className="glass p-8 rounded-[2rem] border-white/5 space-y-6">
               <div className="flex items-center gap-3 mb-2">
                  <div className="w-8 h-8 rounded-lg bg-pink-500/10 flex items-center justify-center text-pink-400">
                     <ImageIcon className="w-4 h-4" />
                  </div>
                  <h2 className="text-lg font-bold">Album Covers</h2>
               </div>

               <div className="grid grid-cols-2 gap-4">
                 {/* Front Cover */}
                 <div className="space-y-3">
                   <Label className="text-xs text-white/40 uppercase font-bold tracking-widest block">Front Cover</Label>
                   <input
                     type="file"
                     ref={frontInputRef}
                     onChange={(e) => handleCoverUpload(e, 'front')}
                     accept="image/*"
                     className="hidden"
                   />
                   <div 
                     onClick={() => !uploadingFront && frontInputRef.current?.click()}
                     className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-white/10 bg-black/40 cursor-pointer group flex flex-col items-center justify-center hover:border-pink-500/30 transition-all shadow-inner"
                   >
                     {uploadingFront ? (
                       <div className="text-center space-y-2">
                         <Loader2 className="w-6 h-6 animate-spin text-pink-400 mx-auto" />
                         <span className="text-[10px] text-pink-400 font-bold uppercase tracking-widest block">Uploading...</span>
                       </div>
                     ) : frontCover ? (
                       <>
                         <img 
                           src={frontCover.filePath} 
                           alt="Front Cover" 
                           className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-80 group-hover:opacity-100"
                         />
                         <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                           <span className="text-[10px] bg-white text-black font-bold uppercase tracking-widest px-3 py-1 rounded-full shadow-lg">Change</span>
                         </div>
                       </>
                     ) : (
                       <div className="text-center space-y-2 opacity-40 group-hover:opacity-80">
                         <CloudUpload className="w-6 h-6 mx-auto" />
                         <span className="text-[10px] font-bold uppercase tracking-widest block">Add Front</span>
                       </div>
                     )}
                   </div>
                 </div>

                 {/* Back Cover */}
                 <div className="space-y-3">
                   <Label className="text-xs text-white/40 uppercase font-bold tracking-widest block">Back Cover</Label>
                   <input
                     type="file"
                     ref={backInputRef}
                     onChange={(e) => handleCoverUpload(e, 'back')}
                     accept="image/*"
                     className="hidden"
                   />
                   <div 
                     onClick={() => !uploadingBack && backInputRef.current?.click()}
                     className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-white/10 bg-black/40 cursor-pointer group flex flex-col items-center justify-center hover:border-pink-500/30 transition-all shadow-inner"
                   >
                     {uploadingBack ? (
                       <div className="text-center space-y-2">
                         <Loader2 className="w-6 h-6 animate-spin text-pink-400 mx-auto" />
                         <span className="text-[10px] text-pink-400 font-bold uppercase tracking-widest block">Uploading...</span>
                       </div>
                     ) : backCover ? (
                       <>
                         <img 
                           src={backCover.filePath} 
                           alt="Back Cover" 
                           className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-80 group-hover:opacity-100"
                         />
                         <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                           <span className="text-[10px] bg-white text-black font-bold uppercase tracking-widest px-3 py-1 rounded-full shadow-lg">Change</span>
                         </div>
                       </>
                     ) : (
                       <div className="text-center space-y-2 opacity-40 group-hover:opacity-80">
                         <CloudUpload className="w-6 h-6 mx-auto" />
                         <span className="text-[10px] font-bold uppercase tracking-widest block">Add Back</span>
                       </div>
                     )}
                   </div>
                 </div>
               </div>
            </section>
          </div>

          {/* Re-order Area */}
          <div className="lg:col-span-2 space-y-8">
            <section className="glass p-8 rounded-[2.5rem] border-white/5">
               <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-400">
                       <LayoutGrid className="w-4 h-4" />
                    </div>
                    <div>
                       <h2 className="text-lg font-bold">Edit Sheets &amp; Videos</h2>
                       <p className="text-[10px] text-white/30 uppercase font-black tracking-widest mt-1">Reorder spreads or replace media without changing the album link</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <input type="file" ref={replacementRef} onChange={handleMediaReplacement} className="hidden" aria-label="Choose replacement media" />
                    <input
                      type="file"
                      ref={sheetInputRef}
                      onChange={handleSheetUpload}
                      accept="image/*"
                      multiple
                      className="hidden"
                    />
                    <Button
                      onClick={() => sheetInputRef.current?.click()}
                      disabled={uploadingSheets || !!replacingId || saving}
                      className="rounded-xl px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-2 shadow-lg shadow-indigo-600/20 h-9 shrink-0"
                    >
                      {uploadingSheets ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                      Add Sheets
                    </Button>
                    <div className="px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-[10px] font-black uppercase tracking-widest h-9 flex items-center justify-center shrink-0">
                       {files.length} Spreads
                    </div>
                  </div>
               </div>

               <Reorder.Group axis="y" values={files} onReorder={next => { if (!replacingId && !saving && !uploadingSheets) setFiles(next); }} className="space-y-4">
                 {files.map((file) => (
                   <Reorder.Item 
                     key={file.id} 
                     value={file}
                     className="group cursor-grab active:cursor-grabbing"
                   >
                     <motion.div 
                        whileHover={{ scale: 1.01 }}
                        className="bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 rounded-2xl p-4 flex flex-wrap items-center gap-4 transition-colors shadow-lg"
                     >
                        <div className="flex items-center gap-4">
                           <div className="text-[10px] font-black text-white/20 italic group-hover:text-primary transition-colors">
                             ORDER {files.indexOf(file) + 1}
                           </div>
                           <GripHorizontal className="w-5 h-5 text-white/10 group-hover:text-white/40" />
                        </div>

                        <div className="h-20 aspect-[12/18] rounded-lg overflow-hidden border border-white/5 bg-black/40 shadow-inner">
                           <img 
                             src={file.filePath} 
                             alt="Sheet Thumbnail" 
                             className="w-full h-full object-cover opacity-60 group-hover:opacity-100 transition-opacity" 
                           />
                        </div>

                        <div className="flex-1">
                           <p className="text-xs font-bold text-white/60 truncate max-w-[200px]">{file.filePath.split('/').pop()?.split('?')[0]}</p>
                           <p className="text-[10px] text-white/20 uppercase tracking-widest font-black mt-1">Status: Optimized</p>
                        </div>

                        <div className="flex items-center gap-2">
                            <Button type="button" size="sm" variant="outline"
                              disabled={!!replacingId || saving || uploadingSheets}
                              onPointerDown={e => e.stopPropagation()}
                              onClick={e => { e.stopPropagation(); chooseReplacement(file); }}
                              className="h-9 rounded-xl gap-2 border-white/10 bg-white/5 text-white hover:bg-white/10">
                              {replacingId === file.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                              Replace sheet
                            </Button>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              disabled={!!replacingId || saving || uploadingSheets || file.videos.length > 0}
                              title={file.videos.length > 0 ? "Remove the video before deleting this spread" : "Delete sheet"}
                              aria-label="Delete sheet"
                              onPointerDown={e => e.stopPropagation()}
                              onClick={(e) => {
                                 e.stopPropagation();
                                 handleDeleteSheet(file.id);
                              }}
                              className="w-8 h-8 rounded-full border border-red-500/10 hover:border-red-500/30 flex items-center justify-center bg-red-500/5 hover:bg-red-500/20 text-red-400 hover:text-red-500 transition-colors shrink-0"
                            >
                               <Trash2 className="w-4 h-4" />
                            </Button>
                         </div>
                         {file.videos.length > 0 && (
                           <div className="w-full space-y-2 border-t border-white/10 pt-3">
                             {file.videos.map(video => (
                               <div key={video.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-black/20 p-2">
                                 <video src={video.filePath} preload="metadata" muted className="w-20 h-12 object-cover rounded-lg bg-black" />
                                 <div className="min-w-0 flex-1">
                                   <p className="flex items-center gap-2 text-xs font-bold text-white/80"><Video className="w-4 h-4 text-primary" />{video.orderIndex % 2 === 0 ? 'Left page' : 'Right page'} video</p>
                                   <p className="text-[10px] text-white/45 truncate">{video.filePath.split('/').pop()?.split('?')[0]}</p>
                                 </div>
                                 <Button type="button" size="sm" variant="outline"
                                   disabled={!!replacingId || saving || uploadingSheets}
                                   onPointerDown={e => e.stopPropagation()}
                                   onClick={e => { e.stopPropagation(); chooseReplacement(video); }}
                                   className="h-9 rounded-xl gap-2 border-white/10 bg-white/5 text-white hover:bg-white/10">
                                   {replacingId === video.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                   Replace video
                                 </Button>
                                 <Button type="button" size="icon" variant="ghost"
                                   disabled={!!replacingId || saving || uploadingSheets}
                                   onPointerDown={e => e.stopPropagation()}
                                   onClick={e => { e.stopPropagation(); handleRemoveVideo(video.id); }}
                                   aria-label="Remove video" title="Remove video"
                                   className="h-9 w-9 rounded-xl text-red-400 hover:text-red-300 hover:bg-red-500/10">
                                   <Trash2 className="w-4 h-4" />
                                 </Button>
                               </div>
                             ))}
                           </div>
                         )}
                     </motion.div>
                   </Reorder.Item>
                 ))}
               </Reorder.Group>

               {files.length === 0 && (
                 <div className="py-20 text-center space-y-4 opacity-40">
                    <Loader2 className="w-12 h-12 animate-spin mx-auto text-white/10" />
                    <p className="text-sm font-medium tracking-widest uppercase">No sheets yet. Add sheets to get started.</p>
                 </div>
               )}
            </section>
          </div>

        </div>
      </main>
    </div>
  );
}

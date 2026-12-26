import { useState, useCallback, useEffect, useRef } from 'react';
import { useLocation, Link } from 'wouter';
import { useAlbumStore } from '@/lib/store';
import { useDropzone } from 'react-dropzone';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ChevronLeft, ChevronRight, ImagePlus, X, Loader2, Calendar, Layout, Palette, ArrowRight, Eye, Trash2, Heart, Sparkles, Building2, UploadCloud, Lock, Play, Video, ArrowLeft, CheckCircle2, CloudUpload, Globe } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/auth';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Flipbook } from '@/components/Flipbook';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import sampleFrontCover from '@assets/demo_album/cover_front.webp';
import sampleBackCover from '@assets/demo_album/cover_back.webp';
import sampleSheet1L from '@assets/demo_album/sheet1_l.webp';
import sampleSheet1R from '@assets/demo_album/sheet1_r.webp';
import sampleSheet2L from '@assets/demo_album/sheet2_l.webp';
import sampleSheet2R from '@assets/demo_album/sheet2_r.webp';

const isValidStudioName = (name: string) => {
  const t = name.trim();
  const letters = (t.match(/[a-zA-Z]/g) || []).length;
  return t.length >= 4 && letters >= 2 && t !== 'EventFold Studio';
};

async function urlToFile(url: string, filename: string, mimeType: string): Promise<File> {
  const res = await fetch(url);
  const blob = await res.blob();
  return new File([blob], filename, { type: mimeType, lastModified: Date.now() });
}

async function stitchSpreadToFile(leftUrl: string, rightUrl: string, filename: string): Promise<File> {
  const loadImage = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load ${src}`));
      img.src = src;
    });

  const [leftImg, rightImg] = await Promise.all([loadImage(leftUrl), loadImage(rightUrl)]);
  const canvas = document.createElement('canvas');
  canvas.width = 2400;
  canvas.height = 800; // 3:1 panoramic spread matching default 12x36
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.drawImage(leftImg, 0, 0, 1200, 800);
  ctx.drawImage(rightImg, 1200, 0, 1200, 800);

  return new Promise<File>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('Failed to generate sample spread'));
        resolve(new File([blob], filename, { type: 'image/jpeg', lastModified: Date.now() }));
      },
      'image/jpeg',
      0.88
    );
  });
}

export default function CreateAlbum() {
  const { user, startRazorpayCheckout, buyAlbumCredit } = useAuth();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const { addAlbum } = useAlbumStore();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  const { data: albums } = useQuery<any[]>({
    queryKey: ['/api/albums'],
    enabled: !!user,
  });

  const { data: studioSettings } = useQuery<any>({
    queryKey: ['/api/settings'],
    enabled: !!user,
  });

  const isAdmin = ["admin@eventfold.com", "dilpreetsinghverma@gmail.com"].includes(user?.email || "");
  const isSubscribed = user?.plan !== 'free' && user?.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt) > new Date();
  const isLabPlan = (isSubscribed && ['lab_monthly', 'lab_half_yearly', 'lab_yearly', 'lab_unlimited'].includes(user?.plan || '')) || isAdmin;
  
  const searchParams = new URLSearchParams(window.location.search);
  const isLabMode = searchParams.get('mode') === 'lab';
  const shouldAutoLoadSample = searchParams.get('sample') === 'true';
  const sampleAutoLoadedRef = useRef(false);

  const isLimitReached = !isAdmin && (
    (!isSubscribed && (albums?.length || 0) >= 1 && (user?.credits || 0) <= 0) ||
    (isLabMode && (user?.credits || 0) <= 0)
  );

  const albumsCreatedToday = albums?.filter((a: any) => {
    const createdDate = new Date(a.createdAt);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return createdDate >= startOfToday;
  }) || [];
  const isDailyLimitReached = !isAdmin && !isLabMode && albumsCreatedToday.length >= 3;

  const [formData, setFormData] = useState<{
    title: string;
    date: string;
    theme: string;
    frontCover: File | null;
    backCover: File | null;
    sheets: File[];
    sheetVideos: { file: File | null; side: 'left' | 'right' }[];
    password: string;
    bgMusic: File | null;
    autoCompressVideos: boolean;
    sheetSize: string;
    sheetCustomWidth: string;
    sheetCustomHeight: string;
    sheetCustomMode: string;
    bgMusicChoice: 'upload' | 'sample' | 'none';
    showInPortfolio: boolean;
  }>({
    title: '',
    date: new Date().toISOString().split('T')[0],
    theme: 'royal',
    frontCover: null,
    backCover: null,
    sheets: [],
    sheetVideos: [],
    password: '',
    bgMusic: null,
    autoCompressVideos: true,
    sheetSize: '12x36',
    sheetCustomWidth: '',
    sheetCustomHeight: '',
    sheetCustomMode: 'page',
    bgMusicChoice: 'sample',
    showInPortfolio: false,
  });

  const [showOtherSizes, setShowOtherSizes] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewSheets, setPreviewSheets] = useState<string[]>([]);
  const [previewFront, setPreviewFront] = useState('');
  const [previewBack, setPreviewBack] = useState('');
  const [sizeWarning, setSizeWarning] = useState<string | null>(null);
  const [samplePlaying, setSamplePlaying] = useState(false);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const [studioNameInput, setStudioNameInput] = useState('');
  const [studioNameError, setStudioNameError] = useState('');
  const [savingStudioName, setSavingStudioName] = useState(false);
  const [loadingSamples, setLoadingSamples] = useState(false);
  const [samplesLoaded, setSamplesLoaded] = useState(false);

  const needsStudioName = !isAdmin && studioSettings !== undefined && !isValidStudioName(studioSettings?.businessName || '');

  // Expected image spread ratio (width/height) for each size
  const getExpectedSpreadRatio = (sheetSize: string, customW: string, customH: string, customMode: string) => {
    if (sheetSize === '12x36') return { ratio: 3.0, tolerance: 0.4, label: 'wide panoramic (3:1 spread)' };
    if (sheetSize === '12x12') return { ratio: 2.0, tolerance: 0.4, label: 'square spread (2:1)' };
    if (sheetSize === '10x10') return { ratio: 2.0, tolerance: 0.4, label: 'square spread (2:1)' };
    if (sheetSize === '12x18') return { ratio: 1.33, tolerance: 0.35, label: 'portrait spread (4:3)' };
    if (sheetSize === '8x12')  return { ratio: 1.33, tolerance: 0.35, label: 'portrait spread (4:3)' };
    if (sheetSize === 'custom' && customW && customH) {
      const w = parseFloat(customW);
      const h = parseFloat(customH);
      if (customMode === 'spread') return { ratio: w / h, tolerance: 0.4, label: `custom spread (${w}x${h})` };
      return { ratio: (w * 2) / h, tolerance: 0.4, label: `custom spread (${w*2}x${h})` };
    }
    return null;
  };

  // Validate sheet image ratios when sheets or size changes
  const validateSheetRatios = useCallback((sheets: File[], sheetSize: string, customW: string, customH: string, customMode: string) => {
    const expected = getExpectedSpreadRatio(sheetSize, customW, customH, customMode);
    if (!expected || sheets.length === 0) { setSizeWarning(null); return; }
    let mismatchCount = 0;
    let checked = 0;
    const promises = sheets.slice(0, 5).map(file => new Promise<void>(resolve => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const ratio = img.width / img.height;
        if (Math.abs(ratio - expected.ratio) > expected.tolerance) mismatchCount++;
        checked++;
        URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
      img.src = url;
    }));
    Promise.all(promises).then(() => {
      if (mismatchCount > 0) {
        setSizeWarning(`⚠️ ${mismatchCount} of ${checked} sheet image(s) may have the wrong dimensions for a ${sheetSize} album. Expected a ${expected.label} image. Please check your Photoshop template.`);
      } else {
        setSizeWarning(null);
      }
    });
  }, []);


  const [sheetPreviews, setSheetPreviews] = useState<string[]>([]);
  const prevPreviewsRef = useRef<string[]>([]);

  useEffect(() => {
    prevPreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    const newUrls = formData.sheets.map((f) => URL.createObjectURL(f));
    prevPreviewsRef.current = newUrls;
    setSheetPreviews(newUrls);

    return () => {
      newUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [formData.sheets]);

  const previewUrlsRef = useRef<string[]>([]);
  useEffect(() => {
    if (!previewOpen) {
      previewUrlsRef.current.forEach(u => URL.revokeObjectURL(u));
      previewUrlsRef.current = [];
    }
  }, [previewOpen]);

  const onDropSheets = useCallback((acceptedFiles: File[]) => {
    setFormData((prev) => {
      const newSheets = [...prev.sheets, ...acceptedFiles];
      // Validate aspect ratios against selected size
      validateSheetRatios(newSheets, prev.sheetSize, prev.sheetCustomWidth, prev.sheetCustomHeight, prev.sheetCustomMode);
      return {
        ...prev,
        sheets: newSheets,
        sheetVideos: [...prev.sheetVideos, ...acceptedFiles.map(() => ({ file: null, side: 'left' as const }))],
      };
    });
  }, [validateSheetRatios]);

  // Re-validate when size selection changes
  useEffect(() => {
    validateSheetRatios(formData.sheets, formData.sheetSize, formData.sheetCustomWidth, formData.sheetCustomHeight, formData.sheetCustomMode);
  }, [formData.sheetSize, formData.sheetCustomWidth, formData.sheetCustomHeight, formData.sheetCustomMode]);

  // Sample audio cleanup
  useEffect(() => {
    return () => { sampleAudioRef.current?.pause(); };
  }, []);

  // Pre-load sample wedding sheets locally when launched from onboarding (?sample=true)
  // Does not create a server project until the user explicitly continues and publishes.
  useEffect(() => {
    if (shouldAutoLoadSample && !sampleAutoLoadedRef.current) {
      sampleAutoLoadedRef.current = true;
      handleLoadSampleWedding();
    }
  }, [shouldAutoLoadSample]);

  const toggleSamplePreview = () => {
    if (!sampleAudioRef.current) {
      sampleAudioRef.current = new Audio('/indian-wedding-music.mp3');
      sampleAudioRef.current.loop = true;
      sampleAudioRef.current.onended = () => setSamplePlaying(false);
    }
    if (samplePlaying) {
      sampleAudioRef.current.pause();
      setSamplePlaying(false);
    } else {
      sampleAudioRef.current.play().catch(() => {});
      setSamplePlaying(true);
    }
  };


  const { getRootProps: getSheetRootProps, getInputProps: getSheetInputProps, isDragActive: isSheetDragActive } = useDropzone({
    onDrop: onDropSheets,
    accept: { 'image/*': [] },
  });

  const handleCoverDrop = (file: File, type: 'front' | 'back') => {
    setFormData((prev) => ({
      ...prev,
      [type === 'front' ? 'frontCover' : 'backCover']: file,
    }));
  };

  const removeSheet = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      sheets: prev.sheets.filter((_, i) => i !== index),
      sheetVideos: prev.sheetVideos.filter((_, i) => i !== index),
    }));
  };

  const step1Valid =
    !!formData.title.trim() &&
    !!formData.date &&
    !!formData.frontCover &&
    !!formData.backCover &&
    (!needsStudioName || isValidStudioName(studioNameInput));

  const handleLoadSampleWedding = async () => {
    setLoadingSamples(true);
    try {
      const [front, back, spread1, spread2] = await Promise.all([
        urlToFile(sampleFrontCover, 'sample-front-cover.webp', 'image/webp'),
        urlToFile(sampleBackCover, 'sample-back-cover.webp', 'image/webp'),
        stitchSpreadToFile(sampleSheet1L, sampleSheet1R, 'sample-spread-1.jpg'),
        stitchSpreadToFile(sampleSheet2L, sampleSheet2R, 'sample-spread-2.jpg'),
      ]);

      const nextSheets = [spread1, spread2];
      setFormData((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : 'Royal Sample Wedding',
        sheetSize: '12x36',
        frontCover: front,
        backCover: back,
        sheets: nextSheets,
        sheetVideos: nextSheets.map(() => ({ file: null, side: 'left' as const })),
      }));
      validateSheetRatios(nextSheets, '12x36', '', '', 'page');
      setSamplesLoaded(true);
    } catch (err) {
      console.error('Failed to load sample wedding sheets:', err);
      alert('Could not load sample sheets. Please try uploading your own photos.');
    } finally {
      setLoadingSamples(false);
    }
  };

  const ensureStudioNameSaved = async (): Promise<boolean> => {
    if (!needsStudioName) return true;
    const trimmed = studioNameInput.trim();
    if (!isValidStudioName(trimmed)) {
      setStudioNameError('Enter your studio name (at least 4 characters with letters).');
      return false;
    }
    setStudioNameError('');
    setSavingStudioName(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessName: trimmed }),
      });
      if (!res.ok) throw new Error('Failed to save studio name');
      await queryClient.invalidateQueries({ queryKey: ['/api/settings'] });
      return true;
    } catch {
      setStudioNameError('Could not save studio name. Please try again.');
      return false;
    } finally {
      setSavingStudioName(false);
    }
  };

  // Helper check for cloud connectivity
  const checkCloudSync = async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) return false;
      const data = await res.json();
      return data.database === 'connected';
    } catch { return false; }
  };

  const handleSubmit = async () => {
    if (!formData.frontCover || !formData.backCover || formData.sheets.length === 0) return;

    setLoading(true);
    setStatus('Analyzing cloud connectivity...');

    const isSynced = await checkCloudSync();
    if (!isSynced) {
      const proceed = window.confirm(
        "🚨 CLOUD SYNC INACTIVE\n\n" +
        "Your Cinematic Database (DATABASE_URL) is not configured in Vercel. \n\n" +
        "• PROS: Any album you create now will be TEMPORARY and won't be visible on mobile via QR code.\n" +
        "• FIX: Copy your Neon Database URL into the Vercel Dashboard Environment Variables.\n\n" +
        "Do you want to continue in DEMO MODE?"
      );
      if (!proceed) {
        setLoading(false);
        setStatus('');
        return;
      }
    }

    // --- NEW: Video Size Validation ---
    const oversizedVideos = formData.sheetVideos.filter(v => v.file && v.file.size > 15 * 1024 * 1024);
    if (oversizedVideos.length > 0 || (formData.bgMusic && formData.bgMusic.size > 15 * 1024 * 1024)) {
      alert(`⚠️ FILE TOO LARGE\n\nThere is a strict limit of 15MB per video or audio file.\n\nTip: Please use a tool like Handbrake or compress-video-online.com to compress your files before uploading.`);
      setLoading(false);
      setStatus('');
      return;
    }

    setStatus('Initializing project workspace...');

    try {
      const studioReady = await ensureStudioNameSaved();
      if (!studioReady) {
        setLoading(false);
        setStatus('');
        setStep(1);
        return;
      }

      // 1. Create the Album metadata in our database
      let albumResponse;
      try {
        albumResponse = await fetch('/api/albums', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: formData.title,
            date: formData.date,
            theme: formData.theme,
            password: formData.password || null,
            isLabAlbum: isLabMode ? 1 : 0,
            showInPortfolio: !isLabMode && formData.showInPortfolio ? 1 : 0,
            sheetSize: formData.sheetSize,
            sheetCustomWidth: formData.sheetSize === 'custom' && formData.sheetCustomWidth ? parseInt(formData.sheetCustomWidth) : null,
            sheetCustomHeight: formData.sheetSize === 'custom' && formData.sheetCustomHeight ? parseInt(formData.sheetCustomHeight) : null,
            sheetCustomMode: formData.sheetSize === 'custom' ? formData.sheetCustomMode : null,
          }),
        });
      } catch (e: any) {
        throw new Error("Failed to contact the backend server to create the album. Your backend server might be offline or sleeping.");
      }

      if (!albumResponse.ok) {
        const errBody = await albumResponse.json().catch(() => ({}));
        throw new Error(errBody.message || errBody.error || 'Could not create album record. Check DATABASE_URL on Vercel.');
      }
      const album = await albumResponse.json();

      // --- Helper: Compress image — frees ObjectURL immediately to avoid memory leaks ---
      const compressImage = async (file: File): Promise<File> => {
        return new Promise((resolve) => {
          const img = new Image();
          const objectUrl = URL.createObjectURL(file);
          img.onload = () => {
            URL.revokeObjectURL(objectUrl); // Free memory right after decode
            const MAX_DIM = 2500;
            let { width, height } = img;
            if (width > height) {
              if (width > MAX_DIM) { height = Math.round(height * MAX_DIM / width); width = MAX_DIM; }
            } else {
              if (height > MAX_DIM) { width = Math.round(width * MAX_DIM / height); height = MAX_DIM; }
            }
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            if (!ctx) return resolve(file);
            ctx.drawImage(img, 0, 0, width, height);
            canvas.toBlob(
              (blob) => {
                if (!blob) return resolve(file);
                resolve(new File([blob], file.name.replace(/\.[^/.]+$/, ".jpg"), {
                  type: "image/jpeg",
                  lastModified: Date.now(),
                }));
              },
              "image/jpeg",
              0.85
            );
          };
          img.onerror = () => { URL.revokeObjectURL(objectUrl); resolve(file); };
          img.src = objectUrl;
        });
      };

      // Helper: run up to `limit` async tasks at once
      const runWithConcurrency = async <T,>(tasks: (() => Promise<T>)[], limit: number, onProgress?: (done: number, total: number) => void): Promise<T[]> => {
        const results: T[] = new Array(tasks.length);
        let nextIndex = 0;
        let completed = 0;
        const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
          while (nextIndex < tasks.length) {
            const i = nextIndex++;
            results[i] = await tasks[i]();
            completed++;
            onProgress?.(completed, tasks.length);
          }
        });
        await Promise.all(workers);
        return results;
      };

      // ── STEP A: Collect file descriptors for every asset to upload ──────────────
      type FileDescriptor = {
        file: File | null;     // null = no compression needed (video/audio)
        isImage: boolean;
        isVideo: boolean;
        meta: { fileType: string; orderIndex: number };
      };

      const descriptors: FileDescriptor[] = [];

      descriptors.push({ file: formData.frontCover!, isImage: true, isVideo: false, meta: { fileType: 'cover_front', orderIndex: 0 } });
      descriptors.push({ file: formData.backCover!, isImage: true, isVideo: false, meta: { fileType: 'cover_back', orderIndex: 1 } });

      formData.sheets.forEach((sheet, idx) => {
        descriptors.push({ file: sheet, isImage: true, isVideo: false, meta: { fileType: 'sheet', orderIndex: idx } });
        const vidObj = formData.sheetVideos[idx];
        if (vidObj?.file) {
          const pageNum = (idx * 2) + (vidObj.side === 'right' ? 1 : 0);
          descriptors.push({ file: vidObj.file, isImage: false, isVideo: true, meta: { fileType: 'video', orderIndex: pageNum } });
        }
      });

      if (formData.bgMusicChoice === 'upload' && formData.bgMusic) {
        descriptors.push({ file: formData.bgMusic, isImage: false, isVideo: false, meta: { fileType: 'audio', orderIndex: 0 } });
      }

      // ── STEP B: Compress all images in parallel (CPU-bound, concurrency=4) ──────
      setStatus('Compressing images...');
      const compressedFiles: (File | null)[] = await runWithConcurrency(
        descriptors.map((d, i) => async () => {
          if (!d.file) return null;
          if (d.isImage) return await compressImage(d.file);
          return d.file; // videos/audio: no compression
        }),
        4,
        (done, total) => setStatus(`Compressing images... (${done}/${total})`)
      );

      // ── STEP C: Fetch ALL presigned R2 URLs — bulk first, fallback to one-by-one ─
      setStatus('Securing cloud connections...');
      const urlRequests = descriptors.map((d, i) => ({
        folder: 'albums',
        contentType: d.isImage
          ? 'image/jpeg'
          : d.isVideo
            ? (compressedFiles[i]?.type || 'video/mp4')
            : (compressedFiles[i]?.type || 'audio/mpeg'),
      }));

      let presignedSlots: { uploadUrl: string; finalUrl: string }[];
      try {
        // Try fast bulk endpoint first (new)
        const bulkResp = await fetch('/api/s3-presigned-urls/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: urlRequests }),
        });
        if (!bulkResp.ok) throw new Error('bulk_failed');
        const data = await bulkResp.json();
        presignedSlots = data.urls;
      } catch {
        // Fallback: generate presigned URLs one-by-one (old reliable method)
        console.warn('Bulk presign failed — falling back to sequential presign');
        presignedSlots = await Promise.all(
          urlRequests.map(async ({ folder, contentType }) => {
            const r = await fetch('/api/s3-presigned-url', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ folder, contentType }),
            });
            if (!r.ok) throw new Error('Failed to get upload URL from server.');
            return r.json();
          })
        );
      }

      // ── STEP D: Upload all files to R2 with concurrency=8 ───────────────────────
      // R2 uploads go directly to Cloudflare (different host), so browser's
      // 6-connections-per-host limit doesn't apply here — 8 is safe.
      const UPLOAD_CONCURRENCY = 8;
      const uploadedFiles: any[] = [];

      const uploadTasks = descriptors.map((d, i) => async () => {
        const fileToUpload = compressedFiles[i];
        if (!fileToUpload) return null; // shouldn't happen
        const { uploadUrl, finalUrl } = presignedSlots[i];
        const contentType = urlRequests[i].contentType;
        try {
          const res = await fetch(uploadUrl, {
            method: 'PUT',
            body: fileToUpload,
            headers: { 'Content-Type': contentType },
          });
          if (!res.ok) throw new Error(`Upload failed with status ${res.status}`);
        } catch (err: any) {
          throw new Error(`Upload failed for "${d.meta.fileType} #${i}": ${err.message}`);
        }
        return { filePath: finalUrl, ...d.meta };
      });

      const uploadResults = await runWithConcurrency(
        uploadTasks,
        UPLOAD_CONCURRENCY,
        (done, total) => setStatus(`Streaming assets (${Math.round(done / total * 100)}% complete)...`)
      );
      uploadedFiles.push(...uploadResults.filter(Boolean));

      // Static entries that need no upload
      if (formData.bgMusicChoice === 'sample') {
        uploadedFiles.push({ filePath: '/indian-wedding-music.mp3', fileType: 'audio', orderIndex: 0 });
      } else if (formData.bgMusicChoice === 'none') {
        uploadedFiles.push({ filePath: 'none', fileType: 'audio', orderIndex: 0 });
      }

      // 4. Send the URLs to our server to link them to the album
      setStatus('Finalizing architecture...');
      let batchResponse;
      try {
        batchResponse = await fetch(`/api/albums/${album.id}/files`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: uploadedFiles }),
        });
      } catch (e: any) {
        throw new Error("Failed to synchronize uploaded files with the database server.");
      }

      if (!batchResponse.ok) {
        const errBody = await batchResponse.json().catch(() => ({}));
        throw new Error(errBody.message || errBody.error || 'Metadata synchronization failed');
      }

      setStatus('Deployment successful!');
      addAlbum(album);

      if ((album as any).referralCreditGranted) {
        sessionStorage.setItem("showReferralCreditPopup", "true");
      }

      setTimeout(() => {
        setLoading(false);
        setLocation('/dashboard');
      }, 1000);

    } catch (error: any) {
      console.error('Submission Error:', error);
      setLoading(false);
      setStatus('');
      alert(`[BROWSER ERROR] ${error.message}\n\nTechnical Tip: Check your internet connection or ensure your Cloudinary account hasn't reached its storage limit.`);
    }
  };

  const handleLivePreview = async () => {
    if (!formData.frontCover || !formData.backCover || formData.sheets.length === 0) return;

    setIsPreviewLoading(true);
    try {
      // Create local URLs for covers
      const frontUrl = URL.createObjectURL(formData.frontCover);
      const backUrl = URL.createObjectURL(formData.backCover);

      setPreviewFront(frontUrl);
      setPreviewBack(backUrl);
      previewUrlsRef.current = [frontUrl, backUrl];

      const splitSheets: string[] = [];
      for (const file of formData.sheets) {
        const url = URL.createObjectURL(file);
        const [left, right] = await splitPanoramicSheet(url);
        splitSheets.push(left, right);
        previewUrlsRef.current.push(left, right);
        URL.revokeObjectURL(url); // Clean up the original large blob
      }

      setPreviewSheets(splitSheets);
      setPreviewOpen(true);
    } catch (err) {
      console.error("Preview failed", err);
      alert("Failed to generate preview. Ensure your images are valid.");
    } finally {
      setIsPreviewLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col p-4 md:p-6 selection:bg-primary/30">
      {/* Background Glow */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-[500px] bg-primary/10 rounded-full blur-[120px] pointer-events-none -z-10" />

      {/* Header */}
      <header className="max-w-4xl mx-auto w-full flex items-center justify-between mb-6">
        <Link href="/dashboard">
          <Button variant="ghost" className="gap-2 text-muted-foreground hover:text-white glass rounded-xl pr-6 pl-4">
            <ArrowLeft className="w-4 h-4" /> Back to Gallery
          </Button>
        </Link>
        <div className="flex gap-2">
          {[1, 2].map(i => (
            <div key={i} className={`h-1.5 rounded-full transition-all duration-500 ${step === i ? 'w-8 bg-primary shadow-[0_0_10px_rgba(139,92,246,0.5)]' : 'w-2 bg-white/10'}`} />
          ))}
        </div>
      </header>

      <main className="flex-1 flex items-start justify-center">
        <div className="w-full max-w-4xl glass rounded-[2.5rem] border-white/5 shadow-2xl overflow-hidden p-6 md:p-10">
          <AnimatePresence mode="wait">
            {step === 1 ? (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.4 }}
                className="space-y-8"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-2">
                    <h1 className="text-4xl font-bold tracking-tight">Project Identity</h1>
                    <p className="text-muted-foreground">Define the metadata for your cinematic collection.</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleLoadSampleWedding}
                    disabled={loadingSamples}
                    className={`rounded-2xl h-11 px-5 text-xs font-bold gap-2 shrink-0 transition-all ${
                      samplesLoaded
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                        : 'bg-primary/10 border-primary/30 text-primary hover:bg-primary/20'
                    }`}
                  >
                    {loadingSamples ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /> Loading Sample...</>
                    ) : samplesLoaded ? (
                      <><CheckCircle2 className="w-4 h-4" /> Sample Wedding Loaded</>
                    ) : (
                      <><Sparkles className="w-4 h-4" /> Try With Sample Wedding Sheets</>
                    )}
                  </Button>
                </div>

                {samplesLoaded ? (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center justify-between gap-3">
                    <span>
                      Sample front/back covers and <strong>2 panoramic 12×36 spreads</strong> are loaded locally! Customize your title/theme or click <strong>Asset Ingestion</strong> to preview &amp; publish (no project is created until you publish).
                    </span>
                  </div>
                ) : (!formData.frontCover && !formData.backCover && formData.sheets.length === 0) && (
                  <div className="p-4 rounded-2xl bg-primary/10 border border-primary/20 text-xs text-white/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span>
                      <strong className="text-primary">First time here?</strong> Try the <strong>Sample Wedding Sheets</strong> to test-drive the 3D flipbook locally — no project is created or credit used until you publish.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={handleLoadSampleWedding}
                      disabled={loadingSamples}
                      className="rounded-xl bg-primary/20 hover:bg-primary/30 text-primary font-bold text-xs shrink-0 self-start sm:self-auto"
                    >
                      {loadingSamples ? 'Loading...' : 'Load Sample Wedding'}
                    </Button>
                  </div>
                )}

                {needsStudioName && (
                  <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3">
                    <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-widest">
                      <Building2 className="w-4 h-4 shrink-0" />
                      <span>Your Studio Name (Appears on Album Branding)</span>
                    </div>
                    <Input
                      id="inlineStudioName"
                      placeholder="e.g. Royale Wedding Studio"
                      value={studioNameInput}
                      onChange={(e) => {
                        setStudioNameInput(e.target.value);
                        setStudioNameError('');
                      }}
                      className="h-12 bg-black/40 border-amber-500/30 rounded-xl px-4 text-white placeholder:text-white/25"
                    />
                    {studioNameError && (
                      <p className="text-xs text-red-400">{studioNameError}</p>
                    )}
                  </div>
                )}

                <div className="grid md:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <Label htmlFor="title" className="text-sm font-bold uppercase tracking-[0.15em] text-white/40 ml-1">Album Title</Label>
                    <Input
                      id="title"
                      placeholder="e.g. Modern Architecture 2026"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      className="h-14 bg-white/[0.03] border-white/5 rounded-2xl px-6 focus:ring-primary/20 transition-all text-lg"
                    />
                  </div>

                  <div className="space-y-3">
                    <Label htmlFor="date" className="text-sm font-bold uppercase tracking-[0.15em] text-white/40 ml-1">Production Date</Label>
                    <Input
                      id="date"
                      type="date"
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      className="h-14 bg-white/[0.03] border-white/5 rounded-2xl px-6 focus:ring-primary/20 transition-all font-mono"
                    />
                  </div>

                  <div className="space-y-3">
                    <Label htmlFor="password" className="text-sm font-bold uppercase tracking-[0.15em] text-white/40 ml-1">Client Password (Optional)</Label>
                    <Input
                      id="password"
                      type="text"
                      placeholder="e.g. 1234"
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="h-14 bg-white/[0.03] border-white/5 rounded-2xl px-6 focus:ring-primary/20 transition-all font-mono"
                    />
                  </div>

                  {/* Sheet Size Selector */}
                  <div className="space-y-3">
                    <Label className="text-sm font-bold uppercase tracking-[0.15em] text-white/40 ml-1">Album Sheet Size</Label>
                    {/* Default 12x36 - Always Visible & Selected */}
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, sheetSize: '12x36' })}
                      className={`w-full h-14 rounded-2xl border-2 flex items-center justify-between px-5 transition-all font-bold ${
                        formData.sheetSize === '12x36'
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-white/10 bg-white/[0.03] text-white/60 hover:border-white/20'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <span className="text-xl">📐</span>
                        <span>12 × 36 inch</span>
                        <span className="text-xs font-normal opacity-60">(Standard Panoramic Spread)</span>
                      </span>
                      {formData.sheetSize === '12x36' && <span className="text-xs bg-primary text-white px-2 py-1 rounded-full">Default ✓</span>}
                    </button>

                    {/* Other Sizes Expandable */}
                    <button
                      type="button"
                      onClick={() => setShowOtherSizes(!showOtherSizes)}
                      className="w-full h-10 rounded-xl border border-white/10 bg-white/[0.02] text-white/40 hover:text-white/70 hover:border-white/20 transition-all text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2"
                    >
                      {showOtherSizes ? '▲ Hide Other Sizes' : '▼ Other Sizes'}
                    </button>

                    {showOtherSizes && (
                      <div className="space-y-2 pt-1">
                        {[
                          { id: '12x12', label: '12 × 12 inch', desc: 'Square Spread', emoji: '⬛' },
                          { id: '10x10', label: '10 × 10 inch', desc: 'Square Small', emoji: '◾' },
                          { id: '12x18', label: '12 × 18 inch', desc: 'Portrait Spread', emoji: '📜' },
                          { id: '8x12',  label: '8 × 12 inch',  desc: 'Portrait Single', emoji: '🖼️' },
                          { id: 'custom', label: 'Custom Size',  desc: 'Enter your own dimensions', emoji: '✏️' },
                        ].map((size) => (
                          <button
                            key={size.id}
                            type="button"
                            onClick={() => setFormData({ ...formData, sheetSize: size.id })}
                            className={`w-full h-12 rounded-xl border flex items-center justify-between px-4 transition-all text-sm ${
                              formData.sheetSize === size.id
                                ? 'border-primary bg-primary/10 text-primary font-bold'
                                : 'border-white/8 bg-white/[0.02] text-white/50 hover:border-white/15'
                            }`}
                          >
                            <span className="flex items-center gap-3">
                              <span>{size.emoji}</span>
                              <span>{size.label}</span>
                              <span className="text-xs opacity-60">{size.desc}</span>
                            </span>
                            {formData.sheetSize === size.id && <span className="text-xs">✓</span>}
                          </button>
                        ))}

                        {/* Custom size inputs */}
                        {formData.sheetSize === 'custom' && (
                          <div className="space-y-3 pt-2">
                            {/* Mode Toggle */}
                            <div className="flex rounded-xl overflow-hidden border border-white/10">
                              <button
                                type="button"
                                onClick={() => setFormData({ ...formData, sheetCustomMode: 'page' })}
                                className={`flex-1 py-2 text-xs font-bold uppercase tracking-widest transition-all ${
                                  formData.sheetCustomMode === 'page'
                                    ? 'bg-primary text-white'
                                    : 'bg-white/[0.02] text-white/40 hover:text-white/60'
                                }`}
                              >
                                📄 Single Page Size
                              </button>
                              <button
                                type="button"
                                onClick={() => setFormData({ ...formData, sheetCustomMode: 'spread' })}
                                className={`flex-1 py-2 text-xs font-bold uppercase tracking-widest transition-all ${
                                  formData.sheetCustomMode === 'spread'
                                    ? 'bg-primary text-white'
                                    : 'bg-white/[0.02] text-white/40 hover:text-white/60'
                                }`}
                              >
                                📐 Full Spread Size
                              </button>
                            </div>
                            <p className="text-xs text-white/25 text-center px-2">
                              {formData.sheetCustomMode === 'page'
                                ? 'Enter the dimensions of ONE page (e.g. 12" wide × 15" tall)'
                                : 'Enter the total spread width × height when album is fully open (e.g. 24" wide × 12" tall)'}
                            </p>
                            {/* Dimension Inputs */}
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <Label className="text-xs text-white/30 uppercase tracking-widest ml-1">Width (inches)</Label>
                                <Input
                                  type="number"
                                  placeholder="e.g. 12"
                                  value={formData.sheetCustomWidth}
                                  onChange={(e) => setFormData({ ...formData, sheetCustomWidth: e.target.value })}
                                  className="h-12 bg-white/[0.03] border-white/10 rounded-xl px-4"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs text-white/30 uppercase tracking-widest ml-1">Height (inches)</Label>
                                <Input
                                  type="number"
                                  placeholder="e.g. 24"
                                  value={formData.sheetCustomHeight}
                                  onChange={(e) => setFormData({ ...formData, sheetCustomHeight: e.target.value })}
                                  className="h-12 bg-white/[0.03] border-white/10 rounded-xl px-4"
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <Label className="text-sm font-bold uppercase tracking-[0.15em] text-white/40 ml-1">Background Music</Label>
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, bgMusicChoice: 'sample' })}
                        className={`h-10 rounded-xl border text-xs font-bold uppercase tracking-widest transition-all ${
                          formData.bgMusicChoice === 'sample'
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-white/10 bg-white/[0.02] text-white/40 hover:text-white/60'
                        }`}
                      >
                        🎵 Sample Track
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, bgMusicChoice: 'upload' })}
                        className={`h-10 rounded-xl border text-xs font-bold uppercase tracking-widest transition-all ${
                          formData.bgMusicChoice === 'upload'
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-white/10 bg-white/[0.02] text-white/40 hover:text-white/60'
                        }`}
                      >
                        ⬆️ Upload Custom
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, bgMusicChoice: 'none' })}
                        className={`h-10 rounded-xl border text-xs font-bold uppercase tracking-widest transition-all ${
                          formData.bgMusicChoice === 'none'
                            ? 'border-red-500/50 bg-red-500/10 text-red-400'
                            : 'border-white/10 bg-white/[0.02] text-white/40 hover:text-white/60'
                        }`}
                      >
                        🔇 No Music
                      </button>
                    </div>

                    {formData.bgMusicChoice === 'sample' && (
                      <div className="p-3 bg-primary/5 border border-primary/20 rounded-xl text-xs text-primary/80 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span>🎵</span>
                          <span className="font-medium">Indian Wedding Background Music</span>
                        </div>
                        <button
                          type="button"
                          onClick={toggleSamplePreview}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-widest transition-all ${
                            samplePlaying
                              ? 'bg-primary/20 text-primary border border-primary/40 animate-pulse'
                              : 'bg-white/5 text-white/50 border border-white/10 hover:border-primary/30 hover:text-primary/70'
                          }`}
                        >
                          {samplePlaying ? '⏸ Stop' : '▶ Preview'}
                        </button>
                      </div>
                    )}

                    {formData.bgMusicChoice === 'upload' && (
                      <Input
                        id="bgMusic"
                        type="file"
                        accept="audio/*"
                        onChange={(e) => setFormData({ ...formData, bgMusic: e.target.files?.[0] || null })}
                        className="h-14 bg-white/[0.03] border-white/5 rounded-2xl px-6 focus:ring-primary/20 transition-all font-mono py-3"
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-6 pt-6 border-t border-white/5">
                  <div className="flex items-center gap-2 mb-2 pl-1">
                    <Palette className="w-5 h-5 text-primary" />
                    <Label className="text-sm font-bold uppercase tracking-[0.15em] text-white/40">Select Indian Royal Style</Label>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { id: 'royal', name: 'Majestic Purple', color: 'bg-indigo-600', desc: 'Regal Mandalas' },
                      { id: 'emerald', name: 'Royal Emerald', color: 'bg-emerald-600', desc: 'Luxury Green' },
                      { id: 'saffron', name: 'Saffron Gold', color: 'bg-amber-600', desc: 'Royal Festive' },
                      { id: 'velvet', name: 'Velvet Maroon', color: 'bg-red-800', desc: 'Indian Velvet' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setFormData({ ...formData, theme: t.id })}
                        className={`relative group h-32 rounded-[2rem] border-2 transition-all duration-500 overflow-hidden flex flex-col items-center justify-center gap-2 ${formData.theme === t.id ? 'border-primary bg-primary/5 ring-4 ring-primary/10' : 'border-white/5 hover:border-white/10 hover:bg-white/[0.02]'}`}
                      >
                        <div className={`w-10 h-10 rounded-2xl ${t.color} shadow-lg shadow-black/40 group-hover:scale-110 transition-transform`} />
                        <div className="text-center px-2">
                          <p className="text-[10px] font-black uppercase tracking-tighter text-white">{t.name}</p>
                          <p className="text-[8px] text-white/40 uppercase tracking-widest">{t.desc}</p>
                        </div>
                        {formData.theme === t.id && (
                          <div className="absolute top-3 right-3">
                            <CheckCircle2 className="w-4 h-4 text-primary fill-black" />
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="flex flex-col space-y-1">
                    <Label className="text-sm font-bold uppercase tracking-[0.15em] text-white/40 ml-1">Cover Architecture</Label>
                    <p className="text-xs text-muted-foreground ml-1">Upload the front and back visuals for your physical album mockup.</p>
                  </div>

                  <div className="grid md:grid-cols-2 gap-8">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold text-primary/80 uppercase tracking-widest">1. Front Aspect</span>
                        {formData.frontCover && <CheckCircle2 className="w-4 h-4 text-green-400" />}
                      </div>
                      <div className="relative">
                        <CoverUploader
                          file={formData.frontCover}
                          onDrop={(f) => handleCoverDrop(f, 'front')}
                          label="Upload your front cover"
                        />
                        {!formData.frontCover && (
                          <div className="absolute inset-0 pointer-events-none flex items-end justify-center pb-8 opacity-40">
                            <span className="text-[10px] font-bold uppercase tracking-[0.2em]">Required</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold text-primary/80 uppercase tracking-widest">2. Back Aspect</span>
                        {formData.backCover && <CheckCircle2 className="w-4 h-4 text-green-400" />}
                      </div>
                      <div className="relative">
                        <CoverUploader
                          file={formData.backCover}
                          onDrop={(f) => handleCoverDrop(f, 'back')}
                          label="Upload your back cover"
                        />
                        {!formData.backCover && (
                          <div className="absolute inset-0 pointer-events-none flex items-end justify-center pb-8 opacity-40">
                            <span className="text-[10px] font-bold uppercase tracking-[0.2em]">Required</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-6 flex justify-end">
                  <Button
                    onClick={async () => {
                      const ok = await ensureStudioNameSaved();
                      if (ok) setStep(2);
                    }}
                    disabled={!step1Valid || savingStudioName}
                    size="lg"
                    className="h-14 rounded-2xl px-12 bg-primary hover:bg-primary/90 text-white font-bold transition-all shadow-lg shadow-primary/20"
                  >
                    {savingStudioName ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : null}
                    Asset Ingestion <ArrowRight className="ml-2 w-5 h-5" />
                  </Button>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.4 }}
                className="space-y-8"
              >
                <div className="space-y-2">
                  <h1 className="text-4xl font-bold tracking-tight">Content Spreads</h1>
                  <p className="text-muted-foreground">Upload your high-fidelity panoramic sheets.</p>
                </div>

                <div
                  {...getSheetRootProps()}
                  className={`border-2 border-dashed rounded-[2rem] p-16 text-center cursor-pointer transition-all duration-500 overflow-hidden relative group ${isSheetDragActive
                    ? 'border-primary bg-primary/10 scale-[1.01]'
                    : 'border-white/10 hover:border-white/20 hover:bg-white/[0.02]'
                    }`}
                >
                  <input {...getSheetInputProps()} />
                  <div className={`w-24 h-24 rounded-3xl flex items-center justify-center mx-auto mb-6 transition-all duration-500 ${isSheetDragActive ? 'bg-primary text-white scale-110 rotate-12' : 'bg-white/5 text-primary group-hover:scale-110'}`}>
                    <CloudUpload className="w-10 h-10" />
                  </div>
                  <h3 className="text-2xl font-bold mb-2">Drop Project Sheets</h3>
                  <p className="text-muted-foreground">
                    {formData.sheetSize === '12x36' ? 'Panoramic 12×36 spread recommended (3:1 ratio)'
                    : formData.sheetSize === '12x12' ? 'Square spread image required (2:1 ratio e.g. 2400×1200px)'
                    : formData.sheetSize === '10x10' ? 'Square spread image required (2:1 ratio e.g. 2000×1000px)'
                    : formData.sheetSize === '12x18' ? 'Portrait spread image required (~4:3 ratio e.g. 2400×1800px)'
                    : formData.sheetSize === '8x12'  ? 'Portrait spread image required (~4:3 ratio e.g. 1600×1200px)'
                    : 'Upload your spread images matching the selected size'}
                  </p>

                  {isSheetDragActive && (
                    <motion.div
                      layoutId="glow"
                      className="absolute inset-0 bg-primary/5 pointer-events-none"
                    />
                  )}
                </div>

                {/* Size Mismatch Warning */}
                {sizeWarning && (
                  <div className="flex items-start gap-3 p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-300 text-sm">
                    <span className="text-lg mt-0.5 shrink-0">⚠️</span>
                    <div>
                      <p className="font-bold mb-1">Image Size Mismatch</p>
                      <p className="text-amber-300/80 text-xs leading-relaxed">{sizeWarning.replace('⚠️ ', '')}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSizeWarning(null)}
                      className="ml-auto text-amber-400/60 hover:text-amber-300 text-lg shrink-0"
                    >×</button>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-4">
                    <h4 className="text-xs font-bold uppercase tracking-widest text-white/40 w-full md:w-auto">Queue ({formData.sheets.length})</h4>
                    <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-[10px] md:text-xs glass border-primary/20 hover:bg-primary/10 text-primary font-bold px-3 md:px-4 h-10 md:h-9 flex-1 md:flex-none"
                        onClick={handleLivePreview}
                        disabled={formData.sheets.length === 0 || !formData.frontCover || isPreviewLoading}
                      >
                        {isPreviewLoading ? <Loader2 className="w-3 h-3 animate-spin mr-2" /> : <Eye className="w-3 h-3 mr-2" />}
                        Preview Album
                      </Button>
                      {formData.sheets.length > 0 && (
                        <div className="flex items-center gap-4 bg-white/5 px-4 py-1 rounded-xl border border-white/5 flex-1 md:flex-none justify-between md:justify-start h-10 md:h-9">
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="compress"
                              checked={formData.autoCompressVideos}
                              onChange={(e) => setFormData(p => ({ ...p, autoCompressVideos: e.target.checked }))}
                              className="w-4 h-4 rounded border-white/20 bg-black/40 text-primary focus:ring-primary/20"
                            />
                            <Label htmlFor="compress" className="text-[9px] md:text-[10px] font-bold uppercase tracking-widest cursor-pointer select-none whitespace-nowrap">Auto-Compress</Label>
                          </div>
                          <div className="w-px h-4 bg-white/10 hidden md:block" />
                          <Button variant="ghost" size="sm" className="text-[10px] text-destructive hover:bg-destructive/10 h-6 px-2" onClick={() => setFormData(p => ({ ...p, sheets: [] }))}>Clear</Button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                    <AnimatePresence>
                      {formData.sheets.map((file, idx) => (
                        <motion.div
                          key={idx}
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9 }}
                          className="relative aspect-video glass rounded-xl overflow-hidden group border-white/5"
                        >
                          {sheetPreviews[idx] && (
                            <img
                              src={sheetPreviews[idx]}
                              alt="preview"
                              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                            />
                          )}
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-4">
                            <span className="text-[10px] text-white/60 mb-2 truncate max-w-full font-mono">{file.name}</span>
                            <div className="flex gap-2">
                              {/* Motion Portrait Attachment */}
                              <div className="relative">
                                <Button
                                  variant="secondary"
                                  size="icon"
                                  className={`w-8 h-8 rounded-lg ${formData.sheetVideos[idx]?.file ? 'bg-primary text-white border-none' : 'bg-white/10 hover:bg-white/20'}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const input = document.createElement('input');
                                    input.type = 'file';
                                    input.accept = 'video/*';
                                    input.onchange = (ev: any) => {
                                      const vid = ev.target.files?.[0];
                                      if (vid) {
                                        setFormData(p => ({
                                          ...p,
                                          sheetVideos: p.sheetVideos.map((v, i) => i === idx ? { ...v, file: vid } : v)
                                        }));
                                      }
                                    };
                                    input.click();
                                  }}
                                  title={formData.sheetVideos[idx]?.file ? "Video Attached" : "Add Motion Portrait (Max 15MB)"}
                                >
                                  <Video className="w-4 h-4" />
                                </Button>
                                {formData.sheetVideos[idx]?.file && (
                                  <>
                                    <div className="absolute top-4 left-1/2 -translate-x-1/2 flex bg-black/80 rounded-lg p-0.5 border border-white/10 shadow-xl backdrop-blur-sm z-50">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setFormData(p => ({
                                            ...p,
                                            sheetVideos: p.sheetVideos.map((v, i) => i === idx ? { ...v, side: 'left' } : v)
                                          }));
                                        }}
                                        className={`px-3 py-1 text-[8px] font-bold rounded-md transition-all ${formData.sheetVideos[idx].side === 'left' ? 'bg-primary text-white shadow-md' : 'text-white/40 hover:text-white'}`}
                                      >LEFT</button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setFormData(p => ({
                                            ...p,
                                            sheetVideos: p.sheetVideos.map((v, i) => i === idx ? { ...v, side: 'right' } : v)
                                          }));
                                        }}
                                        className={`px-3 py-1 text-[8px] font-bold rounded-md transition-all ${formData.sheetVideos[idx].side === 'right' ? 'bg-primary text-white shadow-md' : 'text-white/40 hover:text-white'}`}
                                      >RIGHT</button>
                                    </div>

                                    <div className="absolute top-2 right-2 flex flex-col items-center">
                                      <div className="w-2 h-2 bg-green-500 rounded-full animate-ping" />
                                      <span className="text-[8px] text-white/40 mt-1 font-mono">{(formData.sheetVideos[idx].file!.size / 1024 / 1024).toFixed(1)}MB</span>
                                    </div>
                                  </>
                                )}
                              </div>

                              <button
                                onClick={(e) => { e.stopPropagation(); removeSheet(idx); }}
                                className="w-8 h-8 bg-red-500/80 hover:bg-red-500 text-white rounded-lg flex items-center justify-center transition-colors"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md glass text-[10px] font-bold text-white/80">#{idx + 1}</div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>

                {!isLabMode && (
                  <label className="mt-6 flex items-start gap-3.5 p-4 sm:p-5 rounded-2xl bg-emerald-500/[0.06] border border-emerald-500/20 hover:border-emerald-500/40 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={formData.showInPortfolio}
                      onChange={(e) => setFormData({ ...formData, showInPortfolio: e.target.checked })}
                      className="mt-1 h-4 w-4 accent-emerald-500 rounded cursor-pointer shrink-0"
                    />
                    <div className="space-y-1">
                      <span className="text-sm font-bold text-white flex items-center gap-2">
                        <Globe className="w-4 h-4 text-emerald-400" />
                        Feature on my Public Profile &amp; Directory
                      </span>
                      <p className="text-xs text-white/50 leading-relaxed">
                        Showcase this album on <span className="font-mono text-emerald-300">/studio/{studioSettings?.publicProfileSlug || 'your-studio'}</span> so couples &amp; studios searching <span className="font-mono text-white/70">/explore</span> can preview your work.{formData.password ? ' (Your client password protection will still stay active.)' : ''}
                      </p>
                    </div>
                  </label>
                )}

                <div className="pt-8 flex flex-col md:flex-row gap-4 justify-between items-center border-t border-white/5">
                  <Button variant="ghost" className="rounded-xl h-14 px-8 text-muted-foreground w-full md:w-auto" onClick={() => setStep(1)}>Prerequisites</Button>
                  <Button
                    onClick={handleSubmit}
                    disabled={formData.sheets.length === 0 || loading}
                    className="h-16 rounded-[1.25rem] px-14 text-lg bg-primary hover:bg-primary/90 text-white font-bold shadow-xl shadow-primary/20 transition-all hover:scale-105 active:scale-95 w-full md:w-auto"
                  >
                    {loading ? <Loader2 className="w-6 h-6 animate-spin mr-3" /> : null}
                    {loading ? status || 'Processing...' : 'Stream to Showcase'}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Plan Limit Overlay */}
      <AnimatePresence>
        {isLimitReached && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-[#030303]/90 backdrop-blur-2xl flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="w-full max-w-lg glass p-12 rounded-[3.5rem] border-white/5 text-center space-y-8 relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-primary/5 blur-[100px] -z-10" />
              <div className="w-24 h-24 bg-primary/20 rounded-[2.5rem] flex items-center justify-center mx-auto text-primary shadow-2xl shadow-primary/20">
                <Lock className="w-12 h-12" />
              </div>
              <div className="space-y-4">
                <h2 className="text-4xl font-display font-bold tracking-tight">
                  {isLabMode ? "Out of Credits" : "Project Limit Reached"}
                </h2>
                <p className="text-white/40 leading-relaxed text-lg px-4">
                  {isLabMode ? (
                    <>Your Lab Owner plan has run out of credits. Purchase additional credits to continue creating albums.</>
                  ) : (
                    <>Free users are limited to <span className="text-white font-bold">1 trial project</span>. Upgrade to a paid plan to unlock up to 3 albums/day and custom branding.</>
                  )}
                </p>
              </div>

              <div className="flex flex-col gap-4 pt-4">
                {isLabMode ? (
                  <Button
                    onClick={() => buyAlbumCredit()}
                    className="h-16 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold text-xl shadow-2xl shadow-primary/30 gap-3 border-none animate-pulse"
                  >
                    <Sparkles className="w-6 h-6" /> Purchase 1 Credit (₹99)
                  </Button>
                ) : (
                  <Button
                    onClick={() => startRazorpayCheckout('monthly')}
                    className="h-16 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold text-xl shadow-2xl shadow-primary/30 gap-3 border-none"
                  >
                    <Sparkles className="w-6 h-6" /> Unlock Lifetime Access
                  </Button>
                )}
                <Link href="/dashboard">
                  <Button variant="ghost" className="h-14 rounded-2xl text-white/40 hover:text-white font-bold glass-hover border-none">
                    Return to Dashboard
                  </Button>
                </Link>
              </div>

              <div className="text-[10px] uppercase font-bold tracking-[0.4em] text-white/10 pt-4">
                Cinematic Engine · Studio Edition
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Daily Limit Overlay */}
      <AnimatePresence>
        {!isLimitReached && isDailyLimitReached && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-[#030303]/90 backdrop-blur-2xl flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="w-full max-w-lg glass p-12 rounded-[3.5rem] border-white/5 text-center space-y-8 relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-primary/5 blur-[100px] -z-10" />
              <div className="w-24 h-24 bg-primary/20 rounded-[2.5rem] flex items-center justify-center mx-auto text-primary shadow-2xl shadow-primary/20">
                <Calendar className="w-12 h-12" />
              </div>
              <div className="space-y-4">
                <h2 className="text-4xl font-display font-bold tracking-tight">Daily Limit Reached</h2>
                <p className="text-white/40 leading-relaxed text-lg px-4">
                  To prevent abuse, all accounts are limited to creating <span className="text-white font-bold">3 albums per day</span>.
                </p>
                <p className="text-white/40 leading-relaxed text-sm px-4">
                  You have already created 3 albums today. Please try again tomorrow!
                </p>
              </div>

              <div className="flex flex-col gap-4 pt-4">
                <Link href="/dashboard">
                  <Button className="h-16 w-full rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold text-xl shadow-2xl shadow-primary/30 border-none">
                    Return to Dashboard
                  </Button>
                </Link>
              </div>

              <div className="text-[10px] uppercase font-bold tracking-[0.4em] text-white/10 pt-4">
                Cinematic Engine · Studio Edition
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-[95vw] h-[90vh] glass-dark border-white/5 p-0 overflow-hidden rounded-[3rem]">
          <div className="absolute inset-0 bg-primary/5 blur-[120px] -z-10" />
          <div className="h-full flex flex-col">
            <div className="px-8 pt-6 pb-2 flex items-center justify-between z-50">
              <div>
                <DialogTitle className="text-2xl font-bold font-display tracking-tight text-white mb-1">Studio Live Preview</DialogTitle>
                <p className="text-xs text-white/40 font-mono uppercase tracking-[0.2em]">Cinematic 3D Engine · Draft Mode</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setPreviewOpen(false)}
                className="rounded-full hover:bg-white/10 text-white/40 hover:text-white"
              >
                <X className="w-6 h-6" />
              </Button>
            </div>

            <div className="flex-1 w-full relative">
              <Flipbook
                sheets={previewSheets.map((url, i) => ({ id: `preview-${i}`, url }))}
                frontCover={previewFront}
                backCover={previewBack}
                title={formData.title || "Studio Draft"}
              />
            </div>

            <div className="p-6 bg-black/40 border-t border-white/5 text-center">
              <p className="text-[10px] text-white/20 font-bold uppercase tracking-[0.4em]">Interactive 3D Virtual Representation</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Logic for splitting panoramic sheets locally
function splitPanoramicSheet(url: string): Promise<[string, string]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const W = img.naturalWidth;
      const H = img.naturalHeight;
      const halfW = Math.floor(W / 2);

      const leftCanvas = document.createElement('canvas');
      leftCanvas.width = halfW;
      leftCanvas.height = H;
      const leftCtx = leftCanvas.getContext('2d')!;
      leftCtx.drawImage(img, 0, 0, halfW, H, 0, 0, halfW, H);

      const rightCanvas = document.createElement('canvas');
      rightCanvas.width = W - halfW;
      rightCanvas.height = H;
      const rightCtx = rightCanvas.getContext('2d')!;
      rightCtx.drawImage(img, halfW, 0, W - halfW, H, 0, 0, W - halfW, H);

      leftCanvas.toBlob((lb) => {
        if (!lb) return reject(new Error('Left splitting failed'));
        rightCanvas.toBlob((rb) => {
          if (!rb) return reject(new Error('Right splitting failed'));
          resolve([URL.createObjectURL(lb), URL.createObjectURL(rb)]);
        }, 'image/jpeg', 0.85);
      }, 'image/jpeg', 0.85);
    };
    img.onerror = () => reject(new Error('Image failed to load for splitting'));
    img.src = url;
  });
}

function CoverUploader({ file, onDrop, label }: { file: File | null; onDrop: (f: File) => void; label: string }) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (files) => files[0] && onDrop(files[0]),
    accept: { 'image/*': [] },
    maxFiles: 1,
  });

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setPreviewUrl(null);
    }
  }, [file]);

  return (
    <div
      {...getRootProps()}
      className={`relative aspect-[3/4] rounded-3xl border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-all duration-500 group overflow-hidden ${isDragActive ? 'border-primary bg-primary/10' : 'border-white/10 hover:border-white/20 hover:bg-white/[0.02]'
        } ${file ? 'border-solid border-primary/40' : ''}`}
    >
      <input {...getInputProps()} />
      {previewUrl ? (
        <>
          <img src={previewUrl} className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110" alt="cover preview" />
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col items-center justify-center">
            <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center mb-3">
              <CloudUpload className="w-6 h-6 text-white" />
            </div>
            <span className="text-white font-bold text-xs tracking-widest uppercase">Modify Asset</span>
          </div>
        </>
      ) : (
        <>
          <div className="w-16 h-16 rounded-[2rem] bg-white/5 flex items-center justify-center mb-4 transition-transform group-hover:scale-110 group-hover:rotate-6">
            <ImagePlus className="w-8 h-8 text-primary" />
          </div>
          <span className="text-xs text-white/40 font-bold uppercase tracking-widest">{label}</span>
        </>
      )}
    </div>
  );
}
